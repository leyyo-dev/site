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
 * The examples run in memory: the memory store and the memory receiver of `@leyyo/webhook/testing`
 * behind `MemoryHttpClientProvider` of `@leyyo/http/testing`, and `MemoryKeyStore` of
 * `@leyyo/protect/testing` with a fixed master key. Rounds of the sender are run by hand with
 * `webhooks.runDue(at)` at the time a delivery is due, and the jitter is 0, so the waits are exact.
 * Each example runs in a process of its own (`isolate`): the store, the HTTP client provider and
 * the key ring are one per process, as in an application.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

/** The imports every example of the page shares: the memory stand-ins of `main.ts`. */
const BASE = `import { MemoryHttpClientProvider } from '@leyyo/http/testing';
import { dataProtection, keyRing } from '@leyyo/protect';
import { MemoryKeyStore } from '@leyyo/protect/testing';
import { testKit } from '@leyyo/test';`;

/**
 * The test application of the examples: the key ring of `@leyyo/protect` (the secrets of the
 * endpoints are kept protected), the memory receiver behind the memory HTTP client, and the memory
 * store. `classes: []` keeps `WebhookHost` out, so only `runDue` runs rounds.
 */
const appOf = (settings = '', config = ''): string => `const receiver = memoryWebhookReceiver();
const app = await testKit.app({
  classes: [],
  config: { PROTECT_MASTER_KEYS: Buffer.alloc(32, 7).toString('base64')${config} }, // main.ts: from the secrets
  settings: { 'leyyo.webhook.WebhookSettings': { jitter: 0${settings} } },
  setup: async () => {
    dataProtection.configure({ store: new MemoryKeyStore() }); // main.ts: new EntityKeyStore()
    await keyRing.refresh(); // what ProtectionHost does at the bootstrap
    MemoryHttpClientProvider.create().client({ timeoutMs: 1000 }).handle(receiver.handle).attach(); // main.ts: UndiciProvider
    webhooks.use(memoryWebhookStore()); // main.ts: sqlWebhookStore('main')
  },
});`;

/** An answer of the memory receiver. */
const REPLY = `const reply = (status: number, headers: Record<string, string> = {}, body = '') => ({
  status,
  headers,
  body: new TextEncoder().encode(body),
});`;

/** The wait of a delivery after a round, in seconds: exact, the jitter is 0. */
const WAIT = `const waitAfter = (nextAt: string | undefined, round: Date): string | null =>
  nextAt === undefined ? null : \`\${(Date.parse(nextAt) - round.getTime()) / 1000} s\`;`;

/** The hooks are told after the work, without waiting; an example gives them a moment. */
const SETTLE =
  'const settle = (): Promise<unknown> => new Promise((resolve) => setTimeout(resolve, 20));';

