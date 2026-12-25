/**
 * The webhook receivers page (`/webhook-receivers/`): `@leyyo/webhook-receiver` 0.1.5 of
 * leyyo/webhook-mono. `@VerifyWebhook` on a route of `@leyyo/server`: the signature checked over
 * the raw body before anything reads the call, the secrets read on every call and rotated, a
 * message run once by a key its signature fixes, the stores of the keys, the schemes of Stripe, GitHub, Slack,
 * Shopify and QStash on a route, and the mistakes.
 *
 * The examples start a test application of `@leyyo/test` with the controller and send each call
 * with `app.inject` the way a sender does: the bytes of the body as they came (`rawBody`, taken
 * by the in-memory server of `@leyyo/server` since 2.0.36), which the server also parses as JSON.
 * A hidden `request` helper does that, and the senders' signatures
 * are made in the example at the current time; the outputs hold only statuses, error names and
 * what the handlers saw, so they are the same on every run. The page draws them `natural`
 * (`src/components/natural.ts`), one scenario each. Each example runs in a process of its own
 * (`isolate`). `node commands/examples.cjs webhook-receivers` runs them; their outputs go into
 * `webhook-receivers.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

/**
 * A call as a sender makes it, hidden on the page: `request('POST /path', body, headers)` posts
 * the bytes of the body as they came and answers the status (and the error's name).
 */
const SEND = `// hide-start
const request = async (line: string, body: string, headers: Record<string, string>): Promise<string> => {
  const path = line.split(' ')[1];
  const answer = await app.inject({ method: 'POST', path, headers: { 'content-type': 'application/json', ...headers }, rawBody: body });
  return answer.status < 300 ? String(answer.status) : \`\${answer.status} \${(answer.body as { name: string }).name}\`;
};
// hide-end`;

/** The imports of a route that takes webhooks. */
const IMPORTS = `import { defineNamespace, Fqn, Input, Output } from '@leyyo/core';
import { HttpApi, Post, Status } from '@leyyo/common-http';
import { Controller } from '@leyyo/server';
import { HttpServerHost } from '@leyyo/server'; // hide
import { testKit } from '@leyyo/test'; // hide`;

