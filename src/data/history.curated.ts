/**
 * The record history page (`/history/`): leyyo/history-mono, the history service that listens to
 * the record events of leyyo/entity-mono, keeps them append-only in SQL and serves them, the
 * contract `HistoryApi` with its remote `HistoryRemote` (`@leyyo/history-contracts`) and the DTOs
 * and literals of `@leyyo/history-types`. The examples run the service in memory as its own tests
 * do: the test kit of `@leyyo/test`, SQLite in memory with the service's migrations and the memory
 * broker of `@leyyo/broker/testing`; the events are published as the outbox relay of entity-mono
 * publishes them, in the context of a request when a correlation id is given (the broker writes it
 * into the `correlation-id` header). The service is an application, not a published package: the
 * examples import its build by its name (`@leyyo/history-service`). Each runs in a process of its own
 * (`node commands/examples.cjs history`, `isolate`); their outputs go into
 * `history.generated.json` without the ids of the entries. The page draws them `natural`
 * (`src/components/natural.ts`): `out('label', expr);` is shown as `console.log(expr);`; the start of
 * the service and the events published to it are hidden lines (`// hide-start` … `// hide-end`), told
 * in the page's intro and in each example's intro.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

/** The imports of the service in memory. */
const APP_IMPORTS = `// hide-start
import { fileURLToPath } from 'node:url';
import { asl, packageAssets } from '@leyyo/core';
import { brokers } from '@leyyo/broker';
import { BrokerMemory } from '@leyyo/broker/testing';
import { entityNames } from '@leyyo/entity';
import { HistoryStore } from '@leyyo/history-service';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test';
// hide-end
import type { HistoryList } from '@leyyo/history-types';`;

/** The service in memory, as its tests start it, and a publish as the outbox relay does it. */
const APP = `// hide-start
// The service with SQLite and the memory broker in place of PostgreSQL and Kafka (its tests do the same)
const service = new URL('./assets', import.meta.resolve('@leyyo/history-service'));
const app = await testKit.app({
  config: { HISTORY_ENTITIES: 'velo.catalog.Bike;velo.orders.Order', SQL_MIGRATE_ON_START: 'true' },
  http: { contextPath: 'history-service' },
  setup: () => {
    packageAssets.useAppDir(fileURLToPath(service)); // its migrations: V001__histories.sql to V004__histories_event_isolation.sql
    SqlSqlite.create().configure({ file: ':memory:' }).attach();
    BrokerMemory.create().configure({}).attach();
  },
});
void HistoryStore; // the import loads the service's classes: its setup, consumer, store and controller
/** What the outbox relay of entity-mono does for every write of a record; in the context of the request \`correlationId\` when given. */
const publish = async (event: string, data: Record<string, unknown>, correlationId?: string): Promise<void> => {
  const broker = brokers.get() as BrokerMemory;
  const produce = () => broker.publish(entityNames.eventTopic(String(data['entity']), event), { key: \`\${String(data['entity'])}:\${String(data['id'])}\`, data });
  await (correlationId === undefined ? produce() : asl.run('http', produce, { correlationId })); // the broker writes it into the correlation-id header
  await broker.drain();
};
const at = (minute: number): string => new Date(Date.UTC(2026, 10, 20, 9, minute)).toISOString();
// hide-end`;

/** The five events of one bike, written by a branch manager and removed by the trash purge. */
const LIFECYCLE = `// hide-start
const BIKE = 'velo.catalog.Bike';
// createdBy / updatedBy of the record: Defne in the back office, through a route of it
const by = (source: string) => ({ user: 'defne-yildirim', client: 'velo-backoffice', kind: 'http', source });
await publish('record-created', { entity: BIKE, id: 'bike-1', revision: 1, at: at(1), by: by('POST /bikes'), isSystem: false, values: { status: { after: 'in-stock' } } }, 'req-stock-in');
await publish('record-updated', { entity: BIKE, id: 'bike-1', revision: 2, at: at(2), by: by('PATCH /bikes/:id'), isSystem: false, fields: ['status'], values: { status: { before: 'in-stock', after: 'sold' } } }, 'req-checkout-77');
await publish('record-trashed', { entity: BIKE, id: 'bike-1', revision: 3, at: at(3), by: by('DELETE /bikes/:id'), trashId: 'trash-1' }, 'req-checkout-77');
await publish('record-recovered', { entity: BIKE, id: 'bike-1', revision: 4, at: at(4), by: by('POST /trash/:trashId/recover'), trashId: 'trash-1' });
await publish('record-removed', { entity: BIKE, id: 'bike-1', revision: 5, at: at(5), by: {}, isSystem: true });
// hide-end`;

