/**
 * The outbox page (`/outbox/`), in four parts: what it is (the packages, the calls, the settings);
 * a message written with the business data, the targets (a broker, a queue, one of the
 * application's own), the memory outbox, several outboxes; the relay (claims, order keys), a send
 * that fails, duplicates and the `event-id` header, the table and its schema step, the lifecycle
 * and a platform cron, metrics and health; a store of your own and what is not built yet. The
 * examples run `@leyyo/outbox` with `@leyyo/outbox-sql` on `@leyyo/sql-sqlite` in memory and the
 * memory broker and queue; each is run as it is shown by `npm run examples:generate
 * outbox-messages` (`commands/examples.cjs`, a process per example), and its outputs go into
 * `outbox-messages.generated.json`. The relay's round is called by hand (`runOnce`, hidden), so an
 * output never depends on a timer.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

/** The application of an example: SQLite in memory, the outbox `main` on it, the memory broker. */
const appOf = (classes: string, more = ''): string => `// hide-start
const app = await testKit.app({
  classes: [SqlHost, BrokerHost, OutboxHost${classes === '' ? '' : `, ${classes}`}],
  config: { OUTBOX_SCHEMA_ON_START: 'true' },
  setup: () => {
    SqlSqlite.create().configure({ file: ':memory:' }).attach();
    BrokerMemory.configure({}).attach();
    ${more}
  },
});
const db = sqls.get();
await outboxes.applySchema();
await db.execute('CREATE TABLE rentals (id TEXT PRIMARY KEY, bike_id TEXT NOT NULL)');
// hide-end`;

