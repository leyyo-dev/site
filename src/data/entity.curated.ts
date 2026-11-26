/**
 * The entity page (`/entity/`, site-7): `@leyyo/entity`, Leyyo's own data layer. An entity and
 * its repository, relations stored as portions and views filled with pairs, lists with checked
 * filters, isolation, the trash, unique fields, the lifecycle events in the outbox, and where the
 * records live. The examples run on `MemoryEntityStore` of `@leyyo/entity/testing` (nothing to
 * install), one process each (`npm run examples:generate entity`, `isolate`), without a cache: a
 * repository without `cache` reads the store directly. Their outputs go into
 * `entity.generated.json`; no example prints an id or a time the run makes, so a run changes
 * nothing. The page draws them `natural` (`src/components/natural.ts`): each `out('label', expr);`
 * is shown as `console.log(expr);`, one scenario each. The memory store and the caller (`SETUP`)
 * are hidden lines (`// hide-start` … `// hide-end`), told in the page's intro; an entity declares
 * nothing of the system fields: the reads and writes give `Stored<T>`, which types them.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

/** The setup every example starts with: the memory store and the caller. */
const SETUP = `// hide-start
await MemoryEntityStore.create().attach().connect();
entityContext.use({ user: () => 'u-emma', language: () => 'en', isolation: { tenant: () => 'velo-istanbul' } });
// hide-end`;

/** The hidden imports of the store and the caller. */
const HARNESS = `// hide-start
import { entityContext } from '@leyyo/entity';
import { MemoryEntityStore } from '@leyyo/entity/testing';
// hide-end`;

