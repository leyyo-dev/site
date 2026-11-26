/**
 * The webhook receivers page (`/webhook-receivers/`): `@leyyo/webhook-receiver` 0.1.1 of
 * leyyo/webhook-mono. `@VerifyWebhook` on a route of `@leyyo/server`: the signature checked over
 * the raw body before anything reads the call, the secrets read on every call and rotated, a
 * message run once by its id, the stores of the ids, the schemes of Stripe, GitHub, Slack and
 * Shopify on a route, and the mistakes.
 *
 * The examples start a test application of `@leyyo/test` with the controller and send each call
 * with `app.inject` the way a provider does: the bytes of the body as they came (`rawBody`, taken
 * by the in-memory server of `@leyyo/server` since 2.0.36), which the server also parses as JSON.
 * The calls are signed in the example at the current time, and the outputs hold only
 * statuses, error names and what the handlers saw, so they are the same on every run. Each example
 * runs in a process of its own (`isolate`). `npm run examples:generate webhook-receivers`
 * (`commands/examples.cjs`) runs them; their outputs go into `webhook-receivers.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

/** A call as a provider sends it; the same helper in every example. */
const POST = `// A call as a provider sends it: the bytes of the body as they came, parsed as JSON by the server.
const post = async (path: string, body: string, headers: Record<string, string>): Promise<string> => {
  const answer = await app.inject({
    method: 'POST', path, headers: { 'content-type': 'application/json', ...headers }, rawBody: body,
  });
  return answer.status < 300 ? String(answer.status) : \`\${answer.status} \${(answer.body as { name: string }).name}\`;
};`;

