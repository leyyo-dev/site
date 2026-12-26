/**
 * The webhooks page (`/webhooks/`): `@leyyo/webhook` of leyyo/webhook-mono, the sending side. What
 * an application attaches (a store, an HTTP client provider that guards addresses, `@leyyo/protect`
 * for the secrets); endpoints and their owners; `emit` with a key and `endpointIds`; the sender with
 * Svix's schedule, `Retry-After`, `410 Gone`, the pause and the disable of an endpoint; replay and
 * the lists; signing in short (the page `/webhook-signatures/` has it in full); the address guard
 * (the page `/address-guard/`); the hooks and the metrics; `WebhookSettings` and `tick` where no
 * process keeps running; emits that leave with a record's change through the outbox of
 * `@leyyo/entity`; testing with the memory store and the memory receiver. The stores are on
 * `/webhook-stores/`, the routes on `/webhook-routes/`.
 *
 * The examples run in memory: the memory store (`webhooks.attachMemory()`) and the memory receiver
 * of `@leyyo/webhook/testing`
 * behind `MemoryHttpClientProvider` of `@leyyo/http/testing`, and the memory key store of
 * `@leyyo/protect` (`dataProtection.attachMemory()`) with a fixed master key. The page draws them `natural`
 * (`src/components/natural.ts`): that harness, the answers of the partner's server and the rounds
 * of the sender (`webhooks.runDue(at)`, which `WebhookHost` runs every second in a service) are
 * hidden, and each intro says what they stand for. Rounds run at fixed times (`ROUND`, in the
 * future so every delivery is due) with no jitter, so times and waits are the same on every run.
 * Each example runs in a process of its own (`isolate`): the store, the HTTP client provider and
 * the key ring are one per process, as in an application.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

/** The imports of the harness, hidden on the page. */
const BASE = `import { MemoryHttpClientProvider } from '@leyyo/http/testing'; // hide
import { dataProtection, keyRing } from '@leyyo/protect'; // hide
import { testKit } from '@leyyo/test'; // hide
import { memoryWebhookReceiver } from '@leyyo/webhook/testing'; // hide`;

/**
 * The test application of the examples, hidden: the key ring of `@leyyo/protect` (the secrets of
 * the endpoints are kept protected), the memory receiver behind the memory HTTP client, and the
 * memory store. `classes: []` (the default) keeps `WebhookHost` out, so only `runDue` runs rounds;
 * the tick example passes `[WebhookHost]` for its round of `scheduledRounds`. `reply` makes
 * an answer of the partner's server, `ROUND` is the time of the first round.
 */
const appOf = (settings = '', config = '', classes = '[]'): string => `// hide-start
const receiver = memoryWebhookReceiver();
const app = await testKit.app({
  classes: ${classes},
  config: { PROTECT_MASTER_KEYS: Buffer.alloc(32, 7).toString('base64')${config} },
  settings: { 'leyyo.webhook.WebhookSettings': { jitter: 0${settings} } },
  setup: async () => {
    dataProtection.attachMemory('main', { memory: { reason: 'an example' } });
    await keyRing.refresh();
    MemoryHttpClientProvider.create().client({ timeoutMs: 1000 }).handle(receiver.handle).attach();
    webhooks.attachMemory('main', { memory: { reason: 'an example' } });
  },
});
const reply = (status: number, headers: Record<string, string> = {}, body = '') => ({ status, headers, body: new TextEncoder().encode(body) });
const ROUND = new Date('2027-01-04T09:00:00.000Z');
const settle = (): Promise<unknown> => new Promise((resolve) => setTimeout(resolve, 20));
// hide-end`;

const STOP = `await app.stop(); // hide`;

