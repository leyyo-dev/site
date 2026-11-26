/**
 * The document store page (`/document/`), in four parts: a store and its collections, the
 * query AST that every driver answers; writes guarded by their CAS, transactions, groups, the
 * errors of a store, indexes made by migrations; a driver of your own and the scan path of the
 * base. The examples run on `DocumentMemory` of `@leyyo/document/testing` (nothing to install);
 * every driver behaves the same. Each example's code is shown as it is written here and run as it
 * is by `npm run examples:generate document` (`commands/examples.cjs`); its outputs go into
 * `document.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const DOCUMENT_SECTIONS: readonly PiiSink[] = [
  {
    id: 'connect',
    principles: ['12f-4'],
    level: 'beginner',
    label: 'A store and its documents',
    summary:
      "A store is set up once in `main.ts` with its driver: `DocumentMongodb.configure({ url, database }).attach()`; `DocumentHost` opens it when the application starts and closes it when it stops. Code takes it from the pool, `documents.get()` (`main`) or `documents.get(name)`, and a collection of it by name, `collection('bikes')`. A document is a key and a JSON body: `insert` (fails when the key is taken), `replace`, `upsert`, `patch`, `remove`, `get`, `getMany`, `exists`. Every read answers the same record on every driver, `{ key, value, cas }`, so a repository moves from the memory store of its tests to MongoDB, Couchbase or DynamoDB without a change.",
    examples: [
      {
        id: 'document-connect',
        title: 'Bikes in a store',
        intro: 'The memory store here; the same code runs on every driver.',
        kind: 'run',
        logs: false,
        code: `import { DocumentHost, documents } from '@leyyo/document';
import { DocumentMemory } from '@leyyo/document/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [DocumentHost],
  setup: () => {
    DocumentMemory.configure({}).attach(); // main.ts: DocumentMongodb.configure({ url, database }).attach()
  },
});
const bikes = documents.get().collection('bikes');
await bikes.insert('b-17', { model: 'Trail Blazer', hourlyEur: 9, tags: ['mtb'] });
await bikes.insert('b-21', { model: 'City Glide', hourlyEur: 6, tags: ['city', 'e-bike'] });
const read = await bikes.get('b-17');
out('read', { key: read?.key, value: read?.value, hasCas: typeof read?.cas === 'string' });
out('many, in the order of the keys', (await bikes.getMany(['b-21', 'b-99', 'b-17'])).map((r) => r?.key ?? null));
await bikes.upsert('b-30', { model: 'Gravel One', hourlyEur: 8, tags: [] });
await bikes.remove('b-21');
out('exists', { 'b-21': await bikes.exists('b-21'), 'b-30': await bikes.exists('b-30') });
await app.stop();`,
      },
    ],
    nest: '`@nestjs/mongoose` or a client of the database as a provider; each library has its own API and its own shape of a document, and moving to another store rewrites the repository.',
  },
  {
    id: 'queries',
    level: 'beginner',
    label: 'Queries, the same on every store',
    summary:
      '`find(query)` takes one AST on every driver: conditions in `where` (joined with AND; `{ or: [...] }` for OR, `{ any, where }` over the elements of a list), `orderBy`, `limit`, `offset` and `select` for the paths to return; `count(where)` counts. The 32 operators are those of the list endpoints of the platform (`pag`): `eq`, `in`, `between`, `starts`, `matches`, `includes`, `intersects`, `null`, `undefined`, ... each with its `not-`. So the filters a user picks on a list page reach the store as they are, checked, and each driver compiles them into its own language (N1QL, a MongoDB filter, a DynamoDB expression).',
    examples: [
      {
        id: 'document-queries',
        title: 'Cheap e-bikes, and the city ones of two shops',
        intro:
          'Conditions on fields, on list elements and joined with OR; the window and the paths to return.',
        kind: 'run',
        logs: false,
        code: `import { DocumentHost, documents } from '@leyyo/document';
import { DocumentMemory } from '@leyyo/document/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [DocumentHost], setup: () => void DocumentMemory.configure({}).attach() });
const bikes = documents.get().collection('bikes');
const rows = [
  ['b-1', { model: 'City Glide', shop: 'kadikoy', hourlyEur: 6, tags: ['city'] }],
  ['b-2', { model: 'Volt City', shop: 'besiktas', hourlyEur: 11, tags: ['city', 'e-bike'] }],
  ['b-3', { model: 'Trail Blazer', shop: 'kadikoy', hourlyEur: 9, tags: ['mtb'] }],
  ['b-4', { model: 'Volt Trail', shop: 'moda', hourlyEur: 14, tags: ['mtb', 'e-bike'] }],
  ['b-5', { model: 'Glide Mini', shop: 'moda', hourlyEur: 5, tags: ['city', 'kids'] }],
] as const;
for (const [key, value] of rows) await bikes.insert(key, { ...value, tags: [...value.tags] });

out('e-bikes under 12, cheapest first', await bikes.find({
  where: [
    { path: 'tags', op: 'includes', values: ['e-bike'] },
    { path: 'hourlyEur', op: 'lt', values: [12] },
  ],
  orderBy: [{ path: 'hourlyEur', direction: 'asc' }],
  select: ['model', 'hourlyEur'],
}).then((list) => list.map((r) => ({ key: r.key, ...r.value }))));

out('city bikes of kadikoy or moda, two at a time', await bikes.find({
  where: [
    { path: 'tags', op: 'includes', values: ['city'] },
    { or: [[{ path: 'shop', op: 'eq', values: ['kadikoy'] }], [{ path: 'shop', op: 'eq', values: ['moda'] }]] },
  ],
  orderBy: [{ path: 'model', direction: 'asc' }],
  limit: 2,
}).then((list) => list.map((r) => r.value.model)));

out('models that start with "Volt"', await bikes.count([{ path: 'model', op: 'starts', values: ['Volt'] }]));
await app.stop();`,
      },
      {
        id: 'document-queries-checked',
        title: 'What a user may send, and what only code may',
        intro:
          'A wildcard is matched over the whole value; a regular expression only when the code allows it for that field, since a user could send one that runs for seconds.',
        kind: 'run',
        logs: false,
        code: `import { DocumentHost, documents } from '@leyyo/document';
import { DocumentMemory } from '@leyyo/document/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [DocumentHost], setup: () => void DocumentMemory.configure({}).attach() });
const bikes = documents.get().collection('bikes');
await bikes.insert('b-1', { model: 'Volt City' });
await bikes.insert('b-2', { model: 'Volt Trail' });
await bikes.insert('b-3', { model: 'City Glide' });

const models = (list: { value: Record<string, unknown> }[]) => list.map((r) => r.value.model);
out('wildcard "*City*"', models(await bikes.find({ where: [{ path: 'model', op: 'matches', values: ['*City*'] }] })));
for (const [what, condition] of [
  ['a regular expression from a user', { path: 'model', op: 'matches', values: ['/^Volt/'] }],
  ['allowed by the code, but unsafe', { path: 'model', op: 'matches', values: ['/(a+)+$/'], isRegexAllowed: true }],
] as const) {
  try {
    await bikes.find({ where: [condition] });
  } catch (e) {
    const error = e as Error & { params: Record<string, unknown> };
    out(what, { error: error.name, status: error.params['$status'], message: error.message });
  }
}
out('allowed by the code', models(await bikes.find({ where: [{ path: 'model', op: 'matches', values: ['/^Volt/'], isRegexAllowed: true }] })));
await app.stop();`,
      },
    ],
    nest: 'Each library has its own query language; a list endpoint that passes the filters of a user on maps them to it by hand, and checks them by hand.',
  },
  {
    id: 'cas',
    principles: ['fail-fast'],
    level: 'expert',
    label: 'Writes guarded by their CAS, patches and counters',
    summary:
      'Every record carries a CAS (`cas`), which changes on every write: Couchbase’s CAS, MongoDB’s version field, DynamoDB’s version attribute, Cosmos DB’s `_etag`. `replace`, `patch` and `remove` given `{ cas }` fail with `DocumentChangedError` (409) when someone wrote in between, so two users editing the same record never overwrite each other unnoticed (optimistic locking). `patch` sets and removes fields by their dotted paths without sending the whole body; on a store that cannot patch on the server the base reads, patches and writes back, guarded by the CAS, up to five times. `increment` adds to a counter atomically, for numeric ids.',
    examples: [
      {
        id: 'document-cas',
        title: 'Two editors of one bike',
        intro: 'The second write still holds the CAS it read before the first one.',
        kind: 'run',
        logs: false,
        code: `import { DocumentHost, documents } from '@leyyo/document';
import { DocumentMemory } from '@leyyo/document/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [DocumentHost], setup: () => void DocumentMemory.configure({}).attach() });
const bikes = documents.get().collection('bikes');
await bikes.insert('b-17', { model: 'Trail Blazer', hourlyEur: 9, service: { due: '2026-12-01' } });

const anna = await bikes.get('b-17');
const ben = await bikes.get('b-17');
await bikes.patch('b-17', { set: { hourlyEur: 10 } }, { cas: anna?.cas }); // Anna saves first
try {
  await bikes.patch('b-17', { set: { hourlyEur: 8 } }, { cas: ben?.cas }); // Ben's copy is stale
} catch (e) {
  const error = e as Error & { params: Record<string, unknown> };
  out('Ben', { error: error.name, status: error.params['$status'], message: error.message });
}
await bikes.patch('b-17', { set: { 'service.due': '2027-01-15', 'service.by': 'moda' }, unset: ['model'] });
out('after the patches', (await bikes.get('b-17'))?.value);

const counters = documents.get().collection('counters');
out('rental numbers', [
  await counters.increment('rental', { initial: 1000 }),
  await counters.increment('rental'),
  await counters.increment('rental', { delta: 10 }),
]);
await app.stop();`,
      },
    ],
    nest: 'Each library has its own way (a `__v` field of Mongoose and `optimisticConcurrency`, a CAS of Couchbase, a condition expression of DynamoDB), written in each repository.',
  },
  {
    id: 'transactions',
    level: 'expert',
    label: 'Transactions',
    summary:
      '`transaction(work)` runs reads and writes of several documents, also of several collections, so that all of them happen or none: committed when `work` ends, rolled back when it throws, and its error thrown again as it is. A replace and a remove take the record read in the same transaction, so a document that changed meanwhile fails the transaction. Stores whose transactions are not interactive (DynamoDB’s `TransactWriteItems`, Firestore’s reads before writes) are buffered by the base (`BufferedTransaction`): the work reads through the store and its writes go out together at the end, guarded by what it read. `capabilities.hasTransactions` tells whether a store has them; Cosmos DB’s are inside one partition.',
    examples: [
      {
        id: 'document-transactions',
        title: 'A rental that takes the bike',
        intro: 'The second rental of the same bike fails half-way; nothing of it stays.',
        kind: 'run',
        logs: false,
        code: `import { DocumentHost, documents } from '@leyyo/document';
import { DocumentMemory } from '@leyyo/document/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [DocumentHost], setup: () => void DocumentMemory.configure({}).attach() });
const store = documents.get();
const bikes = store.collection('bikes');
const rentals = store.collection('rentals');
await bikes.insert('b-17', { model: 'Trail Blazer', isFree: true });

const rent = (rentalId: string, bikeId: string, user: string) =>
  store.transaction(async (tx) => {
    await tx.insert(rentals, rentalId, { bikeId, user });
    const bike = await tx.get(bikes, bikeId);
    if (bike?.value.isFree !== true) throw new TypeError(\`bike \${bikeId} is taken\`); // stands for a domain error
    await tx.replace(bikes, bike, { ...bike.value, isFree: false });
    return rentalId;
  });

out('first', await rent('r-1', 'b-17', 'anna'));
try {
  await rent('r-2', 'b-17', 'ben');
} catch (e) {
  out('second', (e as Error).message);
}
out('rentals', (await rentals.find({ orderBy: [{ path: 'user', direction: 'asc' }] })).map((r) => ({ key: r.key, ...r.value })));
out('capabilities', store.capabilities);
await app.stop();`,
      },
    ],
    nest: 'A session of the library (`startSession` and `withTransaction` of MongoDB, `transactions.run` of Couchbase), passed by hand to every repository that takes part.',
  },
  {
    id: 'groups',
    level: 'expert',
    label: 'Groups, counts and sums',
    summary:
      '`aggregate(query)` groups the documents that match `where` by the fields of `groupBy` and gives each group its values: `count`, `sum`, `avg`, `min`, `max`, each under a name (`as`). `having` keeps the groups whose values match (numbers and null only), `orderBy` sorts by a field of the group or a value, and `limit` with `offset` windows them; `total` says how many groups match in all. MongoDB, Couchbase and Cosmos DB run it themselves; on a store that cannot, the base groups a scan of the documents.',
    examples: [
      {
        id: 'document-groups',
        title: 'Rentals per shop',
        intro: 'The shops with more than one rental, the busiest first.',
        kind: 'run',
        logs: false,
        code: `import { DocumentHost, documents } from '@leyyo/document';
import { DocumentMemory } from '@leyyo/document/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [DocumentHost], setup: () => void DocumentMemory.configure({}).attach() });
const rentals = documents.get().collection('rentals');
const list = [['kadikoy', 12], ['moda', 9], ['kadikoy', 20], ['besiktas', 7], ['moda', 15], ['kadikoy', 6]] as const;
for (const [index, [shop, eur]] of list.entries()) await rentals.insert(\`r-\${index + 1}\`, { shop, eur });

const result = await rentals.aggregate({
  groupBy: ['shop'],
  values: [
    { as: 'rentals', fn: 'count' },
    { as: 'revenue', fn: 'sum', path: 'eur' },
    { as: 'average', fn: 'avg', path: 'eur' },
  ],
  having: [{ as: 'rentals', op: 'gt', values: [1] }],
  orderBy: [{ by: 'rentals', direction: 'desc' }],
});
out('total groups', result.total);
out('groups', result.groups.map((g) => ({ shop: g.keys[0], ...g.values })));
await app.stop();`,
      },
    ],
    nest: 'An aggregation pipeline of MongoDB or a N1QL query of Couchbase, written in the language of each store.',
  },
  {
    id: 'errors',
    principles: ['graceful-degradation'],
    level: 'expert',
    label: 'The errors of a store, by class',
    summary:
      'Every driver maps the errors of its library to the same classes, so a caller catches `DocumentExistsError` or `DocumentQuotaError`, never a code of MongoDB or a class of the Couchbase SDK. Only a store that cannot be reached is `DocumentUnavailableError` (503): a refused connection, a failed DNS lookup, a server that is down. A busy moment never takes the store down: a rate limit or a quota is `DocumentQuotaError` (429), a call that ran out of time on a connection that answers `DocumentTimeoutError` (504), another write that got in the way `DocumentConflictError` (409). An optional store (`.optional()`) that is down fails its calls at once until a background probe opens it again, while the rest of the service goes on.',
    examples: [
      {
        id: 'document-errors',
        title: 'A taken key, a missing one, a path that is no path',
        intro: 'The class, the status and the params are the same on every driver.',
        kind: 'run',
        logs: false,
        code: `import { DocumentHost, documents } from '@leyyo/document';
import { DocumentMemory } from '@leyyo/document/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [DocumentHost], setup: () => void DocumentMemory.configure({}).attach() });
const bikes = documents.get().collection('bikes');
await bikes.insert('b-17', { model: 'Trail Blazer' });

const failure = async (what: string, call: () => Promise<unknown>) => {
  try {
    await call();
  } catch (e) {
    const error = e as Error & { params: Record<string, unknown> };
    out(what, { error: error.name, message: error.message, params: error.params });
  }
};
await failure('insert a taken key', () => bikes.insert('b-17', { model: 'City Glide' }));
await failure('replace a missing one', () => bikes.replace('b-99', { model: 'Volt' }));
await failure('a path that is no path', () => bikes.find({ where: [{ path: 'model; DROP', op: 'eq', values: ['x'] }] }));
await app.stop();`,
      },
    ],
    nest: 'Each library throws its own errors (a `MongoServerError` with code 11000, a `DocumentExistsError` of the Couchbase SDK, a `ConditionalCheckFailedException`), mapped by hand in each repository.',
  },
  {
    id: 'indexes',
    level: 'expert',
    label: 'Collections and indexes, made by migrations',
    summary:
      'A store never makes collections or indexes when it connects: a service with ten pods would race to make them, and a running service would need rights it should not have. They are made by a migration of `@leyyo/document-migrate`, run once per version as a task (`leyyo run`), recorded in a history collection of the store. `ensureCollection()` and `ensureIndex(index)` do nothing when they exist; an index has its fields in order, may be `unique` (only where `capabilities.hasUniqueIndexes`, MongoDB) or partial (`where`), or a list index over the elements of one field (`isList`), for `includes` and `intersects`.',
    examples: [
      {
        id: 'document-indexes',
        title: 'A migration and a unique index',
        intro:
          'The migration as a service writes it; the index then refuses a second bike with the same frame number.',
        kind: 'run',
        logs: false,
        code: `import { DocumentHost, documents } from '@leyyo/document';
import { DocumentMemory } from '@leyyo/document/testing';
import { testKit } from '@leyyo/test';

// migrations/0001-bikes.ts, with @leyyo/document-migrate:
// documentMigrations.define({ connection: 'main', version: 1, name: 'bikes', up: async (db) => { ... } });
const up = async (db: ReturnType<typeof documents.get>) => {
  const bikes = db.collection('bikes');
  await bikes.ensureCollection();
  await bikes.ensureIndex({ name: 'ux_bikes_frame', fields: ['frame'], unique: true });
  await bikes.ensureIndex({ name: 'ix_bikes_tags', fields: ['tags'], isList: true });
};

const app = await testKit.app({ classes: [DocumentHost], setup: () => void DocumentMemory.configure({}).attach() });
await up(documents.get()); // leyyo run migrate
await up(documents.get()); // once more: nothing happens
const bikes = documents.get().collection('bikes');
await bikes.insert('b-17', { frame: 'WTU-0042', tags: ['mtb'] });
try {
  await bikes.insert('b-18', { frame: 'WTU-0042', tags: [] });
} catch (e) {
  const error = e as Error & { params?: Record<string, unknown> };
  out('the same frame', { error: error.name, params: error.params });
}
await app.stop();`,
      },
    ],
    nest: 'Indexes in the schema of Mongoose (`autoIndex`, made by every instance at start) or by hand; migrations from a library of your choice.',
  },
  {
    id: 'scan',
    level: 'guru',
    label: 'What a store cannot answer: the scan of the base',
    summary:
      'Not every store answers the whole AST: DynamoDB has no `ends` or `matches`, Firestore no `contains` and no order over several fields without an index. A driver says what it runs itself (`splitWhere`, `canOrder`, `canGroup`), and the base evaluates the rest over a scan of the documents the native part found, so a caller writes one query for every store. A scan reads at most `scanLimit` documents (10 000 by default, from the options or the config); a query that would read more fails with `DocumentScanLimitError` instead of reading a table into memory, and the first scan of each shape is logged, so a developer sees which queries need an index or a better condition.',
    examples: [
      {
        id: 'document-scan',
        title: 'A store that answers nothing itself',
        intro:
          '`isNarrow` makes the memory store act like one: every query goes through the scan, with a limit of three documents here.',
        kind: 'run',
        logs: false,
        code: `import { DocumentHost, documents } from '@leyyo/document';
import { DocumentMemory } from '@leyyo/document/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [DocumentHost],
  setup: () => void DocumentMemory.configure({ isNarrow: true, scanLimit: 3 }).attach(),
});
const bikes = documents.get().collection('bikes');
for (const [key, model] of [['b-1', 'City Glide'], ['b-2', 'Volt City']] as const) await bikes.insert(key, { model });

out('ends with "City", found by the scan', (await bikes.find({ where: [{ path: 'model', op: 'ends', values: ['City'] }] })).map((r) => r.key));
await bikes.insert('b-3', { model: 'Trail Blazer' });
await bikes.insert('b-4', { model: 'Glide Mini' });
try {
  await bikes.find({ where: [{ path: 'model', op: 'ends', values: ['City'] }] });
} catch (e) {
  const error = e as Error & { params?: Record<string, unknown> };
  out('four documents, a limit of three', { error: error.name, params: error.params });
}
await app.stop();`,
      },
    ],
    nest: 'No such layer: a query a store cannot run is rewritten for it by hand, or filtered in memory with no limit.',
  },
  {
    id: 'own-driver',
    principles: ['solid-o', 'solid-l'],
    level: 'guru',
    label: 'A driver of your own',
    summary:
      'A store the platform has no driver for gets one by extending `DocumentBase` and `DocumentCollection`, with a setup class of `DocumentSetup`: the driver opens and closes its library’s client (`open`, `shut`, never `connect` or `close`, which the base keeps for the hooks and the lifecycle), reads and writes documents (`readOne`, `writeNew`, `writeReplace`, ...), compiles the native part of a query and maps its library’s errors to the classes of the area (`mapError`). The base gives it the rest: the pool, the lifecycle, health checks, metrics, hooks, the checks of every query, patches and buffered transactions for stores that lack them, and the scan. `documentSuite` of `@leyyo/document/testing/suite` is the shared suite every driver passes, so a new one proves it behaves like its siblings.',
    examples: [
      {
        id: 'document-own-driver',
        title: 'The shape of a driver',
        intro:
          'What a driver writes; the memory store of `@leyyo/document/testing` is a complete one to read.',
        kind: 'code',
        code: `import { DocumentBase, DocumentCollection, DocumentSetup, type DocumentCapabilities, type DocumentOptions } from '@leyyo/document';

export interface DocumentAcmeOptions extends DocumentOptions {
  readonly url: string;
}

export class DocumentAcmeSetup extends DocumentSetup<DocumentAcme, DocumentAcmeOptions> {}

export class DocumentAcme extends DocumentBase<AcmeClient, DocumentAcmeOptions> {
  static create(name?: string): DocumentAcmeSetup { /* the setup of the store */ }
  get capabilities(): DocumentCapabilities {
    return { hasUniqueIndexes: false, hasTransactions: false, hasDateType: false };
  }
  protected async open(): Promise<void> { /* the library's client, from this.options() */ }
  protected async shut(): Promise<void> { /* closes it */ }
  collection(name: string): AcmeCollection { return new AcmeCollection(this, name); }
}

