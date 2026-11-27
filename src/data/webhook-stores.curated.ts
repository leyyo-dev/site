/**
 * The webhook stores page (`/webhook-stores/`): `@leyyo/webhook-sql` and `@leyyo/webhook-document`
 * of leyyo/webhook-mono, where `@leyyo/webhook` keeps endpoints, messages, deliveries and attempts.
 * Which store; the SQL store on nine databases, their times and claims; the tables and indexes; the
 * schema step `webhook`; how a claim and a try are written; the document store with its prefix,
 * `availableAt` and CAS; a store of your own and the shared suite.
 *
 * The examples run in memory: SQLite in memory for the SQL store, `DocumentMemory` of
 * `@leyyo/document/testing` for the document store. Where a store is shown on its own its records
 * are written with fixed ids and times (hidden on the page), so the outputs are the same on every
 * run. The page draws them `natural` (`src/components/natural.ts`), one scenario each. Each example
 * runs in a process of its own (`isolate`).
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

/** An application with SQLite in memory as its connection `main`. */
const SQLITE_APP = `// hide-start
const app = await testKit.app({
  classes: [SqlHost],
  setup: () => {
// hide-end
SqlSqlite.create().configure({ file: ':memory:' }).attach(); // the connection 'main'
// hide-start
  },
});
// hide-end`;

/** The same application, all of it hidden: for an example that shows only what runs on it. */
const SQLITE_APP_HIDDEN = SQLITE_APP.replace(
  "SqlSqlite.create().configure({ file: ':memory:' }).attach(); // the connection 'main'",
  "SqlSqlite.create().configure({ file: ':memory:' }).attach(); // hide",
);