export const WEBHOOKS_SECTIONS: readonly PiiSink[] = [
  {
    id: 'start',
    level: 'build',
    principles: ['secure-by-default', 'solid-d'],
    label: 'A first webhook',
    summary:
      'A webhook is an HTTP call a service makes to a URL one of its users registered, when something happens on its side: an invoice was paid, a rental ended. The receivers are outside the system, speak only HTTP, are slow or down for hours, and each has its own URL, event types and secret, so neither a broker nor a job queue fits; `@leyyo/webhook` keeps them in a store, sends them, tries them again and lets them be replayed. Three things are attached once at startup, all peers of the package: a store (`WebhookRecords.create().configure({ store: \'main\' }).attach()` of `@leyyo/webhook-records`, on the record store the repositories already use; it is attached under the name `main`, a taken name is `leyyo.webhook.name-taken`, and without an attached `main` the first call that needs it makes a memory store, refused outside `development` and `test` unless a reason is given), an HTTP client provider that guards addresses (undici, axios, got or superagent of `@leyyo/http-*`; the calls go through the provider of the `http-client` area, never through a socket of the package) and `@leyyo/protect`, which keeps the signing secrets of the endpoints encrypted (purpose `leyyo.webhook.endpoint-secret`), so a dump of the store signs for no one. `WebhookHost` puts the sender into the lifecycle: it starts when the application gets ready and stops, waiting up to 5 s for its round, when it drains. Then a user registers an endpoint with `webhookEndpoints.create(...)` and gets its secret (`whsec_…`, 50 characters) once, the service calls `webhooks.emit(...)` when the event happens (`outcome: \'added\'` and the number of deliveries), and the sender sends a signed `POST` of `{ "type", "timestamp", "data" }` to the URL as it was registered, its query included, with the headers `webhook-id` (the message id), `webhook-timestamp`, `webhook-signature`, `content-type` and `user-agent`; the receiver checks it with the secret it was given, as any Standard Webhooks library does.',
    examples: [
      {
        id: 'webhooks-first',
        title: 'Tell the accounting partner the moment an invoice is paid',
        intro:
          'Acme does Velo’s books and used to download a CSV of paid invoices every morning; now it wants each one as it happens. Acme registers a URL once and keeps the secret it is shown; Velo’s invoice service emits when an invoice is paid, and the sender (run every second by `WebhookHost`, out of sight here) posts it, signed. Why a store and a sender of its own, not the broker or a job queue: the receivers are outside, speak only HTTP and are slow or down for hours, each registers its own URL, events and secret, and the deliveries of one endpoint must be listed, replayed and paused together, which a queue can’t query. Acme’s server answers 200.',
        kind: 'run',
        logs: false,
        code: `// src/partners/partner.service.ts
import { webhookEndpoints, webhooks } from '@leyyo/webhook';
${BASE}

${appOf()}
// The partner portal: the secret is shown to the partner here, and never again
async function registerPartner(owner: string, url: string) {
  const { endpoint, secret } = await webhookEndpoints.create({ owner, url, types: ['invoices.*'] });
  return { endpointId: endpoint.id, secret };
}

// src/invoices/invoice.service.ts
async function markPaid(invoiceId: string, amountEur: number) {
  // ...the invoice is saved as paid; then every partner of the org that takes invoices hears of it
  return webhooks.emit({ owner: 'org-velo', type: 'invoices.invoice-paid', data: { invoiceId, amountEur } });
}

const acme = await registerPartner('org-velo', 'https://hooks.acme.example/leyyo?token=t-81');
const emitted = await markPaid('inv-1042', 49.9);
// one partner of the org takes invoices
out('emitted.deliveries', emitted.deliveries);
await webhooks.runDue(new Date()); // hide

// a second later, in the delivery list of Velo's admin page
const [delivery] = (await webhooks.listDeliveries({ endpointId: acme.endpointId })).items;
out('delivery.status', delivery.status);
// what Acme answered
out('delivery.lastStatus', delivery.lastStatus);
${STOP}`,
      },
      {
        id: 'webhooks-main',
        title: 'What main.ts attaches once',
        intro:
          'Three things the package does not choose for you: where deliveries are kept, which HTTP client sends them (one that checks addresses), and the key ring that keeps the endpoints’ secrets encrypted, so a dump of the table signs for no one.',
        kind: 'code',
        code: `// src/main.ts
import { UndiciProvider } from '@leyyo/http-undici';
import { dataProtection } from '@leyyo/protect';
import { ProtectEntity } from '@leyyo/protect-entity';
import { PostgresRecordStore } from '@leyyo/record-postgres';
import { SqlPostgres } from '@leyyo/sql-postgres';
import { webhooks } from '@leyyo/webhook';
import { WebhookRecords } from '@leyyo/webhook-records';

SqlPostgres.create().configure(SQL_POSTGRES_CONFIG).attach(); // the connection 'main'
PostgresRecordStore.create().database('main').attach(); // the record store 'main' of the repositories
UndiciProvider.create().client({ timeoutMs: 15_000 }).attach(); // connects only to public addresses
ProtectEntity.create().configure({ store: 'main' }).attach(); // the key ring of the secrets
WebhookRecords.create().configure({ store: 'main' }).attach(); // endpoints, messages, deliveries, attempts`,
        result:
          'At the ready stage `WebhookHost` makes the schema where the environment says so, opens the store, checks the HTTP client provider and starts the sender: `started { store: "records:main", isTimed: true }`.',
      },
    ],
    nest: 'The official `@nestjs/webhooks` (1.0): sent from its outbox in the transaction of the change, fanned out to the subscribed endpoints, signed the Standard Webhooks way, retried with backoff and logged, with SSRF protection, stores for PostgreSQL and MySQL. Without it, a service writes its own table of subscriptions, a BullMQ job per call with `attempts` and `backoff`, `HttpService` of `@nestjs/axios` to send, an HMAC by hand, and no guard against internal addresses; or it pays a hosted service such as Svix.',
  },
  {
    id: 'endpoints',
    level: 'build',
    principles: ['secure-by-default', 'fail-fast'],
    label: 'Endpoints and their owners',
    summary:
      "An endpoint is a URL, the event types it takes and a secret, owned by an `owner`: the opaque id of whoever registered it (a tenant, an app, a user; one service with no owners passes one constant). `webhookEndpoints.create({ owner, url, types, description })` (`CreateEndpointInput`) answers a `CreatedEndpoint`: the endpoint (`WebhookEndpoint`: `id` `ep_…`, `owner`, `url`, `types`, `status`, `pausedUntil`, `disabledReason`, `failureStreak`, `failingSince`, `description`, `createdAt`, `updatedAt`) and its secret, `whsec_` and 32 random bytes, shown only here: reads and lists never show it, and the store keeps it protected. A type given twice is kept once. `update(id, { url, types, description })` (`UpdateEndpointInput`; a field left out stays, `description: null` clears it), `pause(id, { ms })` (without `ms` until `resume`), `resume(id)` (active again, its failures forgotten), `disable(id)` (`disabledReason: 'owner'`; its waiting deliveries die, `resume` enables it), `remove(id)` (`true`, then `false` when there is none), `find(id)` and `list(owner, { limit, offset })` (`EndpointList`, the oldest first; `limit` 1 to 100, 20 by default, corrected, never refused: 500 lists 100) make the rest of `WebhookEndpoints`. An unknown id is `WebhookRecordNotFoundError` (404, `entity` and `id` in its params). The package knows no callers: the service checks that the caller may act on `endpoint.owner` before it calls these, which `@leyyo/webhook-http` does for its routes. A filter is a type (`invoices.invoice-paid`), a domain (`invoices.*`) or `*`, at least one; anything else (`Invoices.Paid`) is `WebhookTypeInvalidError` (400, the `type` in its params). The URL must be `https`, without a user or a password, on port 443, 80 or 1024 and above, at a public IP or a name that is not `localhost`, `*.localhost`, `*.local`, `*.internal` (`metadata.google.internal`) or without a dot; otherwise `WebhookUrlInvalidError` (400) with the `reason` (`not-a-url`, `too-long` over 2048 characters, `not-https`, `credentials`, `port`, `host`) and only the origin, since the path and the query may hold a token of the receiver. `allowHttp` and `allowHosts` of `WebhookSettings` loosen it for local development and for receivers inside.",
    examples: [
      {
        id: 'webhooks-endpoints',
        title: 'Acme pauses the calls while it deploys',
        intro:
          'Acme’s team deploys on Tuesdays and asked Velo not to call during that hour. The partner portal pauses its endpoint: nothing is lost, the deliveries wait and go out when it resumes. After the deploy Acme wants every event, not only invoices. A filter is a type, a domain (`invoices.*`) or `*`; a type given twice is kept once.',
        kind: 'run',
        logs: false,
        code: `// src/partners/partner-settings.service.ts
import { webhookEndpoints, webhooks } from '@leyyo/webhook';
${BASE}

${appOf()}
// Velo checks that the caller owns the endpoint before any of these: the package knows no callers
async function pauseForDeploy(endpointId: string) {
  return webhookEndpoints.pause(endpointId, { ms: 3_600_000 }); // an hour; deliveries wait meanwhile
}

async function takeEverything(endpointId: string) {
  await webhookEndpoints.resume(endpointId);
  return webhookEndpoints.update(endpointId, { types: ['*'], description: null }); // null clears it
}

const { endpoint } = await webhookEndpoints.create({
  owner: 'org-velo',
  url: 'https://hooks.acme.example:8443/leyyo?token=t-81',
  types: ['invoices.*', 'rentals.rental-ended', 'invoices.*'],
  description: 'Accounting',
});
out('endpoint.types', endpoint.types);

const paused = await pauseForDeploy(endpoint.id);
out('paused.status', paused.status);

const widened = await takeEverything(endpoint.id);
out('widened.status', widened.status);
out('widened.types', widened.types);
${STOP}`,
      },
      {
        id: 'webhooks-endpoints-refused',
        title: 'Someone registers an address inside your network',
        intro:
          'A new “partner” signed up and registered `https://10.0.0.5/in`, hoping Velo’s pods would call into the cluster for them. Why refuse it already when it is saved: the URL comes from a user, and without a check the sender would call any host its pod can reach, the cloud’s metadata service included. The error names the reason and only the origin, never the token in the query; a route answers it as 400 with both in its `params`.',
        kind: 'run',
        logs: false,
        code: `// src/partners/partner.service.ts
import { webhookEndpoints, WebhookUrlInvalidError } from '@leyyo/webhook';
import { webhooks } from '@leyyo/webhook'; // hide
${BASE}

${appOf()}
async function registerPartner(owner: string, url: string): Promise<string> {
  try {
    const { endpoint } = await webhookEndpoints.create({ owner, url, types: ['*'] });
    return endpoint.id;
  } catch (e) {
    if (e instanceof WebhookUrlInvalidError) return e.message; // origin and reason are in e.params too
    throw e;
  }
}

out('registered', await registerPartner('org-mallory', 'https://10.0.0.5/in?token=t-81'));
${STOP}`,
      },
    ],
    nest: 'A subscription entity of the service’s own, validated with `class-validator` (`@IsUrl()` accepts `http://localhost` and private IPs unless told otherwise), its secret often kept in plain text.',
  },
  {
    id: 'emit',
    level: 'build',
    principles: ['fail-fast'],
    label: 'Emitting an event',
    summary:
      '`webhooks.emit({ owner, type, data, key, endpointIds })` (`EmitInput`) keeps a message and one delivery per endpoint of the owner whose filters take the type (the exact type, its domain, `*`): active ones and paused ones (they get it when they resume), never disabled ones, nor those of another owner. This is fan-out at emit: an endpoint registered later does not get older messages. The memory store writes them in one write; the records store, which uses no transaction on any database, writes the message first, hidden until its deliveries exist (`/webhook-stores/#order`). The type is `<domain>.<event-name>` in kebab-case, past tense, like a broker topic (`invoices.invoice-paid`), else `WebhookTypeInvalidError` (400). The body is the envelope of the Standard Webhooks spec, `{ "type", "timestamp", "data" }` as JSON; `data` goes as it is, never masked or reshaped, so give only what the receiver may see. A body over `maxBodyBytes` (256 KiB) is `WebhookBodyTooLargeError` (413) and nothing is kept; an empty owner or key, or data that is not JSON, is the developer error `leyyo.webhook.invalid-input`. The answer is an `EmittedMessage`: `messageId` (`msg_…`, the `webhook-id` of every call of it), `outcome` and `deliveries`. A `key` makes the message one of its kind for its owner: its id is a UUID v5 of the owner and the key, the same on every pod, and a second emit with it writes nothing (`outcome: \'kept\'`, `deliveries: 0`) whatever its data. The deliveries of an emit have ids derived from the message and the endpoint (a UUID v5, since 0.1.9), so a keyed emit run twice, also at the same time on two pods, delivers once: the second adds none, and when the first stopped halfway, the second writes only the deliveries that are missing. `endpointIds` sends to those endpoints of the owner only, whatever their filters: a test call (the `send-test` route); a disabled endpoint, one of another owner or an unknown id is left out. `emit` never calls a receiver itself: it returns once the message is kept. `webhooks.findMessage(id)` gives the message (`WebhookMessage`, with `body` exactly as it is sent and its `key`), or `undefined`.',
    examples: [
      {
        id: 'webhooks-emit',
        title: 'The payment provider tells you twice; your partners hear once',
        intro:
          'Velo’s payment provider sends “invoice paid” at least once, and for inv-1042 it sent it twice; Acme’s accounting booked the payment twice and called support. Now the emit carries a key made of the fact (`invoice-paid:inv-1042`), and the second emit writes nothing. Why a key and not a check in the handler: the id of the message is a UUID v5 of the owner and the key, the same on every pod, so two pods that get the two calls at the same moment still keep one message. Accounting takes invoices, the CRM everything, the fleet tool only orders, and the bikeshop is another owner.',
        kind: 'run',
        logs: false,
        code: `// src/payments/payment-hooks.handler.ts
import { webhookEndpoints, webhooks } from '@leyyo/webhook';
${BASE}

${appOf()}
await webhookEndpoints.create({ owner: 'org-velo', url: 'https://hooks.acme.example/accounting', types: ['invoices.*'] }); // hide
await webhookEndpoints.create({ owner: 'org-velo', url: 'https://crm.acme.example/hooks', types: ['*'] }); // hide
await webhookEndpoints.create({ owner: 'org-velo', url: 'https://fleet.acme.example/hooks', types: ['orders.*'] }); // hide
await webhookEndpoints.create({ owner: 'org-bikeshop', url: 'https://hooks.bikeshop.example/in', types: ['*'] }); // hide
// Runs once per call of the payment provider, which may call twice
async function onInvoicePaid(invoiceId: string, amountEur: number) {
  return webhooks.emit({
    owner: 'org-velo',
    type: 'invoices.invoice-paid',
    data: { invoiceId, amountEur },
    key: \`invoice-paid:\${invoiceId}\`, // one message per paid invoice, whatever calls us again
  });
}

const first = await onInvoicePaid('inv-1042', 49.9);
out('first.outcome', first.outcome);
// accounting and the CRM; the fleet tool takes only orders, the bikeshop is another owner
out('first.deliveries', first.deliveries);

const again = await onInvoicePaid('inv-1042', 49.9);
out('again.outcome', again.outcome);
out('again.deliveries', again.deliveries);
${STOP}`,
      },
    ],
    nest: 'A loop over the subscriptions in the request, each call queued by hand; a second call for the same event is sent again unless the service keeps its own keys.',
  },
  {
    id: 'sender',
    level: 'scale',
    principles: ['retry-backoff', 'timeouts'],
    label: 'The sender: tries and waits',
    summary:
      "Every pod may run the sender. Each round reads the due deliveries (`pending`, or `failed` with `nextAt` passed, no claim that holds), at most `batchSize` (100), by `nextAt`, and claims them for `leaseMs` (60 s) under the store's guard, so two pods never send one delivery at once; it sends `concurrency` (10) at a time, and starts the next round at once after a full batch, else after `intervalMs` (1 s). Each call is a `POST` with `webhook-id` (the message id, the same on every try), `webhook-timestamp`, `webhook-signature`, `content-type: application/json` and `user-agent` (`leyyo-webhook`), within `timeoutMs` (15 s), without redirects; the answer is read up to 1 MiB and its first 1 KiB is kept with the attempt. A 2xx is `succeeded`. Anything else, no answer or a timeout is `failed` and waits for the next step of `schedule`, Svix's by default: 5 s, 5 min, 30 min, 2 h, 5 h, 10 h, 10 h, so 8 tries over about a day, each wait ±`jitter` (10 %); after the last try the delivery is `dead` (no try left; only a replay sends it again). A `429` or `503` with `Retry-After` waits what it asks, as it is and without jitter (the receiver chose it): seconds count from the round's time, an HTTP date is a time of its own, never before the round (a date already past is tried at the next round). It is held to at most twice the wait of the schedule, so a receiver cannot park a delivery for a week (`Retry-After: 7200` at the third try waits an hour, twice its 30 minutes); a shorter one is taken as it is, sooner than the schedule (0.1.4; before, a date was turned into a wait from the clock of the pod, not from the round). Not tried again: `410 Gone` kills the delivery and disables the endpoint (`disabledReason: 'gone'`; later events get no delivery to it); an address the guard refuses (`HttpClientAddressRefusedError`) kills it at once, and the endpoint stays for its owner to fix. A network error (`HttpClientNetworkError`) is a failed try like a 5xx, with the error's name as `lastError`. Delivery is at least once (a pod that dies after the call and before the write sends it again; the receiver drops repeats by `webhook-id`) and not in order (a retry may arrive after a later message; the receiver reads `timestamp`, or fetches the current state). `webhooks.runDue(at)` runs one round at `at` and answers a `SendRound`: the count of each `DeliveryOutcome` (`succeeded`, `failed`, `dead`, `postponed`).",
    examples: [
      {
        id: 'webhooks-retries',
        title: 'Acme’s server is down during its deploy, and nothing is lost',
        intro:
          'Acme deployed on a Friday evening without pausing its endpoint. Its server answered 500, then asked for time with `Retry-After` (in seconds, then as a date 90 s ahead), then came back. Velo’s support page shows each try of the delivery. Why Svix’s schedule (5 s, 5 min, 30 min, 2 h, 5 h, 10 h, 10 h): the spec sets none, and eight tries over about a day mean a receiver down for an hour still gets its messages. Why not in-process retries: every try is a row a round claims, so any pod sends the next try, and a restart forgets nothing. A `Retry-After` is taken as the receiver asked, but never more than twice the schedule’s wait (the third answer asked for two hours and got one). The rounds run out of sight, each when the delivery is due.',
        kind: 'run',
        logs: false,
        code: `// src/support/delivery-history.ts
import { webhookEndpoints, webhooks } from '@leyyo/webhook';
${BASE}

${appOf()}
await webhookEndpoints.create({ owner: 'org-velo', url: 'https://hooks.acme.example/in', types: ['*'] }); // hide
const { messageId } = await webhooks.emit({ owner: 'org-velo', type: 'rentals.rental-ended', data: { rentalId: 'r-77' } }); // hide
// hide-start
const answers = [
  () => reply(500, {}, 'database is down'),
  () => reply(503, { 'retry-after': '120' }, 'deploying'),
  () => reply(429, { 'retry-after': '7200' }, 'slow down'),
  (at: Date) => reply(503, { 'retry-after': new Date(at.getTime() + 90_000).toUTCString() }, 'back at a time'),
  () => reply(200, {}, 'ok'),
];
let round = ROUND;
for (const answerAt of answers) {
  const answer = answerAt(round);
  receiver.answer = () => answer;
  await webhooks.runDue(round);
  const [d] = (await webhooks.listDeliveries({ messageId })).items;
  if (d.nextAt !== undefined) round = new Date(d.nextAt);
}
// hide-end
// What support sees for one message: every try, when it went out and what came back
async function historyOf(messageId: string) {
  const [delivery] = (await webhooks.listDeliveries({ messageId })).items;
  const attempts = await webhooks.listAttempts(delivery.id);
  return attempts.map((a) => ({ at: a.at, status: a.status, responseHead: a.responseHead }));
}

out('history', await historyOf(messageId));
${STOP}`,
      },
      {
        id: 'webhooks-not-retried',
        title: 'A partner closed its account',
        intro:
          'A bikeshop that used to take Velo’s rental events closed its account, and its server now answers `410 Gone`. That answer means “never again”, so the delivery is not retried for a day; the endpoint is disabled and later events get no delivery to it. The round runs out of sight.',
        kind: 'run',
        logs: false,
        code: `// src/partners/partner.service.ts
import { webhookEndpoints, webhooks } from '@leyyo/webhook';
${BASE}

${appOf()}
const { endpoint } = await webhookEndpoints.create({ owner: 'org-velo', url: 'https://hooks.acme.example/in', types: ['*'] }); // hide
await webhooks.emit({ owner: 'org-velo', type: 'rentals.rental-ended', data: { rentalId: 'r-77' } }); // hide
receiver.answer = () => reply(410); // hide
await webhooks.runDue(ROUND); // hide
// What the partner page shows after the next round
async function partnerStatus(endpointId: string) {
  const found = await webhookEndpoints.find(endpointId);
  return { status: found?.status, disabledReason: found?.disabledReason };
}

out('partnerStatus(endpoint.id)', await partnerStatus(endpoint.id));
${STOP}`,
      },
    ],
    nest: 'BullMQ’s `attempts` with an `exponential` backoff, one schedule for every receiver; `Retry-After` and `410` are the handler’s business, and a call to `169.254.169.254` goes out like any other.',
  },
  {
    id: 'health',
    level: 'scale',
    principles: ['graceful-degradation', 'circuit-breaker'],
    label: 'Endpoint health: pause and disable',
    summary:
      "A receiver that keeps failing should not take the sender's time, and its owner should hear of it. `failureStreak` counts the dead deliveries of an endpoint in a row, and any success sets it back to 0 with `failingSince`. At `pauseAfter` (3) the sender pauses the endpoint for `pauseMs` (30 min): its deliveries are not tried, they are put back to the end of the pause (`postponed` in the round), and the first round after it makes the endpoint `active` again and sends them; one more dead delivery pauses it again, since the streak only goes back to 0 on a success. An endpoint that has failed for `disableAfterMs` (5 days) without a success is disabled (`disabledReason: 'failing'`), and its waiting deliveries die with `endpoint-disabled`, also those due later in the same round, which die without a call. Deliveries die without a try, with the reason as `lastError`, when their endpoint was removed (`endpoint-removed`) or disabled, their message is gone (`message-removed`; a delivery whose message the store does not give yet is put back 5 s while it is younger than five minutes by its `createdAt`, as the records store shows a message only once its deliveries are written) or the secret cannot be read (its key revoked in `@leyyo/protect`: `ProtectionKeyRevokedError`). One endpoint gets at most `perEndpoint` (4) calls at a time from a pod; the rest of the round's deliveries to it are put back to now, so one slow receiver neither takes every slot nor gets flooded [webhook-t46]. A pause by the owner (`webhookEndpoints.pause(id)` without `ms`) keeps the deliveries waiting until `resume`. The sender tells `webhooks.hook(...)` (a `WebhookHook`, or a `HookTransport` of `@leyyo/core`; only the application attaches) after the write, without waiting: `endpointPaused` and `endpointDisabled` with a `WebhookEndpointEvent` (`endpointId`, `owner`, `failureStreak`, `pausedUntil` or `reason`, `at`), and `deliveryDead` with a `WebhookDeliveryEvent` (`deliveryId`, `messageId`, `endpointId`, `owner`, `attempt`, `lastStatus`, `lastError`, `at`), so the service can tell the owner. The writes of one endpoint's health run one by one within a round; two pods may still race on the streak, and the next dead delivery corrects it. Before each call the sender reads the endpoint again from what the round has written: once a try of the round pauses or disables it (a `410`, the streak, `disableAfterMs`), the round's next deliveries to it are not sent, they wait for the end of the pause or die with `endpoint-disabled`; a call already on its way finishes (0.1.4; before, the whole round was sent) [webhook-t110].",
    examples: [
      {
        id: 'webhooks-pause',
        title: 'Mail the owner when its endpoint is paused',
        intro:
          'Acme’s server answered 500 to three rentals in a row, and nobody at Acme noticed for a day. Now Velo mails the owner when the sender pauses its endpoint. Why pause at all: a receiver that keeps failing should not take the sender’s slots, and 30 minutes of quiet often lets it recover. The hook is told after the write, without waiting, so a slow mail server never holds a round. Here the `schedule` is empty, so each failure is a dead delivery at once; the round runs out of sight at 09:00.',
        kind: 'run',
        logs: false,
        code: `// src/webhooks/owner-alerts.ts
import { webhookEndpoints, webhooks } from '@leyyo/webhook';
${BASE}

${appOf(', schedule: []')}
// Attached once at startup
webhooks.hook({
  endpointPaused: (e) => out('mail', \`\${e.owner}: calls paused until \${e.pausedUntil} after \${e.failureStreak} failures\`),
});

const { endpoint } = await webhookEndpoints.create({ owner: 'org-velo', url: 'https://hooks.acme.example/in', types: ['*'] }); // hide
for (const rentalId of ['r-1', 'r-2', 'r-3']) { // hide
  await webhooks.emit({ owner: 'org-velo', type: 'rentals.rental-ended', data: { rentalId } }); // hide
} // hide
receiver.answer = () => reply(500); // hide
await webhooks.runDue(ROUND); // hide
await settle(); // hide
${STOP}`,
      },
      {
        id: 'webhooks-disable',
        title: 'A partner that never comes back',
        intro:
          'A bikeshop’s server has answered 502 since the shop moved hosting a week ago. After five days of failures without a single success (`disableAfterMs`), the next failed try disables the endpoint and Velo mails the owner; its waiting deliveries die with `endpoint-disabled`. The owner turns it back on with `resume`. The rounds run out of sight.',
        kind: 'run',
        logs: false,
        code: `// src/webhooks/owner-alerts.ts
import { webhookEndpoints, webhooks } from '@leyyo/webhook';
${BASE}

${appOf()}
// Attached once at startup
webhooks.hook({
  endpointDisabled: (e) => out('mail', \`\${e.owner}: endpoint disabled (\${e.reason})\`),
});

const { endpoint } = await webhookEndpoints.create({ owner: 'org-velo', url: 'https://hooks.acme.example/in', types: ['*'] }); // hide
await webhooks.emit({ owner: 'org-velo', type: 'rentals.rental-ended', data: { rentalId: 'r-1' } }); // hide
// hide-start
receiver.answer = () => reply(502);
await webhooks.runDue(ROUND);
await webhooks.emit({ owner: 'org-velo', type: 'rentals.rental-ended', data: { rentalId: 'r-2' } });
await webhooks.runDue(new Date(ROUND.getTime() + 6 * 86_400_000));
await settle();
// hide-end
${STOP}`,
      },
    ],
    nest: 'A circuit breaker (`opossum`) around the call, per process and forgotten on restart; telling the owner is written by hand.',
  },
  {
    id: 'replay',
    level: 'scale',
    principles: ['single-source'],
    label: 'Replay and the lists',
    summary:
      "Messages and deliveries are removed `messageTtlMs` (30 days, since `@leyyo/webhook` 0.1.21) after a delivery succeeded or died; a message goes once none of its deliveries is left, and a delivery that still waits is never removed, however old. A removed message cannot be replayed, and a `key` it was emitted with sends again, so raise the setting when a key must hold longer. `webhooks.replay(messageId, { endpointId })` sends a kept message again, with its `webhook-id`, so a receiver that kept it sees a repeat: to every endpoint of its owner that takes its type and is not disabled, or to one endpoint, which must be the message owner's. It makes new deliveries, due now, and answers their ids; the old ones stay as they were (a dead delivery is never brought back). An unknown message, or an endpoint of another owner, is `WebhookRecordNotFoundError` (404, `entity: 'message'` or `'endpoint'`). `webhooks.listDeliveries(filter, { limit, offset })` lists by `DeliveryFilter` (`owner`, `endpointId`, `messageId`, `status`; each given must match), the latest first, as a `DeliveryList` (`{ items, pagination }`; `limit` 1 to 100, 20 by default, corrected). A delivery (`WebhookDelivery`) has `status` (`DeliveryStatus`: `pending`, `failed`, `succeeded`, `dead`), `attempt`, `nextAt`, `lastStatus`, `lastError` and `doneAt`. `webhooks.findDelivery(id)` gives one. `webhooks.listAttempts(deliveryId)` gives its tries still kept, by their number (`WebhookAttempt`: `attempt`, `at`, `durationMs`, `status`, `error`, `responseHead`, the first 1 KiB of the answer); the sender removes attempts older than `attemptTtlMs` (7 days) every 10 minutes.",
    examples: [
      {
        id: 'webhooks-replay',
        title: 'The CRM lost a message in a crash',
        intro:
          'Acme’s CRM answered 200 for invoice inv-1042, then crashed before it wrote it down, and its developer asked Velo’s support for that one message again. Support presses “send again” on the message. The replay is a new delivery with the same `webhook-id`, so a receiver that did keep it sees a repeat and drops it. Why a replay and never a revived delivery: a delivery’s history (its tries, its `dead`) stays as it happened, and the new one starts clean, due now. The rounds run out of sight.',
        kind: 'run',
        logs: false,
        code: `// src/support/support.controller.ts
import { webhookEndpoints, webhooks } from '@leyyo/webhook';
${BASE}

${appOf()}
const { endpoint: crm } = await webhookEndpoints.create({ owner: 'org-velo', url: 'https://crm.acme.example/hooks', types: ['*'] }); // hide
const { messageId } = await webhooks.emit({ owner: 'org-velo', type: 'invoices.invoice-paid', data: { invoiceId: 'inv-1042' } }); // hide
await webhooks.runDue(ROUND); // hide
// "Send again" on one message, to one endpoint of its owner
async function sendAgain(messageId: string, endpointId: string) {
  const [deliveryId] = await webhooks.replay(messageId, { endpointId });
  return deliveryId;
}

const replayed = await sendAgain(messageId, crm.id);
await webhooks.runDue(ROUND); // hide
const delivery = await webhooks.findDelivery(replayed);
out('delivery?.status', delivery?.status);

const all = await webhooks.listDeliveries({ messageId }); // the first one is still there, as it was
out('all.pagination.total', all.pagination.total);
${STOP}`,
      },
    ],
    nest: 'Replay is a job added again by hand; with Bull, `job.retry()` of a failed job, while a completed one is gone or must be kept on purpose.',
  },
  {
    id: 'signing',
    level: 'scale',
    principles: ['defense-in-depth'],
    label: 'Signatures and secret rotation',
    summary:
      "Every call is signed by the Standard Webhooks spec (`@leyyo/webhook-signature`, its own light package for receivers): `webhook-signature` holds `v1,` and the base64 HMAC-SHA256 of `{webhook-id}.{webhook-timestamp}.{body}` with the endpoint's secret, so a receiver using a library of Svix, Resend or Clerk checks leyyo's calls as they are. `webhookEndpoints.rotateSecret(id)` gives the endpoint a new secret (`RotatedSecret`, shown only here) and keeps the previous one signing for `rotationMs` (24 h): meanwhile each call carries both signatures, separated by a space, so the receiver switches without losing a call; after that only the new one signs, and a receiver with the old secret refuses the calls (`WebhookSignatureInvalidError`). With `WEBHOOK_SIGNING_KEYS` (`WebhookConfig`, a secret: `whsk_` keys separated by `;`) every call carries a `v2a` signature per key too, an ed25519 signature that includes the endpoint's id; receivers check it with a public key, which `webhooks.publicKeys()` (`whpk_…`) or the route `GET /webhooks/public-keys` gives them, and it fails under another endpoint's id. A key that cannot be read stops the start (`leyyo.webhook.invalid-secret`). One pair per environment is enough; rotate by adding the new key, giving out its public key and removing the old one later. How a receiver checks, the time window, the HMAC helpers of other providers' schemes and the errors are on Webhook signatures (`/webhook-signatures/`).",
    examples: [
      {
        id: 'webhooks-rotation',
        title: 'Rotate a secret that leaked into a support ticket',
        intro:
          'Acme pasted its secret into a support ticket, so Velo rotates it. For 24 hours (`rotationMs`) every call carries two signatures, one per secret, so Acme can switch whenever its deploy is ready; after that only the new one signs. Why no moment without a valid call: a Standard Webhooks receiver accepts a call when any signature matches any of its secrets. `acmeAccepts` is Acme’s side, the check any Standard Webhooks library makes; the calls of today and of tomorrow are taken off Acme’s server out of sight.',
        kind: 'run',
        logs: false,
        code: `// src/partners/partner-secrets.service.ts
import { webhookEndpoints, webhooks } from '@leyyo/webhook';
import { webhookSignature } from '@leyyo/webhook-signature';
${BASE}

${appOf()}
const { endpoint, secret: oldSecret } = await webhookEndpoints.create({ owner: 'org-velo', url: 'https://hooks.acme.example/in', types: ['*'] }); // hide
// The new secret is shown once, to Acme; the old one keeps signing for 24 hours
async function rotateLeaked(endpointId: string): Promise<string> {
  const { secret } = await webhookEndpoints.rotateSecret(endpointId);
  return secret;
}

const newSecret = await rotateLeaked(endpoint.id);
// hide-start
const callAt = async (at: Date) => {
  receiver.reset();
  await webhooks.emit({ owner: 'org-velo', type: 'rentals.rental-ended', data: { rentalId: 'r-77' } });
  await webhooks.runDue(at);
  return receiver.calls[0];
};
const today = await callAt(new Date(Date.now() + 1_000));
const tomorrow = await callAt(new Date(Date.now() + 25 * 3_600_000));
// hide-end

// acme/src/hooks/velo.route.ts: Acme's side, any Standard Webhooks library
function acmeAccepts(call: { body: string; headers: Record<string, string> }, secret: string): boolean {
  try {
    webhookSignature.verify({ body: call.body, headers: call.headers, secrets: [secret], toleranceMs: 2 * 86_400_000 });
    return true;
  } catch {
    return false;
  }
}

out('today, old secret', acmeAccepts(today, oldSecret));
out('today, new secret', acmeAccepts(today, newSecret));
out('tomorrow, old secret', acmeAccepts(tomorrow, oldSecret));
${STOP}`,
      },
    ],
    nest: 'An HMAC of the body with `crypto.createHmac`, a header named by the service, one secret per subscription and no rotation.',
  },
  {
    id: 'guard',
    level: 'scale',
    principles: ['secure-by-default', 'fail-fast'],
    label: 'Calls only to public addresses',
    summary:
      'The URL of an endpoint comes from a user, so without a guard the sender would call whatever its pod can reach: the metadata service of the cloud (`169.254.169.254`), the services of the cluster, `localhost` (SSRF). Two checks stop it. The URL rules of `@leyyo/webhook` refuse what is not a public `https` URL when an endpoint is saved, and again before every call (an endpoint saved before `allowHosts` changed is refused then, and its delivery dies). The address guard of `@leyyo/http` checks every address the host resolves to when the call is made, and connects to the address it checked, so a second DNS answer cannot swap it; a refused call is `HttpClientAddressRefusedError` and the delivery is dead at once. `allowHosts` of `WebhookSettings` lets chosen internal hosts through both. The guard needs a provider that can connect through its lookup (`supportsAddressGuard`): undici, axios, got and superagent; fetch and ky cannot. So the start refuses no provider (`leyyo.webhook.no-http-client`) and one that cannot guard (`leyyo.webhook.unguarded-http-client`), and refuses `leaseMs` not above `timeoutMs` (`leyyo.webhook.invalid-settings`): a claim must outlive its call, or another pod sends the delivery again while the first call runs. With a provider that guards, the start goes on. Which ranges are refused, DNS rebinding and the guard of an `HttpClient` of your own are on The address guard (`/address-guard/`).',
    examples: [
      {
        id: 'webhooks-start',
        title: 'A service that sends through fetch does not start',
        intro:
          'Someone swapped the HTTP client in `main.ts` for fetch to save a dependency. fetch can’t check the address it connects to after DNS, so the sender would call any host a user registers. `WebhookHost` checks the provider when the application gets ready and stops the start, before a single call goes out. Why the guard sits under the sender and not in the package: this monorepo opens no sockets of its own; the HTTP client connects only to the address it checked, so a DNS answer that changes between the check and the connect can’t swap it. The start runs in a test kit, out of sight.',
        kind: 'run',
        logs: false,
        code: `// src/main.ts
import type { DeveloperError } from '@leyyo/core';
import { FetchProvider } from '@leyyo/http-fetch';
import { dataProtection, keyRing } from '@leyyo/protect'; // hide
import { testKit } from '@leyyo/test'; // hide
import { WebhookHost, webhooks } from '@leyyo/webhook'; // hide

try {
// hide-start
  const app = await testKit.app({
    classes: [WebhookHost],
    config: { PROTECT_MASTER_KEYS: Buffer.alloc(32, 7).toString('base64') },
    settings: { 'leyyo.webhook.WebhookSettings': { isTimed: false } },
    setup: async () => {
      dataProtection.attachMemory('main', { memory: { reason: 'an example' } });
      await keyRing.refresh();
// hide-end
  FetchProvider.create().client({ timeoutMs: 15_000 }).attach(); // can't guard addresses
  webhooks.attachMemory('main', { memory: { reason: 'an example' } }); // hide
// hide-start
    },
  });
  await app.stop();
// hide-end
} catch (e) {
  out('start stopped', (e as DeveloperError).code);
}`,
      },
    ],
    nest: '`@nestjs/webhooks` has SSRF protection (not measured here); `HttpService` alone calls any host; a service writes its own DNS check, which a rebinding DNS answers differently at connect time.',
  },
  {
    id: 'settings',
    level: 'scale',
    principles: ['12f-3'],
    label: 'Settings, and sending without a long-running process',
    summary:
      '`WebhookSettings` (`leyyo.webhook.WebhookSettings`) are settings of the application, changeable while it runs: `{ "leyyo.webhook.WebhookSettings": { "pauseAfter": 5 } }`; every value is in the table below. On a platform without a long-running process (a function on a schedule, a Kubernetes CronJob) set `isTimed: false`: the sender keeps no timer, and the platform\'s trigger calls only `scheduledRounds.run({ at, cron, deadline, waitUntil })` of `@leyyo/core` (the scheduled entry point page), which runs the rounds of every package. `WebhookHost` adds the round `leyyo.webhook` at bootstrap and removes it at shutdown; it acts only with `isTimed: false`, and only from the start of the sender until its drain (with `true`, the default, the sender’s own timer runs the rounds and the round does nothing). The round runs `webhooks.tick({ deadline })`, which runs rounds until one finds less than a batch or the deadline passes, and answers their `SendRound` added up (with nothing due, every count is 0); the claims use the time the round runs, not the planned time of the tick, so a delivery that came due between the two is sent now. Give the deadline below the platform\'s time limit, minus `timeoutMs`; a claim that a killed function left holds only until `leaseMs` passes. `WebhookSchemaConfig` (`WEBHOOK_SCHEMA_ON_START`) is on Webhook stores (`/webhook-stores/`), with the schema step.',
    examples: [
      {
        id: 'webhooks-tick',
        title: 'Webhooks from a cron trigger that fires every minute',
        intro:
          'Velo’s small reseller app runs on a function platform: nothing keeps running between calls, so no timer can drive the sender. The platform’s cron fires every minute instead and hands its tick to `scheduledRounds.run`; the round of `@leyyo/webhook` sends what is due, round after round, and stops before the deadline. Five rentals ended since the last tick; the batch is two (`batchSize: 2`), so the tick makes three rounds.',
        source: 'webhook-mono workspaces/base/README.md "A platform cron"',
        kind: 'run',
        logs: false,
        code: `// src/worker.ts: the platform's cron calls it every minute
import { scheduledRounds } from '@leyyo/core';
import { WebhookHost, webhookEndpoints, webhooks } from '@leyyo/webhook';
${BASE}

${appOf(', isTimed: false, batchSize: 2', '', '[WebhookHost]')}
await webhookEndpoints.create({ owner: 'org-velo', url: 'https://hooks.acme.example/in', types: ['*'] }); // hide
for (const rentalId of ['r-1', 'r-2', 'r-3', 'r-4', 'r-5']) { // hide
  await webhooks.emit({ owner: 'org-velo', type: 'rentals.rental-ended', data: { rentalId } }); // hide
} // hide
out('sent before the tick', receiver.calls.length); // hide
// the tick of the platform: a minute, less the time limit of one call
const report = await scheduledRounds.run({ deadline: new Date(Date.now() + 40_000) });

out('rounds of the tick', report.rounds.map((r) => ({ name: r.name, isOk: r.isOk })));
out('calls Acme received', receiver.calls.length);
${STOP}`,
      },
      {
        id: 'webhooks-function',
        title: 'The trigger and the setting it needs',
        intro:
          'The same Worker as the platform sees it. `isTimed: false` in the settings keeps the sender from starting a timer of its own in a process that is frozen between calls; the `scheduled` handler starts the application on its first call and hands every tick to `scheduledRounds.run`.',
        source: 'webhook-mono workspaces/base/README.md "A platform cron"',
        kind: 'code',
        code: `// settings: { "leyyo.webhook.WebhookSettings": { "isTimed": false } }
// src/worker.ts: wrangler.toml's [triggers] crons = ["* * * * *"]
import { config, lifecycle, scheduledRounds } from '@leyyo/core';

export default {
  async scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext) {
    if (!config.isLoaded) {
      config.load({ env });
      await lifecycle.start();
    }
    await scheduledRounds.run({
      at: new Date(controller.scheduledTime),
      cron: controller.cron,
      deadline: new Date(Date.now() + 25_000), // within the trigger's time
      waitUntil: ctx.waitUntil.bind(ctx),
    });
  },
};`,
        result:
          'Each tick claims, sends and writes what is due, round after round, next to the rounds of the other packages, and returns before the deadline once a round finds less than a batch.',
      },
    ],
    nest: 'A worker process kept running for BullMQ; on a function platform the queue is polled by hand.',
  },
  {
    id: 'outbox',
    level: 'scale',
    principles: ['single-source'],
    label: 'A webhook that leaves with a record’s change',
    summary:
      "`emit` writes to the webhook store and does not join a transaction of the caller, so an emit after a record's write can be lost when the pod dies in between, and an emit before it can tell of a change that was rolled back. A webhook that must leave exactly when a record changes is emitted from the record's event through the outbox of `@leyyo/entity`: the event is written with the record, in its transaction, and a handler of the relay emits the webhook. The relay delivers at least once, so the emit takes a `key` that names the change, the same for every delivery of the event, and a repeated event emits nothing: the record's id and its `revision` (`invoice-paid:${id}:${revision}`), which name one change of one record; a key of the business fact when it happens once (`invoice-paid:inv-1042`, an invoice is paid once, as in the example); or the event's id that a broker carries in its `event-id` header. A handler of the relay in the process gets the topic and the data of the event, no event id, so its key comes from the data.\n\n**Without an entity.** A service that writes with `@leyyo/sql` emits in its transaction through `@leyyo/outbox`: `outboxes.get().in(tx).emit(type, data, { owner })` writes the emit with the business data, and the outbox’s relay calls `webhooks.emit(...)` after the commit. Without a `key` the outbox message’s id is the key (`outbox:<id>`), so a message the relay sends twice is emitted once; the outbox page has it.",
    examples: [
      {
        id: 'webhooks-outbox',
        title: 'The invoice is paid, and its webhook can’t get lost',
        intro:
          'A pod of the billing service died right after it saved an invoice as paid and before it emitted, and Acme never heard of that payment. Now the event is written with the invoice in the same write (the outbox of `@leyyo/entity`), and a relay hands it to a handler that emits. Why a key on the emit too: the relay delivers at least once, so the same event may come again, and the second emit writes nothing. The record store and the key ring are memory stand-ins, and the sender is left out, so the example stays on the outbox.',
        kind: 'run',
        logs: false,
        code: `// src/billing/invoice.entity.ts
import { defineNamespace, Field } from '@leyyo/core';
import { Entity, Repo, type OutboxHandler } from '@leyyo/entity';
import { EntityOutbox } from '@leyyo/entity/outbox'; // hide
import { outboxes } from '@leyyo/outbox'; // hide
import { RecordStoreHost } from '@leyyo/record'; // hide
import { MemoryRecordStore } from '@leyyo/record/testing'; // hide
import { dataProtection, keyRing } from '@leyyo/protect'; // hide
import { testKit } from '@leyyo/test'; // hide
import { webhookEndpoints, webhooks } from '@leyyo/webhook';

const FQN = defineNamespace('velo.billing');

@Entity(FQN)
class Invoice {
  @Field('string')
  id!: string;

  @Field('string')
  org!: string;

  @Field('string')
  status!: string;

  @Field('number')
  amountEur!: number;
}
class InvoiceRepo extends Repo {
  constructor() {
    super(Invoice, { collection: 'invoices' });
  }
}
// hide-start
const app = await testKit.app({
  classes: [RecordStoreHost],
  config: { PROTECT_MASTER_KEYS: Buffer.alloc(32, 7).toString('base64') },
  setup: async () => {
    MemoryRecordStore.create().attach();
    dataProtection.attachMemory('main', { memory: { reason: 'an example' } });
    await keyRing.refresh();
    webhooks.attachMemory('main', { memory: { reason: 'an example' } });
  },
});
await webhookEndpoints.create({ owner: 'org-velo', url: 'https://hooks.acme.example/in', types: ['invoices.*'] });
// hide-end

// src/billing/invoice-webhooks.handler.ts: the relay's handler, set up in main.ts
// (EntityOutbox.create().configure({ handlers: [toWebhooks] }).attach() of @leyyo/entity/outbox)
const toWebhooks: OutboxHandler = {
  handle: async (topic, data) => {
    if (topic !== 'velo.billing.invoice-paid') return;
    const paid = data as { invoiceId: string; org: string; amountEur: number };
    const { outcome, deliveries } = await webhooks.emit({
      owner: paid.org,
      type: 'invoices.invoice-paid',
      data: { invoiceId: paid.invoiceId, amountEur: paid.amountEur },
      key: \`invoice-paid:\${paid.invoiceId}\`, // the same event again emits nothing
    });
    out('emitted', { outcome, deliveries });
  },
};

// src/billing/invoice.service.ts
async function markPaid(invoices: InvoiceRepo, id: string): Promise<void> {
  // the record and its event in one write: both are saved, or neither
  await invoices.update(id, { status: 'paid' }, {
    revision: 1,
    events: [{ topic: 'velo.billing.invoice-paid', data: { invoiceId: id, org: 'org-velo', amountEur: 49.9 } }],
  });
}

const invoices = new InvoiceRepo();
const invoice = await invoices.insert({ org: 'org-velo', status: 'open', amountEur: 49.9 });
const id = invoice['id'] as string;
await markPaid(invoices, id);

EntityOutbox.create().configure({ handlers: [toWebhooks] }).attach(); // hide
await outboxes.get().runOnce(); // the relay's round, once
await toWebhooks.handle('velo.billing.invoice-paid', { invoiceId: id, org: 'org-velo', amountEur: 49.9 }); // delivered again
${STOP}`,
      },
    ],
    nest: 'The official `@nestjs/webhooks` dispatches in the transaction of the change, on `@nestjs/outbox`; without them, an outbox written per project, or `@nestjs/cqrs` events published after the commit, which a crash loses.',
  },
  {
    id: 'observing',
    level: 'scale',
    principles: ['12f-11'],
    label: 'Metrics and logs',
    summary:
      '`webhookMetrics` (`WebhookMetrics`) creates its metrics through `metricFactory` of `@leyyo/core` at their first use: `webhook_deliveries_total{result}` counts the claimed deliveries by how a round ended them (`succeeded`, `failed`, `dead`, `postponed`; `DeliveryOutcome`), and `webhook_delivery_duration_seconds` measures the calls to receivers. Neither has the URL or the owner as a label: they are unbounded, and a label per tenant would grow the series without end. The logger `leyyo.webhook.WebhookSender` warns when an endpoint is disabled, when a round fails (the next one tries again), and when a claim was lost before its try was written; it logs an error when a delivery cannot be sent at all (a URL the rules now refuse, a secret that cannot be read). Deliveries and attempts stay in the store for the lists and the routes; the hooks of the section above tell the owner.',
    examples: [
      {
        id: 'webhooks-metrics',
        title: 'What a scrape shows',
        intro:
          'Velo’s on-call dashboard watches the share of failed deliveries. After a round with one success and one failure, the scrape shows both. Why no URL or owner as a label: they are unbounded, and every new partner would add a series to Prometheus.',
        kind: 'code',
        code: `// src/webhooks/sender.round.ts
await webhooks.runDue(new Date()); // { succeeded: 1, failed: 1, dead: 0, postponed: 0 }`,
        result: `# HELP webhook_deliveries_total Claimed webhook deliveries, by how they ended
# TYPE webhook_deliveries_total counter
webhook_deliveries_total{result="succeeded"} 1
webhook_deliveries_total{result="failed"} 1
# HELP webhook_delivery_duration_seconds How long a call to a webhook receiver took
# TYPE webhook_delivery_duration_seconds histogram
webhook_delivery_duration_seconds_count 2`,
      },
    ],
    nest: 'Metrics written by hand with `prom-client`, often with the URL as a label.',
  },
  {
    id: 'testing',
    level: 'scale',
    principles: ['dry'],
    label: 'Testing',
    summary:
      "`@leyyo/webhook/testing` loads no Vitest, so a script or the test kit can take it. `webhooks.attachMemory()` keeps the records in the process: one pod, lost on restart (never for an application; outside `development` and `test` it is refused, `leyyo.webhook.memory-refused`, unless a reason is given: `memory: { reason }` or `WEBHOOK_MEMORY_REASON`). `memoryWebhookReceiver()` (`MemoryWebhookReceiver`) is a receiver without a network: hand its `handle` to `MemoryHttpClientProvider.create().client(...).handle(receiver.handle).attach()` of `@leyyo/http/testing`; it keeps every call in `calls` (`ReceivedWebhook`: `url`, `headers` in lower case, `body` as text), answers what `answer(call)` gives (200 by default; a status, headers such as `Retry-After`, a body, a delay, or a thrown error of `@leyyo/http`), checks a call's signature with `verify(call, secrets, endpointId?)` as a real receiver would (public keys need the endpoint's id), and `reset()` forgets the calls and answers 200 again. The sender's clock is the `at` of `runDue` and `tick`, so the schedule, the pause and the disable run in a test without waiting; set `jitter: 0` for exact waits. `webhooks.$testReset()` forgets the stores and the hooks and stops the sender, and `testResets` of `@leyyo/core` runs it with the reset of `webhookMetrics` when the test application stops. A store of another package runs the shared tests, `webhookStoreSuite(name, create)` of `@leyyo/webhook-testing` (it loads Vitest), as shown on Webhook stores (`/webhook-stores/`).",
    examples: [
      {
        id: 'webhooks-test',
        title: 'A test of a service that sends',
        intro: 'The service emits when a rental ends; the test checks the call and its signature.',
        kind: 'code',
        code: `import { describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { MemoryHttpClientProvider } from '@leyyo/http/testing';
import { dataProtection, keyRing } from '@leyyo/protect';
import { testKit } from '@leyyo/test';
import { webhookEndpoints, webhooks } from '@leyyo/webhook';
import { memoryWebhookReceiver } from '@leyyo/webhook/testing';
import { RentalService } from '../src/rental.service';

describe('rental webhooks', () => {
  test('[rentals-t31] an ended rental is sent to the endpoints of its org', async () => {
    const receiver = memoryWebhookReceiver();
    const app = await testKit.app({
      classes: [RentalService],
      config: { PROTECT_MASTER_KEYS: TEST_MASTER_KEY }, // 32 bytes in base64, made for the tests
      settings: { 'leyyo.webhook.WebhookSettings': { jitter: 0 } },
      setup: async () => {
        dataProtection.attachMemory();
        await keyRing.refresh();
        MemoryHttpClientProvider.create().client({ timeoutMs: 1000 }).handle(receiver.handle).attach();
        webhooks.attachMemory();
      },
    });
    const { secret } = await webhookEndpoints.create({ owner: 'org-1', url: 'https://hooks.example.com/in', types: ['rentals.*'] });
    await app.get(RentalService).end('r-77');
    await webhooks.runDue(new Date());
    assert.equal(receiver.calls.length, 1);
    assert.equal(JSON.parse(receiver.calls[0].body).type, 'rentals.rental-ended');
    receiver.verify(receiver.calls[0], [secret]); // throws when the signature is wrong
    await app.stop();
  });
});`,
        result: 'One test, no network and no wait: ✓ [rentals-t31].',
      },
    ],
    nest: 'An HTTP mock (`nock`) and a BullMQ queue in a test Redis, or the sending service mocked away.',
  },
];