/** What the five events of bike-1 are, for the intros. */
const BIKE_1 =
  '`bike-1` was created by Defne (`defne-yildirim`) in the back office, sold in the request `req-checkout-77`, trashed in the same request, recovered, then removed by the trash purge; hidden lines publish its five events.';

export const HISTORY_SECTIONS: readonly PiiSink[] = [
  {
    id: 'record-history',
    level: 'beginner',
    principles: ['separation-of-concerns', 'single-source'],
    label: 'The history of a record',
    summary:
      "Every write of a record of `@leyyo/entity` leaves a lifecycle event in the outbox, in the transaction of the write, and the relay publishes it on a topic of its entity: `{entity}.record-created`, `.record-updated`, `.record-trashed`, `.record-recovered`, `.record-removed`. The history service subscribes to the five topics of every entity of `HISTORY_ENTITIES` and keeps each event as an entry, append-only: nothing is ever updated or deleted. `GET /histories/{entity}/{recordId}` answers the history of one record, the newest first (by `at`, then `revision`), as `{ items, pagination }`. An entry (`HistoryEntry`) tells what happened (`event`), the record's `revision` after the write, when (`at`, ISO 8601 in UTC, the time of the write, not of the arrival), who (`by`: the `SysUser` the repository wrote into `createdBy` / `updatedBy`, as ids: `{ user, client, actor, kind, source }`, the user, the client of the token, who acts for the user, the kind of the call and what it was, `http` and `PATCH /bikes/:id`, `cron` and its job, `event` and its topic; each part left out when empty, `{}` when nothing was known), whether the repository wrote it on its own (`isSystem`: a job, a cascade, the trash purge), the isolation values, the trash id, the changed stored fields of an update (`fields`), the `@InHistory` fields with their values `before` and `after`, and `correlationId`: the correlation id of the request that wrote the record (from the `correlation-id` header of the event; missing when it had none), so an entry leads to the logs and traces of that request. Only the fields marked `@InHistory` carry values; the others show up by name in `fields`. `by` is answered as the event said it: ids, never named by the service, since a name kept in the history would go stale. Every write is there, also those of jobs and cascades, since the event is written with the record and not by the code around it.",
    examples: [
      {
        id: 'history-record',
        title: 'The history of a bike',
        intro: BIKE_1,
        kind: 'run',
        logs: false,
        code: `${APP_IMPORTS}
${APP}
${LIFECYCLE}

const reply = await app.inject({ method: 'GET', path: '/history-service/histories/velo.catalog.Bike/bike-1' });
const { items, pagination } = reply.body as HistoryList;
out('events', items.map((entry) => \`\${entry.revision} \${entry.event}\`));
out('pagination', pagination);`,
      },
      {
        id: 'history-record-sale',
        title: 'Who sold the reserved e-bike?',
        intro: 'The update of the status, in the same history.',
        kind: 'run',
        logs: false,
        code: `${APP_IMPORTS}
${APP}
${LIFECYCLE}

const reply = await app.inject({ method: 'GET', path: '/history-service/histories/velo.catalog.Bike/bike-1' });
const { items } = reply.body as HistoryList;
const sale = items.find((entry) => entry.event === 'record-updated')!;
out('sale.at', sale.at);
out('sale.by', sale.by);
out('sale.values', sale.values);
out('sale.correlationId', sale.correlationId);`,
      },
      {
        id: 'history-record-removal',
        title: 'The removal, by the trash purge',
        intro: 'The newest entry: a job of the repository, with no user and no request.',
        kind: 'run',
        logs: false,
        code: `${APP_IMPORTS}
${APP}
${LIFECYCLE}

const reply = await app.inject({ method: 'GET', path: '/history-service/histories/velo.catalog.Bike/bike-1' });
const { items } = reply.body as HistoryList;
const [removal] = items;
out('removal.by', removal!.by);
out('removal.isSystem', removal!.isSystem);
out('removal.correlationId', removal!.correlationId);`,
      },
    ],
    nest: 'An audit table written by hand from every service method that changes a record (and forgets some), or a TypeORM subscriber that sees only what goes through TypeORM, in each service’s own database and shape.',
  },
  {
    id: 'remote',
    level: 'beginner',
    principles: ['single-source'],
    label: 'Reading it from another service',
    summary:
      '`@leyyo/history-contracts` holds the contract, `HistoryApi` of `@leyyo/common-http`, and its remote `HistoryRemote` of `@leyyo/http`; the service serves the same class (`HistoryController extends HistoryApi`), so the remote and the server cannot drift apart. A service that reads the history injects `HistoryRemote` and calls `record(query)` (a `HistoryRecordQuery`: `entity`, `recordId`, `limit`, `offset`) or `filter(request)` (a `HistoryFilter`); both answer an `HttpList` of `HistoryEntryDto`. The remote reads its address from `HistoryRemoteConfig` (`HISTORY_REMOTE_BASE_URL`, the service with its context path), an on-demand section, so only a service that uses the remote sets it; it needs a provider of the `http-client` area (`@leyyo/http-axios`, ...), and each call waits at most 5 seconds. The paging follows the list rules: `limit` 20 by default, 1 to 100, and `offset` 0 or more; a value out of range is corrected, never refused, and `pagination` says what was used.',
    examples: [
      {
        id: 'history-paging',
        title: 'A page of the history',
        intro: `${BIKE_1} The remote sends the same request; here it goes to the server in memory.`,
        kind: 'run',
        logs: false,
        code: `${APP_IMPORTS}
${APP}
${LIFECYCLE}

const reply = await app.inject({ method: 'GET', path: '/history-service/histories/velo.catalog.Bike/bike-1?limit=2&offset=1' });
const { items, pagination } = reply.body as HistoryList;
out('events', items.map((entry) => entry.event));
out('pagination', pagination);`,
      },
      {
        id: 'history-paging-range',
        title: 'A window out of range',
        intro: 'Corrected, never refused: at most 100, from 0.',
        kind: 'run',
        logs: false,
        code: `${APP_IMPORTS}
${APP}
${LIFECYCLE}

const reply = await app.inject({ method: 'GET', path: '/history-service/histories/velo.catalog.Bike/bike-1?limit=500&offset=-5' });
const { pagination } = reply.body as HistoryList;
out('pagination', pagination);`,
      },
      {
        id: 'history-paging-empty',
        title: 'A record never written',
        intro: 'An empty list, not a 404.',
        kind: 'run',
        logs: false,
        code: `${APP_IMPORTS}
${APP}

const reply = await app.inject({ method: 'GET', path: '/history-service/histories/velo.catalog.Bike/bike-never-written' });
const { items, pagination } = reply.body as HistoryList;
out('items', items);
out('pagination', pagination);`,
      },
      {
        id: 'history-inject',
        title: 'A class of the reading service',
        intro: 'The remote is injected like any class; the setup is one key.',
        kind: 'code',
        code: `// .env of the back office: HISTORY_REMOTE_BASE_URL=http://history-service:7252/history-service
import { Inject, Injectable } from '@leyyo/core';
import { HistoryRecordQuery, HistoryRemote } from '@leyyo/history-contracts';

@Injectable()
export class BikeAudit {
  @Inject(HistoryRemote) private accessor _history!: HistoryRemote;

  lastChanges(bikeId: string) {
    const query = Object.assign(new HistoryRecordQuery(), { entity: 'velo.catalog.Bike', recordId: bikeId, limit: 5 });
    return this._history.record(query);
  }
}`,
        result:
          'Five entries of the bike, the newest first, with their pagination (`{ limit: 5, offset: 0, total: 5 }`); an `http-client` provider (`@leyyo/http-axios`, ...) must be attached in `main.ts`, and a call that takes more than 5 seconds fails.',
      },
    ],
    nest: 'An HTTP client and its DTOs written again in every service that reads the audit table, if it can be read from outside at all.',
  },
  {
    id: 'filter',
    level: 'beginner',
    principles: ['secure-by-default'],
    label: 'Finding entries: the filter',
    summary:
      "`POST /histories/filter?limit=&offset=` takes a `FilterRequest` in its body: conditions joined with AND on `entity`, `recordId` and `byUser` (texts: `eq`, `in`, `starts`, `ends`, `contains`, the ranges, each with its `not-`, and `null` / `not-null` on `byUser`), `event` (`eq`, `not-eq`, `in`, `not-in` with values of `HistoryEvent`), `at` (ISO 8601 times: `eq`, `not-eq`, `gt`, `gte`, `lt`, `lte`, `between`, `not-between`), `isSystem` (`true`, `false`, `eq`, `not-eq`) and `correlationId` (`eq` and `in` only, on its own index: every entry that one request wrote); `byUser` is the only part of `by` a filter takes (the client, the actor, the kind and the source are answered, not filtered); `query` looks in the entity, the record id, the event and the user, case-insensitive; `orderBy` takes `at` and `revision` (the newest first without it). Every name and operator is checked against an allow list by the field's type, and every value becomes a parameter of the statement, never text of it: any other name, operator, value or direction is a 400 `BadRequestError`. On the wire its message is only the text of the class (`Bad Request`, localized): `@leyyo/core` never sends the handler's own message to the caller. What was refused is in the params: `field`, the path (`where.0.name`, `where.0.op`, `where.0.values`, `orderBy.0.direction`, ...), and the refused `value` (for values that do not fit, the `op` they came with). The specific message (`where.0.op is not an operator of event; it takes eq, not-eq, in, not-in`) is only in the service's `debug` log (`handler refused the call`). The answer is the same list as the record's history, with the total of all matching entries.",
    examples: [
      {
        id: 'history-filter',
        title: 'The trash of the bikes since the morning',
        intro: `${BIKE_1} The oldest first.`,
        kind: 'run',
        logs: false,
        code: `${APP_IMPORTS}
${APP}
${LIFECYCLE}

const reply = await app.inject({
  method: 'POST',
  path: '/history-service/histories/filter?limit=20',
  body: {
    where: [
      { name: 'entity', op: 'eq', values: ['velo.catalog.Bike'] },
      { name: 'event', op: 'in', values: ['record-trashed', 'record-recovered', 'record-removed'] },
      { name: 'at', op: 'gte', values: ['2026-11-20T09:00:00Z'] },
    ],
    orderBy: [{ name: 'at', direction: 'asc' }],
  },
});
const { items } = reply.body as HistoryList;
out('events', items.map((entry) => entry.event));`,
      },
      {
        id: 'history-filter-system',
        title: 'What the system did on its own',
        intro: 'Jobs, cascades and the trash purge.',
        kind: 'run',
        logs: false,
        code: `${APP_IMPORTS}
${APP}
${LIFECYCLE}

const reply = await app.inject({
  method: 'POST',
  path: '/history-service/histories/filter?limit=20',
  body: { where: [{ name: 'isSystem', op: 'true' }] },
});
const { items } = reply.body as HistoryList;
out('events', items.map((entry) => entry.event));`,
      },
      {
        id: 'history-filter-query',
        title: 'A search for a user',
        intro: 'The search box of the audit page; case does not matter.',
        kind: 'run',
        logs: false,
        code: `${APP_IMPORTS}
${APP}
${LIFECYCLE}

const reply = await app.inject({
  method: 'POST',
  path: '/history-service/histories/filter?limit=20',
  body: { query: 'YILDIRIM' },
});
const { items } = reply.body as HistoryList;
out('events', items.map((entry) => entry.event));`,
      },
      {
        id: 'history-filter-correlation',
        title: 'What one request did',
        intro: 'The correlation id of a request found in the logs.',
        kind: 'run',
        logs: false,
        code: `${APP_IMPORTS}
${APP}
${LIFECYCLE}

const reply = await app.inject({
  method: 'POST',
  path: '/history-service/histories/filter?limit=20',
  body: { where: [{ name: 'correlationId', op: 'eq', values: ['req-checkout-77'] }] },
});
const { items } = reply.body as HistoryList;
out('events', items.map((entry) => entry.event));`,
      },
      {
        id: 'history-filter-refused',
        title: 'A filter on the client',
        intro: '`byUser` is the only part of `by` a filter takes.',
        kind: 'run',
        logs: false,
        code: `${APP_IMPORTS}
${APP}

const reply = await app.inject({
  method: 'POST',
  path: '/history-service/histories/filter',
  body: { where: [{ name: 'byClient', op: 'eq', values: ['velo-backoffice'] }] },
});
const error = reply.body as { name: string; message: string; params: Record<string, unknown> };
out('reply.status', reply.status);
out('error.name', error.name);
out('error.message', error.message);
out('error.params', error.params);`,
      },
    ],
    nest: 'Query parameters parsed by hand into a `where` of the ORM, and a field or operator nobody checked reaching the query.',
  },
  {
    id: 'delivery',
    level: 'expert',
    label: 'At least once, in any order',
    summary:
      'The relay and the broker deliver at least once, so the same event may come twice: an entry is unique by `(entity, record_id, revision, event)` in its isolation (an entry without one counts as an empty isolation), and a second copy is dropped (`INSERT ... ON CONFLICT DO NOTHING`), logged at debug. Events of one record keep their order on the broker (their key is the record’s URN, `{entity}:{id}`), but the history never depends on it: entries are read by `at` and `revision`, so an event that comes late takes its place. The isolation is part of the key since record ids may repeat across tenants (a counter id): the same event of record `42` in two tenants is two entries, never one copy dropped. Data that is not a record event (another shape, a topic of another kind) is skipped, with a `warn` line of `leyyo.entity.EntityEventCheck` for another shape, and the consumer goes on with the next message. An event without a time takes the time it is kept. An event of an older `@leyyo/entity` (before 2.0.28), still in an outbox or a topic, carries who wrote as the tuple `[client, user?, actor?]`; it is read too and kept as the same parts, without `kind` and `source`. The correlation id of the message (its `correlation-id` header, which the broker writes from the context of the request that wrote the record) is kept with the entry, answered as `correlationId` and found by the filter (`eq`, `in`), so a row can be tied to the request that made it; an event without the header has none.',
    examples: [
      {
        id: 'history-delivery',
        title: 'An event twice, and one late',
        intro:
          'The broker sends an update of `bike-2` again after a retry; its creation comes after it, from a pod still on an older `@leyyo/entity`, with who wrote as the tuple `[client, user]`. The hidden `publish` does what the outbox relay does.',
        kind: 'run',
        logs: false,
        code: `${APP_IMPORTS}
${APP}

const BIKE = 'velo.catalog.Bike';
const by = { user: 'defne-yildirim', client: 'velo-backoffice', kind: 'http', source: 'PATCH /bikes/:id' };
const updated = { entity: BIKE, id: 'bike-2', revision: 2, at: at(2), by, isSystem: false, fields: ['status'], values: { status: { before: 'in-stock', after: 'reserved' } } };
await publish('record-updated', updated);
await publish('record-updated', updated); // the same event again
await publish('record-created', { entity: BIKE, id: 'bike-2', revision: 1, at: at(1), by: ['velo-backoffice', 'defne-yildirim'], isSystem: false });

const reply = await app.inject({ method: 'GET', path: '/history-service/histories/velo.catalog.Bike/bike-2' });
const { items } = reply.body as HistoryList;
out('events', items.map((entry) => \`\${entry.revision} \${entry.event}\`));
out('created by', items[1]!.by);`,
      },
      {
        id: 'history-delivery-skipped',
        title: 'Data that is not a record event',
        intro: 'Skipped with a `warn` line; the consumer goes on with the next message.',
        kind: 'run',
        logs: false,
        code: `${APP_IMPORTS}
${APP}

await publish('record-created', { entity: 'velo.catalog.Bike', id: 'bike-3' });

const reply = await app.inject({ method: 'GET', path: '/history-service/histories/velo.catalog.Bike/bike-3' });
const { pagination } = reply.body as HistoryList;
out('total', pagination.total);`,
      },
      {
        id: 'history-isolation',
        title: 'Bike 42 of two branches',
        intro:
          'Each branch numbers its bikes with a counter, so both have a `bike-42`; their creations are two events, not one sent twice. Beşiktaş’s arrives twice.',
        kind: 'run',
        logs: false,
        code: `${APP_IMPORTS}
${APP}

const created = { entity: 'velo.catalog.Bike', id: 'bike-42', revision: 1, at: at(1), by: { user: 'defne-yildirim', client: 'velo-backoffice' }, isSystem: false };
await publish('record-created', { ...created, isolation: { branch: 'kadikoy' } });
await publish('record-created', { ...created, isolation: { branch: 'besiktas' } });
await publish('record-created', { ...created, isolation: { branch: 'besiktas' } }); // a second copy

const reply = await app.inject({ method: 'GET', path: '/history-service/histories/velo.catalog.Bike/bike-42' });
const { items, pagination } = reply.body as HistoryList;
out('total', pagination.total);
out('branches', items.map((entry) => entry.isolation?.['branch']).sort());`,
      },
    ],
    nest: 'A consumer of your own that inserts every message, so a retry writes the row twice, and an order of arrival that becomes the order of the audit.',
  },
  {
    id: 'protected-values',
    level: 'expert',
    principles: ['privacy-by-design'],
    label: 'Personal and encrypted values',
    summary:
      'A field that is `@InHistory` and `@Pii` or `@Encrypted` leaves the service of the record only protected: `@leyyo/entity` writes its value into the event as a payload of `@leyyo/protect` (the purpose `entity.history.<FQN>.<field>`, one nested purpose per isolation value) and marks it `isProtected`. The history service keeps it as it came and answers it so; it holds no key ring and never shows such a value in clear, so a copy of its database leaks no personal data. Showing protected values to callers with a permission, through a key ring, is planned. An entity with such a field fails at start when the service of the record has no data protection set up, so a value never goes out in clear by mistake.',
    examples: [
      {
        id: 'history-protected',
        title: 'An order with the e-mail of its customer',
        intro: 'The e-mail comes as a payload and goes out as one; the total is a plain value.',
        kind: 'run',
        logs: false,
        code: `${APP_IMPORTS}
${APP}

const payload = 'AQAAAAIx…'; // a payload of @leyyo/protect, as entity-mono writes a @Pii value (cut here)
await publish('record-created', {
  entity: 'velo.orders.Order',
  id: 'order-1042',
  revision: 1,
  at: at(10),
  by: { client: 'velo-web-shop', actor: 'checkout', kind: 'event', source: 'velo.shop.checkout-completed' },
  isolation: { branch: 'velo-istanbul' },
  values: { email: { after: payload, isProtected: true }, total: { after: 1499 } },
});

const reply = await app.inject({ method: 'GET', path: '/history-service/histories/velo.orders.Order/order-1042' });
const { items } = reply.body as HistoryList;
const [entry] = items;
out('entry.values', entry!.values);
out('entry.by', entry!.by);`,
      },
    ],
    nest: 'The audit table copies the column as it is, personal data included, or the team leaves the column out of the audit.',
  },
  {
    id: 'running',
    level: 'expert',
    principles: ['12f-3', '12f-4'],
    label: 'Running the service',
    summary:
      "The service (`@leyyo/history-service`, an application on `@leyyo/server`, never published) runs on PostgreSQL (`@leyyo/sql-postgres`, the connection `main`, `SQL_POSTGRES_*`) and a broker chosen by `HISTORY_BROKER_DRIVER`: `kafka` (the default, `@leyyo/broker-kafka`), `nats` or `rabbitmq`, each reading its own `BROKER_*` keys; only the chosen driver's package is loaded. Kafka is the default since it keeps the order of the events of one record and keeps messages for a new group to read from the beginning. `HistoryAppSetup` attaches the HTTP server, the database and the broker at bootstrap, before `SqlHost` and `BrokerHost` open them, and keeps what was attached before the start (what tests attach). `HistoryConsumer` subscribes once the brokers are open and the migrations ran, as one consumer of the purpose `history` (the group `history-service.history`), from the oldest message the broker keeps for a new group (`HISTORY_FROM_BEGINNING`, on by default), so a new service keeps what was published before it started, as far as the broker keeps it; it stops before the brokers close, and does not subscribe in a task of `leyyo run`. An FQN whose topics a broker would refuse fails the bootstrap (`leyyo.entity.invalid-topic-fqn`). The table comes from the migrations of `@leyyo/sql-migrate` (`V001__histories.sql`, the table, `V002__histories_correlation.sql`, the index on the correlation id, `V003__histories_by_kind.sql`, the columns `by_kind` and `by_source` of who wrote, and `V004__histories_event_isolation.sql`, the isolation in the key of an event; for PostgreSQL and SQLite), run at start with `SQL_MIGRATE_ON_START=true` or by `leyyo run sql.migrate`. The routes have no permissions yet: run it behind the gateway, never open to the internet.",
    examples: [
      {
        id: 'history-env',
        title: 'The .env of the service',
        intro:
          'The containers of the Docker catalog: `docker start my-postgres my-kafka`, then `leyyo start -w service`.',
        kind: 'code',
        code: `HISTORY_ENTITIES=velo.orders.Order;velo.catalog.Bike
HISTORY_FROM_BEGINNING=true
HISTORY_BROKER_DRIVER=kafka
BROKER_KAFKA_BROKERS=localhost:9094
SQL_POSTGRES_HOST=127.0.0.1
SQL_POSTGRES_PORT=5432
SQL_POSTGRES_DATABASE=leyyo_test
SQL_POSTGRES_USER=yelmer
SQL_POSTGRES_PASSWORD=<secret>
SQL_MIGRATE_ON_START=true
PRJ_PORT=7252
PRJ_CONTEXT_PATH=history-service`,
        source: 'history-mono/workspaces/service/.env.example',
        result:
          '`GET http://localhost:7252/history-service/histories/velo.catalog.Bike/bike-1?limit=20` and `POST .../histories/filter`; the ten record topics subscribed by the group `history-service.history`.',
      },
      {
        id: 'history-table',
        title: 'The table',
        intro:
          'One table, append-only, grown by four migrations; the same on PostgreSQL and SQLite.',
        kind: 'code',
        code: `CREATE TABLE histories (
  id UUID PRIMARY KEY,
  entity TEXT NOT NULL,
  record_id TEXT NOT NULL,
  event TEXT NOT NULL,
  revision INTEGER NOT NULL,
  at TIMESTAMPTZ NOT NULL,          -- when the record was written
  recorded_at TIMESTAMPTZ NOT NULL, -- when the service kept it
  by_client TEXT, by_user TEXT, by_actor TEXT,
  is_system BOOLEAN NOT NULL,
  isolation TEXT, trash_id TEXT, fields TEXT, "values" TEXT, -- JSON texts
  correlation_id TEXT,
  CONSTRAINT uq_histories_event UNIQUE (entity, record_id, revision, event)
);
CREATE INDEX ix_histories_record_at ON histories (entity, record_id, at);
CREATE INDEX ix_histories_at ON histories (at);
-- V002__histories_correlation.sql
CREATE INDEX ix_histories_correlation ON histories (correlation_id);
-- V003__histories_by_kind.sql: the kind of the call and what it was (http and PUT /bikes/:id)
ALTER TABLE histories ADD COLUMN by_kind TEXT;
ALTER TABLE histories ADD COLUMN by_source TEXT;
-- V004__histories_event_isolation.sql: record ids may repeat across tenants
ALTER TABLE histories DROP CONSTRAINT uq_histories_event;
CREATE UNIQUE INDEX uq_histories_event
  ON histories (entity, record_id, revision, event, (COALESCE(isolation, '')));`,
        source: 'history-mono/workspaces/service/src/assets/migrations/postgres/main/',
        result:
          'The unique index drops a second copy of an event in its isolation (SQLite builds the table again for V004, since it drops a constraint no other way); the indexes serve the history of a record, a filter by time and a filter by the correlation id (`eq`, `in`). The rows kept before V003 have no kind and no source: their `by` is answered with the parts they have.',
      },
    ],
    nest: 'Each service carries its audit table, its migrations and its writes; nothing is shared.',
  },
  {
    id: 'front-end',
    level: 'guru',
    principles: ['single-source'],
    label: 'The shapes for front ends',
    summary:
      "`@leyyo/history-types` (`x-js-component`) holds the shapes of the API for Node.js and front ends alike, with no runtime dependency: `HistoryEntry` (with its optional `correlationId`), `HistoryValue` (`before`, `after`, `isProtected`), `HistoryList` (`ListResponse<HistoryEntry>` of `@leyyo/entity-types`) and the literal `HistoryEvent` with its list `HistoryEventItems`. An Angular application takes them from here instead of writing them again. `by` is the `SysUser` of `@leyyo/entity-types`, ids only (`{ user, client, actor, kind, source }`, each left out when empty, `{}` when nothing was known); the contracts answer it as `HistoryWriterDto` (`leyyo.history.HistoryWriter`). The texts of the events (`leyyo.history.HistoryEvent` in its `assets/i18n/en.json`) ship with the package; `@leyyo/history-contracts` registers the literal under that FQN, since the types package has no `@leyyo/core`. The DTO classes `HistoryEntryDto`, `HistoryValueDto` and `HistoryWriterDto` of the contracts implement these interfaces, so the server's output whitelist and the front end's type are one shape.",
    examples: [
      {
        id: 'history-types',
        title: 'The events of a select',
        intro:
          'The list a front end shows in a select of the audit page; the texts come from `leyyo.history.HistoryEvent`.',
        kind: 'run',
        logs: false,
        code: `import { HistoryEventItems } from '@leyyo/history-types';

out('HistoryEventItems', HistoryEventItems);`,
      },
      {
        id: 'history-types-row',
        title: 'A row of the audit page',
        intro: 'The entry typed by the package, as the front end receives it.',
        kind: 'run',
        logs: false,
        code: `import type { HistoryEntry } from '@leyyo/history-types';

function rowOf(entry: HistoryEntry): string {
  const who = entry.by.user ?? entry.by.client ?? 'system';
  return \`\${entry.at.slice(0, 16)} \${who}: \${entry.event} \${entry.fields?.join(', ') ?? ''}\`.trim();
}

const entry: HistoryEntry = {
  id: 'h-1',
  entity: 'velo.catalog.Bike',
  recordId: 'bike-1',
  event: 'record-updated',
  revision: 2,
  at: '2026-11-20T09:02:00.000Z',
  by: { user: 'defne-yildirim', client: 'velo-backoffice', kind: 'http', source: 'PATCH /bikes/:id' },
  isSystem: false,
  fields: ['status'],
  values: { status: { before: 'in-stock', after: 'sold' } },
  correlationId: 'req-checkout-77',
};
out('row', rowOf(entry));`,
      },
    ],
    nest: 'The front end writes the audit row’s interface again and keeps it in step by hand.',
  },
];

/** The endpoints of `HistoryApi`, under the context path of the service. */
export const HISTORY_ENDPOINTS: readonly { route: string; input: string; answer: string }[] = [
  {
    route: 'GET /histories/:entity/:recordId',
    input: '`HistoryRecordQuery` (`entity`, `recordId`, `limit`, `offset`)',
    answer: 'the history of one record, the newest first, `{ items, pagination }`',
  },
  {
    route: 'POST /histories/filter',
    input: '`HistoryFilter` (`query`, `where`, `orderBy`); `limit`, `offset` in the query',
    answer: 'the matching entries, the newest first unless sorted; 400 `BadRequestError`',
  },
];