export const WEBHOOK_RECEIVERS_SECTIONS: readonly PiiSink[] = [
  {
    id: 'verify',
    principles: ['secure-by-default', 'fail-fast'],
    level: 'build',
    label: 'A route that takes webhooks',
    summary:
      "A route that receives webhooks must know the call came from its sender and was not changed on the way, before it reads a byte of it. `@VerifyWebhook({ scheme, secrets })` of `@leyyo/webhook-receiver` puts that check on a route of `@leyyo/server`. It is an interceptor that wraps the whole call (`wraps: 'call'`): it runs before the other checks and the input pipeline, so a forged or changed call never reaches a validator, a mapper or the handler. It checks the signature with `webhookSchemes.verify` of `@leyyo/webhook-signature` over `HttpRequest.rawBody`, the bytes of the body as the sender signed them (a body parsed and written again would differ), and refuses with 401: `WebhookHeaderAbsentError` for a missing header (a call without its `webhook-signature`), `WebhookTimestampStaleError` for a signed timestamp more than `toleranceMs` (5 minutes) from now (a call signed an hour ago), `WebhookSignatureInvalidError` when no signature matches (a body changed on the way). A call without raw bytes is refused the same way: one that did not come over HTTP, or a multipart form. In a test, `app.inject` of `@leyyo/test` takes the bytes as `rawBody` (sign the same bytes you inject); given only a parsed `body`, it writes the bytes itself as JSON, which match the signature only when the sender wrote the body the same way (a body signed with spaces fails as `WebhookSignatureInvalidError`). `scheme` is `standard` by default, the Standard Webhooks spec of `@leyyo/webhook`, Svix, Resend and Clerk. The route returns nothing (`@Output('undefined')`, here with `@Status(204)`), so a repeat of a handled message can be answered without running it. The decorator carries the tag `security`, so the server counts the route as secured: it is not closed as unsecured, also in production, which is what Leyyo assumes while `DEPLOY_ENV` is not set (the examples set none). It also carries `secures-itself`: it checks the caller without a security layer, so an application with no security provider gets no `leyyo.core.security.none` for the route (since `@leyyo/core` 2.0.102; a `security` tag alone, as `@Authenticate` has, still counts as needing one). An application that secures every route (an `@Authenticate()` on the class or for the whole app) puts `@Public()` of `@leyyo/security` next to `@VerifyWebhook`, which stays the route’s credential: without it the route asks for the signature and a user, and a sender that only signs gets 401. With `@VerifyWebhook` on the controller, `@Public()` on one of its methods takes away only the user `@Authenticate` asks for; the signature is still checked (core 2.0.277, webhook-receiver 0.1.13).",
    examples: [
      {
        id: 'webhook-receivers-verify',
        title: 'Only Velo can tell the insurer a rental ended',
        intro:
          'The insurer opens a policy file for every ride that ends, and its route was public: anyone who found the URL could post “rental ended” for any rental. Now the route checks Velo’s signature over the raw body before anything else runs, so a forged or changed call never reaches a validator or the handler. Why an interceptor that wraps the whole call: it runs before the input pipeline, and the signature is over the bytes as they came, which only exist before parsing. `request` posts a call the way Velo does, signed with the secret the insurer got when it registered; the second one was changed on the way.',
        kind: 'run',
        logs: false,
        code: `// src/hooks/velo-hooks.controller.ts
${IMPORTS}
import { webhookSignature } from '@leyyo/webhook-signature';
import { VerifyWebhook } from '@leyyo/webhook-receiver';

const FQN = defineNamespace('insurer.hooks');
const VELO_SECRET = 'whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw'; // in production: from config

@HttpApi('/hooks')
class VeloHooksApi {
  @Post('/velo')
  @VerifyWebhook({ secrets: [VELO_SECRET] }) // before anything reads the call
  @Input('unknown')
  @Output('undefined') // nothing to answer, so a repeat can be answered without running
  @Status(204)
  async rentalEnded(event: unknown): Promise<void> {
    out('event', event);
  }
}

@Fqn(FQN)
@Controller()
class VeloHooksController extends VeloHooksApi {}

const app = await testKit.app({ classes: [VeloHooksController, HttpServerHost] }); // hide
${SEND}
// hide-start
const body = '{ "type": "rentals.rental-ended", "data": { "rentalId": "r-1001" } }';
const headers = webhookSignature.sign({ id: 'msg_r-1001-ended', body, secrets: [VELO_SECRET] });
const changed = body.replace('r-1001', 'r-1002');
// hide-end
// Velo's call, the body as Velo wrote it and the three signature headers
const answer = await request('POST /hooks/velo', body, headers);
out('answer', answer);

// the same headers, the rental id changed by someone on the way
const forged = await request('POST /hooks/velo', changed, headers);
out('forged', forged);
await app.stop(); // hide`,
      },
    ],
    nest: 'The official `@nestjs/webhooks` (1.0) verifies an incoming webhook on the raw body (Standard Webhooks, Stripe, GitHub) and drops a repeat; without it, a guard of your own over the raw body (`rawBody: true` of `NestFactory.create`), one per provider.',
  },
  {
    id: 'secrets',
    principles: ['12f-3'],
    level: 'build',
    label: 'Secrets from config, and their rotation',
    summary:
      '`secrets` (`WebhookSecrets`) is a list, or a function that returns one (or a promise of one), called on every call: `secrets: () => [config.get(HooksConfig).veloSecret]` takes a changed secret without a restart. A call passes when any of the secrets matches, so a secret is rotated without a moment in which calls fail: the receiver adds the new secret next to the old one, the sender switches (a sender of the Standard Webhooks spec signs with both for a while, one entry each), and the receiver drops the old secret once no call carries it; a late call signed only with the old secret is then refused (`WebhookSignatureInvalidError`). For `standard` a secret is `whsec_` and base64, as `webhookSignature.verify` takes it, or a public key `whpk_` with `endpointId` (the id of the endpoint the sender signs into a `v2a` signature, on Webhook signatures, `/webhook-signatures/#asymmetric`); for the other schemes it is the signing secret exactly as the provider shows it, used as text. A function that returns no secret at all fails each call as a developer error (`leyyo.webhook.no-secret`, answered 500), never as a pass.',
    examples: [
      {
        id: 'webhook-receivers-secrets',
        title: 'Rotate the shared secret without a failed call',
        intro:
          'Velo’s secret for the insurer leaked, and the insurer’s ops team wants to rotate it without a restart and without a single failed call. The route reads its secrets on every call, from config, and a call passes when any of them matches: the insurer adds the new secret next to the old one, Velo switches, and the old one goes. A variable stands for the insurer’s config, changed while it runs; `request` posts a call as Velo does, signed with the secrets it holds at that moment.',
        kind: 'run',
        logs: false,
        code: `// src/hooks/velo-hooks.controller.ts
${IMPORTS}
import { webhookSignature } from '@leyyo/webhook-signature';
import { VerifyWebhook } from '@leyyo/webhook-receiver';

const FQN = defineNamespace('insurer.hooks');
const oldSecret = 'whsec_' + Buffer.alloc(32, 1).toString('base64');
const newSecret = 'whsec_' + Buffer.alloc(32, 2).toString('base64');
let veloSecrets = [oldSecret]; // stands for the config of the service

@HttpApi('/hooks')
class VeloHooksApi {
  @Post('/velo')
  @VerifyWebhook({ secrets: () => veloSecrets }) // read on every call: no restart to rotate
  @Input('unknown')
  @Output('undefined')
  @Status(204)
  async rentalEnded(_event: unknown): Promise<void> {}
}

@Fqn(FQN)
@Controller()
class VeloHooksController extends VeloHooksApi {}

const app = await testKit.app({ classes: [VeloHooksController, HttpServerHost] }); // hide
${SEND}
// hide-start
const body = '{"type":"rentals.rental-ended","data":{"rentalId":"r-1001"}}';
const signed = (id: string, ...secrets: string[]) => webhookSignature.sign({ id, body, secrets });
// hide-end
veloSecrets = [newSecret, oldSecret]; // the rotation starts: the insurer holds both
const beforeSwitch = await request('POST /hooks/velo', body, signed('msg_1', oldSecret));
out('beforeSwitch', beforeSwitch);
const duringSwitch = await request('POST /hooks/velo', body, signed('msg_2', newSecret, oldSecret));
out('duringSwitch', duringSwitch);

veloSecrets = [newSecret]; // the rotation is over
const afterSwitch = await request('POST /hooks/velo', body, signed('msg_3', newSecret));
out('afterSwitch', afterSwitch);
await app.stop(); // hide`,
      },
    ],
    nest: 'The secret read once into the guard; changing it means a restart.',
  },
  {
    id: 'once',
    principles: ['defense-in-depth', 'retry-backoff'],
    level: 'scale',
    label: 'Each message once',
    summary:
      'A sender delivers at least once: it tries again until it gets a 2xx, for hours and with a new timestamp and signature each time, but always with the same id of the message. A signature proves who sent a call, not that it is the first one, so `@VerifyWebhook` also runs each message once, by a key the signature fixes (`key` of `webhookSchemes.verify`, since 0.1.5): the signed `webhook-id` of `standard`, the `jti` claim of QStash’s token, and the SHA-256 of the verified signature for `github`, `shopify`, `stripe` and `slack`. Never by an unsigned header: `X-GitHub-Delivery`, `X-Shopify-Webhook-Id` and `Upstash-Message-Id` are outside the signature, and a guard keyed on them ran a captured call again once someone changed the header (before 0.1.5). After the signature, it claims the key in a `WebhookIdStore` and the answer decides: a new key is claimed for at most `runningMs` (`WEBHOOK_RUNNING_MS`, 5 minutes) and the handler runs; once it succeeded the id is kept as done for `keepMs` (`WEBHOOK_KEEP_MS`, 24 hours, longer than the senders retry). A repeat of a done message is answered at once (2xx, no body) without running the handler, so the sender stops trying. A repeat while the first try still runs answers 409 `WebhookInProgressError` (its `id` in the params), so the sender tries later and the handler never runs twice at the same time. A handler that fails frees the key (its error is answered as usual), so the next try of the sender runs it again. The key is the scheme and the signed value, without the path (since 0.1.5): the same delivery on two routes that share a store runs once. It is a 24-hour dedupe, not a replay guard, so handlers must be idempotent: GitHub and Shopify sign no time, so the same captured call passes the signature again once `keepMs` is over, and two deliveries of the same body count as one within it; Stripe and Slack sign a timestamp into every try, so a retry is a new key and their handlers still drop an event they saw by its id; QStash signs a new token on each retry, so its `jti` drops replays, not its own retries. Where the signature stops passing sooner (the timestamp of `stripe` and `slack`, the `exp` of `qstash`, plus the tolerance), the key is kept only that long. A repeat that comes after `runningMs` while the handler still runs claims the key again and runs the handler a second time: give a route whose handler may take longer a longer `runningMs` (a pod that dies frees its keys only after it, so not much longer than needed), or keep the handler short and hand long work to a queue.',
    examples: [
      {
        id: 'webhook-receivers-once',
        title: 'Velo retries, and the insurer opens one claim',
        intro:
          'The insurer’s claims system once opened two claims for one ride: Velo got no answer to its first try, so it sent the message again with a new timestamp and signature but the same id. Now the route claims the id before the handler runs and marks it done after, so the second try is answered 204 at once and Velo stops trying. A handler that fails frees the id: the refund route below failed while the claims service was down, and Velo’s next try ran it again. Why claim before and not only remember after: two tries that arrive together would both run otherwise. `request` posts a call as Velo does.',
        kind: 'run',
        logs: false,
        code: `// src/hooks/velo-hooks.controller.ts
${IMPORTS}
import { ServiceUnavailableError } from '@leyyo/core';
import { webhookSignature } from '@leyyo/webhook-signature';
import { VerifyWebhook } from '@leyyo/webhook-receiver';

const FQN = defineNamespace('insurer.hooks');
const VELO_SECRET = 'whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw';
let claimsOpened = 0;
let isClaimServiceDown = true; // stands for a service the refund handler calls

@HttpApi('/hooks')
class VeloHooksApi {
  @Post('/rental-ended')
  @VerifyWebhook({ secrets: [VELO_SECRET] })
  @Input('unknown')
  @Output('undefined')
  @Status(204)
  async rentalEnded(_event: unknown): Promise<void> {
    claimsOpened++;
  }

  @Post('/refund-requested')
  @VerifyWebhook({ secrets: [VELO_SECRET] })
  @Input('unknown')
  @Output('undefined')
  @Status(204)
  async refundRequested(_event: unknown): Promise<void> {
    if (isClaimServiceDown) throw new ServiceUnavailableError();
  }
}

@Fqn(FQN)
@Controller()
class VeloHooksController extends VeloHooksApi {}

const app = await testKit.app({ classes: [VeloHooksController, HttpServerHost] }); // hide
${SEND}
// hide-start
const body = '{"data":{"rentalId":"r-1001"}}';
const tryOf = (id: string) => webhookSignature.sign({ id, body, secrets: [VELO_SECRET] }); // a new signature each try
// hide-end
// Two tries of one message: new timestamp and signature, the same id
const firstTry = await request('POST /hooks/rental-ended', body, tryOf('msg_1'));
out('firstTry', firstTry);
const secondTry = await request('POST /hooks/rental-ended', body, tryOf('msg_1'));
out('secondTry', secondTry);
out('claimsOpened', claimsOpened);

// The refund handler fails while the claims service is down; the next try runs it again
const refund = await request('POST /hooks/refund-requested', body, tryOf('msg_3'));
out('refund', refund);
isClaimServiceDown = false; // hide
const refundAgain = await request('POST /hooks/refund-requested', body, tryOf('msg_3'));
out('refundAgain', refundAgain);
await app.stop(); // hide`,
      },
      {
        id: 'webhook-receivers-once-running',
        title: 'A slow handler and an impatient sender',
        intro:
          'Opening a damage claim takes the insurer half a minute, and Velo’s 15-second timeout ends first, so Velo tries again while the first try still runs. The second try gets 409 and runs nothing; Velo tries later and by then the id is done. Why 409 and not 200: the work is not finished, and a 2xx would tell Velo to stop trying for a message that might still fail. The example lets the handler finish after the second try.',
        kind: 'run',
        logs: false,
        code: `// src/hooks/velo-hooks.controller.ts
${IMPORTS}
import { testTool } from '@leyyo/core/testing'; // hide
import { webhookSignature } from '@leyyo/webhook-signature';
import { VerifyWebhook } from '@leyyo/webhook-receiver';

const FQN = defineNamespace('insurer.hooks');
const VELO_SECRET = 'whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw';
let finishClaim: (() => void) | undefined; // hide

@HttpApi('/hooks')
class VeloHooksApi {
  @Post('/damage-reported')
  @VerifyWebhook({ secrets: [VELO_SECRET] })
  @Input('unknown')
  @Output('undefined')
  @Status(204)
  async damageReported(_event: unknown): Promise<void> {
    await new Promise<void>((resolve) => (finishClaim = resolve)); // opens a claim, slowly
  }
}

@Fqn(FQN)
@Controller()
class VeloHooksController extends VeloHooksApi {}

const app = await testKit.app({ classes: [VeloHooksController, HttpServerHost] }); // hide
${SEND}
// hide-start
const body = '{"data":{"rentalId":"r-1001","damage":"brake"}}';
const tryOf = () => webhookSignature.sign({ id: 'msg_2', body, secrets: [VELO_SECRET] });
const firstTry = request('POST /hooks/damage-reported', body, tryOf());
await testTool.until(() => finishClaim !== undefined);
// hide-end
// Velo's second try, while the first still runs
const secondTry = await request('POST /hooks/damage-reported', body, tryOf());
out('secondTry', secondTry);
finishClaim?.(); // hide
out('await firstTry', await firstTry);
await app.stop(); // hide`,
      },
    ],
    nest: '`@nestjs/webhooks` deduplicates incoming webhooks; without it, a table of seen ids written by hand in every receiver, often filled before the handler ran, so a failed message is never tried again.',
  },
  {
    id: 'stores',
    principles: ['12f-6'],
    level: 'scale',
    label: 'Where the ids are kept',
    summary:
      "The ids live in a store of `webhookReceivers`, attached by name; a route names its store in `ids` (`main` by default). Without an attached `main`, a route on it makes a memory one (`webhookReceivers.attachMemory(name?, { memory: { reason } }?)`, `memoryWebhookIdStore()`): it keeps at most 100,000 ids and drops the oldest first, and it serves one pod, since with several pods a message may run once per pod. So a memory store is a developer warning in `development` and `test` (`leyyo.webhook.receiver.memory`) and stops the start elsewhere (`leyyo.webhook.receiver.memory-refused`) unless a reason is given: `memory: { reason }` or `WEBHOOK_RECEIVER_MEMORY_REASON`. For several pods, `WebhookReceiverRecords.create().configure({ store: 'main' }).attach()` of `@leyyo/webhook-receiver-records` keeps the ids on the system records of `@leyyo/record`, on any record store: one store for every pod, so a message runs once across them. A store of your own goes to `webhookReceivers.attach(name, store)`; `webhookReceivers.get(name?)` answers a store, `find(name?)` without making one. `WebhookReceiverHost` opens the stores with the checks of the start and checks the names the routes use: an unknown one is `leyyo.webhook.receiver.unknown`, a taken name `leyyo.webhook.receiver.name-taken`, a name that is not kebab-case `leyyo.webhook.receiver.invalid-name`, an `ids` that is no name `leyyo.webhook.receiver.invalid-ids`. A `WebhookIdStore` has a `name` and three methods (and `open` and `stop` when it needs them). `claim(key, ttlMs)` takes an id for a call for at most `ttlMs`, the `runningMs` of the route (then another try may take it, e.g. after the pod died) and answers what it found, a `WebhookIdState` (`WebhookIdStateItems`): `claimed` (new, now this call’s), `running` (another call handles it) or `done` (handled already). It must be atomic: of two calls at once, one gets `claimed` (`SET key running NX PX ttlMs` on Redis, an insert on a unique key in a table). `complete(key, keepMs)` marks it handled for `keepMs`; `release(key)` frees it after the handler failed. `keepMs` of the decorator sets how long a done id is kept (`WEBHOOK_KEEP_MS`, 86400000, by default): longer than the sender retries; `runningMs` defaults to `WEBHOOK_RUNNING_MS` (300000). `ids: false` turns it off, so every call runs (a route for the test calls of a sender, say). Every scheme uses the store (since 0.1.5; `stripe` and `slack` by the hash of their signature, before that not at all), and one store shared by several routes dedupes a delivery across them, as the key has no path.",
    examples: [
      {
        id: 'webhook-receivers-stores',
        title: 'Every pod sees the handled ids',
        intro:
          'The insurer runs its hooks service on four pods. With the default store each pod keeps its own ids, so Velo’s second try landed on another pod and ran again. The ids go into one store every pod shares, on Redis, with an atomic claim. Velo retries for a week, so the ids are kept that long, and its handler may take up to 15 minutes. The store here wraps the memory store and writes down what it is asked, where a real one talks to Redis; Velo sends one message twice.',
        kind: 'run',
        logs: false,
        code: `// src/hooks/velo-ids.store.ts
${IMPORTS}
import { webhookSignature } from '@leyyo/webhook-signature';
import { memoryWebhookIdStore, VerifyWebhook, webhookReceivers, type WebhookIdStore } from '@leyyo/webhook-receiver';

// In production one store on Redis that every pod shares; here it wraps the memory store
const kept = memoryWebhookIdStore();
const asked: string[] = [];
const veloIds: WebhookIdStore = {
  name: 'velo-ids',
  async claim(key, ttlMs) {
    const state = await kept.claim(key, ttlMs); // SET key running NX PX ttlMs
    asked.push(\`claim \${key} for \${ttlMs} ms: \${state}\`);
    return state;
  },
  async complete(key, keepMs) {
    asked.push(\`complete \${key}, kept \${keepMs} ms\`);
    await kept.complete(key, keepMs);
  },
  async release(key) {
    asked.push(\`release \${key}\`);
    await kept.release(key);
  },
};

// src/main.ts: the store of ids every route uses unless it names another
webhookReceivers.attach('main', veloIds);

// src/hooks/velo-hooks.controller.ts
const FQN = defineNamespace('insurer.hooks');
const VELO_SECRET = 'whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw';

@HttpApi('/hooks')
class VeloHooksApi {
  @Post('/velo')
  @VerifyWebhook({ secrets: [VELO_SECRET], keepMs: 7 * 86_400_000, runningMs: 15 * 60_000 })
  @Input('unknown')
  @Output('undefined')
  @Status(204)
  async velo(_event: unknown): Promise<void> {}
}

@Fqn(FQN)
@Controller()
class VeloHooksController extends VeloHooksApi {}

const app = await testKit.app({ classes: [VeloHooksController, HttpServerHost] }); // hide
${SEND}
const body = '{"data":{"rentalId":"r-1001"}}'; // hide
await request('POST /hooks/velo', body, webhookSignature.sign({ id: 'msg_1', body, secrets: [VELO_SECRET] }));
await request('POST /hooks/velo', body, webhookSignature.sign({ id: 'msg_1', body, secrets: [VELO_SECRET] }));
out('asked', asked);
await app.stop(); // hide`,
      },
    ],
    nest: 'Whatever the receiver writes itself; an in-memory set breaks as soon as a second pod runs.',
  },
  {
    id: 'schemes',
    principles: ['dry'],
    level: 'scale',
    label: 'Stripe, GitHub, Slack, Shopify and QStash',
    summary:
      '`scheme` names how the sender signs (`WebhookScheme`): `standard`, `stripe`, `github`, `slack`, `shopify` or `qstash` (`qstash` since 0.1.2, which needs `@leyyo/webhook-signature` 0.1.5), each checked by `webhookSchemes.verify` of `@leyyo/webhook-signature` (the headers and the signed content of each are on Webhook signatures, `/webhook-signatures/#provider-schemes`). `toleranceMs` limits the signed timestamp of `standard`, `stripe` and `slack`, and the `exp` and `nbf` of QStash’s token; GitHub and Shopify sign none, so only the store keeps a replay out, for `keepMs`, and their routes keep it on. A GitHub delivery sent again is answered without running the handler, also with a new `X-GitHub-Delivery` (the header is not signed, so the key is the hash of the signature), and another body under its signature is refused (`WebhookSignatureInvalidError`). Stripe carries the id of a message in the body (the `id` of the event) and Slack none: the decorator drops a call it saw by its signature, but each retry of theirs signs a new timestamp, so the handler still drops an event it saw by its id. For `qstash` the secrets are the current and the next signing key of the Upstash console, and the key is the `jti` claim of the token (`Upstash-Message-Id` is only the id for logs). One pair of keys signs every message of the Upstash account, so a message meant for another of your endpoints carries a valid signature too; QStash writes the address it called into the `sub` claim of its token, and `url` (since 0.1.6 of `@leyyo/webhook-signature`, 0.1.2 of this package) is the address it must equal, or the call is refused as `WebhookSignatureInvalidError`. Why the route does not take it from the call: behind a gateway or a proxy the route sees its own path, not the public address QStash called. `url` is a text, or a function read on every call (from config, like `secrets`); left out, `sub` is not checked. A job queue on QStash is `@leyyo/queue-qstash`, which takes its pushes on a route of its own (`/queues/#qstash`). The notifications of payment providers, with schemes of their own (Adyen’s HMAC over fields, PayPal’s verification API), are checked by the drivers of `@leyyo/payment`, and taken on a route with `@PaymentWebhook` of `@leyyo/payment-http` (`/payments/#notifications`), not with this decorator.',
    examples: [
      {
        id: 'webhook-receivers-schemes',
        title: 'GitHub and Stripe on one controller',
        intro:
          'Velo’s release bot hears about pull requests from GitHub, and its billing hears about payments from Stripe; each signs its own way, and the team did not want two SDKs and two ways to get at the raw body. The `scheme` says how the sender signs. GitHub signs no time, so the route runs each delivery once by the hash of its signature, also when a replay comes with a new `X-GitHub-Delivery`; Stripe signs a new timestamp into every retry, so its handler keeps the ids of the events it handled (a set stands for that table). Each call is signed here the way the provider signs it, with secrets of the example, and sent twice.',
        kind: 'run',
        logs: false,
        code: `// src/hooks/velo-hooks.controller.ts
${IMPORTS}
import { webhookHmac } from '@leyyo/webhook-signature';
import { VerifyWebhook } from '@leyyo/webhook-receiver';

const FQN = defineNamespace('velo.hooks');
const GITHUB_SECRET = 'gh-secret-of-the-example'; // from config in production
const STRIPE_SECRET = 'whsec_stripe_example'; // as the Stripe dashboard shows it
const handledStripeEvents = new Set<string>(); // in production: a table

@HttpApi('/hooks')
class ProviderHooksApi {
  @Post('/github')
  @VerifyWebhook({ scheme: 'github', secrets: [GITHUB_SECRET] }) // runs each signed delivery once
  @Input('unknown')
  @Output('undefined')
  @Status(204)
  async pullRequest(event: unknown): Promise<void> {
    out('pull request', (event as { action: string }).action);
  }

  @Post('/stripe')
  @VerifyWebhook({ scheme: 'stripe', secrets: [STRIPE_SECRET] }) // a retry signs a new timestamp
  @Input('unknown')
  @Output('undefined')
  @Status(204)
  async payment(event: unknown): Promise<void> {
    const { id, type } = event as { id: string; type: string };
    if (handledStripeEvents.has(id)) return;
    handledStripeEvents.add(id);
    out('payment', \`\${id} \${type}\`);
  }
}

@Fqn(FQN)
@Controller()
class ProviderHooksController extends ProviderHooksApi {}

const app = await testKit.app({ classes: [ProviderHooksController, HttpServerHost] }); // hide
${SEND}
// hide-start
const delivery = '{"action":"opened","number":42}';
const githubHeaders = { 'X-Hub-Signature-256': 'sha256=' + webhookHmac.hmac('sha256', GITHUB_SECRET, delivery, 'hex'), 'X-GitHub-Delivery': 'd-42' };
const event = '{"id":"evt_1","type":"payment_intent.succeeded"}';
const t = Math.floor(Date.now() / 1000);
const stripeHeaders = { 'Stripe-Signature': \`t=\${t},v1=\` + webhookHmac.hmac('sha256', STRIPE_SECRET, \`\${t}.\${event}\`, 'hex') };
// hide-end
// A pull request, then the same call replayed with a new X-GitHub-Delivery; Stripe a payment twice
await request('POST /hooks/github', delivery, githubHeaders);
const githubAgain = await request('POST /hooks/github', delivery, { ...githubHeaders, 'X-GitHub-Delivery': 'd-43' });
out('githubAgain', githubAgain);
await request('POST /hooks/stripe', event, stripeHeaders);
const stripeAgain = await request('POST /hooks/stripe', event, stripeHeaders);
out('stripeAgain', stripeAgain);
await app.stop(); // hide`,
      },
      {
        id: 'webhook-receivers-schemes-qstash',
        title: 'A nightly QStash schedule closes open rentals, and only that schedule',
        intro:
          'A QStash schedule calls Velo every night to close the rentals left open. The same Upstash keys also sign the reminder messages of another route, so the route names its own public address in `url`: a message QStash signed for `/hooks/send-reminders` is refused here. A hidden helper signs the calls as QStash does: a JWT under the current signing key, with the address in `sub` and the SHA-256 of the body.',
        kind: 'run',
        logs: false,
        code: `// src/hooks/nightly-hooks.controller.ts
${IMPORTS}
import { createHash, createHmac } from 'node:crypto'; // hide
import { VerifyWebhook } from '@leyyo/webhook-receiver';

const FQN = defineNamespace('velo.hooks');
const QSTASH_CURRENT_SIGNING_KEY = 'sig_7kYjw48mhY7kAjqNGcy6cr29RJ6r'; // from config in production
const QSTASH_NEXT_SIGNING_KEY = 'sig_5ZB6DVzB1wjE8S6rZ7eenA8Pdnhs';
// behind the gateway the route can't see the address QStash called, so it comes from config
const publicUrl = (): string => 'https://api.velo.example/hooks/close-open-rentals';

@HttpApi('/hooks')
class NightlyHooksApi {
  @Post('/close-open-rentals')
  @VerifyWebhook({
    scheme: 'qstash',
    secrets: [QSTASH_CURRENT_SIGNING_KEY, QSTASH_NEXT_SIGNING_KEY],
    url: publicUrl, // the sub claim of QStash's token must be this address
  })
  @Input('unknown')
  @Output('undefined')
  @Status(204)
  async closeOpenRentals(job: unknown): Promise<void> {
    out('job', job);
  }
}

@Fqn(FQN)
@Controller()
class NightlyHooksController extends NightlyHooksApi {}

const app = await testKit.app({ classes: [NightlyHooksController, HttpServerHost] }); // hide
${SEND}
// hide-start
const signedByQstash = (url: string, rawBody: string): string => {
  const now = Math.floor(Date.now() / 1000);
  const part = (value: object): string => Buffer.from(JSON.stringify(value)).toString('base64url');
  const head = part({ alg: 'HS256', typ: 'JWT' });
  const claims = part({ iss: 'Upstash', sub: url, iat: now, nbf: now, exp: now + 300, jti: 'jwt_1', body: createHash('sha256').update(rawBody).digest('base64url') });
  return head + '.' + claims + '.' + createHmac('sha256', QSTASH_CURRENT_SIGNING_KEY).update(head + '.' + claims).digest('base64url');
};
// hide-end
// The nightly schedule: QStash's JWT for this address, and the id of the message
const body = '{"olderThanHours":24}';
const nightly = await request('POST /hooks/close-open-rentals', body, {
  'Upstash-Signature': signedByQstash('https://api.velo.example/hooks/close-open-rentals', body),
  'Upstash-Message-Id': 'msg_26hZCxZCuWyyTWPmSVBrNB882AMR',
});
out('nightly', nightly);

// A reminder message, signed by the same keys for another route, sent here instead
const reminder = '{"rentalId":"r-1001","remind":"return-bike"}';
const misrouted = await request('POST /hooks/close-open-rentals', reminder, {
  'Upstash-Signature': signedByQstash('https://api.velo.example/hooks/send-reminders', reminder),
  'Upstash-Message-Id': 'msg_3JTmb2kq9XRsUuA5hZ1cn2GmQ8Lp',
});
out('misrouted', misrouted);
await app.stop(); // hide`,
      },
    ],
    nest: 'Each provider’s SDK in a controller of its own (`stripe.webhooks.constructEvent`, `@octokit/webhooks`, the `Receiver` of `@upstash/qstash`), each with its own way to the raw body.',
  },
  {
    id: 'mistakes',
    principles: ['fail-fast'],
    level: 'scale',
    label: 'Mistakes',
    summary:
      'Two mistakes are refused where the decorator is written, as the class loads: options without `secrets`, or `secrets` that is neither a list nor a function (one secret given as a string, say: `leyyo.webhook.receiver.no-secrets`), and a `scheme` that is not one of `WebhookSchemeItems` (`leyyo.webhook.receiver.unknown-scheme`, since 0.1.1; its params name the scheme). One shows only when a call comes, as the secrets are read then: secrets that are all empty, such as a config value left unset (`leyyo.webhook.no-secret` of `@leyyo/webhook-signature`), fail every call as a developer error (answered 500, the key in the log) rather than letting one through. Test a webhook route once after a deploy with a call of the sender (most providers have a button for it).',
    examples: [
      {
        id: 'webhook-receivers-mistakes',
        title: 'A secret missing from the config fails loudly',
        intro:
          'Nobody set `GITHUB_WEBHOOK_SECRET` in staging. The route loads, and its first call fails as a 500 with `leyyo.webhook.no-secret` in the log, never as a pass.',
        kind: 'run',
        logs: false,
        code: `// src/hooks/github-hooks.controller.ts
${IMPORTS}
import { VerifyWebhook } from '@leyyo/webhook-receiver';

const FQN = defineNamespace('velo.hooks');
const config = { githubSecret: '' }; // stands for the config: GITHUB_WEBHOOK_SECRET was never set

@HttpApi('/hooks')
class GithubHooksApi {
  @Post('/github')
  @VerifyWebhook({ scheme: 'github', secrets: () => [config.githubSecret] })
  @Input('unknown')
  @Output('undefined')
  @Status(204)
  async github(_event: unknown): Promise<void> {}
}

@Fqn(FQN)
@Controller()
class GithubHooksController extends GithubHooksApi {}

const app = await testKit.app({ classes: [GithubHooksController, HttpServerHost] }); // hide
${SEND}

// GitHub's first call after the deploy to staging
const answer = await request('POST /hooks/github', '{"action":"opened"}', { 'X-Hub-Signature-256': 'sha256=00' });
out('answer', answer);
await app.stop(); // hide`,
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
    does: 'how the sender signs (`WebhookScheme`): `standard`, `stripe`, `github`, `slack`, `shopify`, `qstash`',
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
    does: 'how far a signed timestamp may be from now, either way (`standard`, `stripe`, `slack`; the `exp` and `nbf` of `qstash`)',
  },
  {
    option: 'url',
    default: 'none (not checked)',
    does: 'the public address QStash calls, a text or a function read on every call; the `sub` claim of a `qstash` token must equal it (since 0.1.2)',
  },
  {
    option: 'ids',
    default: 'a memory store of the pod',
    does: 'the `WebhookIdStore` of handled messages, so a message runs once within `keepMs`, by a key its signature fixes and without the path (every scheme since 0.1.5); `false` runs every call',
  },
  {
    option: 'keepMs',
    default: '`WEBHOOK_KEEP_MS` (24 hours)',
    does: 'how long a handled message is kept, shorter when its signature stops passing sooner (the timestamp of `stripe` and `slack`, the `exp` of `qstash`): a dedupe window, not a replay guard, so handlers are idempotent',
  },
  {
    option: 'runningMs',
    default: '`WEBHOOK_RUNNING_MS` (5 minutes)',
    does: 'how long a call holds its key while its handler runs, at most; a repeat after it runs the handler again',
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
    does: '`claim(key, ttlMs)`, `complete(key, keepMs)`, `release(key)`: where the keys of handled messages are kept; `claim` is atomic',
  },
  {
    member: 'memoryWebhookIdStore()',
    does: 'a new memory store of one pod, at most 100,000 keys, the oldest dropped first: what `webhookReceivers.attachMemory()` attaches, and for tests',
  },
  {
    member: 'WebhookIdState, WebhookIdStateItems',
    does: 'what `claim` found: `claimed`, `running`, `done`; its texts are under `leyyo.webhook.receiver.WebhookIdState`',
  },
  {
    member: 'WEBHOOK_KEEP_MS',
    does: '86400000: how long a handled message is kept by default',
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
