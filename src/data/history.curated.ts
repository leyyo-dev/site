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
    packageAssets.useAppDir(fileURLToPath(service)); // its migrations: V001__histories.sql to V006__histories_isolation_key.sql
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
/** The HTTP client of the back office, sending to the service in memory. */
const api = {
  get: (path: string) => app.inject({ method: 'GET', path: \`/history-service\${path}\` }),
  post: (path: string, body: unknown) => app.inject({ method: 'POST', path: \`/history-service\${path}\`, body }),
};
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
    level: 'build',
    principles: ['separation-of-concerns', 'single-source'],
    label: 'The history of a record',
    summary:
      'Every write of a record of `@leyyo/entity` leaves a lifecycle event in the outbox, in the transaction of the write, and the relay publishes it on a topic of its entity: `{entity}.record-created`, `.record-updated`, `.record-trashed`, `.record-recovered`, `.record-removed`. The history service subscribes to the five topics of every entity of `HISTORY_ENTITIES` and keeps each event as an entry, append-only: nothing is ever updated or deleted, so the history can be trusted as a record of what happened. `GET /histories/{entity}/{recordId}?isolation=` answers the history of one record in its isolation, the newest first (by `at`, then `revision`), as `{ items, pagination }`. `isolation` is the JSON text of the record’s isolation values (`{"branch":"kadikoy"}`, `{}` for a global entity), compared with the names sorted. Record ids may repeat across tenants (a counter id), and the service does not know which entity is isolated, so it is optional: left out, a record id with entries in more than one isolation is a 400 `BadRequestError` (`field: \'isolation\'`), never the entries of several tenants, and a caller that names another isolation reads an empty history. Who may read which isolation is the gateway’s and the route permissions’. An entry (`HistoryEntry`) tells what happened (`event`), the record\'s `revision` after the write, when (`at`, ISO 8601 in UTC, the time of the write, not of the arrival), who (`by`: the `SysUser` the repository wrote into `createdBy` / `updatedBy`, as ids: `{ user, client, actor, kind, source }`, the user, the client of the token, who acts for the user, the kind of the call and what it was, `http` and `PATCH /bikes/:id`, `cron` and its job, `event` and its topic; each part left out when empty, `{}` when nothing was known), whether the repository wrote it on its own (`isSystem`: a job, a cascade, the trash purge), the isolation values, the trash id, the changed stored fields of an update (`fields`), the `@InHistory` fields with their values `before` and `after`, and `correlationId`: the correlation id of the request that wrote the record (from the `correlation-id` header of the event; missing when it had none), so an entry leads to the logs and traces of that request. Only the fields marked `@InHistory` carry values; the others show up by name in `fields`. `by` is answered as the event said it: ids, never named by the service, since a name kept in the history would go stale. Every write is there, also those of jobs and cascades, since the event is written with the record and not by the code around it.',
    examples: [
      {
        id: 'history-record',
        title: 'The whole life of one bike',
        intro: `A rider reported that bike-1 vanished from the app. ${BIKE_1} The audit page of the back office asks the history service, through the \`api\` client of the page.`,
        kind: 'run',
        logs: false,
        code: `${APP_IMPORTS}
${APP}
${LIFECYCLE}

// back office, src/app/audit/audit.service.ts: GET /histories/velo.catalog.Bike/bike-1
const reply = await api.get('/histories/velo.catalog.Bike/bike-1');
const { items, pagination } = reply.body as HistoryList;
out('events', items.map((entry) => \`\${entry.revision} \${entry.event}\`)); // the newest first
out('pagination', pagination);

// The newest entry: nobody pressed a button, the trash purge did it
const [removal] = items;
out('removal.by', removal!.by);
out('removal.isSystem', removal!.isSystem);
out('removal.correlationId', removal!.correlationId); // a job, so no request to follow`,
      },
      {
        id: 'history-record-sale',
        title: '“Who sold the e-bike I had reserved for a customer?”',
        intro:
          'A branch manager had promised bike-1 to a customer, and the next morning it was sold. The update entry answers who, when, through which route, what changed, and the correlation id that leads to the logs of that very request.',
        kind: 'run',
        logs: false,
        code: `${APP_IMPORTS}
${APP}
${LIFECYCLE}

// back office, src/app/audit/audit.service.ts
const reply = await api.get('/histories/velo.catalog.Bike/bike-1');
const { items } = reply.body as HistoryList;
const sale = items.find((entry) => entry.event === 'record-updated')!;
out('sale.at', sale.at);
out('sale.by', sale.by); // ids, as they were written: a name kept here would go stale
out('sale.values', sale.values); // status is marked @InHistory, so its values are kept
out('sale.correlationId', sale.correlationId); // paste it into the log search`,
      },
    ],
    nest: 'An audit table written by hand from every service method that changes a record (and forgets some), or a TypeORM subscriber that sees only what goes through TypeORM, in each service’s own database and shape.',
  },
  {
    id: 'remote',
    level: 'build',
    principles: ['single-source'],
    label: 'Reading it from another service',
    summary:
      '`@leyyo/history-contracts` holds the contract, `HistoryApi` of `@leyyo/common-http`, and its remote `HistoryRemote` of `@leyyo/http`; the service serves the same class (`HistoryController extends HistoryApi`), so the remote and the server cannot drift apart. A service that reads the history injects `HistoryRemote` and calls `record(query)` (a `HistoryRecordQuery`: `entity`, `recordId`, `isolation`, `limit`, `offset`) or `filter(request)` (a `HistoryFilter`); both answer an `HttpList` of `HistoryEntryDto`. The remote reads its address from `HistoryRemoteConfig` (`HISTORY_REMOTE_BASE_URL`, the service with its context path), an on-demand section, so only a service that uses the remote sets it; it needs a provider of the `http-client` area (`@leyyo/http-axios`, ...), and each call waits at most 5 seconds. The paging follows the list rules: `limit` 20 by default, 1 to 100, and `offset` 0 or more; a value out of range is corrected, never refused, and `pagination` says what was used. A record nobody ever wrote answers an empty list, not a 404: the service cannot tell a record without history from one that does not exist.',
    examples: [
      {
        id: 'history-inject',
        title: 'The “last changes” box on the bike page',
        intro:
          'The back office shows the last five changes of a bike under its details. The remote is injected like any class; the setup is one key in the `.env`.',
        kind: 'code',
        code: `// back office, .env: HISTORY_REMOTE_BASE_URL=https://history-service:7252/history-service
// back office, src/fleet/bike-audit.service.ts
import { Inject, Injectable } from '@leyyo/core';
import { HistoryRecordQuery, HistoryRemote } from '@leyyo/history-contracts';

@Injectable()
export class BikeAudit {
  @Inject(HistoryRemote)
  private accessor _history!: HistoryRemote;

  lastChanges(bikeId: string) {
    const query = Object.assign(new HistoryRecordQuery(), { entity: 'velo.catalog.Bike', recordId: bikeId, limit: 5 });
    return this._history.record(query); // the same class the service serves, so the shapes always match
  }
}`,
        result:
          'Five entries of the bike, the newest first, with their pagination (`{ limit: 5, offset: 0, total: 5 }`); an `http-client` provider (`@leyyo/http-axios`, ...) must be attached in `main.ts`, and a call that takes more than 5 seconds fails.',
      },
      {
        id: 'history-paging',
        title: 'Paging, and the requests that get it wrong',
        intro: `${BIKE_1} The audit page shows it two entries at a time. An old link asks for 500 from -5, and a typo asks for a bike that never existed; neither breaks the page.`,
        kind: 'run',
        logs: false,
        code: `${APP_IMPORTS}
${APP}
${LIFECYCLE}

// The second page, two at a time
const second = await api.get('/histories/velo.catalog.Bike/bike-1?limit=2&offset=1');
const page = second.body as HistoryList;
out('events', page.items.map((entry) => entry.event));
out('pagination', page.pagination);

// A window out of range: corrected to at most 100, from 0, never refused
const wide = await api.get('/histories/velo.catalog.Bike/bike-1?limit=500&offset=-5');
out('corrected', (wide.body as HistoryList).pagination);

// A record never written: an empty list, not a 404
const typo = await api.get('/histories/velo.catalog.Bike/bike-never-written');
out('typo', typo.body);`,
      },
    ],
    nest: 'An HTTP client and its DTOs written again in every service that reads the audit table, if it can be read from outside at all.',
  },
  {
    id: 'filter',
    level: 'build',
    principles: ['secure-by-default'],
    label: 'Finding entries: the filter',
    summary:
      "`POST /histories/filter?limit=&offset=` takes a `FilterRequest` in its body: conditions joined with AND on `entity`, `recordId` and `byUser` (texts: `eq`, `in`, `starts`, `ends`, `contains`, the ranges, each with its `not-`, and `null` / `not-null` on `byUser`), `event` (`eq`, `not-eq`, `in`, `not-in` with values of `HistoryEvent`), `at` (ISO 8601 times: `eq`, `not-eq`, `gt`, `gte`, `lt`, `lte`, `between`, `not-between`), `isSystem` (`true`, `false`, `eq`, `not-eq`), `correlationId` (`eq` and `in` only, on its own index: every entry that one request wrote) and `isolation` (`eq`, `in` with objects of the isolation values, `{}` for a global entity, compared with the names sorted); `byUser` is the only part of `by` a filter takes (the client, the actor, the kind and the source are answered, not filtered); `query` looks in the entity, the record id, the event and the user, case-insensitive; `orderBy` takes `at` and `revision` (the newest first without it). Every name and operator is checked against an allow list by the field's type, and every value becomes a parameter of the statement, never text of it, since the filter comes from a browser: any other name, operator, value or direction is a 400 `BadRequestError`. On the wire its message is only the text of the class (`Bad Request`, localized): `@leyyo/core` never sends the handler's own message to the caller. What was refused is in the params: `field`, the path (`where.0.name`, `where.0.op`, `where.0.values`, `orderBy.0.direction`, ...), and the refused `value` (for values that do not fit, the `op` they came with). The specific message (`where.0.op is not an operator of event; it takes eq, not-eq, in, not-in`) is only in the service's `debug` log (`handler refused the call`). The answer is the same list as the record's history, with the total of all matching entries.",
    examples: [
      {
        id: 'history-filter-correlation',
        title: 'From one log line to everything that request did',
        intro: `On-call found an error in the logs with the correlation id \`req-checkout-77\` and wants to know which records that checkout touched. ${BIKE_1} Later, support types a surname into the search box of the audit page, in capitals; case does not matter.`,
        kind: 'run',
        logs: false,
        code: `${APP_IMPORTS}
${APP}
${LIFECYCLE}

// back office, src/app/audit/audit.service.ts
const request = await api.post('/histories/filter?limit=20', {
  where: [{ name: 'correlationId', op: 'eq', values: ['req-checkout-77'] }],
});
out('that request', (request.body as HistoryList).items.map((entry) => entry.event));

// The search box: entity, record id, event and user, case-insensitive
const search = await api.post('/histories/filter?limit=20', { query: 'YILDIRIM' });
out('search', (search.body as HistoryList).items.map((entry) => entry.event));`,
      },
      {
        id: 'history-filter',
        title: 'The bikes that went to the trash this morning',
        intro: `The fleet lead checks every morning what was trashed, recovered or removed since 9:00, the oldest first, and what the system did on its own. ${BIKE_1} She also tried to narrow it down to the back office’s client, which a filter does not take.`,
        kind: 'run',
        logs: false,
        code: `${APP_IMPORTS}
${APP}
${LIFECYCLE}

// back office, src/app/audit/morning-report.ts
const trash = await api.post('/histories/filter?limit=20', {
  where: [
    { name: 'entity', op: 'eq', values: ['velo.catalog.Bike'] },
    { name: 'event', op: 'in', values: ['record-trashed', 'record-recovered', 'record-removed'] },
    { name: 'at', op: 'gte', values: ['2026-11-20T09:00:00Z'] },
  ],
  orderBy: [{ name: 'at', direction: 'asc' }],
});
out('trash', (trash.body as HistoryList).items.map((entry) => entry.event));

// Jobs, cascades and the trash purge
const system = await api.post('/histories/filter?limit=20', { where: [{ name: 'isSystem', op: 'true' }] });
out('system', (system.body as HistoryList).items.map((entry) => entry.event));

// byUser is the only part of "by" a filter takes: a 400 that names the field, not the reason
const refused = await api.post('/histories/filter', { where: [{ name: 'byClient', op: 'eq', values: ['velo-backoffice'] }] });
out('refused.status', refused.status);
const { name, message, params } = refused.body as { name: string; message: string; params: Record<string, unknown> };
out('refused', { name, message, params }); // the specific reason is only in the service's debug log`,
      },
    ],
    nest: 'Query parameters parsed by hand into a `where` of the ORM, and a field or operator nobody checked reaching the query.',
  },
  {
    id: 'delivery',
    level: 'scale',
    label: 'At least once, in any order',
    summary:
      'The relay and the broker deliver at least once (a retry is safer than a lost event), so the same event may come twice: an entry is unique by its event id, the `event-id` header the outbox relay of `@leyyo/entity` 2.0.40 and later sends with every event (`EVENT_ID_HEADER`), and a second copy is dropped (`INSERT ... ON CONFLICT (event_id) DO NOTHING`), logged at debug. A record removed and created again under the same id starts at revision 1 again, and keeps the events of both lives, since each event has an id of its own. An event without the header (an older producer) takes the key `key:{entity}|{record_id}|{revision}|{event}|{isolation}` as its id (an empty isolation when it has none), so its copies are still dropped; for such events a record created again under the same id still loses its new events. Events of one record keep their order on the broker (their key is the record’s URN, `{entity}:{id}`), but the history never depends on it: entries are read by `at` and `revision`, so an event that comes late takes its place. The isolation is part of that key since record ids may repeat across tenants (a counter id): the same event of record `42` in two tenants is two entries, never one copy dropped. Data that is not a record event (another shape, a topic of another kind) is skipped, with a `warn` line of `leyyo.entity.EntityEventCheck` for another shape, and the consumer goes on with the next message, so one bad message never stops the history. An event without a time takes the time it is kept. An event of an older `@leyyo/entity` (before 2.0.28), still in an outbox or a topic, carries who wrote as the tuple `[client, user?, actor?]`; it is read too and kept as the same parts, without `kind` and `source`. The correlation id of the message (its `correlation-id` header, which the broker writes from the context of the request that wrote the record) is kept with the entry, answered as `correlationId` and found by the filter (`eq`, `in`), so a row can be tied to the request that made it; an event without the header has none.',
    examples: [
      {
        id: 'history-delivery',
        title: 'A retry sends an event twice, and an old pod sends one late',
        intro:
          'During a rolling deploy the broker retried an update of `bike-2`, and its creation arrived after it, from a pod still on an older `@leyyo/entity` that writes who as the tuple `[client, user]`. The history shows two entries, in their order. Here the hidden `publish` does what the outbox relay does, without the `event-id` header (as a relay before `@leyyo/entity` 2.0.40), so a copy is recognised by its key.',
        kind: 'run',
        logs: false,
        code: `${APP_IMPORTS}
${APP}

const BIKE = 'velo.catalog.Bike';
const by = { user: 'defne-yildirim', client: 'velo-backoffice', kind: 'http', source: 'PATCH /bikes/:id' };
const updated = { entity: BIKE, id: 'bike-2', revision: 2, at: at(2), by, isSystem: false, fields: ['status'], values: { status: { before: 'in-stock', after: 'reserved' } } };
await publish('record-updated', updated);
await publish('record-updated', updated); // the broker's retry
await publish('record-created', { entity: BIKE, id: 'bike-2', revision: 1, at: at(1), by: ['velo-backoffice', 'defne-yildirim'], isSystem: false }); // late, old shape

const reply = await api.get('/histories/velo.catalog.Bike/bike-2');
const { items } = reply.body as HistoryList;
out('events', items.map((entry) => \`\${entry.revision} \${entry.event}\`));
out('created by', items[1]!.by); // the tuple, read as the same parts`,
      },
      {
        id: 'history-isolation',
        title: 'Bike 42 of Kadıköy is not bike 42 of Beşiktaş',
        intro:
          'Each branch numbers its bikes with a counter, so both have a `bike-42`. Their creations are two events, not one sent twice; only the real second copy, Beşiktaş’s, is dropped. (These events come without an `event-id`, so their key, isolation included, decides; with the header each event’s own id does.) The audit page of a branch reads the history in its own isolation; a link that names none would mix two bikes, so it is refused.',
        kind: 'run',
        logs: false,
        code: `${APP_IMPORTS}
${APP}

const created = { entity: 'velo.catalog.Bike', id: 'bike-42', revision: 1, at: at(1), by: { user: 'defne-yildirim', client: 'velo-backoffice' }, isSystem: false };
await publish('record-created', { ...created, isolation: { branch: 'kadikoy' } });
await publish('record-created', { ...created, isolation: { branch: 'besiktas' } });
await publish('record-created', { ...created, isolation: { branch: 'besiktas' } }); // a real second copy

// back office, src/app/audit/audit.service.ts: the branch of the signed-in manager
const historyOf = (branch: string) => api.get(\`/histories/velo.catalog.Bike/bike-42?isolation=\${encodeURIComponent(JSON.stringify({ branch }))}\`);
const kadikoy = (await historyOf('kadikoy')).body as HistoryList;
out('kadikoy', kadikoy.items.map((entry) => ({ event: entry.event, isolation: entry.isolation })));
out('besiktas', ((await historyOf('besiktas')).body as HistoryList).pagination); // its copy dropped: one entry

// An old link without the isolation: which bike-42?
const unnamed = await api.get('/histories/velo.catalog.Bike/bike-42');
out('unnamed.status', unnamed.status);
out('unnamed.params', (unnamed.body as { params: Record<string, unknown> }).params);`,
      },
    ],
    nest: 'A consumer of your own that inserts every message, so a retry writes the row twice, and an order of arrival that becomes the order of the audit.',
  },
  {
    id: 'protected-values',
    level: 'scale',
    principles: ['privacy-by-design'],
    label: 'Personal and encrypted values',
    summary:
      'A field that is `@InHistory` and `@Pii` or `@Encrypted` leaves the service of the record only protected: `@leyyo/entity` writes its value into the event as a payload of `@leyyo/protect` (the chain of nested purposes `entity`, `history`, the FQN and the field, then one per isolation value in the order of the event, `branch=kadikoy`, a purpose longer than 256 characters as `branch#sha256=<hex>`) and marks it `isProtected`. The history service keeps it as it came and answers it so, so a copy of its database leaks no personal data. A caller that also holds `history:read-protected` gets each protected value in clear, marked `isRevealed` (`HistoryReveal`), when the application set up `@leyyo/protect` with the key store of the services that wrote them; the service finds the key ring of the process on `globalThis` and never imports `@leyyo/protect` itself. A payload the key ring cannot open (a revoked key, an end that passed, a key it lacks) or one that is not of the chain, such as a payload of the old one-text purpose, which is no longer read, stays as it came, logged at `debug`, and the read goes on. An entity with such a field fails at start when the service of the record has no data protection set up, so a value never goes out in clear by mistake.',
    examples: [
      {
        id: 'history-protected',
        title: 'The customer’s e-mail in the history, without the e-mail',
        intro:
          'The data protection officer asked one question before the history service went live: “what if someone copies its database?” The e-mail of an order arrives as a payload of `@leyyo/protect` and is kept and answered as one; the total is a plain value.',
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

const reply = await api.get('/histories/velo.orders.Order/order-1042');
const [entry] = (reply.body as HistoryList).items;
out('entry.values', entry!.values); // the service holds no key: it can't show the e-mail even if asked
out('entry.by', entry!.by); // written by the checkout event, not by a person`,
      },
    ],
    nest: 'The audit table copies the column as it is, personal data included, or the team leaves the column out of the audit.',
  },
  {
    id: 'running',
    level: 'scale',
    principles: ['12f-3', '12f-4'],
    label: 'Running the service',
    summary:
      "The service (`@leyyo/history-service`, an application on `@leyyo/server`, never published) runs on PostgreSQL (`@leyyo/sql-postgres`, the connection `main`, `SQL_POSTGRES_*`) and a broker chosen by `HISTORY_BROKER_DRIVER`: `kafka` (the default, `@leyyo/broker-kafka`), `nats` or `rabbitmq`, each reading its own `BROKER_*` keys; only the chosen driver's package is loaded. Kafka is the default since it keeps the order of the events of one record and keeps messages for a new group to read from the beginning. `HistoryAppSetup` attaches the HTTP server, the database and the broker at bootstrap, before `SqlHost` and `BrokerHost` open them, and keeps what was attached before the start (what tests attach). `HistoryConsumer` subscribes once the brokers are open and the migrations ran, as one consumer of the purpose `history` (the group `history-service.history`), from the oldest message the broker keeps for a new group (`HISTORY_FROM_BEGINNING`, on by default), so a new service keeps what was published before it started, as far as the broker keeps it; it stops before the brokers close, and does not subscribe in a task of `leyyo run`. An FQN whose topics a broker would refuse fails the bootstrap (`leyyo.entity.invalid-topic-fqn`). The table comes from the migrations of `@leyyo/sql-migrate` (`V001__histories.sql`, the table, `V002__histories_correlation.sql`, the index on the correlation id, `V003__histories_by_kind.sql`, the columns `by_kind` and `by_source` of who wrote, `V004__histories_event_isolation.sql`, the isolation in the key of an event, and `V005__histories_event_id.sql`, one entry per event id; for PostgreSQL and SQLite), run at start with `SQL_MIGRATE_ON_START=true` or by `leyyo run sql.migrate`. The routes need an authenticated caller with `history:read` (`@Authenticate`, `@LoadPermissions`, `read` on the resource `history`, of `@leyyo/security`), else a 403; the service attaches no security provider itself, so without one the start stops (`leyyo.security.provider.none`). The table, the recorder, the reads and the routes are the packages `@leyyo/history-store` and `@leyyo/history-reader` (below); the service adds the broker consumer, the hub, the retention purge and the migrations.",
    examples: [
      {
        id: 'history-env',
        title: 'Running it on your machine',
        intro:
          'To try the audit page locally, start the leyyo test containers (`docker compose -f test-containers/compose.yaml --profile postgres --profile kafka up -d` in the docker-compose repository; the test containers page), put this `.env` next to the service and run `leyyo start -w service`.',
        kind: 'code',
        code: `# history-mono/workspaces/service/.env
HISTORY_ENTITIES=velo.orders.Order;velo.catalog.Bike
HISTORY_FROM_BEGINNING=true
HISTORY_BROKER_DRIVER=kafka
BROKER_KAFKA_BROKERS=localhost:39094
SQL_POSTGRES_HOST=127.0.0.1
SQL_POSTGRES_PORT=35432
SQL_POSTGRES_DATABASE=leyyo_test
SQL_POSTGRES_USER=leyyo
SQL_POSTGRES_PASSWORD=Foobar123!!
SQL_MIGRATE_ON_START=true
PRJ_PORT=7252
PRJ_CONTEXT_PATH=history-service`,
        source: 'history-mono/workspaces/service/.env.example',
        result:
          '`GET http://localhost:7252/history-service/histories/velo.catalog.Bike/bike-1?limit=20` and `POST .../histories/filter`; the ten record topics subscribed by the group `history-service.history`.',
      },
      {
        id: 'history-table',
        title: 'The table, for whoever runs the database',
        intro:
          'The DBA wanted to know what the service writes before giving it a schema. One table, append-only, grown by five migrations; the same on PostgreSQL and SQLite.',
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
  ON histories (entity, record_id, revision, event, (COALESCE(isolation, '')));
-- V005__histories_event_id.sql: one entry per event id, so a record created again keeps both lives
ALTER TABLE histories ADD COLUMN event_id TEXT;
UPDATE histories SET event_id = 'key:' || entity || '|' || record_id || '|' || revision::text || '|' || event
  || '|' || COALESCE(isolation, ''); -- old rows take the key an event without the header gets
DROP INDEX uq_histories_event;
CREATE UNIQUE INDEX uq_histories_event_id ON histories (event_id);`,
        source: 'history-mono/workspaces/service/src/assets/migrations/postgres/main/',
        result:
          'The unique index drops a second copy of an event by its id (SQLite builds the table again for V004 and V005, since it drops a constraint no other way); the indexes serve the history of a record, a filter by time and a filter by the correlation id (`eq`, `in`). The rows kept before V003 have no kind and no source: their `by` is answered with the parts they have.',
      },
    ],
    nest: 'Each service carries its audit table, its migrations and its writes; nothing is shared.',
  },
  {
    id: 'in-process',
    level: 'scale',
    label: 'In your own application, without the service',
    summary:
      "Experimental (0.1.1, no stability promise yet): `@leyyo/history-store` and `@leyyo/history-reader` are the store and the reader of the history service as packages, for a small product that is one application on one database and has no broker. The service is an application over the same two packages, so there is one implementation and one table, and a product that grows into the service keeps its data. **The store** keeps the history in the append-only table `histories` on a SQL connection of `@leyyo/sql` (PostgreSQL; SQLite in tests): `HistoryStore.create().configure({ sql: 'main' }).attach()`, where `sql` is the name of a connection in `sqls` or the connection itself. `HistoryRecorder` is the one path of an event, however it arrives: as a handler of the entity outbox, whose relay hands every record event to it in the process; as a message of a broker consumer (`recorder.take(message)`); or by hand. Only the five record topics are kept, and an event is kept once, by its `event-id` header (the id of its outbox row), else by the key of its fields; a rejection of the database reaches the caller, so the relay or the broker tries again. Protected values are kept as the payloads of `@leyyo/protect` they came as. **The table** comes from the schema step `history` of `leyyo run core.schema` (`table: 'schema-step'`, the default; in `development` and `test` the start makes it, and where it makes no schema a missing table stops the start with `leyyo.history.store.missing-table`), or from the application’s own versioned migrations (`table: 'migrations'`, as the service does; they end with the same table). The step only creates what is missing and never alters a table: one of an older shape, without `isolation_key`, counts as missing. **The reader** answers the history of a record and the filtered list, in the process (`@Inject(HistoryReader)`, `record(query)` and `filter(input)`) or, with `.routes()`, as the routes of `HistoryApi` on the application’s own server. The routes are never open: the caller must be authenticated and hold `history:read`, and without a security provider the application does not start (`leyyo.security.provider.none`); without `.routes()` no route exists. In the process the permission does not guard the methods: the calling code decides who may ask. Both ways answer `{ items, pagination }`, with `limit` (1 to 100, 20 without one) and `offset` corrected into range. `reveal` is required, because a default would either stop a start nobody expected or answer payloads nobody noticed: `required` (protected values in clear for a caller with `history:read-protected`; the start stops without a key ring of `@leyyo/protect`, `leyyo.history.reader.no-key-ring`), `when-ready` (in clear when a key ring is there) or `off` (never opened, marked `isProtected`). The application attaches the key ring itself; the reader does not import `@leyyo/protect`. A process keeps one history: a package loaded without its store or reader attached stops the start (`leyyo.history.store.not-attached`, `leyyo.history.reader.not-attached`), and a connection that is neither PostgreSQL nor SQLite is refused. Nothing deletes on its own: `purge(before)` of the store, from a job of the scheduler, is the only delete.",
    examples: [
      {
        id: 'history-in-process-setup',
        title: 'The history of one application on one database',
        intro:
          'A small product runs as one application on one PostgreSQL database and wants to answer “what happened to this order” without a broker or a second service. Its startup attaches the store next to the SQL connection, hands the record events of the entity outbox to the recorder, and serves the routes of `HistoryApi` itself.',
        kind: 'code',
        source:
          'history-mono/workspaces/store/README.md, workspaces/reader/README.md, docs/use-cases.md (history-u88)',
        result:
          'the relay of the entity outbox hands every record event to the recorder in the process; the schema step `history` makes the table; `GET /histories/{entity}/{recordId}` and `POST /histories/filter` answer an authenticated caller with `history:read`, and protected values in clear with `history:read-protected`.',
        code: `// src/main.ts, before lifecycle.start()
import { EntityOutbox } from '@leyyo/entity/outbox';
import { HistoryReader } from '@leyyo/history-reader';
import { HistoryRecorder, HistoryStore } from '@leyyo/history-store';
import { SqlPostgres } from '@leyyo/sql-postgres';

SqlPostgres.create().attach(); // the connection \`main\`, from SQL_POSTGRES_*
HistoryStore.create().configure({ sql: 'main' }).attach();
// Without a broker: the relay of the entity outbox hands every event to the recorder.
EntityOutbox.create()
  .configure({ handlers: [new HistoryRecorder()] })
  .attach();
HistoryReader.create().configure({ reveal: 'required' }).routes().attach();`,
      },
      {
        id: 'history-in-process-read',
        title: 'The timeline of an order, read in the process',
        intro:
          'The order page shows the last fifty changes of an order. The code reads them from the reader in the process; no route is involved, so the code itself decides who may ask.',
        kind: 'code',
        source: 'history-mono/workspaces/reader/README.md',
        result:
          '`{ items, pagination }` with `limit`, `offset` and `total`, the newest first; protected values in clear only for a caller of the running call with `history:read-protected`.',
        code: `// src/orders/order-timeline.ts
@Injectable()
class OrderTimeline {
  @Inject(HistoryReader)
  private accessor _history!: HistoryReader;

  of(orderId: string): Promise<HttpList<HistoryEntry>> {
    return this._history.record({ entity: 'velo.orders.Order', recordId: orderId, limit: 50 });
  }
}`,
      },
    ],
    nest: 'Nothing built in, with or without a broker: the audit table, the subscriber that fills it and the controller that reads it are the team’s own code in every application.',
  },
  {
    id: 'front-end',
    level: 'extend',
    principles: ['single-source'],
    label: 'The shapes for front ends',
    summary:
      "`@leyyo/history-types` (`x-js-component`) holds the shapes of the API for Node.js and front ends alike, with no runtime dependency: `HistoryEntry` (with its optional `correlationId`), `HistoryValue` (`before`, `after`, `isProtected`), `HistoryList` (`ListResponse<HistoryEntry>` of `@leyyo/entity-types`) and the literal `HistoryEvent` with its list `HistoryEventItems`. An Angular application takes them from here instead of writing them again. `by` is the `SysUser` of `@leyyo/entity-types`, ids only (`{ user, client, actor, kind, source }`, each left out when empty, `{}` when nothing was known); the contracts answer it as `HistoryWriterDto` (`leyyo.history.HistoryWriter`). The texts of the events (`leyyo.history.HistoryEvent` in its `assets/i18n/en.json`) ship with the package; `@leyyo/history-contracts` registers the literal under that FQN, since the types package has no `@leyyo/core`. The DTO classes `HistoryEntryDto`, `HistoryValueDto` and `HistoryWriterDto` of the contracts implement these interfaces, so the server's output whitelist and the front end's type are one shape.",
    examples: [
      {
        id: 'history-types-row',
        title: 'The audit table of the Angular back office',
        intro:
          'The front-end team was about to write a `HistoryEntry` interface of their own. They import it instead, with the list of events for the filter select (its texts come from `leyyo.history.HistoryEvent`), so a new field on the server shows up in their compiler first.',
        kind: 'run',
        logs: false,
        code: `// back office (Angular), src/app/audit/audit-row.ts
import { HistoryEventItems } from '@leyyo/history-types';
import type { HistoryEntry } from '@leyyo/history-types';

const eventOptions = HistoryEventItems; // the options of the "event" select
out('eventOptions', eventOptions);

function rowOf(entry: HistoryEntry): string {
  const who = entry.by.user ?? entry.by.client ?? 'system'; // ids only: the users service names them
  return \`\${entry.at.slice(0, 16)} \${who}: \${entry.event} \${entry.fields?.join(', ') ?? ''}\`.trim();
}
// hide-start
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
// hide-end
out('row', rowOf(entry)); // the sale of bike-1`,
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