export const WEBHOOK_STORES_SECTIONS: readonly PiiSink[] = [
  {
    id: 'choose',
    level: 'build',
    principles: ['solid-d'],
    label: 'Which store',
    summary:
      "`@leyyo/webhook` keeps everything in one store the application attaches once, `webhooks.use(store)`, so nothing is lost on a restart and every delivery is sent by one pod at a time. The stores build on the base package of their kind, never on a driver, and take the connection the application already has, by its name, a DI token or the object itself: `sqlWebhookStore('main')` of `@leyyo/webhook-sql` on a connection of `@leyyo/sql` (`SqlRef`), `documentWebhookStore('main')` of `@leyyo/webhook-document` on a store of `@leyyo/document` (`DocumentRef`). Pick the database the service already runs. There is no store on a cache: Redis keeps nothing for sure, and a lost delivery is an event the receiver never hears of. The memory store of `@leyyo/webhook/testing` is for tests only. The secret in `webhook_endpoints` is never the one the owner was shown: it is protected by `@leyyo/protect`.",
    examples: [
      {
        id: 'webhook-stores-sqlite',
        title: 'Keep the webhooks in the database the service already has',
        intro:
          'Velo’s billing service already has a SQL database, and the team did not want a Redis just for webhook retries. The SQL store keeps endpoints, messages, deliveries and attempts as four tables there, so a delivery survives any restart and support can query it. Here SQLite in memory stands for that database; the keys of `@leyyo/protect` and a receiver that answers 204 are set up out of sight. After an endpoint, an event and one round of the sender, the rows tell what happened.',
        kind: 'run',
        logs: false,
        code: `// src/main.ts
import { MemoryHttpClientProvider } from '@leyyo/http/testing'; // hide
import { dataProtection, keyRing } from '@leyyo/protect'; // hide
import { MemoryKeyStore } from '@leyyo/protect/testing'; // hide
import { SqlHost } from '@leyyo/sql'; // hide
import { sqls } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test'; // hide
import { webhookEndpoints, webhooks } from '@leyyo/webhook';
import { sqlWebhookStore } from '@leyyo/webhook-sql';

// hide-start
const app = await testKit.app({
  classes: [SqlHost],
  config: { PROTECT_MASTER_KEYS: Buffer.alloc(32, 7).toString('base64') },
  setup: async () => {
    dataProtection.configure({ store: new MemoryKeyStore() });
    await keyRing.refresh();
    MemoryHttpClientProvider.create().client({ timeoutMs: 1000 }).handle(() => ({ status: 204, headers: {}, body: new Uint8Array() })).attach();
// hide-end
SqlSqlite.create().configure({ file: ':memory:' }).attach(); // the connection 'main'
webhooks.use(sqlWebhookStore('main', { shouldCreateTables: true })); // tables made here: a laptop only
// hide-start
  },
});
await webhookEndpoints.create({ owner: 'org-velo', url: 'https://hooks.acme.example/in', types: ['invoices.*'] });
await webhooks.emit({ owner: 'org-velo', type: 'invoices.invoice-paid', data: { invoiceId: 'inv-1042' }, key: 'invoice-paid:inv-1042' });
await webhooks.runDue(new Date());
// hide-end

// scripts/delivery-report.ts: what support reads after the first round
const db = sqls.get();
const deliveries = (await db.execute('SELECT status, attempt, last_status, claimed_by FROM webhook_deliveries')).rows;
out('deliveries', deliveries);
const attempts = (await db.execute('SELECT attempt, status, error FROM webhook_attempts')).rows;
out('attempts', attempts);
await app.stop(); // hide`,
      },
    ],
    nest: 'A table of subscriptions in the service’s own ORM, the calls in BullMQ’s Redis: two stores, and a lost Redis loses the calls.',
  },
  {
    id: 'sql',
    level: 'scale',
    principles: ['solid-o'],
    label: 'The SQL store on nine databases',
    summary:
      "`sqlWebhookStore(ref, { shouldCreateTables })` (`SqlWebhookStoreOptions`) writes its own SQL for each database a connection of `@leyyo/sql` can be, by the connection's `tech`; another one stops the start (`leyyo.webhook.sql.unsupported-database`), a name that is not in `sqls` is `leyyo.webhook.sql.not-found`, a token that gives no SQL connection `leyyo.webhook.sql.wrong-kind`, and a store used before it opened `leyyo.webhook.sql.not-open`. A connection without the tables stops the open (`leyyo.webhook.sql.missing-table`); with `shouldCreateTables` the open makes them. The table below gives each database's times and claim. Times as epoch milliseconds on MySQL, TiDB, SQL Server and Oracle are the same moment whatever the zone of the server or the session; SQLite keeps ISO 8601 text, which compares as text. PostgreSQL and its kin claim in one statement with `FOR UPDATE SKIP LOCKED`, so pods that claim at once take different deliveries instead of waiting, and SQLite in one statement since it has one writer; the others claim in three steps: the due ids, a conditional mark of them, and the rows this pod marked, so each row still goes to one pod and the others get fewer. A message and its deliveries are one transaction; a message id used again (a key) is the database's duplicate key, and the store answers `kept` and writes nothing; Spanner uses `INSERT OR IGNORE` instead, since it answers a failing statement slowly and its client tries it again. Spanner also keeps the nullable HTTP statuses (`last_status`, `status`) as text: its client sends a null as a STRING, which an INT64 column refuses. Oracle keeps the body and the head of an answer in a CLOB (read whole), the other texts in `VARCHAR2(4000)`; MySQL keeps them in `MEDIUMTEXT`, SQL Server in `NVARCHAR(MAX)`, and ids are `VARCHAR(191)` on MySQL so they fit an index. The write of a try (the delivery's new state and its attempt) is one transaction too, and only the pod that holds the claim writes it. The shared suite of the stores runs on SQLite in memory always and on the eight others when their containers are set.",
    examples: [
      {
        id: 'webhook-stores-errors',
        title: 'The first deploy to a fresh database stops at the start',
        intro:
          'The first production deploy of the billing service ran before anyone ran the schema step, and the database had no webhook tables. The store refuses to open and the start stops, with a key that says what is missing, instead of a pod that starts fine and fails on its first emit.',
        kind: 'run',
        logs: false,
        code: `// src/main.ts
import type { DeveloperError } from '@leyyo/core';
import { SqlHost } from '@leyyo/sql'; // hide
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test'; // hide
import { sqlWebhookStore } from '@leyyo/webhook-sql';

${SQLITE_APP}

try {
  await sqlWebhookStore('main').open(); // what WebhookHost does when the app gets ready
} catch (e) {
  out('error', (e as DeveloperError).code);
}
await app.stop(); // hide`,
      },
    ],
    nest: 'TypeORM entities for the subscriptions; the claim of a row by one worker is written by hand, often without `SKIP LOCKED`.',
  },
  {
    id: 'tables',
    level: 'scale',
    principles: ['single-source'],
    label: 'Tables and indexes',
    summary:
      "Four tables: `webhook_endpoints` (key `id`; `types` as JSON text, the secrets protected), `webhook_messages` (key `id`; the type in `event_type`, the key in `msg_key`, `body` exactly as sent), `webhook_deliveries` (key `id`; a message on its way to an endpoint, with `claimed_by` and `claimed_until`) and `webhook_attempts` (key `delivery_id`, `attempt`, `attempted_at`; removed after `attemptTtlMs`). The indexes: `ix_webhook_endpoints_owner` (owner, created_at, id) for the lists of an owner, `ix_webhook_deliveries_due` (next_at, id) for the claim, `ix_webhook_deliveries_owner`, `ix_webhook_deliveries_endpoint` and `ix_webhook_deliveries_message` for the lists, `ix_webhook_attempts_at` for the pruning. MySQL and TiDB declare them inside the table, SQL Server guards each with `sys.indexes`, the others use `IF NOT EXISTS`, and Spanner puts the primary key after the columns. `store.planSchema()`, or `webhooks.planSchema()` for the attached store, gives the statements of the connection's database.",
    examples: [
      {
        id: 'webhook-stores-plan',
        title: 'Show the DBA what the schema step will run',
        intro:
          'Velo’s DBA reviews every statement that touches production before the first deploy. `planSchema()` gives what the step would run on this connection, in its dialect, without running it.',
        kind: 'run',
        logs: false,
        code: `// scripts/print-webhook-schema.ts
import { SqlHost } from '@leyyo/sql'; // hide
import { SqlSqlite } from '@leyyo/sql-sqlite'; // hide
import { testKit } from '@leyyo/test'; // hide
import { sqlWebhookStore } from '@leyyo/webhook-sql';

${SQLITE_APP_HIDDEN}
const plan = await sqlWebhookStore('main').planSchema();
out('plan', plan);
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
      "The tables or collections and their indexes are the schema step `webhook` of `@leyyo/core` (`schemaSteps`), next to `entity`, `delayed` and the steps of the other packages that keep data, made the way the delayed jobs make theirs (see the delayed jobs' schema). At the start: `WebhookHost` makes them before the sender opens its store when `schemaSteps.isOnStart` says so: `WEBHOOK_SCHEMA_ON_START` (`WebhookSchemaConfig`) for webhooks alone, else `SCHEMA_ON_START` of the core, else on when `DEPLOY_ENV` is `development` or `test` and off in `staging` and `production`. So `DEPLOY_ENV=production` alone starts without making them (and stops at `leyyo.webhook.sql.missing-table` when they are not there), `WEBHOOK_SCHEMA_ON_START=true` makes them in production too, and `SCHEMA_ON_START=false` keeps them from being made in development. As a deploy step: a Kubernetes Job or an init container runs `leyyo run core.schema` (`--step webhook` for this one, `--dry-run` for the plan) with a user allowed to change the schema, before the new version starts. Making them again changes nothing. `shouldCreateTables` / `shouldCreateCollections` make them whenever the store opens, in any environment: for tests and small services. The memory store has no schema, so nothing is made and no config is read.",
    examples: [
      {
        id: 'webhook-stores-schema',
        title: 'Tables on a developer’s laptop, without a migration',
        intro:
          'A new developer cloned the billing service and expected `npm start` to just work. With `DEPLOY_ENV=development` the start makes the webhook tables itself; in production it never does (next example). `WebhookHost` starts with the application (its timer off here), and an HTTP client for the sender is set up out of sight.',
        kind: 'run',
        logs: false,
        code: `// src/main.ts
import { MemoryHttpClientProvider } from '@leyyo/http/testing'; // hide
import { SqlHost } from '@leyyo/sql'; // hide
import { sqls } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test'; // hide
import { WebhookHost } from '@leyyo/webhook'; // hide
import { webhooks } from '@leyyo/webhook';
import { sqlWebhookStore } from '@leyyo/webhook-sql';

// hide-start
const app = await testKit.app({
  classes: [SqlHost, WebhookHost],
  config: { DEPLOY_ENV: 'development' },
  settings: { 'leyyo.webhook.WebhookSettings': { isTimed: false } },
  setup: () => {
    MemoryHttpClientProvider.create().client({ timeoutMs: 1000 }).handle(() => ({ status: 200, headers: {}, body: new Uint8Array() })).attach();
// hide-end
// started with DEPLOY_ENV=development
SqlSqlite.create().configure({ file: ':memory:' }).attach();
webhooks.use(sqlWebhookStore('main')); // no shouldCreateTables: the environment decides
// hide-start
  },
});
// hide-end

// after the start, the tables are there
const tables = (await sqls.get().execute("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")).rows.map((r) => r['name']);
out('tables', tables);
await app.stop(); // hide`,
      },
      {
        id: 'webhook-stores-schema-step',
        title: 'In production the deploy Job makes the tables, not the app',
        intro:
          'In production ten pods start at once, and ten pods racing to create the same tables is how a deploy fails at 3 a.m. So the tables are made once, by the Job that runs before the new version: `leyyo run core.schema --step webhook` runs the step `webhook` of `schemaSteps` on the store the application attached. Why a step and not a migration file: the same step plans and applies the tables of each of the nine databases, in its own dialect.',
        kind: 'run',
        logs: false,
        code: `// src/main.ts, as the deploy Job starts it
import { schemaSteps } from '@leyyo/core';
import { SqlHost } from '@leyyo/sql'; // hide
import { sqls } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test'; // hide
import { webhooks } from '@leyyo/webhook';
import { sqlWebhookStore } from '@leyyo/webhook-sql';

// hide-start
const job = await testKit.app({
  classes: [SqlHost],
  config: { DEPLOY_ENV: 'production' },
  setup: () => {
// hide-end
// started with DEPLOY_ENV=production
SqlSqlite.create().configure({ file: ':memory:' }).attach();
webhooks.use(sqlWebhookStore('main'));
// hide-start
  },
});
// hide-end

// what \`leyyo run core.schema --step webhook\` runs
const step = schemaSteps.list().find((s) => s.name === 'webhook');
await step?.apply();

const tables = (await sqls.get().execute("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")).rows.map((r) => r['name']);
out('tables', tables);
await job.stop(); // hide`,
      },
    ],
    nest: 'TypeORM’s `synchronize` or its migrations, run by hand or at start.',
  },
  {
    id: 'claims',
    level: 'scale',
    principles: ['fail-fast'],
    label: 'Claims and tries, store by store',
    summary:
      "What every store does, the same way, so the sender can run on many pods. `addMessage(message, deliveries)` writes a message with its deliveries and answers `kept`, writing nothing, when the id is taken. `claimDue({ now, limit, owner, until })` (`ClaimDueOptions`) takes the due deliveries (`pending` or `failed`, `nextAt` at or before `now`, no claim that holds) for one pod, the oldest `nextAt` first, and gives them claimed until `until`; a delivery another pod holds is not due, so a second pod that claims at once gets none of them. `postpone(id, owner, nextAt)` puts a claimed delivery back untried; it is due again at `nextAt`. `finishTry(id, owner, update, attempt)` writes the try (`DeliveryUpdate`: `status`, `attempt`, `nextAt`, `lastStatus`, `lastError`, `doneAt`) and its attempt, and frees the claim, only while `owner` holds it: a pod whose claim ran out and was taken by another writes nothing and gets `false` (the sender logs it). A claim that ran out is due again, so a pod that died holds its deliveries only until `leaseMs` passes. Both stores work on the pods' clocks: keep them in sync (NTP).",
    examples: [
      {
        id: 'webhook-stores-claims',
        title: 'Two pods, one delivery, sent once',
        intro:
          'Velo runs the billing service on three pods, and every pod runs the sender. Why claims, not a single sender pod: no pod is special, so a pod that dies loses nothing; whatever it claimed is free again when its lease (`leaseMs`) ends. This is what the sender does inside each round, and you never call it yourself unless you write a store. One message with three deliveries, two of them due, is written straight to the store with fixed ids and times; `pod-a` and `pod-b` stand for two pods. Then `pod-b`, which never held `dlv_1`, tries to write a try of it: the write is refused, so a pod whose lease ran out can’t overwrite the try of the pod that took over.',
        kind: 'run',
        logs: false,
        code: `// scripts/inspect-claims.ts: the sender's round, by hand, on a scratch database
import { SqlHost } from '@leyyo/sql'; // hide
import { SqlSqlite } from '@leyyo/sql-sqlite'; // hide
import { testKit } from '@leyyo/test'; // hide
import { sqlWebhookStore } from '@leyyo/webhook-sql';

${RECORDS}
${SQLITE_APP_HIDDEN}
const store = sqlWebhookStore('main', { shouldCreateTables: true });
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
    id: 'document',
    level: 'scale',
    principles: ['solid-o'],
    label: 'The document store',
    summary:
      "`documentWebhookStore(ref, { prefix, shouldCreateCollections })` (`DocumentWebhookStoreOptions`) keeps one document per endpoint, message, delivery and attempt in four collections of any store of `@leyyo/document` (Couchbase, MongoDB, Cosmos DB, DynamoDB, Firestore): `{prefix}_endpoints`, `{prefix}_messages`, `{prefix}_deliveries` and `{prefix}_attempts`, the prefix `webhook` by default; an attempt's key is `{deliveryId}:{attempt}:{at}` (`dlv_1:1:2026-11-26T09:00:06.000Z`). The indexes: owner and createdAt of the endpoints; `availableAt`, owner and createdAt, endpointId and createdAt, and messageId of the deliveries; deliveryId and at of the attempts (`planSchema()` lists them). A delivery carries `availableAt`: its `nextAt` while it waits, the end of its claim while it is claimed, nothing once it succeeded or died, so one condition (`availableAt <= now`) and one index find the due ones, with no OR. Every change of a delivery or an endpoint reads the document and replaces it guarded by its CAS; a write that lost a race reads again, up to 5 times (then the `DocumentChangedError` is thrown). `claimDue` claims each due delivery the same way, so two pods never take the same delivery, but a delivery whose CAS was lost to another pod is skipped, not read again: it is that pod's. The claim then reads again from the top, leaving out the ids it already tried, to fill its batch, at most 3 reads, so a round under contention still gets up to `batchSize` deliveries (0.1.3; in 0.1.2 a lost delivery whose lease moved it out of the query also skipped the next due one, and before 0.1.2 every lost delivery left the batch one short). A message is written after its deliveries: its insert decides, and a message id used again answers `kept`. When another emit with the key won, the deliveries written here are removed again; when the process stops in between, they find no message and die (`message-removed`) instead of being sent twice. The write of a try changes the delivery first and adds its attempt after; an attempt lost in between is only missing from the log. The errors of a reference are `leyyo.webhook.document.not-found`, `leyyo.webhook.document.wrong-kind` and `leyyo.webhook.document.not-open`. The shared suite runs on the memory store of `@leyyo/document` always, and on MongoDB, Couchbase, Firestore, DynamoDB and the Cosmos DB emulator when their variables are set. On Cosmos DB every collection lives in the store's one container, and a real account (not the emulator) serves a sort on two keys (the lists by owner or endpoint and `createdAt`) only from a composite index of the container: add it there before the first list.",
    examples: [
      {
        id: 'webhook-stores-document',
        title: 'Follow one delivery through MongoDB',
        intro:
          'Velo’s fleet service keeps everything in MongoDB and runs the same sender. A document store has no `SKIP LOCKED`, so a delivery carries `availableAt`, the time it may next be claimed, and a claim is a compare-and-set on its revision. Watch it from waiting to claimed to done. `DocumentMemory` stands in for MongoDB; one delivery is written straight to the store with fixed times, claimed by `pod-a` and sent.',
        kind: 'run',
        logs: false,
        code: `// scripts/inspect-delivery.ts: one delivery, by hand, on a scratch database
import { DocumentHost } from '@leyyo/document'; // hide
import { documents } from '@leyyo/document';
import { DocumentMemory } from '@leyyo/document/testing'; // hide
import { testKit } from '@leyyo/test'; // hide
import { documentWebhookStore } from '@leyyo/webhook-document';

${RECORDS}
// hide-start
const app = await testKit.app({
  classes: [DocumentHost],
  setup: () => void DocumentMemory.configure({}).attach(), // stands for DocumentMongodb.configure(...).attach()
});
// hide-end
const store = documentWebhookStore('main', { prefix: 'hooks', shouldCreateCollections: true });
await store.open();
await store.addEndpoint(endpoint); // hide
await store.addMessage(message, [delivery('dlv_1', 0)]); // hide

const deliveries = documents.get().collection('hooks_deliveries');
const availableAt = async () => ((await deliveries.get('dlv_1'))?.value as { availableAt?: string }).availableAt;

// waiting: due at once
out('availableAt', await availableAt());
await store.claimDue({ now: at(5), limit: 10, owner: 'pod-a', until: at(65) });
// claimed: free again when the lease ends
out('availableAt', await availableAt());
await store.finishTry(
  'dlv_1',
  'pod-a',
  { status: 'succeeded', attempt: 1, lastStatus: 200, doneAt: at(6).toISOString() },
  { deliveryId: 'dlv_1', endpointId: 'ep_1', attempt: 1, at: at(6).toISOString(), durationMs: 120, status: 200 },
);
// done: never claimed again
out('availableAt', await availableAt());
await app.stop(); // hide`,
      },
    ],
    nest: 'A Mongoose model per record and a `findOneAndUpdate` claim, written per project.',
  },
  {
    id: 'own-store',
    level: 'extend',
    principles: ['solid-l', 'dry'],
    label: 'A store of your own',
    summary:
      'A store is a `WebhookStore`: `name` (for logs), `open()` (resolve and check what it is plugged into, called once before the first use; a failed open is tried again by the next call), optional `planSchema()` and `applySchema()` (the step `webhook`), `addEndpoint`, `findEndpoint`, `updateEndpoint(id, patch)` (`EndpointPatch`: a field left out stays, `null` clears it; gives the endpoint as written, `undefined` when gone), `removeEndpoint` (its deliveries stay), `listEndpoints(owner, page)` (the oldest first, then by id), `endpointsOf(owner)` (those not disabled: where a new message goes), `addMessage`, `findMessage`, `addDelivery` (a replay), `findDelivery`, `claimDue`, `postpone`, `finishTry`, `listDeliveries(filter, page)` (`DeliveryFilter`, the latest created first, then by id), `listAttempts` and `pruneAttempts(before)`. A page is a `PageRequest` (`limit`, `offset`) and the answer a `StorePage` (`items`, `total`). Records are `WebhookEndpointRecord` (the endpoint with `secret`, `previousSecret` and `previousUntil`, protected), `WebhookMessageRecord`, `WebhookDeliveryRecord` (with `claimedBy` and `claimedUntil`) and `WebhookAttemptRecord`. A method that changes a record is atomic for it, across pods. The shared suite proves it: `webhookStoreSuite(name, create)` of `@leyyo/webhook/testing/suite` (it loads Vitest) runs the contract against a new store per test, as the SQL and document stores do in their own tests.',
    examples: [
      {
        id: 'webhook-stores-suite',
        title: 'The shared suite on a store of your own',
        intro:
          'Velo’s platform team wanted the webhooks in their Cassandra cluster, which neither store covers. They wrote a store of their own and ran the same suite the SQL and document stores pass; one line runs the whole contract, on a fresh database per test.',
        kind: 'code',
        code: `// test/table-store.test.ts of a package with its own store
import { webhookStoreSuite } from '@leyyo/webhook/testing/suite';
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

/** The exported names of the two stores and the store contract of `@leyyo/webhook`. */
export const WEBHOOK_STORES_MEMBERS: readonly { name: string; does: string }[] = [
  {
    name: 'sqlWebhookStore',
    does: '`@leyyo/webhook-sql`: the store on a connection (`SqlRef`: a name in `sqls`, a token or the object), with `SqlWebhookStoreOptions` (`shouldCreateTables`)',
  },
  {
    name: 'documentWebhookStore',
    does: '`@leyyo/webhook-document`: the store on a document store (`DocumentRef`), with `DocumentWebhookStoreOptions` (`prefix`, `shouldCreateCollections`)',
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
    does: '`@leyyo/webhook/testing/suite`: the tests every store passes; loads Vitest',
  },
];

/** The databases of the SQL store: times and claim. */
export const WEBHOOK_SQL_ROWS: readonly {
  db: string;
  tech: string;
  driver: string;
  times: string;
  claim: string;
}[] = [
  {
    db: 'PostgreSQL',
    tech: 'postgres',
    driver: '@leyyo/sql-postgres',
    times: '`TIMESTAMPTZ`',
    claim: 'one statement, `SKIP LOCKED`',
  },
  {
    db: 'CockroachDB',
    tech: 'cockroachdb',
    driver: '@leyyo/newsql-cockroachdb',
    times: '`TIMESTAMPTZ`',
    claim: 'one statement, `SKIP LOCKED`',
  },
  {
    db: 'YugabyteDB',
    tech: 'yugabytedb',
    driver: '@leyyo/newsql-yugabytedb',
    times: '`TIMESTAMPTZ`',
    claim: 'one statement, `SKIP LOCKED`',
  },
  {
    db: 'SQLite',
    tech: 'sqlite',
    driver: '@leyyo/sql-sqlite',
    times: 'ISO 8601 text',
    claim: 'one statement',
  },
  {
    db: 'MySQL',
    tech: 'mysql',
    driver: '@leyyo/sql-mysql',
    times: 'epoch ms, `BIGINT`',
    claim: 'in steps',
  },
  {
    db: 'TiDB',
    tech: 'tidb',
    driver: '@leyyo/newsql-tidb',
    times: 'epoch ms, `BIGINT`',
    claim: 'in steps',
  },
  {
    db: 'SQL Server',
    tech: 'mssql',
    driver: '@leyyo/sql-mssql',
    times: 'epoch ms, `BIGINT`',
    claim: 'in steps',
  },
  {
    db: 'Oracle 23ai',
    tech: 'oracle',
    driver: '@leyyo/sql-oracle',
    times: 'epoch ms, `NUMBER(19)`',
    claim: 'in steps',
  },
  {
    db: 'Spanner',
    tech: 'spanner',
    driver: '@leyyo/newsql-spanner',
    times: '`TIMESTAMP`',
    claim: 'in steps, `INSERT OR IGNORE`',
  },
];