/** The exported names of `@leyyo/webhook` and its testing entries, for the table of the page. */
export const WEBHOOKS_MEMBERS: readonly { name: string; does: string }[] = [
  {
    name: 'webhooks',
    does: '`attach`, `attachMemory`, `get`, `find`, `names`, `hook`, `emit`, `replay`, `findMessage`, `findDelivery`, `listDeliveries`, `listAttempts`, `runDue`, `tick`, `start`, `stop`, `planSchema`, `applySchema`, `publicKeys`, `isConfigured`, `$testReset`; its type is `Webhooks`',
  },
  {
    name: 'webhookEndpoints',
    does: '`create`, `update`, `rotateSecret`, `pause`, `resume`, `disable`, `remove`, `find`, `list`; its type is `WebhookEndpoints`',
  },
  { name: 'EmitInput', does: 'what `emit` takes: `owner`, `type`, `data`, `key`, `endpointIds`' },
  {
    name: 'EmittedMessage',
    does: 'what `emit` answers: `messageId`, `outcome` (`added`, `kept`), `deliveries`',
  },
  {
    name: 'CreateEndpointInput',
    does: 'what `create` takes: `owner`, `url`, `types`, `description`',
  },
  {
    name: 'UpdateEndpointInput',
    does: 'what `update` takes: `url`, `types`, `description` (`null` clears it)',
  },
  {
    name: 'EndpointList',
    does: 'what `list` answers: `items` and `pagination` (`limit`, `offset`, `total`)',
  },
  { name: 'DeliveryList', does: 'what `listDeliveries` answers: `items` and `pagination`' },
  {
    name: 'SendRound',
    does: 'what `runDue` and `tick` answer: the count of each `DeliveryOutcome`',
  },
  {
    name: 'DeliveryOutcome',
    does: 'how a claimed delivery ended in a round: `succeeded`, `failed`, `dead`, `postponed` (`DeliveryOutcomeItems`)',
  },
  {
    name: 'WebhookHook',
    does: 'the hook of `webhooks.hook`: `endpointPaused`, `endpointDisabled`, `deliveryDead`',
  },
  {
    name: 'WebhookEndpointEvent',
    does: 'what `endpointPaused` and `endpointDisabled` get: `endpointId`, `owner`, `failureStreak`, `pausedUntil`, `reason`, `at`',
  },
  {
    name: 'WebhookDeliveryEvent',
    does: 'what `deliveryDead` gets: `deliveryId`, `messageId`, `endpointId`, `owner`, `attempt`, `lastStatus`, `lastError`, `at`',
  },
  {
    name: 'WebhookHost',
    does: 'starts the sender when the application is ready, stops it when it drains',
  },
  { name: 'WebhookSettings', does: 'how deliveries are sent; the table below' },
  {
    name: 'WebhookConfig',
    does: '`WEBHOOK_SIGNING_KEYS`: the `whsk_` keys of `v2a` signatures, separated by `;` (a secret, read on first use)',
  },
  {
    name: 'WebhookSchemaConfig',
    does: '`WEBHOOK_SCHEMA_ON_START`: whether the start makes the schema of the store; unset, `SCHEMA_ON_START` of the core decides',
  },
  {
    name: 'webhookMetrics',
    does: '`webhook_deliveries_total{result}` and `webhook_delivery_duration_seconds`: `finished(outcome)`, `called(seconds)`, `$testReset()`; its type is `WebhookMetrics`',
  },
  {
    name: 'WebhookUrlInvalidError',
    does: '`400`: a URL the rules refuse, with `origin` and `reason`',
  },
  {
    name: 'WebhookTypeInvalidError',
    does: '`400`: an event type or a filter that is not valid, with `type`',
  },
  {
    name: 'WebhookBodyTooLargeError',
    does: '`413`: a body over `maxBodyBytes`, with `sizeBytes` and `limitBytes`',
  },
  {
    name: 'WebhookRecordNotFoundError',
    does: '`404`: no `endpoint`, `message` or `delivery` with the id (`entity`, `id`)',
  },
  {
    name: 'WebhookEndpoint',
    does: 'an endpoint without its secrets (from `@leyyo/webhook-types`, as the shapes below)',
  },
  { name: 'CreatedEndpoint', does: 'a new endpoint and its `secret`, shown once' },
  { name: 'RotatedSecret', does: 'a new `secret`, shown once' },
  {
    name: 'WebhookMessage',
    does: 'a message: `id`, `owner`, `type`, `body` as sent, `key`, `createdAt`',
  },
  {
    name: 'WebhookDelivery',
    does: 'a message on its way to one endpoint: `status`, `attempt`, `nextAt`, `lastStatus`, `lastError`, `doneAt`',
  },
  {
    name: 'WebhookAttempt',
    does: 'one try: `attempt`, `at`, `durationMs`, `status`, `error`, `responseHead`',
  },
  { name: 'EndpointStatus', does: '`active`, `paused`, `disabled` (`EndpointStatusItems`)' },
  { name: 'DisableReason', does: '`owner`, `gone`, `failing` (`DisableReasonItems`)' },
  {
    name: 'DeliveryStatus',
    does: '`pending`, `failed`, `succeeded`, `dead` (`DeliveryStatusItems`)',
  },
  {
    name: 'memoryWebhookStore',
    does: '`@leyyo/webhook/testing`: the memory store, for the shared tests of the stores; loads no Vitest',
  },
  {
    name: 'memoryWebhookReceiver',
    does: '`@leyyo/webhook/testing`: a receiver without a network (`MemoryWebhookReceiver`: `calls`, `answer`, `handle`, `verify`, `reset`); a call is a `ReceivedWebhook`',
  },
  {
    name: 'webhookStoreSuite',
    does: '`@leyyo/webhook-testing`: the tests every store passes; loads Vitest',
  },
];

