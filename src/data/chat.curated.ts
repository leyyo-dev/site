/**
 * The chat page (`/chat/`): messages to people and channels on messaging applications through
 * `@leyyo/chat` and its drivers (WhatsApp, Telegram, Telegram Gateway, Slack, Microsoft Teams,
 * Discord), in leyyo/chat-mono. Every package is experimental and no driver has sent a message on
 * a real account yet, so the examples are quotes of the READMEs (`kind: 'code'`) and nothing here
 * is run.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

/** One driver of the table at the top of the page. */
export interface ChatDriver {
  readonly pkg: string;
  readonly cls: string;
  readonly to: string;
  readonly contents: string;
  readonly code: string;
  readonly reports: string;
}

export const CHAT_DRIVERS: readonly ChatDriver[] = [
  {
    pkg: '@leyyo/chat-whatsapp',
    cls: 'ChatWhatsapp',
    to: 'a phone number',
    contents: 'text, template, image, video, audio, document, one button',
    code: 'its own form (an authentication template)',
    reports: 'yes',
  },
  {
    pkg: '@leyyo/chat-telegram',
    cls: 'ChatTelegram',
    to: 'a chat id, `@channel`',
    contents: 'text, image, video, audio, document, buttons',
    code: 'a text, with a copy button',
    reports: 'no',
  },
  {
    pkg: '@leyyo/chat-telegram-gateway',
    cls: 'ChatTelegramGateway',
    to: 'a phone number',
    contents: 'only codes',
    code: 'its own form',
    reports: 'yes',
  },
  {
    pkg: '@leyyo/chat-slack',
    cls: 'ChatSlack',
    to: 'a channel, a user',
    contents: 'text, image, buttons',
    code: 'a text',
    reports: 'no',
  },
  {
    pkg: '@leyyo/chat-teams',
    cls: 'ChatTeams',
    to: 'the name of a webhook',
    contents: 'text, image, buttons',
    code: 'a text',
    reports: 'no',
  },
  {
    pkg: '@leyyo/chat-discord',
    cls: 'ChatDiscord',
    to: 'a channel, `user:<id>`, the name of a webhook',
    contents: 'text, image, buttons',
    code: 'a text',
    reports: 'no',
  },
];