export const WEBHOOKS_SECTIONS: readonly PiiSink[] = [
  {
    id: 'start',
    level: 'beginner',
    principles: ['secure-by-default', 'solid-d'],
    label: 'A first webhook',
    summary:
      'A webhook is an HTTP call a service makes to a URL one of its users registered, when something happens on its side: an invoice was paid, a rental ended. The receivers are outside the system, speak only HTTP, are slow or down for hours, and each has its own URL, event types and secret, so neither a broker nor a job queue fits; `@leyyo/webhook` keeps them in a store, sends them, tries them again and lets them be replayed. Three things are attached once at startup, all peers of the package: a store (`webhooks.use(sqlWebhookStore(\'main\'))` of `@leyyo/webhook-sql`, or `documentWebhookStore` of `@leyyo/webhook-document`; a second `use` is `leyyo.webhook.store-set`, a call without one `leyyo.webhook.no-store`), an HTTP client provider that guards addresses (undici, axios, got or superagent of `@leyyo/http-*`; the calls go through the provider of the `http-client` area, never through a socket of the package) and `@leyyo/protect`, which keeps the signing secrets of the endpoints encrypted (purpose `leyyo.webhook.endpoint-secret`), so a dump of the store signs for no one. `WebhookHost` puts the sender into the lifecycle: it starts when the application gets ready and stops, waiting up to 5 s for its round, when it drains. Then a user registers an endpoint with `webhookEndpoints.create(...)`, the service calls `webhooks.emit(...)` when the event happens, and the sender sends a signed `POST` of `{ "type", "timestamp", "data" }` that the receiver checks with the secret it was given once.',
    examples: [
      {
        id: 'webhooks-first',
        title: 'An endpoint, an event, a signed call',
        intro:
          'The round runs by hand; in an application `WebhookHost` runs one every second. The receiver checks the signature with the secret `create` gave, as a receiver with any Standard Webhooks library would.',
        kind: 'run',
        logs: false,
        code: `${BASE}
import { webhookEndpoints, webhooks } from '@leyyo/webhook';
import { memoryWebhookReceiver, memoryWebhookStore } from '@leyyo/webhook/testing';

${appOf()}
const { endpoint, secret } = await webhookEndpoints.create({
  owner: 'org-velo', // whoever owns it: a tenant, an app, a user
  url: 'https://hooks.acme.example/leyyo?token=t-81',
  types: ['invoices.*'],
});
out('the secret, shown once', \`\${secret.slice(0, 6)}… (\${secret.length} characters)\`);

const emitted = await webhooks.emit({
  owner: 'org-velo',
  type: 'invoices.invoice-paid',
  data: { invoiceId: 'inv-1042', amountEur: 49.9 },
});
out('emitted', { outcome: emitted.outcome, deliveries: emitted.deliveries });
out('a round', await webhooks.runDue(new Date()));

const [call] = receiver.calls;
const body = JSON.parse(call.body);
out('what the receiver got', {
  url: call.url,
  headers: Object.keys(call.headers).sort(),
  isIdTheMessage: call.headers['webhook-id'] === emitted.messageId,
  body: { ...body, timestamp: '…' },
});
out('the receiver checks it', receiver.verify(call, [secret]).id === emitted.messageId);
const [delivery] = (await webhooks.listDeliveries({ endpointId: endpoint.id })).items;
out('the delivery', { status: delivery.status, attempt: delivery.attempt, lastStatus: delivery.lastStatus });
await app.stop();`,
      },
      {
        id: 'webhooks-main',
        title: 'main.ts',
        intro: 'What a service attaches once, before the start.',
        kind: 'code',
        code: `import { UndiciProvider } from '@leyyo/http-undici';
import { dataProtection } from '@leyyo/protect';
import { EntityKeyStore } from '@leyyo/protect-entity';
import { SqlPostgres } from '@leyyo/sql-postgres';
import { webhooks } from '@leyyo/webhook';
import { sqlWebhookStore } from '@leyyo/webhook-sql';

SqlPostgres.create().configure(SQL_POSTGRES_CONFIG).attach(); // the connection 'main'
UndiciProvider.create().client({ timeoutMs: 15_000 }).attach(); // guards addresses
dataProtection.configure({ store: new EntityKeyStore() }); // the key ring of the secrets
webhooks.use(sqlWebhookStore('main')); // endpoints, messages, deliveries, attempts`,
        result:
          'At the ready stage `WebhookHost` makes the schema where the environment says so, opens the store, checks the HTTP client provider and starts the sender: `started { store: "sql:main", isTimed: true }`.',
      },
    ],
    nest: 'Nothing built in: a service writes its own table of subscriptions, a BullMQ job per call with `attempts` and `backoff`, `HttpService` of `@nestjs/axios` to send, an HMAC by hand, and no guard against internal addresses; or it pays a hosted service such as Svix.',
  },
  {
    id: 'endpoints',
    level: 'beginner',
    principles: ['secure-by-default', 'fail-fast'],
    label: 'Endpoints and their owners',
    summary:
      "An endpoint is a URL, the event types it takes and a secret, owned by an `owner`: the opaque id of whoever registered it (a tenant, an app, a user; one service with no owners passes one constant). `webhookEndpoints.create({ owner, url, types, description })` (`CreateEndpointInput`) answers a `CreatedEndpoint`: the endpoint (`WebhookEndpoint`: `id` `ep_…`, `owner`, `url`, `types`, `status`, `pausedUntil`, `disabledReason`, `failureStreak`, `failingSince`, `description`, `createdAt`, `updatedAt`) and its secret, `whsec_` and 32 random bytes, shown only here: reads and lists never show it, and the store keeps it protected. `update(id, { url, types, description })` (`UpdateEndpointInput`; a field left out stays, `description: null` clears it), `pause(id, { ms })` (without `ms` until `resume`), `resume(id)` (active again, its failures forgotten), `disable(id)` (`disabledReason: 'owner'`; its waiting deliveries die, `resume` enables it), `remove(id)` (`false` when there was none), `find(id)` and `list(owner, { limit, offset })` (`EndpointList`, the oldest first; `limit` 1 to 100, 20 by default, corrected, never refused) make the rest of `WebhookEndpoints`. An unknown id is `WebhookRecordNotFoundError` (404, `entity` and `id` in its params). The package knows no callers: the service checks that the caller may act on `endpoint.owner` before it calls these, which `@leyyo/webhook-http` does for its routes. A filter is a type (`invoices.invoice-paid`), a domain (`invoices.*`) or `*`, at least one; anything else is `WebhookTypeInvalidError` (400). The URL must be `https`, without a user or a password, on port 443, 80 or 1024 and above, at a public IP or a name that is not `localhost`, `*.localhost`, `*.local`, `*.internal` or without a dot; otherwise `WebhookUrlInvalidError` (400) with the `reason` (`not-a-url`, `too-long` over 2048 characters, `not-https`, `credentials`, `port`, `host`) and only the origin, since the path and the query may hold a token of the receiver. `allowHttp` and `allowHosts` of `WebhookSettings` loosen it for local development and for receivers inside.",
    examples: [
      {
        id: 'webhooks-endpoints',
        title: 'Register, change, pause, disable, refuse',
        intro:
          'The secret never comes back in a read; the URL rules say why a URL is refused without showing its path.',
        kind: 'run',
        logs: false,
        code: `${BASE}
import { webhookEndpoints, webhooks, WebhookTypeInvalidError, WebhookUrlInvalidError } from '@leyyo/webhook';
import { memoryWebhookReceiver, memoryWebhookStore } from '@leyyo/webhook/testing';

${appOf()}
const { endpoint } = await webhookEndpoints.create({
  owner: 'org-velo',
  url: 'https://hooks.acme.example:8443/leyyo?token=t-81',
  types: ['invoices.*', 'rentals.rental-ended', 'invoices.*'],
  description: 'Accounting',
});
const show = (e: { status: string; types: readonly string[]; pausedUntil?: string; disabledReason?: string; description?: string }) => ({
  status: e.status,
  types: e.types,
  ...(e.pausedUntil === undefined ? {} : { pausedUntil: '…' }),
  ...(e.disabledReason === undefined ? {} : { disabledReason: e.disabledReason }),
  ...(e.description === undefined ? {} : { description: e.description }),
});
out('created', show(endpoint));
out('the fields of a read', Object.keys((await webhookEndpoints.find(endpoint.id)) ?? {}).sort());
out('paused for an hour', show(await webhookEndpoints.pause(endpoint.id, { ms: 3_600_000 })));
out('resumed', show(await webhookEndpoints.resume(endpoint.id)));
out('updated', show(await webhookEndpoints.update(endpoint.id, { types: ['*'], description: null })));
out('disabled', show(await webhookEndpoints.disable(endpoint.id)));
const list = await webhookEndpoints.list('org-velo', { limit: 500 });
out('the list', { count: list.items.length, pagination: list.pagination });
out('removed', [await webhookEndpoints.remove(endpoint.id), await webhookEndpoints.remove(endpoint.id)]);

const refusals: Record<string, unknown> = {};
for (const url of [
  'http://hooks.acme.example/in',
  'https://ops:pw@hooks.acme.example/in',
  'https://hooks.acme.example:22/in',
  'https://localhost/in',
  'https://10.0.0.5/in?token=t-81',
  'https://metadata.google.internal/computeMetadata',
  'https://hooks/in',
  'hooks.acme.example/in',
]) {
  const e = await webhookEndpoints.create({ owner: 'org-velo', url, types: ['*'] }).catch((x: unknown) => x);
  refusals[url] = e instanceof WebhookUrlInvalidError ? e.params : e;
}
out('refused URLs', refusals);
const filter = await webhookEndpoints
  .create({ owner: 'org-velo', url: 'https://hooks.acme.example/in', types: ['Invoices.Paid'] })
  .catch((e: unknown) => (e instanceof WebhookTypeInvalidError ? { name: e.name, params: e.params } : e));
out('a filter that is not a type', filter);
await app.stop();`,
      },
    ],
    nest: 'A subscription entity of the service’s own, validated with `class-validator` (`@IsUrl()` accepts `http://localhost` and private IPs unless told otherwise), its secret often kept in plain text.',
  },
  {
    id: 'emit',
    level: 'beginner',
    principles: ['fail-fast'],
    label: 'Emitting an event',
    summary:
      '`webhooks.emit({ owner, type, data, key, endpointIds })` (`EmitInput`) keeps a message and, in the same store write, one delivery per endpoint of the owner whose filters take the type: active ones and paused ones (they get it when they resume), never disabled ones. This is fan-out at emit: an endpoint registered later does not get older messages. The type is `<domain>.<event-name>` in kebab-case, past tense, like a broker topic (`invoices.invoice-paid`), else `WebhookTypeInvalidError`. The body is the envelope of the Standard Webhooks spec, `{ "type", "timestamp", "data" }` as JSON; `data` goes as it is, never masked or reshaped, so give only what the receiver may see. A body over `maxBodyBytes` (256 KiB) is `WebhookBodyTooLargeError` (413) and nothing is kept; an empty owner or key, or data that is not JSON, is the developer error `leyyo.webhook.invalid-input`. The answer is an `EmittedMessage`: `messageId` (`msg_…`, the `webhook-id` of every call of it), `outcome` and `deliveries`. A `key` makes the message one of its kind for its owner: its id is a UUID v5 of the owner and the key, the same on every pod, and a second emit with it writes nothing (`outcome: \'kept\'`, `deliveries: 0`) whatever its data. `endpointIds` sends to those endpoints of the owner only, whatever their filters: a test call (the `send-test` route); a disabled endpoint, one of another owner or an unknown id is left out. `emit` never calls a receiver itself: it returns once the message is kept. `webhooks.findMessage(id)` gives the message (`WebhookMessage`, with `body` exactly as it is sent and its `key`), or `undefined`.',
    examples: [
      {
        id: 'webhooks-emit',
        title: 'Who gets a message',
        intro:
          'Seven endpoints of two owners; a key used twice; a test call to one endpoint; what is refused.',
        kind: 'run',
        logs: false,
        code: `${BASE}
import { toErrorResult } from '@leyyo/core';
import { webhookEndpoints, webhooks } from '@leyyo/webhook';
import { memoryWebhookReceiver, memoryWebhookStore } from '@leyyo/webhook/testing';

${appOf()}
const add = async (name: string, types: string[], owner = 'org-velo') => {
  const { endpoint } = await webhookEndpoints.create({ owner, url: \`https://hooks.acme.example/\${name}\`, types, description: name });
  return endpoint.id;
};
const names = new Map<string, string>();
for (const [name, types] of [
  ['exact', ['invoices.invoice-paid']],
  ['domain', ['invoices.*']],
  ['all', ['*']],
  ['orders', ['orders.*']],
  ['paused', ['*']],
  ['disabled', ['*']],
] as const) {
  names.set(await add(name, [...types]), name);
}
names.set(await add('other-owner', ['*'], 'org-bikeshop'), 'other-owner');
const idOf = (name: string) => [...names].find(([, n]) => n === name)?.[0] ?? '';
await webhookEndpoints.pause(idOf('paused'));
await webhookEndpoints.disable(idOf('disabled'));
const who = async (messageId: string) =>
  (await webhooks.listDeliveries({ messageId })).items.map((d) => names.get(d.endpointId)).sort();

const paid = { owner: 'org-velo', type: 'invoices.invoice-paid', data: { invoiceId: 'inv-1042', amountEur: 49.9 } };
const first = await webhooks.emit({ ...paid, key: 'invoice-paid:inv-1042' });
out('the first emit', { ...first, to: await who(first.messageId) });
const again = await webhooks.emit({ ...paid, data: { invoiceId: 'inv-1042', amountEur: 0 }, key: 'invoice-paid:inv-1042' });
out('the same key again', again);
const message = await webhooks.findMessage(first.messageId);
out('the message', { type: message?.type, key: message?.key, body: { ...JSON.parse(message?.body ?? '{}'), timestamp: '…' } });

names.set(await add('later', ['*']), 'later');
const test = await webhooks.emit({ owner: 'org-velo', type: 'webhooks.test-sent', data: { ping: true }, endpointIds: [idOf('orders'), idOf('disabled'), idOf('other-owner')] });
out('a test call', { deliveries: test.deliveries, to: await who(test.messageId) });
out('the endpoint made later', (await webhooks.listDeliveries({ endpointId: idOf('later') })).pagination.total);

const refused = async (input: Parameters<typeof webhooks.emit>[0]) => {
  const e = await webhooks.emit(input).catch((x: unknown) => x);
  const answer = toErrorResult(e);
  return { name: (e as Error).name, status: answer.ok ? 200 : answer.status, ...('code' in (e as object) ? { code: (e as { code: string }).code } : {}) };
};
out('a type that is not one', await refused({ ...paid, type: 'InvoicePaid' }));
out('a body of 300 KB', await refused({ ...paid, data: { pdf: 'x'.repeat(300_000) } }));
out('no owner', await refused({ ...paid, owner: '' }));
await app.stop();`,
      },
    ],
    nest: 'A loop over the subscriptions in the request, each call queued by hand; a second call for the same event is sent again unless the service keeps its own keys.',
  },
  {
    id: 'sender',
    level: 'expert',
    principles: ['retry-backoff', 'timeouts'],
    label: 'The sender: tries and waits',
    summary:
      "Every pod may run the sender. Each round reads the due deliveries (`pending`, or `failed` with `nextAt` passed, no claim that holds), at most `batchSize` (100), by `nextAt`, and claims them for `leaseMs` (60 s) under the store's guard, so two pods never send one delivery at once; it sends `concurrency` (10) at a time, and starts the next round at once after a full batch, else after `intervalMs` (1 s). Each call is a `POST` with `webhook-id` (the message id, the same on every try), `webhook-timestamp`, `webhook-signature`, `content-type: application/json` and `user-agent` (`leyyo-webhook`), within `timeoutMs` (15 s), without redirects; the answer is read up to 1 MiB and its first 1 KiB is kept with the attempt. A 2xx is `succeeded`. Anything else, no answer or a timeout is `failed` and waits for the next step of `schedule`, Svix's by default: 5 s, 5 min, 30 min, 2 h, 5 h, 10 h, 10 h, so 8 tries over about a day, each wait ±`jitter` (10 %); after the last try the delivery is `dead` (no try left; only a replay sends it again). A `429` or `503` with `Retry-After` waits what it asks, as it is and without jitter (the receiver chose it): seconds count from the round's time, an HTTP date is a time of its own, never before the round. It is held to at most twice the wait of the schedule, so a receiver cannot park a delivery for a week; a shorter one is taken as it is, sooner than the schedule (0.1.4; before, a date was turned into a wait from the clock of the pod, not from the round). Not tried again: `410 Gone` kills the delivery and disables the endpoint (`disabledReason: 'gone'`); an address the guard refuses (`HttpClientAddressRefusedError`) kills it at once, and the endpoint stays for its owner to fix. Delivery is at least once (a pod that dies after the call and before the write sends it again; the receiver drops repeats by `webhook-id`) and not in order (a retry may arrive after a later message; the receiver reads `timestamp`, or fetches the current state). `webhooks.runDue(at)` runs one round at `at` and answers a `SendRound`: the count of each `DeliveryOutcome` (`succeeded`, `failed`, `dead`, `postponed`).",
    examples: [
      {
        id: 'webhooks-retries',
        title: 'A receiver that is down, then busy, then back',
        intro:
          'Each round runs when the delivery is due. The waits are those of the schedule, then those `Retry-After` asked within twice the schedule: seconds from the round, a date 90 s after the round taken as it is (the schedule would wait 2 h), a date already past taken as the round itself.',
        kind: 'run',
        logs: false,
        code: `${BASE}
import { webhookEndpoints, webhooks } from '@leyyo/webhook';
import { memoryWebhookReceiver, memoryWebhookStore } from '@leyyo/webhook/testing';

${appOf()}
${REPLY}
${WAIT}
await webhookEndpoints.create({ owner: 'org-velo', url: 'https://hooks.acme.example/in', types: ['*'] });
const { messageId } = await webhooks.emit({ owner: 'org-velo', type: 'rentals.rental-ended', data: { rentalId: 'r-77' } });

// Each answer is made at its round: an HTTP date names a time, seconds count from the round.
const answers = [
  () => reply(500, {}, 'database is down'),
  () => reply(503, { 'retry-after': '120' }, 'deploying'),
  () => reply(429, { 'retry-after': '7200' }, 'slow down'),
  (at: Date) => reply(503, { 'retry-after': new Date(at.getTime() + 90_000).toUTCString() }, 'back at a time'),
  (at: Date) => reply(503, { 'retry-after': new Date(at.getTime() - 3_600_000).toUTCString() }, 'a time gone by'),
  () => reply(200, {}, 'ok'),
];
const rounds: unknown[] = [];
let round = new Date(Math.ceil(Date.now() / 1000) * 1000); // whole seconds, as an HTTP date has them
for (const answerAt of answers) {
  const answer = answerAt(round);
  receiver.answer = () => answer;
  const outcome = await webhooks.runDue(round);
  const [d] = (await webhooks.listDeliveries({ messageId })).items;
  rounds.push({ answered: answer.status, retryAfter: answer.headers['retry-after'] === undefined ? null : answer.headers['retry-after'].includes(' ') ? 'a date' : answer.headers['retry-after'], status: d.status, attempt: d.attempt, nextTryIn: waitAfter(d.nextAt, round), outcome });
  if (d.nextAt !== undefined) round = new Date(d.nextAt);
}
out('six rounds', rounds);
out('one webhook-id for every try', new Set(receiver.calls.map((c) => c.headers['webhook-id'])).size === 1);
const [delivery] = (await webhooks.listDeliveries({ messageId })).items;
out('the attempts kept', (await webhooks.listAttempts(delivery.id)).map((a) => ({ attempt: a.attempt, status: a.status, responseHead: a.responseHead })));
await app.stop();`,
      },
      {
        id: 'webhooks-not-retried',
        title: 'Gone, unreachable, refused',
        intro:
          '`410` disables the endpoint, a network error waits for the next try, an address the guard refuses dies at once; the memory receiver throws what the providers throw.',
        kind: 'run',
        logs: false,
        code: `${BASE}
import { HttpClientAddressRefusedError, HttpClientNetworkError } from '@leyyo/http';
import { webhookEndpoints, webhooks } from '@leyyo/webhook';
import { memoryWebhookReceiver, memoryWebhookStore } from '@leyyo/webhook/testing';

${appOf()}
${REPLY}
const cases: Record<string, () => unknown> = {
  'gone': () => reply(410),
  'unreachable': () => {
    throw new HttpClientNetworkError({ method: 'POST', url: 'https://hooks.acme.example/unreachable' });
  },
  'refused': () => {
    throw new HttpClientAddressRefusedError({ host: 'hooks.acme.example', address: '10.0.0.7' }); // as the guard would, after DNS
  },
};
const ids = new Map<string, string>();
for (const name of Object.keys(cases)) {
  const { endpoint } = await webhookEndpoints.create({ owner: \`org-\${name}\`, url: \`https://hooks.acme.example/\${name}\`, types: ['*'] });
  ids.set(endpoint.id, name);
  await webhooks.emit({ owner: \`org-\${name}\`, type: 'rentals.rental-ended', data: { rentalId: 'r-77' } });
}
receiver.answer = (call) => cases[call.url.slice(call.url.lastIndexOf('/') + 1)]() as ReturnType<typeof reply>;
out('a round', await webhooks.runDue(new Date()));
const result: Record<string, unknown> = {};
for (const [id, name] of ids) {
  const [d] = (await webhooks.listDeliveries({ endpointId: id })).items;
  const e = await webhookEndpoints.find(id);
  result[name] = { delivery: d.status, attempt: d.attempt, lastStatus: d.lastStatus ?? null, lastError: d.lastError ?? null, endpoint: e?.status, disabledReason: e?.disabledReason ?? null };
}
out('after the round', result);
out('a new event for the gone endpoint', (await webhooks.emit({ owner: 'org-gone', type: 'rentals.rental-ended', data: { rentalId: 'r-78' } })).deliveries);
await app.stop();`,
      },
    ],
    nest: 'BullMQ’s `attempts` with an `exponential` backoff, one schedule for every receiver; `Retry-After` and `410` are the handler’s business, and a call to `169.254.169.254` goes out like any other.',
  },
  {
    id: 'health',
    level: 'expert',
    principles: ['graceful-degradation', 'circuit-breaker'],
    label: 'Endpoint health: pause and disable',
    summary:
      "A receiver that keeps failing should not take the sender's time, and its owner should hear of it. `failureStreak` counts the dead deliveries of an endpoint in a row, and any success sets it back to 0 with `failingSince`. At `pauseAfter` (3) the sender pauses the endpoint for `pauseMs` (30 min): its deliveries are not tried, they are put back to the end of the pause (`postponed` in the round), and the first round after it makes the endpoint `active` again and sends them; one more dead delivery pauses it again, since the streak only goes back to 0 on a success. An endpoint that has failed for `disableAfterMs` (5 days) without a success is disabled (`disabledReason: 'failing'`), and its waiting deliveries die with `endpoint-disabled`. Deliveries die without a try, with the reason as `lastError`, when their endpoint was removed (`endpoint-removed`) or disabled, their message is gone (`message-removed`) or the secret cannot be read (its key revoked in `@leyyo/protect`: `ProtectionKeyRevokedError`). One endpoint gets at most `perEndpoint` (4) calls at a time from a pod; the rest of the round's deliveries to it are put back to now, so one slow receiver neither takes every slot nor gets flooded [webhook-t46]. A pause by the owner (`webhookEndpoints.pause(id)` without `ms`) keeps the deliveries waiting until `resume`. The sender tells `webhooks.hook(...)` (a `WebhookHook`, or a `HookTransport` of `@leyyo/core`; only the application attaches) after the write, without waiting: `endpointPaused` and `endpointDisabled` with a `WebhookEndpointEvent` (`endpointId`, `owner`, `failureStreak`, `pausedUntil` or `reason`, `at`), and `deliveryDead` with a `WebhookDeliveryEvent` (`deliveryId`, `messageId`, `endpointId`, `owner`, `attempt`, `lastStatus`, `lastError`, `at`), so the service can tell the owner. The writes of one endpoint's health run one by one within a round; two pods may still race on the streak, and the next dead delivery corrects it. Before each call the sender reads the endpoint again from what the round has written: once a try of the round pauses or disables it (a `410`, the streak, `disableAfterMs`), the round's next deliveries to it are not sent, they wait for the end of the pause or die with `endpoint-disabled`; a call already on its way finishes (0.1.4; before, the whole round was sent) [webhook-t110].",
    examples: [
      {
        id: 'webhooks-pause',
        title: 'Three dead deliveries pause an endpoint',
        intro:
          'An empty schedule gives each delivery one try, so each failure is a dead delivery. The pause ends on its own; the message sent meanwhile goes out after it.',
        kind: 'run',
        logs: false,
        code: `${BASE}
import { webhookEndpoints, webhooks } from '@leyyo/webhook';
import { memoryWebhookReceiver, memoryWebhookStore } from '@leyyo/webhook/testing';

${appOf(', schedule: []')}
${REPLY}
${WAIT}
${SETTLE}
const told: unknown[] = [];
webhooks.hook({
  endpointPaused: (e) => void told.push({ hook: 'endpointPaused', failureStreak: e.failureStreak, pausedUntil: '…' }),
  deliveryDead: (e) => void told.push({ hook: 'deliveryDead', attempt: e.attempt, lastStatus: e.lastStatus }),
});
const { endpoint } = await webhookEndpoints.create({ owner: 'org-velo', url: 'https://hooks.acme.example/in', types: ['*'] });
receiver.answer = () => reply(500);
for (const rentalId of ['r-1', 'r-2', 'r-3']) {
  await webhooks.emit({ owner: 'org-velo', type: 'rentals.rental-ended', data: { rentalId } });
}
const round = new Date();
out('a round', await webhooks.runDue(round));
let found = await webhookEndpoints.find(endpoint.id);
out('the endpoint', { status: found?.status, failureStreak: found?.failureStreak, pausedFor: waitAfter(found?.pausedUntil, round) });
await settle();
out('the hooks were told', told);

receiver.answer = () => reply(200);
const { messageId } = await webhooks.emit({ owner: 'org-velo', type: 'rentals.rental-ended', data: { rentalId: 'r-4' } });
const soon = new Date(round.getTime() + 60_000);
out('a round a minute later', await webhooks.runDue(soon));
out('put back to', waitAfter((await webhooks.listDeliveries({ messageId })).items[0].nextAt, round));
out('a round after the pause', await webhooks.runDue(new Date(found?.pausedUntil ?? '')));
found = await webhookEndpoints.find(endpoint.id);
out('the endpoint after', { status: found?.status, failureStreak: found?.failureStreak, failingSince: found?.failingSince ?? null });
await app.stop();`,
      },
      {
        id: 'webhooks-disable',
        title: 'Failing for six days disables it',
        intro:
          'The first try fails now; the next round runs six days later (the round of a service that was down), one delivery at a time (`concurrency: 1`) by `nextAt`. The second message, due first, fails, and the endpoint is disabled; the first one, due next, dies in the same round without a call (its `attempt` stays 1). The delivery that failed dies in the round after.',
        kind: 'run',
        logs: false,
        code: `${BASE}
import { webhookEndpoints, webhooks } from '@leyyo/webhook';
import { memoryWebhookReceiver, memoryWebhookStore } from '@leyyo/webhook/testing';

${appOf(', concurrency: 1')}
${REPLY}
${SETTLE}
const DAY = 24 * 60 * 60 * 1000;
const told: unknown[] = [];
webhooks.hook({ endpointDisabled: (e) => void told.push({ reason: e.reason, failureStreak: e.failureStreak }) });
const { endpoint } = await webhookEndpoints.create({ owner: 'org-velo', url: 'https://hooks.acme.example/in', types: ['*'] });
receiver.answer = () => reply(502);
const first = await webhooks.emit({ owner: 'org-velo', type: 'rentals.rental-ended', data: { rentalId: 'r-1' } });
const now = new Date();
await webhooks.runDue(now);
out('failing since the first try', (await webhookEndpoints.find(endpoint.id))?.failingSince === now.toISOString());
const second = await webhooks.emit({ owner: 'org-velo', type: 'rentals.rental-ended', data: { rentalId: 'r-2' } });
const sixDays = new Date(now.getTime() + 6 * DAY);
out('a round six days later', await webhooks.runDue(sixDays));
const found = await webhookEndpoints.find(endpoint.id);
out('the endpoint', { status: found?.status, disabledReason: found?.disabledReason });
const stateOf = async (messageId: string) => {
  const [d] = (await webhooks.listDeliveries({ messageId })).items;
  return { status: d.status, attempt: d.attempt, lastError: d.lastError ?? null };
};
out('the next round', await webhooks.runDue(new Date(sixDays.getTime() + 10 * 60_000)));
out('the deliveries', { first: await stateOf(first.messageId), second: await stateOf(second.messageId) });
await settle();
out('endpointDisabled', told);
await app.stop();`,
      },
    ],
    nest: 'A circuit breaker (`opossum`) around the call, per process and forgotten on restart; telling the owner is written by hand.',
  },
  {
    id: 'replay',
    level: 'expert',
    principles: ['single-source'],
    label: 'Replay and the lists',
    summary:
      "`webhooks.replay(messageId, { endpointId })` sends a kept message again, with its `webhook-id`, so a receiver that kept it sees a repeat: to every endpoint of its owner that takes its type and is not disabled, or to one endpoint, which must be the message owner's. It makes new deliveries, due now, and answers their ids; the old ones stay as they were (a dead delivery is never brought back). An unknown message, or an endpoint of another owner, is `WebhookRecordNotFoundError` (404, `entity: 'message'` or `'endpoint'`). `webhooks.listDeliveries(filter, { limit, offset })` lists by `DeliveryFilter` (`owner`, `endpointId`, `messageId`, `status`; each given must match), the latest first, as a `DeliveryList` (`{ items, pagination }`; `limit` 1 to 100, 20 by default, corrected). A delivery (`WebhookDelivery`) has `status` (`DeliveryStatus`: `pending`, `failed`, `succeeded`, `dead`), `attempt`, `nextAt`, `lastStatus`, `lastError` and `doneAt`. `webhooks.findDelivery(id)` gives one. `webhooks.listAttempts(deliveryId)` gives its tries still kept, by their number (`WebhookAttempt`: `attempt`, `at`, `durationMs`, `status`, `error`, `responseHead`, the first 1 KiB of the answer); the sender removes attempts older than `attemptTtlMs` (7 days) every 10 minutes.",
    examples: [
      {
        id: 'webhooks-replay',
        title: 'The receiver lost a message',
        intro: 'Replayed to every endpoint, then to one; every call carries the same `webhook-id`.',
        kind: 'run',
        logs: false,
        code: `${BASE}
import { webhookEndpoints, webhooks, WebhookRecordNotFoundError } from '@leyyo/webhook';
import { memoryWebhookReceiver, memoryWebhookStore } from '@leyyo/webhook/testing';

${appOf()}
const accounting = (await webhookEndpoints.create({ owner: 'org-velo', url: 'https://hooks.acme.example/accounting', types: ['invoices.*'] })).endpoint;
const crm = (await webhookEndpoints.create({ owner: 'org-velo', url: 'https://crm.acme.example/hooks', types: ['*'] })).endpoint;
const other = (await webhookEndpoints.create({ owner: 'org-bikeshop', url: 'https://hooks.bikeshop.example/in', types: ['*'] })).endpoint;
const { messageId } = await webhooks.emit({ owner: 'org-velo', type: 'invoices.invoice-paid', data: { invoiceId: 'inv-1042' } });
await webhooks.runDue(new Date());

out('replayed to every endpoint', (await webhooks.replay(messageId)).length);
out('replayed to one', (await webhooks.replay(messageId, { endpointId: crm.id })).length);
out('a round', await webhooks.runDue(new Date()));
out('one webhook-id in all five calls', receiver.calls.length === 5 && receiver.calls.every((c) => c.headers['webhook-id'] === messageId));
const toAccounting = await webhooks.listDeliveries({ endpointId: accounting.id, status: 'succeeded' }, { limit: 1 });
out('the deliveries of one endpoint', { shown: toAccounting.items.length, pagination: toAccounting.pagination });
out('the deliveries of the message', (await webhooks.listDeliveries({ messageId })).pagination.total);

const refused = async (run: Promise<unknown>) => {
  const e = await run.catch((x: unknown) => x);
  return e instanceof WebhookRecordNotFoundError ? { name: e.name, entity: e.params['entity'], status: e.params['$status'] } : e;
};
out('an unknown message', await refused(webhooks.replay('msg_missing')));
out('an endpoint of another owner', await refused(webhooks.replay(messageId, { endpointId: other.id })));
await app.stop();`,
      },
    ],
    nest: 'Replay is a job added again by hand; with Bull, `job.retry()` of a failed job, while a completed one is gone or must be kept on purpose.',
  },
  {
    id: 'signing',
    level: 'expert',
    principles: ['defense-in-depth'],
    label: 'Signatures and secret rotation',
    summary:
      "Every call is signed by the Standard Webhooks spec (`@leyyo/webhook-signature`, its own light package for receivers): `webhook-signature` holds `v1,` and the base64 HMAC-SHA256 of `{webhook-id}.{webhook-timestamp}.{body}` with the endpoint's secret, so a receiver using a library of Svix, Resend or Clerk checks leyyo's calls as they are. `webhookEndpoints.rotateSecret(id)` gives the endpoint a new secret (`RotatedSecret`, shown only here) and keeps the previous one signing for `rotationMs` (24 h): meanwhile each call carries both signatures, separated by a space, so the receiver switches without losing a call; after that only the new one signs. With `WEBHOOK_SIGNING_KEYS` (`WebhookConfig`, a secret: `whsk_` keys separated by `;`) every call carries a `v2a` signature per key too, an ed25519 signature that includes the endpoint's id; receivers check it with a public key, which `webhooks.publicKeys()` (`whpk_…`) or the route `GET /webhooks/public-keys` gives them. A key that cannot be read stops the start (`leyyo.webhook.invalid-secret`). One pair per environment is enough; rotate by adding the new key, giving out its public key and removing the old one later. How a receiver checks, the time window, the HMAC helpers of other providers' schemes and the errors are on Webhook signatures (`/webhook-signatures/`).",
    examples: [
      {
        id: 'webhooks-rotation',
        title: 'Both secrets sign for a day',
        intro:
          'After a rotation the receiver may still have the old secret, or already the new one; both pass. A day later only the new one signs. The second endpoint shows the `v2a` signature of `WEBHOOK_SIGNING_KEYS`.',
        kind: 'run',
        logs: false,
        code: `${BASE}
import { webhookEndpoints, webhooks } from '@leyyo/webhook';
import { memoryWebhookReceiver, memoryWebhookStore } from '@leyyo/webhook/testing';
import { webhookSignature } from '@leyyo/webhook-signature';

const pair = webhookSignature.createKeyPair(); // once per environment; the whsk_ key goes to the secrets
${appOf('', ', WEBHOOK_SIGNING_KEYS: pair.secretKey')}
const versionsOf = (header = '') => header.split(' ').map((s) => s.slice(0, s.indexOf(',')));
const passes = (check: () => unknown) => {
  try {
    check();
    return 'passes';
  } catch (e) {
    return (e as Error).name;
  }
};
const { endpoint, secret: oldSecret } = await webhookEndpoints.create({ owner: 'org-velo', url: 'https://hooks.acme.example/in', types: ['*'] });
const { secret: newSecret } = await webhookEndpoints.rotateSecret(endpoint.id);
const send = async (laterMs: number) => {
  receiver.reset();
  await webhooks.emit({ owner: 'org-velo', type: 'rentals.rental-ended', data: { rentalId: 'r-77' } });
  await webhooks.runDue(new Date(Date.now() + laterMs)); // the round, now or later
  return receiver.calls[0];
};
const now = await send(0);
out('just after the rotation', {
  signatures: versionsOf(now.headers['webhook-signature']),
  oldSecret: passes(() => receiver.verify(now, [oldSecret])),
  newSecret: passes(() => receiver.verify(now, [newSecret])),
  publicKey: passes(() => receiver.verify(now, webhooks.publicKeys(), endpoint.id)),
  publicKeyOfAnotherEndpoint: passes(() => receiver.verify(now, webhooks.publicKeys(), 'ep_other')),
});
const dayLater = await send(25 * 60 * 60 * 1000);
out('a day later', {
  signatures: versionsOf(dayLater.headers['webhook-signature']),
  oldSecret: passes(() => receiver.verify(dayLater, [oldSecret])),
  newSecret: passes(() => receiver.verify(dayLater, [newSecret])),
});
out('the public keys', webhooks.publicKeys().map((k) => \`\${k.slice(0, 5)}…\`));
await app.stop();`,
      },
    ],
    nest: 'An HMAC of the body with `crypto.createHmac`, a header named by the service, one secret per subscription and no rotation.',
  },
  {
    id: 'guard',
    level: 'expert',
    principles: ['secure-by-default', 'fail-fast'],
    label: 'Calls only to public addresses',
    summary:
      'The URL of an endpoint comes from a user, so without a guard the sender would call whatever its pod can reach: the metadata service of the cloud (`169.254.169.254`), the services of the cluster, `localhost` (SSRF). Two checks stop it. The URL rules of `@leyyo/webhook` refuse what is not a public `https` URL when an endpoint is saved, and again before every call (an endpoint saved before `allowHosts` changed is refused then, and its delivery dies). The address guard of `@leyyo/http` checks every address the host resolves to when the call is made, and connects to the address it checked, so a second DNS answer cannot swap it; a refused call is `HttpClientAddressRefusedError` and the delivery is dead at once. `allowHosts` of `WebhookSettings` lets chosen internal hosts through both. The guard needs a provider that can connect through its lookup (`supportsAddressGuard`): undici, axios, got and superagent; fetch and ky cannot. So the start refuses no provider (`leyyo.webhook.no-http-client`) and one that cannot guard (`leyyo.webhook.unguarded-http-client`), and refuses `leaseMs` not above `timeoutMs` (`leyyo.webhook.invalid-settings`): a claim must outlive its call, or another pod sends the delivery again while the first call runs. Which ranges are refused, DNS rebinding and the guard of an `HttpClient` of your own are on The address guard (`/address-guard/`).',
    examples: [
      {
        id: 'webhooks-start',
        title: 'What the start refuses',
        intro:
          '`WebhookHost` starts the sender at the ready stage; each application here gets a different HTTP client provider or settings.',
        kind: 'run',
        logs: false,
        code: `import { DeveloperError } from '@leyyo/core';
import { FetchProvider } from '@leyyo/http-fetch';
import { MemoryHttpClientProvider } from '@leyyo/http/testing';
import { dataProtection, keyRing } from '@leyyo/protect';
import { MemoryKeyStore } from '@leyyo/protect/testing';
import { testKit } from '@leyyo/test';
import { WebhookHost, webhooks } from '@leyyo/webhook';
import { memoryWebhookStore } from '@leyyo/webhook/testing';

const startWith = async (attach: () => void, settings: Record<string, unknown> = {}) => {
  try {
    const app = await testKit.app({
      classes: [WebhookHost],
      config: { PROTECT_MASTER_KEYS: Buffer.alloc(32, 7).toString('base64') },
      settings: { 'leyyo.webhook.WebhookSettings': { isTimed: false, ...settings } },
      setup: async () => {
        dataProtection.configure({ store: new MemoryKeyStore() });
        await keyRing.refresh();
        attach();
        webhooks.use(memoryWebhookStore());
      },
    });
    await app.stop();
    return 'started';
  } catch (e) {
    return e instanceof DeveloperError ? e.code : String(e);
  }
};
const memory = () =>
  void MemoryHttpClientProvider.create().client({ timeoutMs: 1000 }).handle(() => ({ status: 200, headers: {}, body: new Uint8Array() })).attach();
out('no HTTP client', await startWith(() => undefined));
out('fetch', await startWith(() => void FetchProvider.create().client({ timeoutMs: 15_000 }).attach()));
out('a lease as long as the timeout', await startWith(memory, { leaseMs: 15_000, timeoutMs: 15_000 }));
out('a provider that guards', await startWith(memory));`,
      },
    ],
    nest: 'Nothing: `HttpService` calls any host; a service writes its own DNS check, which a rebinding DNS answers differently at connect time.',
  },
  {
    id: 'settings',
    level: 'expert',
    principles: ['12f-3'],
    label: 'Settings, and sending without a long-running process',
    summary:
      '`WebhookSettings` (`leyyo.webhook.WebhookSettings`) are settings of the application, changeable while it runs: `{ "leyyo.webhook.WebhookSettings": { "pauseAfter": 5 } }`; every value is in the table below. On a platform without a long-running process (a function on a schedule, a Kubernetes CronJob) set `isTimed: false`: the sender keeps no timer, and the platform\'s trigger calls `webhooks.tick({ at, deadline })`, which runs rounds until one finds less than a batch or the deadline passes, and answers their `SendRound` added up. Give the deadline below the platform\'s time limit, minus `timeoutMs`; a claim that a killed function left holds only until `leaseMs` passes. `WebhookSchemaConfig` (`WEBHOOK_SCHEMA_ON_START`) is on Webhook stores (`/webhook-stores/`), with the schema step.',
    examples: [
      {
        id: 'webhooks-tick',
        title: 'Rounds until the work is done',
        intro: 'Five deliveries and a batch of two: three rounds in one tick.',
        kind: 'run',
        logs: false,
        code: `${BASE}
import { webhookEndpoints, webhooks } from '@leyyo/webhook';
import { memoryWebhookReceiver, memoryWebhookStore } from '@leyyo/webhook/testing';

${appOf(', isTimed: false, batchSize: 2')}
await webhookEndpoints.create({ owner: 'org-velo', url: 'https://hooks.acme.example/in', types: ['*'] });
for (const rentalId of ['r-1', 'r-2', 'r-3', 'r-4', 'r-5']) {
  await webhooks.emit({ owner: 'org-velo', type: 'rentals.rental-ended', data: { rentalId } });
}
out('one tick', await webhooks.tick({ deadline: new Date(Date.now() + 50_000) }));
out('calls', receiver.calls.length);
out('a tick with nothing due', await webhooks.tick());
await app.stop();`,
      },
      {
        id: 'webhooks-function',
        title: 'A scheduled function',
        intro: 'The trigger of the platform, every minute; the settings come with the application.',
        kind: 'code',
        code: `// assets/settings: { "leyyo.webhook.WebhookSettings": { "isTimed": false } }
import { webhooks } from '@leyyo/webhook';

export const scheduled = async (): Promise<void> => {
  // a minute of the platform, less the time limit of a call
  await webhooks.tick({ deadline: new Date(Date.now() + 40_000) });
};`,
        result:
          'Each run claims, sends and writes what is due, round after round, and returns before the deadline once a round finds less than a batch.',
      },
    ],
    nest: 'A worker process kept running for BullMQ; on a function platform the queue is polled by hand.',
  },
  {
    id: 'outbox',
    level: 'expert',
    principles: ['single-source'],
    label: 'A webhook that leaves with a record’s change',
    summary:
      "`emit` writes to the webhook store and does not join a transaction of the caller, so an emit after a record's write can be lost when the pod dies in between, and an emit before it can tell of a change that was rolled back. A webhook that must leave exactly when a record changes is emitted from the record's event through the outbox of `@leyyo/entity`: the event is written with the record, in its transaction, and a handler of the relay emits the webhook. The relay delivers at least once, so the emit takes a `key` that names the change, the same for every delivery of the event, and a repeated event emits nothing: the record's id and its `revision` (`invoice-paid:${id}:${revision}`), which name one change of one record; a key of the business fact when it happens once (`invoice-paid:inv-1042`, an invoice is paid once, as in the example); or the event's id that a broker carries in its `event-id` header. A handler of the relay in the process gets the topic and the data of the event, no event id, so its key comes from the data.",
    examples: [
      {
        id: 'webhooks-outbox',
        title: 'An invoice paid, its webhook relayed',
        intro:
          'The update writes the record and its event together; the relay hands the event to a handler that emits; the same event handled again emits nothing. The sender is left out here, so the example stays on the outbox.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field } from '@leyyo/core';
import { Entity, EntityStoreHost, OutboxRelay, Repo, type OutboxHandler } from '@leyyo/entity';
import { MemoryEntityStore } from '@leyyo/entity/testing';
import { dataProtection, keyRing } from '@leyyo/protect';
import { MemoryKeyStore } from '@leyyo/protect/testing';
import { testKit } from '@leyyo/test';
import { webhookEndpoints, webhooks } from '@leyyo/webhook';
import { memoryWebhookStore } from '@leyyo/webhook/testing';

const FQN = defineNamespace('velo.billing');

@Entity(FQN)
class Invoice {
  @Field('string') id!: string;
  @Field('string') org!: string;
  @Field('string') status!: string;
  @Field('number') amountEur!: number;
}
class InvoiceRepo extends Repo {
  constructor() {
    super(Invoice, { collection: 'invoices' });
  }
}

const app = await testKit.app({
  classes: [EntityStoreHost],
  config: { PROTECT_MASTER_KEYS: Buffer.alloc(32, 7).toString('base64') },
  setup: async () => {
    MemoryEntityStore.create().attach(); // main.ts: the entity store of the service
    dataProtection.configure({ store: new MemoryKeyStore() });
    await keyRing.refresh();
    webhooks.use(memoryWebhookStore());
  },
});
await webhookEndpoints.create({ owner: 'org-velo', url: 'https://hooks.acme.example/in', types: ['invoices.*'] });

// The handler of the relay: the event of the write becomes a webhook, keyed by the fact.
const emitted: unknown[] = [];
const toWebhooks: OutboxHandler = {
  handle: async (topic, data) => {
    if (topic !== 'velo.billing.invoice-paid') return;
    const paid = data as { invoiceId: string; org: string; amountEur: number };
    const { outcome, deliveries } = await webhooks.emit({
      owner: paid.org,
      type: 'invoices.invoice-paid',
      data: { invoiceId: paid.invoiceId, amountEur: paid.amountEur },
      key: \`invoice-paid:\${paid.invoiceId}\`,
    });
    emitted.push({ outcome, deliveries });
  },
};

const invoices = new InvoiceRepo();
const invoice = await invoices.insert({ org: 'org-velo', status: 'open', amountEur: 49.9 });
const id = invoice['id'] as string;
await invoices.update(id, { status: 'paid' }, {
  revision: 1,
  events: [{ topic: 'velo.billing.invoice-paid', data: { invoiceId: id, org: 'org-velo', amountEur: 49.9 } }],
});

// main.ts: entityLoops.add(new OutboxRelay({ handlers: [toWebhooks] }))
out('sent by the relay', await new OutboxRelay({ handlers: [toWebhooks] }).runOnce());
await toWebhooks.handle('velo.billing.invoice-paid', { invoiceId: id, org: 'org-velo', amountEur: 49.9 }); // the event again
out('what the handler emitted', emitted);
out('waiting to be sent', (await webhooks.listDeliveries({ owner: 'org-velo', status: 'pending' })).pagination.total);
await app.stop();`,
      },
    ],
    nest: 'A transactional outbox written per project, or `@nestjs/cqrs` events published after the commit, which a crash loses.',
  },
  {
    id: 'observing',
    level: 'expert',
    principles: ['12f-11'],
    label: 'Metrics and logs',
    summary:
      '`webhookMetrics` (`WebhookMetrics`) creates its metrics through `metricFactory` of `@leyyo/core` at their first use: `webhook_deliveries_total{result}` counts the claimed deliveries by how a round ended them (`succeeded`, `failed`, `dead`, `postponed`; `DeliveryOutcome`), and `webhook_delivery_duration_seconds` measures the calls to receivers. Neither has the URL or the owner as a label: they are unbounded, and a label per tenant would grow the series without end. The logger `leyyo.webhook.WebhookSender` warns when an endpoint is disabled, when a round fails (the next one tries again), and when a claim was lost before its try was written; it logs an error when a delivery cannot be sent at all (a URL the rules now refuse, a secret that cannot be read). Deliveries and attempts stay in the store for the lists and the routes; the hooks of the section above tell the owner.',
    examples: [
      {
        id: 'webhooks-metrics',
        title: 'What a scrape shows',
        intro: 'After a round with one success and one failure.',
        kind: 'code',
        code: `webhooks.runDue(new Date()); // { succeeded: 1, failed: 1, dead: 0, postponed: 0 }`,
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
    level: 'expert',
    principles: ['dry'],
    label: 'Testing',
    summary:
      "`@leyyo/webhook/testing` loads no Vitest, so a script or the test kit can take it. `memoryWebhookStore()` is a store of one process (never for an application: every pod would keep its own records and lose them on restart). `memoryWebhookReceiver()` (`MemoryWebhookReceiver`) is a receiver without a network: hand its `handle` to `MemoryHttpClientProvider.create().client(...).handle(receiver.handle).attach()` of `@leyyo/http/testing`; it keeps every call in `calls` (`ReceivedWebhook`: `url`, `headers` in lower case, `body` as text), answers what `answer(call)` gives (200 by default; a status, headers such as `Retry-After`, a body, a delay, or a thrown error of `@leyyo/http`), checks a call's signature with `verify(call, secrets, endpointId?)` as a real receiver would (public keys need the endpoint's id), and `reset()` forgets the calls and answers 200 again. The sender's clock is the `at` of `runDue` and `tick`, so the schedule, the pause and the disable run in a test without waiting; set `jitter: 0` for exact waits. `webhooks.$testReset()` forgets the store and the hooks and stops the sender, and `testResets` of `@leyyo/core` runs it with the reset of `webhookMetrics` when the test application stops. A store of another package runs the shared tests, `webhookStoreSuite(name, create)` of `@leyyo/webhook/testing/suite` (it loads Vitest), as shown on Webhook stores (`/webhook-stores/`).",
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
import { MemoryKeyStore } from '@leyyo/protect/testing';
import { testKit } from '@leyyo/test';
import { webhookEndpoints, webhooks } from '@leyyo/webhook';
import { memoryWebhookReceiver, memoryWebhookStore } from '@leyyo/webhook/testing';
import { RentalService } from '../src/rental.service';

describe('rental webhooks', () => {
  test('[rentals-t31] an ended rental is sent to the endpoints of its org', async () => {
    const receiver = memoryWebhookReceiver();
    const app = await testKit.app({
      classes: [RentalService],
      config: { PROTECT_MASTER_KEYS: TEST_MASTER_KEY }, // 32 bytes in base64, made for the tests
      settings: { 'leyyo.webhook.WebhookSettings': { jitter: 0 } },
      setup: async () => {
        dataProtection.configure({ store: new MemoryKeyStore() });
        await keyRing.refresh();
        MemoryHttpClientProvider.create().client({ timeoutMs: 1000 }).handle(receiver.handle).attach();
        webhooks.use(memoryWebhookStore());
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
    does: '`use`, `hook`, `emit`, `replay`, `findMessage`, `findDelivery`, `listDeliveries`, `listAttempts`, `runDue`, `tick`, `start`, `stop`, `planSchema`, `applySchema`, `publicKeys`, `isConfigured`, `$testReset`; its type is `Webhooks`',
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
    does: '`@leyyo/webhook/testing`: a store of one process, for tests and scripts; loads no Vitest',
  },
  {
    name: 'memoryWebhookReceiver',
    does: '`@leyyo/webhook/testing`: a receiver without a network (`MemoryWebhookReceiver`: `calls`, `answer`, `handle`, `verify`, `reset`); a call is a `ReceivedWebhook`',
  },
  {
    name: 'webhookStoreSuite',
    does: '`@leyyo/webhook/testing/suite`: the tests every store passes; loads Vitest',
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