class AcmeCollection extends DocumentCollection<AcmeTable> {
  protected async readOne(key: string) { /* one document, or undefined */ }
  protected async writeNew(key: string, value: DocumentValue) { /* DocumentExistsError when taken */ }
  protected async writeReplace(key: string, value: DocumentValue, options: DocumentWriteOptions) { /* ... */ }
  // readMany, checkExists, writeUpsert, writePatch (or rewritePatch of the base), writeRemove,
  // writeIncrement, readQuery, readCount, readGroups, writeIndex
  protected splitWhere(where: readonly DocumentWhere[]): DocumentSplit {
    // what Acme runs itself; the base checks the rest over its scan
  }
}

// test/acme.test.ts
documentSuite(3, async (name) => ({ collection: (await openAcme()).collection(name) }));`,
      },
    ],
    nest: 'A module of your own around the library; nothing it shares with the modules of other stores.',
  },
];

/** The setup of a store, the same for every driver. */
export const DOCUMENT_SETUP: readonly { method: string; takes: string }[] = [
  {
    method: '.configure(value)',
    takes: 'required, once: the options, or the config (FQN, class or arrow), read at the start',
  },
  {
    method: '.native(options)',
    takes: 'once: the library’s own options, which no environment variable carries',
  },
  {
    method: '.optional()',
    takes: 'once: the service starts without the store; a probe opens it later',
  },
  {
    method: '.hook(hook)',
    takes: 'any number: a hook of this store only, told when it opens and closes',
  },
  { method: '.attach()', takes: 'adds the store to the pool; it opens at bootstrap' },
];

/** What a store and a collection do. */
export const DOCUMENT_MEMBERS: readonly { member: string; does: string }[] = [
  {
    member: 'documents.get(name?)',
    does: 'the store of the name (`main` without one); `find` answers `undefined`',
  },
  { member: 'store.collection(name)', does: 'a collection of the store, by its snake_case name' },
  { member: 'store.transaction(work)', does: 'reads and writes of several documents, all or none' },
  { member: 'store.capabilities', does: '`hasUniqueIndexes`, `hasTransactions`, `hasDateType`' },
  { member: 'store.ping()', does: 'answers when the store does; the health check uses it' },
  { member: 'get, getMany, exists', does: 'reads by key: `{ key, value, cas }` or `undefined`' },
  { member: 'insert, replace, upsert', does: 'writes a body; replace takes `{ cas }`' },
  {
    member: 'patch(key, { set, unset }, { cas })',
    does: 'writes and removes fields by dotted path',
  },
  { member: 'remove(key, { cas })', does: 'removes a document' },
  {
    member: 'increment(key, { delta, initial })',
    does: 'adds to a counter atomically, returns the new value',
  },
  { member: 'find(query), count(where)', does: 'the documents that match, and how many' },
  {
    member: 'aggregate(query)',
    does: 'groups with `count`, `sum`, `avg`, `min`, `max` and `having`',
  },
  {
    member: 'ensureCollection(), ensureIndex(index)',
    does: 'run by a migration, never on connect',
  },
];