export const OUTBOX_MESSAGES_SECTIONS: readonly PiiSink[] = [
  {
    id: 'write',
    level: 'build',
    principles: ['fail-fast'],
    label: 'A message written with the business data',
    summary:
      'A service that saves a rental and then publishes "rental created" does two things that can part: the database commits and the pod dies before the publish, or the publish goes out and the transaction rolls back. Either way another service believes something that is not so. An outbox makes it one write: the message is a row in a table of the same database, written in the same transaction as the rental. A rollback takes the message with it; a commit keeps it, and a relay sends it afterwards, also when the pod that wrote it is gone.\n\n**The call.** `outboxes.get()` is the outbox `main`; `.in(tx)` binds it to the transaction of `sqls.get().transaction(...)`; `.publish(topic, data, { key })` writes a message for the broker. It answers the message’s id at once; nothing has been sent yet.\n\n**The setup.** The store is attached once in `main.ts`: `OutboxSql.create().configure({ sql: \'main\' }).attach()` puts the outbox `main` on the SQL connection `main`. `OutboxHost` joins the lifecycle when the package is imported: it opens the stores in the start (a store that cannot open fails it), starts the relays once the start succeeded and stops them at drain.',
    examples: [
      {
        id: 'outbox-messages-write',
        title: 'A rental and its event, committed together or not at all',
        intro:
          'Billing drafted invoices for rentals that did not exist: the event went out, then the insert hit a duplicate id and rolled back. Now the event is written in the rental’s transaction. The first rental commits and its event is sent; the second fails on its id and leaves no event. `received` is what a listener of the topic got.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/rental.service.ts
import { Field, Input, Output, type HandlerContext } from '@leyyo/core';
import { BrokerHost, EVENT_MESSAGE, Listener, OnEvent } from '@leyyo/broker';
import { BrokerMemory } from '@leyyo/broker/testing'; // hide
import { OutboxHost, outboxes } from '@leyyo/outbox';
import { OutboxSql } from '@leyyo/outbox-sql';
import { SqlHost, sqls } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test'; // hide

// hide-start
class RentalCreatedDto {
  @Field('string')
  id!: string;

  @Field('string')
  bikeId!: string;
}
const received: unknown[] = [];

@Listener({ purpose: 'billing' })
class BillingListener {
  @OnEvent('rentals.rental-created')
  @Input(RentalCreatedDto)
  @Output('undefined')
  async created(event: RentalCreatedDto, ctx: HandlerContext): Promise<void> {
    received.push({ ...event, hasEventId: ctx.get(EVENT_MESSAGE).headers['event-id'] !== undefined });
  }
}
// hide-end
// src/main.ts
${appOf('BillingListener', "OutboxSql.create().configure({ sql: 'main' }).attach(); // the outbox main, on the SQL connection main")}

const rent = (id: string, bikeId: string) =>
  db.transaction(async (tx) => {
    await outboxes.get().in(tx).publish('rentals.rental-created', { id, bikeId }, { key: id });
    await tx.execute('INSERT INTO rentals (id, bike_id) VALUES (?, ?)', [id, bikeId]);
  });

await rent('r-1', 'b-17');
try {
  await rent('r-1', 'b-21'); // the same id again: the insert fails, the transaction rolls back
} catch (e) {
  out('(e as Error).name', (e as Error).name);
}
out('await outboxes.get().stats()', await outboxes.get().stats()); // one message waits, not two

await outboxes.get().runOnce(); // hide
await new Promise((resolve) => setTimeout(resolve, 20)); // hide
// a moment later, once the relay sent it
out('received', received);
out('await outboxes.get().stats()', await outboxes.get().stats());
await app.stop(); // hide`,
      },
    ],
    nest: 'The official `@nestjs/outbox` (1.0): the message written in the transaction of the data, a relay with leases, retries and a dead-letter table, an inbox that drops redeliveries, stores for PostgreSQL and MySQL; without it, a publish after `save()` is two writes.',
  },
  {
    id: 'targets',
    level: 'build',
    label: 'Where a message goes: a broker, a queue, a target of your own',
    summary:
      "A message names its target and its destination. `publish(topic, data, options)` goes to a broker connection (`brokers.get(options.connection)`, `main` by default) with its `key`, `dataVersion` and `headers`. `enqueue(queue, { data, ... }, { connection, orderKey })` goes to a queue connection as a job, its input the one `add` of `@leyyo/queue` takes. `emit(type, data, { owner, key?, orderKey? })` emits a webhook and `call(client, method, path, { body?, query?, headers?, orderKey? })` makes an HTTP call, both below. `send(target, destination, payload, { connection, orderKey })` goes to a target the application defined with `outboxTargets.define(name, { send })`: anything else that must follow a commit. The payload is kept as JSON, so it must survive it.\n\n**A deadline.** A message can wait in the outbox, so `publish` and `enqueue` take a `deadline` (a `Date` or epoch milliseconds), the one of `publish` of `@leyyo/broker` and `add` of `@leyyo/queue`: it is kept as a point in time and handed on when the relay sends, and the consumer does not run a message that comes past it. A deadline that is no time is refused at the write (`leyyo.outbox.invalid-input`).\n\n**A webhook.** `emit` hands the webhook to `webhooks.emit(...)` of `@leyyo/webhook` after the commit; that area delivers it to the owner’s endpoints, signs it and tries it again on its own schedule, so the outbox’s part ends when the webhook store has it. Without a `key` the message’s id is the emit’s key (`outbox:<id>`), so a message the relay sends twice is emitted once. The application sets up `@leyyo/webhook` (its store and HTTP client) as the webhooks page says; `@leyyo/webhook` is experimental (0.x).\n\n**An HTTP call.** `call` sends through a client the application attached (`new HttpClient({ name: 'crm', baseUrl, tokenProvider }).attach()`): `httpClients.get(client).request(...)`, to a path below its base URL. Only `POST`, `PUT`, `PATCH` and `DELETE` (`OutboxCallMethod`): a call that changes nothing has no reason to wait for a commit. The message’s id goes as the `event-id` header and as `Idempotency-Key` (`OUTBOX_IDEMPOTENCY_HEADER`) unless the call gives its own, so the remote side can drop a second copy. Never put credentials into `headers`: they would wait in the table as text; the client’s `tokenProvider` adds them when the call is sent.\n\n**The four built-in targets** load their package with the first message, so a service that only publishes never loads the queue; `@leyyo/webhook` and `@leyyo/http` are optional peers for that reason. A wrong input (a webhook without an owner, a call with `GET`) is the developer error `leyyo.outbox.invalid-input`, thrown at the write. A target name defined twice is the developer error `leyyo.outbox.target-taken`; a message for a name never defined is `leyyo.outbox.target-unknown`, thrown at the write, not hours later in the relay.\n\n**What has no target, on purpose.** Pub/sub and MQTT: their messages may be lost anyway, so keeping them in a table first would promise more than the transport does.",
    examples: [
      {
        id: 'outbox-messages-targets',
        title: 'A returned bike: a job for the workshop and a call to the insurer',
        intro:
          'When a damaged bike comes back, the workshop gets a job and the insurer’s API must be told, both only if the return was saved. The insurer is a target of Velo’s own. `jobs` and `insurer` are what the queue’s worker and the insurer got.',
        kind: 'run',
        logs: false,
        code: `// src/returns/return.service.ts
import { BrokerHost } from '@leyyo/broker';
import { BrokerMemory } from '@leyyo/broker/testing'; // hide
import { OutboxHost, outboxes, outboxTargets } from '@leyyo/outbox';
import { OutboxSql } from '@leyyo/outbox-sql';
import { QueueHost, queues } from '@leyyo/queue';
import { QueueMemory } from '@leyyo/queue/testing'; // hide
import { SqlHost, sqls } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test'; // hide

const jobs: unknown[] = []; // hide
const insurer: unknown[] = []; // hide
// src/main.ts: a target of the application's own
outboxTargets.define('insurer', {
  send: async (message) => {
    // POST to the insurer; a throw here is a failed try of the message
    insurer.push({ to: message.destination, payload: message.payload });
  },
});
${appOf('QueueHost', "QueueMemory.configure({}).attach();\n    OutboxSql.create().configure({ sql: 'main' }).attach();")}
await queues.get().process({ queue: 'workshop.inspect-bike', handler: async (job) => { jobs.push(job.data); } }); // hide

await db.transaction(async (tx) => {
  await tx.execute('INSERT INTO rentals (id, bike_id) VALUES (?, ?)', ['r-9', 'b-17']);
  const outbox = outboxes.get().in(tx);
  await outbox.enqueue('workshop.inspect-bike', { data: { bikeId: 'b-17', damage: 'front wheel' } });
  await outbox.send('insurer', '/claims', { rentalId: 'r-9', bikeId: 'b-17' }, { orderKey: 'b-17' });
});

await outboxes.get().runOnce(); // hide
await new Promise((resolve) => setTimeout(resolve, 50)); // hide
out('jobs', jobs);
out('insurer', insurer);
await app.stop(); // hide`,
      },
      {
        id: 'outbox-messages-webhook-call',
        title: 'A paid invoice: a webhook for the customer and a contact for the CRM',
        intro:
          'When an invoice is paid, the customer’s systems get the webhook `invoices.invoice-paid` and the CRM gets the contact, both only if the payment was saved. Neither needs a target of Velo’s own. The first payment commits; the second fails on its invoice id and sends nothing. A memory webhook store and a client that records its requests stand for the two servers (hidden); `crm` is what the CRM got.',
        kind: 'run',
        logs: false,
        code: `// src/main.ts
import { HttpClient } from '@leyyo/http';
import { FakeHttpClientProvider } from '@leyyo/http/testing'; // hide
import { OutboxHost, outboxes } from '@leyyo/outbox';
import { OutboxSql } from '@leyyo/outbox-sql';
import { dataProtection, keyRing } from '@leyyo/protect'; // hide
import { SqlHost, sqls } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test'; // hide
import { webhookEndpoints, webhooks } from '@leyyo/webhook';

// hide-start
let fake!: FakeHttpClientProvider;
const app = await testKit.app({
  classes: [SqlHost, OutboxHost],
  config: { PROTECT_MASTER_KEYS: Buffer.alloc(32, 7).toString('base64'), OUTBOX_SCHEMA_ON_START: 'true' },
  setup: async () => {
    dataProtection.attachMemory('main', { memory: { reason: 'an example' } });
    await keyRing.refresh();
    SqlSqlite.create().configure({ file: ':memory:' }).attach();
    OutboxSql.create().configure({ sql: 'main' }).attach();
    fake = FakeHttpClientProvider.create().client({ timeoutMs: 1000 }).attach();
    webhooks.attachMemory('main', { memory: { reason: 'an example' } });
  },
});
const db = sqls.get();
await outboxes.applySchema();
await db.execute('CREATE TABLE payments (invoice_id TEXT PRIMARY KEY, email TEXT NOT NULL)');
const { endpoint } = await webhookEndpoints.create({ owner: 'org-velo', url: 'https://hooks.acme.example/leyyo', types: ['invoices.*'] });
// hide-end
new HttpClient({ name: 'crm', baseUrl: 'https://crm.example.com/api' }).attach(); // with its tokenProvider

// src/billing/invoice.service.ts
const pay = (invoiceId: string, email: string) =>
  db.transaction(async (tx) => {
    const outbox = outboxes.get().in(tx);
    await outbox.emit('invoices.invoice-paid', { invoiceId }, { owner: 'org-velo' });
    const callId = await outbox.call('crm', 'POST', '/contacts', { body: { email }, orderKey: email });
    await tx.execute('INSERT INTO payments (invoice_id, email) VALUES (?, ?)', [invoiceId, email]);
    return callId;
  });

const callId = await pay('inv-1042', 'ayse@velo.test');
try {
  await pay('inv-1042', 'ayse@velo.test'); // paid twice: the insert fails, both messages roll back
} catch (e) {
  out('(e as Error).name', (e as Error).name);
}
out('await outboxes.get().stats()', await outboxes.get().stats()); // two messages wait, not four

await outboxes.get().runOnce(); // hide
// a moment later, once the relay sent them: the webhook waits in the webhook area for its sender
const deliveries = (await webhooks.listDeliveries({ endpointId: endpoint.id })).items;
out('deliveries.length', deliveries.length);
// hide-start
const crm = fake.sent.filter((r) => r.url.startsWith('https://crm.example.com')).map((r) => {
  const headers = Object.fromEntries(Object.entries(r.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
  return { method: r.method, url: r.url, body: JSON.parse(FakeHttpClientProvider.textOf(r)), isEventId: headers['event-id'] === callId, isIdempotencyKey: headers['idempotency-key'] === callId };
});
// hide-end
out('crm', crm);
out('await outboxes.get().stats()', await outboxes.get().stats());
await app.stop(); // hide`,
      },
    ],
    nest: 'A BullMQ `add` or an `HttpService` call after the commit, each with its own retry and none of them in the transaction.',
  },
  {
    id: 'memory',
    level: 'build',
    principles: ['secure-by-default'],
    label: 'The memory outbox: before a store is picked',
    summary:
      'Without an attached store, `outboxes.get()` makes a memory outbox for `main`, so an application can write to an outbox on its first day. It keeps the messages in the process and sends them after the commit: through `tx.afterCommit(...)` of a `@leyyo/sql` transaction, at once when there is no transaction. A rollback still sends nothing. That is "send after commit", not an outbox: a pod that dies between the commit and the send loses what it held.\n\n**So it is fenced by the environment.** In `development` and `test` it runs, with the developer warning `leyyo.outbox.memory` at the start. Anywhere else the start fails with `leyyo.outbox.memory-refused`, unless the application says why it accepts the loss: `outboxes.attachMemory(name, { memory: { reason } })` in code or `OUTBOX_MEMORY_REASON` in the environment; then it warns once (`leyyo.outbox.memory.exception`) with the reason and a hint of the risk, as the exceptions of the transport policy do. The option comes first and the variable second; a blank option never hides the variable (the setups with a reason page, /setup-reasons/).\n\n**On an edge host.** Under `isolateBackgroundWorkHost` the relays are tick-only (`outboxes.isTickOnly`): no loop, no listener, the messages go at the ticks of the `scheduled` handler: a write is sent at the next tick, not right after the commit, so the delay is the period of the cron. A memory outbox runs there by the same one reason, with a second risk the error and the warning name, `isTickOnly: true` in their params: its messages wait for a tick of the same isolate, and an isolate the platform ends before it loses them. A second tick beside a running one sends nothing.\n\n**A `main` nobody attached.** A service that attaches nothing has no outbox at its start, so there is nothing to refuse then: its `main` is made by the first `outboxes.get()`, and it is checked at that moment. Refused, that call throws `leyyo.outbox.memory-refused`: the write fails, and the transaction it was in rolls back with it. So no message is ever kept that would never be sent; the caller sees the error at the first write, not a log line nobody reads.\n\n**A transaction it cannot follow.** A memory outbox given a transaction without `afterCommit` (an object of another library) is the developer error `leyyo.outbox.memory-without-commit`: it could not know when to send.',
    examples: [
      {
        id: 'outbox-messages-memory',
        title: 'The first week: no table yet, the same code',
        intro:
          'The rental service wrote to the outbox before anyone had decided on its table. In development the message goes out right after the commit, and the start says what that costs. The code of the write is the one that runs on a store later.',
        kind: 'run',
        code: `// src/rentals/rental.service.ts
import { BrokerHost, brokers } from '@leyyo/broker';
import { BrokerMemory } from '@leyyo/broker/testing'; // hide
import { OutboxHost, outboxes } from '@leyyo/outbox';
import { SqlHost, sqls } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test'; // hide

// hide-start
const app = await testKit.app({
  classes: [SqlHost, BrokerHost, OutboxHost],
  config: { DEPLOY_ENV: 'development' },
  setup: () => {
    SqlSqlite.create().configure({ file: ':memory:' }).attach();
    BrokerMemory.configure({}).attach();
  },
});
const db = sqls.get();
await db.execute('CREATE TABLE rentals (id TEXT PRIMARY KEY, bike_id TEXT NOT NULL)');
const sent: string[] = [];
await brokers.get().subscribe({ topics: ['rentals.rental-created'], group: 'rentals.audit', handler: async (message) => { sent.push((message.data as { id: string }).id); } });
// hide-end
out('outboxes.get().storeName', outboxes.get().storeName); // no store attached

await db.transaction(async (tx) => {
  await tx.execute('INSERT INTO rentals (id, bike_id) VALUES (?, ?)', ['r-1', 'b-17']);
  await outboxes.get().in(tx).publish('rentals.rental-created', { id: 'r-1' });
});
await db
  .transaction(async (tx) => {
    await outboxes.get().in(tx).publish('rentals.rental-created', { id: 'r-2' });
    throw new Error('the card was refused'); // rolled back: r-2 is never sent
  })
  .catch(() => undefined);

await new Promise((resolve) => setTimeout(resolve, 30)); // hide
out('sent', sent);
for (const line of app.logs) if (line.logger.startsWith('leyyo.outbox') || JSON.stringify(line).includes('leyyo.outbox.memory')) out(\`log line (\${line.level})\`, { ...line, time: undefined }); // hide
await app.stop(); // hide`,
      },
      {
        id: 'outbox-messages-memory-refused',
        title: 'The same service in production: refused, then allowed with a reason',
        intro:
          'The demo environment was deployed with `DEPLOY_ENV=production` and no table. The start fails and says why. For the demo the team accepts the loss and says so; the start then passes with a warning that carries the reason. A service that attaches nothing at all starts, and its first write fails with the same error.',
        kind: 'run',
        code: `// src/main.ts
import { OutboxHost, outboxes } from '@leyyo/outbox';
import { testKit } from '@leyyo/test'; // hide

// hide-start
const startOf = async (setup: () => void) => {
  try {
    const app = await testKit.app({ classes: [OutboxHost], config: { DEPLOY_ENV: 'production', DI_RECORDS_MISSING_REASON: 'an example without a build' }, setup });
    const warnings = app.logs.filter((line) => JSON.stringify(line).includes('leyyo.outbox.memory')).map((line) => { const e = line.error as { code?: string; message?: string; params?: { reason?: string } } | undefined; return { level: line.level, code: e?.code, message: e?.message, reason: e?.params?.reason }; });
    await app.stop();
    return { started: true, warnings };
  } catch (e) {
    return { started: false, code: (e as { code?: string }).code, message: (e as Error).message };
  }
};
// hide-end
out('a memory outbox, no reason', await startOf(() => {
  outboxes.attachMemory();
}));

out('with a reason', await startOf(() => {
  outboxes.attachMemory('main', { memory: { reason: 'a demo deploy; losing a message there costs nothing' } });
}));

// nothing attached: the start passes, the first write is refused
const app = await testKit.app({ classes: [OutboxHost], config: { DEPLOY_ENV: 'production', DI_RECORDS_MISSING_REASON: 'an example without a build' } }); // hide
try {
  await outboxes.get().in().publish('rentals.rental-created', { id: 'r-1' });
} catch (e) {
  out('the first write', { code: (e as { code?: string }).code, message: (e as Error).message });
}
await app.stop(); // hide`,
      },
    ],
    nest: 'An `EventEmitter` call after the commit is the usual first version, with nothing that stops it from reaching production.',
  },
  {
    id: 'named',
    level: 'build',
    label: 'Several outboxes',
    summary:
      'An outbox has a name (kebab-case; `leyyo.outbox.invalid-name` otherwise), and `main` is the default of `outboxes.get()`. A message can only join the transaction of the database its table is in, so a service with two databases has two outboxes, one per connection; a service may also split one database’s work into two outboxes so that a slow target never holds up the other’s messages. Each has its own relay and its own tuning: the options of `configure` (`batchSize`, `intervalMs`, `maxAttempts`, `retryMs`, `leaseMs`) override `OutboxSettings` for that outbox. Several outboxes may share one table (`table`, `leyyo_outbox` by default; lowercase snake_case): every row carries its outbox’s name.\n\n`outboxes.get(name)` of a name never attached is the developer error `leyyo.outbox.unknown` (only `main` is made in memory by itself); attaching a name twice is `leyyo.outbox.name-taken`. `outboxes.names` lists them and `outboxes.find(name)` answers one or `undefined`, making none.',
    examples: [
      {
        id: 'outbox-messages-named',
        title: 'Rentals and reports, each with the outbox of its database',
        intro:
          'Velo keeps rentals in one database and the monthly reports in another. A report’s "ready" message must commit with the report, so the reports database gets an outbox of its own, with a smaller batch.',
        kind: 'code',
        code: `// src/main.ts
OutboxSql.create().configure({ sql: 'main' }).attach(); // the outbox main
OutboxSql.create('reports').configure({ sql: 'reports', table: 'reports_outbox', batchSize: 20, maxAttempts: 5 }).attach();

// src/reports/report.service.ts
await sqls.get('reports').transaction(async (tx) => {
  await tx.execute('UPDATE reports SET status = ? WHERE id = ?', ['ready', reportId]);
  await outboxes.get('reports').in(tx).publish('reports.report-ready', { id: reportId }, { key: reportId });
});`,
        result:
          'Each outbox writes into its own database’s transaction and is sent by its own relay.',
      },
    ],
    nest: 'One poller per table, each written by hand.',
  },
  {
    id: 'relay',
    level: 'scale',
    label: 'The relay: claims and order keys',
    summary:
      'Every pod runs a relay for every outbox. A round claims up to `batchSize` messages that are due, sends each and deletes it; with nothing due it waits `intervalMs`.\n\n**Claims.** A relay claims a message before it sends it: a conditional update writes `claimed_by` and `claimed_until` (`leaseMs` from now), and of many relays that try at the same moment one gets the row. So two pods never send one message at once, no leader is elected, and a pod that dies with claims in hand loses them when the lease ends. Leases and retry times are counted by the database’s clock, so pods whose clocks differ change nothing.\n\n**Order.** Messages go oldest first, by a sequence number of the table, never by a pod’s clock. A message with an order key (the `key` of `publish`, the `orderKey` of `enqueue` and `send`) never goes while an older message of its key is unsent: waiting, failed or parked. So the messages of one record reach their target in the order they were written; a parked one holds its key until an operator handled it, which is the point: "rental ended" must not pass a "rental created" that failed. Messages without a key pass each other freely.\n\n**The context.** A message is sent in a context of the correlation id of the call that wrote it, so the log lines and the trace of the send join those of the request.\n\n**A stop.** A round never looks at the stop signal between a send and its delete; a message claimed but not sent yet is given back when the relay stops.',
    examples: [
      {
        id: 'outbox-messages-order',
        title: 'A bike’s messages keep their order while one of them fails',
        intro:
          'The map service must hear "left the station" before "arrived" for one bike. The first message of bike b-17 fails here, and its second waits behind it; bike b-21 is not held up. `map` stands for the map service’s API, as a target; it refuses the first message once.',
        kind: 'run',
        logs: false,
        code: `// src/fleet/bike-moves.ts
import { BrokerHost } from '@leyyo/broker';
import { BrokerMemory } from '@leyyo/broker/testing'; // hide
import { OutboxHost, outboxes, outboxTargets } from '@leyyo/outbox';
import { OutboxSql } from '@leyyo/outbox-sql';
import { SqlHost, sqls } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test'; // hide

// hide-start
const map: string[] = [];
let isFirst = true;
outboxTargets.define('map', {
  send: async (message) => {
    const move = message.payload as { bike: string; move: string };
    if (isFirst && move.bike === 'b-17') {
      isFirst = false;
      throw new Error('502 from the map service');
    }
    map.push(\`\${move.bike} \${move.move}\`);
  },
});
// hide-end
${appOf('', "OutboxSql.create().configure({ sql: 'main', retryMs: 1 }).attach();")}

const moved = (bike: string, move: string) => outboxes.get().in().send('map', '/moves', { bike, move }, { orderKey: bike });
await moved('b-17', 'left the station');
await moved('b-17', 'arrived');
await moved('b-21', 'left the station');

await outboxes.get().runOnce(); // the first round
out('map', [...map]); // b-17 waits behind its failed message

await new Promise((resolve) => setTimeout(resolve, 1_100)); // hide
await outboxes.get().runOnce(); // the retry, a moment later
await outboxes.get().runOnce(); // hide
out('map', [...map]);
await app.stop(); // hide`,
      },
    ],
    nest: 'A hand-written poller with `SELECT ... FOR UPDATE SKIP LOCKED` sends rows in parallel; keeping the order of one key is more code on top.',
  },
  {
    id: 'failures',
    level: 'scale',
    principles: ['graceful-degradation', 'retry-backoff'],
    label: 'A send that fails',
    summary:
      'What a relay does with a failed send depends on what failed.\n\n**The target is down.** A `ServiceUnavailableError` (503: the broker cannot be reached, the queue’s connection is down) stops the round and gives the claims back. Nothing is counted: an outage of the broker for an hour must not use up the tries of every message that waited through it. The next round tries again.\n\n**The send failed.** Any other error counts an attempt, and the message waits before its next try: `retryMs` the first time, doubled each time up to 5 minutes. After `maxAttempts` failures (10) the message is parked: it is never claimed again, it is logged as an error with the name of its last failure, and it holds the later messages of its order key.\n\n**The code is wrong.** A `DeveloperError` (an invalid queue name, a target that was removed from the code) parks the message at its first failure: a retry would not fix a mistake of the code, and ten tries would only hide it for an hour.\n\n**The target refuses the message.** An error with a client status (4xx) parks the message at its first failure too, for every target: a 422 of an API, a webhook type that is not valid. The target read the message and said no to it as it is, so the same message an hour later gets the same answer. Five statuses are left out, since waiting can heal them, and count as a failed try: 408 (a timeout), 409 and 423 (a state that changes), 425 (too early) and 429 (too many requests).\n\n**Parked messages.** They stay in the table (`parked_at`, `failure`, `attempts`) until someone decides: fix the cause and clear `parked_at` so the relay takes the row again, or delete it. `stats()` of an outbox counts them, the health check turns `DOWN` while there is one, so they are seen.',
    examples: [
      {
        id: 'outbox-messages-failures',
        title: 'An outage, a failing message and a mistake of the code',
        intro:
          'Three afternoons in one example. The insurer’s API is down (503): nothing is counted. Then one claim is refused every time and is parked after two tries (`maxAttempts: 2` here, 10 by default). Then a message for a queue with an invalid name is parked at once, and so is a claim the insurer answers with 422. `insurer` is the target; `stats()` is what an operator sees.',
        kind: 'run',
        logs: false,
        code: `// src/main.ts
import { ServiceUnavailableError, UnprocessableContentError } from '@leyyo/core';
import { BrokerHost } from '@leyyo/broker';
import { BrokerMemory } from '@leyyo/broker/testing'; // hide
import { OutboxHost, outboxes, outboxTargets } from '@leyyo/outbox';
import { OutboxSql } from '@leyyo/outbox-sql';
import { QueueHost } from '@leyyo/queue';
import { QueueMemory } from '@leyyo/queue/testing'; // hide
import { SqlHost, sqls } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test'; // hide

// hide-start
let isDown = true;
const delivered: string[] = [];
outboxTargets.define('insurer', {
  send: async (message) => {
    if (isDown) throw new ServiceUnavailableError('The insurer can not be reached');
    const claim = message.payload as { rentalId: string };
    if (claim.rentalId === 'r-13') throw new Error('the insurer closed the connection');
    if (claim.rentalId === 'r-14') throw new UnprocessableContentError('The claim has no policy number');
    delivered.push(claim.rentalId);
  },
});
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
// hide-end
${appOf('QueueHost', "QueueMemory.configure({}).attach();\n    OutboxSql.create().configure({ sql: 'main', maxAttempts: 2, retryMs: 1 }).attach();")}
const outbox = outboxes.get();

await outbox.in().send('insurer', '/claims', { rentalId: 'r-12' });
await outbox.in().send('insurer', '/claims', { rentalId: 'r-13' });

// the insurer is down: the round stops, the claims are given back, no try is counted
try {
  await outbox.runOnce(); // by hand the round's error is thrown; the relay's loop logs it and waits
} catch (e) {
  out('(e as Error).name', (e as Error).name);
}
out('await outbox.stats()', await outbox.stats());

isDown = false; // hide
// it is back: r-12 goes, r-13 is refused twice and parked
await outbox.runOnce();
await pause(1_100); // hide
await outbox.runOnce();
out('delivered', delivered);
out('await outbox.stats()', await outbox.stats());

// a mistake of the code: a queue name that is not valid parks at the first failure
await outbox.in().enqueue('Workshop Inspect', { data: { bikeId: 'b-17' } });
await outbox.runOnce();
out('await outbox.stats()', await outbox.stats());

// the insurer answers 422 to r-14: it refuses the claim as it is, so no second try
await outbox.in().send('insurer', '/claims', { rentalId: 'r-14' });
await outbox.runOnce();
out('await outbox.stats()', await outbox.stats());
await app.stop(); // hide`,
      },
    ],
    nest: 'Each poller decides for itself; an outage usually burns the retries of everything that waited.',
  },
  {
    id: 'duplicates',
    level: 'scale',
    label: 'At least once: the event-id header',
    summary:
      'A relay deletes a message after its send succeeded. Between the two a pod can die, a lease can end, a database can be slow: the message is then sent again. So delivery is at least once, as with every outbox, and a consumer must be able to meet a message twice.\n\n**What Leyyo gives the consumer.** The id of the message (a UUID, the one `publish`, `enqueue` and `send` answered at the write) travels with every send: as the `event-id` header of a broker message and of a queue job (`OUTBOX_EVENT_ID_HEADER`), and as `message.id` for a target of the application’s own, which passes it on as the remote side’s idempotency key. A second copy carries the same id.\n\n**What the consumer does.** It keeps the ids it handled, in the same transaction as its own change, and drops a message whose id it knows; `@Idempotent` of `@leyyo/caller-idempotency` does that for a listener or a worker with a key read from the header. A handler whose work is naturally idempotent (set the status to `paid`) needs nothing.',
    examples: [
      {
        id: 'outbox-messages-duplicates',
        title: 'An invoice drafted once, though the event came twice',
        intro:
          'A pod died right after it published and before it deleted the row; the next relay sent the event again, and a customer got two invoices. Billing now remembers the `event-id` of what it handled. The second copy is sent by hand here, with the id of the first.',
        kind: 'run',
        logs: false,
        code: `// src/billing/billing.listener.ts
import { Field, Input, Output, type HandlerContext } from '@leyyo/core';
import { BrokerHost, EVENT_MESSAGE, Listener, OnEvent, brokers } from '@leyyo/broker';
import { BrokerMemory } from '@leyyo/broker/testing'; // hide
import { OUTBOX_EVENT_ID_HEADER, OutboxHost, outboxes } from '@leyyo/outbox';
import { OutboxSql } from '@leyyo/outbox-sql';
import { SqlHost, sqls } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test'; // hide

class RentalEndedDto {
  @Field('string')
  id!: string;
}

const handled = new Set<string>(); // in an application: a table, written with the invoice
const invoices: string[] = [];

@Listener({ purpose: 'billing' })
class BillingListener {
  @OnEvent('rentals.rental-ended')
  @Input(RentalEndedDto)
  @Output('undefined')
  async ended(event: RentalEndedDto, ctx: HandlerContext): Promise<void> {
    const eventId = ctx.get(EVENT_MESSAGE).headers[OUTBOX_EVENT_ID_HEADER];
    if (eventId !== undefined && handled.has(eventId)) return; // a second copy
    if (eventId !== undefined) handled.add(eventId);
    invoices.push(\`invoice for \${event.id}\`);
  }
}

${appOf('BillingListener', "OutboxSql.create().configure({ sql: 'main' }).attach();")}
const id = await outboxes.get().in().publish('rentals.rental-ended', { id: 'r-1' }, { key: 'r-1' });
await outboxes.get().runOnce(); // hide
// hide-start
await new Promise((resolve) => setTimeout(resolve, 20));
// the copy a second relay would send after a crash between the send and the delete
await brokers.get().publish('rentals.rental-ended', { key: 'r-1', data: { id: 'r-1' }, headers: { [OUTBOX_EVENT_ID_HEADER]: id } });
await new Promise((resolve) => setTimeout(resolve, 20));
// hide-end
out('invoices', invoices);
out('handled.size', handled.size);
await app.stop(); // hide`,
      },
    ],
    nest: 'The inbox of `@nestjs/outbox` drops a redelivered message; a consumer outside it has the same duty, with an id the team has to invent and carry itself.',
  },
  {
    id: 'schema',
    level: 'scale',
    principles: ['12f-12'],
    label: 'The table and its schema step',
    summary:
      '`@leyyo/outbox-sql` keeps the messages of an outbox as rows of one table (`leyyo_outbox`) on a connection of `@leyyo/sql`: PostgreSQL, MySQL and SQLite; another dialect is the developer error `leyyo.outbox.sql.unsupported`. A row has the message’s id, the outbox’s name, the target, the connection, the destination, the payload as JSON, the correlation id, the `order_key`, a sequence number (an identity column, `AUTO_INCREMENT`, `AUTOINCREMENT`) that "oldest first" is read from, the time it was written by the database’s clock, and the relay’s bookkeeping: `attempts`, `retry_at`, `parked_at`, `failure`, `claimed_by`, `claimed_until`.\n\n**Making it.** The schema step `outbox` makes the table and its indexes for every outbox: `leyyo run core.schema` in the deploy, before the pods start. `outboxes.planSchema()` lists what it would make and `applySchema()` makes it by hand. The start makes it only where `OUTBOX_SCHEMA_ON_START` says so (by default `SCHEMA_ON_START` of the core, which is on in development and test).\n\n**The transaction.** `in(tx)` takes the transaction of `sqls.get(sql).transaction(...)`; `in()` without one writes the row on its own, for a message that follows no other write. An object that runs no statements is refused with `leyyo.outbox.sql.invalid-transaction`, and a table name that is not lowercase snake_case with `leyyo.outbox.sql.invalid-table`. A setup configured twice is `leyyo.outbox.sql.configured`, one attached without `configure` is `leyyo.outbox.sql.not-configured`.\n\n**Claims per database.** All three claim with one conditional `UPDATE` per message, so no row lock is held while a message is sent; SQLite has one writer per file anyway.',
    examples: [
      {
        id: 'outbox-messages-schema',
        title: 'What the schema step would make',
        intro:
          'Before the first deploy the DBA asks what the service will create. `planSchema` answers for every outbox; the same lines are what `leyyo run core.schema` makes.',
        kind: 'run',
        logs: false,
        code: `// src/main.ts
import { BrokerHost } from '@leyyo/broker';
import { BrokerMemory } from '@leyyo/broker/testing'; // hide
import { OutboxHost, outboxes } from '@leyyo/outbox';
import { OutboxSql } from '@leyyo/outbox-sql';
import { SqlHost, sqls } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test'; // hide

// hide-start
const app = await testKit.app({
  classes: [SqlHost, BrokerHost, OutboxHost],
  config: { OUTBOX_SCHEMA_ON_START: 'true' },
  setup: () => {
    SqlSqlite.create().configure({ file: ':memory:' }).attach();
    BrokerMemory.configure({}).attach();
    OutboxSql.create().configure({ sql: 'main' }).attach();
    OutboxSql.create('reports').configure({ sql: 'main', table: 'reports_outbox' }).attach();
  },
});
void sqls;
// hide-end
out('outboxes.names', outboxes.names);
out('await outboxes.planSchema()', await outboxes.planSchema());
await app.stop(); // hide`,
      },
    ],
    nest: 'A migration per project for a table each team designs again.',
  },
  {
    id: 'lifecycle',
    level: 'scale',
    label: 'The start, the drain and a platform cron',
    summary:
      '`OutboxHost` puts the outboxes into the lifecycle. In the start it opens every store (`outboxes.open()`): the table is made first where the schema config says so, a memory outbox is checked against the environment, and a store that cannot open fails the start. The relays begin only once the whole start succeeded (the host hands its work to `activationOutcome` of its serve hook), so a service whose start rolls back never sent a message. At drain the relays stop within the drain’s time: a message in the middle of its send is finished, one claimed and not yet sent is given back.\n\n**A message written before the relay runs** simply waits in the table; an outbox attached after the start is started at once.\n\n**No loop to run.** On a function platform no pod stays up for a relay. `outbox.tick(deadline?)` sends batches until one is not full and starts none after the deadline, for the platform’s cron; it does nothing while a relay loop runs. `outbox.runOnce()` sends one batch and answers how many it sent, for a test or a script.',
    examples: [
      {
        id: 'outbox-messages-tick',
        title: 'A function platform: the cron drives the outbox',
        intro:
          'The rental API moved to functions, where nothing runs between two requests. A scheduled function sends what the requests wrote, and stops before the platform would cut it off.',
        kind: 'code',
        code: `// src/outbox.cron.ts: every minute, by the platform's scheduler
export async function relayOutbox(): Promise<void> {
  const deadline = new Date(Date.now() + 50_000); // the function has 60 s
  const sent = await outboxes.get().tick(deadline);
  log.info('outbox relayed', { sent });
}`,
        result:
          'Every full batch is followed by the next until the table is empty or the deadline came.',
      },
    ],
    nest: 'A `@Cron` method that polls, started with the app whether or not its start succeeded.',
  },
  {
    id: 'operations',
    level: 'scale',
    principles: ['12f-11'],
    label: 'Metrics, health and what waits',
    summary:
      '`outbox_messages_total{outbox, target, outcome}` counts every try of a relay: `sent`, `failed` (a counted failure that will be tried again) and `parked`. `outbox_backlog{outbox}` is a gauge of the messages not parked (due, waiting for a retry or claimed), set when the health check runs. A health check per outbox, `outbox-<name>`, reads the backlog and the parked count: it is `DOWN` while the outbox holds a parked message. It is not critical: the service turns `DEGRADED`, Kubernetes keeps the pod in service, and an operator looks.\n\n**What to alert on.** A parked count above zero (somebody must decide), and a backlog that only grows (the relay is not sending: the target is down, or the table was not made). `outbox.stats()` answers both numbers to code, for an admin page or a test.\n\n**The log.** A parked message is one error line with the outbox, the message’s id, its target and the class name of the failure; never the payload.',
    examples: [],
    nest: 'Whatever the hand-written poller logs.',
  },
  {
    id: 'own-store',
    level: 'extend',
    principles: ['solid-o', 'solid-l'],
    label: 'A store of your own',
    summary:
      'An outbox opens no connection of its own: it writes into the connection of the business data, in the caller’s transaction there. So it is no data source with a pool and a config section; it is a store plugged into the area, like the store of a lock. `OutboxStore` is the contract: `open()`, `write(tx, drafts)` in the caller’s transaction, `claim(owner, limit, leaseMs)` (due messages, oldest first, never one behind an older unsent message of its order key), `delete(id, owner)` and `release(id, owner)` for the holder of a claim only, `fail(id, owner, { attempts, name, retryAfterMs? })` (parked when `retryAfterMs` is missing), `stats()`, and optionally `planSchema()` and `applySchema()` for the schema step. Claims must be atomic per message across pods, and leases counted by the store’s clock where it has one.\n\n**Attaching it.** `outboxes.attach(name, store, options?)`; a store package wraps that in a setup (`OutboxSql.create(name).configure(...).attach()`).\n\n**The suite.** `outboxStoreSuite(name, open)` of `@leyyo/outbox-testing/suite` runs the nine tests every store passes (outbox-t27 to outbox-t35): a message claimed once with every field, oldest first up to the limit, delete and release only by the holder, a failed message waiting for its retry with its attempts counted, a parked one never claimed, a message waiting behind an older one of its key (parked included) and going once that was sent, and many relays claiming at once with each message going to exactly one. It passed on the memory store, SQLite, PostgreSQL and MySQL. `outboxDraft(fields)` of `@leyyo/outbox-testing` makes a message for a test.',
    examples: [
      {
        id: 'outbox-messages-own-store',
        title: 'The tests of a store on another database',
        intro:
          'A team keeps its orders in a database the platform has no outbox store for. It writes the store against the contract and runs the shared suite on it; `open` answers an empty store per test.',
        kind: 'code',
        code: `// test/acme-store.test.ts
import { outboxStoreSuite } from '@leyyo/outbox-testing/suite';

outboxStoreSuite('acme', async () => {
  const store = await openEmptyAcmeStore(); // an OutboxStore with no messages
  return { store, inTransaction: (work) => acme.transaction((tx) => work(tx)) };
});

// src/main.ts
outboxes.attach('main', acmeOutboxStore({ connection: 'main' }), { batchSize: 50 });`,
        result:
          'outbox-t27 to outbox-t35 run on the new store; a store that passes behaves as the SQL one does.',
      },
    ],
    nest: 'No contract to implement and no suite to pass.',
  },
  {
    id: 'not-yet',
    level: 'extend',
    label: 'Not built yet',
    summary:
      '`@leyyo/outbox` and `@leyyo/outbox-testing` are stable and follow semantic versioning; `@leyyo/outbox-sql` is experimental (0.x): it works and is tested on its databases, with no stability promise yet.\n\n**Planned and not there.** A store on the document databases (`@leyyo/outbox-document`, in the transaction of the write). The outbox of `@leyyo/entity`, which today keeps the events of its records in its own store with a relay of its own, moving onto this contract; until then it works as its page describes, and a service may use it next to this one. Hooks around a send (before, after, parked). `SKIP LOCKED` claims on PostgreSQL and MySQL, only if a measurement shows the conditional update is the limit.',
    examples: [],
    nest: 'Nothing to compare.',
  },
];

