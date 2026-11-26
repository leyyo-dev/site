/**
 * The webhook receivers page (`/webhook-receivers/`): `@leyyo/webhook-receiver` 0.1.2 of
 * leyyo/webhook-mono. `@VerifyWebhook` on a route of `@leyyo/server`: the signature checked over
 * the raw body before anything reads the call, the secrets read on every call and rotated, a
 * message run once by its id, the stores of the ids, the schemes of Stripe, GitHub, Slack,
 * Shopify and QStash on a route, and the mistakes.
 *
 * The examples start a test application of `@leyyo/test` with the controller and send each call
 * with `app.inject` the way a sender does: the bytes of the body as they came (`rawBody`, taken
 * by the in-memory server of `@leyyo/server` since 2.0.36), which the server also parses as JSON.
 * A hidden `send` helper does that in the examples with several calls, and the senders' signatures
 * are made in the example at the current time; the outputs hold only statuses, error names and
 * what the handlers saw, so they are the same on every run. The page draws them `natural`
 * (`src/components/natural.ts`), one scenario each. Each example runs in a process of its own
 * (`isolate`). `node commands/examples.cjs webhook-receivers` runs them; their outputs go into
 * `webhook-receivers.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

/** A call as a sender makes it, hidden on the page: the bytes of the body as they came. */
const SEND = `// hide-start
const send = async (path: string, body: string, headers: Record<string, string>): Promise<string> => {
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

/** The same imports, hidden on the page (an example that repeats the route of the one before). */
const HIDDEN_IMPORTS = IMPORTS.split('\n')
  .map((line) => (line.endsWith('// hide') ? line : `${line} // hide`))
  .join('\n');