/** The rows of the settings table: `WebhookSettings`, by field. */
export const WEBHOOK_SETTINGS_ROWS: readonly { name: string; value: string; does: string }[] = [
  {
    name: 'isTimed',
    value: '`true`',
    does: 'the sender keeps a timer; `false`: a trigger calls `webhooks.tick`',
  },
  {
    name: 'intervalMs',
    value: '1000',
    does: 'the wait between rounds that found less than a batch',
  },
  { name: 'batchSize', value: '100', does: 'the deliveries a round claims' },
  { name: 'concurrency', value: '10', does: 'the deliveries a pod sends at the same time' },
  {
    name: 'perEndpoint',
    value: '4',
    does: 'of them to one endpoint; the rest are put back to now',
  },
  {
    name: 'leaseMs',
    value: '60000',
    does: 'how long a claim holds; above `timeoutMs`, or the start stops',
  },
  { name: 'timeoutMs', value: '15000', does: 'the time limit of a call' },
  {
    name: 'schedule',
    value: 'Svix’s',
    does: 'the waits after each failed try: 5 s, 5 min, 30 min, 2 h, 5 h, 10 h, 10 h',
  },
  { name: 'jitter', value: '0.1', does: 'the spread of a wait, either way (±10 %)' },
  { name: 'pauseAfter', value: '3', does: 'dead deliveries in a row before a pause' },
  { name: 'pauseMs', value: '1800000', does: 'how long such a pause lasts (30 min)' },
  {
    name: 'disableAfterMs',
    value: '432000000',
    does: 'failing without a success before the endpoint is disabled (5 days)',
  },
  { name: 'attemptTtlMs', value: '604800000', does: 'how long attempts are kept (7 days)' },
  {
    name: 'messageTtlMs',
    value: '2592000000',
    does: 'how long a message is kept once its deliveries are done (30 days)',
  },
  { name: 'maxBodyBytes', value: '262144', does: 'the largest body (256 KiB)' },
  {
    name: 'rotationMs',
    value: '86400000',
    does: 'how long the previous secret still signs (24 h)',
  },
  { name: 'userAgent', value: '`leyyo-webhook`', does: 'the `user-agent` of the calls' },
  { name: 'allowHttp', value: '`false`', does: '`http` endpoints, for local development only' },
  {
    name: 'allowHosts',
    value: '`[]`',
    does: 'hosts let through the URL rules and the address guard, compared without case',
  },
];
