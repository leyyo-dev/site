/**
 * The LLM page (`/llm/`), in three parts: a model and its first chat, streaming, tools and the
 * tool loop, structured output and embeddings; the setup of every provider, what a driver takes,
 * reasoning, caching and cost, the errors, timeouts and retries, health, metrics and hooks,
 * testing with the memory model, LangChain and the AI SDK, and OpenAI's Responses API and
 * computer use; a driver of your own. The examples run on `LlmMemory` of `@leyyo/llm/testing`
 * (nothing to install, no key, no network), which answers with the replies a test pushes and on
 * its own otherwise. Each example's code is shown as it is written here and run as it is by
 * `npm run examples:generate llm` (`commands/examples.cjs`), each in a process of its own; its
 * outputs go into `llm.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const LLM_SECTIONS: readonly PiiSink[] = [
  {
    id: 'connect',
    principles: ['12f-4'],
    level: 'build',
    label: 'A model and its first chat',
    summary:
      "A model is set up once in `main.ts` with its driver: `LlmOpenai.configure(LLM_OPENAI_CONFIG).attach()` reads `LLM_OPENAI_*` at the start; `LlmHost` checks its config at the start, opens it on its first chat, stream, embed or ping (or at the start with `eager: true`, `LLM_<DRIVER>_EAGER`, `LLM_EAGER`; `LlmMemory` of the tests opens at the start unless `eager: false`) and closes it when it stops; the provider’s library loads only then, from the driver’s `/sdk` entry. Opening makes no call to the provider, so a provider that is down never stops the start. A service injects it with `@InjectLlm()` (`main`) or `@InjectLlm('summary')`, typed `LlmBase`, or takes it from the pool: `llms.get()`, `llms.get(name)`, `llms.get(LlmOpenai, name)`. `chat({ system, messages })` answers `{ model, message, text, toolCalls, finish, usage }`: `message` is the answer as an assistant message, appended as it is to go on with the conversation, and `finish` is `stop`, `length`, `tool-calls`, `content-filter` or `other`. The first message is from the user; a call may name another `model` of the same provider, and take `maxTokens`, `temperature` (0 to 2), `topP` and `stop`. Why a model is a driver like a database and not a bare SDK call: an application has several of a kind (a cheap and a strong model, two accounts), each owning a client, and every one of them gets the same setup, the same shape of messages, answers and usage, the same timeouts, health check and metrics, and the same error classes, so a 429 of OpenAI and a 429 of Anthropic are both `LlmQuotaError` and the code that catches it never names a provider. The layer is thin on purpose: no agent framework, no prompt templates, no memory of conversations; the driver’s own client (`native`) is there for the rest. Why opening makes no call: a provider that is down must never stop the start of a service that only sometimes needs it.",
    examples: [
      {
        id: 'llm-connect',
        title: 'A support desk that answers price questions',
        intro:
          'Riders keep asking the same price questions in the chat window, and the support team wants a first answer while a person is busy. The support service sends the conversation so far and gets one sentence back; a model remembers nothing between calls, so the next question goes with the answer before it. `main.ts` attaches OpenAI in production; the memory model stands in for it here and gives the replies it was handed.',
        kind: 'run',
        logs: false,
        code: `import { container, Injectable } from '@leyyo/core';
import { InjectLlm, llms, type LlmBase, type LlmMessage } from '@leyyo/llm';
import { LlmHost } from '@leyyo/llm'; // hide
import { LlmMemory } from '@leyyo/llm/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

// src/support/support.service.ts
@Injectable()
class SupportService {
  @InjectLlm()
  accessor llm!: LlmBase; // main.ts: LlmOpenai.configure(LLM_OPENAI_CONFIG).attach()

  ask(messages: LlmMessage[]) {
    return this.llm.chat({
      system: 'You are the support desk of Velo, a bike rental. Answer in one sentence.',
      messages,
    });
  }
}

LlmMemory.configure({ model: 'velo-small' }).attach(); // hide
const app = await testKit.app({ classes: [SupportService, LlmHost] }); // hide
const memory = llms.get(LlmMemory); // hide
memory.native.replies.push('A city bike is 6 EUR an hour, and the helmet is free.', 'An e-bike is 11 EUR an hour.'); // hide

// the chat window sends a question, then a follow-up
const support = container.get(SupportService);
const question: LlmMessage = { role: 'user', content: 'How much is a city bike?' };
const first = await support.ask([question]);
out('text', first.text);
out('usage', first.usage);

const second = await support.ask([question, first.message, { role: 'user', content: 'And an e-bike?' }]); // the whole conversation again
out('next', second.text);
out('the roles the model got', memory.native.prompts.at(-1)?.messages.map((m) => m.role)); // hide
await app.stop(); // hide`,
      },
    ],
    nest: 'No LLM package: the SDK of each provider (or the AI SDK, LangChain) wrapped in a provider of your own with `useFactory`, an injection token per model and a shutdown hook written by hand.',
  },
  {
    id: 'stream',
    level: 'build',
    label: 'Streaming an answer',
    summary:
      "`stream(request)` takes what `chat` takes and gives the answer as it comes: `reasoning` and `text` chunks, then one `done` chunk with the whole answer, the same `LlmChatResponse` as `chat`. A caller that leaves the loop (`break`, `return()`, `throw()`) aborts the request, so the provider stops generating and billing; an error the caller throws into the stream comes back as it is, never mapped or counted as the provider’s. A stream that ends without its final event (a proxy that closes the body halfway) fails with `LlmProviderError` and `reason: 'truncated'`, never a cut answer reported as `stop`.",
    examples: [
      {
        id: 'llm-stream',
        title: 'Show the answer while it is being written',
        intro:
          'Riders thought the chat was broken: a reply took four seconds and nothing moved. The chat endpoint now writes each piece as it comes; the last chunk carries the whole answer and its usage, the same as `chat` would give. The memory model stands in for the provider.',
        kind: 'run',
        logs: false,
        code: `import { llms } from '@leyyo/llm';
import { LlmHost } from '@leyyo/llm'; // hide
import { LlmMemory } from '@leyyo/llm/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

LlmMemory.configure({ model: 'velo-small' }).attach(); // hide
const app = await testKit.app({ classes: [LlmHost] }); // hide
llms.get(LlmMemory).native.replies.push('The Trail Blazer is free at Kadikoy from 14:00.'); // hide

// src/support/chat.controller.ts
async function answerLive(question: string, write: (piece: string) => void) {
  for await (const chunk of llms.get().stream({ messages: [{ role: 'user', content: question }] })) {
    if (chunk.type === 'text') write(chunk.text); // to the browser, as it comes
    if (chunk.type === 'done') return chunk.response.usage; // the whole answer, as chat would give it
  }
  return undefined;
}

const pieces: string[] = []; // what the browser got, piece by piece
out('usage', await answerLive('Is the Trail Blazer free this afternoon?', (piece) => pieces.push(piece)));
out('pieces', pieces);
await app.stop(); // hide`,
      },
      {
        id: 'llm-stream-leave',
        title: 'Stop paying when the rider closes the chat',
        intro:
          'Half the riders close the chat after the first words, and the provider kept writing, and billing, the rest. Leaving the loop now aborts the request, so the provider stops generating and billing at once.',
        kind: 'run',
        logs: false,
        code: `import { llms } from '@leyyo/llm';
import { LlmHost } from '@leyyo/llm'; // hide
import { LlmMemory } from '@leyyo/llm/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

LlmMemory.configure({ model: 'velo-small' }).attach(); // hide
const app = await testKit.app({ classes: [LlmHost] }); // hide
llms.get(LlmMemory).native.replies.push('A long answer the rider does not wait for.'); // hide

// src/support/chat.controller.ts: the browser's socket closed after the first piece
for await (const chunk of llms.get().stream({ messages: [{ role: 'user', content: 'Tell me about every bike you have.' }] })) {
  out('first', chunk);
  break; // leaving the loop aborts the provider's request
}
await app.stop(); // hide`,
      },
    ],
    nest: 'The stream of each SDK as it is (`for await` over its own events), or the AI SDK’s `streamText`; leaving a stream does not cancel the request unless the code aborts it.',
  },
  {
    id: 'tools',
    principles: ['fail-fast'],
    level: 'build',
    label: 'Tools and the tool loop',
    summary:
      'A tool has a `name` (letters, digits, `_` and `-`, at most 64), a `description` and `parameters`: a JSON Schema object, or a zod object schema of `@leyyo/rule-zod`, which the base turns into JSON Schema for the provider (`z.number().int()` becomes an `integer` bounded by the safe integers). `chat` with `tools` gives the calls in `toolCalls` (`{ id, name, input }`); `toolChoice` is `auto` (the default with tools), `none`, `required` or `{ name }`. `run` does the rest: it sends the chat, runs every called tool that has `execute`, sends the results back and chats again, until the model answers without a tool, calls a tool without `execute` (the loop ends there, for the application to answer), or reaches `maxSteps` (10, at most 100) with `LlmStepLimitError`. Arguments that do not fit the zod schema never reach `execute`: the model gets a failed result with every violation and its path, and may call again (`The arguments are not valid: $.shop: Invalid option: expected one of \"kadikoy\"|\"moda\"`). A forced tool is forced in the first step only. `run` answers `{ response, steps, messages, usage }`, the usage of every step added up. Agent frameworks are out of the package’s scope: `run` is its only loop, and LangChain or the AI SDK run on a connection through the adapters below, keeping its keys, timeouts and metrics.',
    examples: [
      {
        id: 'llm-tools',
        title: 'Let the model look up free bikes',
        intro:
          'A rider asks whether Kadikoy has bikes for two hours; only the booking service knows, and a model that guesses would send riders to an empty shop. The model calls the tool, first with a shop that does not exist (the arguments never reach `execute`, the model is told why), then with one that fits, and answers with the result. The memory model plays the model’s part.',
        kind: 'run',
        logs: false,
        code: `import { llms, type LlmToolHandler } from '@leyyo/llm';
import { LlmHost } from '@leyyo/llm'; // hide
import { LlmMemory } from '@leyyo/llm/testing'; // hide
import { z } from '@leyyo/rule-zod';
import { testKit } from '@leyyo/test'; // hide

// src/booking/availability.tool.ts
const Availability = z.object({ shop: z.enum(['kadikoy', 'moda']), hours: z.number().int().min(1) });
const free: Record<string, number> = { kadikoy: 3, moda: 0 }; // from the booking service
const checkAvailability: LlmToolHandler<z.output<typeof Availability>> = {
  name: 'check_availability',
  description: 'The bikes of a Velo shop that are free for some hours',
  parameters: Availability,
  execute: ({ shop, hours }) => ({ shop, hours, free: free[shop] }), // only arguments that fit the schema get here
};

LlmMemory.configure({ model: 'velo-small' }).attach(); // hide
const app = await testKit.app({ classes: [LlmHost] }); // hide
const memory = llms.get(LlmMemory); // hide
// hide-start
memory.native.replies.push(
  { toolCalls: [{ name: 'check_availability', input: { shop: 'besiktas', hours: 2 } }] },
  { toolCalls: [{ name: 'check_availability', input: { shop: 'kadikoy', hours: 2 } }] },
  'Kadikoy has 3 bikes free for the next two hours.',
);
// hide-end

// src/booking/booking-assistant.service.ts: the rider's question in the chat
const result = await llms.get().run({
  system: 'You help customers of Velo find a bike.',
  messages: [{ role: 'user', content: 'Any bikes at Kadikoy for two hours?' }],
  tools: [checkAvailability],
});
out('answer', result.response.text);
out('steps', result.steps.map((step) => step.finish));
out('usage', result.usage);
out('what the tools sent back', result.messages.filter((m) => m.role === 'tool').flatMap((m) => m.content).map((p) => ({ output: p.output, isError: p.isError ?? false }))); // hide
out('the parameters the provider got', memory.native.prompts[0]?.tools[0]?.parameters); // hide
await app.stop(); // hide`,
      },
    ],
    nest: 'The loop of an agent framework (the AI SDK’s `stopWhen`, LangChain’s agents), with the glue to the application’s errors and logs written by hand.',
  },
  {
    id: 'output',
    level: 'build',
    label: 'Structured output',
    summary:
      "`output: { name, schema }` asks for an answer that is JSON of the schema; it is parsed into `output`. Each driver uses its provider’s own form: a `json_schema` response format (OpenAI, Mistral), `responseJsonSchema` (Gemini), `output_config.format` (Anthropic), `format` (Ollama), `json_object` with the schema in the system prompt (Qwen), `outputConfig.textFormat` (Bedrock, whose models without it fail with `LlmRequestError`). An answer that is not JSON is `LlmOutputError` with `reason: 'not-json'` (the parser’s error is left out: it quotes the answer). A zod schema also validates and transforms `output`: a misfit is `LlmOutputError` with `reason: 'not-of-schema'` and the `ValidationError` as its cause; a JSON Schema is not checked. A zod type JSON Schema cannot hold (`z.date()`, `z.bigint()`, a transform) is refused before the call with `leyyo.llm.invalid-request`. A refusal of the model ends with `finish: 'content-filter'`, its text in `text` and no `output`.",
    examples: [
      {
        id: 'llm-output',
        title: 'A bike suggestion the shop can put on a card',
        intro:
          'The suggestion goes into a product card, so it has to be an object, not prose. A zod schema asks for it and checks it; `output` is the parsed, validated value. Then one day the model priced a bike at zero: the answer was JSON, but not of the schema, and the card is never filled with it. The memory model plays both answers.',
        kind: 'run',
        logs: false,
        code: `import { LlmOutputError, llms } from '@leyyo/llm';
import { LlmHost } from '@leyyo/llm'; // hide
import { LlmMemory } from '@leyyo/llm/testing'; // hide
import { z } from '@leyyo/rule-zod';
import { testKit } from '@leyyo/test'; // hide

LlmMemory.configure({ model: 'velo-small' }).attach(); // hide
const app = await testKit.app({ classes: [LlmHost] }); // hide
const memory = llms.get(LlmMemory); // hide
memory.native.replies.push('{"model":"Volt Trail","hourlyEur":14,"isElectric":true}', '{"model":"Volt Trail","hourlyEur":0,"isElectric":true}'); // hide

// src/shop/suggestion.service.ts
const Offer = z.object({ model: z.string(), hourlyEur: z.number().min(1), isElectric: z.boolean() });
const DEFAULT_CARD = { model: 'City Glide', hourlyEur: 6, isElectric: false };

async function suggestFor(ride: string) {
  try {
    const answer = await llms.get().chat({ messages: [{ role: 'user', content: \`Suggest a bike for \${ride}.\` }], output: { name: 'offer', schema: Offer } });
    return answer.output; // parsed and validated: the card can trust it
  } catch (e) {
    if (!(e instanceof LlmOutputError)) throw e; // not JSON, or not of the schema
    return DEFAULT_CARD;
  }
}

out('offer', await suggestFor('a hilly ride'));
out('the schema the provider got', memory.native.prompts.at(-1)?.output); // hide
out('the day it priced a bike at zero', await suggestFor('a hilly ride'));
await app.stop(); // hide`,
      },
    ],
    nest: 'The structured output of each SDK (a `response_format` here, a tool there), validated by hand, or the AI SDK’s `Output.object`.',
  },
  {
    id: 'embed',
    level: 'build',
    label: 'Embeddings',
    summary:
      '`embed({ inputs, dimensions?, model? })` gives one vector per input, in the order of the inputs, and `inputTokens`; the model is the `embeddingModel` of the options when the call names none. Drivers split long lists into the batch size of their provider (Qwen takes 10 texts a request). `dimensions` shortens the vectors of the models that can. Anthropic makes no embeddings: `hasEmbeddings` is `false` and `embed` is refused with `leyyo.llm.no-embeddings`. The vectors are stored and searched by a vector store of `@leyyo/vector`, which never depends on this package.',
    examples: [
      {
        id: 'llm-embed',
        title: 'Which bike is the rider asking about?',
        intro:
          'Riders type “an electric bike for the city”, which names no model, and the old keyword search found nothing. The search service embeds the catalog and the question and takes the closest. The memory model hashes words, so texts that share words are close; a real model knows meaning, not just words. In a real service the vectors are kept and searched by a vector store of `@leyyo/vector`.',
        kind: 'run',
        logs: false,
        code: `import { llms } from '@leyyo/llm';
import { LlmHost } from '@leyyo/llm'; // hide
import { LlmMemory } from '@leyyo/llm/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

LlmMemory.configure({ embeddingModel: 'velo-embed', dimensions: 64 }).attach(); // hide
const app = await testKit.app({ classes: [LlmHost] }); // hide

// src/search/bike-search.service.ts
const bikes = ['Trail Blazer mountain bike for hills', 'City Glide city bike for short rides', 'Volt City electric city bike'];
const { vectors, inputTokens } = await llms.get().embed({ inputs: [...bikes, 'an electric bike for the city'] });
out('inputTokens', inputTokens);

const question = vectors[3] ?? [];
const similarity = (vector: readonly number[]) => vector.reduce((sum, v, i) => sum + v * (question[i] ?? 0), 0); // the vectors are normalized
const ranked = bikes.map((bike, i) => ({ bike, score: similarity(vectors[i] ?? []) })).sort((a, b) => b.score - a.score);
out('best', ranked[0]?.bike);
await app.stop(); // hide`,
      },
    ],
    nest: 'The embedding call of each SDK, its batch size and its answer shape handled by hand.',
  },
  {
    id: 'providers',
    principles: ['12f-3'],
    level: 'scale',
    label: 'The setup of every provider',
    summary:
      'Every driver is set up the same way: `{Driver}.configure(...)` for `main`, `{Driver}.named(name).configure(...)` or `{Driver}.create(name).configure(...)` for another, then `.native(...)`, `.hook(...)`, `.optional()` and `.attach()`. `.configure(...)` takes the options (`{ apiKey, model }`) or the driver’s config, read at the start: its FQN token (`LLM_OPENAI_CONFIG`), its class or an arrow returning it. A config reads `LLM_{DRIVER}_*`; a connection named other than `main` reads `LLM_{DRIVER}_{NAME}_*` (`LLM_OPENAI_SUMMARY_API_KEY`). Every driver gives its library every value itself, so `OPENAI_API_KEY` and the like are never read behind the config. `.native(...)` takes the library’s own options (retries, `fetch`, headers, credential providers); where it sets what the options set, the options win and a warning is logged. A setup left without `.attach()` is attached at the start. Each setup method is called once (`.hook(...)` may repeat) and none after the connection is built: a second call is `leyyo.core.setup.repeated-option`, a call after `.attach()` `leyyo.core.setup.attached`, an `.attach()` without `.configure(...)` `leyyo.llm.missing-options`; the fix of each names the driver’s own class (`LlmAnthropic.named(...)`), so the hint fits the line it points to. A name is kebab-case. Other servers with OpenAI’s chat API (DeepSeek, Groq, xAI, Together, vLLM, LM Studio) run on `@leyyo/llm-openai` with a `baseUrl`.',
    examples: [
      {
        id: 'llm-providers',
        title: 'Velo’s models in main.ts',
        intro:
          'Velo uses OpenAI by default, Anthropic for support, Azure OpenAI for data that must stay in the EU, Qwen in Asia and a local Ollama on laptops. One line per connection; the code that chats does not change with the provider.',
        kind: 'code',
        code: `// src/main.ts
import { LLM_OPENAI_CONFIG, LlmOpenai } from '@leyyo/llm-openai';
import { LLM_AZURE_OPENAI_CONFIG, LlmAzureOpenai } from '@leyyo/llm-azure-openai';
import { LLM_QWEN_CONFIG, LlmQwen } from '@leyyo/llm-qwen';
import { LLM_ANTHROPIC_CONFIG, LlmAnthropic } from '@leyyo/llm-anthropic';
import { LLM_GOOGLE_CONFIG, LlmGoogle } from '@leyyo/llm-google';
import { LLM_MISTRAL_CONFIG, LlmMistral } from '@leyyo/llm-mistral';
import { LLM_BEDROCK_CONFIG, LlmBedrock } from '@leyyo/llm-bedrock';
import { LLM_OLLAMA_CONFIG, LlmOllama } from '@leyyo/llm-ollama';

LlmOpenai.configure(LLM_OPENAI_CONFIG).attach(); // main: LLM_OPENAI_API_KEY, LLM_OPENAI_MODEL, ...
LlmAnthropic.named('support').configure(LLM_ANTHROPIC_CONFIG).attach(); // LLM_ANTHROPIC_SUPPORT_*
LlmAzureOpenai.named('eu').configure(LLM_AZURE_OPENAI_CONFIG).attach(); // _ENDPOINT, _API_VERSION, _DEPLOYMENT
LlmQwen.named('asia').configure(LLM_QWEN_CONFIG).attach(); // LLM_QWEN_ASIA_REGION=international
LlmGoogle.named('vertex').configure(LLM_GOOGLE_CONFIG).attach(); // LLM_GOOGLE_VERTEX_IS_VERTEX=true, _PROJECT, _LOCATION
LlmMistral.named('cheap').configure(LLM_MISTRAL_CONFIG).native({ retryConfig: { strategy: 'none' } }).attach();
LlmBedrock.named('aws').configure(LLM_BEDROCK_CONFIG).attach(); // region and credentials of @leyyo/cloud-aws
LlmOllama.named('local').configure(LLM_OLLAMA_CONFIG).optional().attach(); // the service starts without it

// Options instead of the environment, e.g. a compatible server:
LlmOpenai.create('groq')
  .configure({ baseUrl: 'https://api.groq.com/openai/v1', apiKey: groqKey, model: 'llama-3.3-70b-versatile' })
  .native({ maxRetries: 0 })
  .attach();`,
        result:
          'Every connection is in `llms` under its name; `LlmHost` opens each on its first call, or at the start when eager (no call to the providers; the memory model of the tests is eager by default), and closes them at shutdown.',
      },
      {
        id: 'llm-setup-errors',
        title: 'The support model, configured twice after a merge',
        intro:
          'Two branches each added a `.configure(...)` to the support model, and the merge kept both. The start stops with a key and a fix that names the driver’s own class, instead of one of them winning in silence. Nothing is opened, so no call leaves the process.',
        kind: 'run',
        logs: false,
        code: `import { DeveloperError } from '@leyyo/core';
import { LlmAnthropic } from '@leyyo/llm-anthropic';

// src/main.ts
try {
  LlmAnthropic.named('support')
    .configure({ apiKey: 'not-sent', model: 'claude-haiku-5-5' })
    .configure({ apiKey: 'not-sent', model: 'claude-sonnet-5-5' });
} catch (e) {
  if (!(e instanceof DeveloperError)) throw e;
  out('key', e.code);
  out('fix', e.params['fix']);
}`,
      },
    ],
    nest: 'A `useFactory` provider per client with `ConfigService.get(...)` per key, and the SDK’s own environment variables read behind it.',
  },
  {
    id: 'parts',
    principles: ['fail-fast'],
    level: 'scale',
    label: 'Images, files, recordings: refused, never dropped',
    summary:
      "A user message holds text, images (`{ type: 'image', mediaType, data }` inline or `{ type: 'image', url }`), files (`{ type: 'file', mediaType, data | url, name? }`: PDFs and other documents) and recordings (`{ type: 'audio', mediaType, data | url }` of an `audio/*` type); an assistant message reasoning, text and tool calls; a tool message the results. What a driver takes is in its flags: `hasImageUrls`, `fileTypes`, `hasFileUrls`, `audioTypes`, `hasAudioUrls`, `hasReasoning`, `hasReasoningBudget`, `hasPromptCache` and `hasEmbeddings`. The base refuses everything else before the call with the developer error `leyyo.llm.not-supported`, so a part is never left out in silence and the answer wrong without anyone knowing why; code may choose a path by the flags instead of by the provider’s name. As configured in the example (the flags can differ by model and API): every driver but Bedrock and Ollama takes images by URL; files are PDFs for OpenAI, Azure OpenAI and Mistral, PDFs and plain text for Anthropic, PDFs and `text/*` for Google, PDFs, CSV, Word, Excel, HTML, plain text and Markdown for Bedrock, none for Qwen and Ollama; files by URL on the Responses API, Anthropic, Google and Mistral; recordings on OpenAI’s Chat Completions, Azure OpenAI, Qwen, Google, Mistral and Bedrock, by URL on Qwen and Google; every driver has reasoning, a reasoning budget only Qwen, Anthropic, Google and Bedrock; prompt caching all but Mistral; embeddings all but Anthropic. The value lists are `LlmRoleItems` (`user`, `assistant`, `tool`), `LlmToolModeItems` (`auto`, `none`, `required`), `OpenaiApiItems` (`chat-completions`, `responses`) and `QwenRegionItems` (`international`, `china`).",
    examples: [
      {
        id: 'llm-parts',
        title: 'Send the damage photo to a model that can see it',
        intro:
          'A rider returns a bike and uploads a photo of a scratch. The local Ollama model is cheap but takes no image by URL; the service picks a connection by its flags, not by the name of the provider, so swapping a provider never breaks it. Had the service sent the photo to the local model anyway, the image would not have been dropped with the model left guessing: the call is refused before it leaves. The connections are only set up, never opened, so no call leaves the process.',
        kind: 'run',
        logs: false,
        code: `import { DeveloperError } from '@leyyo/core';
import { llms } from '@leyyo/llm';
import { LlmAnthropic } from '@leyyo/llm-anthropic';
import { LlmOllama } from '@leyyo/llm-ollama';

// src/main.ts
LlmOllama.named('local').configure({ model: 'qwen2.5:1.5b' }).attach();
LlmAnthropic.named('vision').configure({ apiKey: 'not-sent', model: 'claude-haiku-5-5' }).attach();

// src/returns/damage-report.service.ts
function modelForPhotos() {
  const candidates = [llms.get('local'), llms.get('vision')]; // the cheapest first
  return candidates.find((connection) => connection.hasImageUrls);
}

out('picked', modelForPhotos()?.name);

// the same photo sent to the local model, without asking the flags
const photo = { role: 'user' as const, content: [{ type: 'text' as const, text: 'Is this bike damaged?' }, { type: 'image' as const, url: 'https://velo.example/returns/b-17.jpg' }] };
try {
  await llms.get('local').chat({ messages: [photo] });
} catch (e) {
  if (e instanceof DeveloperError) out('key', e.code);
}`,
      },
    ],
    nest: 'Whatever the chosen SDK does: one drops a part it cannot send, another fails at the provider with its own error.',
  },
  {
    id: 'reasoning',
    level: 'scale',
    label: 'Reasoning, prompt caching, usage and cost',
    summary:
      '`reasoning: { effort }` (`low`, `medium`, `high`) or `{ budgetTokens }` (at least 1024; not both) asks a reasoning model to think first; a provider of budgets gets the budget of an effort, `LLM_REASONING_BUDGETS` (`low` 1024, `medium` 4096, `high` 16384; the efforts are `LlmReasoningEffortItems`, the finish reasons `LlmFinishItems`). The reasoning comes back joined in `reasoning`, as `reasoning` chunks of a stream and as reasoning parts first in the answer’s message, with the provider’s `signature` (or its encrypted `data`), which goes back with the next chat where the provider needs it (Anthropic, Bedrock). `promptCache: true` caches the prefix (the system prompt, the tools and every message but the last): with markers where the provider needs them (Anthropic `cache_control`, Bedrock `cachePoint`), as it is where the provider caches on its own; Mistral refuses it. The usage has `inputTokens` and `outputTokens`, and where the provider gives them `cachedInputTokens`, `cacheWriteTokens` and `reasoningTokens`; with `prices` in the options (per million tokens: `input`, `output`, `cachedInput?`, `cacheWrite?`, looked up by the model that answered, then the one asked for), a priced model’s usage has its `cost`.',
    examples: [
      {
        id: 'llm-reasoning',
        title: 'What a route suggestion costs',
        intro:
          'Finance asked what the route planner costs per question, and nobody could answer without a spreadsheet. With the model’s prices in the options, every usage carries its cost. Here the model thinks one sentence first; the memory model plays the model and counts a word as a token.',
        kind: 'run',
        logs: false,
        code: `import { llms } from '@leyyo/llm';
import { LlmHost } from '@leyyo/llm'; // hide
import { LlmMemory } from '@leyyo/llm/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

// src/main.ts
const prices = { 'velo-small': { input: 0.25, output: 2, cachedInput: 0.025 } }; // prices per million tokens, in the options of the connection
LlmMemory.configure({ model: 'velo-small', prices }).attach(); // hide
const app = await testKit.app({ classes: [LlmHost] }); // hide
llms.get(LlmMemory).native.replies.push({ reasoning: 'Moda to Kadikoy is flat along the coast.', text: 'Take the coast road; a City Glide is enough.' }); // hide

// src/routes/route-planner.service.ts: a rider asks for a route
const answer = await llms.get().chat({
  system: 'You plan bike routes in Istanbul for customers of Velo.',
  messages: [{ role: 'user', content: 'Which bike from Moda to Kadikoy?' }],
  reasoning: { effort: 'low' },
  promptCache: true, // the system prompt is the same for every rider
});
out('text', answer.text);
out('reasoning', answer.reasoning);
out('usage', answer.usage);
out('the parts of the message', answer.message.content.map((p) => p.type)); // hide
await app.stop(); // hide`,
      },
    ],
    nest: 'Each SDK’s own reasoning and caching options and its own usage shape; the cost computed by hand per provider.',
  },
  {
    id: 'errors',
    level: 'scale',
    label: 'Errors by class',
    summary:
      'Every driver maps its library’s errors to the same classes, the library’s error as their cause: `LlmUnavailableError` (503: not reachable, overloaded, 5xx, a connection that is not open), `LlmTimeoutError` (504), `LlmQuotaError` (429; `retryAfterMs` in its params when the provider says when), `LlmAuthenticationError` (credentials refused, no right to the model), `LlmRequestError` (an unknown model, a prompt too long, a tool or schema refused), `LlmOutputError` (502: output or tool arguments that are not JSON of the schema), `LlmStepLimitError`, `LlmCancelledError` and `LlmProviderError` (anything else). Their params carry the connection (`llm`) and the operation (`op`: `chat`, `stream`, `run`, `embed`, `ping`), with a `reason` where one class has several causes (`LlmRequestError`: `unknown-model`, `embedding-family`, `reasoning-family`, `image-format`; `LlmOutputError`: `not-json`, `not-of-schema`, `tool-arguments`; `LlmProviderError`: `truncated`, `no-answer`, `vector-count`; `LlmUnavailableError`: `not-connected`; `LlmTimeoutError`: `UND_ERR_HEADERS_TIMEOUT`, `UND_ERR_BODY_TIMEOUT`, the limits of Node’s `fetch`) and `retryAfterMs` on an `LlmQuotaError`, never a prompt or an answer. The HTTP status comes from the class, never from a driver, so a caller of the service gets the same answer whatever provider sits behind it. A conversation that starts with an assistant message is `leyyo.llm.invalid-request`; a call after the application stopped is `LlmUnavailableError` with the reason `not-connected` (503); `LlmStepLimitError` carries `maxSteps`. A tool that throws in `run` is logged, and the model gets `The tool failed.` as an error result: the error’s message may hold data of the application, so it never reaches the provider, and the loop goes on. Tool arguments a driver cannot read as a JSON object fail the answer with `LlmOutputError`, so no tool runs with `{}`. Mistakes in the code are developer errors with a key: `leyyo.llm.invalid-request`, `no-model`, `not-supported`, `no-embeddings`, `not-open`, `invalid-options`, `invalid-name`; of the setup `missing-options` (and `leyyo.core.config.no-config`, `leyyo.core.config.wrong-config`, the same keys in every area, `leyyo.core.setup.repeated-option`, `leyyo.core.setup.attached`, whose fix names the driver’s class); of the pool `not-found`, `wrong-class`, `duplicate-name`.',
    examples: [
      {
        id: 'llm-errors',
        title: 'A model name from an old config',
        intro:
          'Someone set `velo-large` in the settings of the booking assistant, a model the connection does not serve, and every rider got “something went wrong”. The call fails with a class the service can tell apart, and its reason, so the log says what to fix. The memory model plays a provider that serves only `velo-small`.',
        kind: 'run',
        logs: false,
        code: `import { LlmRequestError, llms } from '@leyyo/llm';
import { LlmHost } from '@leyyo/llm'; // hide
import { LlmMemory } from '@leyyo/llm/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

LlmMemory.configure({ model: 'velo-small', models: ['velo-small'] }).attach(); // hide
const app = await testKit.app({ classes: [LlmHost] }); // hide

// src/booking/booking-assistant.service.ts: the model name came from the settings
try {
  await llms.get().chat({ model: 'velo-large', messages: [{ role: 'user', content: 'Book the Trail Blazer for tomorrow.' }] });
} catch (e) {
  if (!(e instanceof LlmRequestError)) throw e;
  out('error', e.name);
  out('reason', e.params.reason);
}
await app.stop(); // hide`,
      },
      {
        id: 'llm-errors-tool',
        title: 'A tool that throws, with a customer’s e-mail in its error',
        intro:
          'The booking tool fails because the shop is closed, and its error holds the customer’s e-mail. Sending that to a provider would send personal data out of the service, so the error is logged in the service, the model only hears that the tool failed, and the loop goes on.',
        kind: 'run',
        logs: false,
        code: `import { DeveloperError } from '@leyyo/core';
import { llms } from '@leyyo/llm';
import { LlmHost } from '@leyyo/llm'; // hide
import { LlmMemory } from '@leyyo/llm/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

LlmMemory.configure({ model: 'velo-small' }).attach(); // hide
const app = await testKit.app({ classes: [LlmHost] }); // hide
llms.get(LlmMemory).native.replies.push({ toolCalls: [{ name: 'book_bike' }] }, 'Sorry, I could not book it.'); // hide

// src/booking/book-bike.tool.ts
const bookBike = {
  name: 'book_bike',
  description: 'Books a bike',
  execute: () => Promise.reject(new DeveloperError('velo.booking.closed-shop', { customer: 'ayse@velo.example' })),
};
// src/booking/booking-assistant.service.ts
const result = await llms.get().run({ messages: [{ role: 'user', content: 'Book the Trail Blazer for tomorrow.' }], tools: [bookBike] });
out('answer', result.response.text);
out('what the model got', result.messages.at(-2)); // hide
await app.stop(); // hide`,
      },
    ],
    nest: 'The SDK’s errors reach the exception filter as they are, a class per provider, mapped by hand where it matters.',
  },
  {
    id: 'timeouts',
    level: 'scale',
    label: 'Timeouts, cancelling and retries',
    summary:
      'Every call has a ceiling that only stops it from waiting forever (a half-open connection, a server that stalls after its headers), never one that cuts normal work short: `timeoutMs` for a chat or an embedding (10 minutes, `LLM_DEFAULT_TIMEOUT_MS`: long answers of reasoning models take minutes), `streamIdleTimeoutMs` for the wait for each chunk of a stream (2 minutes, `LLM_DEFAULT_STREAM_IDLE_TIMEOUT_MS`), `pingTimeoutMs` for the health check (15 seconds, `LLM_DEFAULT_PING_TIMEOUT_MS`); 0 turns one off. None of the libraries bounds a body that stalls on its own, so the base races every call and aborts its signal, and gives the timeout to the library too where it has the same kind. A timeout fails with `LlmTimeoutError`, the caller’s `signal` with `LlmCancelledError`; both reach the provider’s request. Node’s `fetch` (undici) has limits of its own below `timeoutMs`: 5 minutes for the headers of an answer and 5 minutes between two parts of its body (`headersTimeout`, `bodyTimeout`), so a chat without streaming whose answer takes longer fails with them, whatever `timeoutMs` says. Since 2.0.29 of the base their codes (`UND_ERR_HEADERS_TIMEOUT`, `UND_ERR_BODY_TIMEOUT`), in the error or its causes and whichever SDK wraps them, are `LlmTimeoutError` too (the code in `reason`), for every driver, never `LlmUnavailableError`: one slow answer no longer marks an optional connection down (Ollama counted them as unavailable before). An SDK that retries a connection error (OpenAI, Anthropic, Mistral with `maxRetries` above 0) may send such a call again, billed twice, so an answer that may take more than 5 minutes is asked as a stream (`stream()`) or with `maxRetries: 0`. A stream counts only the wait for the provider: the time the caller takes with a chunk never does. `maxRetries` goes to each library’s own retry: `maxRetries` of OpenAI and Anthropic, the `httpOptions` retry of Google, `maxAttempts` of Bedrock, a backoff of about that many waits for Mistral; Ollama’s library has none, so more than 0 stops `connect` (`leyyo.llm.ollama.no-retries`). There is no retry policy of the LLM area: a shared retry is `@leyyo/util-retry`, a retry that must survive a restart a job of a queue. Why the ceilings are so generous: a reasoning model may think for minutes, and a limit that cuts a real answer short costs more than one that only ends a hang.',
    examples: [
      {
        id: 'llm-timeouts',
        title: 'A slow browser is not a slow provider',
        intro:
          'A rider on a train has a slow connection, and the first version of the idle limit ended her streams because writing to her took longer than the limit. The idle limit (`streamIdleTimeoutMs`, `LLM_OPENAI_STREAM_IDLE_TIMEOUT_MS` for OpenAI, 2 minutes by default) now counts only the wait for the provider: here it waits at most 30 ms for each chunk, the writing takes 60 ms each, and the stream still ends. The memory model stands in for the provider.',
        kind: 'run',
        logs: false,
        code: `import { llms } from '@leyyo/llm';
import { LlmHost } from '@leyyo/llm'; // hide
import { LlmMemory } from '@leyyo/llm/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

LlmMemory.configure({ model: 'velo-small', streamIdleTimeoutMs: 30 }).attach(); // hide
const app = await testKit.app({ classes: [LlmHost] }); // hide
llms.get(LlmMemory).native.replies.push('Returns are open until 22:00.'); // hide

// src/support/chat.controller.ts
const writeToRider = () => new Promise((resolve) => setTimeout(resolve, 60)); // a slow socket on a train
let text = '';
for await (const chunk of llms.get().stream({ messages: [{ role: 'user', content: 'Until when can I return a bike?' }] })) {
  if (chunk.type === 'text') text += chunk.text;
  if (chunk.type === 'done') out('finish', chunk.response.finish);
  await writeToRider();
}
out('text', text);
await app.stop(); // hide`,
      },
      {
        id: 'llm-retries',
        title: 'Limits and retries of a connection',
        intro:
          'Support answers must come within two minutes or not at all, and a busy provider is asked again twice before the rider sees an error. In the options, or in the environment of the driver’s config.',
        kind: 'code',
        code: `// src/main.ts
import { LlmAnthropic } from '@leyyo/llm-anthropic';
import { LlmQuotaError } from '@leyyo/llm';

LlmAnthropic.named('support')
  .configure({ apiKey, model: 'claude-haiku-5-5', timeoutMs: 120_000, streamIdleTimeoutMs: 30_000, maxRetries: 2 })
  .attach(); // or LLM_ANTHROPIC_SUPPORT_TIMEOUT_MS, _STREAM_IDLE_TIMEOUT_MS, _MAX_RETRIES

// src/support/chat.controller.ts
try {
  for await (const chunk of llm.stream({ messages, signal: request.signal })) {
    if (chunk.type === 'text') write(chunk.text);
  }
} catch (e) {
  if (e instanceof LlmQuotaError) return later(e.params.retryAfterMs); // when the provider said
  throw e;
}`,
        result:
          'A stalled stream ends with `LlmTimeoutError` after 30 seconds without a chunk; a request the client gave up ends with `LlmCancelledError`, and the provider stops generating.',
      },
    ],
    nest: 'The timeout of each SDK, which ends at the headers for most of them; a limit on the wait for each chunk is code of your own.',
  },
  {
    id: 'operations',
    principles: ['12f-11'],
    level: 'scale',
    label: 'Optional connections, health, metrics and hooks',
    summary:
      'Every connection is required: one that cannot open fails its first call, or the start when it is eager. `.optional()` lets the service run without it: when it cannot open, or a call finds the provider unavailable (`LlmUnavailableError`), it is logged once as down, a `ping` is tried in the background, and its calls fail at once with `LlmUnavailableError` until it answers; a timeout or refused credentials never mark it down. `LlmHost` gives every connection a non-critical health check, `llm-<name>`, whose `ping` makes one cheap call that needs the provider and the credentials (listing the models; Bedrock resolves its credentials), never a chat; `usedBy` lists the classes that inject it. `llmMetrics` measures through the core: `llm_operations_total{connection, op, result}`, `llm_operation_duration_seconds{connection, op}`, `llm_tokens_total{connection, model, kind}` and `llm_cost_total{connection, model}`; `op` is `connect`, `ping`, `chat`, `stream` or `embed` (`run` counts as its chats). Labels never hold a prompt, an answer or a tool argument. Both reach the endpoints once the application imports `@leyyo/app-infra`. `llms.hook(...)` takes an `LlmHook`, told when a connection opened (`SourceOpened`: how it was configured, its resolved options, where each key came from) and closed (`SourceClosed`), the API keys as HMAC digests (`SecretDigest`) with a `digestKey`, else left out; `.hook(...)` of a setup attaches one for that connection only. `llmMetrics` (`LlmMetrics`) is what the base measures with: `measured` (an `LlmOperation` and its `OperationResult`), `counted` (a `TokenKind`) and `costed`.',
    examples: [
      {
        id: 'llm-operations',
        title: 'What ops see of the support model',
        intro:
          'After a bill twice the usual size, ops wanted to know whether the support model is up, what it costs and how it was configured on each pod. The health check, the metrics and a hook give it, without a line in the support service. The metrics and health backends of `@leyyo/app-infra` and the provider are stood in for here; the box shows what they got.',
        kind: 'run',
        logs: false,
        code: `import { healthChecks, metricFactory, type HealthCheckSpec, type MetricLabels } from '@leyyo/core';
import { llms } from '@leyyo/llm';
import { LlmHost } from '@leyyo/llm'; // hide
import { LlmMemory } from '@leyyo/llm/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

// hide-start
const counted = new Map<string, number>();
const count = (name: string) => ({
  inc: (labels: MetricLabels, value = 1) => {
    const key = name + JSON.stringify(labels);
    counted.set(key, (counted.get(key) ?? 0) + value);
  },
  dec: () => undefined,
  observe: () => undefined,
});
metricFactory.use({ createCounter: (s) => count(s.name), createHistogram: (s) => count(s.name), createGauge: (s) => count(s.name) });
const checks: HealthCheckSpec[] = [];
healthChecks.use({ register: (c) => void checks.push(c), check: async () => ({ status: 'UP' }) });
const heard: unknown[] = [];
// hide-end
// src/main.ts
llms.hook({
  opened: (e) => heard.push({ event: 'opened', area: e.area, tech: e.tech, name: e.name, given: e.given, fields: e.fields }),
  closed: (e) => heard.push({ event: 'closed', name: e.name }),
});
// LlmOpenai.named('support').configure({ ...LLM_OPENAI_SUPPORT_OPTIONS, prices: { 'velo-small': { input: 0.25, output: 2 } } }).attach();
LlmMemory.named('support').configure({ model: 'velo-small', prices: { 'velo-small': { input: 0.25, output: 2 } } }).attach(); // hide
const app = await testKit.app({ classes: [LlmHost] }); // hide

// src/support/support.service.ts: a day of support
await llms.get('support').chat({ messages: [{ role: 'user', content: 'Where is the Moda shop?' }] });
await llms.get('support').embed({ model: 'velo-embed', inputs: ['Moda shop'] });
// hide-start
const check = checks.find((c) => c.name === 'llm-support');
out('the health check', { name: check?.name, critical: check?.critical, result: await check?.check(new AbortController().signal).then(() => 'UP', () => 'DOWN') });
out('the metrics', [...counted.entries()].filter(([key]) => !key.startsWith('llm_operation_duration')).map(([key, value]) => key + ' ' + value));
await app.stop();
out('the hook heard', heard);
// hide-end`,
      },
      {
        id: 'llm-optional',
        title: 'A local model the service can run without',
        intro:
          'Developers run Ollama on their laptops to save money, and forget to start it half the time. The service starts anyway; only the calls of that connection fail until it runs.',
        kind: 'code',
        code: `// src/main.ts
import { LLM_OLLAMA_CONFIG, LlmOllama } from '@leyyo/llm-ollama';

LlmOllama.named('local').configure(LLM_OLLAMA_CONFIG).optional().attach();`,
        result:
          'A refused connection is logged once as down and pinged in the background; until it answers, `chat`, `stream` and `embed` fail at once with `LlmUnavailableError`, and its health check says `required: false`.',
      },
    ],
    nest: 'A Terminus health indicator per provider, the counters and the cost table written by hand.',
  },
  {
    id: 'testing',
    level: 'scale',
    label: 'Testing a service with the memory model',
    summary:
      '`LlmMemory` of `@leyyo/llm/testing` is an `LlmBase` in the process, attached under the name the service uses in production. It has no config, so `.configure(...)` takes options only, with `models` (the models it answers as; another one is `LlmRequestError`) and `dimensions` (16 by default). It gives the replies pushed to `native.replies` first (a text, or `{ text, toolCalls, reasoning, finish }`), and answers on its own otherwise: JSON of the schema for structured output, a call of a tool the last user message names (or that is forced), the outputs of the tools after their results, the user’s text otherwise. A word is a token, so `maxTokens` cuts the answer with `length`, and `stop` cuts it too. It keeps every prompt, as the drivers receive it, in `native.prompts`, and takes every part, reasoning and caching. `llmSuite(file, { attach, unknownModel?, gaps? })` is the suite every driver passes: ping, a chat, a cut answer, a stream, a tool call, the loop, structured output, embeddings, an unknown model, a cancelled call, a closed model, zod tools and zod output.',
    examples: [
      {
        id: 'llm-testing',
        title: 'A test of the summary of a rental',
        intro:
          'The rental summary must stay five words and deterministic, and a test that calls a real provider is slow, costs money and never answers the same twice. The memory model answers what the test pushes; what the service sent is read from `native.prompts`.',
        kind: 'run',
        logs: false,
        code: `// test/rental-summary.test.ts
import { Injectable } from '@leyyo/core';
import { InjectLlm, LlmHost, llms, type LlmBase } from '@leyyo/llm';
import { LlmMemory } from '@leyyo/llm/testing';
import { testKit } from '@leyyo/test';

@Injectable()
class RentalSummary {
  @InjectLlm('summary')
  accessor llm!: LlmBase;

  async of(notes: string): Promise<string> {
    const answer = await this.llm.chat({ system: 'Summarize the rental in five words.', messages: [{ role: 'user', content: notes }], maxTokens: 5, temperature: 0 });
    return answer.text;
  }
}

const app = await testKit.app({
  classes: [RentalSummary, LlmHost],
  setup: () => void LlmMemory.named('summary').configure({ model: 'velo-small' }).attach(),
});
const memory = llms.get(LlmMemory, 'summary');
memory.native.replies.push('Three clean hours, Trail Blazer.');
out('the summary', await app.get(RentalSummary).of('Trail Blazer, Kadikoy, three hours, returned clean.'));
memory.native.replies.push({ text: 'Returned late with a flat tyre, charged 10 EUR extra.' });
const cut = await memory.chat({ messages: [{ role: 'user', content: 'x' }], maxTokens: 5 });
out('cut at five words', { text: cut.text, finish: cut.finish });
const sent = memory.native.prompts[0];
out('what the service sent', { model: sent?.model, system: sent?.system, maxTokens: sent?.maxTokens, temperature: sent?.temperature, messages: sent?.messages });
await app.stop();`,
      },
      {
        id: 'llm-suite',
        title: 'The suite of a driver',
        intro:
          'Every driver must behave the same, or the promise of one API breaks. The suite runs in a driver’s tests when the keys of the provider are set.',
        kind: 'code',
        code: `// test/suite.test.ts of a driver
import { testTool } from '@leyyo/core/testing';
import { llmSuite } from '@leyyo/llm-testing';
import { LlmAcme } from '../src/index.ts';

const env = testTool.envOf('LLM_ACME'); // { apiKey, model, ... } of LLM_ACME_API_KEY, LLM_ACME_MODEL, ...
if (env !== undefined) {
  llmSuite(import.meta.url, {
    attach: (name) => LlmAcme.create(name).configure({ ...env }).attach(),
    unknownModel: 'acme-does-not-exist',
    gaps: { embed: 'Acme makes no embeddings' },
  });
}`,
        result:
          'The same checks as every other driver, against the real provider; the offline tests of a driver answer in place of its API with `testKit.httpServer(handler)`.',
      },
    ],
    nest: 'The AI SDK’s `MockLanguageModel` for unit tests, or a provider overridden with a stub; no shared suite for integrations.',
  },
  {
    id: 'adapters',
    level: 'scale',
    label: 'LangChain and the AI SDK on a Leyyo connection',
    summary:
      '`@leyyo/llm-langchain` makes any connection a LangChain chat model and embeddings: `new LeyyoChatModel({ llm, model?, maxTokens?, temperature?, topP?, stop? })` and `new LeyyoEmbeddings({ llm, model?, dimensions? })`, so chains, agents, retrievers, `bindTools` and `withStructuredOutput` run on any driver. `@leyyo/llm-ai-sdk` makes it a Vercel AI SDK model (the specification `v4` of `@ai-sdk/provider`, the one of `ai` 7): `LeyyoLanguageModel`, `LeyyoEmbeddingModel` and `LeyyoProvider` for a provider registry. `llm` is the name of the connection in `llms` (or the connection itself), `main` when not given. The keys, the timeouts, the prices, the health check and the metrics stay the connection’s, whichever framework calls; the errors of `@leyyo/llm` pass through unchanged. What a Leyyo request has no place for is refused with a developer error (`leyyo.llm.langchain.unsupported`, `leyyo.llm.ai-sdk.unsupported`): a system message after the first, files by a provider’s id, `topK`, a `seed`, provider tools, never dropped.',
    examples: [
      {
        id: 'llm-langchain',
        title: 'A LangChain chain on the shop’s own connection',
        intro:
          'The search team wrote their retriever in LangChain before the rest of the service moved to leyyo, and nobody wants to rewrite it. `LeyyoChatModel` and `LeyyoEmbeddings` put it on the connection `main.ts` already set up, with its keys, timeouts, prices and metrics. The memory model stands in for the provider.',
        kind: 'run',
        logs: false,
        code: `import { llms } from '@leyyo/llm';
import { LlmHost } from '@leyyo/llm'; // hide
import { LlmMemory } from '@leyyo/llm/testing'; // hide
import { LeyyoChatModel, LeyyoEmbeddings } from '@leyyo/llm-langchain';
import { testKit } from '@leyyo/test'; // hide

LlmMemory.configure({ model: 'velo-small', embeddingModel: 'velo-embed' }).attach(); // hide
const app = await testKit.app({ classes: [LlmHost] }); // hide
const memory = llms.get(LlmMemory); // hide
memory.native.replies.push('The Kadikoy shop opens at 08:00.', '{"shop":"kadikoy","opensAt":"08:00"}'); // hide

// src/search/shop-hours.chain.ts
const model = new LeyyoChatModel({ temperature: 0.2 }); // the connection main
const answer = await model.invoke('When does the Kadikoy shop open?');
out('content', answer.content);
out('usage', answer.usage_metadata);

const Hours = { type: 'object', properties: { shop: { type: 'string' }, opensAt: { type: 'string' } }, required: ['shop', 'opensAt'], additionalProperties: false };
const hours = await model.withStructuredOutput(Hours, { name: 'hours' }).invoke('When does the Kadikoy shop open?');
out('hours', hours);

const vector = await new LeyyoEmbeddings({ dimensions: 4 }).embedQuery('city bike');
out('dimensions', vector.length);
out('the temperature the connection got', memory.native.prompts.at(-1)?.temperature); // hide
await app.stop(); // hide`,
      },
      {
        id: 'llm-ai-sdk',
        title: 'The AI SDK on a Leyyo connection',
        intro:
          'The web team knows the Vercel AI SDK and wants to keep writing `generateText`. The AI SDK’s calls work as they are, with the connection `summary` behind them.',
        kind: 'code',
        code: `// src/summary/summary.service.ts
import { createProviderRegistry, embedMany, generateText, streamText } from 'ai';
import { LeyyoEmbeddingModel, LeyyoLanguageModel, LeyyoProvider } from '@leyyo/llm-ai-sdk';

const model = new LeyyoLanguageModel({ llm: 'summary' }); // without model: the model of its options
const { text } = await generateText({ model, prompt: 'Summarize the rental of b-17 in five words.' });
const stream = streamText({ model, prompt: 'Describe the Volt City.' });

const { embeddings } = await embedMany({ model: new LeyyoEmbeddingModel({ llm: 'search' }), values: ['city bike', 'e-bike'] });
const registry = createProviderRegistry({ leyyo: new LeyyoProvider({ llm: 'summary' }) });`,
        result:
          'The AI SDK’s answer, stream and embeddings, made by the Leyyo connection with its timeouts, prices and metrics; an error of `@leyyo/llm` before the first piece of a stream rejects the call, a later one is an `error` part.',
      },
    ],
    nest: 'The AI SDK or LangChain used directly, with a setup of the provider of their own next to the rest of the application.',
  },
  {
    id: 'openai',
    level: 'scale',
    label: 'OpenAI’s Responses API and computer use',
    summary:
      "`@leyyo/llm-openai` runs on the Chat Completions API, which the compatible servers share. `preset` (`LLM_OPENAI_PRESET`, llm-openai 2.0.21) names a compatible provider and gives the address of its API: `deepseek`, `groq`, `openrouter`, `together`, `xai`, as in `.configure({ preset: 'groq', apiKey, model: 'llama-3.3-70b-versatile' })`. `baseUrl` wins over it, an unknown preset stops the config load, and the model stays the application’s, since the providers rename theirs too often for a default. `api: 'responses'` (`LLM_OPENAI_API=responses`) runs a connection on the Responses API instead: the system prompt is its `instructions`, the reasoning comes back as its summary, PDFs go by URL too, and only it has the built-in tools given to every call of the connection, `webSearch: true` and `fileSearchStores` (on Chat Completions they stop `connect`); it has no stop sequences and takes no recordings. Azure OpenAI inherits it, Qwen refuses it. `computerUse: { displayWidth, displayHeight, environment }` (`OpenaiComputerEnvironmentItems`: `browser`, `mac`, `windows`, `linux`, `ubuntu`; options only, Responses API only) adds OpenAI’s computer use tool: a computer call comes back as a tool call named `openaiComputer.toolName` (`computer`), read with `openaiComputer.callOf(call)` as an `OpenaiComputerCall` (`actions`, `safetyChecks`, `itemId`); after running the actions the application sends `openaiComputer.resultOf(call, screenshot, acknowledged?)` in a tool message. `run` stops at a computer call, since no handler has its name.",
    examples: [
      {
        id: 'llm-openai-setup',
        title: 'Research and a browser for the back office',
        intro:
          'The partnerships team wants a model that searches the web for new bike suppliers, and ops one that can click through the old back office. Two connections on the Responses API, since only it has those tools.',
        kind: 'code',
        code: `// src/main.ts
import { LlmOpenai } from '@leyyo/llm-openai';

LlmOpenai.named('research').configure({ apiKey, model: 'gpt-5', api: 'responses', webSearch: true }).attach();
LlmOpenai.named('browser')
  .configure({
    apiKey,
    model: 'computer-use-preview',
    api: 'responses',
    computerUse: { displayWidth: 1280, displayHeight: 800, environment: 'browser' },
  })
  .attach();`,
        result:
          '`research` searches the web on every call; `browser` answers with computer calls for the application to run.',
      },
      {
        id: 'llm-openai-computer',
        title: 'Extend a rental in the old back office',
        intro:
          'The old back office has no API, only a web page, and someone extended rentals there by hand every evening. The model answers with a computer call; `run` stops there, since only the application can click, and sends the screenshot back, and the model goes on. The memory model gives the call the Responses API would give; `clickAndShoot` stands for Playwright.',
        kind: 'run',
        logs: false,
        code: `import { llms, type LlmMessage } from '@leyyo/llm';
import { LlmHost } from '@leyyo/llm'; // hide
import { LlmMemory } from '@leyyo/llm/testing'; // hide
import { openaiComputer } from '@leyyo/llm-openai';
import { testKit } from '@leyyo/test'; // hide

LlmMemory.named('browser').configure({ model: 'computer-use-preview' }).attach(); // hide
const app = await testKit.app({ classes: [LlmHost] }); // hide
// hide-start
llms.get(LlmMemory, 'browser').native.replies.push(
  { toolCalls: [{ id: 'call_1', name: 'computer', input: { actions: [{ type: 'click', x: 640, y: 120, button: 'left' }], safetyChecks: [], itemId: 'cu_1' } }] },
  'The rental of b-17 is extended to 18:00.',
);
// hide-end
const clickAndShoot = async () => ({ type: 'image' as const, url: 'https://velo.example/shots/after-click.png' }); // hide

// src/back-office/back-office.agent.ts
const backOffice = llms.get('browser'); // the connection named browser
const messages: LlmMessage[] = [{ role: 'user', content: 'Extend the rental of b-17 to 18:00 in the back office.' }];
const turn = await backOffice.run({ messages, tools: [] }); // stops at the computer call
const call = turn.response.toolCalls[0]!;
const computer = openaiComputer.callOf(call);
out('actions', computer.actions);

const result = openaiComputer.resultOf(call, await clickAndShoot());
const next = await backOffice.chat({ messages: [...turn.messages, { role: 'tool', content: [result] }] });
out('answer', next.text);
out('the result sent back', result); // hide
await app.stop(); // hide`,
      },
    ],
    nest: 'OpenAI’s SDK used directly for the Responses API and its computer calls, or tools such as Stagehand around Playwright.',
  },
  {
    id: 'own-driver',
    principles: ['solid-d', 'solid-l'],
    level: 'extend',
    label: 'A driver of your own',
    summary:
      'A driver extends `LlmBase<Client, Options>` and its setup `LlmSetup`, made with its name, an `LlmFactory` that creates the driver from its `LlmSettings`, the driver’s config class (none without one) and the driver’s class name (`LlmDesk`), which the errors of the setup name in their fix; the base does everything around the provider: it checks every request and refuses what the flags do not allow, fills the defaults, turns zod schemas into JSON Schema, runs the tool loop, races every call against its timeout, parses and validates structured output, adds the cost, measures and tells the hooks. The driver writes `open` (make the client, no call), `shut`, `check` (one cheap call for the health check, given an `LlmCheck`), `complete` (an `LlmPrompt` in, its messages `LlmPromptMessage`, its tools `LlmPromptTool` and its `LlmPromptOutput` checked and filled in; an `LlmReply` out), `streamReply` (`LlmDelta`s: `reasoning` and `text`, then one `reply`), `embedTexts` (an `LlmEmbedding` in, `LlmEmbedded` out, or `this.noEmbeddings()`) and `errorClassOf`, which picks the class of a library error (an `LlmErrorClass`) (`statusClassOf(status)` maps the HTTP statuses); every call gets the `signal` it must pass on, and `timeoutMs` for a library that takes one. It overrides only the flags its provider differs in. `toolCallOf(id, name, args)` reads tool arguments into a call (`LlmOutputError` when they are not a JSON object), `budgetOf(reasoning)` gives the budget of an effort, `truncated()` the error of a cut stream, `libraryOptionsOf(own, defaults)` merges `.native(...)` with the options. `@leyyo/llm-testing` gives it `llmSuite` (it loads Vitest; `@leyyo/llm/testing` with `LlmMemory` loads without it). A driver says in `static defaultEager` whether its connections open at the start when neither their `eager` nor the area’s key decides: `false` on `LlmBase`, `true` on `LlmMemory`, which opens nothing real.',
    examples: [
      {
        id: 'llm-own-driver',
        title: 'The front desk’s answer list as a model',
        intro:
          'The front desk keeps a list of answers to the questions riders ask most, behind an old API that hangs on anything else. As a driver it gets everything else from the base: the checks, the tool loop, the metrics and the timeout that ends the hang. The rest of the service talks to it as to any model.',
        kind: 'run',
        logs: false,
        code: `import type { HookSet } from '@leyyo/core';
import { LlmBase, LlmSetup, LlmTimeoutError, llms, type LlmCheck, type LlmDelta, type LlmEmbedded, type LlmErrorClass, type LlmHook, type LlmOptions, type LlmPrompt, type LlmReply, type LlmSettings } from '@leyyo/llm';
import { LlmHost } from '@leyyo/llm'; // hide
import { testKit } from '@leyyo/test'; // hide

// src/llm/llm-desk.ts
interface DeskClient { readonly answers: ReadonlyMap<string, string> }
interface LlmDeskOptions extends LlmOptions { readonly answers: Readonly<Record<string, string>> }
class LlmDeskSetup extends LlmSetup<LlmDesk, LlmDeskOptions> {}

class LlmDesk extends LlmBase<DeskClient, LlmDeskOptions> {
  override readonly hasEmbeddings: boolean = false;

  static create(name?: string): LlmDeskSetup {
    return new LlmDeskSetup(name, (settings, n, _library, hooks) => new LlmDesk(n, settings, hooks), undefined, 'LlmDesk');
  }

  protected constructor(name: string, settings: LlmSettings<LlmDeskOptions, LlmDeskOptions>, hooks?: HookSet<LlmHook>) {
    super('desk', name, settings, undefined, hooks);
  }

  protected async open(): Promise<DeskClient> {
    return { answers: new Map(Object.entries(this.resolved().answers)) }; // no call to the provider
  }
  protected async shut(): Promise<void> {}
  protected async check(_client: DeskClient, _check: LlmCheck): Promise<void> {}

  protected async complete(client: DeskClient, prompt: LlmPrompt): Promise<LlmReply> {
    const last = prompt.messages.at(-1);
    const question = last?.role === 'user' ? last.content.map((p) => (p.type === 'text' ? p.text : '')).join(' ') : '';
    const answer = client.answers.get(question);
    if (answer === undefined) {
      await new Promise((resolve) => prompt.signal.addEventListener('abort', resolve)); // a provider that stalls
    }
    return { model: prompt.model, content: [{ type: 'text', text: answer ?? '' }], finish: 'stop', usage: { inputTokens: question.split(' ').length, outputTokens: (answer ?? '').split(' ').length } };
  }

  protected async *streamReply(client: DeskClient, prompt: LlmPrompt): AsyncIterable<LlmDelta> {
    const reply = await this.complete(client, prompt);
    for (const part of reply.content) if (part.type === 'text') yield { type: 'text', text: part.text };
    yield { type: 'reply', reply };
  }

  protected async embedTexts(): Promise<LlmEmbedded> {
    throw this.noEmbeddings();
  }

  protected errorClassOf(e: unknown): LlmErrorClass | undefined {
    const status = typeof e === 'object' && e !== null && 'status' in e ? Number(e.status) : undefined;
    return status === undefined ? undefined : this.statusClassOf(status);
  }
}

// src/main.ts
LlmDesk.configure({ model: 'desk-1', timeoutMs: 50, answers: { 'Where is the Moda shop?': 'Moda shop is at Moda Caddesi 12.' } }).attach();
const app = await testKit.app({ classes: [LlmHost] }); // hide

// src/support/support.service.ts: the desk is the main model now
const known = await llms.get().chat({ messages: [{ role: 'user', content: 'Where is the Moda shop?' }] });
out('text', known.text);
out('usage', known.usage);

try {
  await llms.get().chat({ messages: [{ role: 'user', content: 'Can I bring my dog?' }] });
} catch (e) {
  if (e instanceof LlmTimeoutError) out('stalled', e.params);
}
await app.stop(); // hide`,
      },
    ],
    nest: 'A service of your own around the client; nothing it shares with the services of other providers.',
  },
];

/** The setup of a connection, the same for every driver. */
export const LLM_SETUP: readonly { method: string; takes: string }[] = [
  {
    method: '{Driver}.configure(value)',
    takes:
      'the setup of `main`, configured: the options, or the config (FQN token, class or arrow), read at the start',
  },
  {
    method: '{Driver}.named(name).configure(value)',
    takes:
      'the same for a connection with a name (kebab-case); its config reads `LLM_{DRIVER}_{NAME}_*`',
  },
  {
    method: '{Driver}.create(name?)',
    takes: 'the setup itself, for the chain written out: `.configure(...)` is then required, once',
  },
  {
    method: '.native(options)',
    takes:
      'optional, once: the library’s own options (retries, `fetch`, headers, credential providers); the options win over them',
  },
  {
    method: '.optional()',
    takes:
      'optional, once: the service starts without the connection; it is tried again in the background',
  },
  {
    method: '.hook(hook, options?)',
    takes: 'optional, repeatable: a hook of this connection only (an `LlmHook` or a transport)',
  },
  {
    method: '.attach()',
    takes:
      'adds the connection to `llms` and returns it; a setup left without it is attached at the start',
  },
];