/** The packages of the outbox. */
export const OUTBOX_MESSAGES_PACKAGES: readonly { pkg: string; what: string }[] = [
  {
    pkg: '@leyyo/outbox',
    what: '`outboxes`, the relay, `OutboxHost`, the targets (`outboxTargets`), the memory store, the settings and the metrics',
  },
  {
    pkg: '@leyyo/outbox-sql',
    what: 'the store on a connection of `@leyyo/sql`: PostgreSQL, MySQL and SQLite (`OutboxSql`)',
  },
  {
    pkg: '@leyyo/outbox-testing',
    what: 'a dev dependency: `outboxStoreSuite`, the tests every store passes, and `outboxDraft`',
  },
];

/** The calls of `outboxes` and of an outbox. */
export const OUTBOX_MESSAGES_MEMBERS: readonly { member: string; does: string }[] = [
  {
    member: 'outboxes.get(name?)',
    does: 'the outbox of a name, `main` by default; without an attached `main` a memory one is made',
  },
  { member: 'outboxes.find(name?)', does: 'the outbox or `undefined`; makes none' },
  { member: 'outboxes.names', does: 'the names of the outboxes' },
  {
    member: 'outboxes.attach(name, store, options?)',
    does: 'adds an outbox on a store; the setups of the store packages call it',
  },
  {
    member: 'outboxes.attachMemory(name?, options?)',
    does: 'adds a memory outbox, with `memory: { reason }` outside development and test',
  },
  {
    member: 'outboxes.open() / start() / stop(timeoutMs?)',
    does: 'what `OutboxHost` calls in the start, once it succeeded, and at drain',
  },
  {
    member: 'outboxes.planSchema() / applySchema()',
    does: 'what the schema step `outbox` would make, and making it',
  },
  {
    member: 'outbox.in(tx?)',
    does: 'a writer in the caller’s transaction; without one, outside any',
  },
  {
    member: 'writer.publish(topic, data, options?)',
    does: 'a broker message: `connection`, `key`, `dataVersion`, `headers`; answers the message’s id',
  },
  {
    member: 'writer.enqueue(queue, input, options?)',
    does: 'a queue job, its input that of `add`: `connection`, `orderKey`; answers the id',
  },
  {
    member: 'writer.emit(type, data, options)',
    does: 'a webhook through `@leyyo/webhook`: `owner` (needed), `key`, `orderKey`; answers the id',
  },
  {
    member: 'writer.call(client, method, path, options?)',
    does: 'an HTTP call through a client of `@leyyo/http`: `body`, `query`, `headers`, `orderKey`; answers the id',
  },
  {
    member: 'writer.send(target, destination, payload, options?)',
    does: 'a message for a target of `outboxTargets.define`: `connection`, `orderKey`; answers the id',
  },
  { member: 'outbox.runOnce()', does: 'sends one batch by hand; answers how many it sent' },
  {
    member: 'outbox.tick(deadline?)',
    does: 'sends batches until one is not full, for a platform cron',
  },
  { member: 'outbox.stats()', does: '`{ backlog, parked }`' },
  {
    member: 'outbox.name / storeName',
    does: 'its name, and its store’s for logs (`memory`, `sql:main`)',
  },
  {
    member: 'outboxTargets.define(name, { send })',
    does: 'a target of the application’s own; `has(name)` and `get(name)` read them',
  },
];