export const ENTITY_SECTIONS: readonly PiiSink[] = [
  {
    id: 'define',
    level: 'beginner',
    label: 'An entity and its repository',
    summary:
      "An entity is a class with `@Entity(FQN)` and `@Field`s, like a DTO; `FQN` is the namespace of the package (`defineNamespace('velo.fleet')`) and the decorator adds the class name (`velo.fleet.Bike`), or `@Entity(FQN.of('Other'))` for another name; its repository is a class extending `Repo`, with the collection and the cache it uses. A write takes the fields a caller may set and fills the rest: the id (a UUID, or `ids: 'given'`), `createdAt` / `updatedAt`, `createdBy` / `updatedBy` from `entityContext`, and `_revision`, which moves on with every write. The class declares only its own fields: what a read or a write gives is a `Stored<Bike>` (`Stored<T>` of `@leyyo/entity-types`; `StoredRecord` of the repository, which gives the system fields as optional for a `Repo` without a class), the class with these system fields typed (`StoredFields`), so `bike._revision` is a `number` without a line for it. An update that names the revision it read fails with `RevisionConflictError` (409) when someone wrote in between, so two edits of one record never overwrite each other silently. Every read goes through the cache, with \"not found\" kept too. `@Infer` is the suggested form where a class is needed: each type is written once, in TypeScript, so a `@Field` can never drift from it, and the rules sit in the types. Under the example the TypeScript and the JavaScript it becomes stand side by side, with the record `leyyo gen` keeps.",
    examples: [
      {
        id: 'entity-define',
        title: 'A bike, inserted',
        intro: 'The caller sends the frame number and the battery; the repository fills the rest.',
        kind: 'run',
        logs: false,
        compiled: 'bike',
        code: `import { defineNamespace, Field } from '@leyyo/core';
import { Entity, Filterable, Repo, RevisionConflictError } from '@leyyo/entity';
${HARNESS}

const FQN = defineNamespace('velo.fleet');

@Entity(FQN, { isolation: ['tenant'] })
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
// compiled-end

${SETUP}
const bikes = new BikeRepo();

const bike = await bikes.insert({ frameNo: 'VX-1042', batteryPercent: 80 });
out('bike.createdBy', bike.createdBy);
out('bike._revision', bike._revision);`,
      },
      {
        id: 'entity-define-infer',
        title: 'The same bike with its types from TypeScript (suggested)',
        intro:
          'An entity stays a class (the repository builds on it), but `@Infer` takes the types of its fields from TypeScript: no `@Field`, the rules in the types (`Integer<{ min: 0; max: 100 }>`), recorded by `leyyo gen`. Decorators that say more than a type (`@Filterable`) stay.',
        kind: 'run',
        logs: false,
        compiled: 'bike',
        code: `import { defineNamespace, Infer, ValidationError } from '@leyyo/core';
import { Entity, Filterable, Repo } from '@leyyo/entity';
import type { Integer, PlainText } from '@leyyo/rule-types';
${HARNESS}

const FQN = defineNamespace('velo.fleet');

@Entity(FQN, { isolation: ['tenant'] })
@Infer()
export class Bike {
  id!: PlainText;
  @Filterable() frameNo!: PlainText;
  batteryPercent!: Integer<{ min: 0; max: 100 }>;
}

export class BikeRepo extends Repo<Bike> {
  constructor() {
    super(Bike, { collection: 'bikes' });
  }
}
// compiled-end

${SETUP}
const bikes = new BikeRepo();

const bike = await bikes.insert({ frameNo: 'VX-1042', batteryPercent: 80 });
out('bike._revision', bike._revision);

try {
  await bikes.insert({ frameNo: 'VX-1043', batteryPercent: 120 });
} catch (e) {
  out('refused', (e as ValidationError).items.map((item) => item.message));
}`,
      },
      {
        id: 'entity-define-revision',
        title: 'Two people edit the same bike',
        intro: 'Both read revision 1; the second update is refused.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field } from '@leyyo/core';
import { Entity, Filterable, Repo, RevisionConflictError } from '@leyyo/entity';
${HARNESS}

const FQN = defineNamespace('velo.fleet');

@Entity(FQN, { isolation: ['tenant'] })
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
const { id } = await bikes.insert({ frameNo: 'VX-1042', batteryPercent: 80 });

const read = await bikes.get(id);
await bikes.update(id, { batteryPercent: 64 }, { revision: read._revision });
try {
  await bikes.update(id, { batteryPercent: 99 }, { revision: read._revision });
} catch (e) {
  if (e instanceof RevisionConflictError) {
    out('error', e.name);
  }
}

const stored = await bikes.get(id);
out('stored.batteryPercent', stored.batteryPercent);
out('stored._revision', stored._revision);`,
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
        intro:
          'Hidden lines make the repositories `countries`, `brands` and `bikes` and the brand Corvelli of Italy. Only the brand’s id goes in; the view shows its pair, in the caller’s language.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field } from '@leyyo/core';
import { Entity, I18n, InPair, Relation, Repo } from '@leyyo/entity';
${HARNESS}

const CATALOG = defineNamespace('velo.catalog');
const FLEET = defineNamespace('velo.fleet');

@Entity(CATALOG, { mode: 'current' })
class Country {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('unknown') @I18n() @InPair('name') name!: Record<string, string>;
}
@Entity(CATALOG, { mode: 'current' })
class Brand {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') @InPair('name') title!: string;
  @Field('leyyo.core.PlainText') @InPair('icon') logo!: string;
  @Field('object') @Relation(() => Country, { inPortion: true }) country!: { id: string };
}
@Entity(FLEET, { isolation: ['tenant'] })
class Bike {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') frameNo!: string;
  @Field('object') @Relation(() => Brand, { mode: 'current' }) brand!: { id: string };
}

${SETUP}
// hide-start
const countries = new (class extends Repo<Country> { constructor() { super(Country, { collection: 'countries', ids: 'given' }); } })();
const brands = new (class extends Repo<Brand> { constructor() { super(Brand, { collection: 'brands', ids: 'given' }); } })();
const bikes = new (class extends Repo<Bike> { constructor() { super(Bike, { collection: 'bikes' }); } })();
await countries.insert({ id: 'IT', name: { en: 'Italy', tr: 'İtalya' } });
await brands.insert({ id: 'corvelli', title: 'Corvelli', logo: 'corvelli.svg', country: { id: 'IT' } });
// hide-end

const bike = await bikes.insert({ frameNo: 'VX-1042', brand: { id: 'corvelli' } });
out('bike.brand', bike.brand);

const view = await bikes.viewOf(bike);
out('view.brand', view['brand']);`,
      },
      {
        id: 'entity-relations-gone',
        title: 'The brand is removed',
        intro: 'The view keeps the relation and marks its name.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field } from '@leyyo/core';
import { Entity, I18n, InPair, Relation, Repo } from '@leyyo/entity';
${HARNESS}

const CATALOG = defineNamespace('velo.catalog');
const FLEET = defineNamespace('velo.fleet');

@Entity(CATALOG, { mode: 'current' })
class Country {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('unknown') @I18n() @InPair('name') name!: Record<string, string>;
}
@Entity(CATALOG, { mode: 'current' })
class Brand {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') @InPair('name') title!: string;
  @Field('leyyo.core.PlainText') @InPair('icon') logo!: string;
  @Field('object') @Relation(() => Country, { inPortion: true }) country!: { id: string };
}
@Entity(FLEET, { isolation: ['tenant'] })
class Bike {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') frameNo!: string;
  @Field('object') @Relation(() => Brand, { mode: 'current' }) brand!: { id: string };
}

${SETUP}
// hide-start
const countries = new (class extends Repo<Country> { constructor() { super(Country, { collection: 'countries', ids: 'given' }); } })();
const brands = new (class extends Repo<Brand> { constructor() { super(Brand, { collection: 'brands', ids: 'given' }); } })();
const bikes = new (class extends Repo<Bike> { constructor() { super(Bike, { collection: 'bikes' }); } })();
await countries.insert({ id: 'IT', name: { en: 'Italy', tr: 'İtalya' } });
await brands.insert({ id: 'corvelli', title: 'Corvelli', logo: 'corvelli.svg', country: { id: 'IT' } });
// hide-end
const bike = await bikes.insert({ frameNo: 'VX-1042', brand: { id: 'corvelli' } });

await brands.remove('corvelli');
const view = await bikes.viewOf(bike);
out('view.brand', view['brand']);`,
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
        title: 'The bikes with a low battery',
        intro: 'The filter of a caller, and a window too large: corrected to 100.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field } from '@leyyo/core';
import { Entity, Filterable, InvalidFilterError, Repo, Sortable } from '@leyyo/entity';
${HARNESS}

const FQN = defineNamespace('velo.fleet');

@Entity(FQN, { isolation: ['tenant'] })
class Bike {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') @Filterable() @Sortable() frameNo!: string;
  @Field('leyyo.core.Integer') @Filterable() @Sortable() batteryPercent!: number;
}

class BikeRepo extends Repo<Bike> {
  constructor() {
    super(Bike, { collection: 'bikes' });
  }
}

${SETUP}
const bikes = new BikeRepo();
await bikes.insert({ frameNo: 'VX-1042', batteryPercent: 12 });
await bikes.insert({ frameNo: 'VX-1043', batteryPercent: 80 });
await bikes.insert({ frameNo: 'VX-1044', batteryPercent: 18 });
await bikes.insert({ frameNo: 'VX-1045', batteryPercent: 55 });

const low = await bikes.list(
  {
    where: [{ name: 'batteryPercent', op: 'lt', values: [20] }],
    orderBy: [{ name: 'batteryPercent', direction: 'asc' }],
  },
  { limit: 500 },
);
out('frame numbers', low.items.map((bike) => bike.frameNo));
out('pagination', low.pagination);`,
      },
      {
        id: 'entity-lists-invalid',
        title: 'A filter that does not fit',
        intro: '`starts` is an operator of texts; the battery is a number.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field } from '@leyyo/core';
import { Entity, Filterable, InvalidFilterError, Repo, Sortable } from '@leyyo/entity';
${HARNESS}

const FQN = defineNamespace('velo.fleet');

@Entity(FQN, { isolation: ['tenant'] })
class Bike {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') @Filterable() @Sortable() frameNo!: string;
  @Field('leyyo.core.Integer') @Filterable() @Sortable() batteryPercent!: number;
}

class BikeRepo extends Repo<Bike> {
  constructor() {
    super(Bike, { collection: 'bikes' });
  }
}

${SETUP}
const bikes = new BikeRepo();
await bikes.insert({ frameNo: 'VX-1042', batteryPercent: 12 });
await bikes.insert({ frameNo: 'VX-1043', batteryPercent: 80 });
await bikes.insert({ frameNo: 'VX-1044', batteryPercent: 18 });
await bikes.insert({ frameNo: 'VX-1045', batteryPercent: 55 });

try {
  await bikes.list({ where: [{ name: 'batteryPercent', op: 'starts', values: ['1'] }] });
} catch (e) {
  if (e instanceof InvalidFilterError) {
    out('error', e.message);
  }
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
        title: 'A rental with a slug and the parts of its start',
        intro: 'The caller sends the bike and the start.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field } from '@leyyo/core';
import { DateParts, Derived, Entity, FieldNotWritableError, Immutable, Repo } from '@leyyo/entity';
${HARNESS}

const FQN = defineNamespace('velo.rentals');

@Entity(FQN, { isolation: ['tenant'] })
class Rental {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') @Immutable() bikeNo!: string;
  @Field('leyyo.core.PlainText') @DateParts() startsAt!: string;
  @Field('leyyo.core.PlainText')
  @Derived((d) => \`\${String(d['bikeNo']).toLowerCase()}-\${String(d['startsAt']).slice(0, 10)}\`, { from: ['bikeNo', 'startsAt'], when: 'insert' })
  slug!: string;
  declare readonly startsAtParts: Record<string, number>; // written by @DateParts
}

class RentalRepo extends Repo<Rental> {
  constructor() {
    super(Rental, { collection: 'rentals' });
  }
}

${SETUP}
const rentals = new RentalRepo();
const rental = await rentals.insert({ bikeNo: 'VX-1042', startsAt: '2026-11-06T09:30:00.000Z' });

out('rental.slug', rental.slug);
out('rental.startsAtParts', rental.startsAtParts);`,
      },
      {
        id: 'entity-fields-update',
        title: 'The rental moves to the next day',
        intro: "The slug is made at the insert only (`when: 'insert'`), so it stays.",
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field } from '@leyyo/core';
import { DateParts, Derived, Entity, FieldNotWritableError, Immutable, Repo } from '@leyyo/entity';
${HARNESS}

const FQN = defineNamespace('velo.rentals');

@Entity(FQN, { isolation: ['tenant'] })
class Rental {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') @Immutable() bikeNo!: string;
  @Field('leyyo.core.PlainText') @DateParts() startsAt!: string;
  @Field('leyyo.core.PlainText')
  @Derived((d) => \`\${String(d['bikeNo']).toLowerCase()}-\${String(d['startsAt']).slice(0, 10)}\`, { from: ['bikeNo', 'startsAt'], when: 'insert' })
  slug!: string;
  declare readonly startsAtParts: Record<string, number>; // written by @DateParts
}

class RentalRepo extends Repo<Rental> {
  constructor() {
    super(Rental, { collection: 'rentals' });
  }
}

${SETUP}
const rentals = new RentalRepo();
const rental = await rentals.insert({ bikeNo: 'VX-1042', startsAt: '2026-11-06T09:30:00.000Z' });

await rentals.update(rental.id, { startsAt: '2026-11-07T10:00:00.000Z' });
const moved = await rentals.get(rental.id);
out('moved.slug', moved.slug);`,
      },
      {
        id: 'entity-fields-immutable',
        title: 'Another bike for the rental',
        intro: 'The bike of a rental never changes.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field } from '@leyyo/core';
import { DateParts, Derived, Entity, FieldNotWritableError, Immutable, Repo } from '@leyyo/entity';
${HARNESS}

const FQN = defineNamespace('velo.rentals');

@Entity(FQN, { isolation: ['tenant'] })
class Rental {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') @Immutable() bikeNo!: string;
  @Field('leyyo.core.PlainText') @DateParts() startsAt!: string;
  @Field('leyyo.core.PlainText')
  @Derived((d) => \`\${String(d['bikeNo']).toLowerCase()}-\${String(d['startsAt']).slice(0, 10)}\`, { from: ['bikeNo', 'startsAt'], when: 'insert' })
  slug!: string;
  declare readonly startsAtParts: Record<string, number>; // written by @DateParts
}

class RentalRepo extends Repo<Rental> {
  constructor() {
    super(Rental, { collection: 'rentals' });
  }
}

${SETUP}
const rentals = new RentalRepo();
const rental = await rentals.insert({ bikeNo: 'VX-1042', startsAt: '2026-11-06T09:30:00.000Z' });

try {
  await rentals.update(rental.id, { bikeNo: 'VX-2001' });
} catch (e) {
  if (e instanceof FieldNotWritableError) {
    out('fields', e.params['fields']);
  }
}`,
      },
    ],
    nest: 'Slugs, creators and dates set in a subscriber or a service method, and a field nobody may change guarded by a check in every update path.',
  },
  {
    id: 'system-fields',
    level: 'beginner',
    label: 'System fields: who wrote, when, which revision',
    summary:
      "Every record carries `id`, `createdAt`, `createdBy`, `updatedAt`, `updatedBy` and `_revision`, written by the repository and never by a caller (another value is `FieldNotWritableError`). On the server the reads and writes of a repository type them (`Stored<T>`, its `StoredFields` with `createdBy` and `updatedBy` as stored), so an entity class declares none of them; a repository without a class gives them as optional. Answers send them, and a front end types them with `SystemFields` of `@leyyo/entity-types` (`interface Bike extends SystemFields { frameNo: string }`), which also has `_actions`, sent only when asked. `_trashId`, `_schema` and `_auth` (the record ACL) stay in the backend: never sent, never selectable. `createdBy` / `updatedBy` are stored as ids (`SysUser`): `{ user, client, actor, kind, source }`, the user (`jwt.sub`), the client the token was issued to (`jwt.azp`), who acts for the user (`jwt.act`, left out when it is the user), the kind of the call (`asl.kind`: `http`, `event`, `cron`, ...) and what names it within its kind (a route such as `PUT /bikes`, a topic, a job, a command, a stage; `callHandler.source` of `@leyyo/core` is that one text). The repository reads them through `entityContext`: `source` is `callHandler.source`, which every transport writes (an HTTP route, a GraphQL field, a WebSocket message, a gRPC method, a job, a topic or queue), unless `entityContext.use({ source })` gives one; when neither has it, the topic of an `event` or `mqtt` call. Empty parts are left out: `{}` means nothing was known, and a job never writes the service’s own name as a client. Answers send `user`, `client` and `actor` as pairs (`SysUserView`): `users.hook(...)` names users and actors (the users service), `clients.hook(...)` clients (the OIDC service) (both `SysUserHooks`), each hook a `SysUserHook` (`pairs(ids)`) or a hook transport, one ask per hook for all the records of an answer, a pair kept 10 minutes in the process; one object may serve both, a second hook is `leyyo.entity.sys-user-hooked-twice`. Without a hook a part is `{ id, name: id }`; an id the hook does not know, or a hook that fails, is `{ id, name: '?id' }` with a warning, so an answer never fails because of it. Events and history keep the ids, since a name there would go stale. Lists filter on `createdBy.user`, `updatedBy.client` and the other parts, as texts; they never sort on them (a sort on `createdBy.user` is `FilterFieldError` with `use: 'sort'`).",
    examples: [
      {
        id: 'entity-system-fields',
        title: 'A bike written by two people',
        intro:
          'Emma inserts it with `POST /bikes`, Deniz renames it with `PATCH /bikes/:id`, both from the desk app (`velo-desk`); hidden lines set the caller of each call, as a transport does.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field } from '@leyyo/core';
import { Entity, Filterable, Repo, users } from '@leyyo/entity';
${HARNESS}

const FQN = defineNamespace('velo.fleet');

@Entity(FQN, { isolation: ['tenant'] })
class Bike {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') @Filterable() frameNo!: string;
}

class BikeRepo extends Repo<Bike> {
  constructor() {
    super(Bike, { collection: 'bikes' });
  }
}

// hide-start
await MemoryEntityStore.create().attach().connect();
let user = 'u-emma';
let source = 'POST /bikes';
entityContext.use({ user: () => user, client: () => 'velo-desk', source: () => source, language: () => 'en', isolation: { tenant: () => 'velo-istanbul' } });
// hide-end
const bikes = new BikeRepo();

const bike = await bikes.insert({ frameNo: 'VX-1042' });
// hide-start
user = 'u-deniz';
source = 'PATCH /bikes/:id';
// hide-end
await bikes.update(bike.id, { frameNo: 'VX-1042B' });

const stored = await bikes.get(bike.id);
out('stored.createdBy', stored.createdBy);
out('stored.updatedBy', stored.updatedBy);`,
      },
      {
        id: 'entity-system-fields-shown',
        title: 'The same bike, shown',
        intro: 'The users hook knows Emma; Deniz is not known to it, and the desk app has no hook.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field } from '@leyyo/core';
import { Entity, Filterable, Repo, users } from '@leyyo/entity';
${HARNESS}

const FQN = defineNamespace('velo.fleet');

@Entity(FQN, { isolation: ['tenant'] })
class Bike {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') @Filterable() frameNo!: string;
}

class BikeRepo extends Repo<Bike> {
  constructor() {
    super(Bike, { collection: 'bikes' });
  }
}

// hide-start
await MemoryEntityStore.create().attach().connect();
let user = 'u-emma';
let source = 'POST /bikes';
entityContext.use({ user: () => user, client: () => 'velo-desk', source: () => source, language: () => 'en', isolation: { tenant: () => 'velo-istanbul' } });
// hide-end
const bikes = new BikeRepo();

const bike = await bikes.insert({ frameNo: 'VX-1042' });
// hide-start
user = 'u-deniz';
source = 'PATCH /bikes/:id';
// hide-end
await bikes.update(bike.id, { frameNo: 'VX-1042B' });

// main.ts, once: the users service names the users (a remote, a hook transport, ...)
users.hook({
  pairs: async (ids) => ids.filter((id) => id === 'u-emma').map((id) => ({ id, name: 'Emma Lind' })),
});

const view = await bikes.viewOf(await bikes.get(bike.id));
out('view.createdBy', view['createdBy']);
out('view.updatedBy', view['updatedBy']);`,
      },
      {
        id: 'entity-system-fields-filter',
        title: 'The bikes Emma created',
        intro: 'A filter on the user of `createdBy`.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field } from '@leyyo/core';
import { Entity, Filterable, Repo, users } from '@leyyo/entity';
${HARNESS}

const FQN = defineNamespace('velo.fleet');

@Entity(FQN, { isolation: ['tenant'] })
class Bike {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') @Filterable() frameNo!: string;
}

class BikeRepo extends Repo<Bike> {
  constructor() {
    super(Bike, { collection: 'bikes' });
  }
}

// hide-start
await MemoryEntityStore.create().attach().connect();
let user = 'u-emma';
let source = 'POST /bikes';
entityContext.use({ user: () => user, client: () => 'velo-desk', source: () => source, language: () => 'en', isolation: { tenant: () => 'velo-istanbul' } });
// hide-end
const bikes = new BikeRepo();

const bike = await bikes.insert({ frameNo: 'VX-1042' });
// hide-start
user = 'u-deniz';
source = 'PATCH /bikes/:id';
// hide-end
await bikes.update(bike.id, { frameNo: 'VX-1042B' });

const byEmma = await bikes.list({ where: [{ name: 'createdBy.user', op: 'eq', values: ['u-emma'] }] });
out('frame numbers', byEmma.items.map((item) => item.frameNo));`,
      },
      {
        id: 'entity-sys-user-upgrade',
        title: 'Records written before the named parts',
        intro:
          'Older versions stored a tuple, first `[user, client?, actor?]`, then `[client, user?, actor?]`. `sysUserUpgrade()` is the schema step that turns both into the object; `userFirstBefore` (`SysUserUpgradeOptions`) says when the order changed, since the values cannot tell it. A tuple with nothing known (`[null]`) becomes `{}`, and an object is left as it is.',
        kind: 'run',
        logs: false,
        code: `import { sysUserUpgrade } from '@leyyo/entity';

// on the entity: @Entity(FQN, { schema: 2, upgrades: { 2: sysUserUpgrade({ userFirstBefore: '2026-11-08T10:00:00.000Z' }) } })
const upgrade = sysUserUpgrade({ userFirstBefore: '2026-11-08T10:00:00.000Z' });

const bike: Record<string, unknown> = {
  createdAt: '2026-10-02T08:00:00.000Z',
  createdBy: ['u-emma', 'velo-desk'], // before the moment: [user, client]
  updatedAt: '2026-11-20T09:00:00.000Z',
  updatedBy: ['billing-service'], // after it: [client]
};
upgrade(bike);

out('createdBy', bike['createdBy']);
out('updatedBy', bike['updatedBy']);`,
      },
    ],
    nest: 'A `createdBy` column holding one user id, filled by a subscriber; the name read with a join or a call per row, and nothing about the client, the job or the topic that wrote.',
  },
  {
    id: 'http',
    level: 'beginner',
    label: 'The standard routes of an entity',
    summary:
      '`@leyyo/entity-http` serves an entity from one declaration: `EntityApi(Bike)` is the contract (lists with `limit` and `offset`, `POST /filter`, pairs, views, create, replace and patch with the revision, delete to the trash, clone), `EntityController(BikeApi, Bike)` serves it from the repository, and a `@Remote` of the same contract reads it from another service. The input is the entity’s own `@Field`s, checked before the repository sees it; every answer carries the system fields, cut by `fields` and with `_actions` when asked (below). `routes` or `except` narrows the routes; the portion routes take only a service’s machine token, and `GET /:id/raw` (the record as stored, below) only a caller with the permission `raw`.',
    examples: [
      {
        id: 'entity-http',
        title: 'Bikes over HTTP, and from another service',
        intro: 'Three classes; the routes and their checks come from the entity.',
        kind: 'code',
        result:
          '`GET /bikes?limit=20&fields=frameNo&actions=true`, `POST /bikes/filter`, `GET /bikes/pairs`, `GET /bikes/:id`, `POST /bikes`, `PATCH /bikes/:id?revision=3`, `DELETE /bikes/:id`, `GET /bikes/:id/raw` (with the permission `raw`, below), and no clone (`except`); the shop reads `pairsOf` and `portionsOf` through the remote',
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
    id: 'select',
    level: 'beginner',
    label: 'What an answer sends: `?fields=`',
    summary:
      "In the query of a list, a name without a dot belongs to Leyyo: `query`, `limit`, `offset`, `sort`, `fields`, `actions`, and `revision` of the writes; a dotted name is always a filter (`status.in=active`). So a field never clashes with a parameter, and a new parameter needs no prefix. An application never takes a query parameter of these names on its own routes; a check at the start that refuses such a route is planned. `fields` cuts the records of `GET /bikes`, `POST /bikes/filter` (in its query, like the paging) and `GET /bikes/:id`: the paths to send, separated by commas, dotted for nested ones (`dock.city`), `[]` for each element of an array (`tags[].name`), system fields too (`createdBy`, `createdBy.user`, `_revision`); `id` always comes, and `*` sends the whole record. Without it a list sends the fields marked `@InList()` with `id`, the columns of the entity’s list (the whole record when it marks none), and a read by id sends the whole record. A path the entity has not, an index (`dock[0]`), or a field it never shows (`_trashId`, `_schema`, `_auth`) is refused with 422 `FilterFieldError` (`use: 'select'`), never left out silently; at most 50 paths. The repository reads only those paths from the store, and the pairs of a cut record are filled as usual. On the front end, a list asks only for the fields it shows; view, edit and clone pages read the record by its id when they open, the whole record, even when the row is at hand. The routes take them as `ViewInput` of `@leyyo/entity-http` (`fields`, `actions`). For a controller of your own, `repo.selectOf(fields, 'list' | 'one')` checks the paths and `repo.pick(doc, select)` cuts a record.",
    examples: [
      {
        id: 'entity-select',
        title: 'A bike list with its two columns',
        intro:
          "The list has its columns (`@InList`). Hidden lines give the service a security provider (the portion routes take a service’s token) and its repository, `ids: 'given'`.",
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field } from '@leyyo/core';
import { HttpApi } from '@leyyo/common-http';
import { Entity, InList, Repo } from '@leyyo/entity';
import { EntityApi, EntityController } from '@leyyo/entity-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test';
${HARNESS}
// hide-start
import { PlainSecurityProvider } from '@leyyo/security';
// hide-end

const FQN = defineNamespace('velo.fleet');

@Entity(FQN, { isolation: ['tenant'] })
class Bike {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') @InList() frameNo!: string;
  @Field('leyyo.core.Integer') @InList() batteryPercent!: number;
  @Field('leyyo.core.PlainText') notes!: string;
  @Field('object') dock!: { city: string; slot: number };
}

@HttpApi('/bikes')
class BikeApi extends EntityApi(Bike) {}

@Controller()
class BikeController extends EntityController(BikeApi, Bike) {}

// hide-start
PlainSecurityProvider.create()
  .security({ defaultSchemes: ['service'], schemes: { service: { extract: () => undefined, verify: () => undefined } } })
  .attach();
// hide-end
${SETUP}
const bikes = new (class extends Repo<Bike> { constructor() { super(Bike, { collection: 'bikes', ids: 'given' }); } })(); // hide
await bikes.insert({ id: 'b-17', frameNo: 'VX-1042', batteryPercent: 64, notes: 'new brake pads', dock: { city: 'Istanbul', slot: 7 } });

const app = await testKit.app({ classes: [BikeController, HttpServerHost], config: { DEPLOY_ENV: 'development' } });

const res = await app.inject({ method: 'GET', path: '/bikes' });
out('items', (res.body as { items: unknown[] }).items);
await app.stop(); // hide`,
      },
      {
        id: 'entity-select-paths',
        title: 'Other paths, asked by the caller',
        intro: 'A nested path, a system field and the revision; the id always comes.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field } from '@leyyo/core';
import { HttpApi } from '@leyyo/common-http';
import { Entity, InList, Repo } from '@leyyo/entity';
import { EntityApi, EntityController } from '@leyyo/entity-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test';
${HARNESS}
// hide-start
import { PlainSecurityProvider } from '@leyyo/security';
// hide-end

const FQN = defineNamespace('velo.fleet');

@Entity(FQN, { isolation: ['tenant'] })
class Bike {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') @InList() frameNo!: string;
  @Field('leyyo.core.Integer') @InList() batteryPercent!: number;
  @Field('leyyo.core.PlainText') notes!: string;
  @Field('object') dock!: { city: string; slot: number };
}

@HttpApi('/bikes')
class BikeApi extends EntityApi(Bike) {}

@Controller()
class BikeController extends EntityController(BikeApi, Bike) {}

// hide-start
PlainSecurityProvider.create()
  .security({ defaultSchemes: ['service'], schemes: { service: { extract: () => undefined, verify: () => undefined } } })
  .attach();
// hide-end
${SETUP}
const bikes = new (class extends Repo<Bike> { constructor() { super(Bike, { collection: 'bikes', ids: 'given' }); } })(); // hide
await bikes.insert({ id: 'b-17', frameNo: 'VX-1042', batteryPercent: 64, notes: 'new brake pads', dock: { city: 'Istanbul', slot: 7 } });

const app = await testKit.app({ classes: [BikeController, HttpServerHost], config: { DEPLOY_ENV: 'development' } });

const res = await app.inject({ method: 'GET', path: '/bikes?fields=dock.city,createdBy,_revision' });
out('items', (res.body as { items: unknown[] }).items);
await app.stop(); // hide`,
      },
      {
        id: 'entity-select-one',
        title: 'One field of one bike',
        intro: '`GET /bikes/:id` sends the whole record; `?fields=` cuts it.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field } from '@leyyo/core';
import { HttpApi } from '@leyyo/common-http';
import { Entity, InList, Repo } from '@leyyo/entity';
import { EntityApi, EntityController } from '@leyyo/entity-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test';
${HARNESS}
// hide-start
import { PlainSecurityProvider } from '@leyyo/security';
// hide-end

const FQN = defineNamespace('velo.fleet');

@Entity(FQN, { isolation: ['tenant'] })
class Bike {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') @InList() frameNo!: string;
  @Field('leyyo.core.Integer') @InList() batteryPercent!: number;
  @Field('leyyo.core.PlainText') notes!: string;
  @Field('object') dock!: { city: string; slot: number };
}

@HttpApi('/bikes')
class BikeApi extends EntityApi(Bike) {}

@Controller()
class BikeController extends EntityController(BikeApi, Bike) {}

// hide-start
PlainSecurityProvider.create()
  .security({ defaultSchemes: ['service'], schemes: { service: { extract: () => undefined, verify: () => undefined } } })
  .attach();
// hide-end
${SETUP}
const bikes = new (class extends Repo<Bike> { constructor() { super(Bike, { collection: 'bikes', ids: 'given' }); } })(); // hide
await bikes.insert({ id: 'b-17', frameNo: 'VX-1042', batteryPercent: 64, notes: 'new brake pads', dock: { city: 'Istanbul', slot: 7 } });

const app = await testKit.app({ classes: [BikeController, HttpServerHost], config: { DEPLOY_ENV: 'development' } });

const res = await app.inject({ method: 'GET', path: '/bikes/b-17?fields=notes' });
out('body', res.body);
await app.stop(); // hide`,
      },
      {
        id: 'entity-select-refused',
        title: 'A field that stays in the backend',
        intro: '`_trashId` is never sent.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field } from '@leyyo/core';
import { HttpApi } from '@leyyo/common-http';
import { Entity, InList, Repo } from '@leyyo/entity';
import { EntityApi, EntityController } from '@leyyo/entity-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test';
${HARNESS}
// hide-start
import { PlainSecurityProvider } from '@leyyo/security';
// hide-end

const FQN = defineNamespace('velo.fleet');

@Entity(FQN, { isolation: ['tenant'] })
class Bike {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') @InList() frameNo!: string;
  @Field('leyyo.core.Integer') @InList() batteryPercent!: number;
  @Field('leyyo.core.PlainText') notes!: string;
  @Field('object') dock!: { city: string; slot: number };
}

@HttpApi('/bikes')
class BikeApi extends EntityApi(Bike) {}

@Controller()
class BikeController extends EntityController(BikeApi, Bike) {}

// hide-start
PlainSecurityProvider.create()
  .security({ defaultSchemes: ['service'], schemes: { service: { extract: () => undefined, verify: () => undefined } } })
  .attach();
// hide-end
${SETUP}
const bikes = new (class extends Repo<Bike> { constructor() { super(Bike, { collection: 'bikes', ids: 'given' }); } })(); // hide
await bikes.insert({ id: 'b-17', frameNo: 'VX-1042', batteryPercent: 64, notes: 'new brake pads', dock: { city: 'Istanbul', slot: 7 } });

const app = await testKit.app({ classes: [BikeController, HttpServerHost], config: { DEPLOY_ENV: 'development' } });

const res = await app.inject({ method: 'GET', path: '/bikes?fields=_trashId' });
const error = res.body as { name: string; params: Record<string, unknown> };
out('res.status', res.status);
out('error.name', error.name);
out('error.params', error.params);
await app.stop(); // hide`,
      },
    ],
    nest: 'A DTO per shape (`BikeListItemDto`, `BikeDetailDto`), or a `select` built from a query parameter by hand and checked by nobody; asking for another column means a new DTO.',
  },
  {
    id: 'isolation',
    level: 'expert',
    label: 'Isolation: one store, records that never mix',
    summary:
      "An entity with `isolation: ['tenant']` (or several names: a tenant and a branch) keeps the isolation in every key and every query: the value comes from `entityContext` at each call, so a read, a list, a cache key and an event of one tenant never reach another’s records, and a code never forgets a `where tenant =`. A call without the value fails with `IsolationMissingError`. Reading across isolations is a separate, read-only view, `repo.across()`, that asks the permission `<entity FQN>:across` and logs every call. Work that no call carries (a nightly job, an event handler, a timeout of a state machine of `@leyyo/flow-entity`) knows the tenant itself and says it with `entityContext.runIn(isolation, work)`: inside `work` the isolation readers are not asked for the names given, so the repositories read, write and key records in that isolation, through every await of `work` and nowhere else; it resolves with what `work` resolves. Names it leaves out are read as usual, and a `runIn` inside another keeps the outer values it does not replace. It checks no permission: the code that calls it is trusted to know the tenant, so it belongs in jobs and event handlers that take the tenant from their own data, never where a caller’s input names it (reading across tenants stays `across()`). `Repo.readIn(isolation, id)` and `Repo.stateIn(isolation, id)` read one record in a given isolation past the cache, for event handlers; `runIn` covers everything else, writes included.",
    examples: [
      {
        id: 'entity-isolation',
        title: 'Two branches, one collection',
        intro:
          'A bike of Istanbul, then a call from Copenhagen; a hidden line sets the tenant of each call, as a transport does.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field } from '@leyyo/core';
import { Entity, Filterable, Repo } from '@leyyo/entity';
${HARNESS}

const FQN = defineNamespace('velo.fleet');

@Entity(FQN, { isolation: ['tenant'] })
class Bike {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') @Filterable() frameNo!: string;
}

class BikeRepo extends Repo<Bike> {
  constructor() {
    super(Bike, { collection: 'bikes' });
  }
}

// hide-start
await MemoryEntityStore.create().attach().connect();
let tenant = 'velo-istanbul';
entityContext.use({ user: () => 'u-emma', language: () => 'en', isolation: { tenant: () => tenant } });
// hide-end
const bikes = new BikeRepo();

const istanbul = await bikes.insert({ frameNo: 'VX-1042' });

// a call from Copenhagen
tenant = 'velo-kobenhavn'; // hide
await bikes.insert({ frameNo: 'KB-7' });

const page = await bikes.list();
out('frame numbers', page.items.map((bike) => bike.frameNo));
out('Istanbul’s bike', await bikes.find(istanbul.id));`,
      },
      {
        id: 'entity-run-in',
        title: 'A nightly job closes the overdue rentals of a tenant',
        intro:
          'The job runs outside any call, so its reader of `tenant` finds nothing, until `runIn` names the tenant.',
        source:
          'entity-mono/docs/use-cases.md (entity-u587), workspaces/base/test/run-in.test.ts (entity-t586)',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field } from '@leyyo/core';
import { Entity, entityContext, Filterable, IsolationMissingError, Repo } from '@leyyo/entity';
// hide-start
import { MemoryEntityStore } from '@leyyo/entity/testing';
// hide-end

const FQN = defineNamespace('velo.rentals');

@Entity(FQN, { isolation: ['tenant'] })
class Rental {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') @Filterable() status!: string;
}

class RentalRepo extends Repo<Rental> {
  constructor() {
    super(Rental, { collection: 'rentals' });
  }
}

await MemoryEntityStore.create().attach().connect(); // hide
// A job: no call names a tenant.
entityContext.use({ client: () => 'rentals', user: () => 'nightly-job', isolation: { tenant: () => undefined } });
const rentals = new RentalRepo();

const id = await entityContext.runIn({ tenant: 'velo-istanbul' }, async () => {
  const rental = await rentals.insert({ status: 'open' });
  await rentals.update(rental.id, { status: 'overdue' });
  return rental.id;
});

const inIstanbul = await entityContext.runIn({ tenant: 'velo-istanbul' }, () => rentals.find(id));
out('inIstanbul.status', inIstanbul?.status);

const inKobenhavn = await entityContext.runIn({ tenant: 'velo-kobenhavn' }, () => rentals.find(id));
out('inKobenhavn', inKobenhavn);`,
      },
      {
        id: 'entity-run-in-missing',
        title: 'The same job, without `runIn`',
        intro: 'Every read or write fails closed.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field } from '@leyyo/core';
import { Entity, entityContext, Filterable, IsolationMissingError, Repo } from '@leyyo/entity';
// hide-start
import { MemoryEntityStore } from '@leyyo/entity/testing';
// hide-end

const FQN = defineNamespace('velo.rentals');

@Entity(FQN, { isolation: ['tenant'] })
class Rental {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') @Filterable() status!: string;
}

class RentalRepo extends Repo<Rental> {
  constructor() {
    super(Rental, { collection: 'rentals' });
  }
}

await MemoryEntityStore.create().attach().connect(); // hide
// A job: no call names a tenant.
entityContext.use({ client: () => 'rentals', user: () => 'nightly-job', isolation: { tenant: () => undefined } });
const rentals = new RentalRepo();

const id = await entityContext.runIn({ tenant: 'velo-istanbul' }, async () => {
  const rental = await rentals.insert({ status: 'open' });
  await rentals.update(rental.id, { status: 'overdue' });
  return rental.id;
});

try {
  await rentals.find(id);
} catch (e) {
  if (e instanceof IsolationMissingError) {
    out('error', e.name);
  }
}`,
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
        code: `import { defineNamespace, Field } from '@leyyo/core';
import { Entity, Repo } from '@leyyo/entity';
${HARNESS}

const FQN = defineNamespace('velo.fleet');

@Entity(FQN, { isolation: ['tenant'] })
class Bike {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') frameNo!: string;
}

class BikeRepo extends Repo<Bike> {
  constructor() {
    super(Bike, { collection: 'bikes' });
  }
}

${SETUP}
const bikes = new BikeRepo();
const bike = await bikes.insert({ frameNo: 'VX-1042' });

const trashId = await bikes.trash(bike.id);
out('found', await bikes.find(bike.id));
out('listed', (await bikes.list()).items);

const recovered = await bikes.recover(trashId);
out('recovered', recovered);
out('frameNo', (await bikes.find(bike.id))?.frameNo);`,
      },
      {
        id: 'entity-trash-remove',
        title: 'A bike removed for good',
        intro: 'No trash, no way back.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field } from '@leyyo/core';
import { Entity, Repo } from '@leyyo/entity';
${HARNESS}

const FQN = defineNamespace('velo.fleet');

@Entity(FQN, { isolation: ['tenant'] })
class Bike {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') frameNo!: string;
}

class BikeRepo extends Repo<Bike> {
  constructor() {
    super(Bike, { collection: 'bikes' });
  }
}

${SETUP}
const bikes = new BikeRepo();
const bike = await bikes.insert({ frameNo: 'VX-1042' });

await bikes.remove(bike.id);
out('found', await bikes.find(bike.id));`,
      },
    ],
    nest: 'A `deletedAt` column and `withDeleted` of TypeORM; every query of your own remembers the filter, and recovering a record and its relations is code of your own.',
  },
  {
    id: 'unique',
    level: 'expert',
    label: 'Unique fields and codes',
    summary:
      '`@Unique()` keeps a value unique in its isolation (`with` names more fields it is unique together with); a write that breaks it fails with `UniqueConflictError` (409) naming the field. Where the store has unique indexes (MongoDB, PostgreSQL, MySQL, Oracle, the memory store) an index keeps it, made by the schema (at start in development and test, by `leyyo run entity.schema` in a deploy step elsewhere): it must exist before the service writes, since a store takes duplicates while the index is missing; elsewhere (Couchbase, Firestore, DynamoDB, Cosmos DB, SQL Server) a key document per value, in the transaction of the write. `findBy` and `getBy` read by such a field, and `@Unique({ isCode: true })` lets a caller send the code instead of the id in a relation.',
    examples: [
      {
        id: 'entity-unique',
        title: 'Two bikes with one frame number',
        intro: 'The frame number is unique in the branch.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field } from '@leyyo/core';
import { Entity, entitySchema, Repo, Unique, UniqueConflictError } from '@leyyo/entity';
${HARNESS}

const FQN = defineNamespace('velo.fleet');

@Entity(FQN, { isolation: ['tenant'] })
class Bike {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') @Unique({ isCode: true }) frameNo!: string;
}

class BikeRepo extends Repo<Bike> {
  constructor() {
    super(Bike, { collection: 'bikes' });
  }
}

${SETUP}
const bikes = new BikeRepo();
await entitySchema.apply(); // what \`leyyo run entity.schema\` does at deploy: the unique index of frameNo
await bikes.insert({ frameNo: 'VX-1042' });

try {
  await bikes.insert({ frameNo: 'VX-1042' });
} catch (e) {
  if (e instanceof UniqueConflictError) {
    out('error.params', e.params);
  }
}`,
      },
      {
        id: 'entity-unique-code',
        title: 'A bike read by its frame number',
        intro: '`isCode` makes the field a key to read by.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field } from '@leyyo/core';
import { Entity, entitySchema, Repo, Unique, UniqueConflictError } from '@leyyo/entity';
${HARNESS}

const FQN = defineNamespace('velo.fleet');

@Entity(FQN, { isolation: ['tenant'] })
class Bike {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') @Unique({ isCode: true }) frameNo!: string;
}

class BikeRepo extends Repo<Bike> {
  constructor() {
    super(Bike, { collection: 'bikes' });
  }
}

${SETUP}
const bikes = new BikeRepo();
await entitySchema.apply(); // what \`leyyo run entity.schema\` does at deploy: the unique index of frameNo
await bikes.insert({ frameNo: 'VX-1042' });

const bike = await bikes.findBy('frameNo', 'VX-1042');
out('bike.frameNo', bike?.frameNo);`,
      },
    ],
    nest: 'A unique index and a catch of the driver’s error code per database (`23505`, `11000`, `ER_DUP_ENTRY`), turned into an answer by hand.',
  },
  {
    id: 'events',
    level: 'expert',
    label: 'Every write leaves its event',
    summary:
      'Every write of every entity leaves an event in the outbox, in the transaction of the write, on a topic of its entity: `{entity}.record-created`, `.record-updated` (with the fields that changed and the values of `@InHistory` fields), `.record-trashed`, `.record-recovered`, `.record-removed`. `OutboxRelay` sends them to a broker, or to handlers in the process, oldest first, each claimed so two pods never send one at once; a caller adds events of its own to a write (`events`), in the same transaction. A record is never saved without its event, and an event never goes out for a write that was rolled back. An event keeps the correlation id of the call that wrote it (`correlationId` of its outbox row, missing for a write outside a call), and the relay sends it in a context of that id, so the history and the other services see the request that made the change; on a broker it also carries its own id in the `event-id` header (`EVENT_ID_HEADER`), so a consumer can drop a second copy by the event itself. A delete or portion event that misses a value of its entity’s isolation is skipped by `EntityWorker` with a warning (`an event without the isolation of its entity is skipped`): its jobs would otherwise reach the owners of every tenant.',
    examples: [
      {
        id: 'entity-events',
        title: 'The events of a bike, handled in the process',
        intro:
          'No broker: a handler of the relay gets them, in the order they were written; a service runs the relay in the background, the example drains it.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field } from '@leyyo/core';
import { Entity, InHistory, OutboxRelay, Repo } from '@leyyo/entity';
import { drainOutbox } from '@leyyo/entity/testing';
${HARNESS}

const FQN = defineNamespace('velo.fleet');

@Entity(FQN, { isolation: ['tenant'] })
class Bike {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') frameNo!: string;
  @Field('leyyo.core.PlainText') @InHistory() status!: string;
}

class BikeRepo extends Repo<Bike> {
  constructor() {
    super(Bike, { collection: 'bikes' });
  }
}

${SETUP}
const bikes = new BikeRepo();
const bike = await bikes.insert({ frameNo: 'VX-1042', status: 'ready' });
await bikes.update(bike.id, { status: 'rented' });
await bikes.trash(bike.id);

const relay = new OutboxRelay({
  handlers: [
    {
      handle: async (topic, data) => {
        const { fields, values } = data as { fields?: string[]; values?: Record<string, unknown> };
        out('event', { topic, fields, values });
      },
    },
  ],
});
await drainOutbox(relay);`,
      },
      {
        id: 'entity-event-correlation',
        title: 'A rental’s event carries the request that made it',
        intro:
          'The write runs in a call with the correlation id `req-42`; the relay sends its event later, outside any call, on the memory broker.',
        kind: 'run',
        logs: false,
        code: `import { asl, defineNamespace, Field } from '@leyyo/core';
import { BrokerHost, brokers } from '@leyyo/broker';
import { BrokerMemory } from '@leyyo/broker/testing';
import { Entity, OutboxRelay, Repo } from '@leyyo/entity';
import { drainOutbox } from '@leyyo/entity/testing';
import { testKit } from '@leyyo/test';
${HARNESS}

const FQN = defineNamespace('velo.rentals');

@Entity(FQN, { isolation: ['tenant'] })
class Rental {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') bikeId!: string;
}

class RentalRepo extends Repo<Rental> {
  constructor() {
    super(Rental, { collection: 'rentals' });
  }
}

${SETUP}
const app = await testKit.app({
  classes: [BrokerHost],
  setup: () => {
    BrokerMemory.configure({}).attach();
  },
});
const rentals = new RentalRepo();

let isHeard = false; // hide
await brokers.get('main').subscribe({
  topics: 'velo.rentals.rental.record-created',
  purpose: 'billing',
  handler: async () => {
    out('correlationId', asl.correlationId);
    isHeard = true; // hide
  },
});

await asl.run('http', () => {
  asl.setCorrelationId('req-42');
  return rentals.insert({ bikeId: 'b-17' });
});
await drainOutbox(new OutboxRelay({ broker: brokers.get('main') }));
for (let i = 0; i < 200 && !isHeard; i++) await new Promise((resolve) => setTimeout(resolve, 5)); // hide
await app.stop(); // hide`,
      },
    ],
    nest: 'An event published after the save, lost when the process dies in between, or published for a transaction that was rolled back; an outbox table and its relay written per project.',
  },
  {
    id: 'stores',
    level: 'expert',
    label: 'Where the records live',
    summary:
      'A record is a JSON document, kept by an entity store: `@leyyo/entity-mongodb`, `-couchbase`, `-firestore`, `-dynamodb`, `-cosmos` on the document stores of `@leyyo/document`, and `-postgres`, `-mysql`, `-mssql`, `-oracle` on `@leyyo/sql`, as a `(key, value, cas)` table per collection. Flat typed tables are not the entity’s: for them, write the SQL. Collections, primary keys and indexes are never made on connect. `entitySchema.apply()` makes what the repositories need, unless it exists (`leyyo run entity.schema`, with `--dry-run` to print the plan), and `EntitySchemaHost` runs it at bootstrap, after the stores open and before the servers listen, when `ENTITY_SCHEMA_ON_START` (`EntitySchemaConfig`) says so. Unset, `SCHEMA_ON_START` of the core decides for every package’s schema step; with both unset it is on when `DEPLOY_ENV` is `development` or `test` (`DEPLOY_ENV` falls back to `NODE_ENV`, then to `development` on a developer machine; a Kubernetes pod with neither fails its start, `leyyo.core.environment.unset`, so a pod never makes the schema as `development` by mistake), so a developer never runs the task by hand, and off in `staging` and `production`: there a deploy step runs `leyyo run core.schema` (a Kubernetes Job or an init container), the one step that makes the schema of every package (`entity` is its step, `delayed` another; `--step entity` runs only this one, `leyyo run entity.schema` still does the same), before the new version writes, since pods would race to build the same index, a large index would hold the start, a unique index that existing records break would stop it, and the application’s database user should not change the schema. `true` makes it at start anywhere, `false` never; a `leyyo run` of any task skips it. `@leyyo/entity-http` serves the standard routes of an entity from one declaration, `@leyyo/entity-graphql` its GraphQL fields, `@leyyo/security-entity` the record rules of `@leyyo/security`.',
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

// development and test: the schema is made at start (ENTITY_SCHEMA_ON_START unset)
// staging and production, once per deploy, before the new version writes:
//   leyyo run core.schema --dry-run
//   leyyo run core.schema`,
      },
      {
        id: 'entity-schema-on-start',
        title: 'Who makes the schema, by environment',
        intro:
          'The values of `DEPLOY_ENV` and `ENTITY_SCHEMA_ON_START`, and whether `EntitySchemaHost` runs `entitySchema.apply()` at bootstrap.',
        kind: 'code',
        result:
          '`development`, `test`: made at start; `staging`, `production`: not (the deploy step runs the task); `production` with `ENTITY_SCHEMA_ON_START=true`: made at start; `development` with `ENTITY_SCHEMA_ON_START=false`: not',
        code: `# .env of a developer machine: nothing to set, the schema is made at start
DEPLOY_ENV=development

# a Helm value of production: the pods never touch the schema
DEPLOY_ENV=production
# the Job (or init container) of the deploy, with a user allowed to change the schema:
#   leyyo run core.schema

# a small service that makes its schema at start everywhere; its pods still say where they run
DEPLOY_ENV=production
ENTITY_SCHEMA_ON_START=true`,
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
        code: `const FQN = defineNamespace('velo.fleet');

@Entity(FQN, {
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
        code: `const FQN = defineNamespace('velo.billing');

@Entity(FQN, { isolation: ['tenant'] })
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
    id: 'internal-fields',
    level: 'guru',
    label: 'Fields another package keeps: `setInternal`, `listInternal`, `queryFilters.without`',
    summary:
      "A package can keep a field of its own on the records of every entity, one that starts with `_` and that no caller sets or sees: the record ACL `_auth` of a security package, with the lineage of a record and its tokens. `repo.setInternal(id, name, value, { revision })` writes it (`undefined` removes it) and leaves everything else as it is; the revision moves on and the write leaves `{entity}.record-updated` like every write. With `revision` it writes only on the revision the package read, else `RevisionConflictError`, so a check and its write are one step. `repo.listInternal(where, window)` lists the live records by conditions on paths inside such a field (`_auth.lineage includes [parent]`), with `eq`, `in`, `includes`, `intersects`, `not-intersects`, `empty-array`, `null` and `undefined`, the isolation and the query filter of `list`, and its paging; a path outside an internal field, an own one (`_revision`, `_schema`, `_trashId`) or another operator is the developer error `leyyo.entity.invalid-internal-filter`. `list` refuses every `_` path, so a caller’s filter never reaches these fields. Both take the query filter of the call, but the package that keeps the field must sometimes see what the caller may not: a deny given on a folder passes to the records under it that the caller cannot read. `queryFilters.without(reason, work)` runs the reads and writes of `work` past the query filter, as the bulk jobs of the workers do: the isolation still applies, the use is logged (`info`, with the reason; a nested call logs once), and the filter is back when `work` ends. It is for such a package only, never around a caller’s request. A value such a package looks up often gets its index with `entitySchema.useInternalPaths(owner, paths)`, once per owner at startup, before the schema is made: each path (`_auth.owner`, or an `InternalPathIndex`, `{ path: '_auth.moving', when: true }`) gives every record collection an index, the isolation fields first, partial on `when` when it is given, so only the records in the rare state looked for are indexed (the SQL stores, MongoDB and Couchbase make partial indexes; the others index every record). A second call of one owner is `leyyo.entity.schema.internal-paths-set`, and a path outside an internal field (`name`, `_auth` itself, `_revision.x`) is `leyyo.entity.schema.not-internal`; the list fields such a package queries with `includes` or `intersects` take `useListPaths` instead.",
    examples: [
      {
        id: 'entity-internal-fields',
        title: 'The folders under Fleet, as the caller may see them',
        intro: 'The ACL keeps `_auth` on every folder; the caller may read only its own.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field } from '@leyyo/core';
import { Entity, Filterable, queryFilters, Repo } from '@leyyo/entity';
${HARNESS}

const FQN = defineNamespace('velo.docs');

@Entity(FQN, { isolation: ['tenant'] })
class Folder {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') @Filterable() name!: string;
  @Field('leyyo.core.PlainText') owner!: string;
  declare readonly _auth: { lineage: string[]; denyTokens: string[] }; // kept by the ACL
}

class FolderRepo extends Repo<Folder> {
  constructor() {
    super(Folder, { collection: 'folders', ids: 'given' });
  }
}

${SETUP}
const folders = new FolderRepo();
await folders.insert({ id: 'fleet', name: 'Fleet', owner: 'u-emma' });
await folders.insert({ id: 'repairs', name: 'Repairs', owner: 'u-can' });
await folders.insert({ id: 'invoices', name: 'Invoices', owner: 'u-emma' });
await folders.setInternal('repairs', '_auth', { lineage: ['fleet'], denyTokens: [] });
await folders.setInternal('invoices', '_auth', { lineage: ['fleet'], denyTokens: [] });

// The record rules of the caller, as a security package sets them: only its own folders.
queryFilters.use(() => [{ path: 'owner', op: 'eq', values: ['u-emma'] }]);
const underFleet = [{ path: '_auth.lineage', op: 'includes', values: ['fleet'] }] as const;

const page = await folders.listInternal(underFleet);
out('names', page.items.map((folder) => folder.name));`,
      },
      {
        id: 'entity-internal-fields-without',
        title: 'A deny passed from Fleet to its subtree',
        intro:
          'The ACL writes on every folder below Fleet, also the one the caller cannot see; the reason is logged.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field } from '@leyyo/core';
import { Entity, Filterable, queryFilters, Repo } from '@leyyo/entity';
${HARNESS}

const FQN = defineNamespace('velo.docs');

@Entity(FQN, { isolation: ['tenant'] })
class Folder {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') @Filterable() name!: string;
  @Field('leyyo.core.PlainText') owner!: string;
  declare readonly _auth: { lineage: string[]; denyTokens: string[] }; // kept by the ACL
}

class FolderRepo extends Repo<Folder> {
  constructor() {
    super(Folder, { collection: 'folders', ids: 'given' });
  }
}

${SETUP}
const folders = new FolderRepo();
await folders.insert({ id: 'fleet', name: 'Fleet', owner: 'u-emma' });
await folders.insert({ id: 'repairs', name: 'Repairs', owner: 'u-can' });
await folders.insert({ id: 'invoices', name: 'Invoices', owner: 'u-emma' });
await folders.setInternal('repairs', '_auth', { lineage: ['fleet'], denyTokens: [] });
await folders.setInternal('invoices', '_auth', { lineage: ['fleet'], denyTokens: [] });

// The record rules of the caller, as a security package sets them: only its own folders.
queryFilters.use(() => [{ path: 'owner', op: 'eq', values: ['u-emma'] }]);
const underFleet = [{ path: '_auth.lineage', op: 'includes', values: ['fleet'] }] as const;

const changed = await queryFilters.without('pass the deny of Fleet to its subtree', async () => {
  const page = await folders.listInternal(underFleet);
  for (const folder of page.items) {
    await folders.setInternal(folder.id, '_auth', { ...folder._auth, denyTokens: ['t-guest'] }, { revision: folder._revision });
  }
  return page.items.map((folder) => folder.name);
});
out('changed', changed);

const visible = await folders.listInternal(underFleet); // the caller's filter is back
out('visible', visible.items.map((folder) => folder.name));`,
      },
      {
        id: 'entity-internal-paths',
        title: 'An index on the folders being moved',
        intro:
          'The ACL looks up the records whose `_auth.moving` is `true`, a few among many: one partial index per record collection, next to an index on the owner token.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field } from '@leyyo/core';
import { Entity, entitySchema, Repo } from '@leyyo/entity';
${HARNESS}

const FQN = defineNamespace('velo.docs');

@Entity(FQN, { isolation: ['tenant'] })
class Folder {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') name!: string;
}

class FolderRepo extends Repo<Folder> {
  constructor() {
    super(Folder, { collection: 'folders', ids: 'given' });
  }
}

${SETUP}
new FolderRepo();

entitySchema.useInternalPaths('velo.acl', [{ path: '_auth.moving', when: true }, '_auth.owner']);

const folders = entitySchema.plan().find((collection) => collection.collection === 'folders');
out('indexes', folders?.indexes);`,
      },
    ],
    nest: 'A raw query beside the repository that skips its own tenant and ownership checks, written per table; nothing logs that it ran.',
  },
  {
    id: 'actions',
    level: 'expert',
    label: '`_actions`: what a caller may do with each record',
    summary:
      "A file list like Google Drive’s shows, per row, what the user may do with that file: edit one, only see its neighbour. `?actions=true` on `GET /bikes`, `POST /bikes/filter` or `GET /bikes/:id` adds `_actions` to each record, full verbs (`['update', 'delete', 'share']`); without it nothing is computed. The candidates come from the entity: `update` when it serves `replace` or `patch`, `delete` when it serves `remove`, the action of each own route with `@AuthorizeRecord(...)`, and the verbs it declares without a route, `@Entity(FQN, { actions: ['share'] })`. Never `see` (every record sent is seen), `create` or `clone`: those come from the type permissions. An action stays when the caller holds it on the type (`permissionCheck.has(action, fqn)`), the record matches the record rules of that action (the query filter, `securityEntity` of `@leyyo/security-entity` with `@leyyo/security`, asked once per action and call and matched in memory (an action the caller does not hold on the type is not asked), also on paths `fields` leaves out; the record ACL is read for it and never sent), and the repository’s `actionsOf(doc, allowed)` keeps it. `actionsOf` is the rule of the record’s state (a closed rental is not extended); it only takes away, and `update`, `replace`, `trash` and `remove` apply the same rule and refuse with `RecordActionDeniedError` (403), so the answer and the writes never disagree. `repo.actionRules(candidates)` and `repo.actionsFor(doc, rules)` are what the controller calls (`ActionRules`), for a route of your own. On the front end the buttons of a record follow its `_actions` and hide or disable what is missing; create and clone follow the type permissions. `_actions` is a hint for the interface: every write is checked again.",
    examples: [
      {
        id: 'entity-actions',
        title: 'Two rentals, three rules',
        intro:
          'By hand here what a security package answers: the caller holds every action but `share` on the type, and may delete only the rentals of Kadıköy; the repository adds the state.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field, permissionCheck } from '@leyyo/core';
import { Entity, queryFilters, Repo } from '@leyyo/entity';
${HARNESS}

const FQN = defineNamespace('velo.rentals');

@Entity(FQN, { isolation: ['tenant'], actions: ['extend', 'share'] })
class Rental {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') bikeNo!: string;
  @Field('leyyo.core.PlainText') branch!: string;
  @Field('leyyo.core.PlainText') status!: string;
}

class RentalRepo extends Repo<Rental> {
  constructor() {
    super(Rental, { collection: 'rentals' });
  }

  // A closed rental is neither changed nor extended.
  protected override actionsOf(doc: Rental, allowed: readonly string[]): readonly string[] {
    return doc.status === 'closed' ? allowed.filter((a) => a !== 'update' && a !== 'extend') : allowed;
  }
}

${SETUP}
const rentals = new RentalRepo();
await rentals.insert({ bikeNo: 'VX-1042', branch: 'besiktas', status: 'open' });
await rentals.insert({ bikeNo: 'VX-1043', branch: 'kadikoy', status: 'closed' });

// What @leyyo/security answers through these two hooks, written by hand:
permissionCheck.use((action) => action !== 'share');
queryFilters.use(({ action }) => (action === 'delete' ? [{ path: 'branch', op: 'eq', values: ['kadikoy'] }] : undefined));

// The candidates EntityController finds: update and delete (its routes), extend and share (the entity).
const rules = await rentals.actionRules(['update', 'delete', 'extend', 'share']);
const page = await rentals.list();
out('VX-1042', rentals.actionsFor(page.items[0]!, rules));
out('VX-1043', rentals.actionsFor(page.items[1]!, rules));`,
      },
      {
        id: 'entity-actions-denied',
        title: 'An update of the closed rental',
        intro: 'The write checks the same rules.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field } from '@leyyo/core';
import { Entity, RecordActionDeniedError, Repo } from '@leyyo/entity';
${HARNESS}

const FQN = defineNamespace('velo.rentals');

@Entity(FQN, { isolation: ['tenant'], actions: ['extend', 'share'] })
class Rental {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') bikeNo!: string;
  @Field('leyyo.core.PlainText') status!: string;
}

class RentalRepo extends Repo<Rental> {
  constructor() {
    super(Rental, { collection: 'rentals' });
  }

  protected override actionsOf(doc: Rental, allowed: readonly string[]): readonly string[] {
    return doc.status === 'closed' ? allowed.filter((a) => a !== 'update' && a !== 'extend') : allowed;
  }
}

${SETUP}
const rentals = new RentalRepo();
const closed = await rentals.insert({ bikeNo: 'VX-1043', status: 'closed' });

try {
  await rentals.update(closed.id, { bikeNo: 'VX-2001' });
} catch (e) {
  if (e instanceof RecordActionDeniedError) {
    out('error.params.action', e.params['action']);
  }
}`,
      },
    ],
    nest: 'A `canEdit` / `canDelete` flag per row computed in the service with a query per record, and a write path that checks something else; the buttons and the server disagree sooner or later.',
  },
  {
    id: 'raw',
    level: 'expert',
    label: 'The record as stored: `GET /:id/raw`',
    summary:
      'An admin or support view sometimes needs the record exactly as the store holds it, not the view an answer makes of it. `GET /bikes/:id/raw` (the route `raw` of `EntityApi`, `repo.raw(id)` behind it) sends it that way: every field with the repository’s own (`_auth`, `_schema`, `_trashId`), personal and secret values as stored (no rule of `@leyyo/pii` applies), encrypted values as their payloads, relations as their portions, an older schema not upgraded, and a trashed record too; read from the store, past the cache. It is a sensitive route, so it asks the permission `<entity FQN>:raw` (`velo.fleet.Bike:raw`) with no fallback: without it the answer is `RawDeniedError` (403), and a service without a security hook refuses every such read. The record rules still apply: a record the query filter of the call (`read`) hides is 404, like a missing one. Every call is logged (`info`) with the entity, the id and the caller, never the values. Give the permission only to the roles of admin and support tools; `routes` or `except` of `EntityApi` leaves the route out where nobody needs it.',
    examples: [
      {
        id: 'entity-raw',
        title: 'A caller without the permission',
        intro: 'What `GET /customers/c-1/raw` calls, on the repository.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field, permissionCheck } from '@leyyo/core';
import { Entity, RawDeniedError, Repo } from '@leyyo/entity';
${HARNESS}

const FQN = defineNamespace('velo.rentals');

@Entity(FQN, { isolation: ['tenant'] })
class Customer {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') name!: string;
  @Field('leyyo.core.PlainText') phone!: string;
}

class CustomerRepo extends Repo<Customer> {
  constructor() {
    super(Customer, { collection: 'customers', ids: 'given' });
  }
}

${SETUP}
const customers = new CustomerRepo();
await customers.insert({ id: 'c-1', name: 'Arjun Mehta', phone: '+90 532 000 11 22' });

// What a security package answers, written by hand: only the support desk holds velo.rentals.Customer:raw.
let isSupport = false;
permissionCheck.use((action, resource) => isSupport && action === 'raw' && resource === 'velo.rentals.Customer');

try {
  await customers.raw('c-1');
} catch (e) {
  if (e instanceof RawDeniedError) {
    out('error.params', e.params);
  }
}`,
      },
      {
        id: 'entity-raw-support',
        title: 'The support desk',
        intro:
          'The record as stored, with its isolation and system fields; the read writes its log line.',
        kind: 'run',
        code: `import { defineNamespace, Field, permissionCheck } from '@leyyo/core';
import { Entity, RawDeniedError, Repo } from '@leyyo/entity';
${HARNESS}

const FQN = defineNamespace('velo.rentals');

@Entity(FQN, { isolation: ['tenant'] })
class Customer {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') name!: string;
  @Field('leyyo.core.PlainText') phone!: string;
}

class CustomerRepo extends Repo<Customer> {
  constructor() {
    super(Customer, { collection: 'customers', ids: 'given' });
  }
}

${SETUP}
const customers = new CustomerRepo();
await customers.insert({ id: 'c-1', name: 'Arjun Mehta', phone: '+90 532 000 11 22' });

// What a security package answers, written by hand: only the support desk holds velo.rentals.Customer:raw.
let isSupport = false;
permissionCheck.use((action, resource) => isSupport && action === 'raw' && resource === 'velo.rentals.Customer');
isSupport = true;

const record = await customers.raw('c-1');
out('record.name', record['name']);
out('record.tenant', record['tenant']);
out('record.createdBy', record['createdBy']);`,
      },
      {
        id: 'entity-raw-trash',
        title: 'A customer in the trash',
        intro: 'No read finds it; the raw read does, with its trash id.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field, permissionCheck } from '@leyyo/core';
import { Entity, RawDeniedError, Repo } from '@leyyo/entity';
${HARNESS}

const FQN = defineNamespace('velo.rentals');

@Entity(FQN, { isolation: ['tenant'] })
class Customer {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') name!: string;
  @Field('leyyo.core.PlainText') phone!: string;
}

class CustomerRepo extends Repo<Customer> {
  constructor() {
    super(Customer, { collection: 'customers', ids: 'given' });
  }
}

${SETUP}
const customers = new CustomerRepo();
await customers.insert({ id: 'c-1', name: 'Arjun Mehta', phone: '+90 532 000 11 22' });

// What a security package answers, written by hand: only the support desk holds velo.rentals.Customer:raw.
let isSupport = false;
permissionCheck.use((action, resource) => isSupport && action === 'raw' && resource === 'velo.rentals.Customer');
isSupport = true;

await customers.trash('c-1');
out('find', await customers.find('c-1'));

const record = await customers.raw('c-1');
out('record._revision', record['_revision']);`,
      },
    ],
    nest: 'A debug endpoint that returns the entity of the ORM, guarded by a role check someone remembered, logged by nobody; or a database console handed to support.',
  },
  {
    id: 'search',
    level: 'guru',
    label: 'Search, reports and a replica',
    summary:
      "Fields marked `@Search('high' | 'middle')` go into a search document per record, kept by a hook over an engine of `@leyyo/search` (`searchIndexHook`) and fed through the outbox by `EntitySearchFeeder`; `list({ query })` and the pair search then answer from the engine, `repo.reindex()` sends every document again. A search document is a copy outside the record, so it never holds a private field: an `@Encrypted` field is left out, and so is a `@Pii` field unless it is a `@Search` field, which says the entity wants it found on purpose; `repo.searchDocument(record)` shows the document a record gives. For the same reason an `@Encrypted` field can not be the pair source, also when it is the pair source by its name (`name`): the start fails with `leyyo.entity.encrypted-field`, the clash `@InPair`. `repo.report(...)` groups and sums with the same checked filters, by `@DateParts` too. `@leyyo/entity-clickhouse` keeps a replica on ClickHouse, fed from the outbox, for reports that would load the store of the service.",
    examples: [
      {
        id: 'entity-search',
        title: 'Bikes found by their name',
        intro: 'The engine is Meilisearch here; any engine of `@leyyo/search` fits.',
        kind: 'code',
        result:
          '`bikes.list({ query: "corv" })` answers from the engine, the records read from the store; a pair search for a picker the same',
        code: `const FQN = defineNamespace('velo.fleet');

@Entity(FQN, { isolation: ['tenant'] })
class Bike {
  @Field('leyyo.core.PlainText') @Search('high') name!: string;
  @Field('leyyo.core.PlainText') @Search('middle') frameNo!: string;
}

entities.hook(searchIndexHook(searches.get('main')));
entityLoops.add(new EntitySearchFeeder());`,
      },
      {
        id: 'entity-search-private',
        title: 'What a member’s search document leaves out',
        intro:
          'The e-mail is personal data and not searched; the nickname is personal data searched on purpose.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field, Pii } from '@leyyo/core';
import { Entity, Repo, Search } from '@leyyo/entity';
${HARNESS}

const FQN = defineNamespace('velo.members');

@Entity(FQN, { isolation: ['tenant'] })
class Member {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') @Search('high') name!: string;
  @Field('leyyo.core.PlainText') @Pii() email!: string;
  @Field('leyyo.core.PlainText') @Pii() @Search('middle') nickname!: string;
}

class MemberRepo extends Repo<Member> {
  constructor() {
    super(Member, { collection: 'members' });
  }
}

${SETUP}
const members = new MemberRepo();
const member = await members.insert({ name: 'Ada Yilmaz', email: 'ada@example.com', nickname: 'ace' });

const document = await members.searchDocument(member);
out('name', document.data['name']);
out('nickname', document.data['nickname']);
out('email', document.data['email']);`,
      },
    ],
    nest: 'An engine client of your own, documents written next to every save, and a reindex script.',
  },
];