/** The options every driver shares, with their keys. */
export const LLM_OPTIONS: readonly { option: string; key: string; does: string }[] = [
  { option: 'model', key: 'MODEL', does: 'the model of a chat that names none' },
  {
    option: 'embeddingModel',
    key: 'EMBEDDING_MODEL',
    does: 'the model of an embedding that names none',
  },
  { option: 'rerankModel', key: 'RERANK_MODEL', does: 'the model of a reranking that names none' },
  {
    option: 'maxTokens',
    key: 'MAX_TOKENS',
    does: 'the most tokens of an answer when a call gives none',
  },
  {
    option: 'timeoutMs',
    key: 'TIMEOUT_MS',
    does: 'how long a chat or an embedding may take; 10 minutes, 0 turns it off',
  },
  {
    option: 'streamIdleTimeoutMs',
    key: 'STREAM_IDLE_TIMEOUT_MS',
    does: 'how long a stream may wait for its next chunk; 2 minutes, 0 turns it off',
  },
  {
    option: 'pingTimeoutMs',
    key: 'PING_TIMEOUT_MS',
    does: 'how long the health check may take; 15 seconds, 0 turns it off',
  },
  {
    option: 'maxRetries',
    key: 'MAX_RETRIES',
    does: 'the retries of the library, with its own backoff; its default when not given, 0 turns them off',
  },
  {
    option: 'eager',
    key: 'EAGER',
    does: 'opens the connection at the start instead of on its first call; off (on for `LlmMemory`), `LLM_EAGER` wins',
  },
  {
    option: 'prices',
    key: '',
    does: 'options only: the prices of the models per million tokens (`input`, `output`, `cachedInput?`, `cacheWrite?`), for the `cost`',
  },
];