export const WEBHOOK_RECEIVERS_SECTIONS: readonly PiiSink[] = [
  {
    id: 'verify',
    principles: ['secure-by-default', 'fail-fast'],
    level: 'beginner',
    label: 'A route that takes webhooks',
    summary:
      "A route that receives webhooks must know the call came from its sender and was not changed on the way, before it reads a byte of it. `@VerifyWebhook({ scheme, secrets })` of `@leyyo/webhook-receiver` puts that check on a route of `@leyyo/server`. It is an interceptor that wraps the whole call (`wraps: 'call'`): it runs before the other checks and the input pipeline, so a forged or changed call never reaches a validator, a mapper or the handler. It checks the signature with `webhookSchemes.verify` of `@leyyo/webhook-signature` over `HttpRequest.rawBody`, the bytes of the body as the sender signed them (a body parsed and written again would differ), and refuses with 401: `WebhookHeaderAbsentError` for a missing header (a call without its `webhook-signature`), `WebhookTimestampStaleError` for a signed timestamp more than `toleranceMs` (5 minutes) from now (a call signed an hour ago), `WebhookSignatureInvalidError` when no signature matches (a body changed on the way). A call without raw bytes is refused the same way: one that did not come over HTTP, or a multipart form. In a test, `app.inject` of `@leyyo/test` takes the bytes as `rawBody` (sign the same bytes you inject); given only a parsed `body`, it writes the bytes itself as JSON, which match the signature only when the sender wrote the body the same way (a body signed with spaces fails as `WebhookSignatureInvalidError`). `scheme` is `standard` by default, the Standard Webhooks spec of `@leyyo/webhook`, Svix, Resend and Clerk. The route returns nothing (`@Output('undefined')`, here with `@Status(204)`), so a repeat of a handled message can be answered without running it. The decorator carries the tag `security`, so the server counts the route as secured: it is not closed as unsecured, also in production, which is what Leyyo assumes while `DEPLOY_ENV` is not set (the examples set none). It also carries `secures-itself`: it checks the caller without a security layer, so an application with no security provider gets no `leyyo.core.security.none` for the route (since `@leyyo/core` 2.0.102; a `security` tag alone, as `@Authenticate` has, still counts as needing one). An application that secures every route (an `@Authenticate()` on the class or for the whole app) puts `@Public()` of `@leyyo/security` next to `@VerifyWebhook`, which stays the route’s credential.",
    examples: [
      {
        id: 'webhook-receivers-verify',
        title: 'Only Velo can tell the insurer a rental ended',
        intro:
          'Velo signs each call with the secret the insurer got when it registered; the test sends the call as Velo does, the bytes of the body as they came.',
        kind: 'run',
        logs: false,
        code: `// src/hooks/hooks.controller.ts
${IMPORTS}
import { webhookSignature } from '@leyyo/webhook-signature';
import { VerifyWebhook } from '@leyyo/webhook-receiver';

const FQN = defineNamespace('insurer.hooks');
const VELO_SECRET = 'whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw'; // in production: from config

@HttpApi('/hooks')
class VeloHooksApi {
  @Post('/velo')
  @VerifyWebhook({ secrets: [VELO_SECRET] })
  @Input('unknown')
  @Output('undefined')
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

// What Velo sends: the body as it wrote it, and the three signature headers.
const body = '{ "type": "rentals.rental-ended", "data": { "rentalId": "r-1001" } }';
const headers = webhookSignature.sign({ id: 'msg_r-1001-ended', body, secrets: [VELO_SECRET] });

const answer = await send('/hooks/velo', body, headers); // POST /hooks/velo
out('answer', answer);
await app.stop(); // hide`,
      },
      {
        id: 'webhook-receivers-verify-changed',
        title: 'A call changed on the way never reaches the handler',
        intro:
          'The same route; someone between Velo and the insurer changed the rental id. The handler never runs.',
        kind: 'run',
        logs: false,
        code: `${HIDDEN_IMPORTS}
import { webhookSignature } from '@leyyo/webhook-signature';
import { VerifyWebhook } from '@leyyo/webhook-receiver'; // hide
// hide-start
const FQN = defineNamespace('insurer.hooks');
const VELO_SECRET = 'whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw';
@HttpApi('/hooks')
class VeloHooksApi {
  @Post('/velo')
  @VerifyWebhook({ secrets: [VELO_SECRET] })
  @Input('unknown')
  @Output('undefined')
  @Status(204)
  async rentalEnded(event: unknown): Promise<void> {
    out('event', event);
  }
}
@Fqn(FQN)
@Controller()
class VeloHooksController extends VeloHooksApi {}
const app = await testKit.app({ classes: [VeloHooksController, HttpServerHost] }); // hide
// hide-end
${SEND}

const signedBody = '{"type":"rentals.rental-ended","data":{"rentalId":"r-1001"}}';
const headers = webhookSignature.sign({ id: 'msg_r-1001-ended', body: signedBody, secrets: [VELO_SECRET] });
const arrived = signedBody.replace('r-1001', 'r-1002');

const answer = await send('/hooks/velo', arrived, headers);
out('answer', answer);
await app.stop(); // hide`,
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
      '`secrets` (`WebhookSecrets`) is a list, or a function that returns one (or a promise of one), called on every call: `secrets: () => [config.get(HooksConfig).veloSecret]` takes a changed secret without a restart. A call passes when any of the secrets matches, so a secret is rotated without a moment in which calls fail: the receiver adds the new secret next to the old one, the sender switches (a sender of the Standard Webhooks spec signs with both for a while, one entry each), and the receiver drops the old secret once no call carries it; a late call signed only with the old secret is then refused (`WebhookSignatureInvalidError`). For `standard` a secret is `whsec_` and base64, as `webhookSignature.verify` takes it, or a public key `whpk_` with `endpointId` (the id of the endpoint the sender signs into a `v2a` signature, on Webhook signatures, `/webhook-signatures/#asymmetric`); for the other schemes it is the signing secret exactly as the provider shows it, used as text. A function that returns no secret at all fails each call as a developer error (`leyyo.webhook.no-secret`, answered 500), never as a pass.',
    examples: [
      {
        id: 'webhook-receivers-secrets',
        title: 'Rotate the shared secret without a failed call',
        intro:
          'A variable stands for the config of the insurer, changed while it runs; `send` posts a call as Velo does, signed with the secrets given.',
        kind: 'run',
        logs: false,
        code: `// src/hooks/hooks.controller.ts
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
  @VerifyWebhook({ secrets: () => veloSecrets }) // read on every call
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
const body = '{"type":"rentals.rental-ended","data":{"rentalId":"r-1001"}}';
const callSignedWith = (id: string, ...secrets: string[]) => send('/hooks/velo', body, webhookSignature.sign({ id, body, secrets }));

veloSecrets = [newSecret, oldSecret]; // the rotation starts: the insurer holds both
out('signed with the old secret', await callSignedWith('msg_1', oldSecret));
out('Velo switched', await callSignedWith('msg_2', newSecret, oldSecret));

veloSecrets = [newSecret]; // the rotation is over
out('signed with the new secret', await callSignedWith('msg_3', newSecret));
await app.stop(); // hide`,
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
      'A sender delivers at least once: it tries again until it gets a 2xx, for hours and with a new timestamp and signature each time, but always with the same id of the message. A signature proves who sent a call, not that it is the first one, so `@VerifyWebhook` also runs each message once, by the id the scheme sends (`webhook-id` of `standard`, `X-GitHub-Delivery` of `github`, `X-Shopify-Webhook-Id` of `shopify`, `Upstash-Message-Id` of `qstash`). After the signature, it claims the id in a `WebhookIdStore` and the answer decides: a new id is claimed for at most `runningMs` (`WEBHOOK_RUNNING_MS`, 5 minutes) and the handler runs; once it succeeded the id is kept as done for `keepMs` (`WEBHOOK_KEEP_MS`, 24 hours, longer than the senders retry). A repeat of a done message is answered at once (2xx, no body) without running the handler, so the sender stops trying. A repeat while the first try still runs answers 409 `WebhookInProgressError` (its `id` in the params), so the sender tries later and the handler never runs twice at the same time. A handler that fails frees the id (its error is answered as usual), so the next try of the sender runs it again. The key is the scheme, the path of the call and the id, so two routes never share an id: the same id on another route runs that route’s handler. A repeat that comes after `runningMs` while the handler still runs claims the id again and runs the handler a second time: give a route whose handler may take longer a longer `runningMs` (a pod that dies frees its ids only after it, so not much longer than needed), or keep the handler short and hand long work to a queue.',
    examples: [
      {
        id: 'webhook-receivers-once',
        title: 'Velo retries, the claim is opened once',
        intro:
          'Velo got no answer to its first try, so it sends the message again with a new timestamp and signature; `send` posts a call as Velo does.',
        kind: 'run',
        logs: false,
        code: `// src/hooks/hooks.controller.ts
${IMPORTS}
import { webhookSignature } from '@leyyo/webhook-signature';
import { VerifyWebhook } from '@leyyo/webhook-receiver';

const FQN = defineNamespace('insurer.hooks');
const VELO_SECRET = 'whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw';
let timesHandled = 0;

@HttpApi('/hooks')
class VeloHooksApi {
  @Post('/rental-ended')
  @VerifyWebhook({ secrets: [VELO_SECRET] })
  @Input('unknown')
  @Output('undefined')
  @Status(204)
  async rentalEnded(_event: unknown): Promise<void> {
    timesHandled++;
  }
}

@Fqn(FQN)
@Controller()
class VeloHooksController extends VeloHooksApi {}

const app = await testKit.app({ classes: [VeloHooksController, HttpServerHost] }); // hide
${SEND}
const body = '{"data":{"rentalId":"r-1001"}}';

out('first try', await send('/hooks/rental-ended', body, webhookSignature.sign({ id: 'msg_1', body, secrets: [VELO_SECRET] })));
out('second try', await send('/hooks/rental-ended', body, webhookSignature.sign({ id: 'msg_1', body, secrets: [VELO_SECRET] })));
out('timesHandled', timesHandled);
await app.stop(); // hide`,
      },
      {
        id: 'webhook-receivers-once-running',
        title: 'A slow handler and an impatient sender',
        intro:
          'Opening a damage claim is slow; Velo’s timeout ends first and it tries again. The example lets the handler finish after the second try.',
        kind: 'run',
        logs: false,
        code: `// src/hooks/hooks.controller.ts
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
const body = '{"data":{"rentalId":"r-1001","damage":"brake"}}';

const firstTry = send('/hooks/damage-reported', body, webhookSignature.sign({ id: 'msg_2', body, secrets: [VELO_SECRET] }));
await testTool.until(() => finishClaim !== undefined); // hide
out('second try', await send('/hooks/damage-reported', body, webhookSignature.sign({ id: 'msg_2', body, secrets: [VELO_SECRET] })));
finishClaim?.(); // hide
out('first try', await firstTry);
await app.stop(); // hide`,
      },
      {
        id: 'webhook-receivers-once-failed',
        title: 'A failed handler gets the next try',
        intro:
          'The claims service is down at the first try; Velo’s next try runs the handler again.',
        kind: 'run',
        logs: false,
        code: `// src/hooks/hooks.controller.ts
${IMPORTS}
import { ServiceUnavailableError } from '@leyyo/core';
import { webhookSignature } from '@leyyo/webhook-signature';
import { VerifyWebhook } from '@leyyo/webhook-receiver';

const FQN = defineNamespace('insurer.hooks');
const VELO_SECRET = 'whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw';
let isClaimServiceDown = true; // stands for a service the handler calls

@HttpApi('/hooks')
class VeloHooksApi {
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
const body = '{"data":{"rentalId":"r-1001"}}';

out('first try', await send('/hooks/refund-requested', body, webhookSignature.sign({ id: 'msg_3', body, secrets: [VELO_SECRET] })));
isClaimServiceDown = false;
out('next try', await send('/hooks/refund-requested', body, webhookSignature.sign({ id: 'msg_3', body, secrets: [VELO_SECRET] })));
await app.stop(); // hide`,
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
      'By default the ids live in a memory store of the pod (`memoryWebhookIdStore()`), made on the first route that needs one and shared by its routes; it keeps at most 100,000 ids and drops the oldest first. That serves one pod. With several pods a repeat may reach another pod, so the application gives every route the same store in `ids`, on Redis or a table: a `WebhookIdStore` has three methods. `claim(key, ttlMs)` takes an id for a call for at most `ttlMs`, the `runningMs` of the route (then another try may take it, e.g. after the pod died) and answers what it found, a `WebhookIdState` (`WebhookIdStateItems`): `claimed` (new, now this call’s), `running` (another call handles it) or `done` (handled already). It must be atomic: of two calls at once, one gets `claimed` (`SET key running NX PX ttlMs` on Redis, an insert on a unique key in a table). `complete(key, keepMs)` marks it handled for `keepMs`; `release(key)` frees it after the handler failed. `keepMs` of the decorator sets how long a done id is kept (`WEBHOOK_KEEP_MS`, 86400000, by default): longer than the sender retries; `runningMs` defaults to `WEBHOOK_RUNNING_MS` (300000). `ids: false` turns it off, so every call runs (a route for the test calls of a sender, say); schemes without an id in the headers (`stripe`, `slack`) never use the store at all, and their handlers drop repeats by the id of the event themselves.',
    examples: [
      {
        id: 'webhook-receivers-stores',
        title: 'Every pod sees the handled ids',
        intro:
          'A store of your own; here it keeps the ids in the memory store and writes down what it is asked, where a real one talks to Redis. Velo retries for a week, so the ids are kept that long, and its handler may take up to 15 minutes. Velo sends one message twice.',
        kind: 'run',
        logs: false,
        code: `// src/hooks/hooks.controller.ts
${IMPORTS}
import { webhookSignature } from '@leyyo/webhook-signature';
import { memoryWebhookIdStore, VerifyWebhook, type WebhookIdStore } from '@leyyo/webhook-receiver';

const FQN = defineNamespace('insurer.hooks');
const VELO_SECRET = 'whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw';

// In production: one store on Redis or a table that every pod shares, with an atomic claim.
const kept = memoryWebhookIdStore();
const asked: string[] = [];
const veloIds: WebhookIdStore = {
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

@HttpApi('/hooks')
class VeloHooksApi {
  @Post('/velo')
  @VerifyWebhook({ secrets: [VELO_SECRET], ids: veloIds, keepMs: 7 * 86_400_000, runningMs: 15 * 60_000 })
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
const body = '{"data":{"rentalId":"r-1001"}}';
await send('/hooks/velo', body, webhookSignature.sign({ id: 'msg_1', body, secrets: [VELO_SECRET] }));
await send('/hooks/velo', body, webhookSignature.sign({ id: 'msg_1', body, secrets: [VELO_SECRET] }));

out('asked', asked);
await app.stop(); // hide`,
      },
    ],
    nest: 'Whatever the receiver writes itself; an in-memory set breaks as soon as a second pod runs.',
  },
  {
    id: 'schemes',
    principles: ['dry'],
    level: 'expert',
    label: 'Stripe, GitHub, Slack, Shopify and QStash',
    summary:
      '`scheme` names how the sender signs (`WebhookScheme`): `standard`, `stripe`, `github`, `slack`, `shopify` or `qstash` (`qstash` since 0.1.2, which needs `@leyyo/webhook-signature` 0.1.5), each checked by `webhookSchemes.verify` of `@leyyo/webhook-signature` (the headers and the signed content of each are on Webhook signatures, `/webhook-signatures/#provider-schemes`). `toleranceMs` limits the signed timestamp of `standard`, `stripe` and `slack`, and the `exp` and `nbf` of QStash’s token; GitHub and Shopify sign none, so only their id keeps a replay out, and their routes keep the id store on. A GitHub delivery sent again is answered without running the handler, and another body under its signature is refused (`WebhookSignatureInvalidError`). Stripe carries the id of a message in the body (the `id` of the event) and Slack none: the decorator runs every call of theirs, and the handler drops an event it saw by its id. For `qstash` the secrets are the current and the next signing key of the Upstash console, and the id is `Upstash-Message-Id`. One pair of keys signs every message of the Upstash account, so a message meant for another of your endpoints carries a valid signature too; QStash writes the address it called into the `sub` claim of its token, and `url` (since 0.1.6 of `@leyyo/webhook-signature`, 0.1.2 of this package) is the address it must equal, or the call is refused as `WebhookSignatureInvalidError`. Why the route does not take it from the call: behind a gateway or a proxy the route sees its own path, not the public address QStash called. `url` is a text, or a function read on every call (from config, like `secrets`); left out, `sub` is not checked. A job queue on QStash is `@leyyo/queue-qstash`, which takes its pushes on a route of its own (`/queues/#qstash`). The notifications of payment providers, with schemes of their own (Adyen’s HMAC over fields, PayPal’s verification API), are checked by the drivers of `@leyyo/payment`, and taken on a route with `@PaymentWebhook` of `@leyyo/payment-http` (`/payments/#notifications`), not with this decorator.',
    examples: [
      {
        id: 'webhook-receivers-schemes',
        title: 'Take GitHub’s pull request events',
        intro:
          'GitHub tells Velo’s release service about pull requests; the delivery is signed here the way GitHub signs it, with a secret of the example, and sent twice.',
        kind: 'run',
        logs: false,
        code: `// src/hooks/hooks.controller.ts
${IMPORTS}
import { webhookHmac } from '@leyyo/webhook-signature';
import { VerifyWebhook } from '@leyyo/webhook-receiver';

const FQN = defineNamespace('velo.hooks');
const GITHUB_SECRET = 'gh-secret-of-the-example'; // from config in production

@HttpApi('/hooks')
class GithubHooksApi {
  @Post('/github')
  @VerifyWebhook({ scheme: 'github', secrets: [GITHUB_SECRET] })
  @Input('unknown')
  @Output('undefined')
  @Status(204)
  async pullRequest(event: unknown): Promise<void> {
    out('action', (event as { action: string }).action);
  }
}

@Fqn(FQN)
@Controller()
class GithubHooksController extends GithubHooksApi {}

const app = await testKit.app({ classes: [GithubHooksController, HttpServerHost] }); // hide
${SEND}
// What GitHub sends: the HMAC of the body in hex, and the id of the delivery.
const delivery = '{"action":"opened","number":42}';
const headers = { 'X-Hub-Signature-256': 'sha256=' + webhookHmac.hmac('sha256', GITHUB_SECRET, delivery, 'hex'), 'X-GitHub-Delivery': 'd-42' };

out('delivered', await send('/hooks/github', delivery, headers));
out('delivered again', await send('/hooks/github', delivery, headers));
await app.stop(); // hide`,
      },
      {
        id: 'webhook-receivers-schemes-stripe',
        title: 'Stop handling a Stripe event twice',
        intro:
          'Stripe sends no id in its headers, so the handler keeps the ids of the events it handled; a set stands for that table. The event is signed here as Stripe signs it.',
        kind: 'run',
        logs: false,
        code: `// src/hooks/hooks.controller.ts
${IMPORTS}
import { webhookHmac } from '@leyyo/webhook-signature';
import { VerifyWebhook } from '@leyyo/webhook-receiver';

const FQN = defineNamespace('velo.hooks');
const STRIPE_SECRET = 'whsec_stripe_example'; // as the Stripe dashboard shows it
const handledEvents = new Set<string>();

@HttpApi('/hooks')
class StripeHooksApi {
  @Post('/stripe')
  @VerifyWebhook({ scheme: 'stripe', secrets: [STRIPE_SECRET] })
  @Input('unknown')
  @Output('undefined')
  @Status(204)
  async stripe(event: unknown): Promise<void> {
    const { id, type } = event as { id: string; type: string };
    if (handledEvents.has(id)) return;
    handledEvents.add(id);
    out('handled', \`\${id} \${type}\`);
  }
}

@Fqn(FQN)
@Controller()
class StripeHooksController extends StripeHooksApi {}

const app = await testKit.app({ classes: [StripeHooksController, HttpServerHost] }); // hide
${SEND}
// What Stripe sends: t=<seconds>,v1=<hex of "{t}.{body}">.
const event = '{"id":"evt_1","type":"payment_intent.succeeded"}';
const t = Math.floor(Date.now() / 1000);
const headers = { 'Stripe-Signature': \`t=\${t},v1=\` + webhookHmac.hmac('sha256', STRIPE_SECRET, \`\${t}.\${event}\`, 'hex') };

out('delivered', await send('/hooks/stripe', event, headers));
out('delivered again', await send('/hooks/stripe', event, headers));
await app.stop(); // hide`,
      },
      {
        id: 'webhook-receivers-schemes-qstash',
        title: 'A nightly QStash schedule closes open rentals, and only that schedule',
        intro:
          'A QStash schedule calls Velo every night to close the rentals left open. The same Upstash keys also sign the reminder messages of another route, so the route names its own public address in `url`: a message QStash signed for `/hooks/send-reminders` is refused here. A hidden helper signs the calls as QStash does: a JWT under the current signing key, with the address in `sub` and the SHA-256 of the body.',
        kind: 'run',
        logs: false,
        code: `// src/hooks/hooks.controller.ts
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
// The nightly schedule: QStash's JWT for this address, and the id of the message.
const body = '{"olderThanHours":24}';
const nightly = await send('/hooks/close-open-rentals', body, {
  'Upstash-Signature': signedByQstash('https://api.velo.example/hooks/close-open-rentals', body),
  'Upstash-Message-Id': 'msg_26hZCxZCuWyyTWPmSVBrNB882AMR',
});
out('nightly', nightly);

// A reminder message, signed by the same keys for another route, sent here instead.
const reminder = '{"rentalId":"r-1001","remind":"return-bike"}';
const misrouted = await send('/hooks/close-open-rentals', reminder, {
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
    level: 'expert',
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
        code: `// src/hooks/hooks.controller.ts
${IMPORTS}
import { VerifyWebhook } from '@leyyo/webhook-receiver';

const FQN = defineNamespace('velo.hooks');
const config = { githubSecret: '' }; // GITHUB_WEBHOOK_SECRET was never set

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

const answer = await send('/hooks/github', '{"action":"opened"}', { 'X-Hub-Signature-256': 'sha256=00' });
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
    does: 'the `WebhookIdStore` of handled ids, so a message runs once (`standard`, `github`, `shopify`, `qstash`: the schemes that send an id); `false` runs every call',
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