export const CHAT_SECTIONS: readonly PiiSink[] = [
  {
    id: 'send',
    principles: ['inversion-of-control'],
    level: 'build',
    label: 'A connection and a message',
    summary:
      'An application sends chat messages through a named connection of `@leyyo/chat`, whatever the application at the other end: every driver has the same `send(message)`, setup, lifecycle, pool, message checks, call limit, health check, metrics and errors, in the shape of `@leyyo/sms` and `@leyyo/email`. A connection is set up once in `main.ts` (`ChatWhatsapp.configure(CHAT_WHATSAPP_CONFIG).attach()` reads `CHAT_WHATSAPP_*`), opens on its first send and is closed by the lifecycle; a class takes it with `@InjectChat(name?)`, other code with `chats.get(name?)`. The drivers call the providers’ JSON APIs through `HttpClient` of `@leyyo/http`, without an SDK, so the application attaches an http-client provider (`@leyyo/http-fetch`, `@leyyo/http-axios`).\n\n`send({ to, ... })` takes one content: a `text`, a `template` (`{ id, language?, data? }`, kept by the provider) or a `code`. `media` (`{ kind, url, name? }`: an `image`, `video`, `audio` or `document` by its `https://` address, the `text` as its caption) and `buttons` (`[{ label, url }]`, link buttons below the text) go with it; `reference` is the caller’s own id of the message, for the providers that send it back in their reports. `to` is one recipient or several, in the form of the driver; one given twice is sent once. No driver reads marks in a text: Slack’s `<!channel>` and Discord’s `@everyone` call nobody, since a text of a user must never become a mention or a link (WhatsApp alone shows its own `*bold*`).\n\nAll of it is experimental: every driver has run against a fake of its provider, and none has sent a message on a real account yet.',
    examples: [
      {
        id: 'chat-send',
        title: 'Tell the rider on WhatsApp that the bike is ready',
        intro:
          'Velo’s riders in one country read WhatsApp more than SMS. The notifier takes the connection by injection and never names the provider; `main.ts` attaches WhatsApp.',
        kind: 'code',
        source: 'chat-mono/workspaces/base/README.md',
        result: 'the rider gets “Your bike is ready at the station.” with the photo of the bike',
        code: `// src/main.ts
import { FetchProvider } from '@leyyo/http-fetch';
import { CHAT_WHATSAPP_CONFIG, ChatWhatsapp } from '@leyyo/chat-whatsapp';

FetchProvider.create().client({ timeoutMs: 30_000 }).attach();
ChatWhatsapp.configure(CHAT_WHATSAPP_CONFIG).attach(); // \`main\`, CHAT_WHATSAPP_*

// src/rentals/rental-notifier.service.ts
import { Injectable } from '@leyyo/core';
import { InjectChat, type ChatBase } from '@leyyo/chat';

@Injectable()
class RentalNotifier {
  @InjectChat()
  accessor chat!: ChatBase;

  async ready(phone: string, photoUrl: string): Promise<void> {
    await this.chat.send({
      to: phone,
      text: 'Your bike is ready at the station.',
      media: { kind: 'image', url: photoUrl },
    });
  }
}`,
      },
    ],
    nest: 'No module of its own: the SDK of each application (`whatsapp`, `node-telegram-bot-api`, `@slack/web-api`, `discord.js`) wrapped in a provider by hand, each with its own message shape, errors and retries.',
  },
  {
    id: 'features',
    principles: ['fail-fast'],
    level: 'build',
    label: 'What a provider takes: features',
    summary:
      '`features` of a connection lists what its provider takes: `text`, `template`, `image`, `video`, `audio`, `document`, `buttons`, `code`. Anything else is refused before the call, `ChatInvalidError` (400) with the `field`, never dropped or replaced silently: an image sent over a provider without images fails in the first test, not unseen at a customer for weeks. Code that serves several applications asks first and decides. The one thing the base replaces is a one-time code (below).',
    examples: [
      {
        id: 'chat-features',
        title: 'Send the photo only where it can be shown',
        intro:
          'The same notifier serves the WhatsApp riders and the Teams channel of the station staff; Teams takes images, a future connection may not. It asks the connection instead of guessing.',
        kind: 'code',
        source: 'chat-mono/workspaces/base/README.md',
        result: 'with `image` in `features` the photo goes along; without it, only the text',
        code: `// src/rentals/rental-notifier.service.ts
import { chats } from '@leyyo/chat';

const chat = chats.get();
const media = chat.features.includes('image') ? { media: { kind: 'image', url } as const } : {};
await chat.send({ to, text, ...media });`,
      },
    ],
    nest: 'Each SDK fails, or ignores a field, in its own way; a check of what the provider takes is code of your own.',
  },
  {
    id: 'codes',
    principles: ['secure-by-default'],
    level: 'build',
    label: 'One-time codes',
    summary:
      'A one-time code is a content of its own, `code: { value, language?, validityMs?, text? }`, not a text, so the sign-in writes the same line for every driver and does not know the application the code goes to. **The provider has a form for codes** (`features` has `code`: WhatsApp, Telegram Gateway): the code goes in that form and the provider writes the words; WhatsApp and Telegram Gateway refuse a code sent as a text. **It has none** (Slack, Discord, Teams, a Telegram bot): the base writes a text with the code, its validity in whole minutes and the warning not to share it (“482913 is your verification code. It is valid for 5 min. Do not share it with anyone.”); the Telegram bot adds a button that copies the code.\n\nThe words are texts of the package, `leyyo.chat.ChatCode` with the keys `text` and `text-with-validity`, in the `language` of the code, else that of the call, else English. The package ships English; an application adds its languages, or its own words, in its `src/assets/i18n/{language}.json`, without code. `code.text` gives the whole text for one message and must hold the code.\n\nA code is 4 to 15 characters without spaces and goes to one recipient. It never stands in an error, a metric or a log line of the package. Making it, keeping its hash, counting the tries and checking it stay with the application: the package only delivers it. **Send it to a person, never to a channel: everybody there reads it**, and the package cannot tell a channel from a person.',
    examples: [
      {
        id: 'chat-codes',
        title: 'One line for the sign-in code, in Turkish',
        intro:
          'Velo signs its customers in with a code: on WhatsApp in one country, by a Telegram bot in another. The sign-in writes one line; the Turkish words are a language file of the application.',
        kind: 'code',
        source: 'chat-mono/workspaces/base/README.md',
        result:
          'WhatsApp sends its approved authentication template; the Telegram bot sends “Doğrulama kodunuz 482913. 5 dakika geçerlidir. Kimseyle paylaşmayın.” with a copy button',
        code: `// src/auth/sign-in.service.ts
await chat.send({ to, code: { value: '482913', validityMs: 300_000, language: 'tr' } });

// src/assets/i18n/tr.json
{
  "leyyo.chat.ChatCode": {
    "text": "Doğrulama kodunuz {{code}}. Kimseyle paylaşmayın.",
    "text-with-validity": "Doğrulama kodunuz {{code}}. {{minutes}} dakika geçerlidir. Kimseyle paylaşmayın."
  }
}`,
      },
    ],
    nest: 'A template call for WhatsApp, another API for Telegram’s codes, a hand-written text for the rest, and the words in code.',
  },
  {
    id: 'results',
    principles: ['fail-fast'],
    level: 'scale',
    label: 'Results per recipient, and errors',
    summary:
      "`send` answers `ChatSent`: the `messageId` and a result per recipient. When some recipients were refused they are in `refused`; when all were, the first error is thrown. An error says in `sensitive['recipients']` who got the message, who may have, and who did not (`unsent`: safe to send again). No send is tried again on its own, since the message may have gone, and no driver uses an SDK, whose own retries would send it twice.\n\nThe errors are classes by what they mean, with the provider’s code as their `reason`: `ChatInvalidError` (400: the message is wrong or holds what the driver does not take; nothing was sent), `ChatRejectedError` (422: the provider refused it), `ChatRecipientError` (422: the recipient cannot be reached), `ChatQuotaError` (429, with `retryAfterMs` when the provider says how long), `ChatAuthenticationError` (500), `ChatProviderError` (502), `ChatUnavailableError` (503), `ChatTimeoutError` (504) and `ChatReportSignatureError` (401, a delivery report that is not signed or forged). Telegram, Teams and Discord carry a secret in the address they call, and the errors of `HttpClient` name the address; such an error is replaced by one of the package with only the cause below it, so no error carries the secret.\n\n`chat_sent_total` (by `connection` and `outcome`) and `chat_send_duration_seconds` go through `metricFactory` of `@leyyo/core`, and every connection has a non-critical health check, `chat-<name>`. `chats.hook(...)` runs around every send; `native` is the client of the driver, for what the package does not have.",
    examples: [],
    nest: 'Each SDK throws its own errors and retries on its own; whether a message went, and to whom, is read from them by hand.',
  },
  {
    id: 'reports',
    principles: ['secure-by-default'],
    level: 'scale',
    label: 'Delivery reports',
    summary:
      '`@ChatReports(name)` of `@leyyo/chat-http` lets a route of `@leyyo/server` through only for a report its provider signed, and hands the reports to the handler under `CHAT_REPORTS`: each with the `messageId` of `send` and a `status` (`sent`, `delivered`, `read`, `failed`, ...). The check runs before the input pipeline, so a forged report never reaches the handler (`ChatReportSignatureError`, 401). It is the security of the route; where every route asks for a user, `@Public()` of `@leyyo/security` stands next to it and never drops the check. The drivers that read reports are WhatsApp and Telegram Gateway (`canReport` of a connection says it).',
    examples: [
      {
        id: 'chat-reports',
        title: 'Learn which codes were read',
        intro:
          'Support wants to know whether a rider who says no code came got one. The WhatsApp webhook of the app points at one route.',
        kind: 'code',
        source: 'chat-mono/workspaces/http/README.md',
        result: 'a signed report reaches the handler; a forged one is answered 401 before it',
        code: `// src/chat/report.api.ts
import type { HandlerContext } from '@leyyo/core';
import { HttpApi, Post, Status } from '@leyyo/common-http';
import { CHAT_REPORTS, ChatReports } from '@leyyo/chat-http';

@HttpApi('/chat')
class ReportApi {
  @Post('/whatsapp/reports')
  @ChatReports() // the connection \`main\`
  @Input('unknown')
  @Output('undefined')
  @Status(200)
  async whatsapp(_input: unknown, ctx?: HandlerContext): Promise<void> {
    for (const report of ctx?.get(CHAT_REPORTS) ?? []) {
      // report.messageId is that of \`send\`; report.status: sent, delivered, read, failed, ...
    }
  }
}`,
      },
    ],
    nest: 'A controller per provider that checks each signature by hand, or forgets to.',
  },
  {
    id: 'whatsapp',
    principles: ['secure-by-default'],
    level: 'scale',
    label: 'WhatsApp',
    summary:
      '`@leyyo/chat-whatsapp` calls `POST /{version}/{phoneNumberId}/messages` of the Cloud API. Its config is `CHAT_WHATSAPP_*`: `PHONE_NUMBER_ID` (the id of the business number, not the number), `ACCESS_TOKEN` (a system user with `whatsapp_business_messaging`), `API_VERSION` (`v27.0`), `LANGUAGE` of the templates that name none (`en`), `CODE_TEMPLATE`, `APP_SECRET` and `VERIFY_TOKEN`. A recipient is a phone number in E.164.\n\n**WhatsApp takes a free message only within 24 hours of the person’s last message to the number**; after that it is `ChatRejectedError` with the reason `131047`, and anything the business starts is a `template` it approved (its variables by name, or by position when every key of `data` is a number). Media go by address; one link button (`cta_url`) may stand below a text, an image, a video or a document. `reference` goes as `biz_opaque_callback_data`, which the webhook sends back.\n\nA code goes only in a template of the category **Authentication**: create one in the WhatsApp Manager with a copy-code button, wait for its approval and name it in `CHAT_WHATSAPP_CODE_TEMPLATE`. Its words, warning and validity are the template’s, so `validityMs` and `text` of the code are not used; without the option a code is the developer error `leyyo.chat.whatsapp.missing-code-template`.\n\nFor the reports, the address of a route under `@ChatReports()` goes into the webhook of the app, subscribed to `messages`: `report` checks `X-Hub-Signature-256` (HMAC-SHA256 of the raw body with `APP_SECRET`) and reads `sent`, `delivered`, `read` (`played` too) and `failed` with its code. Meta checks the address once with a `GET`, which the application answers with `challenge(query)` of the connection (`undefined`: answer 403).',
    examples: [],
    nest: 'The Cloud API by hand or a community SDK; the 24-hour window, the authentication template and the webhook check are the application’s.',
  },
  {
    id: 'telegram',
    level: 'scale',
    label: 'Telegram, by a bot',
    summary:
      '`@leyyo/chat-telegram` calls the Bot API (`POST /bot<token>/sendMessage`, `sendPhoto`, ...) with `CHAT_TELEGRAM_BOT_TOKEN`, the token @BotFather gave. A recipient is the id of a chat (a person’s, a group’s, which is negative, a channel’s) or the `@name` of a channel. **A bot cannot write first**: a person has to start it, and the application keeps the `chat.id` it gets then. A phone number is refused; codes to phone numbers are the Gateway’s (below). A text goes plain, no sign read as a mark; buttons go one per row; a document by address is a PDF or a ZIP; a template is refused. A code goes as the text of the base with a button that copies it. `reference` is dropped and there are no delivery reports. The token is a part of every address, so an error of the network comes without the client’s own error, whose message holds the address; a proxy between the application and Telegram still sees it.',
    examples: [],
    nest: '`node-telegram-bot-api` or Telegraf, with the token in every URL their errors print.',
  },
  {
    id: 'telegram-gateway',
    level: 'scale',
    label: 'Telegram Gateway',
    summary:
      "`@leyyo/chat-telegram-gateway` sends one-time codes to phone numbers (`POST /sendVerificationMessage`): a paid service of Telegram with an account and a token of its own (`CHAT_TELEGRAM_GATEWAY_API_TOKEN`), no bot, and the person need not have written before. It takes only a `code` of 4 to 8 digits to a phone number in E.164, anything else is refused before the call; Telegram writes the message itself, so `language` and `text` of the code are not used. `validityMs` is how long Telegram tries to deliver, 30 seconds to an hour (a value outside is brought to the nearest one), and `reference` goes as `payload`. A number without Telegram is `ChatRecipientError`: send the code another way, by SMS for example.\n\nWith `CALLBACK_URL` set to a route under `@ChatReports('codes')`, `report` checks `X-Request-Signature` (HMAC-SHA256 of the timestamp and the raw body, its key the SHA-256 hash of the token) and that `X-Request-Timestamp` is within 5 minutes, and reads `sent`, `delivered`, `read`, `expired` and `revoked`. The documentation lists few error names, so the driver reads their parts (`FLOOD`, `PHONE_NUMBER`, ...); which names Telegram really sends is still to be seen on an account.",
    examples: [],
    nest: 'The Gateway API by hand, its signature check included.',
  },
  {
    id: 'slack',
    level: 'scale',
    label: 'Slack',
    summary:
      '`@leyyo/chat-slack` calls `POST /chat.postMessage` of the Web API with a bot token (`CHAT_SLACK_BOT_TOKEN`, `xoxb-...`, scope `chat:write`). A recipient is the id of a channel the bot is in (`C...`), the name of a channel, or the id of a user (`U...`), who gets a direct message. A text goes as it is written: marks, links and mentions of Slack are not read, `<!channel>` calls nobody. An image is an image block, buttons are link buttons (at most 25); a template, video, audio and documents are refused. A text with an image or a button goes in blocks, where Slack takes 3,000 characters. The `messageId` is the `ts` of the message, unique in its channel; there are no delivery reports. **A code goes to a user (`U...`), never to a channel.** Slack’s incoming webhooks are left out.',
    examples: [],
    nest: '`@slack/web-api`, whose own retries may post a message twice, and `mrkdwn` that turns a user’s text into mentions.',
  },
  {
    id: 'teams',
    level: 'scale',
    label: 'Microsoft Teams',
    summary:
      "`@leyyo/chat-teams` posts through the webhooks of the Workflows app of Teams, which replaced the retired Office 365 connectors (the Graph API posts to channels only in a migration, and a bot needs a service that answers Teams). A webhook is made in Workflows (“Send webhook alerts to a channel” or “to a chat”), its address goes into the config under a name of your own (`CHAT_TEAMS_WEBHOOKS=ops=https://...`), and the code sends to that name: `send({ to: 'ops', text })`. **The address is the credential**: whoever has it can post, so it is `@Secret()` in the config, never a recipient, and kept out of every error.\n\nA text goes as an Adaptive Card, a text block per line, with an image and buttons in the card; a message is at most 28 KB. The webhook only says that it took the message (202); whether the workflow posted it stands in its run history, and the `messageId` is the id of that run when the answer has it (the header `x-ms-workflow-run-id`, which the documentation does not name), else a new one. There are no delivery reports, and `ping` only checks that the connection is open, since a call would post. A code sent to a channel is read by everybody in it.",
    examples: [
      {
        id: 'chat-teams',
        title: 'The failed imports in the ops channel',
        intro:
          'The team wants the failed imports in its Teams channel, and the address of the webhook easily ends up in a log. It lives in the config under a name; the code sends to the name.',
        kind: 'code',
        source: 'chat-mono/workspaces/teams/README.md',
        result: 'an Adaptive Card in the ops channel; no error or log line shows the address',
        code: `// src/main.ts
ChatTeams.configure({ webhooks: { ops: process.env['OPS_WEBHOOK'] ?? '' } }).attach();

// src/imports/import-failed.listener.ts
await chats.get().send({ to: 'ops', text: 'The import has ended.' });`,
      },
    ],
    nest: 'A `fetch` to the webhook, with the address in a constant or an error message.',
  },
  {
    id: 'discord',
    level: 'scale',
    label: 'Discord',
    summary:
      '`@leyyo/chat-discord` calls the HTTP API of Discord through a bot (`CHAT_DISCORD_BOT_TOKEN`) or a webhook (`CHAT_DISCORD_WEBHOOKS=ops=https://discord.com/api/webhooks/...`), without a gateway connection; at least one of them is required (`leyyo.chat.discord.missing-credentials`). `to` is the id of a channel (through the bot), `user:<id>` (a direct message through the bot, two calls: it opens the channel first) or the name of a webhook, to whose channel the token of the bot is not sent. A text is at most 2,000 characters, its marks escaped, `@everyone` calls nobody; an image goes as an embed, link buttons five in a row (at most 25). **A code goes to `user:<id>`, never to a channel**; the user has to share a server with the bot and take direct messages (`50007` otherwise). There are no delivery reports, and the token of a webhook, a part of its address, is kept out of errors.',
    examples: [],
    nest: '`discord.js`, which opens a gateway connection to send one message.',
  },
  {
    id: 'testing',
    level: 'scale',
    label: 'Tests of an application',
    summary:
      "`ChatMemory` of `@leyyo/chat/testing` is a connection that sends nothing and keeps what it was given: `last`, the messages, `limitFeatures(['text'])` for a provider that knows only texts, `failNext(error)` and `refuse([...])` for a send that fails. `ChatNotificationChannel` of `@leyyo/chat/notification` is the chat channel of the notifications of `@leyyo/entity`: `notifier.use(new ChatNotificationChannel())` sends what `render('chat', ...)` gives (`{ text }` or `{ template }`) to `addresses.chat` of the recipient.",
    examples: [
      {
        id: 'chat-memory',
        title: 'The sign-in sends the code, in a test',
        intro: 'The test of the sign-in checks the code that would have gone, with no provider.',
        kind: 'code',
        source: 'chat-mono/workspaces/base/README.md',
        result: 'the code the sign-in sent is `482913`',
        code: `// test/sign-in.test.ts
import { ChatMemory } from '@leyyo/chat/testing';

const chat = ChatMemory.create().configure({}).attach();
await signIn.sendCode('+12025550142', '482913');
assert.equal(chat.last?.code?.value, '482913');`,
      },
    ],
    nest: 'A mock of the SDK per test, in the shape of each SDK.',
  },
  {
    id: 'driver',
    principles: ['solid-o'],
    level: 'extend',
    label: 'A driver of your own',
    summary:
      'A driver over an HTTP API extends `ChatHttpBase` (`@leyyo/chat/http`, with the peer `@leyyo/http`) and writes `features`, `targetOf(options)` (the address and the credentials), `recipientOf(to)`, `sendOne(native, wire, to, signal)` with `call`, and `failureOf(answer)`; `hasSecretUrl` keeps an address that carries a secret out of the errors. Another one extends `ChatBase` with `open`, `disconnect`, `deliver` and `errorClassOf`. The shared suite of `@leyyo/chat-testing` checks both: `chatSuite(file, create)` sends every content the driver lists in `features` and sees the others refused, sends a one-time code, refuses invalid messages before the call, maps the provider’s failures and fails after `close`; `useFakeChatApi(answer)` is a fake of the provider’s API on a local HTTP server, and `chatTransportCheck` sees the driver report its address to the transport policy of `@leyyo/core`.',
    examples: [],
    nest: 'A provider class of your own around an SDK, tested against mocks of it.',
  },
];
