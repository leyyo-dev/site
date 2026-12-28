/**
 * The webhook stores page (`/webhook-stores/`): `@leyyo/webhook-records` of leyyo/webhook-mono,
 * where `@leyyo/webhook` keeps endpoints, messages, deliveries and attempts as system records of
 * `@leyyo/record` on any record store. Which store (memory or records); what to attach;
 * the collections and how a delivery carries its claim; the schema step `webhook`; the write
 * order that needs no transaction; claims and tries; the store's clock; testing; a store of your
 * own and the shared suite.
 *
 * The examples run in memory: `MemoryRecordStore` of `@leyyo/record/testing` stands for the
 * PostgreSQL or MongoDB a service runs, as on the locks page. Where a store is shown on its own its
 * records are written with fixed ids and times (hidden on the page), so the outputs are the same
 * on every run. The page draws them `natural` (`src/components/natural.ts`), one scenario each.
 * Each example runs in a process of its own (`isolate`).
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

/**
 * Fixed records of one endpoint, one message and three deliveries, written straight to a store;
 * hidden on the page, where the intro says what they are.
 */
const RECORDS = `// hide-start
const T0 = '2026-11-26T09:00:00.000Z';
const at = (seconds: number): Date => new Date(Date.parse(T0) + seconds * 1000);
const endpoint = {
  id: 'ep_1', owner: 'org-velo', url: 'https://hooks.acme.example/in', types: ['invoices.*'],
  status: 'active' as const, failureStreak: 0, secret: 'protected-secret', createdAt: T0, updatedAt: T0,
};
const message = {
  id: 'msg_1', owner: 'org-velo', type: 'invoices.invoice-paid', key: 'invoice-paid:inv-1042', createdAt: T0,
  body: '{"type":"invoices.invoice-paid","timestamp":"2026-11-26T09:00:00.000Z","data":{"invoiceId":"inv-1042"}}',
};
const delivery = (id: string, nextAtSeconds: number) => ({
  id, messageId: 'msg_1', endpointId: 'ep_1', owner: 'org-velo', status: 'pending' as const,
  attempt: 0, nextAt: at(nextAtSeconds).toISOString(), createdAt: T0,
});
// hide-end`;

/** An application with the memory record store as its store `main`, all of it hidden. */
const ENTITY_APP_HIDDEN = `// hide-start
const app = await testKit.app({
  classes: [RecordStoreHost],
  setup: () => void MemoryRecordStore.create().attach(), // stands for PostgresRecordStore.create().database('main').attach()
});
// hide-end`;

/**
 * The hidden part of an application that sends: the key ring of `@leyyo/protect` (the secrets of
 * the endpoints are kept protected) and an HTTP client whose receiver answers `status`.
 */
const SENDING_SETUP = (
  status: number,
): string => `    dataProtection.attachMemory('main', { memory: { reason: 'an example' } });
    await keyRing.refresh();
    MemoryHttpClientProvider.create().client({ timeoutMs: 1000 }).handle(() => ({ status: ${String(status)}, headers: {}, body: new Uint8Array() })).attach();`;

/** The imports of that hidden part. */
const SENDING_IMPORTS = `import { RecordStoreHost } from '@leyyo/record'; // hide
import { MemoryRecordStore } from '@leyyo/record/testing'; // hide
import { MemoryHttpClientProvider } from '@leyyo/http/testing'; // hide
import { dataProtection, keyRing } from '@leyyo/protect'; // hide
import { testKit } from '@leyyo/test'; // hide`;