export const WEBHOOK_RECEIVERS_SECTIONS: readonly PiiSink[] = [
  {
    id: 'verify',
    principles: ['secure-by-default', 'fail-fast'],
    level: 'beginner',
    label: 'A route that takes webhooks',
    summary:
      "A route that receives webhooks must know the call came from its sender and was not changed on the way, before it reads a byte of it. `@VerifyWebhook({ scheme, secrets })` of `@leyyo/webhook-receiver` puts that check on a route of `@leyyo/server`. It is an interceptor that wraps the whole call (`wraps: 'call'`): it runs before the other checks and the input pipeline, so a forged or changed call never reaches a validator, a mapper or the handler. It checks the signature with `webhookSchemes.verify` of `@leyyo/webhook-signature` over `HttpRequest.rawBody`, the bytes of the body as the sender signed them (a body parsed and written again would differ), and refuses with 401: `WebhookHeaderAbsentError` for a missing header, `WebhookTimestampStaleError` for a signed timestamp more than `toleranceMs` (5 minutes) from now, `WebhookSignatureInvalidError` when no signature matches. A call without raw bytes is refused the same way: one that did not come over HTTP, or a multipart form. In a test, `app.inject` of `@leyyo/test` takes the bytes as `rawBody` (sign the same bytes you inject); given only a parsed `body`, it writes the bytes itself as JSON, which match the signature only when the sender wrote the body the same way. `scheme` is `standard` by default, the Standard Webhooks spec of `@leyyo/webhook`, Svix, Resend and Clerk. The route returns nothing (`@Output('undefined')`, here with `@Status(204)`), so a repeat of a handled message can be answered without running it. The decorator carries the tag `security`, so the server counts the route as secured: it is not closed as unsecured, also in production, which is what Leyyo assumes while `DEPLOY_ENV` is not set (the examples set none). It also carries `secures-itself`: it checks the caller without a security layer, so an application with no security provider gets no `leyyo.core.security.none` for the route (since `@leyyo/core` 2.0.102; a `security` tag alone, as `@Authenticate` has, still counts as needing one). An application that secures every route (an `@Authenticate()` on the class or for the whole app) puts `@Public()` of `@leyyo/security` next to `@VerifyWebhook`, which stays the route’s credential.",
    examples: [
      {
        id: 'webhook-receivers-verify',
        title: 'Velo’s insurer takes the rentals that ended',
        intro:
          'Velo signs each call with the secret the insurer got when it registered; each call is sent as a provider sends it, the bytes of the body as they came. The last one gives `app.inject` the parsed body only.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Fqn, Input, Output } from '@leyyo/core';
import { HttpApi, Post, Status } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test';
import { webhookSignature } from '@leyyo/webhook-signature';
import { VerifyWebhook } from '@leyyo/webhook-receiver';

const FQN = defineNamespace('insurer.hooks');
const VELO_SECRET = 'whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw'; // in production: from config
const handled: unknown[] = [];

@HttpApi('/hooks')
class VeloHooksApi {
  @Post('/velo')
  @VerifyWebhook({ secrets: [VELO_SECRET] })
  @Input('unknown')
  @Output('undefined')
  @Status(204)
  rentalEnded(input: unknown): Promise<void> {
    handled.push(input);
    return Promise.resolve();
  }
}

@Fqn(FQN)
@Controller()
class VeloHooksController extends VeloHooksApi {}

const app = await testKit.app({ classes: [VeloHooksController, HttpServerHost] });
${POST}

const body = '{ "type": "rentals.rental-ended", "data": { "rentalId": "r-1001" } }';
const headers = webhookSignature.sign({ id: 'msg_r-1001-ended', body, secrets: [VELO_SECRET] });
const { 'webhook-signature': _, ...unsigned } = headers;
const anHourAgo = Math.floor(Date.now() / 1000) - 3600;

out('a signed call', await post('/hooks/velo', body, headers));
out('the body changed on the way', await post('/hooks/velo', body.replace('r-1001', 'r-1002'), headers));
out('without its signature', await post('/hooks/velo', body, unsigned));
out('signed an hour ago', await post('/hooks/velo', body, webhookSignature.sign({ id: 'msg_old', timestampS: anHourAgo, body, secrets: [VELO_SECRET] })));
// Only the parsed body: inject writes it as JSON again, without the spaces Velo signed.
const injected = await app.inject({ method: 'POST', path: '/hooks/velo', headers, body: JSON.parse(body) });
out('the parsed body, written again', \`\${injected.status} \${(injected.body as { name: string }).name}\`);
out('the handler saw', handled);
await app.stop();`,
      },
    ],
    nest: 'A guard of your own over the raw body (`rawBody: true` of `NestFactory.create`, `req.rawBody`), one per provider, often after the body was already parsed and validated.',
  },
  {
    id: 'secrets',
    principles: ['12f-3'],
    level: 'beginner',
    label: 'Secrets from config, and their rotation',
    summary:
      '`secrets` (`WebhookSecrets`) is a list, or a function that returns one (or a promise of one), called on every call: `secrets: () => [config.get(HooksConfig).veloSecret]` takes a changed secret without a restart. A call passes when any of the secrets matches, so a secret is rotated without a moment in which calls fail: the receiver adds the new secret next to the old one, the sender switches (a sender of the Standard Webhooks spec signs with both for a while, one entry each), and the receiver drops the old secret once no call carries it. For `standard` a secret is `whsec_` and base64, as `webhookSignature.verify` takes it, or a public key `whpk_` with `endpointId` (the id of the endpoint the sender signs into a `v2a` signature, on Webhook signatures, `/webhook-signatures/#asymmetric`); for the other schemes it is the signing secret exactly as the provider shows it, used as text. A function that returns no secret at all fails each call as a developer error (`leyyo.webhook.no-secret`, answered 500), never as a pass.',
    examples: [
      {
        id: 'webhook-receivers-secrets',
        title: 'Velo’s secret is rotated while the insurer runs',
        intro:
          'A variable stands for the config of the insurer, changed while it runs; two secrets made for the example.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Fqn, Input, Output } from '@leyyo/core';
import { HttpApi, Post, Status } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test';
import { webhookSignature } from '@leyyo/webhook-signature';
import { VerifyWebhook } from '@leyyo/webhook-receiver';

const FQN = defineNamespace('insurer.hooks');
const oldSecret = 'whsec_' + Buffer.alloc(32, 1).toString('base64');
const newSecret = 'whsec_' + Buffer.alloc(32, 2).toString('base64');
let configured = [oldSecret]; // stands for the config of the service

@HttpApi('/hooks')
class VeloHooksApi {
  @Post('/velo')
  @VerifyWebhook({ secrets: () => configured }) // read on every call
  @Input('unknown')
  @Output('undefined')
  @Status(204)
  rentalEnded(_input: unknown): Promise<void> {
    return Promise.resolve();
  }
}

@Fqn(FQN)
@Controller()
class VeloHooksController extends VeloHooksApi {}

const app = await testKit.app({ classes: [VeloHooksController, HttpServerHost] });
${POST}

const body = '{"type":"rentals.rental-ended","data":{"rentalId":"r-1001"}}';
let n = 0;
const signedWith = (...secrets: string[]) => webhookSignature.sign({ id: \`msg_\${++n}\`, body, secrets });

out('before: Velo signs with the old secret', await post('/hooks/velo', body, signedWith(oldSecret)));
configured = [newSecret, oldSecret]; // the rotation starts: the receiver holds both
out('during: a call signed with the old one', await post('/hooks/velo', body, signedWith(oldSecret)));
out('during: a call signed with both', await post('/hooks/velo', body, signedWith(newSecret, oldSecret)));
configured = [newSecret]; // the rotation is over
out('after: a late call signed with the old one', await post('/hooks/velo', body, signedWith(oldSecret)));
out('after: a call signed with the new one', await post('/hooks/velo', body, signedWith(newSecret)));
await app.stop();`,
      },
    ],
    nest: 'The secret read once into the guard; changing it means a restart.',
  },
  {
    id: 'once',
    principles: ['defense-in-depth', 'retry-backoff'],
    level: 'expert',
    label: 'Each message once',
    summary:
      'A sender delivers at least once: it tries again until it gets a 2xx, for hours and with a new timestamp and signature each time, but always with the same id of the message. A signature proves who sent a call, not that it is the first one, so `@VerifyWebhook` also runs each message once, by the id the scheme sends (`webhook-id` of `standard`, `X-GitHub-Delivery` of `github`, `X-Shopify-Webhook-Id` of `shopify`). After the signature, it claims the id in a `WebhookIdStore` and the answer decides: a new id is claimed for at most `runningMs` (`WEBHOOK_RUNNING_MS`, 5 minutes) and the handler runs; once it succeeded the id is kept as done for `keepMs` (`WEBHOOK_KEEP_MS`, 24 hours, longer than the senders retry). A repeat of a done message is answered at once (2xx, no body) without running the handler, so the sender stops trying. A repeat while the first try still runs answers 409 `WebhookInProgressError` (its `id` in the params), so the sender tries later and the handler never runs twice at the same time. A handler that fails frees the id (its error is answered as usual), so the next try of the sender runs it again. The key is the scheme, the path of the call and the id, so two routes never share an id. A repeat that comes after `runningMs` while the handler still runs claims the id again and runs the handler a second time: give a route whose handler may take longer a longer `runningMs` (a pod that dies frees its ids only after it, so not much longer than needed), or keep the handler short and hand long work to a queue.',
    examples: [
      {
        id: 'webhook-receivers-once',
        title: 'Velo’s tries, repeats and a failure',
        intro:
          'A slow handler waits until the example lets it finish; the refund fails once, as a service it calls is down.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Fqn, Input, Output, ServiceUnavailableError } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';
import { HttpApi, Post, Status } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test';
import { webhookSignature } from '@leyyo/webhook-signature';
import { VerifyWebhook } from '@leyyo/webhook-receiver';

const FQN = defineNamespace('insurer.hooks');
const SECRET = 'whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw';
const runs: string[] = [];
let finishClaim: (() => void) | undefined; // lets the slow handler finish
let isClaimServiceDown = true; // the first refund fails

@HttpApi('/hooks')
class VeloHooksApi {
  @Post('/rental-started')
  @VerifyWebhook({ secrets: [SECRET] })
  @Input('unknown') @Output('undefined') @Status(204)
  rentalStarted(_input: unknown): Promise<void> {
    runs.push('rental-started');
    return Promise.resolve();
  }

  @Post('/rental-ended')
  @VerifyWebhook({ secrets: [SECRET] })
  @Input('unknown') @Output('undefined') @Status(204)
  rentalEnded(_input: unknown): Promise<void> {
    runs.push('rental-ended');
    return Promise.resolve();
  }

  @Post('/damage-reported')
  @VerifyWebhook({ secrets: [SECRET] })
  @Input('unknown') @Output('undefined') @Status(204)
  async damageReported(_input: unknown): Promise<void> {
    runs.push('damage-reported');
    await new Promise<void>((resolve) => (finishClaim = resolve)); // opens a claim, slowly
  }

  @Post('/refund-requested')
  @VerifyWebhook({ secrets: [SECRET] })
  @Input('unknown') @Output('undefined') @Status(204)
  refundRequested(_input: unknown): Promise<void> {
    runs.push('refund-requested');
    if (isClaimServiceDown) {
      isClaimServiceDown = false;
      return Promise.reject(new ServiceUnavailableError());
    }
    return Promise.resolve();
  }
}

@Fqn(FQN)
@Controller()
class VeloHooksController extends VeloHooksApi {}

const app = await testKit.app({ classes: [VeloHooksController, HttpServerHost] });
${POST}

const body = '{"data":{"rentalId":"r-1001"}}';
// A try of the sender: the same id every time, a new timestamp and signature.
const tryOf = (id: string) => webhookSignature.sign({ id, body, secrets: [SECRET] });

out('the first try', await post('/hooks/rental-ended', body, tryOf('msg_1')));
out('the same message again', await post('/hooks/rental-ended', body, tryOf('msg_1')));
out('the same id on another route', await post('/hooks/rental-started', body, tryOf('msg_1')));

const first = post('/hooks/damage-reported', body, tryOf('msg_2'));
await testTool.until(() => finishClaim !== undefined);
out('a try while the first still runs', await post('/hooks/damage-reported', body, tryOf('msg_2')));
finishClaim?.();
out('the first try, finished', await first);

out('a handler that fails', await post('/hooks/refund-requested', body, tryOf('msg_3')));
out('the next try of the sender', await post('/hooks/refund-requested', body, tryOf('msg_3')));
out('the handlers ran', runs);
await app.stop();`,
      },
    ],
    nest: 'A table of seen ids written by hand in every receiver, often filled before the handler ran, so a failed message is never tried again.',
  },
  {
    id: 'stores',
    principles: ['12f-6'],
    level: 'expert',
    label: 'Where the ids are kept',
    summary:
      'By default the ids live in a memory store of the pod (`memoryWebhookIdStore()`), made on the first route that needs one and shared by its routes; it keeps at most 100,000 ids and drops the oldest first. That serves one pod. With several pods a repeat may reach another pod, so the application gives every route the same store in `ids`, on Redis or a table: a `WebhookIdStore` has three methods. `claim(key, ttlMs)` takes an id for a call for at most `ttlMs`, the `runningMs` of the route (then another try may take it, e.g. after the pod died) and answers what it found, a `WebhookIdState`: `claimed` (new, now this call’s), `running` (another call handles it) or `done` (handled already). It must be atomic: of two calls at once, one gets `claimed` (`SET key running NX PX ttlMs` on Redis, an insert on a unique key in a table). `complete(key, keepMs)` marks it handled for `keepMs`; `release(key)` frees it after the handler failed. `keepMs` of the decorator sets how long a done id is kept (`WEBHOOK_KEEP_MS`, 86400000, by default): longer than the sender retries. `ids: false` turns it off, so every call runs; schemes without an id in the headers (`stripe`, `slack`) never use the store at all, and their handlers drop repeats by the id of the event themselves.',
    examples: [
      {
        id: 'webhook-receivers-stores',
        title: 'What a store of the insurer is asked',
        intro:
          'A store of your own that writes down every call and keeps the ids in a memory store; Velo retries for a week, so the ids are kept that long, and its handler may take up to 15 minutes. A second route runs every call.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Fqn, Input, Output } from '@leyyo/core';
import { HttpApi, Post, Status } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test';
import { webhookSignature } from '@leyyo/webhook-signature';
import { memoryWebhookIdStore, VerifyWebhook, WEBHOOK_KEEP_MS, WEBHOOK_RUNNING_MS, WebhookIdStateItems, type WebhookIdStore } from '@leyyo/webhook-receiver';

const FQN = defineNamespace('insurer.hooks');
const SECRET = 'whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw';
const calls: string[] = [];

// In production: one store on Redis or a table that every pod shares, with an atomic claim.
const kept = memoryWebhookIdStore();
const ids: WebhookIdStore = {
  async claim(key, ttlMs) {
    const state = await kept.claim(key, ttlMs);
    calls.push(\`claim \${key} for \${ttlMs} ms: \${state}\`);
    return state;
  },
  async complete(key, keepMs) {
    calls.push(\`complete \${key}, kept \${keepMs} ms\`);
    await kept.complete(key, keepMs);
  },
  async release(key) {
    calls.push(\`release \${key}\`);
    await kept.release(key);
  },
};
let runs = 0;

@HttpApi('/hooks')
class VeloHooksApi {
  @Post('/velo')
  @VerifyWebhook({ secrets: [SECRET], ids, keepMs: 7 * 86_400_000, runningMs: 15 * 60_000 })
  @Input('unknown') @Output('undefined') @Status(204)
  velo(_input: unknown): Promise<void> {
    runs++;
    return Promise.resolve();
  }

  @Post('/velo-test')
  @VerifyWebhook({ secrets: [SECRET], ids: false }) // runs every call
  @Input('unknown') @Output('undefined') @Status(204)
  veloTest(_input: unknown): Promise<void> {
    runs++;
    return Promise.resolve();
  }
}

@Fqn(FQN)
@Controller()
class VeloHooksController extends VeloHooksApi {}

const app = await testKit.app({ classes: [VeloHooksController, HttpServerHost] });
${POST}

const body = '{"data":{"rentalId":"r-1001"}}';
const tryOf = (id: string) => webhookSignature.sign({ id, body, secrets: [SECRET] });
await post('/hooks/velo', body, tryOf('msg_1'));
await post('/hooks/velo', body, tryOf('msg_1'));
await post('/hooks/velo-test', body, tryOf('msg_1'));
await post('/hooks/velo-test', body, tryOf('msg_1'));
out('what the store was asked', calls);
out('the handlers ran', runs);
out('WEBHOOK_KEEP_MS, the default of keepMs', WEBHOOK_KEEP_MS);
out('WEBHOOK_RUNNING_MS, the default of runningMs', WEBHOOK_RUNNING_MS);
out('WebhookIdStateItems', WebhookIdStateItems);
await app.stop();`,
      },
    ],
    nest: 'Whatever the receiver writes itself; an in-memory set breaks as soon as a second pod runs.',
  },
  {
    id: 'schemes',
    principles: ['dry'],
    level: 'expert',
    label: 'Stripe, GitHub, Slack and Shopify',
    summary:
      '`scheme` names how the sender signs (`WebhookScheme`): `standard`, `stripe`, `github`, `slack` or `shopify`, each checked by `webhookSchemes.verify` of `@leyyo/webhook-signature` (the headers and the signed content of each are on Webhook signatures, `/webhook-signatures/#provider-schemes`). `toleranceMs` limits the signed timestamp of `standard`, `stripe` and `slack`; GitHub and Shopify sign none, so only their id keeps a replay out, and their routes keep the id store on. Stripe carries the id of a message in the body (the `id` of the event) and Slack none: the decorator runs every call of theirs, and the handler drops an event it saw by its id. The notifications of payment providers, with schemes of their own (Adyen’s HMAC over fields, PayPal’s verification API), are checked by the drivers of `@leyyo/payment`, and taken on a route with `@PaymentWebhook` of `@leyyo/payment-http` (`/payments/#notifications`), not with this decorator.',
    examples: [
      {
        id: 'webhook-receivers-schemes',
        title: 'Velo takes webhooks of GitHub and Stripe',
        intro:
          'The calls are signed in the example the way GitHub and Stripe sign theirs, with secrets of the example.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Fqn, Input, Output } from '@leyyo/core';
import { HttpApi, Post, Status } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test';
import { webhookHmac } from '@leyyo/webhook-signature';
import { VerifyWebhook } from '@leyyo/webhook-receiver';

const FQN = defineNamespace('velo.hooks');
const GITHUB_SECRET = 'gh-secret-of-the-example'; // each from config in production
const STRIPE_SECRET = 'whsec_stripe_example';
const runs: string[] = [];

@HttpApi('/hooks')
class ProviderHooksApi {
  @Post('/github')
  @VerifyWebhook({ scheme: 'github', secrets: [GITHUB_SECRET] })
  @Input('unknown') @Output('undefined') @Status(204)
  github(input: unknown): Promise<void> {
    runs.push(\`github \${(input as { action: string }).action}\`);
    return Promise.resolve();
  }

  @Post('/stripe')
  @VerifyWebhook({ scheme: 'stripe', secrets: [STRIPE_SECRET] })
  @Input('unknown') @Output('undefined') @Status(204)
  stripe(input: unknown): Promise<void> {
    runs.push(\`stripe \${(input as { id: string }).id}\`); // no id in the headers: drop repeats by the event id here
    return Promise.resolve();
  }
}

@Fqn(FQN)
@Controller()
class ProviderHooksController extends ProviderHooksApi {}

const app = await testKit.app({ classes: [ProviderHooksController, HttpServerHost] });
${POST}

// What GitHub sends: the HMAC of the body in hex, and the id of the delivery.
const push = '{"action":"opened","number":42}';
const github = { 'X-Hub-Signature-256': 'sha256=' + webhookHmac.hmac('sha256', GITHUB_SECRET, push, 'hex'), 'X-GitHub-Delivery': 'd-42' };
out('github', await post('/hooks/github', push, github));
out('github, delivered again', await post('/hooks/github', push, github));
out('github, another body under that signature', await post('/hooks/github', push.replace('42', '43'), github));

// What Stripe sends: t=<seconds>,v1=<hex of "{t}.{body}">.
const event = '{"id":"evt_1","type":"payment_intent.succeeded"}';
const t = Math.floor(Date.now() / 1000);
const stripe = { 'Stripe-Signature': \`t=\${t},v1=\` + webhookHmac.hmac('sha256', STRIPE_SECRET, \`\${t}.\${event}\`, 'hex') };
out('stripe', await post('/hooks/stripe', event, stripe));
out('stripe, delivered again', await post('/hooks/stripe', event, stripe));
out('the handlers ran', runs);
await app.stop();`,
      },
    ],
    nest: 'Each provider’s SDK in a controller of its own (`stripe.webhooks.constructEvent`, `@octokit/webhooks`), each with its own way to the raw body.',
  },
  {
    id: 'mistakes',
    principles: ['fail-fast'],
    level: 'expert',
    label: 'Mistakes',
    summary:
      'Two mistakes are refused where the decorator is written, as the class loads: options without `secrets`, or `secrets` that is neither a list nor a function (`leyyo.webhook.receiver.no-secrets`), and a `scheme` that is not one of `WebhookSchemeItems` (`leyyo.webhook.receiver.unknown-scheme`, since 0.1.1; its params name the scheme). One shows only when a call comes, as the secrets are read then: secrets that are all empty, such as a config value left unset (`leyyo.webhook.no-secret` of `@leyyo/webhook-signature`), fail every call as a developer error (answered 500, the key in the log) rather than letting one through. Test a webhook route once after a deploy with a call of the sender (most providers have a button for it).',
    examples: [
      {
        id: 'webhook-receivers-mistakes',
        title: 'Every mistake, by its key',
        intro:
          'The first three are thrown by the decorator itself; the route below loads, and fails at its first call.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Fqn, Input, Output, type DeveloperError } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';
import { HttpApi, Post, Status } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test';
import type { WebhookScheme } from '@leyyo/webhook-signature';
import { VerifyWebhook, type VerifyWebhookOptions } from '@leyyo/webhook-receiver';

const FQN = defineNamespace('insurer.hooks');
const codeOf = (work: () => unknown): string => (testTool.errorOf(work) as DeveloperError).code;

out('no secrets', codeOf(() => VerifyWebhook({} as VerifyWebhookOptions)));
out('one secret as a string', codeOf(() => VerifyWebhook({ secrets: 'whsec_x' as unknown as string[] })));
out('a scheme that does not exist', codeOf(() => VerifyWebhook({ scheme: 'paypal' as WebhookScheme, secrets: ['s'] })));

const githubSecret = ''; // a config value left unset

@HttpApi('/hooks')
class BrokenHooksApi {
  @Post('/github')
  @VerifyWebhook({ scheme: 'github', secrets: () => [githubSecret] })
  @Input('unknown') @Output('undefined') @Status(204)
  github(_input: unknown): Promise<void> {
    return Promise.resolve();
  }
}

@Fqn(FQN)
@Controller()
class BrokenHooksController extends BrokenHooksApi {}

const app = await testKit.app({ classes: [BrokenHooksController, HttpServerHost] });
${POST}

out('secrets that are all empty', await post('/hooks/github', '{}', { 'X-Hub-Signature-256': 'sha256=00' }));
out('the keys in the log', app.logs.filter((l) => l.level === 'error').map((l) => (l as { error?: { code?: string } }).error?.code));
await app.stop();`,
      },
    ],
    nest: 'A secret left unset becomes an HMAC with an empty key, which an attacker can compute too.',
  },
];

/** The options of `@VerifyWebhook`. */
export const WEBHOOK_RECEIVERS_OPTIONS: readonly {
  option: string;
  default: string;
  does: string;
}[] = [
  {
    option: 'scheme',
    default: '`standard`',
    does: 'how the sender signs (`WebhookScheme`): `standard`, `stripe`, `github`, `slack`, `shopify`',
  },
  {
    option: 'secrets',
    default: 'required',
    does: 'the secrets the sender may sign with (`WebhookSecrets`): a list, or a function read on every call; any of them may match',
  },
  {
    option: 'endpointId',
    default: 'none',
    does: 'the id of the endpoint, for `standard` with a public key (`v2a`)',
  },
  {
    option: 'toleranceMs',
    default: '300000 (5 minutes)',
    does: 'how far a signed timestamp may be from now, either way (`standard`, `stripe`, `slack`)',
  },
  {
    option: 'ids',
    default: 'a memory store of the pod',
    does: 'the `WebhookIdStore` of handled ids, so a message runs once; `false` runs every call',
  },
  {
    option: 'keepMs',
    default: '`WEBHOOK_KEEP_MS` (24 hours)',
    does: 'how long a handled id is kept',
  },
  {
    option: 'runningMs',
    default: '`WEBHOOK_RUNNING_MS` (5 minutes)',
    does: 'how long a call holds its id while its handler runs, at most; a repeat after it runs the handler again',
  },
];

/** The members of the package. */
export const WEBHOOK_RECEIVERS_MEMBERS: readonly { member: string; does: string }[] = [
  {
    member: '@VerifyWebhook(options)',
    does: 'the decorator of a route (`VerifyWebhookOptions`): the signature over the raw body first, then the message once; tags `security` and `secures-itself`, FQN `leyyo.webhook.receiver.VerifyWebhook`',
  },
  {
    member: 'WebhookIdStore',
    does: '`claim(key, ttlMs)`, `complete(key, keepMs)`, `release(key)`: where the ids of handled messages are kept; `claim` is atomic',
  },
  {
    member: 'memoryWebhookIdStore()',
    does: 'a new memory store of one pod, at most 100,000 ids, the oldest dropped first: the default of `ids`, and for tests',
  },
  {
    member: 'WebhookIdState, WebhookIdStateItems',
    does: 'what `claim` found: `claimed`, `running`, `done`; its texts are under `leyyo.webhook.receiver.WebhookIdState`',
  },
  {
    member: 'WEBHOOK_KEEP_MS',
    does: '86400000: how long a handled id is kept by default',
  },
  {
    member: 'WEBHOOK_RUNNING_MS',
    does: '300000: how long a call holds its id while its handler runs, by default',
  },
  {
    member: 'WebhookSecrets',
    does: 'a list of secrets, or a function that returns them, or a promise of them',
  },
];

/** The developer errors a receiving route can meet. */
export const WEBHOOK_RECEIVERS_DEV_ERRORS: readonly { pkg: string; keys: readonly string[] }[] = [
  {
    pkg: '@leyyo/webhook-receiver',
    keys: ['leyyo.webhook.receiver.no-secrets', 'leyyo.webhook.receiver.unknown-scheme'],
  },
  { pkg: '@leyyo/webhook-signature', keys: ['leyyo.webhook.no-secret'] },
];