/** What a connection does. */
export const LLM_MEMBERS: readonly { member: string; does: string }[] = [
  {
    member: 'chat(request)',
    does: 'sends a chat, answers `{ model, message, text, reasoning?, toolCalls, finish, usage, output? }`',
  },
  {
    member: 'stream(request)',
    does: '`reasoning` and `text` chunks as they come, then one `done` chunk with the whole answer',
  },
  {
    member: 'run(request)',
    does: 'the tool loop: runs the tools with `execute` until the model answers without one (`maxSteps`, 10); `{ response, steps, messages, usage }`',
  },
  { member: 'embed(request)', does: 'one vector per input, `{ model, vectors, inputTokens }`' },
  { member: 'ping()', does: 'one cheap call to the provider, never a chat: the health check' },
  {
    member: 'connect() / close()',
    does: 'opens (no call to the provider) and closes the client; `LlmHost` calls them',
  },
  {
    member: 'native',
    does: 'the client of the library, for what Leyyo does not offer; `leyyo.llm.not-open` before the start',
  },
  { member: 'name, tech, model, embeddingModel, isConnected', does: 'what the connection is' },
  {
    member: 'hasImageUrls, fileTypes, hasFileUrls, audioTypes, hasAudioUrls',
    does: 'the parts it takes beyond text',
  },
  {
    member: 'hasReasoning, hasReasoningBudget, hasPromptCache, hasEmbeddings',
    does: 'the features it takes',
  },
  {
    member: 'mapError(e, op?)',
    does: 'turns an error of the library into an error class of the package, the original as its cause',
  },
];

/** What a chat request takes. */
export const LLM_REQUEST: readonly { field: string; does: string }[] = [
  {
    field: 'messages',
    does: 'the messages so far, the first from the user: `user`, `assistant`, `tool`',
  },
  { field: 'system', does: 'the system prompt' },
  { field: 'model', does: 'another model of the same provider' },
  {
    field: 'tools, toolChoice',
    does: 'the tools the model may call; `auto`, `none`, `required` or `{ name }`',
  },
  { field: 'maxTokens, temperature, topP, stop', does: 'the limits of the answer' },
  { field: 'output', does: '`{ name?, schema }`: structured output, parsed into `output`' },
  { field: 'reasoning', does: '`{ effort }` or `{ budgetTokens }`' },
  { field: 'promptCache', does: 'caches the prefix of the prompt' },
  { field: 'signal', does: 'cancels the call (`LlmCancelledError`)' },
  { field: 'maxSteps', does: '`run` only: the most chats of the loop, 1 to 100' },
];