export const WEBHOOK_STORES_SECTIONS: readonly PiiSink[] = [
  {
    id: 'choose',
    level: 'build',
    principles: ['solid-d'],
    label: 'Which store',
    summary:
      "`@leyyo/webhook` keeps everything in a store the application attaches by name (webhooks run on `main`), so nothing is lost on a restart and every delivery is sent by one pod at a time. There are two. `WebhookRecords.create().configure({ store: 'main' }).attach()` of `@leyyo/webhook-records` is the one for an application: it keeps endpoints, messages, deliveries and attempts as system records of `@leyyo/record` on the record store the repositories already use, so webhooks run on every database the record stores run on (PostgreSQL, MySQL, SQL Server, Oracle, MongoDB, Couchbase, Cosmos DB, Firestore, DynamoDB) without a driver of their own. `webhooks.attachMemory()` keeps them in the process: one pod, lost on restart, so it is for tests and scripts, never for a service. Without an attached `main`, the first call that needs it (an endpoint, an emit) makes a memory one: a developer warning in `development` and `test` (`leyyo.webhook.memory`), refused elsewhere (`leyyo.webhook.memory-refused`) unless a reason is given, `memory: { reason }` or `WEBHOOK_MEMORY_REASON`. Pick the records store on the database the service already runs. There is no store on a cache: Redis keeps nothing for sure, and a lost delivery is an event the receiver never hears of. The secret of an endpoint is never kept as the owner was shown it: it is protected by `@leyyo/protect`.",
    examples: [
      {
        id: 'webhook-stores-first',
        title: 'Keep the webhooks in the database the service already has',
        intro:
          'Velo’s billing service keeps its invoices in PostgreSQL through a record store, and the team did not want a Redis just for webhook retries. The records store puts the webhooks in the same database, so a delivery survives any restart and support can read it. Here the memory record store stands for PostgreSQL; the keys of `@leyyo/protect` and a receiver that answers 204 are set up out of sight. After an endpoint, an event and one round of the sender, the records tell what happened.',
        kind: 'run',
        logs: false,
        code: `// src/main.ts
${SENDING_IMPORTS}
import { webhookEndpoints, webhooks } from '@leyyo/webhook';
import { WebhookRecords, type RecordsWebhookStore } from '@leyyo/webhook-records';

// hide-start
const app = await testKit.app({
  classes: [RecordStoreHost],
  config: { PROTECT_MASTER_KEYS: Buffer.alloc(32, 7).toString('base64') },
  setup: async () => {
${SENDING_SETUP(204)}
// hide-end
MemoryRecordStore.create().attach(); // hide
// PostgresRecordStore.create().database('main').attach(); the record store "main" of the repositories
WebhookRecords.create().configure({ store: 'main' }).attach(); // on the record store of the invoices
// hide-start
  },
});
await webhooks.applySchema();
await webhookEndpoints.create({ owner: 'org-velo', url: 'https://hooks.acme.example/in', types: ['invoices.*'] });
await webhooks.emit({ owner: 'org-velo', type: 'invoices.invoice-paid', data: { invoiceId: 'inv-1042' }, key: 'invoice-paid:inv-1042' });
await webhooks.runDue();
// hide-end

// scripts/delivery-report.ts: what support reads after the first round
const store = webhooks.get() as RecordsWebhookStore;
const deliveries = await store.deliveries.collection.find({ isConsistent: true });
out('leyyo_webhook_deliveries', deliveries.map((r) => ({ status: r.value['status'], attempt: r.value['attempt'], lastStatus: r.value['lastStatus'] })));
const attempts = await store.attempts.collection.find({ isConsistent: true });
out('leyyo_webhook_attempts', attempts.map((r) => ({ attempt: r.value['attempt'], status: r.value['status'] })));
await app.stop(); // hide`,
      },
    ],
    nest: 'A table of subscriptions in the service’s own ORM, the calls in BullMQ’s Redis: two stores, and a lost Redis loses the calls.',
  },
  {
    id: 'records',
    level: 'build',
    principles: ['solid-d', 'fail-fast'],
    label: 'What to attach',
    summary:
      "`WebhookRecords.create(name)` starts the setup (`main` when left out, the name webhooks run on), `configure({ store, clockRefreshMs })` (`WebhookRecordsOptions`) names the record store, once (a second call is `leyyo.webhook.records.configured`), and `attach()` builds the store, hands it to `webhooks.attach(name, store)` and gives it back (without `configure` it is `leyyo.webhook.records.not-configured`). `webhooks.get(name?)` answers an attached store, `webhooks.find(name?)` without making one; a taken name is `leyyo.webhook.name-taken`, a name that is not kebab-case `leyyo.webhook.invalid-name`, another name never attached `leyyo.webhook.unknown`. `configure` takes the record store by its name, `main` when left out, never a driver: the application attaches the record store as it does for its repositories (`PostgresRecordStore.create().database('main').attach()`, a MongoDB or a Couchbase one alike), and the webhooks follow. The store's `name`, in the logs and in `started { store }`, is `records:{store}`. `clockRefreshMs` (10 s) is how long the offset to the store's clock is used before it is read again (the clock, below). `open()`, which `WebhookHost` calls when the application gets ready, starts the four collections: it finds the record store and checks that it has what the store needs, claims, expiry and a clock. A record store that is not attached stops the start (`leyyo.record.store.not-found`), and so does one without claims, expiry or a clock, ClickHouse (`leyyo.record.store.no-capability`). These are the developer errors of `@leyyo/record`. Why on the record layer rather than SQL and document code of its own: one claim, one clock and one write order on every database, the same ones the locks and the idempotency keys use, and one package to keep instead of two. The package is experimental (0.1.0): no stability promise yet.",
    examples: [
      {
        id: 'webhook-stores-not-found',
        title: 'A store named after the wrong database stops the start',
        intro:
          'The billing service attaches its record store as `main`, and a developer configured the webhook store for `billing`, the name of the database. The start stops at once with a key that says what is missing, instead of a pod that starts fine and fails on its first emit.',
        kind: 'run',
        logs: false,
        code: `// src/main.ts
import type { DeveloperError } from '@leyyo/core';
import { RecordStoreHost } from '@leyyo/record'; // hide
import { MemoryRecordStore } from '@leyyo/record/testing'; // hide
import { testKit } from '@leyyo/test'; // hide
import { WebhookRecords } from '@leyyo/webhook-records';

${ENTITY_APP_HIDDEN}
try {
  const store = WebhookRecords.create().configure({ store: 'billing' }).attach();
  await store.open(); // what WebhookHost does when the app gets ready
} catch (e) {
  out('error', (e as DeveloperError).code);
}
await app.stop(); // hide`,
      },
    ],
    nest: 'A store per database the service may run on, each written by hand.',
  },
  {
    id: 'tables',
    level: 'scale',
    principles: ['single-source'],
    label: 'Collections and indexes',
    summary:
      "Four collections in the namespace `webhook` of the record layer, named with the prefix `RECORD_TABLE_PREFIX` of `@leyyo/record` (`leyyo_` by default): tables on a SQL database, collections on a document one. `leyyo_webhook_endpoints` (key: the id; index `owner` on owner and createdAt; the secrets protected), `leyyo_webhook_messages` (key: the id; the body exactly as sent), `leyyo_webhook_deliveries` (key: the id; indexes `due` on dueAt for the claim, `owner` and `endpoint` with createdAt and `message` on messageId for the lists, `status` with createdAt) and `leyyo_webhook_attempts` (key `{deliveryId}:{attempt}:{at}`; indexes `delivery` on deliveryId and attempt, `at` on atMs for the pruning). A delivery carries `dueAt`, its `nextAt` in milliseconds, only while it may be claimed (`pending`, `failed`), and nothing once it succeeded or died; while a pod holds it, `claimedBy` (the pod) and `claimUntil` (the end of the lease in milliseconds), which the store gives back to the sender as `claimedUntil`. So the claim needs one condition and one index. The lists of the routes read the record store's collection on the same indexes, since the record layer's `find` takes no offset and gives no count. `store.planSchema()`, or `webhooks.planSchema()` for the attached store, lists what the schema step makes.",
    examples: [
      {
        id: 'webhook-stores-record',
        title: 'Follow one delivery through leyyo_webhook_deliveries',
        intro:
          'Support at Velo asked why a delivery in the table has a number in `dueAt` one minute and nothing the next. Watch one delivery from waiting to claimed to done. It is written straight to the store with fixed times, claimed by `pod-a` and sent; the memory record store stands for PostgreSQL.',
        kind: 'run',
        logs: false,
        code: `// scripts/inspect-delivery.ts: one delivery, by hand, on a scratch database
import { RecordStoreHost } from '@leyyo/record'; // hide
import { MemoryRecordStore } from '@leyyo/record/testing'; // hide
import { testKit } from '@leyyo/test'; // hide
import { WebhookRecords } from '@leyyo/webhook-records';

${RECORDS}
${ENTITY_APP_HIDDEN}
const store = WebhookRecords.create().configure({ store: 'main' }).attach();
await store.applySchema(); // hide
await store.open();
await store.addEndpoint(endpoint); // hide
await store.addMessage(message, [delivery('dlv_1', 0)]); // hide

const row = async () => {
  const value = (await store.deliveries.collection.get('dlv_1'))?.value ?? {};
  return { status: value['status'], dueAt: value['dueAt'], claimedBy: value['claimedBy'], claimUntil: value['claimUntil'] };
};

// waiting: due at once
out('waiting', await row());
await store.claimDue({ now: at(5), limit: 10, owner: 'pod-a', until: at(65) });
// claimed: free again when the lease ends
out('claimed', await row());
await store.finishTry(
  'dlv_1',
  'pod-a',
  { status: 'succeeded', attempt: 1, lastStatus: 200, doneAt: at(6).toISOString() },
  { deliveryId: 'dlv_1', endpointId: 'ep_1', attempt: 1, at: at(6).toISOString(), durationMs: 120, status: 200 },
);
// done: never claimed again
out('done', await row());
await app.stop(); // hide`,
      },
    ],
    nest: 'A migration written by hand for each database the service may run on.',
  },
  {
    id: 'schema',
    level: 'scale',
    principles: ['12f-12', '12f-10'],
    label: 'The schema: one deploy step',
    summary:
      "The collections and their indexes are the schema step `webhook` of `@leyyo/core` (`schemaSteps`), next to `entity`, `delayed`, `lock` and the steps of the other packages that keep data, made the way the delayed jobs make theirs (see the delayed jobs' schema). The record layer adds its own step for the same four collections, `records.webhook.main` (the system records of the entity page), so `leyyo run core.schema` without `--step` runs both and the second finds everything made. At the start: `WebhookHost` makes them before the sender opens its store when `schemaSteps.isOnStart` says so: `WEBHOOK_SCHEMA_ON_START` (`WebhookSchemaConfig`) for webhooks alone, else `SCHEMA_ON_START` of the core, else on when `DEPLOY_ENV` is `development` or `test` and off in `staging` and `production`. So a developer's `npm start` makes them, `DEPLOY_ENV=production` alone starts without making them, `WEBHOOK_SCHEMA_ON_START=true` makes them in production too, and `WEBHOOK_SCHEMA_ON_START=false` (or `SCHEMA_ON_START=false`, for every package) keeps them from being made in development: neither `WebhookHost` nor `open` of the records store makes them then. As a deploy step: a Kubernetes Job or an init container runs `leyyo run core.schema` (`--step records.webhook.main` for this one, `--dry-run` for the plan) with a user allowed to change the schema, before the new version starts. The step is `ensure()` of the record layer: it makes what is missing and leaves what exists, so it may run again and on several pods. `store.applySchema()` does it at once, for a test or a script. A version started before the step does not get far: `open` of the records store starts its four collections, and one whose table or indexes are missing stops it with `leyyo.record.missing-collection` (the system records of the entity page). The memory store has no schema, so nothing is made and no config is read.",
    examples: [
      {
        id: 'webhook-stores-schema-step',
        title: 'In production the deploy Job makes the collections, not the app',
        intro:
          'In production ten pods start at once, and ten pods racing to create the same tables is how a deploy fails at 3 a.m. So the collections are made once, by the Job that runs before the new version: `leyyo run core.schema --step records.webhook.main` runs the step `records.webhook.main` of `schemaSteps` on the store the application attached. Velo’s DBA reads the plan of the dry run first. Why a step and not a migration file: the same step makes the collections of each database the record stores run on, the way that database names them.',
        kind: 'run',
        logs: false,
        code: `// src/main.ts, as the deploy Job starts it
import { schemaSteps } from '@leyyo/core';
import { RecordStoreHost } from '@leyyo/record'; // hide
import { MemoryRecordStore } from '@leyyo/record/testing'; // hide
import { testKit } from '@leyyo/test'; // hide
import { WebhookRecords } from '@leyyo/webhook-records';

// hide-start
const job = await testKit.app({
  classes: [RecordStoreHost],
  config: { DEPLOY_ENV: 'production', DI_RECORDS_MISSING_REASON: 'an example without a build' },
  setup: () => {
    MemoryRecordStore.create().attach(); // stands for PostgresRecordStore.create().database('main').attach()
// hide-end
// started with DEPLOY_ENV=production
WebhookRecords.create().configure({ store: 'main' }).attach();
// hide-start
  },
});
// hide-end

const step = schemaSteps.list().find((s) => s.name === 'records.webhook.main');
// leyyo run core.schema --step records.webhook.main --dry-run
out('plan', await step?.plan());
// leyyo run core.schema --step records.webhook.main
await step?.apply();
await job.stop(); // hide`,
      },
    ],
    nest: 'TypeORM’s `synchronize` or its migrations, run by hand or at start.',
  },
  {
    id: 'order',
    level: 'scale',
    principles: ['retry-backoff'],
    label: 'No transactions: the order that keeps it safe',
    summary:
      "An emit writes a message and one delivery per endpoint, and the records store does it without a transaction, on every database, because most of them (MongoDB, Couchbase, Cosmos DB, Firestore, DynamoDB) have none that spans several records, and one order that is safe everywhere is easier to trust than two code paths. The order: the message first, marked `isWriting`, then its deliveries, then the mark cleared; `findMessage` does not see a marked message. A running sender that claims a delivery whose message it cannot find yet puts it back (5 s) while the delivery is younger than five minutes by its `createdAt` (fixed and generous, not `leaseMs`: the emit may run on a pod with another clock), and kills it with `message-removed` only after that. The message's insert decides between two emits with the same key: the one that lost writes no delivery, so a keyed emit run twice delivers once. The ids of the deliveries derive from the message and the endpoint, so a keyed emit run again after a process stopped halfway finds the mark, writes only the deliveries that are missing and clears it, never a second delivery to an endpoint. An emit without a key that stops halfway leaves a marked message nobody sees; its deliveries die after the five minutes. Why not the other order (the deliveries first, the message last, so a half-written emit dies instead of being sent twice): a running sender claimed a delivery before its message was written and killed it while `emit` answered success, and a delivery of the emit that lost the key’s race could leave with the winner’s message. The write of a try changes the delivery first and adds its attempt after; an attempt lost in between is only missing from the log. Every other change (an endpoint's update, a postpone, a try) is a write at the revision it read: of many writers one wins, and one that lost a race reads again, five times at most.",
    examples: [
      {
        id: 'webhook-stores-keyed',
        title: 'The same paid invoice, emitted by two pods at once',
        intro:
          'A payment provider told two pods of the billing service about the same paid invoice within a millisecond, and each emitted it with the key of the invoice. Without a transaction to lean on, the message’s insert decides: one emit adds the message and its deliveries, the other is told it was kept and writes nothing. The partner has two endpoints and gets one call on each. The memory record store stands for MongoDB; the key ring is set up out of sight.',
        kind: 'run',
        logs: false,
        code: `// src/invoices/invoice-paid.handler.ts
${SENDING_IMPORTS}
import { webhookEndpoints, webhooks } from '@leyyo/webhook';
import { WebhookRecords } from '@leyyo/webhook-records'; // hide

// hide-start
const app = await testKit.app({
  classes: [RecordStoreHost],
  config: { PROTECT_MASTER_KEYS: Buffer.alloc(32, 7).toString('base64') },
  setup: async () => {
${SENDING_SETUP(204)}
    MemoryRecordStore.create().attach();
    WebhookRecords.create().configure({ store: 'main' }).attach();
  },
});
await webhooks.applySchema();
await webhookEndpoints.create({ owner: 'org-velo', url: 'https://hooks.acme.example/books', types: ['invoices.*'] });
await webhookEndpoints.create({ owner: 'org-velo', url: 'https://hooks.acme.example/audit', types: ['*'] });
// hide-end
const paid = (invoiceId: string) =>
  webhooks.emit({ owner: 'org-velo', type: 'invoices.invoice-paid', data: { invoiceId }, key: \`invoice-paid:\${invoiceId}\` });

// pod-a and pod-b, at the same moment
const [a, b] = await Promise.all([paid('inv-1042'), paid('inv-1042')]);
out('outcomes', [a.outcome, b.outcome].sort());
const listed = await webhooks.listDeliveries({ messageId: a.messageId });
out('deliveries', listed.pagination.total);
await app.stop(); // hide`,
      },
    ],
    nest: 'A transaction where the database has one, and on MongoDB or DynamoDB a careful order written by each team, or none.',
  },
  {
    id: 'claims',
    level: 'scale',
    principles: ['fail-fast'],
    label: 'Claims and tries',
    summary:
      "What the store does so the sender can run on many pods. `addMessage(message, deliveries)` writes a message with its deliveries in the order above and answers `kept`, writing nothing, when the id is taken. `claimDue({ now, limit, owner, until })` (`ClaimDueOptions`) is the claim of the record layer at the round's time: it takes the due deliveries (`dueAt` at or before `now`, no claim that holds) for one pod, the earliest first, atomically, and gives them claimed until `until`; `FOR UPDATE SKIP LOCKED` where the database has it (PostgreSQL), else by revision, so two pods that claim at once never hold the same delivery. `postpone(id, owner, nextAt)` puts a claimed delivery back untried; it is due again at `nextAt`. `finishTry(id, owner, update, attempt)` writes the try (`DeliveryUpdate`: `status`, `attempt`, `nextAt`, `lastStatus`, `lastError`, `doneAt`) at the revision it read, only while `owner` holds the claim, and then adds the attempt: a pod whose claim ran out and was taken by another writes nothing and gets `false` (the sender logs it). A claim that ran out is due again, so a pod that died holds its deliveries only until `leaseMs` passes. `pruneAttempts(before)` is the layer's `expire` on `atMs`: one `DELETE` where the database has it, else a sweep by revision; the attempts declare no TTL, so none reads as missing before the sender prunes it after `attemptTtlMs` (7 days).",
    examples: [
      {
        id: 'webhook-stores-claims',
        title: 'Two pods, one delivery, sent once',
        intro:
          'Velo runs the billing service on three pods, and every pod runs the sender. Why claims, not a single sender pod: no pod is special, so a pod that dies loses nothing; whatever it claimed is free again when its lease (`leaseMs`) ends. This is what the sender does inside each round, and you never call it yourself unless you write a store. One message with three deliveries, two of them due, is written straight to the store with fixed ids and times; `pod-a` and `pod-b` stand for two pods. Then `pod-b`, which never held `dlv_1`, tries to write a try of it: the write is refused, so a pod whose lease ran out can’t overwrite the try of the pod that took over.',
        kind: 'run',
        logs: false,
        code: `// scripts/inspect-claims.ts: the sender's round, by hand, on a scratch database
import { RecordStoreHost } from '@leyyo/record'; // hide
import { MemoryRecordStore } from '@leyyo/record/testing'; // hide
import { testKit } from '@leyyo/test'; // hide
import { WebhookRecords } from '@leyyo/webhook-records';

${RECORDS}
${ENTITY_APP_HIDDEN}
const store = WebhookRecords.create().configure({ store: 'main' }).attach();
await store.applySchema(); // hide
await store.open();
await store.addEndpoint(endpoint); // hide
await store.addMessage(message, [delivery('dlv_1', 0), delivery('dlv_2', 0), delivery('dlv_3', 60)]); // hide

// Both pods' rounds at the same second, each holding what it claimed for a minute
const lease = { now: at(5), limit: 10, until: at(65) };
const claimedByA = await store.claimDue({ ...lease, owner: 'pod-a' });
const claimedByB = await store.claimDue({ ...lease, owner: 'pod-b' });
out('pod-a', claimedByA.map((d) => d.id));
out('pod-b', claimedByB.map((d) => d.id));

// pod-a sent dlv_1; only the holder of the claim may write the try
const sent = { status: 'succeeded' as const, attempt: 1, lastStatus: 200, doneAt: at(6).toISOString() };
const attempt = { deliveryId: 'dlv_1', endpointId: 'ep_1', attempt: 1, at: at(6).toISOString(), durationMs: 120, status: 200 };
out('written by pod-b', await store.finishTry('dlv_1', 'pod-b', sent, attempt));
out('written by pod-a', await store.finishTry('dlv_1', 'pod-a', sent, attempt));
await app.stop(); // hide`,
      },
    ],
    nest: 'A `SELECT ... FOR UPDATE` in a transaction per worker, or a lock in Redis.',
  },
  {
    id: 'clock',
    level: 'scale',
    principles: ['timeouts'],
    label: 'The store’s clock',
    summary:
      "A round of the sender compares due times and leases with a clock, and pods' clocks differ. So a round without a time of its own (`runDue()`, `tick()`, the timer of `WebhookHost`) runs at the store's clock, `WebhookStore.now()`, an optional method of the contract; a store without it runs at the process clock. The records store's `now()` is the record layer's: the database's own time on PostgreSQL, MySQL, SQL Server and Oracle, `localTime` of MongoDB, `NOW_MILLIS()` of Couchbase, `GetCurrentTimestamp()` of Cosmos DB, the server time of a write on Firestore, the same clock the locks use. The round hands that time to the store (`now` and `until` of `claimDue`, the cutoff of `pruneAttempts`), so the due times, the leases and the cutoff of the attempts are compared with one clock on every pod. It reads that clock at most every `clockRefreshMs` (10 s) and adds the offset to the pod's clock in between, so a round costs no extra round trip for the time; `clockRefreshMs: 0` reads it every time. DynamoDB has no server time to read: there the clock is the pod's, so the pods need synchronized clocks (NTP, as on AWS). A round given a time (`runDue(at)`, `tick({ at })`) runs at that time, as tests do. The time an emit writes (`createdAt`, the first `nextAt`) is the pod's, which is why the wait for a message that is not written yet counts five minutes, not a lease.",
    examples: [
      {
        id: 'webhook-stores-clock',
        title: 'A pod whose clock runs ahead does not retry early',
        intro:
          'Acme’s server answered 500 to the first try, so the retry is due 5 seconds later by Svix’s schedule. Then the round of `pod-b` runs, a pod whose clock runs 30 seconds ahead of PostgreSQL’s. By its own clock the retry would be 25 seconds overdue and Acme would get a second call at once; the round runs at the store’s clock and leaves it for later. The memory record store stands for PostgreSQL, with the clock of the database out of sight, and the 30 seconds are set by hand.',
        kind: 'run',
        logs: false,
        code: `// src/main.ts: WebhookRecords.create().configure({ store: 'main' }).attach();
${SENDING_IMPORTS}
import { webhookEndpoints, webhooks } from '@leyyo/webhook';
import { WebhookRecords } from '@leyyo/webhook-records'; // hide

// hide-start
const podClock = Date.now;
const app = await testKit.app({
  classes: [RecordStoreHost],
  config: { PROTECT_MASTER_KEYS: Buffer.alloc(32, 7).toString('base64') },
  settings: { 'leyyo.webhook.WebhookSettings': { jitter: 0 } },
  setup: async () => {
${SENDING_SETUP(500)}
    MemoryRecordStore.create().clock(() => podClock()).attach();
    WebhookRecords.create().configure({ store: 'main', clockRefreshMs: 0 }).attach();
  },
});
await webhooks.applySchema();
await webhookEndpoints.create({ owner: 'org-velo', url: 'https://hooks.acme.example/in', types: ['invoices.*'] });
await webhooks.emit({ owner: 'org-velo', type: 'invoices.invoice-paid', data: { invoiceId: 'inv-1042' } });
// hide-end
// pod-a's round: Acme answers 500, the retry is due 5 s later
out('pod-a', await webhooks.tick());

Date.now = () => podClock() + 30_000; // hide
// pod-b's round, its clock 30 s ahead
out('pod-b', await webhooks.tick());
Date.now = podClock; // hide
await app.stop(); // hide`,
      },
    ],
    nest: 'Each worker compares due times with its own clock.',
  },
  {
    id: 'testing',
    level: 'build',
    principles: ['fail-fast'],
    label: 'Testing',
    summary:
      "Two ways to keep the webhooks in a test, both without a database. `webhooks.attachMemory()` is the quick one for the tests of a service: what it emits, what a receiver answered, a retry, a pause; the page of sending webhooks shows it with the memory receiver. Where the test should run the same code as production, give it the records store on `MemoryRecordStore` of `@leyyo/record/testing`: the claims, the write order and the store's clock are the record layer's, and `.clock(fn)` of the memory record store moves the store's clock by hand. The store's collections are made with `store.applySchema()`. Between tests, `recordStores.$testReset()` forgets the record stores and `testResets.$testRun()` of `@leyyo/core` the stores of `webhooks`, so each test attaches its own. The records store runs the shared suite of the stores on the memory record store always, and on PostgreSQL, MySQL, MongoDB and Couchbase when their keys are set (`SQL_POSTGRES_*`, `SQL_MYSQL_*`, `DOCUMENT_MONGODB_*`, `DOCUMENT_COUCHBASE_*`), each in a schema, database or scope of its own.",
    examples: [
      {
        id: 'webhook-stores-test',
        title: 'The records store in a test, on the memory record store',
        intro:
          'Velo’s billing tests check that an invoice paid twice reaches the partner once, and the team wanted the claim and the write order of production in that test, not those of a map in memory.',
        kind: 'code',
        code: `// test/invoice-webhooks.test.ts
import { beforeEach } from 'vitest';
import { testResets } from '@leyyo/core';
import { recordStores } from '@leyyo/record';
import { MemoryRecordStore } from '@leyyo/record/testing';
import { WebhookRecords } from '@leyyo/webhook-records';

beforeEach(async () => {
  await testResets.$testRun();
  recordStores.$testReset();
  await MemoryRecordStore.create('main').attach().connect();
  const store = WebhookRecords.create().configure({ store: 'main' }).attach();
  await store.applySchema();
});`,
        result:
          'Every test runs on an empty record store `main`, with the claims, the clock and the write order the service has in production.',
      },
    ],
    nest: 'A mocked repository, or a test database the whole suite shares.',
  },
  {
    id: 'own-store',
    level: 'extend',
    principles: ['solid-l', 'dry'],
    label: 'A store of your own',
    summary:
      'A store on a database the record stores already reach needs none of this: the records store is such a store, a few calls on the system records of `@leyyo/record`. For anything else a store is a `WebhookStore`, attached with `webhooks.attach(name, store)`: `name` (for logs), `open()` (resolve and check what it is plugged into, called once before the first use; a failed open is tried again by the next call), optional `now()` (the store’s clock, above), optional `planSchema()` and `applySchema()` (the step `webhook`), `addEndpoint`, `findEndpoint`, `updateEndpoint(id, patch)` (`EndpointPatch`: a field left out stays, `null` clears it; gives the endpoint as written, `undefined` when gone), `removeEndpoint` (its deliveries stay), `listEndpoints(owner, page)` (the oldest first, then by id), `endpointsOf(owner)` (those not disabled: where a new message goes), `addMessage`, `findMessage`, `addDelivery` (a replay), `findDelivery`, `claimDue`, `postpone`, `finishTry`, `listDeliveries(filter, page)` (`DeliveryFilter`, the latest created first, then by id), `listAttempts` and `pruneAttempts(before)`. A page is a `PageRequest` (`limit`, `offset`) and the answer a `StorePage` (`items`, `total`). Records are `WebhookEndpointRecord` (the endpoint with `secret`, `previousSecret` and `previousUntil`, protected), `WebhookMessageRecord`, `WebhookDeliveryRecord` (with `claimedBy` and `claimedUntil`) and `WebhookAttemptRecord`. A method that changes a record is atomic for it, across pods; a store without transactions writes a message in the order above. The shared suite proves it: `webhookStoreSuite(name, create)` of `@leyyo/webhook-testing` (it loads Vitest) runs the contract against a new store per test, as the records store does in its own tests.',
    examples: [
      {
        id: 'webhook-stores-suite',
        title: 'The shared suite on a store of your own',
        intro:
          'Velo’s platform team wanted the webhooks in their Cassandra cluster, which no record store covers. They wrote a store of their own and ran the same suite the records store passes; one line runs the whole contract, on a fresh database per test.',
        kind: 'code',
        code: `// test/table-store.test.ts of a package with its own store
import { webhookStoreSuite } from '@leyyo/webhook-testing';
import { tableWebhookStore } from '../src/table-store';

webhookStoreSuite('table', async () => {
  const store = tableWebhookStore(await freshDatabase());
  await store.open();
  return store;
});`,
        result:
          'The suite adds the tests of the contract under `webhook store: table`: endpoints and their lists, a key used twice, claims of two owners, a lost claim, postpones, tries, filters and pruning.',
      },
    ],
    nest: 'No contract to implement: each project’s storage is its own.',
  },
];