/** The environment keys and the settings. */
export const OUTBOX_MESSAGES_KEYS: readonly { key: string; initial: string; does: string }[] = [
  {
    key: 'OUTBOX_SCHEMA_ON_START',
    initial: '`SCHEMA_ON_START` of the core',
    does: 'makes the tables at the start',
  },
  {
    key: 'OUTBOX_MEMORY_REASON',
    initial: '',
    does: 'lets memory outboxes run outside development and test, with the reason',
  },
  {
    key: 'leyyo.outbox.OutboxSettings.batchSize',
    initial: '100',
    does: 'messages a relay claims per round',
  },
  {
    key: 'leyyo.outbox.OutboxSettings.intervalMs',
    initial: '1000',
    does: 'the wait between rounds when nothing was due',
  },
  {
    key: 'leyyo.outbox.OutboxSettings.maxAttempts',
    initial: '10',
    does: 'failures before a message is parked',
  },
  {
    key: 'leyyo.outbox.OutboxSettings.retryMs',
    initial: '1000',
    does: 'the first wait after a failure, doubled up to 5 minutes',
  },
  { key: 'leyyo.outbox.OutboxSettings.leaseMs', initial: '60000', does: 'how long a claim holds' },
];

/** The other exported names: constants, config classes and types, for whoever reads the types. */
export const OUTBOX_MESSAGES_NAMES: readonly { name: string; pkg: string; what: string }[] = [
  {
    name: 'OUTBOX_DEFAULT_NAME',
    pkg: '@leyyo/outbox',
    what: '`main`, the outbox of `outboxes.get()`',
  },
  {
    name: 'OUTBOX_EVENT_ID_HEADER',
    pkg: '@leyyo/outbox',
    what: '`event-id`, the header that carries a message’s id',
  },
  {
    name: 'OUTBOX_IDEMPOTENCY_HEADER',
    pkg: '@leyyo/outbox',
    what: '`Idempotency-Key`, the header of a `call` that carries the message’s id unless the call gives its own',
  },
  {
    name: 'OutboxCallMethod, OutboxCallMethodItems',
    pkg: '@leyyo/outbox',
    what: 'the methods of a `call`: `POST`, `PUT`, `PATCH`, `DELETE`',
  },
  {
    name: 'OUTBOX_SQL_TABLE',
    pkg: '@leyyo/outbox-sql',
    what: '`leyyo_outbox`, the table when `table` is not given',
  },
  {
    name: 'OutboxSettings',
    pkg: '@leyyo/outbox',
    what: 'the settings class (`leyyo.outbox.OutboxSettings`), changeable while the service runs',
  },
  {
    name: 'OutboxSchemaConfig',
    pkg: '@leyyo/outbox',
    what: 'the config class of `OUTBOX_SCHEMA_ON_START`, read on demand',
  },
  {
    name: 'OutboxMemoryConfig',
    pkg: '@leyyo/outbox',
    what: 'the config class of `OUTBOX_MEMORY_REASON`, read on demand',
  },
  {
    name: 'memoryOutboxStore()',
    pkg: '@leyyo/outbox',
    what: 'a new memory store, for `outboxes.attach(name, memoryOutboxStore())` in a test',
  },
  {
    name: 'outboxMetrics',
    pkg: '@leyyo/outbox',
    what: '`finished(outbox, target, outcome)` and `backlog(outbox, count)` (`OutboxMetrics`), for a relay of a store’s own',
  },
  {
    name: 'Outboxes, Outbox, OutboxWriter',
    pkg: '@leyyo/outbox',
    what: 'the types of `outboxes`, of an outbox and of `in(tx)`',
  },
  {
    name: 'OutboxPublishOptions, OutboxEnqueueOptions, OutboxEmitOptions, OutboxCallOptions, OutboxSendOptions',
    pkg: '@leyyo/outbox',
    what: 'the options of the three writes',
  },
  {
    name: 'OutboxAttachOptions, OutboxRelayOptions',
    pkg: '@leyyo/outbox',
    what: 'the options of `attach`: the relay’s tuning (`batchSize`, `intervalMs`, `maxAttempts`, `retryMs`, `leaseMs`) and `memory: { reason }`',
  },
  {
    name: 'OutboxSqlOptions',
    pkg: '@leyyo/outbox-sql',
    what: 'the options of `OutboxSql.configure`: `sql`, `table` and the relay’s tuning',
  },
  {
    name: 'OutboxTargets, OutboxTarget, OutboxMessage',
    pkg: '@leyyo/outbox',
    what: 'the types of `outboxTargets`, of a target and of the message its `send` gets (`id`, `connection`, `destination`, `payload`)',
  },
  {
    name: 'OutboxStore, OutboxTransaction',
    pkg: '@leyyo/outbox',
    what: 'the contract of a store and the transaction it takes (an object; each store says which)',
  },
  {
    name: 'OutboxDraft, OutboxRow, OutboxStats',
    pkg: '@leyyo/outbox',
    what: 'a message as it is written, as a relay claimed it (with `attempts`), and `{ backlog, parked }`',
  },
  {
    name: 'OutboxSuiteSubject',
    pkg: '@leyyo/outbox-testing',
    what: 'what `open` of `outboxStoreSuite` answers: `{ store, inTransaction? }`',
  },
];
