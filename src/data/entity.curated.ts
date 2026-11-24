/**
 * The entity page (`/entity/`, site-7): `@leyyo/entity`, Leyyo's own data layer. An entity and
 * its repository, relations stored as portions and views filled with pairs, lists with checked
 * filters, isolation, the trash, unique fields, the lifecycle events in the outbox, and where the
 * records live. The examples run on `MemoryEntityStore` of `@leyyo/entity/testing` (nothing to
 * install), one process each (`npm run examples:generate entity`, `isolate`), without a cache: a
 * repository without `cache` reads the store directly. Their outputs go into
 * `entity.generated.json`; ids and times are left out of them, so a run changes nothing.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

/** The setup every example starts with: the memory store and the caller. */
const SETUP = `await MemoryEntityStore.create().attach().connect();
entityContext.use({ user: () => 'u-emma', language: () => 'en', isolation: { tenant: () => 'velo-istanbul' } });`;

export const ENTITY_SECTIONS: readonly PiiSink[] = [
  {
    id: 'define',
    level: 'beginner',
    label: 'An entity and its repository',
    summary:
      'An entity is a class with `@Entity(fqn)` and `@Field`s, like a DTO; its repository is a class extending `Repo`, with the collection and the cache it uses. A write takes the fields a caller may set and fills the rest: the id (a UUID, or `ids: \'given\'`), `createdAt` / `updatedAt`, `createdBy` / `updatedBy` from `entityContext`, and `_revision`, which moves on with every write. An update that names the revision it read fails with `RevisionConflictError` (409) when someone wrote in between, so two edits of one record never overwrite each other silently. Every read goes through the cache, with "not found" kept too.',
    examples: [
      {
        id: 'entity-define',
        title: 'A bike, written twice by two people',
        intro: 'The second update read revision 1 too, so it is refused.',
        kind: 'run',
        logs: false,
        code: `import { Field } from '@leyyo/core';
import { Entity, entityContext, Filterable, Repo, RevisionConflictError } from '@leyyo/entity';
import { MemoryEntityStore } from '@leyyo/entity/testing';

@Entity('velo.fleet.Bike', { isolation: ['tenant'] })
class Bike {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') @Filterable() frameNo!: string;
  @Field('leyyo.core.Integer') batteryPercent!: number;
}

class BikeRepo extends Repo<Bike> {
  constructor() {
    super(Bike, { collection: 'bikes' });
  }
}

${SETUP}
const bikes = new BikeRepo();

const bike = await bikes.insert({ frameNo: 'VX-1042', batteryPercent: 80 });
const { id, createdAt, updatedAt, ...shown } = bike as Bike & Record<string, unknown>;
out('inserted', { id: typeof id, createdAt: typeof createdAt, ...shown });
const read = await bikes.get(bike.id);
await bikes.update(bike.id, { batteryPercent: 64 }, { revision: read['_revision'] as number });
try {
  await bikes.update(bike.id, { batteryPercent: 99 }, { revision: read['_revision'] as number });
} catch (e) {
  out('the second update', { name: (e as Error).name, isConflict: e instanceof RevisionConflictError });
}
const stored = (await bikes.get(bike.id)) as Bike & Record<string, unknown>;
out('stored', { batteryPercent: stored.batteryPercent, _revision: stored['_revision'] });`,
      },
    ],
    nest: 'An entity class of TypeORM or a Prisma model beside the DTO, the revision column and its check written by hand (`@VersionColumn` and an `optimisticLock` on each query), the creator and the dates filled by a subscriber of your own.',
  },
  {
    id: 'relations',
    level: 'beginner',
    label: 'Relations: portions stored, pairs shown',
    summary:
      "A relation goes in as `{ id }`, and the repository stores the related record’s portion with it: its id and the ids of what it marks `inPortion`, read from the source at the write, so a list filters and groups by them without a join. Going out, `viewOf` and `views` fill every portion with the pair of its source (`{ id, name, icon?, color?, url? }`, the same keys for every entity, texts in the caller’s language), one read per target for a whole list. A source that is gone shows as `{ id, name: '?id' }`: a view never fails because of a relation, and never tells a deleted record from one that never existed. `mode: 'current'` keeps a stored portion current when its source changes; `historical` keeps it as it was, an order line keeps the product as it was sold.",
    examples: [
      {
        id: 'entity-relations',
        title: 'A bike of a brand, stored and shown',
        intro: 'Only the brand’s id goes in; the view shows its pair, in the caller’s language.',
        kind: 'run',
        logs: false,
        code: `import { Field } from '@leyyo/core';
import { Entity, entityContext, I18n, InPair, Relation, Repo } from '@leyyo/entity';
import { MemoryEntityStore } from '@leyyo/entity/testing';

@Entity('velo.catalog.Country', { mode: 'current' })
class Country {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('unknown') @I18n() @InPair('name') name!: Record<string, string>;
}
@Entity('velo.catalog.Brand', { mode: 'current' })
class Brand {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') @InPair('name') title!: string;
  @Field('leyyo.core.PlainText') @InPair('icon') logo!: string;
  @Field('object') @Relation(() => Country, { inPortion: true }) country!: { id: string };
}
@Entity('velo.fleet.Bike', { isolation: ['tenant'] })
class Bike {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') frameNo!: string;
  @Field('object') @Relation(() => Brand, { mode: 'current' }) brand!: { id: string };
}

${SETUP}
const countries = new (class extends Repo<Country> { constructor() { super(Country, { collection: 'countries', ids: 'given' }); } })();
const brands = new (class extends Repo<Brand> { constructor() { super(Brand, { collection: 'brands', ids: 'given' }); } })();
const bikes = new (class extends Repo<Bike> { constructor() { super(Bike, { collection: 'bikes' }); } })();

await countries.insert({ id: 'IT', name: { en: 'Italy', tr: 'İtalya' } });
await brands.insert({ id: 'corvelli', title: 'Corvelli', logo: 'corvelli.svg', country: { id: 'IT' } });
const bike = await bikes.insert({ frameNo: 'VX-1042', brand: { id: 'corvelli' } });
out('stored', bike.brand);
out('shown', (await bikes.viewOf(bike))['brand']);
await brands.remove('corvelli');
out('shown after the brand is gone', (await bikes.viewOf(bike))['brand']);`,
      },
    ],
    nest: 'Relations of the ORM joined at every read, or ids stored and the names read one by one; a deleted target breaks the read or needs a check per relation.',
  },
  {
    id: 'lists',
    level: 'beginner',
    label: 'Lists with the filters of a caller',
    summary:
      '`repo.list(request, window)` takes the `FilterRequest` of a caller as it is (`{ query, where, orderBy }`) and checks it first: a condition names a `@Filterable` field, a sort a `@Sortable` one, and each takes only the operators and values of its field’s `@Field` type (text, number, boolean, array, object). Any mistake is `InvalidFilterError` (422) naming the problem; a field that is not filterable is `FilterFieldError`. The window is corrected, never refused (`limit` 1–100, 20 when missing), and the answer is `{ items, pagination }` with the total. The operators are the ones of `httpListFilter`, so every list of a service takes the same.',
    examples: [
      {
        id: 'entity-lists',
        title: 'The bikes with a low battery, and a filter that does not fit',
        intro: '`starts` is an operator of texts; the battery is a number.',
        kind: 'run',
        logs: false,
        code: `import { Field } from '@leyyo/core';
import { Entity, entityContext, Filterable, Repo, Sortable } from '@leyyo/entity';
import { MemoryEntityStore } from '@leyyo/entity/testing';

@Entity('velo.fleet.Bike', { isolation: ['tenant'] })
class Bike {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') @Filterable() @Sortable() frameNo!: string;
  @Field('leyyo.core.Integer') @Filterable() @Sortable() batteryPercent!: number;
}

${SETUP}
const bikes = new (class extends Repo<Bike> { constructor() { super(Bike, { collection: 'bikes' }); } })();
for (const [frameNo, batteryPercent] of [['VX-1042', 12], ['VX-1043', 80], ['VX-1044', 18], ['VX-1045', 55]] as const)
  await bikes.insert({ frameNo, batteryPercent });

const low = await bikes.list(
  { where: [{ name: 'batteryPercent', op: 'lt', values: [20] }], orderBy: [{ name: 'batteryPercent', direction: 'asc' }] },
  { limit: 500 },
);
out('battery under 20', { items: low.items.map((b) => [b.frameNo, b.batteryPercent]), pagination: low.pagination });
try {
  await bikes.list({ where: [{ name: 'batteryPercent', op: 'starts', values: ['1'] }] });
} catch (e) {
  out('a text operator on a number', { name: (e as Error).name, message: (e as Error).message });
}`,
      },
    ],
    nest: 'Query parameters parsed per controller, a `where` built by hand, and a field or operator nobody checked reaching the query.',
  },
  {
    id: 'fields',
    level: 'beginner',
    label: 'Fields the repository fills or guards',
    summary:
      '`@Derived(fn, { from, when })` computes a field from others: `insert` once (a slug in a URL never moves), `always` when a source changes, `if-empty`. `@Immutable()` takes its value at the insert and refuses another one later with `FieldNotWritableError` (400), as every system field does; the same value sent back passes, so a record read and returned unchanged is fine. `@DateParts()` stores the parts of a date next to it (year, quarter, month, ISO week, day, hour, in UTC), so a list or a report groups by month without date functions. `@Clonable()` marks what a clone copies.',
    examples: [
      {
        id: 'entity-fields',
        title: 'A rental with a slug, a fixed bike and the parts of its start',
        intro: 'The second update tries to move the rental to another bike.',
        kind: 'run',
        logs: false,
        code: `import { Field } from '@leyyo/core';
import { DateParts, Derived, Entity, entityContext, Immutable, Repo } from '@leyyo/entity';
import { MemoryEntityStore } from '@leyyo/entity/testing';

@Entity('velo.rentals.Rental', { isolation: ['tenant'] })
class Rental {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') @Immutable() bikeNo!: string;
  @Field('leyyo.core.PlainText') @DateParts() startsAt!: string;
  @Field('leyyo.core.PlainText')
  @Derived((d) => \`\${String(d['bikeNo']).toLowerCase()}-\${String(d['startsAt']).slice(0, 10)}\`, { from: ['bikeNo', 'startsAt'], when: 'insert' })
  slug!: string;
}

${SETUP}
const rentals = new (class extends Repo<Rental> { constructor() { super(Rental, { collection: 'rentals' }); } })();
const rental = await rentals.insert({ bikeNo: 'VX-1042', startsAt: '2026-11-06T09:30:00.000Z' });
out('stored', { slug: rental.slug, startsAtParts: (rental as Rental & Record<string, unknown>)['startsAtParts'] });
await rentals.update(rental.id, { startsAt: '2026-11-07T10:00:00.000Z' });
out('after a new start', { slug: (await rentals.get(rental.id)).slug });
try {
  await rentals.update(rental.id, { bikeNo: 'VX-2001' });
} catch (e) {
  out('another bike', { name: (e as Error).name, fields: (e as { params: { fields: unknown } }).params.fields });
}`,
      },
    ],
    nest: 'Slugs, creators and dates set in a subscriber or a service method, and a field nobody may change guarded by a check in every update path.',
  },
  {
    id: 'http',
    level: 'beginner',
    label: 'The standard routes of an entity',
    summary:
      '`@leyyo/entity-http` serves an entity from one declaration: `EntityApi(Bike)` is the contract (lists with `limit` and `offset`, `POST /filter`, pairs, views, create, replace and patch with the revision, delete to the trash, clone), `EntityController(BikeApi, Bike)` serves it from the repository, and a `@Remote` of the same contract reads it from another service. The input is the entity’s own `@Field`s, checked before the repository sees it. `routes` or `except` narrows the routes; the portion routes take only a service’s machine token.',
    examples: [
      {
        id: 'entity-http',
        title: 'Bikes over HTTP, and from another service',
        intro: 'Three classes; the routes and their checks come from the entity.',
        kind: 'code',
        result:
          '`GET /bikes?limit=20`, `POST /bikes/filter`, `GET /bikes/pairs`, `GET /bikes/:id`, `POST /bikes`, `PATCH /bikes/:id?revision=3`, `DELETE /bikes/:id`, `POST /bikes/:id/clone`; the shop reads `pairsOf` and `portionsOf` through the remote',
        code: `import { HttpApi } from '@leyyo/common-http';
import { Remote } from '@leyyo/http';
import { Controller } from '@leyyo/server';
import { EntityApi, EntityController } from '@leyyo/entity-http';

@HttpApi('/bikes')
export class BikeApi extends EntityApi(Bike, { except: ['clone'] }) {}

@Controller()
export class BikeController extends EntityController(BikeApi, Bike) {}

// in the shop service
@Remote({ baseUrl: () => config.get(FleetConfig).url, tokenProvider: oidcClientCredentials({ ... }) })
export class BikeRemote extends BikeApi {}`,
      },
    ],
    nest: 'A controller, a service and DTOs per entity, the list, filter and pair routes written again for each one.',
  },
  {
    id: 'isolation',
    level: 'expert',
    label: 'Isolation: one store, records that never mix',
    summary:
      "An entity with `isolation: ['tenant']` (or several names: a tenant and a branch) keeps the isolation in every key and every query: the value comes from `entityContext` at each call, so a read, a list, a cache key and an event of one tenant never reach another’s records, and a code never forgets a `where tenant =`. A call without the value fails with `IsolationMissingError`. Reading across isolations is a separate, read-only view, `repo.across()`, that asks the permission `<entity FQN>:across` and logs every call.",
    examples: [
      {
        id: 'entity-isolation',
        title: 'Two branches, one collection',
        intro: 'The same id read from the other branch is not there.',
        kind: 'run',
        logs: false,
        code: `import { Field } from '@leyyo/core';
import { Entity, entityContext, Filterable, Repo } from '@leyyo/entity';
import { MemoryEntityStore } from '@leyyo/entity/testing';

@Entity('velo.fleet.Bike', { isolation: ['tenant'] })
class Bike {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') @Filterable() frameNo!: string;
}

await MemoryEntityStore.create().attach().connect();
let tenant = 'velo-istanbul';
entityContext.use({ user: () => 'u-emma', language: () => 'en', isolation: { tenant: () => tenant } });
const bikes = new (class extends Repo<Bike> { constructor() { super(Bike, { collection: 'bikes' }); } })();

const istanbul = await bikes.insert({ frameNo: 'VX-1042' });
tenant = 'velo-kobenhavn';
await bikes.insert({ frameNo: 'KB-7' });
out('the list of velo-kobenhavn', (await bikes.list()).items.map((b) => b.frameNo));
out('the bike of velo-istanbul, read from velo-kobenhavn', (await bikes.find(istanbul.id)) ?? 'not found');`,
      },
    ],
    nest: 'A tenant column added to every query by hand, or a subscriber that adds it; a query that forgets it reads every tenant.',
  },
  {
    id: 'trash',
    level: 'expert',
    label: 'Trash, recover and remove',
    summary:
      '`trash(id)` moves a record out of every read into the trash and returns the trash id; `recover(trashId)` brings it back as it was; `remove(id)` deletes it for good. A relation says what its owners do when its target is trashed (`onDelete`: `keep`, `mark` or `cascade`, done by `EntityWorker` from the lifecycle events), and `purgeTrash(before)` empties the trash after the time the service keeps it.',
    examples: [
      {
        id: 'entity-trash',
        title: 'A bike trashed and brought back',
        intro: 'While it is in the trash, no read finds it.',
        kind: 'run',
        logs: false,
        code: `import { Field } from '@leyyo/core';
import { Entity, entityContext, Repo } from '@leyyo/entity';
import { MemoryEntityStore } from '@leyyo/entity/testing';

@Entity('velo.fleet.Bike', { isolation: ['tenant'] })
class Bike {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') frameNo!: string;
}

${SETUP}
const bikes = new (class extends Repo<Bike> { constructor() { super(Bike, { collection: 'bikes' }); } })();
const bike = await bikes.insert({ frameNo: 'VX-1042' });

const trashId = await bikes.trash(bike.id);
out('in the trash', { found: (await bikes.find(bike.id)) !== undefined, listed: (await bikes.list()).items.length });
out('recovered', { records: await bikes.recover(trashId), found: (await bikes.find(bike.id))?.frameNo });
await bikes.remove(bike.id);
out('removed', { found: (await bikes.find(bike.id)) !== undefined });`,
      },
    ],
    nest: 'A `deletedAt` column and `withDeleted` of TypeORM; every query of your own remembers the filter, and recovering a record and its relations is code of your own.',
  },
  {
    id: 'unique',
    level: 'expert',
    label: 'Unique fields and codes',
    summary:
      '`@Unique()` keeps a value unique in its isolation (`with` names more fields it is unique together with); a write that breaks it fails with `UniqueConflictError` (409) naming the field. Where the store has unique indexes (MongoDB, PostgreSQL, MySQL, Oracle, the memory store) an index keeps it, made by `leyyo run entity.schema`: run it before the service writes, since a store takes duplicates while the index is missing; elsewhere (Couchbase, Firestore, DynamoDB, Cosmos DB, SQL Server) a key document per value, in the transaction of the write. `findBy` and `getBy` read by such a field, and `@Unique({ isCode: true })` lets a caller send the code instead of the id in a relation.',
    examples: [
      {
        id: 'entity-unique',
        title: 'Two bikes with one frame number',
        intro: 'The frame number is unique in the branch.',
        kind: 'run',
        logs: false,
        code: `import { Field } from '@leyyo/core';
import { Entity, entityContext, entitySchema, Repo, Unique } from '@leyyo/entity';
import { MemoryEntityStore } from '@leyyo/entity/testing';

@Entity('velo.fleet.Bike', { isolation: ['tenant'] })
class Bike {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') @Unique({ isCode: true }) frameNo!: string;
}

${SETUP}
const bikes = new (class extends Repo<Bike> { constructor() { super(Bike, { collection: 'bikes' }); } })();
await entitySchema.apply(); // what \`leyyo run entity.schema\` does at deploy: the unique index of frameNo
await bikes.insert({ frameNo: 'VX-1042' });
try {
  await bikes.insert({ frameNo: 'VX-1042' });
} catch (e) {
  out('the second bike', { name: (e as Error).name, params: (e as { params?: unknown }).params });
}
out('read by its code', (await bikes.findBy('frameNo', 'VX-1042'))?.frameNo);`,
      },
    ],
    nest: 'A unique index and a catch of the driver’s error code per database (`23505`, `11000`, `ER_DUP_ENTRY`), turned into an answer by hand.',
  },
  {
    id: 'events',
    level: 'expert',
    label: 'Every write leaves its event',
    summary:
      'Every write of every entity leaves an event in the outbox, in the transaction of the write, on a topic of its entity: `{entity}.record-created`, `.record-updated` (with the fields that changed and the values of `@InHistory` fields), `.record-trashed`, `.record-recovered`, `.record-removed`. `OutboxRelay` sends them to a broker, or to handlers in the process, oldest first, each claimed so two pods never send one at once; a caller adds events of its own to a write (`events`), in the same transaction. A record is never saved without its event, and an event never goes out for a write that was rolled back.',
    examples: [
      {
        id: 'entity-events',
        title: 'The events of a bike, handled in the process',
        intro: 'No broker: a handler of the relay gets them, in the order they were written.',
        kind: 'run',
        logs: false,
        code: `import { Field } from '@leyyo/core';
import { Entity, entityContext, InHistory, OutboxRelay, Repo } from '@leyyo/entity';
import { drainOutbox, MemoryEntityStore } from '@leyyo/entity/testing';

@Entity('velo.fleet.Bike', { isolation: ['tenant'] })
class Bike {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') frameNo!: string;
  @Field('leyyo.core.PlainText') @InHistory() status!: string;
}

${SETUP}
const bikes = new (class extends Repo<Bike> { constructor() { super(Bike, { collection: 'bikes' }); } })();
const bike = await bikes.insert({ frameNo: 'VX-1042', status: 'ready' });
await bikes.update(bike.id, { status: 'rented' });
await bikes.trash(bike.id);

const seen: unknown[] = [];
const relay = new OutboxRelay({
  handlers: [{ handle: async (topic, data) => void seen.push({ topic, fields: (data as { fields?: unknown }).fields, values: (data as { values?: unknown }).values }) }],
});
await drainOutbox(relay);
out('the events', seen);`,
      },
    ],
    nest: 'An event published after the save, lost when the process dies in between, or published for a transaction that was rolled back; an outbox table and its relay written per project.',
  },
  {
    id: 'stores',
    level: 'expert',
    label: 'Where the records live',
    summary:
      'A record is a JSON document, kept by an entity store: `@leyyo/entity-mongodb`, `-couchbase`, `-firestore`, `-dynamodb`, `-cosmos` on the document stores of `@leyyo/document`, and `-postgres`, `-mysql`, `-mssql`, `-oracle` on `@leyyo/sql`, as a `(key, value, cas)` table per collection. Flat typed tables are not the entity’s: for them, write the SQL. Collections and indexes are made by a command, never on connect: `leyyo run entity.schema` (with `--dry-run` to see the plan) creates what the repositories need, a deploy step before the new version writes. `@leyyo/entity-http` serves the standard routes of an entity from one declaration, `@leyyo/entity-graphql` its GraphQL fields, `@leyyo/security-entity` the record rules of `@leyyo/security`.',
    examples: [
      {
        id: 'entity-stores',
        title: 'main.ts on PostgreSQL',
        intro:
          'The store of the entities opens the SQL connection of the service; the repositories stay as they are.',
        kind: 'code',
        result:
          'the same repositories, their records in a `(key, value jsonb, cas)` table per collection of PostgreSQL',
        code: `import { SQL_POSTGRES_CONFIG, SqlPostgres } from '@leyyo/sql-postgres';
import { PostgresEntityStore } from '@leyyo/entity-postgres';
import { CACHE_REDIS_CONFIG, CacheRedis } from '@leyyo/cache-redis';

SqlPostgres.create().configure(SQL_POSTGRES_CONFIG).attach();      // SQL_POSTGRES_HOST, ...
PostgresEntityStore.create().database('main').attach();             // the entity store "main" on it
CacheRedis.create().configure(CACHE_REDIS_CONFIG).attach();        // the cache of the repositories

// once per deploy, before the new version writes:
//   leyyo run entity.schema --dry-run
//   leyyo run entity.schema`,
      },
    ],
    nest: 'Each ORM with its own models, migrations and connection; the cache, the outbox and the tenant filter added per project.',
  },
  {
    id: 'schema',
    level: 'expert',
    label: 'Schema versions',
    summary:
      'An entity whose shape changes raises its `schema` and gives the step that turns a record of the previous version into the new one. A read upgrades an old record on the fly; the next write stores the new shape. Queries and indexes read what is stored, so after a deploy `EntityWorker` finds the entities with older records and upgrades them in the background, each record under its CAS, its revision raised and its cache cleared. A pod never writes a version higher than its own, so a rolling deploy never turns a record back.',
    examples: [
      {
        id: 'entity-schema',
        title: 'The brand of a bike becomes a relation',
        intro: 'Version 2 turns the text `brandId` into `{ id }`.',
        kind: 'code',
        result:
          'a stored `{ brandId: "corvelli" }` is read as `{ brand: { id: "corvelli" }, _schema: 2 }`; EntityWorker upgrades the stored records after the deploy',
        code: `@Entity('velo.fleet.Bike', {
  isolation: ['tenant'],
  schema: 2,
  upgrades: {
    2: (d) => {
      d['brand'] = { id: d['brandId'] };
      delete d['brandId'];
    },
  },
})
class Bike {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('object') @Relation(() => Brand) brand!: { id: string };
}

// main.ts: the worker upgrades what is stored, one pod per entity
entityLoops.add(new EntityWorker());`,
      },
    ],
    nest: 'A migration per change, run before the deploy, with the old pods still writing the old shape while it runs.',
  },
  {
    id: 'workers',
    level: 'expert',
    label: 'The loops of a service',
    summary:
      'Some work of the entities runs in the background: `OutboxRelay` sends the outbox, `EntityWorker` keeps `current` portions current and cascades a trash (`onDelete`), `EntitySearchFeeder` feeds the search engine, `EntityPairListener` clears the pair caches of every pod when a pair changes. `entityLoops.add(...)` hands them to the lifecycle: started when the application is ready, stopped when it drains, the relay last. With a broker the worker and the feeder take their events through the hub, one pod per event; without one they are handlers of the relay. Pairs are read once per target and kept 5 minutes per pod (`RelationSettings`), or shared through a cache connection.',
    examples: [
      {
        id: 'entity-workers',
        title: 'main.ts of a service with a broker',
        intro: 'The order matters: the relay is added last, so it is stopped first.',
        kind: 'code',
        result:
          'started in this order when the application is ready, stopped the other way round when it drains',
        code: `import { brokerHubTopics, brokers } from '@leyyo/broker';
import { hub } from '@leyyo/core';
import { EntityPairListener, EntitySearchFeeder, EntityWorker, entityLoops, OutboxRelay } from '@leyyo/entity';

hub.useTopics(brokerHubTopics(brokers.get('main')));
entityLoops.add(new EntityWorker());
entityLoops.add(new EntitySearchFeeder());
entityLoops.add(new EntityPairListener());
entityLoops.add(new OutboxRelay({ broker: brokers.get('main') }));

// assets/settings/default.json: pairs shared by the pods, a pair change sent to every pod
// { "leyyo.entity.RelationSettings": { "sharedPairCache": "pairs", "pairEvents": true } }`,
      },
    ],
    nest: 'Cron jobs and consumers of your own for each of these, started and stopped by hand.',
  },
  {
    id: 'security',
    level: 'expert',
    label: 'What a caller may read and write',
    summary:
      'One query filter, set at startup by a security package (`queryFilters.use(...)`), restricts every call: lists add its conditions to their query (so `total` stays right), reads leave out a record that does not match, writes treat it as missing and refuse to place a record outside the caller’s reach (`RecordOutOfReachError`). The record markers of `@leyyo/security` (`@Owner`, `@Parent`, `@Classification`, `@Boundary`) are guarded on writes: another value needs the permission `set-marker`. `@Encrypted()` stores a field encrypted by `@leyyo/protect`, bound to its field and tenant. `repo.across()` reads across isolations only with the permission `<entity FQN>:across`, every call logged. `@leyyo/security-entity` brings the record rules of `@leyyo/security` as such a filter.',
    examples: [
      {
        id: 'entity-security',
        title: 'Customers whose IBAN is encrypted, read across branches by an auditor',
        intro: 'The field and the permission; the rest is the repository’s.',
        kind: 'code',
        result:
          'the store and the cache hold only the payload of the IBAN; `across` fails with `AcrossDeniedError` (403) without the permission, and logs every call it serves',
        code: `@Entity('velo.billing.Customer', { isolation: ['tenant'] })
class Customer {
  @Field('leyyo.core.PlainText') @Filterable() name!: string;
  @Field('leyyo.core.PlainText') @Encrypted() iban!: string;
  @Field('leyyo.core.PlainText') @Owner() owner!: string;
}

dataProtection.configure({ store: new EntityKeyStore() }); // @leyyo/protect, @leyyo/protect-entity

// an auditor, with the permission velo.billing.Customer:across
const all = customers.across({ isolations: [{ tenant: 'velo-istanbul' }, { tenant: 'velo-kobenhavn' }] });
await all.list({ where: [{ name: 'name', op: 'starts', values: ['A'] }] });`,
      },
    ],
    nest: 'A tenant filter, an ownership check and column encryption written per repository; a query that forgets one leaks.',
  },
  {
    id: 'search',
    level: 'guru',
    label: 'Search, reports and a replica',
    summary:
      "Fields marked `@Search('high' | 'middle')` go into a search document per record, kept by a hook over an engine of `@leyyo/search` (`searchIndexHook`) and fed through the outbox by `EntitySearchFeeder`; `list({ query })` and the pair search then answer from the engine, `repo.reindex()` sends every document again. `repo.report(...)` groups and sums with the same checked filters, by `@DateParts` too. `@leyyo/entity-clickhouse` keeps a replica on ClickHouse, fed from the outbox, for reports that would load the store of the service.",
    examples: [
      {
        id: 'entity-search',
        title: 'Bikes found by their name',
        intro: 'The engine is Meilisearch here; any engine of `@leyyo/search` fits.',
        kind: 'code',
        result:
          '`bikes.list({ query: "corv" })` answers from the engine, the records read from the store; a pair search for a picker the same',
        code: `@Entity('velo.fleet.Bike', { isolation: ['tenant'] })
class Bike {
  @Field('leyyo.core.PlainText') @Search('high') name!: string;
  @Field('leyyo.core.PlainText') @Search('middle') frameNo!: string;
}

entities.hook(searchIndexHook(searches.get('main')));
entityLoops.add(new EntitySearchFeeder());`,
      },
    ],
    nest: 'An engine client of your own, documents written next to every save, and a reindex script.',
  },
];
