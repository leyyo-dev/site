/**
 * The entity page (`/entity/`, site-7): `@leyyo/entity`, Leyyo's own data layer. An entity and
 * its repository, relations stored as refs and views filled with lookups, lists with checked
 * filters, isolation, the trash, unique fields, the lifecycle events in the outbox, and where the
 * records live. The examples run on `MemoryRecordStore` of `@leyyo/record/testing` (nothing to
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
await MemoryRecordStore.create().attach().connect();
entityContext.use({ user: () => 'u-emma', language: () => 'en', isolation: { tenant: () => 'velo-istanbul' } });
// hide-end`;

/** The hidden imports of the store and the caller. */
const HARNESS = `// hide-start
import { entityContext } from '@leyyo/entity';
import { MemoryRecordStore } from '@leyyo/record/testing';
// hide-end`;

export const ENTITY_SECTIONS: readonly PiiSink[] = [
  {
    id: 'define',
    level: 'build',
    label: 'An entity and its repository',
    summary:
      "An entity is a class with `@Entity(FQN)` and `@Field`s, like a DTO; `FQN` is the namespace of the package (`defineNamespace('velo.fleet')`) and the decorator adds the class name (`velo.fleet.Bike`), or `@Entity(FQN.of('Other'))` for another name; its repository is a class extending `Repo`, with the collection and the cache it uses. A write takes the fields a caller may set and fills the rest: the id (a UUID version 7 by default, `ids: 'uuid'`, or `ids: 'given'`; a seed step of `@leyyo/migrate` may give the id of a record it writes once per environment, any valid UUID for `ids: 'uuid'`, while outside a seed a reserved UUID is refused on every insert and upsert with `ReservedIdError`, 403, so no client creates such a record), `createdAt` / `updatedAt`, `createdBy` / `updatedBy` from `entityContext`, and `_revision`, which moves on with every write. The class declares only its own fields: what a read or a write gives is a `Stored<Bike>` (`Stored<T>` of `@leyyo/entity-types`; `StoredRecord` of the repository, which gives the system fields as optional for a `Repo` without a class), the class with these system fields typed (`StoredFields`), so `bike._revision` is a `number` without a line for it. An update that names the revision it read fails with `RevisionConflictError` (409) when someone wrote in between, so two edits of one record never overwrite each other silently. An `update` or `replace` without a revision is unconditional: when another write came between its read and its write, it reads the record again and tries again, up to `RevisionSettings.conflictRetries` (5) more times, waiting a random time up to `retryDelayMs` (20 ms) doubled per try, at most `maxRetryDelayMs` (500 ms), so 20 concurrent `PATCH`es without a revision all land, the last one winning; a write with a revision is never tried again. The store’s own abort of a write (`StoreAbortedError` of `@leyyo/record`: a deadlock or a serialization failure of a SQL database, an aborted transaction of a document store) is tried again the same way, with or without a revision, since the database kept nothing of it: `update`, `change`, `merge`, `patch`, `replace`, `trash` and `remove`, and an `insert` under the same id, with `beforeInsert` and the work `alongside` on every try and `afterInsert` once (entity 2.0.137). The same holds for a record of another collection that the work `alongside` read and wrote, when another write changed it in between (entity 2.0.142): DynamoDB, Couchbase, Cosmos DB and the memory store say so with `StoreChangedError` and nothing was written, so the write runs again, with or without a revision, and the last try hands that error on; it is never reported as a `RevisionConflictError` of your record. Run on MongoDB, Couchbase, Cosmos DB, Firestore and DynamoDB. A bulk job (`purgeTrash`, `encryptStored`, `reindex`, the cascade, the ref and rollup jobs of `EntityWorker`) handles a stopped record again the same way; after the last try the abort comes out, a 409 with the driver’s error as its cause, and a paged job’s `progress` stays before the stopped record. A transaction of the call (`repositories.transaction`) is never tried again: the caller decides. `@Entity(fqn, { requireRevision: true })` makes callers name the revision: `PUT`, `PATCH` and `DELETE` of `@leyyo/entity-http` without `If-Match` (other than `*`) or `?revision`, and `replace`, `patch` and `remove` of `@leyyo/entity-graphql` without `revision`, are 428 (`RevisionRequiredError`) and write nothing; the repository’s own methods do not ask it, so jobs and listeners write without a revision. Every read goes through the cache, with \"not found\" kept too. `@Infer` is the suggested form where a class is needed: each type is written once, in TypeScript, so a `@Field` can never drift from it, and the rules sit in the types. Under the example the TypeScript and the JavaScript it becomes stand side by side, with the record `leyyo extract` keeps. Why `FQN`: the full name (`velo.fleet.Bike`) is the entity’s identity everywhere outside the class, in its event topics, its cache keys and its lookups, since a short class or repository name is not unique across services. Why the repository writes these fields and no caller may: the data layer Leyyo replaced never wrote `updatedBy` (every update overwrote `createdBy`) and reset `_revision` to 1 on update; fields written in one place cannot be forgotten in another. The `_` in `_revision` marks a field the repository keeps, never one of the entity’s own. Why UUID version 7 (RFC 9562, `uuidTool.v7()` of `@leyyo/util-uuid`, since entity 2.0.46): it starts with the time, so new ids go into a B-tree index in order instead of splitting its pages (a clustered primary key of MySQL InnoDB above all), and they sort roughly by creation. Records made before keep their version 4 ids; nothing reads the version, so both work side by side in reads, lookups, relations and the code check. Trash ids and outbox event ids stay version 4. `_revision` starts at 1 and rises with every write: it is an optimistic lock, so an edit page sends back the revision it read (`?revision=`) and nobody is blocked while someone else has the record open; the cost is that the second save has to reload and try again. On the routes of `@leyyo/entity-http`, `DELETE /:id?revision=N` compares the revision like `PUT` and `PATCH`: a stale one is a 409 and deletes nothing. An update that changes no stored value writes nothing: the revision, `updatedAt` and `updatedBy` stay, no event is written and `afterUpdate` is not called, unless `options.events` asks for events.",
    examples: [
      {
        id: 'entity-define',
        title: 'The fleet’s first entity, and two people saving one bike',
        intro:
          'The fleet service gets its first table: bikes, with a frame number and a battery level. The caller sends those two; the repository fills the id, the dates, who wrote and the revision. That afternoon Emma and Deniz open the same bike, and the second save is refused instead of quietly undoing the first.',
        kind: 'run',
        logs: false,
        compiled: 'bike',
        code: `// src/fleet/bike.entity.ts
import { defineNamespace, Field } from '@leyyo/core';
import { Entity, Filterable, Repo, RevisionConflictError } from '@leyyo/entity';
${HARNESS}

const FQN = defineNamespace('velo.fleet'); // the package's namespace: the class becomes velo.fleet.Bike

@Entity(FQN, { isolation: ['tenant'] })
class Bike {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  @Filterable()
  frameNo!: string;

  @Field('leyyo.core.Integer')
  batteryPercent!: number;
}

// src/fleet/bike.repo.ts
class BikeRepo extends Repo<Bike> {
  constructor() {
    super(Bike, { collection: 'bikes' });
  }
}
// compiled-end

${SETUP}
const bikes = new BikeRepo();

// POST /bikes
const bike = await bikes.insert({ frameNo: 'VX-1042', batteryPercent: 80 });
out('bike.createdBy', bike.createdBy);
out('bike._revision', bike._revision);

// Emma and Deniz both open the bike: revision 1
const emmas = await bikes.get(bike.id);
const deniz = await bikes.get(bike.id);
await bikes.update(bike.id, { batteryPercent: 64 }, { revision: emmas._revision }); // Emma saves first
try {
  await bikes.update(bike.id, { batteryPercent: 99 }, { revision: deniz._revision }); // Deniz saves what he read
} catch (e) {
  if (e instanceof RevisionConflictError) out('deniz', e.name); // a 409: reload, then save again
}
const stored = await bikes.get(bike.id);
out('stored.batteryPercent', stored.batteryPercent);`,
      },
      {
        id: 'entity-memory-store',
        title: 'A store in memory for tests and a first run',
        intro:
          'Before the first repository call a record store has to be attached. For tests and a first run that is `MemoryRecordStore` of `@leyyo/record/testing`: nothing to install or start, and every example of this page runs on it. It is the store to reach for where a first service would keep its records in a `Map` of its own (as the first tutorial does, before it has entities): the repositories stay as they are when a real store takes its place.',
        kind: 'code',
        result: 'the repositories of the service read and write in memory',
        code: `// test/setup.ts
import { MemoryRecordStore } from '@leyyo/record/testing';

await MemoryRecordStore.create().attach().connect();`,
      },
      {
        id: 'entity-define-infer',
        title: 'The same bike with its types from TypeScript (suggested)',
        intro:
          'Writing every type twice, once for TypeScript and once in `@Field`, is how the two drift apart. An entity stays a class (the repository builds on it), but `@Infer` takes the types of its fields from TypeScript: no `@Field`, the rules in the types (`Integer<{ min: 0; max: 100 }>`), recorded by `leyyo extract`. Decorators that say more than a type (`@Filterable`) stay.',
        kind: 'run',
        logs: false,
        compiled: 'bike',
        code: `// src/fleet/bike.entity.ts
import { defineNamespace, Infer, ValidationError } from '@leyyo/core';
import { Entity, Filterable, Repo } from '@leyyo/entity';
import type { Integer, PlainText } from '@leyyo/rule-types';
${HARNESS}

const FQN = defineNamespace('velo.fleet');

@Entity(FQN, { isolation: ['tenant'] })
@Infer()
export class Bike {
  id!: PlainText;

  @Filterable()
  frameNo!: PlainText;
  batteryPercent!: Integer<{ min: 0; max: 100 }>; // the rule lives in the type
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
  await bikes.insert({ frameNo: 'VX-1043', batteryPercent: 120 }); // a sensor that reads too high
} catch (e) {
  out('refused', (e as ValidationError).items.map((item) => item.message));
}`,
      },
    ],
    nest: 'An entity class of TypeORM or a Prisma model beside the DTO, the revision column and its check written by hand (`@VersionColumn` and an `optimisticLock` on each query), the creator and the dates filled by a subscriber of your own.',
  },
  {
    id: 'relations',
    level: 'build',
    label: 'Relations: refs stored, lookups shown',
    summary:
      "A relation goes in as `{ id }`, and the repository stores the related record’s ref with it: its id and the ids of what it marks `inRef`, read from the source at the write, so a list filters and groups by them without a join. Reading without joins is the first goal of the entity layer: it is what lets the same repository run on a document store, where a join does not exist, and on SQL; a ref that starts as `{ id }` can grow to `{ id, country: { id } }` later without breaking its readers. The trade-offs are on the refs page.\n\n**What a view shows.** Going out, `viewOf` and `views` fill every ref with the lookup of its source (`{ id, name, icon?, color?, url? }`, the same keys for every entity, texts in the caller’s language), one read per target for a whole list. A source that is gone shows as `{ id, name: '?id' }`: a view never fails because of a relation, and never tells a deleted record from one that never existed. `mode: 'current'` keeps a stored ref current when its source changes; `historical` keeps it as it was, an order line keeps the product as it was sold.\n\n**A target with no source.** A relation whose target has neither a repository in the service nor a remote (`lookupSources.remote(...)`) fails the start with `leyyo.entity.no-lookup-source`: `EntitySourceHost` checks it in an `@OnVerify` hook of `@leyyo/core`, after every `@OnReady` hook and the loads they deferred, so the remotes and repositories registered by the bootstrap and ready hooks of every class are there whatever the order of the classes, and a missing repository shows at the start, never on a user’s first call; the error names the entity, the field and the target, and the usual fix is to import the repository module in `src/main.ts`.\n\n**The kind of a relation.** The kind of a relation follows from what is stored and is never an option, so two sources can never disagree: `@Relation` alone is `many-to-one`, with `@Unique()` on the field (without `with`) `one-to-one`, with `isMany: true` `many-to-many`. The one-to-many side is not stored, the many side holds the ref; `@Inverse(() => Order, 'company') orders` on `Company` names it for documents and diagrams, with no `@Field` (nothing writes, reads or filters it), and the start refuses one whose target field is no relation back (`leyyo.entity.invalid-inverse`).\n\n**Parent or peer.** `role: 'parent' | 'peer'` (`peer` by default) says, seen from the record that holds the relation, whether its target owns it: a `parent` defaults `onDelete` to `cascade` and `mode` to `current` (the options given win) and is single (`isMany` with it is `leyyo.entity.invalid-role`, since a record of many owners would go to the trash with any one of them); a parent relation to the same entity is a tree. The kind and the role are in the definition (`relation.kind`, `relation.role`), the graph’s edges, the models announced to the entity hooks, the manifest of `leyyo extract` (with the inverse sides) and the JSON Schema of the field, `x-leyyo.relation: { target, kind, role }`, so OpenAPI and AsyncAPI show them with no extra work, also in a DTO mapped from the entity.\n\n**Polymorphic parents.** A record that is the child of records of several entities (the comments of orders, products and invoices) names its parent by its URN: `@Polymorphic({ role: 'parent' })` stores `urnTool.of(fqn, id)` of `@leyyo/core` (`velo:shop:Order:42`) instead of `{ entity, id }`. It is one text field, so the children of a parent are one equality on one indexed field; it is single, keeps its URN going out (no lookup is filled in), and `polymorphicParents.parse(field, urn)` gives `{ entity, id }` back. The URN carries the id only, never the isolation values: the parent is in the child's isolation or global. Targets are open by default, every entity the service knows; `targets: () => [Order, Product]` closes the list. Going in, any other text or a URN outside the targets or of another isolation is `InvalidRefError` (422), a missing record `RelationNotFoundError`. `onDelete` is `cascade` by default (the owner entity needs `softDelete`): the trash, the recover and the remove of the parent reach the children through `EntityWorker`; `keep` leaves them, and `mark` is refused, since a URN text has no place for the trash mark.",
    examples: [
      {
        id: 'entity-relations',
        title: 'A bike of a brand: stored as ids, shown with names, never broken',
        intro:
          'The fleet form sends only the brand’s id; the bike keeps it with the brand’s country, and the bike page shows both with their names. When the catalog team later removes the brand, the bike page still opens. Hidden lines make the repositories `countries`, `brands` and `bikes` and the brand Corvelli of Italy.',
        kind: 'run',
        logs: false,
        code: `// src/catalog/catalog.entities.ts
import { defineNamespace, Field } from '@leyyo/core';
import { Entity, I18n, InLookup, Relation, Repo } from '@leyyo/entity';
${HARNESS}

const CATALOG = defineNamespace('velo.catalog');

@Entity(CATALOG, { mode: 'current' })
class Country {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('unknown')
  @I18n()
  @InLookup('name')
  name!: Record<string, string>; // one text per language
}
@Entity(CATALOG, { mode: 'current' })
class Brand {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  @InLookup('name')
  title!: string;

  @Field('leyyo.core.PlainText')
  @InLookup('icon')
  logo!: string;

  @Field('object')
  @Relation(() => Country, { inRef: true })
  country!: { id: string };
}

// src/fleet/bike.entity.ts
const FLEET = defineNamespace('velo.fleet');

@Entity(FLEET, { isolation: ['tenant'] })
class Bike {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  frameNo!: string;

  @Field('object')
  @Relation(() => Brand, { mode: 'current' })
  brand!: { id: string };
}

${SETUP}
// hide-start
const countries = new (class extends Repo<Country> { constructor() { super(Country, { collection: 'countries', ids: 'given' }); } })();
const brands = new (class extends Repo<Brand> { constructor() { super(Brand, { collection: 'brands', ids: 'given' }); } })();
const bikes = new (class extends Repo<Bike> { constructor() { super(Bike, { collection: 'bikes' }); } })();
await countries.insert({ id: 'IT', name: { en: 'Italy', tr: 'İtalya' } });
await brands.insert({ id: 'corvelli', title: 'Corvelli', logo: 'corvelli.svg', country: { id: 'IT' } });
// hide-end

// POST /bikes: only the brand's id goes in
const bike = await bikes.insert({ frameNo: 'VX-1042', brand: { id: 'corvelli' } });
out('bike.brand', bike.brand); // stored: ids only

// GET /bikes/:id: every id filled with its lookup
const view = await bikes.viewOf(bike);
out('view.brand', view['brand']);

// The catalog team removes the brand; the bike page still opens
await brands.remove('corvelli');
const after = await bikes.viewOf(bike);
out('after.brand', after['brand']);`,
      },
      {
        id: 'entity-relation-roles',
        title: 'An order owns its lines; a line only names its product',
        intro:
          "For a review of the sales model the reviewer asked which side of each relation is “many”, and where an order’s lines are. The answer was in the developers’ heads, and every line-like relation spelled `onDelete: 'cascade', mode: 'current'` by hand. Now the line says its order is its parent, the order names its lines, and the kinds follow from what is stored.",
        kind: 'code',
        result:
          "`OrderLine.order` is `many-to-one` with the role `parent`, so it cascades to the trash and follows its order’s ref without saying so; `OrderLine.product` is `many-to-one`, a `peer`; `Order.lines` is the `one-to-many` side, stored nowhere. The JSON Schema of `order` in the OpenAPI document carries `x-leyyo.relation: { target: 'velo.sales.Order', kind: 'many-to-one', role: 'parent' }`.",
        code: `// src/sales/order.entity.ts
import { defineNamespace, Field } from '@leyyo/core';
import { Entity, Inverse, Relation } from '@leyyo/entity';
import { Product } from '../catalog/product.entity.ts';

const SALES = defineNamespace('velo.sales');

@Entity(SALES)
export class Order {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Inverse(() => OrderLine, 'order')
  lines?: unknown; // the other side: no @Field, never stored
}

// src/sales/order-line.entity.ts
@Entity(SALES)
export class OrderLine {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('object')
  @Relation(() => Order, { role: 'parent' })
  order!: { id: string }; // cascade, current

  @Field('object')
  @Relation(() => Product)
  product!: { id: string }; // a peer: kept when the product goes

  @Field('number')
  quantity!: number;
}`,
      },
    ],
    nest: 'Relations of the ORM joined at every read, or ids stored and the names read one by one; a deleted target breaks the read or needs a check per relation.',
  },
  {
    id: 'files',
    level: 'build',
    label: 'Files a record keeps: `@FileRelation`',
    summary:
      'Leyyo keeps no file records of its own: a file is a record of the company’s file service, behind a file hook of `@leyyo/file` (the file downloads page), and the entity keeps only its id. Since entity 2.0.47, `@FileRelation({ hook?, isMany?, isWrapped? })` marks such a field: a `FileRef` (`{ id }`), a list of them (`isMany`), or a `FileRefWrap` (`{ lookup: { id }, custom }`, `isWrapped`) for values of the file’s use in this one record, such as a caption; `hook` names the hook in `fileHooks`, `main` by default. Going in, the front end sends back the lookup the upload or a read gave and only its id is kept (a wrap keeps its `custom`), a list drops repeated ids, and `null` clears. The files the write gains are checked with one `lookups` call per hook, and a missing one fails the write with `RelationNotFoundError`. Then the write leaves one `entity.files-changed` event in its own transaction, with per hook the files it gained (one `claim`) and lost (one `release`); `EntityWorker` hands it to the hook after the write, through the outbox. A removed record releases all its files (a `release` without files); a trashed one keeps them until the purge removes it, minutes later. Going out, `viewOf` gives the `FileLookup` of each file (`id`, `name`, `mimeType`, `sizeBytes`, `url`), in parts of `RelationSettings.partSize`, never cached, since a link may be signed and expire; a file the service lacks shows as `?{id}`, as a relation does. Why the outbox and never a call straight after the write: the claim commits with the record, so it is never lost when the pod dies between the two; and a call that failed and was retried later could run after the call of a later write and claim a file the record had already let go. The event’s key is the record’s URN with `#files`, so the calls of one record keep their order without waiting behind its other events while the file service is down; a failed call is tried again with backoff and parked after `maxAttempts`. `@leyyo/entity` never imports `@leyyo/file`: it finds the hooks on `globalThis`, so a service without files installs nothing more, and an entity with file fields whose hook is not attached stops the start (`leyyo.entity.file-hook-missing`). A file field is not a relation of the graph: it is never part of a ref, filtered or searched.',
    examples: [
      {
        id: 'entity-files',
        title: 'A bike’s cover photo, kept, replaced and let go',
        intro:
          'The fleet app uploads a cover photo first and then saves the bike with it. Velo’s file service keeps a photo nobody saved for a day and then deletes it; a photo a bike no longer shows must be let go. The service code saves the bike and does nothing about files. `upload(name)` stands for the upload that gave the app its lookup, and `files` is the file service’s SDK (`FileHookMemory` here). `settle()` stands for the worker that hands the outbox to the file service right after the write (all hidden).',
        kind: 'run',
        logs: false,
        source:
          'file-mono/docs/use-cases.md (file-u70, file-e72); entity-mono/docs/design.md (4.8 Files)',
        code: `// src/fleet/bike.entity.ts
import { defineNamespace, Field } from '@leyyo/core';
import { Entity, FileRelation, Repo } from '@leyyo/entity';
import type { FileLookup, FileRef } from '@leyyo/file-types';
${HARNESS}
// hide-start
import { Readable } from 'node:stream';
import { fileHooks } from '@leyyo/file';
import { FileHookMemory } from '@leyyo/file/testing';
import { EntityWorker } from '@leyyo/entity';
import { EntityOutbox } from '@leyyo/entity/outbox';
import { drainOutbox } from '@leyyo/entity/testing';
// hide-end

const FLEET = defineNamespace('velo.fleet');

@Entity(FLEET, { isolation: ['tenant'] })
class Bike {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  frameNo!: string;

  @Field('object | undefined')
  @FileRelation()
  cover?: FileRef; // only the id is stored
}

// hide-start
FileHookMemory.create().attach();
const outbox = EntityOutbox.create().configure({ handlers: [new EntityWorker({ purgesTrash: false })] }).attach();
const settle = () => drainOutbox(outbox);
const upload = (name: string): Promise<FileLookup> => fileHooks.get().save(Readable.from([Buffer.from('jpeg')]), { name, mimeType: 'image/jpeg' });
// hide-end
${SETUP}
const bikes = new (class extends Repo<Bike> { constructor() { super(Bike, { collection: 'bikes' }); } })(); // hide
const files = fileHooks.get(); // the file service's SDK, attached in main.ts

// POST /bikes: the app sends back the lookup its upload gave
const side = await upload('vx-1042-side.jpg');
const bike = await bikes.insert({ frameNo: 'VX-1042', cover: side });
await settle(); // hide
// claimed after the write, through the outbox
out('side.state', (await files.info(side.id))?.state);

// GET /bikes/:id: the lookup comes from the file service at the read
const view = await bikes.viewOf(bike);
out('view.cover.name', (view['cover'] as FileLookup).name);

// PUT /bikes/:id with a new photo: the new one is claimed, the old one let go
const front = await upload('vx-1042-front.jpg');
await bikes.replace(bike.id, { frameNo: 'VX-1042', cover: front });
await settle(); // hide
out('front.state', (await files.info(front.id))?.state);
// the service deleted the old photo: no record keeps it
out('side.exists', await files.exists(side.id));`,
      },
    ],
    nest: 'Nothing built in: the service that saves a bike calls the file service’s SDK by hand to mark files as used, forgets the ones it replaced, and every read asks for the links of its files one by one.',
  },
  {
    id: 'lists',
    level: 'build',
    label: 'Lists with the filters of a caller',
    summary:
      "`repo.list(request, window)` takes the `FilterRequest` of a caller as it is (`{ query, where, orderBy }`) and checks it first: a condition names a `@Filterable` field, a sort a `@Sortable` one, and each takes only the operators and values of its field’s `@Field` type (text, number, boolean, array, object). A literal or an enum type (`defineLiteral`, `defineEnum`) has the type of its values, so a literal of texts takes the operators of a text. A relation or an enum field is filtered as it is stored, its ref: the field is an `object` (an `array` for a list: `makers empty-array`), its `id` has the type of the target’s `id` (`maker.id eq 'm1'`; an enum’s is text), and the nested relations and enums of the ref follow (`maker.country.id`, `makers[].country.id`); a list needs `[]` in its path. Any mistake is `InvalidFilterError` (422) naming the problem; a field that is not filterable is `FilterFieldError`. The name of a sort key is checked like a filter’s (dotted letters, digits and `_`, at most 200 characters), so `title.x-y` is the same 422, never a 500 with the caller’s text in the log. `matches` takes a pattern with `*` and `?` of at most 100 characters, which every store runs without a regular expression. A regular expression (`/.../`) is taken only on a field of `@Filterable({ isRegex: true })`, and only from a subset that every engine matches in a time linear in the text: literal characters, `.`, `\\d` `\\w` `\\s` and their opposites, punctuation after a backslash, classes (`[a-z0-9_]`, `[^,;]`), one repeat after a character (`?`, `*`, `+`, `{n}`, `{n,}`, `{n,m}`, numbers up to 100), `^` first and `$` last. It has no groups, alternatives, backreferences, lookarounds, lazy or possessive repeats; at most one of `*`, `+` and `{n,}`, and only after a leading `^`; `?` and `{n,m}` vary in at most 16 ways together; a match takes at most 100 characters besides the `*`. So `/^AB-\\d{1,4}$/`, `/^al.*$/` and `/err/` pass, while `/(a+)+b/`, `/a*a*a*b/`, `/^(al|ga)/` (an `in` lists values) and `/a+b/` (the pattern `*a*b*`) are `InvalidFilterError` with the reason. The list says what is allowed, not what is dangerous: the check before it refused only a repeated group and let `/a*a*a*a*a*a*a*b/` through, minutes of a blocked event loop on a long text. In the process an accepted expression runs as a state machine, never on the engine of JavaScript. The subset is `linearPattern` of `@leyyo/document`, shared with the document stores, which is why `@leyyo/entity` needs `@leyyo/document` as a peer (it loads no driver). The window is corrected, never refused (`limit` 1–100, 20 when missing), and the answer is `{ items, pagination }` with the total. The operators are the ones of `httpListFilter`, so every list of a service takes the same. The filter is checked before it reaches a query because it comes from a browser: the old data layer put the field names of a filter straight into the statement.",
    examples: [
      {
        id: 'entity-lists',
        title: 'The “low battery” tab of the fleet app',
        intro:
          'The night shift charges every bike under 20 %. The app sends its filter as it is; the repository checks it against the entity, and a filter that makes no sense (a text operator on a number) is refused instead of silently matching nothing.',
        kind: 'run',
        logs: false,
        code: `// src/fleet/bike.entity.ts
import { defineNamespace, Field } from '@leyyo/core';
import { Entity, Filterable, InvalidFilterError, Repo, Sortable } from '@leyyo/entity';
${HARNESS}

const FQN = defineNamespace('velo.fleet');

@Entity(FQN, { isolation: ['tenant'] })
class Bike {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  @Filterable()
  @Sortable()
  frameNo!: string;

  @Field('leyyo.core.Integer')
  @Filterable()
  @Sortable()
  batteryPercent!: number; // callers may filter and sort by it
}

class BikeRepo extends Repo<Bike> {
  constructor() {
    super(Bike, { collection: 'bikes' });
  }
}

${SETUP}
const bikes = new BikeRepo();
// hide-start
await bikes.insert({ frameNo: 'VX-1042', batteryPercent: 12 });
await bikes.insert({ frameNo: 'VX-1043', batteryPercent: 80 });
await bikes.insert({ frameNo: 'VX-1044', batteryPercent: 18 });
await bikes.insert({ frameNo: 'VX-1045', batteryPercent: 55 });
// hide-end

// POST /bikes/filter?limit=500: the app asks for too many at once
const low = await bikes.list(
  {
    where: [{ name: 'batteryPercent', op: 'lt', values: [20] }],
    orderBy: [{ name: 'batteryPercent', direction: 'asc' }],
  },
  { limit: 500 },
);
out('frame numbers', low.items.map((bike) => bike.frameNo));
out('pagination', low.pagination); // corrected to 100, never refused

try {
  await bikes.list({ where: [{ name: 'batteryPercent', op: 'starts', values: ['1'] }] });
} catch (e) {
  if (e instanceof InvalidFilterError) out('error', e.message); // a 422 that says what is wrong
}`,
      },
      {
        id: 'entity-lists-regex',
        title: 'The frame number box, and the pattern that would have hung the service',
        intro:
          'The workshop finds bikes by a part of the frame number, and some mechanics know regular expressions, so the field takes one (`isRegex`). A regular expression from a browser is also the oldest way to hang a server: `/a*a*a*a*b/` looks harmless and takes minutes on a long text. The repository takes only expressions every engine matches in a time linear in the text, and refuses the rest with the reason, before the store sees them.',
        kind: 'run',
        logs: false,
        code: `// src/fleet/bike.entity.ts
import { defineNamespace, Field } from '@leyyo/core';
import { Entity, Filterable, InvalidFilterError, Repo } from '@leyyo/entity';
${HARNESS}

const FQN = defineNamespace('velo.fleet');

@Entity(FQN, { isolation: ['tenant'] })
class Bike {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  @Filterable({ isRegex: true })
  frameNo!: string; // callers may send /.../ here
}

class BikeRepo extends Repo<Bike> {
  constructor() {
    super(Bike, { collection: 'bikes' });
  }
}

${SETUP}
const bikes = new BikeRepo();
// hide-start
await bikes.insert({ frameNo: 'VX-1042' });
await bikes.insert({ frameNo: 'VX-2210' });
await bikes.insert({ frameNo: 'TR-1043' });
// hide-end

// POST /bikes/filter, as the workshop screen sends it
const frames = async (pattern: string) => {
  const page = await bikes.list({ where: [{ name: 'frameNo', op: 'matches', values: [pattern] }] });
  return page.items.map((bike) => bike.frameNo).sort();
};
out('VX-10 and two digits', await frames('/^VX-10\\\\d{2}$/'));
out('a * ? pattern', await frames('*-10*'));

try {
  await frames('/a*a*a*a*b/');
} catch (e) {
  if (e instanceof InvalidFilterError) out('error', e.message); // a 422, and the store never saw the pattern
}`,
      },
    ],
    nest: 'Query parameters parsed per controller, a `where` built by hand, and a field or operator nobody checked reaching the query.',
  },
  {
    id: 'page-tokens',
    principles: ['secure-by-default'],
    level: 'scale',
    label: 'Long lists: page tokens instead of offsets',
    summary:
      'An offset makes the store skip every record before it, so page 500 of a list costs five hundred pages of reading, and a record inserted meanwhile shifts every page after it. Since entity 2.0.118 a list is also read forward by a page token, as Google’s AIP-158 says.\n\n**How a caller pages.** Every answer that has more records carries `pagination.nextPageToken`, counted or not. `?pageToken=<nextPageToken>` (in code `repo.list(request, { pageToken })`) reads the page after it by keyset over the sort: the store is asked for the records after the last one of the page before, however deep the page is. The last page has no token. A page read by a token is never counted: it answers `more` instead of `total`. `?count=false` leaves the count out of any list, for a list that only pages forward.\n\n**Why a token always points to one place.** Every list is ordered by the asked sort with the `id` as its last key, the tie-breaker of equal values (by the `id` alone without a sort). So two records of the same price never swap between two pages.\n\n**What a token is, and is not.** It is opaque: the sort it was made for, a hash of its filters and search, and the values of its keys in the last record of the page. It belongs to that list: a token of another sort, of other filters or of another search, one that is no token, or one sent with an `offset` is 400 `InvalidPageTokenError`. It is not signed and needs no secret: it holds only values of fields the caller may sort by, and a sort on a field the caller may not see is refused before the token is read, so a hand-written token never reaches a hidden field.\n\n**Limits to know.** A record without a value in a sort key (`null`, missing) has no place every store agrees on: the page that ends with one gives no token, and such records are not reached by the pages after a token, so sort a token-paged list by fields that always hold a value. A search ordered by relevance (a text without a sort) pages by offset. The lookups, the trash and the GraphQL fields give no token yet. On HTTP, `pageToken` and `count` are system parameters of `@leyyo/common-http`; a `@Remote` of the API passes them as fields of its input (`PageTokenInput`).',
    examples: [
      {
        id: 'entity-page-tokens',
        title: 'The fleet list, two bikes at a time',
        intro:
          'The fleet app scrolls through thousands of bikes, and with offsets the deep pages grew slow and a bike added during the scroll showed twice. The app now sends back the token of the page it has; the token of another list is refused instead of answering a wrong page.',
        kind: 'run',
        logs: false,
        code: `// src/fleet/bike.entity.ts
import { defineNamespace, Field } from '@leyyo/core';
import { Entity, Filterable, Repo, Sortable } from '@leyyo/entity';
${HARNESS}

const FQN = defineNamespace('velo.fleet');

@Entity(FQN, { isolation: ['tenant'] })
class Bike {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  @Sortable()
  frameNo!: string;

  @Field('leyyo.core.Integer')
  @Filterable()
  @Sortable()
  batteryPercent!: number;
}

class BikeRepo extends Repo<Bike> {
  constructor() {
    super(Bike, { collection: 'bikes' });
  }
}

${SETUP}
const bikes = new BikeRepo();
// hide-start
for (const [frameNo, batteryPercent] of [['VX-1', 40], ['VX-2', 40], ['VX-3', 75], ['VX-4', 12], ['VX-5', 40]] as const) {
  await bikes.insert({ frameNo, batteryPercent });
}
// hide-end
const byBattery = { orderBy: [{ name: 'batteryPercent', direction: 'asc' as const }] };

// GET /bikes?limit=2 with the sort: the first page, counted
const first = await bikes.list(byBattery, { limit: 2 });
out('page 1', first.items.map((bike) => bike.frameNo));
out('total', first.pagination.total);

// GET /bikes?limit=2&pageToken=...: the pages after it, never counted
const second = await bikes.list(byBattery, { limit: 2, pageToken: first.pagination.nextPageToken });
out('page 2', second.items.map((bike) => bike.frameNo));
out('more', second.pagination.more);

const third = await bikes.list(byBattery, { limit: 2, pageToken: second.pagination.nextPageToken });
out('page 3', third.items.map((bike) => bike.frameNo));
out('a token on the last page', third.pagination.nextPageToken ?? 'none');

try {
  // the token of the battery list, sent with another sort
  await bikes.list({ orderBy: [{ name: 'frameNo', direction: 'asc' }] }, { limit: 2, pageToken: first.pagination.nextPageToken });
} catch (e) {
  out('refused', (e as Error).name);
}`,
      },
    ],
    nest: 'Offset paging by hand (`skip` and `take`) or a cursor written per list, each with its own encoding and its own answer for a stale one.',
  },
  {
    id: 'fields',
    level: 'build',
    label: 'Fields the repository fills or guards',
    summary:
      '`@Derived(fn, { from, when })` computes a field from others: `insert` once (a slug in a URL never moves), `always` when a source changes, `if-empty`. `@Immutable()` takes its value at the insert and refuses another one later with `FieldNotWritableError` (400), as every system field does; the same value sent back passes, so a record read and returned unchanged is fine. `@DateParts()` stores the parts of a date next to it (year, quarter, month, ISO week, day, hour, in UTC), so a list or a report groups by month without date functions. `@Clonable()` marks what a clone copies. A field the repository writes for a decorator (`startsAtParts` below) is typed with `declare`: it types what something else writes, so it is no data of the class and never input, and `leyyo extract` leaves `declare` fields out of the record it keeps (since @leyyo/cli-manifest of 2026-11-27).',
    examples: [
      {
        id: 'entity-fields',
        title: 'A rental link that never breaks, and a bike that never changes',
        intro:
          'Support pastes rental links into e-mails, so a rental’s slug is made once and never moves, even when the rental is moved to the next day. Finance wants rentals per month, so the start keeps its parts beside it. And a rental’s bike is the bike it started with: another one is a new rental.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/rental.entity.ts
import { defineNamespace, Field } from '@leyyo/core';
import { DateParts, Derived, Entity, FieldNotWritableError, Immutable, Repo } from '@leyyo/entity';
${HARNESS}

const FQN = defineNamespace('velo.rentals');

@Entity(FQN, { isolation: ['tenant'] })
class Rental {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  @Immutable()
  bikeNo!: string; // set once, at the insert

  @Field('leyyo.core.PlainText')
  @DateParts()
  startsAt!: string; // a report groups by month without date functions
  @Field('leyyo.core.PlainText')
  @Derived((d) => \`\${String(d['bikeNo']).toLowerCase()}-\${String(d['startsAt']).slice(0, 10)}\`, { from: ['bikeNo', 'startsAt'], when: 'insert' })
  slug!: string; // made once: a link in an e-mail keeps working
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
out('rental.startsAtParts', rental.startsAtParts);

// The rider moves the rental to the next day: the slug stays
await rentals.update(rental.id, { startsAt: '2026-11-07T10:00:00.000Z' });
const moved = await rentals.get(rental.id);
out('moved.slug', moved.slug);

// Another bike for the same rental is refused
try {
  await rentals.update(rental.id, { bikeNo: 'VX-2001' });
} catch (e) {
  if (e instanceof FieldNotWritableError) out('fields', e.params['fields']); // a 400 naming the field
}`,
      },
    ],
    nest: 'Slugs, creators and dates set in a subscriber or a service method, and a field nobody may change guarded by a check in every update path.',
  },
  {
    id: 'units',
    principles: ['single-source'],
    level: 'scale',
    label: 'Quantities in units: @Units',
    summary:
      "A shop takes parcels in pounds from one supplier and in kilograms from another, and the report must sum them. Converting at read time means a formula in every list, filter and report, and no index on the result.\n\n`@Units(kind)` (entity 2.0.120) stores a quantity with its value in every unit of its kind, as a `UnitDimension` of `@leyyo/entity-types`. A client writes the unit and the quantity; the repository adds `values` on every write of the field, so a list filters, sorts and sums one unit (`weight.values.kg`) whatever unit each record was written in. It is `@Exchange` without a day of rates: units convert at fixed factors, so nothing has to be looked up and nothing goes stale.\n\n**The kinds** are literals of `@leyyo/entity-types`: `weight` (`mg`, `g`, `kg`, `t`, `oz`, `lb`), `length` (`mm`, `cm`, `m`, `km`, `in`, `ft`, `yd`, `mi`), `volume` (`ml`, `cl`, `l`, `m3`, `us-fl-oz`, `us-gal`, `imp-gal`) and `area` (`mm2`, `cm2`, `m2`, `ha`, `km2`, `sq-in`, `sq-ft`, `acre`). The inch, foot, yard, mile and pound are those of the international agreement of 1959. `unitTable.valuesOf('weight', 'kg', 2)` converts at the same factors in code.\n\n**Details that matter.** A value is rounded to 12 significant digits, so a conversion leaves no floating point noise, and the value of the unit written is the quantity as given. Input for `values` is ignored: a client can not write a wrong conversion. A unit that is not of the kind, or a quantity that is not a finite number, is `InvalidUnitError` (422). `@Units` on an exchange amount, a relation, an enum or a file, or with an unknown kind, is the developer error `leyyo.entity.invalid-units`; an `@Encrypted` field is never `@Units`.",
    examples: [
      {
        id: 'entity-units',
        title: 'Parcels weighed in pounds and in kilograms',
        intro:
          'The shop’s carrier bills by the kilogram, the American supplier labels in pounds. Each parcel is saved as it was weighed, and the list asks for everything over half a kilogram without a formula.',
        kind: 'run',
        logs: false,
        code: `// src/shop/parcel.entity.ts
import { defineNamespace, Field } from '@leyyo/core';
import { Entity, Filterable, Repo, Units } from '@leyyo/entity';
import type { UnitDimension, WeightUnit } from '@leyyo/entity-types';
${HARNESS}

const FQN = defineNamespace('velo.shop');

@Entity(FQN, { isolation: ['tenant'] })
class Parcel {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  label!: string;

  @Field('object')
  @Units('weight')
  @Filterable()
  weight!: UnitDimension<WeightUnit>;
}

class ParcelRepo extends Repo<Parcel> {
  constructor() {
    super(Parcel, { collection: 'parcels' });
  }
}

${SETUP}
const parcels = new ParcelRepo();

const saddle = await parcels.insert({ label: 'saddle', weight: { unit: { id: 'lb' }, quantity: 1 } });
out('as stored', saddle.weight);
await parcels.insert({ label: 'frame', weight: { unit: { id: 'kg' }, quantity: 2.4 } });
await parcels.insert({ label: 'bell', weight: { unit: { id: 'g' }, quantity: 90 } });

// POST /parcels/filter: everything over half a kilogram, whatever it was weighed in
const heavy = await parcels.list({ where: [{ name: 'weight.values.kg', op: 'gt', values: [0.5] }] });
out('over 0.5 kg', heavy.items.map((parcel) => parcel.label));`,
      },
    ],
    nest: 'Nothing built in: a column per unit kept in step by hand, or a conversion in every query.',
  },
  {
    id: 'system-fields',
    level: 'build',
    label: 'System fields: who wrote, when, which revision',
    summary:
      "Every record carries `id`, `createdAt`, `createdBy`, `updatedAt`, `updatedBy` and `_revision`, written by the repository and never by a caller (another value is `FieldNotWritableError`). On the server the reads and writes of a repository type them (`Stored<T>`, its `StoredFields` with `createdBy` and `updatedBy` as stored), so an entity class declares none of them; a repository without a class gives them as optional. Answers send them, and a front end types them with `SystemFields` of `@leyyo/entity-types` (`interface Bike extends SystemFields { frameNo: string }`), which also has `_actions`, sent only when asked. `_trashId`, `_schema` and `_auth` (the record ACL) stay in the backend: never sent, never selectable. `createdBy` / `updatedBy` are stored as ids (`SysUser`, FQN `leyyo.entity.SysUser`: the types of `@leyyo/entity-types` have FQNs under `leyyo.entity`, recorded in its `types.json`, so `leyyo extract` of an application finds them when an entity names one): `{ user, client, actor, kind, source }`, the user (`jwt.sub`), the client the token was issued to (`jwt.azp`), who acts for the user (`jwt.act`, left out when it is the user), the kind of the call (`asl.kind`: `http`, `event`, `cron`, ...) and what names it within its kind (a route such as `PUT /bikes`, a topic, a job, a command, a stage; `callHandler.source` of `@leyyo/core` is that one text). The repository reads them through `entityContext`: `source` is `callHandler.source`, which every transport writes (an HTTP route, a GraphQL field, a WebSocket message, a gRPC method, a job, a topic or queue), unless `entityContext.use({ source })` gives one; when neither has it, the topic of an `event` or `mqtt` call. A task of `leyyo run` writes `{ kind: 'task', source: '<task name>' }`. Empty parts are left out: `{}` means nothing was known, and a job never writes the service’s own name as a client. Answers send `user`, `client` and `actor` as lookups (`SysUserView`): `users.hook(...)` names users and actors (the users service), `clients.hook(...)` clients (the OIDC service) (both `SysUserHooks`), each hook a `SysUserHook` (`lookups(ids)`) or a hook transport, one ask per hook for all the records of an answer, a lookup kept 10 minutes in the process; one object may serve both, a second hook is `leyyo.entity.sys-user-hooked-twice`. Without a hook a part is `{ id, name: id }`; an id the hook does not know, or a hook that fails, is `{ id, name: '?id' }` with a warning, so an answer never fails because of it. Events and history keep the ids, since a name there would go stale. Lists filter on `createdBy.user`, `updatedBy.client` and the other parts, as texts; they never sort on them (a sort on `createdBy.user` is `FilterFieldError` with `use: 'sort'`).",
    examples: [
      {
        id: 'entity-system-fields',
        title: '“Who renamed this bike?”',
        intro:
          'Emma added a bike with `POST /bikes` and Deniz renamed it with `PATCH /bikes/:id`, both in the desk app (`velo-desk`). Nobody wrote a line to record that: the repository did, from the call. The users service names Emma through a hook; Deniz it does not know, and the desk app has no hook of its own. Hidden lines set the caller of each call, as a transport does.',
        kind: 'run',
        logs: false,
        code: `// src/fleet/bike.entity.ts
import { defineNamespace, Field } from '@leyyo/core';
import { Entity, Filterable, Repo, users } from '@leyyo/entity';
${HARNESS}

const FQN = defineNamespace('velo.fleet');

@Entity(FQN, { isolation: ['tenant'] })
class Bike {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  @Filterable()
  frameNo!: string;
}

class BikeRepo extends Repo<Bike> {
  constructor() {
    super(Bike, { collection: 'bikes' });
  }
}

// hide-start
await MemoryRecordStore.create().attach().connect();
let user = 'u-emma';
let source = 'POST /bikes';
entityContext.use({ user: () => user, client: () => 'velo-desk', source: () => source, language: () => 'en', isolation: { tenant: () => 'velo-istanbul' } });
// hide-end
const bikes = new BikeRepo();

const bike = await bikes.insert({ frameNo: 'VX-1042' }); // Emma
// hide-start
user = 'u-deniz';
source = 'PATCH /bikes/:id';
// hide-end
await bikes.update(bike.id, { frameNo: 'VX-1042B' }); // Deniz

// Stored: ids only, so a name never goes stale
const stored = await bikes.get(bike.id);
out('stored.updatedBy', stored.updatedBy);

// src/main.ts, once: the users service names users (a remote, a hook transport, ...)
users.hook({
  lookups: async (ids) => ids.filter((id) => id === 'u-emma').map((id) => ({ id, name: 'Emma Lind' })),
});

// GET /bikes/:id: named at the read; an unknown id is marked, never an error
const view = await bikes.viewOf(stored);
out('view.createdBy', view['createdBy']);
out('view.updatedBy', view['updatedBy']);

// POST /bikes/filter: the bikes Emma created
const byEmma = await bikes.list({ where: [{ name: 'createdBy.user', op: 'eq', values: ['u-emma'] }] });
out('byEmma', byEmma.items.map((item) => item.frameNo));`,
      },
      {
        id: 'entity-sys-user-upgrade',
        title: 'Records written before who-wrote had names',
        intro:
          'Bikes of last year still carry who wrote them as a list, first `[user, client?, actor?]`, then, from 8 November, `[client, user?, actor?]`; the values cannot tell which order they are in. `sysUserUpgrade()` is the schema step that turns both into the object, told the moment the order changed (`userFirstBefore`, `SysUserUpgradeOptions`). A list with nothing known (`[null]`) becomes `{}`, and an object is left as it is.',
        kind: 'run',
        logs: false,
        code: `// src/fleet/bike.entity.ts
import { sysUserUpgrade } from '@leyyo/entity';

// on the entity: @Entity(FQN, { schema: 2, upgrades: { 2: sysUserUpgrade({ userFirstBefore: '2026-11-08T10:00:00.000Z' }) } })
const upgrade = sysUserUpgrade({ userFirstBefore: '2026-11-08T10:00:00.000Z' });

const bike: Record<string, unknown> = {
  createdAt: '2026-10-02T08:00:00.000Z',
  createdBy: ['u-emma', 'velo-desk'], // before the change: [user, client]
  updatedAt: '2026-11-20T09:00:00.000Z',
  updatedBy: ['billing-service'], // after it: [client]
};
upgrade(bike); // what a read does to an old record

out('createdBy', bike['createdBy']);
out('updatedBy', bike['updatedBy']);`,
      },
    ],
    nest: 'A `createdBy` column holding one user id, filled by a subscriber; the name read with a join or a call per row, and nothing about the client, the job or the topic that wrote.',
  },
  {
    id: 'http',
    level: 'build',
    label: 'The standard routes of an entity',
    summary:
      '`@leyyo/entity-http` serves an entity from one declaration: `EntityApi(Bike)` is the contract (lists with `limit` and `offset`, `POST /filter`, lookups, views, create, replace and patch with the revision, delete to the trash, clone), `EntityController(BikeApi, Bike)` serves it from the repository, and a `@Remote` of the same contract reads it from another service. The input is the entity’s own `@Field`s, checked before the repository sees it; every answer carries the system fields, cut by `fields` and with `_actions` when asked (below). `routes` or `except` narrows the routes; the ref routes take only a service’s machine token, and `GET /:id/raw` (the record as stored, below) only a caller with the permission `raw`. `DELETE /:id` marks the record deleted (`repo.trash`); no route lists deleted records or brings one back (`GET /trash` and `POST /:id/recover` left in entity 2.0.130). The entity of every `EntityController` must have its repository when the application starts: `EntityControllerHost`, which joins the application with the package, checks it in an `@OnVerify` hook of `@leyyo/core`, after every `@OnReady` hook (where the routes are mounted) and the loads they deferred, and fails the start with `leyyo.entity.no-repository` instead of the first call with a 500; the usual cause is a repository module that nothing imports, so import it in `src/main.ts`.\n\n**PATCH takes three media types (RFC 5789).** `application/merge-patch+json` is a JSON Merge Patch (RFC 7396), applied by `Repo.merge` on the record as stored: `null` clears a field (removed when its type takes `undefined`, stored as `null` when it takes only `null`, a 422 when it takes neither), an object merges into the stored one member by member (`null` inside removes a member), an array or a scalar replaces the value, a relation is replaced whole. The input type of such a PATCH is `MergePatchType` of the entity’s fields (`@leyyo/core`): every field optional and nullable, and a nested object a merge patch of its own, so a patch of one member of a nested object (`{ address: { city } }`) is taken though the nested type requires others, where it was refused with 422 before. The merged record passes every check of a write: types and field rules, the field access rules (clearing is the `clear` operation: `@CanClear`, `@DenyClear`), immutable fields, transitions, hooks, refs, `If-Match` and `?revision`. `application/json`, and a call without `Content-Type`, stays what it was: each given field replaces its value whole. `application/json-patch+json` is a JSON Patch (RFC 6902), a list of operations (the next heading). Anything else (a form, text, XML) is 415, `PatchMediaTypeError`, with `Accept-Patch: application/merge-patch+json, application/json-patch+json, application/json`, before the input is read. The API document describes the media types on the operation. In code, `repo.merge(id, patch, options)` does the same, and `mergePatch.apply(target, patch)` is the algorithm alone.\n\n**An entity is not an answer type.** A handler of your own that answers an entity, or a type that holds one (`HttpList<Bike>`), would send every field of the record, internal ones too. The HTTP server warns of it at start (`leyyo.server.route.output.entity`): it tells an entity from a DTO by `ENTITY_TAG` of `@leyyo/core`, which `@Entity` carries, so the core itself knows no entities. Answer a DTO, or let `EntityController` serve the entity, which applies the field rules.',
    examples: [
      {
        id: 'entity-http',
        title: 'Fifteen routes from three classes, and the same contract in the shop service',
        intro:
          'The fleet service needed list, filter, picker, read, create, edit and delete routes for bikes, and the shop service needed to read them. Three classes do it; the routes and their checks come from the entity, and the shop’s remote is the same contract, so the two cannot drift apart.',
        kind: 'code',
        result:
          '`GET /bikes?limit=20&fields=frameNo&actions=true`, `POST /bikes/filter`, `GET /bikes/lookups`, `GET /bikes/:id`, `POST /bikes`, `PATCH /bikes/:id?revision=3`, `DELETE /bikes/:id`, `GET /bikes/:id/raw` (with the permission `raw`, below), and no clone (`except`); the shop reads `lookupsOf` and `refsOf` through the remote',
        code: `// fleet service, src/fleet/bike.api.ts
import { HttpApi } from '@leyyo/common-http';
import { Remote } from '@leyyo/http';
import { Controller } from '@leyyo/server';
import { EntityApi, EntityController } from '@leyyo/entity-http';

@HttpApi('/bikes')
export class BikeApi extends EntityApi(Bike, { except: ['clone'] }) {}

@Controller()
export class BikeController extends EntityController(BikeApi, Bike) {}

// shop service, src/fleet/bike.remote.ts: the same contract, called over HTTP
@Remote({ baseUrl: () => config.get(FleetConfig).url, tokenProvider: oidcClientCredentials({ ... }) })
export class BikeRemote extends BikeApi {}`,
      },
    ],
    nest: 'A controller, a service and DTOs per entity, the list, filter and lookup routes written again for each one.',
  },
  {
    id: 'json-patch',
    principles: ['fail-fast'],
    level: 'scale',
    label: 'JSON Patch: a list of operations',
    summary:
      "A merge patch says what a record becomes; a JSON Patch (RFC 6902) says what to do to it: `add`, `remove`, `replace`, `move`, `copy` and `test`, each on a JSON Pointer (RFC 6901, `~1` for `/` and `~0` for `~`). It is what a client needs to add one member to a list without sending the list, or to change a record only while a field still has the value it saw (`test`). `PATCH` takes it with `application/json-patch+json`; in code it is `repo.patch(id, operations, options)`.\n\n**All or none, on the record as the caller sees it.** The operations run in order on a copy of the stored record without its system, isolation and internal fields and without the fields the field rules hide from the caller, so a `test` or a `copy` never reads one. When one fails, nothing is written. The fields that changed then take the way of a merge patch: a removed field is cleared by its type, a changed one passes every check of a write (types, field rules, field access, immutable fields, transitions, hooks, refs, `If-Match`, `?revision`), and a `null` an operation sets is refused (422) on a field whose type takes none. Without a revision the write is retried on the newest record after a conflict, the `test`s with it; with `revision` it writes only on that one.\n\n**The answers.** A document that is no list, or has a bad `op`, `path`, `from` or `value`, a pointer segment `__proto__`, `constructor` or `prototype`, or a `move` into its own child, is 400 `JsonPatchMalformedError` (`at`: `$[2].path`). A pointer into a system field (`id`, `createdAt`, `_revision`) is 400 `FieldNotWritableError`, as for a merge patch. A location that does not exist (`remove`, `replace`, `from`, the parent of an `add`, an index past the end) is 422 `JsonPatchTargetMissingError`. A `test` that finds another value is 409 `JsonPatchTestFailedError`: the document is fine, the record is not in the state the client assumed, as a stale `?revision` is 409. More operations than the setting `leyyo.entity.http.PatchSettings.maxOperations` (100) is 413 `JsonPatchTooLongError`, checked before the operations are read.\n\n**Its own input type.** A JSON Patch has an input type of its own (`@InputFor('application/json-patch+json', JsonPatchInputDto)` of `@leyyo/core`): the id from the path, `?revision`, `If-Match` and the whole body as the list of operations. So it goes through the whole input pipeline of the route like a merge patch: the security and the media type check, then the input checks, the enrichers and the handler interceptors of the route, then the handler. `copy` operations that together copy more than 1 MiB are 413 `JsonPatchTooLargeError`. A `@Remote` of the contract sends no JSON Patch; its `patch` sends an object. `jsonPatch.parse`, `jsonPatch.apply` and `jsonPatch.segmentsOf` are the two RFCs alone, an own implementation without a dependency.",
    examples: [
      {
        id: 'entity-json-patch',
        title: 'A tag added to an order only while it is still paid',
        intro:
          'Two support agents edited the tags of one order; with a merge patch each sent the whole list, and the later one erased the other’s tag. With a JSON Patch each adds one member, and a `test` makes the change depend on what the agent saw. The second call below comes after the order shipped: its `test` fails and nothing is written.',
        kind: 'run',
        logs: false,
        code: `// src/shop/order.entity.ts
import { defineNamespace, Field } from '@leyyo/core';
import { Entity, Repo } from '@leyyo/entity';
${HARNESS}

const FQN = defineNamespace('velo.shop');

@Entity(FQN, { isolation: ['tenant'] })
class Order {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  status!: string;

  @Field('List<leyyo.core.PlainText>')
  tags!: string[];
}

class OrderRepo extends Repo<Order> {
  constructor() {
    super(Order, { collection: 'orders' });
  }
}

${SETUP}
const orders = new OrderRepo();
const order = await orders.insert({ status: 'paid', tags: ['gift'] });

// PATCH /orders/:id with Content-Type: application/json-patch+json
const patched = await orders.patch(order.id, [
  { op: 'test', path: '/status', value: 'paid' },
  { op: 'add', path: '/tags/-', value: 'fragile' },
]);
out('tags', patched.tags);

await orders.update(order.id, { status: 'shipped' });
try {
  await orders.patch(order.id, [
    { op: 'test', path: '/status', value: 'paid' },
    { op: 'add', path: '/tags/-', value: 'express' },
  ]);
} catch (e) {
  out('refused', (e as Error).name);
}
out('tags after', (await orders.find(order.id))?.tags);`,
      },
    ],
    nest: 'Nothing built in: a PATCH handler takes a partial DTO, and a JSON Patch is a library (`fast-json-patch`) applied by hand in each service, with its own answer for a failing `test` and no field rules on what the operations touched.',
  },
  {
    id: 'select',
    level: 'build',
    label: 'What an answer sends: `?fields=`',
    summary:
      "In the query of a list, a name without a dot belongs to Leyyo: `query`, `limit`, `offset`, `sort`, `fields`, `actions`, and `revision` of the writes; a dotted name is always a filter (`status.in=active`). So a field never clashes with a parameter, and a new parameter needs no prefix. An application never takes a query parameter of these names on its own routes; a check at the start that refuses such a route is planned. `fields` cuts the records of `GET /bikes`, `POST /bikes/filter` (in its query, like the paging) and `GET /bikes/:id`: the paths to send, separated by commas, dotted for nested ones (`dock.city`), `[]` for each element of an array (`tags[].name`), system fields too (`createdBy`, `createdBy.user`, `_revision`); `id` always comes, and `*` sends the whole record. Without it a list sends the fields marked `@InList()` with `id`, the columns of the entity’s list (the whole record when it marks none), and a read by id sends the whole record. A path the entity has not, an index (`dock[0]`), or a field it never shows (`_trashId`, `_schema`, `_auth`) is refused with 422 `FilterFieldError` (`use: 'select'`), never left out silently; at most 50 paths. The repository reads only those paths from the store, and the lookups of a cut record are filled as usual. On the front end, a list asks only for the fields it shows; view, edit and clone pages read the record by its id when they open, the whole record, even when the row is at hand. The routes take them as `ViewInput` of `@leyyo/entity-http` (`fields`, `actions`). For a controller of your own, `repo.selectOf(fields, 'list' | 'one')` checks the paths and `repo.pick(doc, select)` cuts a record.",
    examples: [
      {
        id: 'entity-select',
        title: 'A list that sends its two columns, and more when asked',
        intro:
          'The bike list on a phone shows two columns, and sending whole records ate the riders’ data plans. Without `fields` the list sends the `@InList` fields; a screen that needs other paths names them. `http` stands for the front end’s HTTP client; hidden lines give the service a security provider (the ref routes take a service’s token) and a bike.',
        kind: 'run',
        logs: false,
        code: `// src/fleet/bike.entity.ts
import { defineNamespace, Field } from '@leyyo/core';
import { HttpApi } from '@leyyo/common-http';
import { Entity, InList, Repo } from '@leyyo/entity';
import { EntityApi, EntityController } from '@leyyo/entity-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test'; // hide
${HARNESS}
import { PlainSecurityProvider } from '@leyyo/security'; // hide

const FQN = defineNamespace('velo.fleet');

@Entity(FQN, { isolation: ['tenant'] })
class Bike {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  @InList()
  frameNo!: string; // a column of the list

  @Field('leyyo.core.Integer')
  @InList()
  batteryPercent!: number; // a column of the list

  @Field('leyyo.core.PlainText')
  notes!: string;

  @Field('object')
  dock!: { city: string; slot: number };
}

// src/fleet/bike.api.ts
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
// hide-start
const bikes = new (class extends Repo<Bike> { constructor() { super(Bike, { collection: 'bikes', ids: 'given' }); } })();
await bikes.insert({ id: 'b-17', frameNo: 'VX-1042', batteryPercent: 64, notes: 'new brake pads', dock: { city: 'Istanbul', slot: 7 } });
const app = await testKit.app({ classes: [BikeController, HttpServerHost], config: { DEPLOY_ENV: 'development' } });
const http = { get: (path: string) => app.inject({ method: 'GET', path }) };
// hide-end

// GET /bikes
const list = await http.get('/bikes');
out('list', (list.body as { items: unknown[] }).items);

// GET /bikes?fields=dock.city,createdBy,_revision: a nested path, a system field, the revision
const asked = await http.get('/bikes?fields=dock.city,createdBy,_revision');
out('asked', (asked.body as { items: unknown[] }).items);
await app.stop(); // hide`,
      },
      {
        id: 'entity-select-one',
        title: 'One field of one bike, and one that never leaves',
        intro:
          'The workshop’s tablet only needs a bike’s notes. A read by id sends the whole record unless `fields` cuts it. A field the repository keeps for itself, such as `_trashId`, is refused with a 422 rather than left out, so a typo never looks like an empty value.',
        kind: 'run',
        logs: false,
        code: `// src/fleet/bike.entity.ts
import { defineNamespace, Field } from '@leyyo/core';
import { HttpApi } from '@leyyo/common-http';
import { Entity, InList, Repo } from '@leyyo/entity';
import { EntityApi, EntityController } from '@leyyo/entity-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test'; // hide
${HARNESS}
import { PlainSecurityProvider } from '@leyyo/security'; // hide

const FQN = defineNamespace('velo.fleet');

@Entity(FQN, { isolation: ['tenant'] })
class Bike {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  @InList()
  frameNo!: string; // a column of the list

  @Field('leyyo.core.Integer')
  @InList()
  batteryPercent!: number; // a column of the list

  @Field('leyyo.core.PlainText')
  notes!: string;

  @Field('object')
  dock!: { city: string; slot: number };
}

// src/fleet/bike.api.ts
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
// hide-start
const bikes = new (class extends Repo<Bike> { constructor() { super(Bike, { collection: 'bikes', ids: 'given' }); } })();
await bikes.insert({ id: 'b-17', frameNo: 'VX-1042', batteryPercent: 64, notes: 'new brake pads', dock: { city: 'Istanbul', slot: 7 } });
const app = await testKit.app({ classes: [BikeController, HttpServerHost], config: { DEPLOY_ENV: 'development' } });
const http = { get: (path: string) => app.inject({ method: 'GET', path }) };
// hide-end

// GET /bikes/b-17?fields=notes
const notes = await http.get('/bikes/b-17?fields=notes');
out('notes', notes.body);

// GET /bikes?fields=_trashId
const refused = await http.get('/bikes?fields=_trashId');
const { name, params } = refused.body as { name: string; params: Record<string, unknown> };
out('refused', { status: refused.status, name, params });
await app.stop(); // hide`,
      },
    ],
    nest: 'A DTO per shape (`BikeListItemDto`, `BikeDetailDto`), or a `select` built from a query parameter by hand and checked by nobody; asking for another column means a new DTO.',
  },
  {
    id: 'views',
    level: 'build',
    label: 'A named view of a list, picked with the Prefer header',
    summary:
      'A view is a named set of fields and a default order of an entity’s list: `@EntityView(\'card\', { fields, orderBy })` on the entity class, chosen by the client with the header `Prefer: view=card` on the list and filter routes of `@leyyo/entity-http`. So a card list on a phone and a table on a desktop read the same route with different fields, without a route per screen. The answer says `Preference-Applied: view=card` when the view was applied, and every list answer carries `Vary: Prefer`. The `id` always comes along with the fields of a view, so the client can open or link a row. `orderBy` of the call wins over the view’s; `fields` of the call leaves the view out; an unknown view is a hint not taken (RFC 7240), so the list answers as without it; `GET /:id` takes no view. The fields and the sort keys of a view are checked when the class is defined: each must be a field of the entity or a system field (`leyyo.entity.view.unknown-field`), a name is lower-case kebab-case (`leyyo.entity.view.invalid-name`), and there is one view per name (`leyyo.entity.view.repeated`). A view changes without a deploy: `EntityViewSettings` overrides a view or adds one per entity FQN (`{ "leyyo.entity.EntityViewSettings": { "views": { "velo.fleet.Bike": { "card": { "fields": ["frameNo"] } } } } }`), and the hub over both; the later layer wins: the class, the settings, the hub. The hub changes views only when the service lets it: `canChangeFromHub` of `EntityViewSettings`, off by default. A view whose field a list cannot read or sort by (`@Sortable`) is skipped with a warning, and the last good one of its name stays. `entityViews.find(fqn, name)` gives the view in force and `entityViews.of(fqn)` every view of the entity.',
    examples: [
      {
        id: 'entity-views',
        title: 'A card list and a table from one route',
        intro:
          'The phone shows bikes as cards with the frame number and the battery, lowest battery first; the desktop table shows more. Both call `GET /bikes`; the phone adds `Prefer: view=card`. A view the entity does not have changes nothing. `http` stands for the front end’s HTTP client; hidden lines give the service a security provider and three bikes.',
        kind: 'run',
        logs: false,
        code: `// src/fleet/bike.entity.ts
import { defineNamespace, Field } from '@leyyo/core';
import { HttpApi } from '@leyyo/common-http';
import { Entity, EntityView, InList, Repo, Sortable } from '@leyyo/entity';
import { EntityApi, EntityController } from '@leyyo/entity-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test'; // hide
${HARNESS}
import { PlainSecurityProvider } from '@leyyo/security'; // hide

const FQN = defineNamespace('velo.fleet');

@EntityView('card', { fields: ['frameNo', 'batteryPercent'], orderBy: [{ name: 'batteryPercent', direction: 'asc' }] })
@Entity(FQN, { isolation: ['tenant'] })
class Bike {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  @InList()
  frameNo!: string;

  @Field('leyyo.core.Integer')
  @InList()
  @Sortable()
  batteryPercent!: number;

  @Field('leyyo.core.PlainText')
  @InList()
  model!: string;
}

// src/fleet/bike.api.ts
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
// hide-start
const bikes = new (class extends Repo<Bike> { constructor() { super(Bike, { collection: 'bikes', ids: 'given' }); } })();
await bikes.insert({ id: 'b-17', frameNo: 'VX-1042', batteryPercent: 64, model: 'city' });
await bikes.insert({ id: 'b-18', frameNo: 'VX-1043', batteryPercent: 12, model: 'cargo' });
await bikes.insert({ id: 'b-19', frameNo: 'VX-1044', batteryPercent: 91, model: 'city' });
const app = await testKit.app({ classes: [BikeController, HttpServerHost], config: { DEPLOY_ENV: 'development' } });
const http = { get: (path: string, headers: Record<string, string> = {}) => app.inject({ method: 'GET', path, headers }) };
// hide-end

// the phone: GET /bikes with Prefer: view=card
const card = await http.get('/bikes', { Prefer: 'view=card' });
out('card', (card.body as { items: unknown[] }).items);
out('card.applied', card.headers['Preference-Applied']);

// the desktop: GET /bikes
const table = await http.get('/bikes');
out('table', (table.body as { items: unknown[] }).items);

// a view the entity does not have: a hint not taken
const wide = await http.get('/bikes', { Prefer: 'view=wide' });
out('wide.applied', wide.headers['Preference-Applied'] ?? 'not applied');
out('wide.vary', wide.headers['Vary']);
await app.stop(); // hide`,
      },
    ],
    nest: 'A route or a DTO per screen (`BikeCardDto`, `BikeRowDto`), or a `view` query parameter read by hand in each controller; changing the fields of a screen is a deploy.',
  },
  {
    id: 'isolation',
    level: 'scale',
    label: 'Isolation: one store, records that never mix',
    summary:
      "An entity with `isolation: ['tenant']` (or several names: a tenant and a branch) keeps the isolation in every key and every query: the value comes from `entityContext` at each call, so a read, a list, a cache key and an event of one tenant never reach another’s records, and a code never forgets a `where tenant =`. A call without the value fails with `IsolationMissingError`. The value comes from the call’s context, never from a parameter, and a missing one fails the call instead of running the query without the condition (it fails closed), because one forgotten `where tenant =` is enough to show one tenant another’s data. Reading across isolations is a separate, read-only view, `repo.across()`, that asks the permission `<entity FQN>:across` and logs every call. Work that no call carries (a nightly job, an event handler, a timeout of a state machine of `@leyyo/flow-entity`) knows the tenant itself and says it with `entityContext.runIn(isolation, work)`: inside `work` the isolation readers are not asked for the names given, so the repositories read, write and key records in that isolation, through every await of `work` and nowhere else; it resolves with what `work` resolves. Names it leaves out are read as usual, and a `runIn` inside another keeps the outer values it does not replace. It checks no permission: the code that calls it is trusted to know the tenant, so it belongs in jobs and event handlers that take the tenant from their own data, never where a caller’s input names it (reading across tenants stays `across()`). `Repo.readIn(isolation, id)` and `Repo.stateIn(isolation, id)` read one record in a given isolation past the cache, for event handlers; `runIn` covers everything else, writes included.",
    examples: [
      {
        id: 'entity-isolation',
        title: 'Istanbul and Copenhagen in one collection',
        intro:
          'Velo opened in Copenhagen on the same service and the same database as Istanbul. No query of the fleet code names the tenant: the repository reads it from the call, so Copenhagen’s list never shows an Istanbul bike, and an Istanbul id asked from Copenhagen is simply not there. A hidden line sets the tenant of each call, as a transport does.',
        kind: 'run',
        logs: false,
        code: `// src/fleet/bike.entity.ts
import { defineNamespace, Field } from '@leyyo/core';
import { Entity, Filterable, Repo } from '@leyyo/entity';
${HARNESS}

const FQN = defineNamespace('velo.fleet');

@Entity(FQN, { isolation: ['tenant'] })
class Bike {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  @Filterable()
  frameNo!: string;
}

class BikeRepo extends Repo<Bike> {
  constructor() {
    super(Bike, { collection: 'bikes' });
  }
}

// hide-start
await MemoryRecordStore.create().attach().connect();
let tenant = 'velo-istanbul';
entityContext.use({ user: () => 'u-emma', language: () => 'en', isolation: { tenant: () => tenant } });
// hide-end
const bikes = new BikeRepo();

const istanbul = await bikes.insert({ frameNo: 'VX-1042' }); // a call from Istanbul

tenant = 'velo-kobenhavn'; // hide
await bikes.insert({ frameNo: 'KB-7' }); // a call from Copenhagen
const page = await bikes.list();
out('frame numbers', page.items.map((bike) => bike.frameNo));
const found = await bikes.find(istanbul.id);
out('found', found);`,
      },
      {
        id: 'entity-run-in',
        title: 'The nightly job that marks overdue rentals',
        intro:
          'At 2 a.m. no request carries a tenant, so the job’s reader of `tenant` finds nothing, and every read or write fails closed with `IsolationMissingError` rather than touch every tenant. The job knows whose rentals it works on, and says so with `runIn`.',
        source:
          'entity-mono/docs/use-cases.md (entity-u587), workspaces/base/test/run-in.test.ts (entity-t586)',
        kind: 'run',
        logs: false,
        code: `// src/rentals/overdue.job.ts
import { defineNamespace, Field } from '@leyyo/core';
import { Entity, entityContext, Filterable, IsolationMissingError, Repo } from '@leyyo/entity';
import { MemoryRecordStore } from '@leyyo/record/testing'; // hide

const FQN = defineNamespace('velo.rentals');

@Entity(FQN, { isolation: ['tenant'] })
class Rental {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  @Filterable()
  status!: string;
}

class RentalRepo extends Repo<Rental> {
  constructor() {
    super(Rental, { collection: 'rentals' });
  }
}

await MemoryRecordStore.create().attach().connect(); // hide
// A job: no call names a tenant
entityContext.use({ client: () => 'rentals', user: () => 'nightly-job', isolation: { tenant: () => undefined } });
const rentals = new RentalRepo();

// The job takes the tenant from its own data, never from a caller's input
const id = await entityContext.runIn({ tenant: 'velo-istanbul' }, async () => {
  const rental = await rentals.insert({ status: 'open' });
  await rentals.update(rental.id, { status: 'overdue' });
  return rental.id;
});

const inIstanbul = await entityContext.runIn({ tenant: 'velo-istanbul' }, () => rentals.find(id));
out('inIstanbul.status', inIstanbul?.status);
const inKobenhavn = await entityContext.runIn({ tenant: 'velo-kobenhavn' }, () => rentals.find(id));
out('inKobenhavn', inKobenhavn);

try {
  await rentals.find(id); // outside runIn: no tenant
} catch (e) {
  if (e instanceof IsolationMissingError) out('error', e.name);
}`,
      },
    ],
    nest: 'A tenant column added to every query by hand, or a subscriber that adds it; a query that forgets it reads every tenant.',
  },
  {
    id: 'trash',
    level: 'scale',
    label: 'Trash and remove',
    summary:
      '`trash(id)` marks a record deleted and returns the id of that delete (`_trashId`): from then on no read, list, lookup or unique value finds it, and its cache keys, links and unique key documents are cleared. `remove(id)` deletes it for good. That, and removing the marked records from their own store, is all the repository does with them: nothing lists deleted records or brings one back. Since entity 2.0.130 (the rule `prd.11.5`, 2026-12-23) `repo.recover`, `listTrash`, `findTrashId`, the permission `<entity FQN>:trash` with `TrashDeniedError`, `TrashItem`, the routes `GET /trash` and `POST /:id/recover`, the event `record-recovered`, the hooks `beforeRecover` and `afterRecover` and the `trashes` collection are gone. Over HTTP `DELETE /:id` of `@leyyo/entity-http` is the trash; from then on the record is 404.\n\n**The purge.** `repo.purgeTrash()` removes the marked records once they waited `TrashSettings.retentionMs` (5 minutes; `trashRetentionMs` of `@Entity` for one entity; until 2.0.130 it was `trashRetentionDays`, 30 days), each by the time of its own mark, in every isolation. `EntityWorker` and `EntityTrash` run it every `TrashSettings.intervalMs` (a minute), so a marked record is gone 5 to 6 minutes after its delete. `0` removes at the next round; a product that wants the records to stay longer sets more (`{ "leyyo.entity.TrashSettings": { "retentionMs": 86400000 } }`). Each removal is a `remove` of the system: its hooks, its `record-removed`, its files released. A relation says what its owners do when its target is trashed (`onDelete`: `keep`, `mark` or `cascade`, done by `EntityWorker` from the lifecycle events); a purge that removes a record before the worker handled its `record-trashed` breaks nothing, as the owners are still marked or cascaded by that event and then removed by the `record-removed` that follows it.\n\n**Keeping deleted records.** An application that lists deleted records and restores them builds that outside, from the events: it declares a reader with `entities.hook({ lifecycle: { events: [\'record-trashed\', \'record-removed\'], hasValues: true } })` and gets the values of every deleted record, all its declared fields but the `@IgnoreHistory` ones (each as `{ before }`), and restores one with an `insert`. Without such a reader the events carry no values.',
    examples: [
      {
        id: 'entity-trash',
        title: 'A bike taken out of the fleet, and one sold for scrap',
        intro:
          'Deniz took a bike out of the fleet: a delete is a trash, so the bike vanished from every read at once, and the purge removes it for good five minutes later. The bike sold for scrap is removed at once.',
        kind: 'run',
        logs: false,
        code: `// src/fleet/bike.service.ts
import { defineNamespace, Field } from '@leyyo/core';
import { Entity, Repo } from '@leyyo/entity';
${HARNESS}

const FQN = defineNamespace('velo.fleet');

@Entity(FQN, { isolation: ['tenant'] })
class Bike {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  frameNo!: string;
}

class BikeRepo extends Repo<Bike> {
  constructor() {
    super(Bike, { collection: 'bikes' });
  }
}

${SETUP}
const bikes = new BikeRepo();
const retired = await bikes.insert({ frameNo: 'VX-1042' });
const scrap = await bikes.insert({ frameNo: 'VX-0001' });

await bikes.trash(retired.id); // DELETE /bikes/:id; the purge removes it after 5 minutes
const found = await bikes.find(retired.id);
out('found', found);

await bikes.remove(scrap.id); // for good, at once
const gone = await bikes.find(scrap.id);
out('gone', gone);`,
      },
    ],
    nest: 'A `deletedAt` column and `withDeleted` of TypeORM; every query of your own remembers the filter, and a job of your own deletes the old rows.',
  },
  {
    id: 'trash-loop',
    level: 'scale',
    label: 'The purge as a loop of its own',
    summary:
      '`@leyyo/entity-trash` runs the purge as its own loop, apart from the worker: `EntityTrash` removes for good the records marked deleted that waited their time, deletes the tombstones of the records that left search once they are old enough, and can give the search writes of one record a turn among several processes. `EntityLoopHost` starts it when the application is ready and stops it at the drain; at the start and every `TrashSettings.intervalMs` (a minute) a round purges the records (`repo.purgeTrash()` of every repository) and then the tombstones (`purgeTombstones` of every keeper given). Two loops, or the loops of two pods, may both purge: the second finds nothing to do. `purgesRecords: false` leaves the records to another loop. `trash.purge()` runs a round now and answers `{ records, tombstones }`; `trash.tick(deadline)` runs one for a platform cron (`entityLoops.tick`), and a round that meets its deadline ends between two records or pages, so the next one goes on.\n\n**Tombstones.** `searchIndexHook` keeps a tombstone for every record that left search, with the revision it left at, so a document of that record that comes late does not bring it back. Without a purge an index grows by one small document per removed record, for ever. A tombstone only has to outlive the late documents of its record: the longest time an event may still be delivered again (the retries of the broker, a dead letter topic played again by hand). So it has an age of its own, `{ "leyyo.entity.trash.SearchTombstoneSettings": { "retentionDays": 7 } }`, and does not follow the 5 minutes of the trash; an entity with `softDelete: false` has no trash at all but leaves tombstones too. Set it above the longest redelivery of your broker; `0` is right only where no event is ever delivered again.\n\n**The turn of a search write.** The writes of one record run one after another inside a process. Two processes (two pods of the feeder, a relay next to a consumer) can still read the stored revision at the same moment and write the older document last, since a search engine has no conditional write. `searchWriteTurn()` of `@leyyo/entity-trash/lock` gives each write its turn on a lock of `@leyyo/lock`, per record (`entity-search:{index}:{document id}`, held for the write and renewed while it runs, `leaseMs` 30 s). A write that waits longer than `waitMs` (10 s) fails with `LockHeldError`, so its event is tried again. It costs two calls to the lock store per write, and a search engine takes no fence, so keep the lease well above the time a write takes; a service with one feeder pod per entity does not need it.',
    examples: [
      {
        id: 'entity-trash-loop',
        title: 'The purge leaves the worker',
        intro:
          'The search index of the bikes had grown by a tombstone for every bike ever scrapped. The purge moved into a loop of its own, which also deletes the tombstones older than the longest redelivery of the broker.',
        kind: 'code',
        result:
          'the worker keeps the refs and cascades; the trash loop purges the records and the tombstones every minute',
        code: `// src/main.ts
import { entities, entityLoops, EntityWorker, searchIndexHook } from '@leyyo/entity';
import { EntityTrash } from '@leyyo/entity-trash';
import { searchWriteTurn } from '@leyyo/entity-trash/lock';
import { searches } from '@leyyo/search';

// two feeder pods: each write of a record waits for its turn
const search = searchIndexHook(searches.get('main'), { writeTurn: searchWriteTurn() });
entities.hook(search);

entityLoops.add(new EntityWorker({ purgesTrash: false })); // the trash is the other loop's now
entityLoops.add(new EntityTrash({ tombstones: [search] }));`,
      },
    ],
    nest: 'Nothing built in: a cron job of your own deletes the soft-deleted rows, and nobody deletes the markers of a search index.',
  },
  {
    id: 'holds',
    level: 'scale',
    principles: ['fail-fast', 'privacy-by-design'],
    label: 'Records held back from deletion',
    summary:
      "Deleted orders are purged after minutes. Then a court asks for some of them. The central application places a hold on them; while it stands, `purgeTrash` leaves them and `remove` answers `RecordHeldError` (423). They may still be changed and marked deleted (`recordHolds` of `@leyyo/entity` 2.0.168).\n\nTurn it on with `{ \"leyyo.entity.RecordHoldSettings\": { \"canHoldFromHub\": true } }`; it is off by default and needs a transport on the hub of `@leyyo/core`.\n\n```ts\n// hold.changed, sent by the central application\n{ placed: { id: 'h1', case: 'suit-1', entity: 'velo.sales.Order', ids: ['o1'], by: 'u1' } }\n{ released: { case: 'suit-1' } } // every hold of the case; { hold: 'h1' } for one\n```\n\n- Without `ids` a hold is on every record of the entity; `isolation` narrows it (`{ tenant: 't1' }`).\n- Each hold counts by itself: a record of two cases stays held until both are released.\n- **Until the holds are known, nothing is removed for good.** `remove` answers `RecordHoldsUnknownError` (503), and a purge asks for the list again first and waits for another round when the center does not answer.\n- A pod that was cut off may miss a hold until the next purge asks for the list; a `remove` in between does not see it.\n- When the record a held one belongs to is removed, the held one is marked deleted instead and purged after the release.\n- Placing and releasing go to the audit trail (`record.hold`, `record.release`), told by one pod. The error never names the case.\n- `recordHolds.isHeld(entity, id, isolation)` asks in code; `recordHolds.list(entity)` lists them.",
    examples: [],
    nest: 'A flag of your own that every delete and every purge job has to check, set by a script; nothing stops a delete that forgot it.',
  },
  {
    id: 'erasure',
    level: 'scale',
    principles: ['privacy-by-design', 'single-source'],
    label: 'The erasure of a person: @DataSubject',
    summary:
      "A customer asks for the erasure of their data. It lies in twelve entities of four services, and the invoices must stay by law. `@DataSubject` says in each entity whose record it is and what an erasure does to it; `erasure.run` (`@leyyo/entity` 2.0.168), or the central application, does it in every service and gets a report:\n\n```ts\n// src/sales/customer.entity.ts\n@Entity('velo.sales.Customer')\nclass Customer {\n  @Field('leyyo.core.PlainText')\n  @DataSubject({ onErase: 'remove' })\n  id!: string;\n}\n\n// src/sales/invoice.entity.ts\n@Entity('velo.sales.Invoice')\nclass Invoice {\n  @Field('leyyo.core.PlainText')\n  @DataSubject({ onErase: 'keep', of: 'velo.sales.Customer', reason: 'kept for 10 years by law' })\n  customerId!: string;\n}\n\nconst report = await erasure.run({ id: 'r1', entity: 'velo.sales.Customer', person: 'c1' });\n```\n\n| `onErase` | What happens |\n| --- | --- |\n| `remove` | the record is removed for good |\n| `anonymize` | the field that names the person and every `@Pii` one are cleared, also one that holds such a DTO |\n| `keep` | nothing; `reason` is needed and stands in every report |\n\n- A personal field that is required needs a value in `values` (`values: { email: 'erased@example.invalid' }`); without one the start fails with the line to write, so an anonymized record stays valid for its next update.\n- The report has, per entity, how many were removed and anonymized and what was left: `kept`, `held` (a hold stands) or `failed`, with ids. `isDone` is `false` while something is held or failed: run the same request again, it does only what is left.\n- **`unlinked` names the entities nobody looked into**: those that hold a `@Pii` field or a relation to the person and have no `@DataSubject`. A new entity with an email column is named in the next report.\n- What is no entity is added: `erasure.add('sessions', async (request) => ({ removed: 1, anonymized: 0, left: [] }))`.\n- `isolation` limits it to one tenant. It is a command of the system: the query filter and the field rules of a caller are not asked, so guard the route that calls it.\n- The copies follow: the caches are cleared, the search document and the lookups are written again, and the events of an erasure carry no old value (`isErasure: true`), so a reader that keeps a history forgets the record too. Not covered: values in events your own code writes, in logs, in backups, and in what a consumer outside stored.\n- From the central application: `{ \"leyyo.entity.ErasureSettings\": { \"canEraseFromHub\": true } }` (off by default). It sends `erasure.requested`, one pod of each service does the work, and the report goes up as `erasure.reported`; what every entity would do goes up at the start (`erasure.declared`). The report holds the person’s id: it is personal data.",
    examples: [],
    nest: 'A script per table that nobody updates when a new table gets an email column, and no report of what was kept and why.',
  },
  {
    id: 'unique',
    level: 'scale',
    label: 'Unique fields and codes',
    summary:
      '`@Unique()` keeps a value unique in its isolation (`with` names more fields it is unique together with); a write that breaks it fails with `UniqueConflictError` (409), whose params are `{ entity, field }` (the FQN of the entity and the name of the field), never the value. A front end reads the field and shows the message (`Another {{entity}} has the same {{field}}`, the English default, translated by `errorI18n` like any error) under that field of its form; no async validator asks “is it free?” before the write, which would race with a second request and tell strangers which values exist (the rules page tells why). Where the store has unique indexes (MongoDB, PostgreSQL, MySQL, Oracle, the memory store) an index keeps it, made by the schema (at start in development and test, by `leyyo run entity.schema` in a deploy step elsewhere): it must exist before the service writes, since a store takes duplicates while the index is missing; elsewhere (Couchbase, Firestore, DynamoDB, Cosmos DB, SQL Server) a key document per value, in the transaction of the write. `findBy` and `getBy` read by such a field, and `@Unique({ isCode: true })` lets a caller send the code instead of the id in a relation.',
    examples: [
      {
        id: 'entity-unique',
        title: 'One frame number per bike, and the scanner that reads by it',
        source: 'entity-mono/docs/use-cases.md (entity-u51)',
        intro:
          'An import created two bikes with the same frame number, and the insurer asked which one was real. The frame number is unique in its branch now, and since mechanics scan frame numbers, a bike is read by it too.',
        kind: 'run',
        logs: false,
        code: `// src/fleet/bike.entity.ts
import { defineNamespace, Field } from '@leyyo/core';
import { Entity, entitySchema, Repo, Unique, UniqueConflictError } from '@leyyo/entity';
${HARNESS}

const FQN = defineNamespace('velo.fleet');

@Entity(FQN, { isolation: ['tenant'] })
class Bike {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  @Unique({ isCode: true })
  frameNo!: string; // a code: callers may send it instead of the id
}

class BikeRepo extends Repo<Bike> {
  constructor() {
    super(Bike, { collection: 'bikes' });
  }
}

${SETUP}
const bikes = new BikeRepo();
await entitySchema.apply(); // what the deploy step does: the unique index of frameNo, before any write
await bikes.insert({ frameNo: 'VX-1042' });

try {
  await bikes.insert({ frameNo: 'VX-1042' }); // the import, again
} catch (e) {
  if (e instanceof UniqueConflictError) out('error.params', e.params); // a 409 naming the field
}

const scanned = await bikes.findBy('frameNo', 'VX-1042'); // the workshop's scanner
out('scanned?.frameNo', scanned?.frameNo);`,
      },
    ],
    nest: 'A unique index and a catch of the driver’s error code per database (`23505`, `11000`, `ER_DUP_ENTRY`), turned into an answer by hand; a form that must say “taken” under its field usually gets an async class-validator constraint that queries the repository first (`useContainer(...)`, nest#528), which races and tells strangers which values exist.',
  },
  {
    id: 'hooks',
    level: 'scale',
    label: 'Checks that need a fetch: every field error in one 422',
    summary:
      "Some checks need more than the value: only the coupon service knows whether a code is valid, only the stock knows whether five helmets are left. They run in the repository’s `beforeInsert(doc, ctx)` and `beforeUpdate(next, current, ctx)`, protected methods a repository overrides (two of the lifecycle hooks, below; `ctx` is a `RecordWriteHookContext`), and instead of throwing one error they add one per wrong field to `ctx.issues` (`FieldIssues`): `ctx.issues.add('$.couponCode', new InvalidCouponError({ code }))` (a JSON path, or a field name taken as `$.name`). The repository throws them all as one `ValidationError` (422), together with the errors of the input pipeline (a wrong type, a broken rule), before the store is touched; the body is the input pipeline’s 422, one item per error with its `path` in its params, so a form puts each message under its field. The validation now runs before the hook and does not throw at once: a field it refused is left out of the record the hook sees, and `ctx.issues.has(path)` tells the hook to skip it, so a hook never reads a value of a wrong type. One error class per kind of problem, with the values it needs in its params; the repository adds `path`, so the same class serves every field. A hook may still throw to refuse the whole write. Why in the repository and not in an async validator: the hook is the one place of a write’s checks whoever calls the repository (a route, a job, an event handler), and the fetch runs once per write, not once per field per request. It lives in the base repository, so it works on every store (entity 2.0.46, entity-u618). A path that is empty or starts with `$` but not with `$.` or `$[` is the developer error `leyyo.entity.issues.invalid-path`.",
    examples: [
      {
        id: 'entity-hooks',
        title: 'The order form that learned of its mistakes one at a time',
        source: 'entity-mono/docs/use-cases.md (entity-u618)',
        intro:
          'A rider typed a coupon that had expired and asked for six helmets when five were left. The form used to say “coupon not valid”, then, after a fix and a second try, “only 5 left”. Now both come back in one answer, next to the quantity the pipeline refused itself. `coupons` and `stock` stand for the calls to the other services.',
        kind: 'run',
        logs: false,
        code: `// src/shop/order.entity.ts
import { defineNamespace, ErrorDef, Field, UnprocessableContentError, ValidationError } from '@leyyo/core';
import { Entity, Repo, type RecordWriteHookContext } from '@leyyo/entity';
${HARNESS}

const FQN = defineNamespace('velo.shop');

// The messages are the default texts; errorI18n answers them in the caller's language (see /error-classes/)
@ErrorDef(FQN, { message: 'The coupon {{code}} is not valid' })
class InvalidCouponError extends UnprocessableContentError {}
@ErrorDef(FQN, { message: 'Only {{stock}} left' })
class OutOfStockError extends UnprocessableContentError {}

@Entity(FQN, { isolation: ['tenant'] })
class Order {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText | undefined')
  couponCode?: string;

  @Field('leyyo.core.Integer')
  helmets!: number;

  @Field('leyyo.core.Integer')
  bikes!: number;
}

const coupons = { isValid: async (code: string) => code === 'WELCOME' }; // hide
const stock = { helmetsLeft: async () => 5 }; // hide

// src/shop/order.repo.ts
class OrderRepo extends Repo<Order> {
  constructor() {
    super(Order, { collection: 'orders' });
  }

  // the checks only other services can answer: one error per field, not one throw
  protected override async beforeInsert(order: Order, ctx: RecordWriteHookContext): Promise<void> {
    if (order.couponCode !== undefined && !(await coupons.isValid(order.couponCode))) {
      ctx.issues.add('$.couponCode', new InvalidCouponError({ code: order.couponCode }));
    }
    const left = await stock.helmetsLeft();
    if (order.helmets > left) ctx.issues.add('helmets', new OutOfStockError({ stock: left }));
  }
}

${SETUP}
const orders = new OrderRepo();

// POST /orders, as the rider filled the form ('two' is not a number: the pipeline refuses it)
try {
  await orders.insert({ couponCode: 'SPRING24', helmets: 6, bikes: 'two' as unknown as number });
} catch (e) {
  const refused = e as ValidationError; // one 422
  const fields = refused.items.map((item) => ({ path: item.params['path'], message: item.message }));
  out('fields', fields);
}`,
      },
    ],
    nest: 'Such checks live in a service by hand and throw one exception; async constraints of class-validator run per value, need `useContainer` for their dependencies (nest#528), and their errors are not joined with a check written in the service.',
  },
  {
    id: 'lifecycle-hooks',
    level: 'scale',
    label: 'Code around a record’s life',
    summary:
      "Eight hooks run around a record’s life (`RecordHooks<T>`): `beforeInsert`, `afterInsert`, `beforeUpdate`, `afterUpdate`, `beforeTrash`, `afterTrash`, `beforeRemove` and `afterRemove` (`beforeRecover` and `afterRecover` left with recovery in entity 2.0.130). They are written in two places, and both run, the repository first: on the repository, as protected methods of the same names, and in an observer class, `@EntityObserver(Order)`, which the container makes once, so it injects services and needs no `@Injectable`; several observers of one entity run in the order they were defined. The entity class itself holds no hooks: a record is a plain object, not an instance of its class, so a method there would have no record as `this` and no services.\n\n**`before*` hooks** run inside the write and may refuse it: an error they throw reaches the caller as it is, and nothing is written (no record, no event, no work of `alongside`). `beforeInsert(record, ctx)` and `beforeUpdate(next, current, ctx)` run after the derived fields and before every check, so a change they make is what is validated and stored; `ctx.fields` names the fields the write sets and `ctx.issues` takes one error per wrong field (above). `beforeTrash` and `beforeRemove` run in the store’s transaction on the record read there, after the query filter, the state and the revision were checked; they get a copy. `ctx.alongside((tx) => ...)` adds work to the write’s transaction, which commits or rolls back with the record. A write that is tried again runs its `before*` hooks again, so they hold no outside work that must happen once.\n\n**`after*` hooks** run once the write is committed and the cache is cleared, so they never see a write that rolled back. An error there is logged (`an after hook of a record failed; the write stays`) and never fails the write; the other hooks still run. `afterUpdate` is not called for an update that changed no stored value. An after hook runs in the process of the write and is lost with it: work that must not be lost (a mail, a call to another service) listens to the lifecycle events of the entity, which the outbox delivers at least once (it declares itself their reader, below), or writes its own record with `ctx.alongside`.\n\n**Which writes run them.** `insert` and the `upsert` of a new record run the insert hooks; `update`, `replace`, `change`, `merge` and the `upsert` of a record that is there run the update hooks; `trash` and `remove` run theirs, and so does each record of a cascade (`onDelete: 'cascade'`) or of `purgeTrash`, with `ctx.isSystem` true, so a hook that guards callers checks it; a hook that refuses there fails the job, which the worker tries again. `ctx.trashId` names the trash of a `trash` and of the `remove` of a trashed record. The repository’s own upkeep runs no hook: `setInternal`, ref refreshes, owner marks, rollups, exchange fills, schema upgrades and `encryptStored` change no field of the record’s own, and a hook could not refuse them without leaving the data stale; they still leave their `record-updated` event (`isSystem: true`) when something reads it.",
    examples: [
      {
        id: 'entity-lifecycle-hooks',
        title: 'A shipped order nobody may delete, and a board that follows the status',
        intro:
          'Support deleted an order that was already on the van, and the dispatch board showed stale statuses until someone reloaded it. Both rules now sit next to the order, in an observer: the delete of a shipped order is refused before anything is written, and the board is told after a status really changed. `board` stands for the dispatch board’s client.',
        kind: 'run',
        logs: false,
        code: `// src/shop/order.entity.ts
import { ConflictError, defineNamespace, ErrorDef, Field } from '@leyyo/core';
import { Entity, EntityObserver, Repo, type RecordBeforeHookContext, type RecordHooks } from '@leyyo/entity';
${HARNESS}

const FQN = defineNamespace('velo.shop');

@ErrorDef(FQN, { message: 'A shipped order stays' })
class OrderShippedError extends ConflictError {}

@Entity(FQN, { isolation: ['tenant'] })
class Order {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  status!: string;
}

class OrderRepo extends Repo<Order> {
  constructor() {
    super(Order, { collection: 'orders' });
  }
}

const board = { refreshed: [] as string[] }; // hide

// src/shop/order.observer.ts
@EntityObserver(Order)
class OrderObserver implements RecordHooks<Order> {
  beforeTrash(order: Order, ctx: RecordBeforeHookContext): void {
    // a cascade or the purge (ctx.isSystem) is not a caller's delete
    if (order.status === 'shipped' && !ctx.isSystem) throw new OrderShippedError({ id: order.id });
  }

  afterUpdate(next: Order, current: Order): void {
    if (next.status !== current.status) board.refreshed.push(\`\${current.status} -> \${next.status}\`);
  }
}

${SETUP}
const orders = new OrderRepo();
const order = await orders.insert({ status: 'paid' });

await orders.update(order.id, { status: 'shipped' }); // PATCH /orders/:id
await orders.update(order.id, { status: 'shipped' }); // the same value again: nothing changed, no hook
out('the board heard', board.refreshed);

try {
  await orders.trash(order.id); // DELETE /orders/:id
} catch (e) {
  out('refused', { name: (e as Error).name, message: (e as Error).message });
}
out('still there', (await orders.find(order.id))?.status);`,
      },
    ],
    nest: 'TypeORM subscribers and `@BeforeInsert`-style listeners on the entity class, which get no injected services without extra wiring and run inside the ORM’s flush; Mongoose middleware per schema; nothing that tells an after-commit hook from one inside the transaction.',
  },
  {
    id: 'transactions',
    level: 'scale',
    label: 'Several records or none, and one patch for every record of a filter',
    summary:
      "A write of a record with unique key documents or outbox events is a transaction of its own (the record, its unique keys, its events); a write that is its record alone is one insert, or one replace under the CAS it was read with. `repositories.transaction(work, { store })` puts the writes of several records into one. It runs on one record store (`{ store: 'reports' }`, else `main`): every write a repository of that store makes inside the work joins it, through `tx.of(Entity)` or the repository itself, and the work’s value is returned. All or none: an error the work throws rolls back every write with its unique keys and its outbox events, so no lifecycle event, and no history entry made of one, leaves for a write that did not stay; events leave only after the commit, as always, since the relay reads the outbox. The `after*` hooks and the cache work of the writes run once the transaction committed, in the order of the writes, and never after a rollback. Inside the work a repository of the store reads a record by its id through the transaction (`get`, `find`, `getMany`, the target of a relation), past the cache, so a record written there is read as written and an order and its lines go in together; lists, reports, searches and reads by a unique value see only what is committed. A write the store refused inside the transaction (a taken id or unique value, a record changed meanwhile) ends it: it rolls back with that error, also when the work caught it. A write refused before it wrote (`RecordNotFoundError`, a `ValidationError`) may be caught, and the work goes on. A repository of another store cannot join (`leyyo.entity.transaction.other-store`, and everything rolls back); a store whose driver has no transactions is refused before the work runs (`leyyo.entity.transaction.no-transactions`), and a write that joins after the work ended, not awaited there, with `leyyo.entity.transaction.ended`. A transaction inside another one joins it; there are no savepoints. A store may run the work again after a transient conflict, as it does for a single write, so the work does nothing outside the store that cannot be done twice. Why one store: the events of a write go to the outbox of the same store, and the stores have no two-phase commit. `repo.updateMany(filter, patch, options)` is a bulk job: it changes the fields of `patch` in every live record a list filter matches (checked as `list` checks it), each with a full `update` of its own, so each record gets its rules, hooks, a new revision and its own `{entity}.record-updated` when something reads it, and the search and the caches follow every one; it returns how many records were updated. The filter needs a search text or a condition (`leyyo.entity.update-many.no-filter`), so no call changes every record by accident. The ids are read first (`batchSize` at a time, 500 by default), then written one by one: a record that leaves the filter by its own change is written once, one gone or out of reach meanwhile is skipped; `pauseMs` and `signal` work as in the other bulk jobs (`BulkOptions`). On its own it is not atomic: an error ends the job and what was written before stays. Inside `repositories.transaction` every update joins it, all or none, the events too; keep such a set small, as the transaction stays open while it runs.",
    examples: [
      {
        id: 'entity-transactions',
        title: 'An order and its lines go in together, or not at all',
        intro:
          'The shop wrote an order, then its lines one by one; when a line failed, the order stayed without it and the warehouse packed half a parcel. Now the order and its lines are one transaction: the second line asks for a bike that is not sold anymore, and nothing of the order stays.',
        kind: 'run',
        logs: false,
        code: `// src/shop/order.entity.ts
import { defineNamespace, Field } from '@leyyo/core';
import { Entity, Repo, repositories } from '@leyyo/entity';
${HARNESS}

const FQN = defineNamespace('velo.shop');

@Entity(FQN)
class Order {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  customer!: string;
}

@Entity(FQN)
class OrderLine {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  orderId!: string;

  @Field('leyyo.core.PlainText')
  sku!: string;
}

class OrderRepo extends Repo<Order> {
  constructor() {
    super(Order, { collection: 'orders' });
  }
}

class OrderLineRepo extends Repo<OrderLine> {
  constructor() {
    super(OrderLine, { collection: 'order_lines' });
  }
}

${SETUP}
const orders = new OrderRepo();
const lines = new OrderLineRepo();
const soldOut = new Set(['city-7']);

// src/shop/checkout.ts
try {
  await repositories.transaction(async () => {
    const order = await orders.insert({ customer: 'c-1' });
    for (const sku of ['city-3', 'city-7']) {
      if (soldOut.has(sku)) throw new Error(\`\${sku} is not sold anymore\`);
      await lines.insert({ orderId: order.id, sku });
    }
  });
} catch (e) {
  out('refused', (e as Error).message);
}
out('orders', (await orders.list({})).items.length);
out('lines', (await lines.list({})).items.length);`,
      },
      {
        id: 'entity-update-many',
        title: 'Ten percent on every city bike, each bike with its own event',
        intro:
          'The fleet team gives ten percent on the city bikes. The service used to page through the bikes and call `update` in a loop of its own; `updateMany` is that loop, with a filter it requires, and every bike still gets its revision and its `record-updated`.',
        kind: 'run',
        logs: false,
        code: `// src/fleet/bike.entity.ts
import { defineNamespace, Field } from '@leyyo/core';
import { Entity, Filterable, Repo } from '@leyyo/entity';
${HARNESS}

const FQN = defineNamespace('velo.fleet');

@Entity(FQN)
class Bike {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  @Filterable()
  category!: string;

  @Field('leyyo.core.Integer')
  discount!: number;
}

class BikeRepo extends Repo<Bike> {
  constructor() {
    super(Bike, { collection: 'bikes' });
  }
}

${SETUP}
const bikes = new BikeRepo();
for (const category of ['city', 'city', 'cargo']) await bikes.insert({ category, discount: 0 }); // hide

// src/fleet/discounts.ts
const count = await bikes.updateMany(
  { where: [{ name: 'category', op: 'eq', values: ['city'] }] },
  { discount: 10 },
);
out('updated', count);`,
      },
    ],
    nest: '`dataSource.transaction(async (manager) => ...)` of TypeORM rolls the writes back, but an audit package that writes on a connection of its own still keeps an entry of the first; `repository.update(criteria, patch)` is one statement, fast, but no subscriber sees the rows, so no audit entry and no event per record.',
  },
  {
    id: 'events',
    level: 'scale',
    label: 'Lifecycle events, for whoever reads them',
    summary:
      "A write leaves an event in the outbox, in the transaction of the write, on a topic of its entity (`entityNames.eventTopic(fqn, event)`), only when something reads it: `{entity}.record-created`, `.record-updated` (with the fields that changed), `.record-trashed` and `.record-removed`. Without a reader a write is its record alone: no outbox document, nothing compared or copied for one, no transaction opened for one, and no outbox collection in the schema. A call event or a hook’s notification (`ctx.notify`) is not known to the schema step: the outbox collection is made for an attached relay. On a store that makes nothing by itself (a SQL database) a call that brings one without that collection is refused before it writes, with the developer error `leyyo.entity.outbox.no-collection`, which names the event, the store and whether a relay is attached; a table is never made by a write. Until entity 2.0.129 (2026-12-23) every write of every entity left its event.\n\n**Who reads.** leyyo’s own readers are found by themselves, from what is declared and attached in the process: a relation to the entity with `onDelete: 'mark'` or `'cascade'` (and a polymorphic parent that may name it) and a feed (`@Search` fields with a hook that takes documents, the ClickHouse mirror) turn on `record-trashed` and `record-removed`; a stored rollup turns on all four events of the entity it counts. Every other reader is declared with `entities.hook({ lifecycle: { events?, hasValues? } }, { models? })`: a consumer of the broker, a handler of the relay, a history consumer, and a reader in another service (an owner that cascades there, a stored rollup there), which the writing service cannot know, so the writing service declares it. `events` names the events (all four when missing), `models` the entities (every entity when missing); needs add up. A package of leyyo declares its own with `entities.$leyyo.needLifecycle(fqn, need)`, which returns what drops the need. A transport attached to the entity hooks and an attached `EntityOutbox` declare nothing: an outbox relay alone is not a reader. `repo.hasLifecycle(event)` says whether an event is written now. A reader attached while the application runs gets the events from then on; the writes made before left none, and a history that starts late first sees an older record as a `record-updated` at its current revision. On a store that makes no collection by itself (the SQL stores) run the schema step again when the first reader appears.\n\n**The values.** Only for a reader that keeps a history (`hasValues: true`) do `record-created` and `record-updated` carry the values of every declared field, all but those marked `@IgnoreHistory()` (since 2.0.153; `@InHistory` is gone) and the `@Secret` ones, which go only masked (`@MaskHistory()`) or kept with a reason (`@KeepHistory({ reason })`, since 2.0.155) (`{ status: { before: 'open', after: 'in-progress' } }`), and `record-trashed` and `record-removed` those the record held when it went, each as `before`. Without such a reader no value is copied or protected and the events carry none.\n\n**What it costs.** Measured on 2026-12-23 over 1 000 writes one after the other on PostgreSQL (the local container): without a reader a create is 1 statement (0.26 s for the thousand), an update 2 (0.54 s), a remove 4 in its transaction (0.79 s); with a reader that keeps a history, which is what every write did before, 4 (0.82 s), 6 (1.14 s) and 5 (0.90 s), and 3 000 outbox documents.\n\n**The relay.** The relay of `@leyyo/outbox` sends them to a broker, or to handlers in the process (`EntityOutbox.create().configure({ broker: 'main' } | { handlers: [...] }).attach()` from the subpath `@leyyo/entity/outbox`), oldest first, each claimed so two pods never send one at once; a caller adds events of its own to a write (`events`), in the same transaction. A record is never saved without its event, and an event never goes out for a write that was rolled back. An event keeps the correlation id of the call that wrote it (`correlationId` of its outbox row, missing for a write outside a call), and the relay sends it in a context of that id, so the history and the other services see the request that made the change; on a broker it also carries its own id in the `event-id` header (`EVENT_ID_HEADER`), so a consumer can drop a second copy by the event itself. A handler in the process gets the same id as the third argument of `handle(topic, data, meta)` (`OutboxEventMeta`, `meta.eventId`), the same at every try of the event; one that needs no id declares `handle(topic, data)`. A delete or ref event that misses a value of its entity’s isolation is skipped by `EntityWorker` with a warning (`an event without the isolation of its entity is skipped`): its jobs would otherwise reach the owners of every tenant.\n\n**An area’s own records, with the write.** An area writes its own records with the record, all or none, through `alongside`: work of the caller run in the write’s transaction, after the record and its events. It joins with a `RecordCollection` of the same record store: `orders.insert(order, { alongside: (tx) => jobs.join(tx).insertIfAbsent(key, job) })`, the same for `update`, `replace` and `upsert`. It runs again with each try of an unconditional `update`, and also when the change leaves the record as it is.",
    examples: [
      {
        id: 'entity-events',
        title: 'Everything that happened to a bike, told to whoever listens',
        intro:
          'The maintenance team wanted to know when a bike goes from `ready` to `rented`, without the fleet code calling them. The fleet service declares them as a reader of `Bike` that keeps the values; from then on every write of a bike leaves its event in the outbox, in the same transaction, so none is lost and none is sent for a write that was rolled back. Here there is no broker: a handler of the outbox gets them, in the order they were written; a service runs the relay in the background, the page drains it once.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field } from '@leyyo/core';
import { entities, Entity, IgnoreHistory, Repo } from '@leyyo/entity';
import { EntityOutbox } from '@leyyo/entity/outbox';
import { drainOutbox } from '@leyyo/entity/testing'; // hide
${HARNESS}

const FQN = defineNamespace('velo.fleet');

@Entity(FQN, { isolation: ['tenant'] })
class Bike {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  @IgnoreHistory() // named when it changes, its values kept out
  frameNo!: string;

  @Field('leyyo.core.PlainText')
  status!: string; // its before and after travel with the event
}

class BikeRepo extends Repo<Bike> {
  constructor() {
    super(Bike, { collection: 'bikes' });
  }
}

${SETUP}
// src/main.ts: maintenance reads the events of the bikes, with the values
entities.hook({ lifecycle: { hasValues: true } }, { models: [Bike] });

const bikes = new BikeRepo();
const bike = await bikes.insert({ frameNo: 'VX-1042', status: 'ready' });
await bikes.update(bike.id, { status: 'rented' });
await bikes.trash(bike.id);

// src/maintenance/bike-events.handler.ts
const outbox = EntityOutbox.create()
  .configure({
    handlers: [
      {
        handle: async (topic, data) => {
          const { fields, values } = data as { fields?: string[]; values?: Record<string, unknown> };
          out('event', { topic, fields, values });
        },
      },
    ],
  })
  .attach();
await drainOutbox(outbox); // hide`,
      },
      {
        id: 'entity-event-correlation',
        title: 'From billing’s log line back to the request that rented the bike',
        intro:
          'Billing’s consumer logged an error for a new rental, and on-call wanted the request that made it. Billing is another service, so the rentals service declares it as the reader of `record-created`. The event keeps the correlation id of the write (`req-42` here), and the relay sends it in a context of that id, later, outside any call. The memory broker stands for Kafka.',
        kind: 'run',
        logs: false,
        code: `import { asl, defineNamespace, Field } from '@leyyo/core';
import { BrokerHost, brokers } from '@leyyo/broker';
import { BrokerMemory } from '@leyyo/broker/testing'; // hide
import { entities, Entity, Repo } from '@leyyo/entity';
import { EntityOutbox } from '@leyyo/entity/outbox'; // hide
import { drainOutbox } from '@leyyo/entity/testing'; // hide
import { testKit } from '@leyyo/test'; // hide
${HARNESS}

const FQN = defineNamespace('velo.rentals');

@Entity(FQN, { isolation: ['tenant'] })
class Rental {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  bikeId!: string;
}

class RentalRepo extends Repo<Rental> {
  constructor() {
    super(Rental, { collection: 'rentals' });
  }
}

${SETUP}
// hide-start
const app = await testKit.app({
  classes: [BrokerHost],
  config: { DEPLOY_ENV: 'development' },
  setup: () => {
    BrokerMemory.configure({}).attach();
  },
});
// hide-end
// rentals service, src/main.ts: billing reads the rentals that were created
entities.hook({ lifecycle: { events: ['record-created'] } }, { models: [Rental] });

const rentals = new RentalRepo();

let isHeard = false; // hide
// billing service, src/billing/rental-created.consumer.ts
await brokers.get('main').subscribe({
  topics: 'velo.rentals.rental.record-created',
  purpose: 'billing',
  handler: async () => {
    out('correlationId', asl.correlationId);
    isHeard = true; // hide
  },
});

// POST /rentals, in the request req-42
await asl.run('http', () => {
  asl.setCorrelationId('req-42'); // hide
  return rentals.insert({ bikeId: 'b-17' });
});
await drainOutbox(EntityOutbox.create().configure({ broker: 'main' }).attach()); // hide
for (let i = 0; i < 200 && !isHeard; i++) await new Promise((resolve) => setTimeout(resolve, 5)); // hide
await app.stop(); // hide`,
      },
    ],
    nest: 'An event published after the save, lost when the process dies in between, or published for a transaction that was rolled back; an outbox table and its relay written per project.',
  },
  {
    id: 'stores',
    level: 'scale',
    label: 'Where the records live',
    summary:
      "A record is a JSON document, kept by a record store of `@leyyo/record`: `@leyyo/record-mongodb`, `-couchbase`, `-firestore`, `-dynamodb`, `-cosmos` on the document stores of `@leyyo/document`, and `-postgres`, `-mysql`, `-mssql`, `-oracle` on `@leyyo/sql`, as a `(key, value, cas)` table per collection. Flat typed tables are not the entity’s: for them, write the SQL. The stores are an area of their own, shared with every feature that keeps records without being an entity (locks, jobs, sessions): attaching a store, its drivers, its health check and its connection scope are on the records page.\n\n**At the start.** `EntityRepoHost` checks the repositories first (an entity with `@Encrypted` fields needs data protection set up, one with `@FileRelation` fields the file hooks they name), then `RecordStoreHost` of `@leyyo/record` opens the stores; both join the application when their package is imported.\n\n**One shape on every store.** Why documents even on SQL: one shape of record on every store keeps the repositories the same everywhere, and nothing needs typed columns per field, since the entity’s records are not read by BI tools (a reporting replica, ClickHouse, is fed from the outbox); the cost is that ad-hoc SQL over the tables reads JSON. A new field needs no `ALTER TABLE`: older records simply lack it, fields the model does not know are kept as they are on read (`preserve`, the default), and a change of shape is a schema version, upgraded on read and then in the background (below).\n\n**Making the schema.** Collections, primary keys and indexes are never made on connect. `entitySchema.apply()` makes what the repositories need, unless it exists (`leyyo run entity.schema`, with `--dry-run` to print the plan), and `EntitySchemaHost` runs it at bootstrap, after the stores open and before the servers listen, when `ENTITY_SCHEMA_ON_START` (`EntitySchemaConfig`) says so. Unset, `SCHEMA_ON_START` of the core decides for every package’s schema step; with both unset it is on when the environment is a stated `development` or `test` (`deployment.environment` of the core: `DEPLOY_ENV`, else `NODE_ENV`; a process that states neither counts as production and makes no schema at start, `npm run dev` of `leyyo new` states `DEPLOY_ENV=development`, and a Kubernetes pod with neither fails its start, `leyyo.core.environment.unset`), so a developer never runs the task by hand, and off in `staging` and `production`: there a deploy step runs `leyyo run core.schema` (a Kubernetes Job or an init container), the one step that makes the schema of every package (`entity` is its step, `delayed` another; `--step entity` runs only this one, `leyyo run entity.schema` still does the same), before the new version writes, since pods would race to build the same index, a large index would hold the start, a unique index that existing records break would stop it, and the application’s database user should not change the schema. `true` makes it at start anywhere, `false` never; a `leyyo run` of any task skips it. A record store attached, or a repository made, in a later bootstrap hook or a ready hook gets its schema in a late pass of the same start (at `ready` and at `verify`, only what no pass before made), and a repository whose store is still not attached at `verify` stops the start (`leyyo.record.store.not-found`); one that comes while the application runs gets no schema, and its first use logs `leyyo.entity.schema.late.source`, whose fix is `await entitySchema.apply({ stores: ['archive'], onlyNew: true })`. A run of `leyyo run entity.schema` applies the plan right after the stores opened, then makes only what a later bootstrap hook attached.\n\n**Routes, fields and rules.** `@leyyo/entity-http` serves the standard routes of an entity from one declaration, `@leyyo/entity-graphql` its GraphQL fields, `@leyyo/security-entity` the record rules of `@leyyo/security`.",
    examples: [
      {
        id: 'entity-stores',
        title: 'Moving the fleet from the memory store to PostgreSQL',
        intro:
          'The fleet ran its tests on the memory store; production runs on PostgreSQL. Only `main.ts` changes: the record store sits on the service’s SQL connection, and the repositories stay as they are.',
        kind: 'code',
        result:
          'the same repositories, their records in a `(key, value jsonb, cas)` table per collection of PostgreSQL',
        code: `// src/main.ts
import { SQL_POSTGRES_CONFIG, SqlPostgres } from '@leyyo/sql-postgres';
import { PostgresRecordStore } from '@leyyo/record-postgres';
import { CACHE_REDIS_CONFIG, CacheRedis } from '@leyyo/cache-redis';

SqlPostgres.create().configure(SQL_POSTGRES_CONFIG).attach();      // SQL_POSTGRES_HOST, ...
PostgresRecordStore.create().database('main').attach();             // the record store "main" on it
CacheRedis.create().configure(CACHE_REDIS_CONFIG).attach();        // the cache of the repositories

// development and test: the schema is made at start (ENTITY_SCHEMA_ON_START unset)
// staging and production, once per deploy, before the new version writes:
//   leyyo run core.schema --dry-run
//   leyyo run core.schema`,
      },
      {
        id: 'entity-schema-on-start',
        title: 'Who makes the tables and indexes, on a laptop and in production',
        intro:
          'On a laptop nobody should have to run a task before `npm start`; in production no pod should change the schema while ten others start. `DEPLOY_ENV` and `ENTITY_SCHEMA_ON_START` decide whether `EntitySchemaHost` runs `entitySchema.apply()` at bootstrap.',
        kind: 'code',
        result:
          '`development`, `test`: made at start; `staging`, `production`: not (the deploy step runs the task); `production` with `ENTITY_SCHEMA_ON_START=true`: made at start; `development` with `ENTITY_SCHEMA_ON_START=false`: not',
        code: `# .env of a developer machine (npm run dev of leyyo new sets it): the schema is made at start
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
    level: 'scale',
    label: 'Schema versions',
    summary:
      'An entity whose shape changes raises its `schema` and gives the step that turns a record of the previous version into the new one. A read upgrades an old record on the fly; the next write stores the new shape. Queries and indexes read what is stored, so after a deploy `EntityWorker` finds the entities with older records and upgrades them in the background, each record under its CAS, its revision raised and its cache cleared. A pod never writes a version higher than its own, so a rolling deploy never turns a record back.',
    examples: [
      {
        id: 'entity-schema',
        title: 'The brand of a bike becomes a relation, without a migration window',
        intro:
          'The first bikes stored their brand as a text, `brandId`. Version 2 makes it a relation, `{ id }`, and the service deploys without stopping: a read upgrades an old record on the fly, and the worker upgrades the rest in the background.',
        kind: 'code',
        result:
          'a stored `{ brandId: "corvelli" }` is read as `{ brand: { id: "corvelli" }, _schema: 2 }`; EntityWorker upgrades the stored records after the deploy',
        code: `// src/fleet/bike.entity.ts
const FQN = defineNamespace('velo.fleet');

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
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('object')
  @Relation(() => Brand)
  brand!: { id: string };
}

// main.ts: the worker upgrades what is stored, one pod per entity
entityLoops.add(new EntityWorker());`,
      },
    ],
    nest: 'A migration per change, run before the deploy, with the old pods still writing the old shape while it runs.',
  },
  {
    id: 'workers',
    level: 'scale',
    label: 'The loops of a service',
    summary:
      "Some work of the entities runs in the background: the relay of `@leyyo/outbox` sends the outbox, `EntityWorker` keeps `current` refs current and cascades a trash (`onDelete`), `EntitySearchFeeder` feeds the search engine, `EntityLookupListener` clears the lookup caches of every pod when a lookup changes. `entityLoops.add(...)` hands the worker, the feeder or the lookup listener to the lifecycle: started when the application is ready, in the order added, and stopped when it drains, the last added first. The relay is set up from the subpath `@leyyo/entity/outbox`, `EntityOutbox.create().configure({ broker: 'main' }).attach()` (the outbox `main`), and started by `OutboxHost` of `@leyyo/outbox`. With a broker the worker and the feeder take their events through the hub, one pod per event; without one they are handlers of the outbox (`EntityOutbox.create().configure({ handlers: [feeder, worker] }).attach()`). Lookups are read once per target and kept 5 minutes per pod (`RelationSettings`), or shared through a cache connection. The waits of the loops (the worker’s between two trash purges) run on `backgroundWork` of `@leyyo/core`: timers that never keep a Node.js process alive, and on an edge runtime waits that are due at the next call or tick (`backgroundWork.runDue`; the work after the answer page). Without a loop of its own, a platform cron runs the trash purge (and the relay through `outboxes.get('main').tick(deadline)` of `@leyyo/outbox`): `EntityLoopHost` adds the round `leyyo.entity.loops` to `scheduledRounds` of `@leyyo/core` at bootstrap (and removes it at shutdown), so every `scheduledRounds.run({ at, cron, deadline, waitUntil })` (a Workers `scheduled` handler, a Kubernetes CronJob; the scheduled entry point page) calls `entityLoops.tick(deadline)`. It runs `tick(deadline)` of every loop added, in the order added, each after the one before; no loop is ticked once `deadline` passed, and a failed tick is logged (`an entity loop failed its tick`) while the others still run. A loop that runs its own loop (started) does nothing at a tick, so one process never does the work twice. `tick` is required on `EntityLoop`, also on a loop of the application, so no loop can be left out of the ticks unseen: the feeder, the lookup listener and the text listener only take the events handed to them, so their `tick` resolves at once. Under `isolateBackgroundWorkHost` of `@leyyo/core` (an edge or function host, where nothing may run between two calls) a started loop runs only through `tick`, never on a loop of its own, so a round never runs inside whatever call comes next, outside the deadline of a scheduled invocation: `entityLoops.isTickOnly` is `true`, `worker.start()` still needs its topics and asks for the upgrades but starts no purge loop and plans no wait, and the purge comes at the ticks. On Node.js nothing changes. `worker.tick(deadline)` purges expired trash (`purgeTrash`) when `TrashSettings.intervalMs` passed since the last tick that purged, starting no repository after the deadline and, since `@leyyo/entity` 2.0.157, ending inside one repository at the deadline too, between two records or pages, counting what it removed, while the next tick goes on, and does nothing with `purgesTrash: false`; with `encryptsStored: true` the worker also runs `repo.encryptStored()` of every repository once at its start, for the deploy that made a field `@Encrypted`; the bulk jobs of the events still come from the hub (`worker.start()`) or from the relay, as its handler.",
    examples: [
      {
        id: 'entity-workers',
        title: 'The background work of the fleet service, started and stopped with it',
        intro:
          'Three loops run beside the requests of the fleet service and join the lifecycle in one place. The outbox is set up next to them; `OutboxHost` of `@leyyo/outbox` starts its relay with the application and stops it at drain.',
        kind: 'code',
        result:
          'the loops are started in this order when the application is ready and stopped the other way round when it drains',
        code: `// src/main.ts
import { brokerHubTopics, brokers } from '@leyyo/broker';
import { hub } from '@leyyo/core';
import { EntityLookupListener, EntitySearchFeeder, EntityWorker, entityLoops } from '@leyyo/entity';
import { EntityOutbox } from '@leyyo/entity/outbox';

hub.useTopics(brokerHubTopics(brokers.get('main')));
entityLoops.add(new EntityWorker());
entityLoops.add(new EntitySearchFeeder());
entityLoops.add(new EntityLookupListener());
EntityOutbox.create().configure({ broker: 'main' }).attach(); // the outbox main; OutboxHost starts its relay

// assets/settings/default.json: lookups shared by the pods, a lookup change sent to every pod
// { "leyyo.entity.RelationSettings": { "sharedLookupCache": "lookups", "lookupEvents": true } }`,
      },
    ],
    nest: 'Cron jobs and consumers of your own for each of these, started and stopped by hand.',
  },
  {
    id: 'security',
    level: 'scale',
    label: 'What a caller may read and write',
    summary:
      'One query filter, set at startup by a security package (`queryFilters.use(...)`), restricts every call: lists add its conditions to their query (so `total` stays right), reads leave out a record that does not match, writes treat it as missing and refuse to place a record outside the caller’s reach (`RecordOutOfReachError`). The records a write relates are read through the filter too: a caller’s write reads every target it newly relates with the target’s filter, so a hidden one is `RelationNotFoundError` like a missing one, and a write never tells whether a record the caller cannot see exists (its id, its code, its name). A target the record already held is not read again, so a `replace` that sends the record back still passes; jobs and events without a token relate as the system, and a `@Remote` target is checked by its owner, which answers with its own rules. The record markers of `@leyyo/security` (`@Owner`, `@Parent`, `@Classification`, `@Boundary`) are guarded on writes: another value needs the permission `set-marker`. `@Encrypted()` stores a field encrypted by `@leyyo/protect`, bound to its entity, its field and its tenant. Values stored before a field became `@Encrypted` are not payloads, and a read never takes such a value as clear (the store would then decide what the record holds, unauthenticated): reads of those records fail until `await repo.encryptStored()` has protected them in place, in every isolation, trashed records included; it answers how many records changed, and `new EntityWorker({ encryptsStored: true })` runs it in the background in every pod that starts, for the deploy that adds the mark. The field rules of a security package hold for what a caller asks by, not only for what it gets: a condition, a sort, a report group, value or column on a field the caller may not see is `FilterFieldError`, the same error as a field that is not filterable, so a hidden field is not told from one that is not listed; and a search text (`query`) finds a record only by the fields the caller may see (the search section below). Otherwise a caller finds a hidden value by narrowing a filter, or by typing it into the search box. Jobs and events without a token read as the system. `repo.across()` reads across isolations only with the permission `<entity FQN>:across`, every call logged. `@leyyo/security-entity` brings the record rules of `@leyyo/security` as such a filter.',
    examples: [
      {
        id: 'entity-security',
        title: 'Customers whose IBAN is encrypted, read across branches by an auditor',
        intro:
          'Finance keeps customers’ IBANs, and the auditor reads them across both branches once a quarter. The field says it is encrypted and the auditor’s role holds one permission; the rest is the repository’s.',
        kind: 'code',
        result:
          'the store and the cache hold only the payload of the IBAN; `across` fails with `AcrossDeniedError` (403) without the permission, and logs every call it serves',
        code: `// src/billing/customer.entity.ts
const FQN = defineNamespace('velo.billing');

@Entity(FQN, { isolation: ['tenant'] })
class Customer {
  @Field('leyyo.core.PlainText')
  @Filterable()
  name!: string;

  @Field('leyyo.core.PlainText')
  @Encrypted()
  iban!: string;

  @Field('leyyo.core.PlainText')
  @Owner()
  owner!: string;
}

// src/main.ts
ProtectEntity.create().configure({ store: 'main' }).attach(); // @leyyo/protect, @leyyo/protect-entity

// src/audit/audit.service.ts: an auditor, with the permission velo.billing.Customer:across
const all = customers.across({ isolations: [{ tenant: 'velo-istanbul' }, { tenant: 'velo-kobenhavn' }] });
await all.list({ where: [{ name: 'name', op: 'starts', values: ['A'] }] });`,
      },
    ],
    nest: 'A tenant filter, an ownership check and column encryption written per repository; a query that forgets one leaks.',
  },
  {
    id: 'internal-fields',
    level: 'extend',
    label: 'Fields another package keeps: `setInternal`, `listInternal`, `queryFilters.without`',
    summary:
      "A package can keep a field of its own on the records of every entity, one that starts with `_` and that no caller sets or sees: the record ACL `_auth` of a security package, with the lineage of a record and its tokens. `repo.setInternal(id, name, value, { revision })` writes it (`undefined` removes it) and leaves everything else as it is; the revision moves on and the write leaves `{entity}.record-updated` like every write. With `revision` it writes only on the revision the package read, else `RevisionConflictError`, so a check and its write are one step. `repo.listInternal(where, window)` lists the live records by conditions on paths inside such a field (`_auth.lineage includes [parent]`), with `eq`, `in`, `includes`, `intersects`, `not-intersects`, `empty-array`, `null` and `undefined`, the isolation and the query filter of `list`, and its paging; a path outside an internal field, an own one (`_revision`, `_schema`, `_trashId`) or another operator is the developer error `leyyo.entity.invalid-internal-filter`. `list` refuses every `_` path, so a caller’s filter never reaches these fields. Both take the query filter of the call, but the package that keeps the field must sometimes see what the caller may not: a deny given on a folder passes to the records under it that the caller cannot read. `queryFilters.without(reason, work)` runs the reads and writes of `work` past the query filter, as the bulk jobs of the workers do: the isolation still applies, the use is logged (`info`, with the reason; a nested call logs once), and the filter is back when `work` ends. It is for such a package only, never around a caller’s request. A value such a package looks up often gets its index with `entitySchema.useInternalPaths(owner, paths)`, once per owner at startup, before the schema is made: each path (`_auth.owner`, or an `InternalPathIndex`, `{ path: '_auth.moving', when: true }`) gives every record collection an index, the isolation fields first, partial on `when` when it is given, so only the records in the rare state looked for are indexed (the SQL stores, MongoDB and Couchbase make partial indexes; the others index every record). A second call of one owner is `leyyo.entity.schema.internal-paths-set`, and a path outside an internal field (`name`, `_auth` itself, `_revision.x`) is `leyyo.entity.schema.not-internal`; the list fields such a package queries with `includes` or `intersects` take `useListPaths` instead.",
    examples: [
      {
        id: 'entity-internal-fields',
        title: 'A deny on Fleet reaches the folders under it, even the ones Emma can’t see',
        intro:
          'The document ACL keeps `_auth` on every folder: its place in the tree and its deny tokens. Emma may read only her own folders, so a list under Fleet shows her those. But when a deny is set on Fleet, the ACL must pass it to every folder under it, also Can’s; it does that past Emma’s filter, with a reason in the log.',
        kind: 'run',
        logs: false,
        code: `// packages/acl/src/folder-acl.ts
import { defineNamespace, Field } from '@leyyo/core';
import { Entity, Filterable, queryFilters, Repo } from '@leyyo/entity';
${HARNESS}

const FQN = defineNamespace('velo.docs');

@Entity(FQN, { isolation: ['tenant'] })
class Folder {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  @Filterable()
  name!: string;

  @Field('leyyo.core.PlainText')
  owner!: string;
  declare readonly _auth: { lineage: string[]; denyTokens: string[] }; // kept by the ACL; the _ keeps callers out
}

class FolderRepo extends Repo<Folder> {
  constructor() {
    super(Folder, { collection: 'folders', ids: 'given' });
  }
}

${SETUP}
const folders = new FolderRepo();
// hide-start
await folders.insert({ id: 'fleet', name: 'Fleet', owner: 'u-emma' });
await folders.insert({ id: 'repairs', name: 'Repairs', owner: 'u-can' });
await folders.insert({ id: 'invoices', name: 'Invoices', owner: 'u-emma' });
await folders.setInternal('repairs', '_auth', { lineage: ['fleet'], denyTokens: [] });
await folders.setInternal('invoices', '_auth', { lineage: ['fleet'], denyTokens: [] });
// hide-end

// Emma's record rules, as a security package sets them: only her own folders
queryFilters.use(() => [{ path: 'owner', op: 'eq', values: ['u-emma'] }]);
const underFleet = [{ path: '_auth.lineage', op: 'includes', values: ['fleet'] }] as const;

const visible = await folders.listInternal(underFleet);
out('visible', visible.items.map((folder) => folder.name));

const changed = await queryFilters.without('pass the deny of Fleet to its subtree', async () => {
  const page = await folders.listInternal(underFleet);
  for (const folder of page.items) {
    // only on the revision read: a check and its write are one step
    await folders.setInternal(folder.id, '_auth', { ...folder._auth, denyTokens: ['t-guest'] }, { revision: folder._revision });
  }
  return page.items.map((folder) => folder.name);
});
out('changed', changed);

const afterwards = await folders.listInternal(underFleet); // Emma's filter is back
out('afterwards', afterwards.items.map((folder) => folder.name));`,
      },
      {
        id: 'entity-internal-paths',
        title: 'An index for the few folders being moved',
        intro:
          'When a subtree moves, the ACL marks its folders `_auth.moving` and looks them up until the move is done: a handful among millions. A partial index holds only those; the owner token gets a plain one.',
        kind: 'run',
        logs: false,
        code: `// packages/acl/src/main.ts, once at startup, before the schema is made
import { defineNamespace, Field } from '@leyyo/core';
import { Entity, entitySchema, Repo } from '@leyyo/entity';
${HARNESS}

const FQN = defineNamespace('velo.docs');

@Entity(FQN, { isolation: ['tenant'] })
class Folder {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  name!: string;
}

class FolderRepo extends Repo<Folder> {
  constructor() {
    super(Folder, { collection: 'folders', ids: 'given' });
  }
}

${SETUP}
new FolderRepo(); // hide

entitySchema.useInternalPaths('velo.acl', [{ path: '_auth.moving', when: true }, '_auth.owner']);

// What leyyo run entity.schema --dry-run would print for the folders
const folders = entitySchema.plan().find((collection) => collection.collection === 'folders');
out('indexes', folders?.indexes);`,
      },
    ],
    nest: 'A raw query beside the repository that skips its own tenant and ownership checks, written per table; nothing logs that it ran.',
  },
  {
    id: 'parts',
    level: 'extend',
    principles: ['solid-o', 'separation-of-concerns'],
    label: 'Typed fields another package adds: `@EntityPart`',
    summary:
      'A package adds typed fields to an entity it does not own with `@EntityPart` (since `@leyyo/entity` 2.0.156): a class with field decorators, put under a path of the entity, while the entity’s code does not change. The entity may declare the property’s type (`extensions?: Extensions`), without decorators.\n\n**Names.** A field is named by its path everywhere: `extensions.doorEng.widthCm` in a filter, a sort, `fields`, a report, an index and an error. `from` and `with` name fields of the part, and the `compute` of `@Derived` gets the part, not the record.\n\n**Decorators.** `@Relation`, `@Enum`, `@PlainId`, `@Filterable`, `@Sortable`, `@Immutable`, `@Unique` and `@Derived` work as on the entity, and every decorated field has its `@Field`. Another decorator of an entity’s fields (`@Encrypted`, `@IgnoreHistory`, `@MaskHistory`, `@KeepHistory`, `@FileRelation`, `@Rollup`, ...) fails, as do `inRef`, `isCode` and a parent relation: they are never without effect.\n\n**Writes.** A part may be missing, and its required fields count only in a record that has it. On the way to the parts every key is written on its own: `update` and `replace` leave the parts and keys they do not name, and `null` removes one. The value of a part itself is replaced whole; `merge` changes single fields of it. An immutable field refuses to be left out of a part that is written again. Other keys on the way (`extensions.version`) are kept as they are, without a check.\n\n**Order.** The module of the part is imported before anything reads the entity: its `EntityApi`, its controllers and resolvers, a DTO mapped from it. A part that comes later is the developer error `leyyo.entity.late-part`, never left out in silence, so the entity class lives in a module of its own, apart from its `EntityApi`.\n\n**Indexes, events and history.** Each filterable or sortable field of a part has its index like the entity’s own; a store has a limit (64 in MongoDB and MySQL), and `entitySchema.plan()` lists them all. Events and the history know the top-level field: `record-updated` says `extensions`, and a history carries its whole value, without the `@Secret` fields of the parts and protected as one payload when a part has a `@Pii` field. A key on the way that no loaded part declares has no marks, so its value goes in clear.',
    examples: [
      {
        id: 'entity-part',
        title: 'The door engineering of a part, from a package of its own',
        intro:
          'The catalog owns `Part`; the door team ships a package that adds the width and the fire rating of a door to it, filterable, without a change to the catalog.',
        source: 'entity-mono workspaces/base/README.md, "Parts of other packages"',
        kind: 'code',
        result:
          'A list filters by `extensions.doorEng.widthCm`, a part without `doorEng` has no required field of it, and `record-updated` names `extensions` when the width changes.',
        code: `// door package, src/door-eng.part.ts
@EntityPart(FQN, { of: Part, at: 'extensions.doorEng' })
export class DoorEng {
  @Field('leyyo.core.Integer')
  @Filterable()
  widthCm!: number;

  @Field('object | undefined')
  @Relation(() => FireRating)
  rating?: Ref<FireRating>;
}`,
      },
    ],
    nest: 'A JSON column of the entity whose shape another module checks by hand; its fields are not filtered, indexed or named in errors by their path.',
  },
  {
    id: 'actions',
    level: 'scale',
    label: '`_actions`: what a caller may do with each record',
    summary:
      "A file list like Google Drive’s shows, per row, what the user may do with that file: edit one, only see its neighbour. `?actions=true` on `GET /bikes`, `POST /bikes/filter` or `GET /bikes/:id` adds `_actions` to each record, full verbs (`['update', 'delete', 'share']`); without it nothing is computed. On `GET` and `POST /filter` it also adds `actions` to the list itself, next to `pagination`: `['create']` when the contract serves `create` and the caller holds `create` on the type, `[]` otherwise; clone follows create. The candidates come from the entity: `update` when it serves `replace` or `patch`, `delete` when it serves `remove`, the action of each own route with `@AuthorizeRecord(...)`, and the verbs it declares without a route, `@Entity(FQN, { actions: ['share'] })`. Never `see` (every record sent is seen), `create` or `clone`: those come from the type permissions. An action stays when the caller holds it on the type (`permissionCheck.has(action, fqn)`), the record matches the record rules of that action (the query filter, `securityEntity` of `@leyyo/security-entity` with `@leyyo/security`, asked once per action and call and matched in memory (an action the caller does not hold on the type is not asked), also on paths `fields` leaves out; the record ACL is read for it and never sent), and the repository’s `actionsOf(doc, allowed)` keeps it. `actionsOf` is the rule of the record’s state (a closed rental is not extended); it only takes away, and `update`, `replace`, `trash` and `remove` apply the same rule and refuse with `RecordActionDeniedError` (403), so the answer and the writes never disagree. A field with `@Transitions` of `@leyyo/core` (`{ draft: ['sent'], sent: ['done', 'draft'], done: [] }`) moves only along its map: `update` refuses a move from the stored state to one the map does not list, and clearing a stored state, with `StateTransitionDeniedError` (409); a record without a stored state takes any state of the map. `repo.actionRules(candidates)` and `repo.actionsFor(doc, rules)` are what the controller calls (`ActionRules`), for a route of your own. On the front end the buttons of a record follow its `_actions` and hide or disable what is missing; create and clone follow the type permissions. `_actions` is a hint for the interface: every write is checked again.",
    examples: [
      {
        id: 'entity-actions',
        title: 'Buttons that match what the server will allow',
        intro:
          'Riders kept pressing “extend” on closed rentals and got an error. Now each rental says what the caller may do with it, and the write checks the same rules. Here the hooks of a security package are written by hand: the caller holds every action but `share` on the type and may delete only the rentals of Kadıköy; the repository adds the state.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/rental.repo.ts
import { defineNamespace, Field, permissionCheck } from '@leyyo/core';
import { Entity, queryFilters, RecordActionDeniedError, Repo } from '@leyyo/entity';
${HARNESS}

const FQN = defineNamespace('velo.rentals');

@Entity(FQN, { isolation: ['tenant'], actions: ['extend', 'share'] }) // verbs without a route of their own
class Rental {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  bikeNo!: string;

  @Field('leyyo.core.PlainText')
  branch!: string;

  @Field('leyyo.core.PlainText')
  status!: string;
}

class RentalRepo extends Repo<Rental> {
  constructor() {
    super(Rental, { collection: 'rentals' });
  }

  // The rule of the record's state: a closed rental is neither changed nor extended
  protected override actionsOf(doc: Rental, allowed: readonly string[]): readonly string[] {
    return doc.status === 'closed' ? allowed.filter((a) => a !== 'update' && a !== 'extend') : allowed;
  }
}

${SETUP}
const rentals = new RentalRepo();
await rentals.insert({ bikeNo: 'VX-1042', branch: 'besiktas', status: 'open' });
const closed = await rentals.insert({ bikeNo: 'VX-1043', branch: 'kadikoy', status: 'closed' });

// What @leyyo/security answers through these two hooks, written by hand
permissionCheck.use((action) => action !== 'share');
queryFilters.use(({ action }) => (action === 'delete' ? [{ path: 'branch', op: 'eq', values: ['kadikoy'] }] : undefined));

// GET /rentals?actions=true: what EntityController does for each row
const rules = await rentals.actionRules(['update', 'delete', 'extend', 'share']);
const page = await rentals.list();
out('VX-1042', rentals.actionsFor(page.items[0]!, rules));
out('VX-1043', rentals.actionsFor(page.items[1]!, rules));

// A client that ignores the buttons: the write says no
try {
  await rentals.update(closed.id, { bikeNo: 'VX-2001' });
} catch (e) {
  if (e instanceof RecordActionDeniedError) out('denied', e.params['action']); // a 403
}`,
      },
    ],
    nest: 'A `canEdit` / `canDelete` flag per row computed in the service with a query per record, and a write path that checks something else; the buttons and the server disagree sooner or later.',
  },
  {
    id: 'raw',
    level: 'scale',
    label: 'The record as stored: `GET /:id/raw`',
    summary:
      'An admin or support view sometimes needs the record exactly as the store holds it, not the view an answer makes of it. `GET /bikes/:id/raw` (the route `raw` of `EntityApi`, `repo.raw(id)` behind it) sends it that way: every field with the repository’s own (`_auth`, `_schema`, `_trashId`), personal and secret values as stored (no rule of `@leyyo/pii` applies), encrypted values as their payloads, relations as their refs, an older schema not upgraded, and a trashed record too; read from the store, past the cache. It is a sensitive route, so it asks the permission `<entity FQN>:raw` (`velo.fleet.Bike:raw`) with no fallback: without it the answer is `RawDeniedError` (403), and a service without a security hook refuses every such read. The record rules still apply: a record the query filter of the call (`read`) hides is 404, like a missing one. Every call is logged (`info`) with the entity, the id and the caller, never the values. Give the permission only to the roles of admin and support tools; `routes` or `except` of `EntityApi` leaves the route out where nobody needs it.',
    examples: [
      {
        id: 'entity-raw',
        title: 'A customer says the app lost his account',
        intro:
          'Arjun wrote to support that his account had vanished. The support desk opens `GET /customers/c-1/raw` and sees the record as the store holds it, trashed or not, past the cache; a caller without the permission gets a 403, and every read leaves a log line with who asked and which record, never the values.',
        kind: 'run',
        code: `// src/customers/customer.repo.ts
import { defineNamespace, Field, permissionCheck } from '@leyyo/core';
import { Entity, RawDeniedError, Repo } from '@leyyo/entity';
${HARNESS}

const FQN = defineNamespace('velo.rentals');

@Entity(FQN, { isolation: ['tenant'] })
class Customer {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  name!: string;

  @Field('leyyo.core.PlainText')
  phone!: string;
}

class CustomerRepo extends Repo<Customer> {
  constructor() {
    super(Customer, { collection: 'customers', ids: 'given' });
  }
}

${SETUP}
const customers = new CustomerRepo();
await customers.insert({ id: 'c-1', name: 'Arjun Mehta', phone: '+90 532 000 11 22' }); // hide

// What a security package answers, written by hand: only the support desk holds velo.rentals.Customer:raw
let isSupport = false;
permissionCheck.use((action, resource) => isSupport && action === 'raw' && resource === 'velo.rentals.Customer');

// An ordinary caller
try {
  await customers.raw('c-1');
} catch (e) {
  if (e instanceof RawDeniedError) out('denied', e.params);
}

// The support desk; the customer had deleted his own account
isSupport = true;
await customers.trash('c-1');
const found = await customers.find('c-1'); // no read finds it...
out('found', found);
const record = await customers.raw('c-1'); // ...the raw read does
out('record.name', record['name']);
out('record.tenant', record['tenant']);
out('record.createdBy', record['createdBy']);
out('record._revision', record['_revision']);`,
      },
    ],
    nest: 'A debug endpoint that returns the entity of the ORM, guarded by a role check someone remembered, logged by nobody; or a database console handed to support.',
  },
  {
    id: 'search',
    level: 'extend',
    label: 'Search, reports and a replica',
    summary:
      "Fields marked `@Search('high' | 'middle')` go into a search document per record, kept by a hook over an engine of `@leyyo/search` (`searchIndexHook`) and fed through the outbox by `EntitySearchFeeder`; `list({ query })` and the lookup search then answer from the engine, `repo.reindex()` sends every document again. A search document is a copy outside the record, so it never holds a private field: an `@Encrypted` or `@Secret` field is left out, also with `@Search`, and so is a `@Pii` field unless it is a `@Search` field, which says the entity wants it found on purpose. Inside a field it goes deeper: the `@Pii` and `@Secret` fields of a DTO in a field are left out at any depth (a list, a map), found by the declared types, the embedded ref of a remote relation keeps none of its class’s, and a related record whose lookup name is such a field is named by its id; `repo.searchDocument(record)` shows the document a record gives. For the same reason an `@Encrypted` field can not be the lookup source, also when it is the lookup source by its name (`name`): the start fails with `leyyo.entity.encrypted-field`, the clash `@InLookup`. A computed lookup key (`@Entity(fqn, { lookup: { name: (d) => ... } })`) gets the record without its `@Encrypted` and `@Secret` fields, and the name of a search lookup also without the `@Pii` fields the entity does not search, since lookups go into other records, caches and search documents in clear. A search text is no way around the field rules either. For a caller who may not see every field, `list({ query })` and the lookup search look only in the fields that caller may see, and in the lookup names of relations whose source field it may see; `searchIndexHook` keeps the texts by field for it in a third index, `{index}_fields`, written while a security package is installed. Two things differ for such a caller: every word of the text must stand in one field, and a record indexed before the security package was installed, or before 2.0.63 of `@leyyo/entity`, is not found until `repo.reindex()` has written its fields (narrower until then, never wider). A search hook of the application gets the hidden paths in its `searchIds` (`hidden`) and narrows the same way, or answers no ids. `repo.report(...)` groups and sums with the same checked filters, by `@DateParts` too. `@leyyo/entity-clickhouse` keeps a replica on ClickHouse, fed from the outbox, for reports that would load the store of the service.",
    examples: [
      {
        id: 'entity-search',
        title: 'A search box that finds “corv” in Corvelli',
        intro:
          'Riders type half a word into the search box, which a database filter answers badly. The fields marked `@Search` go to a search engine, Meilisearch here (any engine of `@leyyo/search` fits), and the list answers from it.',
        kind: 'code',
        result:
          '`bikes.list({ query: "corv" })` answers from the engine, the records read from the store; a lookup search for a picker the same',
        code: `// src/fleet/bike.entity.ts
const FQN = defineNamespace('velo.fleet');

@Entity(FQN, { isolation: ['tenant'] })
class Bike {
  @Field('leyyo.core.PlainText')
  @Search('high')
  name!: string;

  @Field('leyyo.core.PlainText')
  @Search('middle')
  frameNo!: string;
}

// src/main.ts
entities.hook(searchIndexHook(searches.get('main')));
entityLoops.add(new EntitySearchFeeder());`,
      },
      {
        id: 'entity-search-private',
        title: 'A search index that holds no e-mail addresses',
        intro:
          'The privacy review asked what the search engine holds about members, since it is a copy outside the record. The e-mail is personal data and not searched, so it stays out, and so do the PIN of the member’s lock (a secret) and the phone inside the emergency contact; the nickname is personal data searched on purpose, so it goes in.',
        kind: 'run',
        logs: false,
        code: `// src/members/member.entity.ts
import { defineNamespace, Field, Fqn, Pii, Secret } from '@leyyo/core';
import { Entity, Repo, Search } from '@leyyo/entity';
${HARNESS}

const FQN = defineNamespace('velo.members');

// src/members/emergency-contact.dto.ts
@Fqn(FQN)
class EmergencyContact {
  @Field('leyyo.core.PlainText')
  name!: string;

  @Field('leyyo.core.PlainText')
  @Pii()
  phone!: string;
}

@Entity(FQN, { isolation: ['tenant'] })
class Member {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  @Search('high')
  name!: string;

  @Field('leyyo.core.PlainText')
  @Pii()
  email!: string;

  @Field('leyyo.core.PlainText')
  @Pii()
  @Search('middle')
  nickname!: string;

  @Field('leyyo.core.PlainText')
  @Secret()
  lockPin!: string;

  @Field('velo.members.EmergencyContact')
  emergency!: EmergencyContact;
}

class MemberRepo extends Repo<Member> {
  constructor() {
    super(Member, { collection: 'members' });
  }
}

${SETUP}
const members = new MemberRepo();
const member = await members.insert({
  name: 'Ada Yilmaz',
  email: 'ada@example.com',
  nickname: 'ace',
  lockPin: '4719',
  emergency: { name: 'Deniz Yilmaz', phone: '+90 532 765 43 21' },
});

const document = await members.searchDocument(member); // what the feeder sends to the engine
const { name, nickname, email, lockPin, emergency } = document.data;
out('document', { name, nickname, email, lockPin, emergency }); // the fields of the member, without the system fields`,
      },
      {
        id: 'entity-search-hidden',
        title: 'A staff search that told who is in which pay band',
        intro:
          'The staff search of the workshop looks in the name and the pay band of a mechanic, as HR asked. The band is hidden from everyone but HR, and the answers never showed it. Then a dispatcher typed “gold” and got the mechanics of that band: the search told what the answer hid. Now the text is looked for only in the fields the caller may see. The roles are set by hand here, where a security middleware would put them.',
        kind: 'run',
        logs: false,
        code: `// src/workshop/mechanic.entity.ts
import { callRunner, callScope, defineNamespace, Field, fieldGuard, ROLES } from '@leyyo/core';
import { Entity, entities, EntitySearchFeeder, Repo, Search, searchIndexHook } from '@leyyo/entity';
import { EntityOutbox } from '@leyyo/entity/outbox';
import { drainOutbox } from '@leyyo/entity/testing'; // hide
import { SearchMemory } from '@leyyo/search';
import { CanView, fieldAccess } from '@leyyo/security';
${HARNESS}

const FQN = defineNamespace('velo.workshop');

@Entity(FQN, { isolation: ['tenant'] })
class Mechanic {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  @Search('high')
  name!: string;

  @Field('leyyo.core.PlainText')
  @Search('middle')
  @CanView({ role: ['hr'] })
  payBand!: string;
}

class MechanicRepo extends Repo<Mechanic> {
  constructor() {
    super(Mechanic, { collection: 'mechanics' });
  }
}

// src/main.ts
fieldGuard.use(fieldAccess); // the field rules of @leyyo/security
const engine = SearchMemory.create().configure({}).attach();
await engine.connect(); // hide
entities.hook(searchIndexHook(engine));
const outbox = EntityOutbox.create().configure({ handlers: [new EntitySearchFeeder()] }).attach();

${SETUP}
const mechanics = new MechanicRepo();
// hide-start
await mechanics.insert({ name: 'Selin Demir', payBand: 'gold' });
await mechanics.insert({ name: 'Murat Gold', payBand: 'silver' });
await drainOutbox(outbox);
// hide-end

// GET /mechanics?query=gold
const search = (roles: string[]) =>
  callRunner.run('http', async () => {
    callScope()?.set(ROLES, roles);
    const page = await mechanics.list({ query: 'gold' });
    return page.items.map((mechanic) => mechanic.name).sort();
  });
out('hr', await search(['hr']));
// Murat is found by his name; who is in the gold band stays unknown
out('a dispatcher', await search(['dispatcher']));`,
      },
    ],
    nest: 'An engine client of your own, documents written next to every save, and a reindex script.',
  },
];