/** The exported names of the store and the store contract of `@leyyo/webhook`. */
export const WEBHOOK_STORES_MEMBERS: readonly { name: string; does: string }[] = [
  {
    name: 'WebhookRecords',
    does: '`@leyyo/webhook-records`: the setup of the store on a record store: `create(name?)`, `configure(options)` with `WebhookRecordsOptions` (`store`, `main` when left out, and `clockRefreshMs`), `attach()`, which gives the store; its `name` is `records:{store}`',
  },
  {
    name: 'RecordsWebhookStore',
    does: 'the store with its four collections (`endpoints`, `messages`, `deliveries`, `attempts`, each a `RecordCollection`), `planSchema()`, `applySchema()` and `now()`',
  },
  {
    name: 'WEBHOOK_RECORDS_NAMESPACE',
    does: '`webhook`: the namespace of the collections, `{prefix}webhook_*`',
  },
  {
    name: 'memoryWebhookStore',
    does: '`@leyyo/webhook/testing`: the memory store, for the shared suite; `webhooks.attachMemory()` attaches one',
  },
  { name: 'WebhookStore', does: 'the contract of a store (the section above)' },
  {
    name: 'WebhookEndpointRecord',
    does: 'an endpoint as a store keeps it, with its protected secrets',
  },
  { name: 'WebhookMessageRecord', does: 'a message as a store keeps it' },
  { name: 'WebhookDeliveryRecord', does: 'a delivery with `claimedBy` and `claimedUntil`' },
  { name: 'WebhookAttemptRecord', does: 'an attempt as a store keeps it' },
  { name: 'EndpointPatch', does: 'what `updateEndpoint` writes; `null` clears a field' },
  { name: 'DeliveryUpdate', does: 'what a try leaves on its delivery' },
  { name: 'DeliveryFilter', does: '`owner`, `endpointId`, `messageId`, `status`' },
  { name: 'ClaimDueOptions', does: 'what `claimDue` takes: `now`, `limit`, `owner`, `until`' },
  { name: 'PageRequest', does: '`limit`, `offset`' },
  { name: 'StorePage', does: '`items`, `total`' },
  { name: 'WebhookSchemaConfig', does: '`WEBHOOK_SCHEMA_ON_START`' },
  {
    name: 'webhookStoreSuite',
    does: '`@leyyo/webhook-testing`: the tests every store passes; loads Vitest',
  },
];

/** The collections of the records store: key and indexes. */
export const WEBHOOK_COLLECTION_ROWS: readonly {
  collection: string;
  key: string;
  indexes: string;
}[] = [
  {
    collection: 'leyyo_webhook_endpoints',
    key: 'the id',
    indexes: '`owner` (owner, createdAt)',
  },
  { collection: 'leyyo_webhook_messages', key: 'the id', indexes: 'none' },
  {
    collection: 'leyyo_webhook_deliveries',
    key: 'the id',
    indexes:
      '`due` (dueAt); `owner`, `endpoint` (… createdAt); `message` (messageId); `status` (status, createdAt)',
  },
  {
    collection: 'leyyo_webhook_attempts',
    key: '`{deliveryId}:{attempt}:{at}`',
    indexes: '`delivery` (deliveryId, attempt); `at` (atMs)',
  },
];
