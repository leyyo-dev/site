/**
 * The document store page (`/document/`), in four parts: a store and its collections, the
 * query AST that every driver answers; writes guarded by their CAS, transactions, groups, the
 * errors of a store, indexes made by migrations; a driver of your own and the scan path of the
 * base. The examples run on `DocumentMemory` of `@leyyo/document/testing` (nothing to install);
 * every driver behaves the same. Each example's code is run as it is by
 * `npm run examples:generate document` (`commands/examples.cjs`); its outputs go into
 * `document.generated.json`. The page draws them `natural` (`src/components/natural.ts`): each
 * `out('label', expr);` is shown as `console.log(expr);`, one scenario each; the stop of the test
 * kit is a hidden line.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

/** The imports of the memory store and the test kit, hidden: the page's stand-in for a real store. */
const HARNESS = `import { DocumentMemory } from '@leyyo/document/testing'; // hide
import { testKit } from '@leyyo/test'; // hide`;

/** Starts the memory store as `main` (hidden), with its options. */
const start = (options = '{}'): string =>
  `const app = await testKit.app({ classes: [DocumentHost], setup: () => { DocumentMemory.configure(${options}).attach(); } }); // hide`;

/** The bikes of the list examples (hidden). */
const FLEET = `// hide-start
await bikes.insert('b-1', { model: 'City Glide', shop: 'kadikoy', hourlyEur: 6, tags: ['city'] });
await bikes.insert('b-2', { model: 'Volt City', shop: 'besiktas', hourlyEur: 11, tags: ['city', 'e-bike'] });
await bikes.insert('b-3', { model: 'Trail Blazer', shop: 'kadikoy', hourlyEur: 9, tags: ['mtb'] });
await bikes.insert('b-4', { model: 'Volt Trail', shop: 'moda', hourlyEur: 14, tags: ['mtb', 'e-bike'] });
await bikes.insert('b-5', { model: 'Glide Mini', shop: 'moda', hourlyEur: 5, tags: ['city', 'kids'] });
// hide-end`;

const STOP = 'await app.stop(); // hide';

export const DOCUMENT_SECTIONS: readonly PiiSink[] = [
  {
    id: 'connect',
    principles: ['12f-4'],
    level: 'build',
    label: 'A store and its documents',
    summary:
      "A store is set up once in `main.ts` with its driver: `DocumentMongodb.configure({ url, database }).attach()`; `DocumentHost` checks its config at the start, opens it on its first call or on `store.connect()` (or at the start with `eager: true`, `DOCUMENT_MONGODB_EAGER`, `DOCUMENT_EAGER`, which wins; the memory store opens at the start unless `eager: false`) and closes it when it stops. Until then no SDK is loaded and readiness answers `UP` with `connection: 'idle'`, so a wrong password or a server that is down shows on that first call; `.native` before it throws `leyyo.document.not-open`. The SDK itself is at the driver’s `/sdk` entry (`import { mongodb } from '@leyyo/document-mongodb/sdk'`), no longer at its main entry. Code takes it from the pool, `documents.get()` (`main`) or `documents.get(name)`, and a collection of it by name, `collection('bikes')`. A document is a key and a JSON body: `insert` (fails when the key is taken), `replace`, `upsert` (writes whether or not the key is there), `patch`, `remove`, `get`, `getMany`, `exists`; `getMany(keys)` answers in the order of the keys, with `undefined` for a key that is not there, so the answer lines up with what was asked. Every read answers the same record on every driver, `{ key, value, cas }`, so a repository moves from the memory store of its tests to MongoDB, Couchbase or DynamoDB without a change. There are no drivers on PostgreSQL, MySQL, SQL Server or Oracle here on purpose: they are SQL databases, not document stores; keeping documents in their tables, as `(key, value, cas)` rows, is the job of the entity adapters on `@leyyo/sql`.",
    examples: [
      {
        id: 'document-connect',
        title: 'The bike catalog in a document store',
        intro:
          'The catalog of bikes is a good fit for documents: each model has its own odd fields, and the app always reads a bike by its key. This page runs on the memory store; in production the only line that differs is the one in `main.ts`.',
        kind: 'run',
        logs: false,
        code: `// src/catalog/bike-catalog.ts
import { DocumentHost, documents } from '@leyyo/document';
${HARNESS}

// src/main.ts, once: DocumentMongodb.configure({ url, database }).attach();
${start()}
const bikes = documents.get().collection('bikes');

await bikes.insert('b-17', { model: 'Trail Blazer', hourlyEur: 9, tags: ['mtb'] }); // fails if b-17 exists
await bikes.insert('b-21', { model: 'City Glide', hourlyEur: 6, tags: ['city', 'e-bike'] });
const bike = await bikes.get('b-17');
out('bike.value', bike?.value);

// A rider's favourites, in the order they pinned them; b-99 was retired long ago
const favourites = await bikes.getMany(['b-21', 'b-99', 'b-17']);
out('favourites', favourites.map((favourite) => favourite?.key));

// The supplier's nightly feed: new or not, write it; a bike sold off goes
await bikes.upsert('b-30', { model: 'Gravel One', hourlyEur: 8, tags: [] });
await bikes.remove('b-21');
const isListed = await bikes.exists('b-21');
out('isListed', isListed);
${STOP}`,
      },
    ],
    nest: '`@nestjs/mongoose` or a client of the database as a provider; each library has its own API and its own shape of a document, and moving to another store rewrites the repository.',
  },
  {
    id: 'queries',
    level: 'build',
    label: 'Queries, the same on every store',
    summary:
      "`find(query)` takes one AST on every driver: conditions in `where` (joined with AND; `{ or: [...] }` for OR, `{ any, where }` over the elements of a list), `orderBy`, `limit`, `offset` or `after` (a keyset page, below) and `select` for the paths to return; `count(where)` counts. The 32 operators are those of the list endpoints of the platform (`pag`): `eq`, `in`, `between`, `starts`, `matches`, `includes`, `intersects`, `null`, `undefined`, ... each with its `not-`. A wildcard (`*`, `?`) is matched over the whole value, so `*City*` finds it anywhere and `City*` only at the start; a regular expression (`/^Volt/`) is refused with `DocumentRegexRefusedError` (422) unless the condition says `isRegexAllowed`, which only code sets, since a user could send one that runs for minutes.\n\n**Regular expressions, checked.** `isRegexAllowed` says that the field may take an expression, not that its value is trusted: the store cannot tell a value the code wrote from one a caller sent, so an allowed expression must still be in the linear subset (`linearPattern`), the one the list endpoints of an entity take. In it are literal characters, `.`, `\\d` `\\w` `\\s` and their opposites, punctuation after a backslash, classes (`[a-z0-9_]`, `[^,;]`), one repeat after an atom (`?`, `*`, `+`, `{n}`, `{n,}`, `{n,m}`, numbers up to 100), `^` only first and `$` only last, with at most one unbounded repeat and only after a leading `^`; groups, alternatives, backreferences, lookarounds and lazy repeats are out. Anything else is `DocumentRegexUnsafeError` (422), whose `reason` says what keeps it out, and one that does not compile is `DocumentRegexInvalidError` (422). This is a behaviour change of `@leyyo/document` 2.0.33: before it only a repeated group that repeats or has alternatives was refused, a guess at what is dangerous that let `/a*a*a*a*a*a*a*b/` through, minutes of a blocked event loop on a long text. So `/a|b/`, `/(ab)+/` and `/err.*/` passed and are refused now: alternatives become `in` or a class (`/^[ag][la]/`), `/err.*/` is `/err/`, and `/foo.*bar/` is the wildcard `*foo*bar*`.\n\n**Where an expression runs.** An accepted expression means the same wherever it runs. In the process (the scan, DynamoDB, Firestore) it runs on a state machine, never on `RegExp`, in a time linear in the text; MongoDB and Cosmos DB, whose PCRE reads `.` and `$` differently, get it written so that `.` takes no line end and a final `$` is the end of the text. On MongoDB a query with an expression is also bounded by the time left of the call (`DocumentTimeoutError`, 504, once nobody waits for it), and when PCRE stops at its match limit on a very long text, the answer is `DocumentRegexLimitError` (422), a client error, instead of the driver’s 500. So the filters a user picks on a list page reach the store as they are, checked, and each driver compiles them into its own language (N1QL, a MongoDB filter, a DynamoDB expression).\n\n**The decision behind it.** One AST for every store is the decision the rest follows from: a caller may hand the filters of a list endpoint, chosen by the end user, straight to the store, whichever store it is; what a store cannot run is evaluated by the base (see the scan, below), at the cost of reading more than the store would.\n\n**Keyset pages.** Since `@leyyo/document` 2.0.47 `find` takes `after`: the documents strictly after a place in the order of the query, the `orderBy` fields with their directions, then the key. The place, `DocumentAfter`, is `{ values, key }` of the last document read, one value per order term; `documentMatcher.position(last, orderBy)` makes it. The key runs in the direction of the last `orderBy` term in every store (`documentMatcher.keyDirection`, document 2.0.49): the ties of a descending order come greater key first, and a descending read of an order of one direction is the ascending read reversed. `ensureIndex` of MongoDB (`_id: 1`) and Couchbase (`META().id`) ends a plain or partial index with the key, never a unique or a list index, so a page ordered by its fields is read from the index without a sort: on MongoDB in both directions, on Couchbase ascending only (a descending page sorts the ids that match; for newest first make an index of your own with the order descending). The index grows by the key’s bytes per document (4 000 documents with keys of 6 characters on MongoDB: 82 KB instead of 45 KB); a read pays nothing. An index of that name made earlier without the key stays and serves on: it is named once per process in the developer warning `leyyo.document.keyless.index`; drop it in a maintenance window and call `ensureIndex` again. A loop over a set that changes while it is read pages so: a document that leaves an earlier page, the document of the place being removed or an insert before it moves nothing, and no document that stays is skipped or read twice. `after` needs an `orderBy`; with an `offset`, another number of values than the order has terms, an empty key or a value that is no JSON value it is the developer error `leyyo.document.invalid-after`. A missing field is `undefined` in the place, another place than `null` everywhere but on MongoDB, which sorts the two as one; `JSON.stringify` writes `undefined` in an array as `null`, so a cursor kept as JSON must keep which values were missing.\n\n**Where the place is sought.** It is never refused. MongoDB puts it in the filter, an `$or` ladder over the order fields and `_id` behind a range of the first order field, so an index of the conditions, the order fields and `_id` starts its scan at the place. Couchbase puts it in the statement, the comparison of the order fields and `META(d).id`, and an index of the equality fields, the order fields and `META().id` gives a page as one index scan without a sort. Firestore reads from a cursor (`startAfter`) on a query it sorts itself; its own order ends with the document id in the direction of the last order field, so after a descending last field ties come by key descending. Cosmos DB compares the place in the statement of a query it sorts itself; it has not been run against a server yet. DynamoDB and CouchDB sort nothing in the database (`ExclusiveStartKey` and a `bookmark` are places of one result set, not of an order), so the base compares the place in the scan it sorts. A place with a list or an object on MongoDB and Cosmos DB, or an inequality on a field the order does not name on Firestore, is read past: one ordered read from the first order value of the place on, `limit + 100` documents, four times larger each time the page is not full. A seek costs the page’s own documents, where a page by `offset` reads everything before it. A descending index (`ensureIndex({ name: 'ix_orders_newest', fields: ['status', 'createdAt'], isDescending: true })`) serves lists from the newest on: Couchbase reads an index in its own direction only and makes every key of this one `DESC`; the other stores read an index backward or take no order from one, and make the same index as without it. An existing index of the name is kept, so the descending one takes a name of its own.",
    examples: [
      {
        id: 'document-queries',
        title: 'The filters of the bike list',
        intro:
          'The bike list of the app has three filters people actually use: “e-bikes under 12 €”, “city bikes near me” (two shops) and the count on the Volt tab. Each is one query, written once, for whatever store runs below.',
        kind: 'run',
        logs: false,
        code: `// src/catalog/bike-list.service.ts
import { DocumentHost, documents } from '@leyyo/document';
${HARNESS}

${start()}
const bikes = documents.get().collection('bikes');
${FLEET}

// E-bikes under 12 €, the cheapest first, only what the card shows
const cheap = await bikes.find({
  where: [
    { path: 'tags', op: 'includes', values: ['e-bike'] },
    { path: 'hourlyEur', op: 'lt', values: [12] },
  ],
  orderBy: [{ path: 'hourlyEur', direction: 'asc' }],
  select: ['model', 'hourlyEur'],
});
out('cheap', cheap.map((bike) => bike.value));

// City bikes at Kadıköy or Moda, two at a time
const city = await bikes.find({
  where: [
    { path: 'tags', op: 'includes', values: ['city'] },
    { or: [[{ path: 'shop', op: 'eq', values: ['kadikoy'] }], [{ path: 'shop', op: 'eq', values: ['moda'] }]] },
  ],
  orderBy: [{ path: 'model', direction: 'asc' }],
  limit: 2,
});
out('city', city.map((bike) => bike.value.model));

// The badge on the Volt tab
const volts = await bikes.count([{ path: 'model', op: 'starts', values: ['Volt'] }]);
out('volts', volts);
${STOP}`,
      },
      {
        id: 'document-queries-checked',
        title: 'A search box riders can type anything into',
        intro:
          'A rider types `*City*` and expects every City bike. A curious one types `/^Volt/`, and the store refuses it: a user’s regular expression could run for minutes. The model box of the admin screen does take one, since the code allows it for that condition. Then an admin types `/^(Volt|City)/`. Allowed to be an expression is not allowed to be any expression: a group with alternatives is outside the linear subset, so it is a 422 with the reason, and the store never sees it.',
        kind: 'run',
        logs: false,
        code: `// src/catalog/bike-search.service.ts
import { DocumentHost, DocumentRegexRefusedError, DocumentRegexUnsafeError, documents } from '@leyyo/document';
${HARNESS}

${start()}
const bikes = documents.get().collection('bikes');
// hide-start
await bikes.insert('b-1', { model: 'Volt City' });
await bikes.insert('b-2', { model: 'Volt Trail' });
await bikes.insert('b-3', { model: 'City Glide' });
// hide-end

async function search(text: string) {
  const found = await bikes.find({ where: [{ path: 'model', op: 'matches', values: [text] }] });
  return found.map((bike) => bike.value.model);
}

const typed = await search('*City*'); // a wildcard matches the whole value, so * on both sides
out('typed', typed);

try {
  await search('/^Volt/');
} catch (e) {
  if (e instanceof DocumentRegexRefusedError) out('refused', e.message); // a 422 for the rider
}

// The admin screen: its model box takes an expression, allowed for this condition only
async function adminSearch(pattern: string) {
  const found = await bikes.find({ where: [{ path: 'model', op: 'matches', values: [pattern], isRegexAllowed: true }] });
  return found.map((bike) => bike.value.model);
}

out('volts', await adminSearch('/^Volt/'));

try {
  await adminSearch('/^(Volt|City)/');
} catch (e) {
  if (e instanceof DocumentRegexUnsafeError) out('unsafe', e.message); // a 422 that says what keeps it out
}
out('either', await adminSearch('/^[VC][oi][lt][ty]/')); // the same question, with classes
${STOP}`,
      },
    ],
    nest: 'Each library has its own query language; a list endpoint that passes the filters of a user on maps them to it by hand, and checks them by hand.',
  },
  {
    id: 'cas',
    principles: ['fail-fast'],
    level: 'scale',
    label: 'Writes guarded by their CAS, patches and counters',
    summary:
      'Every record carries a CAS (`cas`, compare-and-swap: a value the store changes on every write), which is Couchbase’s CAS, MongoDB’s version field, DynamoDB’s version attribute, Cosmos DB’s `_etag`. `replace`, `patch` and `remove` given `{ cas }` fail with `DocumentChangedError` (409) when someone wrote in between, so two users editing the same record never overwrite each other unnoticed (optimistic locking). `patch` sets (`set`) and removes (`unset`) fields by their dotted paths without sending the whole body; on a store that cannot patch on the server the base reads, patches and writes back, guarded by the CAS, up to five times. `increment` adds to a counter atomically, for numeric ids: `initial` is its first value, `delta` the step (1 by default).',
    examples: [
      {
        id: 'document-cas',
        title: 'The mechanic and the pricing manager edit the same bike',
        intro:
          'Anna in the workshop books the next service of b-17 and clears the squeak note. Ben in pricing had opened the bike an hour earlier and now saves a new price from his old copy. Without the CAS his save would quietly win; with it, he is told to reload.',
        kind: 'run',
        logs: false,
        code: `// src/catalog/bike-edit.service.ts
import { DocumentChangedError, DocumentHost, documents } from '@leyyo/document';
${HARNESS}

${start()}
const bikes = documents.get().collection('bikes');
await bikes.insert('b-17', { model: 'Trail Blazer', hourlyEur: 9, service: { due: '2026-12-01', note: 'brake squeak' } }); // hide

const bensCopy = await bikes.get('b-17'); // an hour ago, in pricing
const annasCopy = await bikes.get('b-17'); // now, in the workshop

// Only the paths that change travel; the rest of the bike stays as it is
await bikes.patch('b-17', { set: { 'service.due': '2027-01-15', 'service.by': 'moda' }, unset: ['service.note'] }, { cas: annasCopy?.cas });

try {
  await bikes.patch('b-17', { set: { hourlyEur: 8 } }, { cas: bensCopy?.cas });
} catch (e) {
  if (e instanceof DocumentChangedError) out('ben', e.message); // a 409: reload and try again
}

const bike = await bikes.get('b-17');
out('bike.value', bike?.value);
${STOP}`,
      },
      {
        id: 'document-cas-counter',
        title: 'Rental numbers people can read out on the phone',
        intro:
          'Support asked for rental numbers a rider can read out on the phone instead of a UUID. A counter in the store hands them out atomically, so two pods never give the same number; they start at 1000, and a block of ten can be reserved at once.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/rental-number.ts
import { DocumentHost, documents } from '@leyyo/document';
${HARNESS}

${start()}
const counters = documents.get().collection('counters');

const first = await counters.increment('rental', { initial: 1000 });
out('first', first);
const second = await counters.increment('rental');
out('second', second);
const lastOfBlock = await counters.increment('rental', { delta: 10 }); // the import job takes ten
out('lastOfBlock', lastOfBlock);
${STOP}`,
      },
    ],
    nest: 'Each library has its own way (a `__v` field of Mongoose and `optimisticConcurrency`, a CAS of Couchbase, a condition expression of DynamoDB), written in each repository.',
  },
  {
    id: 'transactions',
    level: 'scale',
    label: 'Transactions',
    summary:
      '`transaction(work)` runs reads and writes of several documents, also of several collections, so that all of them happen or none: committed when `work` ends, rolled back when it throws, and its error thrown again as it is. A replace and a remove take the record read in the same transaction, so a document that changed meanwhile fails the transaction. Stores whose transactions are not interactive (DynamoDB’s `TransactWriteItems`, Firestore’s reads before writes) are buffered by the base (`BufferedTransaction`): the work reads through the store and its writes go out together at the end, guarded by what it read. `capabilities.hasTransactions` tells whether a store has them (the memory store: `{ hasUniqueIndexes: true, hasTransactions: true, hasDateType: false }`); Cosmos DB’s are inside one partition. On Couchbase a read in a transaction (`tx.get`) gives the document’s CAS, the same value `get` gives outside it. A document that another write changed between `tx.get` and `tx.replace` or `tx.remove` ends the transaction with `DocumentChangedError` (409, document-couchbase 2.0.35; a plain `DocumentStoreError` before), nothing written: the SDK does not run the work again then, so run the transaction again yourself; the repositories of `@leyyo/entity` do. On MongoDB (document-mongodb 2.0.35) a write conflict or a lost connection inside a transaction runs its work again, by the driver’s own retry up to 120 s, so the work may run more than once and must not call outside; a conflict that outlives it is `DocumentConflictError` (409).',
    examples: [
      {
        id: 'document-transactions',
        title: 'Two riders, one bike, one rental',
        intro:
          'Anna and Ben tapped “rent” on b-17 at the same moment. The rental is written and the bike taken in one transaction, so Ben’s rental does not stay behind when the bike turns out to be gone.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/rental.service.ts
import { ConflictError } from '@leyyo/core';
import { DocumentHost, documents } from '@leyyo/document';
${HARNESS}

${start()}
const store = documents.get();
const bikes = store.collection('bikes');
const rentals = store.collection('rentals');
await bikes.insert('b-17', { model: 'Trail Blazer', isFree: true }); // hide

function rent(rentalId: string, bikeId: string, user: string): Promise<string> {
  return store.transaction(async (tx) => {
    await tx.insert(rentals, rentalId, { bikeId, user });
    const bike = await tx.get(bikes, bikeId);
    if (bike?.value.isFree !== true) throw new ConflictError(\`Bike \${bikeId} is taken\`, { bikeId }); // undoes the insert
    await tx.replace(bikes, bike, { ...bike.value, isFree: false }); // fails if the bike changed since tx.get
    return rentalId;
  });
}

await rent('r-1', 'b-17', 'anna');
try {
  await rent('r-2', 'b-17', 'ben');
} catch (e) {
  if (e instanceof ConflictError) out('ben', e.message);
}

const all = await rentals.find({});
out('rentals', all.map((rental) => rental.key));
${STOP}`,
      },
    ],
    nest: 'A session of the library (`startSession` and `withTransaction` of MongoDB, `transactions.run` of Couchbase), passed by hand to every repository that takes part.',
  },
  {
    id: 'groups',
    level: 'scale',
    label: 'Groups, counts and sums',
    summary:
      '`aggregate(query)` groups the documents that match `where` by the fields of `groupBy` and gives each group its values: `count`, `sum`, `avg`, `min`, `max`, each under a name (`as`). `having` keeps the groups whose values match (numbers and null only), `orderBy` sorts by a field of the group or a value, and `limit` with `offset` windows them; `total` says how many groups match in all. MongoDB, Couchbase and Cosmos DB run it themselves; on a store that cannot, the base groups a scan of the documents.',
    examples: [
      {
        id: 'document-groups',
        title: 'Which shops earn their rent?',
        intro:
          'The founders meet on Monday to decide whether the Beşiktaş shop stays open. They want the rentals, the revenue and the average ticket of each shop that had more than one rental, the busiest first.',
        kind: 'run',
        logs: false,
        code: `// src/reports/shop-report.ts
import { DocumentHost, documents } from '@leyyo/document';
${HARNESS}

${start()}
const rentals = documents.get().collection('rentals');
// hide-start
await rentals.insert('r-1', { shop: 'kadikoy', eur: 12 });
await rentals.insert('r-2', { shop: 'moda', eur: 9 });
await rentals.insert('r-3', { shop: 'kadikoy', eur: 20 });
await rentals.insert('r-4', { shop: 'besiktas', eur: 7 });
await rentals.insert('r-5', { shop: 'moda', eur: 15 });
await rentals.insert('r-6', { shop: 'kadikoy', eur: 6 });
// hide-end

const report = await rentals.aggregate({
  groupBy: ['shop'],
  values: [
    { as: 'rentals', fn: 'count' },
    { as: 'revenue', fn: 'sum', path: 'eur' },
    { as: 'average', fn: 'avg', path: 'eur' },
  ],
  having: [{ as: 'rentals', op: 'gt', values: [1] }], // Beşiktaş had one: it drops out
  orderBy: [{ by: 'rentals', direction: 'desc' }],
});
out('report.total', report.total);
out('report.groups', report.groups);
${STOP}`,
      },
    ],
    nest: 'An aggregation pipeline of MongoDB or a N1QL query of Couchbase, written in the language of each store.',
  },
  {
    id: 'errors',
    principles: ['graceful-degradation'],
    level: 'scale',
    label: 'The errors of a store, by class',
    summary:
      'Every driver maps the errors of its library to the same classes, so a caller catches `DocumentExistsError` or `DocumentQuotaError`, never a code of MongoDB or a class of the Couchbase SDK. Only a store that cannot be reached is `DocumentUnavailableError` (503): a refused connection, a failed DNS lookup, a server that is down. A busy moment never takes the store down: a rate limit or a quota is `DocumentQuotaError` (429), a call that ran out of time on a connection that answers `DocumentTimeoutError` (504), another write that got in the way `DocumentConflictError` (409); a key that is taken is `DocumentExistsError` (409), a key that is not there `DocumentMissingError` (404), both with `key` and `collection` in their params. The Linux emulator of Cosmos DB answers a taken key with a 500 of its gateway instead of the 409; the driver reads the key, and a document there makes it `DocumentExistsError`. A path that is not dotted field names (`model; DROP`) is the developer error `leyyo.document.invalid-path`, since drivers put a path into a query as it is. A required store that is eager and cannot open stops the start; one that opens on its first call fails that call (`DocumentUnavailableError` for a server it cannot reach) and tries again on the next. An optional store (`.optional()`) that is down fails its calls at once until a background probe opens it again (1 to 30 seconds apart), while the rest of the service goes on. Which errors take a store down is decided once for every data source of the platform: only a store that cannot be reached, so a throttled or slow moment never makes a service give up on its database. The messages are the English defaults: when an error goes out in an answer, `errorTexts` of `@leyyo/core` gives it in the caller’s language if the service has a text for that class, its params filling the placeholders.',
    examples: [
      {
        id: 'document-errors',
        title: 'The same answers from MongoDB and from Couchbase',
        intro:
          'The catalog moved from MongoDB to Couchbase last spring, and the controller did not change: a bike added twice is still a 409 and an edit of a bike that is gone still a 404, with the same class, message and params.',
        kind: 'run',
        logs: false,
        code: `// src/catalog/bike.controller.ts
import { DocumentExistsError, DocumentHost, DocumentMissingError, documents } from '@leyyo/document';
${HARNESS}

${start()}
const bikes = documents.get().collection('bikes');
await bikes.insert('b-17', { model: 'Trail Blazer' }); // hide

try {
  await bikes.insert('b-17', { model: 'City Glide' }); // POST /bikes, the second time
} catch (e) {
  if (e instanceof DocumentExistsError) {
    out('error.message', e.message);
    out('error.params', e.params);
  }
}

try {
  await bikes.replace('b-99', { model: 'Volt' }); // PUT /bikes/b-99, retired last year
} catch (e) {
  if (e instanceof DocumentMissingError) out('missing', e.message);
}
${STOP}`,
      },
    ],
    nest: 'Each library throws its own errors (a `MongoServerError` with code 11000, a `DocumentExistsError` of the Couchbase SDK, a `ConditionalCheckFailedException`), mapped by hand in each repository.',
  },
  {
    id: 'indexes',
    level: 'scale',
    label: 'Collections and indexes, made by migrations',
    summary:
      "A store never makes collections or indexes when it connects: a service with ten pods would race to make them, and a running service would need rights it should not have. They are made by a migration of `@leyyo/document-migrate` (`documentMigrations.define({ connection, version, name, up })`), run once per version as a task (`leyyo run document.migrate`), recorded in a history collection of the store. `ensureCollection()` and `ensureIndex(index)` do nothing when they exist, so running a migration again is harmless; an index has its fields in order, may be `unique` (only where `capabilities.hasUniqueIndexes`, MongoDB) or partial (`where`), or a list index over the elements of one field (`isList`), for `includes` and `intersects`. A write that breaks a unique index fails with `DocumentExistsError` (409), whose `fields` names the fields of that index (MongoDB’s `keyPattern`, the memory store’s index) and `index` its name, never the values: a sign-up maps `e.fields.includes('email')` to its own error of the field, which the app shows under the e-mail box, instead of asking “is it free?” before the write, which races and tells strangers which addresses have accounts (the rules page tells the whole story). A store without unique indexes keeps a value unique by making it the key of a document of its own; a taken one fails the same way with `fields` empty, and the service knows which field that key stands for.",
    examples: [
      {
        id: 'document-indexes',
        title: 'One frame number, one bike',
        source: 'document-mono/docs/use-cases.md (document-u207), workspaces/base/README.md',
        intro:
          'Two bikes with the same frame number turned up after an import, and the insurance company asked which one was real. A unique index now refuses the second; it is made by a migration, never by the service when it starts.',
        kind: 'run',
        logs: false,
        code: `// src/migrations/0001-bikes.ts, with @leyyo/document-migrate:
// documentMigrations.define({ connection: 'main', version: 1, name: 'bikes', up })
import { DocumentExistsError, DocumentHost, documents, type DocumentBase } from '@leyyo/document';
${HARNESS}

async function up(db: DocumentBase): Promise<void> {
  const bikes = db.collection('bikes');
  await bikes.ensureCollection();
  await bikes.ensureIndex({ name: 'ux_bikes_frame', fields: ['frame'], unique: true });
  await bikes.ensureIndex({ name: 'ix_bikes_tags', fields: ['tags'], isList: true }); // for includes and intersects
}

${start()}
await up(documents.get()); // leyyo run document.migrate
await up(documents.get()); // a second run changes nothing

// src/catalog/bike-import.job.ts
const bikes = documents.get().collection('bikes');
await bikes.insert('b-17', { frame: 'WTU-0042', tags: ['mtb'] });
try {
  await bikes.insert('b-18', { frame: 'WTU-0042', tags: [] });
} catch (e) {
  if (e instanceof DocumentExistsError) out('error.params', e.params); // the index that said no and its fields, never the frame number
}
${STOP}`,
      },
    ],
    nest: 'Indexes in the schema of Mongoose (`autoIndex`, made by every instance at start) or by hand; migrations from a library of your choice.',
  },
  {
    id: 'dynamodb-indexes',
    principles: ['fail-fast'],
    level: 'scale',
    label: 'Indexes on DynamoDB: a global secondary index, and a Query through it',
    summary:
      'On DynamoDB (`@leyyo/document-dynamodb` 2.0.24) `collection.ensureIndex({ name, fields })` creates a global secondary index of the table (`UpdateTable`): the first field is its partition key, the second (when there is one) its sort key. A query is then a `Query` on the index when one fits it, and a scan with a filter otherwise.\n\n**Which index a query uses.** An index fits when the conditions of the top level (joined with AND) hold an equality (`eq`, `true`, `false`) on its first field; a condition on its second field narrows the query too (`eq`, `gt`, `gte`, `lt`, `lte`, `between`, `starts`). Among several the one that narrows most wins: an equality on the sort key, then a range on it, then the partition key alone, the name breaking a tie. Every condition stays in the `FilterExpression`, so a `Query` answers exactly what the scan would. Without a fitting index, inside an `or` or an `any`, and for `in`, the query is a scan as before.\n\n**What an index changes.** A `Query` on an index is eventually consistent, since DynamoDB refuses `ConsistentRead` on a global secondary index; a read that asks for consistency (`isConsistent: true`) never uses one and scans the table, and `get`, `getMany` and every scan stay strongly consistent. A document whose field is missing, `null`, a list or an object is not in the index; only an equality on the first field uses it, which never matches such a document, so nothing is lost, and a query that must find them (`undefined`, `null`, `not-eq`) scans. The index holds a copy of every item (projection `ALL`), so a write costs one more write per index; its billing mode is the table’s. The order never comes from the index: a sorted query reads through it and is sorted by the base, within the scan limit, which then counts only the documents of its key, and `count` counts the documents of the index’s key on the server. A third field and the conditions of a partial index (`where`) are left out, a list index (`isList`) makes nothing, and `unique` is refused.\n\n**How it is kept.** Each indexed path has a copy next to the body, `ix.{path}`, written with every write of the item (also in transactions), a text for every scalar (`s:`, `n:` in a form that sorts as numbers do, `b:0` / `b:1`). `ensureIndex` waits until the index is `ACTIVE` (`indexWaitMs`, 10 minutes; past it `DocumentTimeoutError`, and the next call goes on; `0` waits without a limit), lets it settle, gives the documents written before their copies, then marks the index ready; queries use it only once it is ready, so a half-filled index never hides documents. An index with the same fields is left alone; one of the same name with other fields is `leyyo.document.dynamodb.index-differs`. DynamoDB builds one index of a table at a time, so calls for the same table run one after the other. An index made by other code is never used and never touched.\n\n**Rights.** A store reads a table’s indexes on its first read or write of the table and again every `indexRefreshMs` (60 s), so the runtime role needs `dynamodb:DescribeTable`; `ensureIndex` also needs `dynamodb:UpdateTable`, which belongs to the migration, not the service.\n\n**Settling, while other processes write.** A process that was already writing learns a new index only when it reads the indexes again, up to `indexRefreshMs` later, and writes without the copies until then. So `ensureIndex` fills a new index only once `indexRefreshMs` and the allowance of a write under way (the same again, at least 100 ms and at most 5 s) have passed since it first saw the index: 65 s by default, counted while DynamoDB builds the index, so a large table pays nothing extra and a small one waits about a minute, once per index. By then every writer copies the paths itself, the fill reaches everything written before, and only then readers use the index. Every process that writes a table runs with the same `indexRefreshMs` as the one that creates its indexes, or a shorter one. A write that takes longer than that from reading the indexes to its answer (retries of a throttled table) reads them again and writes the copies of an index that came in between itself, under the document’s CAS. What is left, a process that dies in that moment or a write DynamoDB applied after its caller gave up on it, is mended by `collection.fillIndexes()`, which writes the copies of every document again.\n\n**The fill.** It reads the table in `indexFillSegmentCount` parallel segments (8; 1 to 64), page by page, and writes only the documents whose copies differ, each under its CAS: a document that changes in between is read again, never overwritten. More segments fill a large table faster and use more of its capacity at once; a segment that fails stops the others and fails the call, and the next call starts the fill again. The keys: `DOCUMENT_DYNAMODB_INDEX_WAIT_MS` (600000), `DOCUMENT_DYNAMODB_INDEX_REFRESH_MS` (60000) and `DOCUMENT_DYNAMODB_INDEX_FILL_SEGMENT_COUNT` (8). A new index settles about 65 s before it is filled (`indexRefreshMs`), also on an empty table, so that every process writing the table knows it; indexes asked at once settle side by side (`capabilities.hasConcurrentIndexes` of `@leyyo/record-dynamodb`), and `entitySchema` of `@leyyo/entity` asks for all of them together (entity 2.0.138, record 0.1.22): ten indexes on empty tables of DynamoDB Local took 69 s instead of 652 s one by one. DynamoDB itself still builds the indexes of one table in turn. Ask for several with `ensureIndexes([...])` (document 2.0.53): at once where the store has `hasConcurrentIndexes` (DynamoDB), else one after the other, and at once one that fails stops no other. For a new table give the indexes to `ensureCollection(indexes)` too: DynamoDB then makes them with the table, where it adds them to an existing one in turn; `ensureIndexes` follows with the same list and lets them settle. `leyyo run entity.schema` does both.',
    examples: [
      {
        id: 'document-dynamodb-indexes',
        title: 'Open orders above 100, without a scan of the whole table',
        intro:
          'The orders table on DynamoDB grew past its scan limit, and the support list of open orders above 100 began to fail. A migration creates an index on the status and the total; the same `find` then runs as a `Query` on it, eventually consistent.',
        source: 'document-mono workspaces/dynamodb/README.md "Indexes"',
        kind: 'code',
        code: `// src/migrations/0004-orders-status.ts: the migration's role has dynamodb:UpdateTable
import { DOCUMENT_DYNAMODB_CONFIG, DocumentDynamodb } from '@leyyo/document-dynamodb';

export async function up(db: DocumentDynamodb): Promise<void> {
  // waits until ACTIVE, lets it settle (65 s by default), fills it in parallel, then marks it ready
  await db.collection('orders').ensureIndex({ name: 'ix_orders_status_total', fields: ['status', 'total'] });
}

// src/main.ts: the store, kept with its driver type
export const store = DocumentDynamodb.create().configure(DOCUMENT_DYNAMODB_CONFIG).attach(); // DOCUMENT_DYNAMODB_*

// src/commands/fill-order-indexes.ts: after a writer died between reading the indexes and its answer
await store.collection('orders').fillIndexes(); // DOCUMENT_DYNAMODB_INDEX_FILL_SEGMENT_COUNT segments in parallel

// src/support/open-orders.service.ts: the runtime role needs dynamodb:DescribeTable
const orders = store.collection('orders');
// A Query on the index: status is its partition key, total narrows its sort key
await orders.find({
  where: [
    { path: 'status', op: 'eq', values: ['open'] },
    { path: 'total', op: 'gte', values: [100] },
    { path: 'owner.id', op: 'eq', values: ['u1'] }, // the filter
  ],
});`,
      },
    ],
    nest: 'A global secondary index made in the console or by infrastructure code, and each query written by hand as a `Query` with its `KeyConditionExpression` or as a `Scan`.',
  },
  {
    id: 'scan',
    level: 'extend',
    label: 'What a store cannot answer: the scan of the base',
    summary:
      'Not every store answers the whole AST: DynamoDB has no `ends` or `matches`, Firestore no `contains` and no order over several fields without an index. A driver says what it runs itself (`splitWhere`, `canOrder`, `canGroup`), and the base evaluates the rest over a scan of the documents the native part found, so a caller writes one query for every store. A scan reads at most `scanLimit` documents (10 000 by default, from the options or the config); a query that would read more fails with `DocumentScanLimitError` (422) instead of reading a table into memory, and the first scan of each shape is logged, so a developer sees which queries need an index or a better condition. The limit is a decision against surprises: a scan holds what it reads in memory, so a query too wide for its store fails loudly (422, the caller’s query, not a bug of the code) instead of quietly reading a table into a pod.',
    examples: [
      {
        id: 'document-scan',
        title: 'A query DynamoDB cannot run, until the table grows',
        intro:
          'The search “models ending in City” has no DynamoDB expression, so the base scans and filters. That is fine for a handful of bikes and wrong for a million, so the scan has a ceiling. Here `isNarrow` makes the memory store answer nothing itself, like such a store, with a ceiling of three documents.',
        kind: 'run',
        logs: false,
        code: `// src/catalog/bike-search.service.ts
import { DocumentHost, DocumentScanLimitError, documents } from '@leyyo/document';
${HARNESS}

${start('{ isNarrow: true, scanLimit: 3 }')}
const bikes = documents.get().collection('bikes');
await bikes.insert('b-1', { model: 'City Glide' }); // hide
await bikes.insert('b-2', { model: 'Volt City' }); // hide

const endsInCity = { where: [{ path: 'model', op: 'ends' as const, values: ['City'] }] };
const found = await bikes.find(endsInCity); // the base scans both bikes and keeps the match
out('found', found.map((bike) => bike.key));

// A few imports later
await bikes.insert('b-3', { model: 'Trail Blazer' }); // hide
await bikes.insert('b-4', { model: 'Glide Mini' }); // hide
try {
  await bikes.find(endsInCity);
} catch (e) {
  if (e instanceof DocumentScanLimitError) out('error.params', e.params); // time for an index or a better condition
}
${STOP}`,
      },
    ],
    nest: 'No such layer: a query a store cannot run is rewritten for it by hand, or filtered in memory with no limit.',
  },
  {
    id: 'connection-scope',
    level: 'scale',
    label: 'Connection scope: one client for the process',
    summary:
      '`connectionScope` of the options (`DocumentConnectionScope`, a literal whose values `DocumentConnectionScopeItems` lists: `process` and `request`) says how long the client lives. `process`, the default, opens it once (at bootstrap when the store is eager, else on its first call) and shares it with every call until shutdown, so `native` is one object for the process. `request` is for runtimes that forbid reusing a socket across requests (Cloudflare Workers): one client per request, so `native` belongs to the request that reads it and is never kept in a field or across requests. `store.connectionScope` tells the scope, once the config is loaded for a store that reads its config. It is given in code only (`.configure({ connectionScope })`): no driver config reads it, since it follows the runtime, not the deployment. Every driver runs `process` only today (Couchbase, MongoDB, Firestore, DynamoDB, Cosmos DB and the memory store); `request` on one is the developer error `leyyo.document.unsupported-scope`, never ignored: at `.attach()` for options in code, or at start when a driver turns the values of its config into options that ask for it. A driver that runs per request adds `request` to its `connectionScopes`. The scope does not change when a store opens: a `process` store is still left for its first call unless it is eager. The edge runtimes page tells what else a Worker needs. A store of the `request` scope never opens at start, also on a driver that opens at start by default: `eager: true` in its options, or `DOCUMENT_{DRIVER}_EAGER` in its driver’s config, is the developer error `leyyo.document.eager-request`, at `.attach()` for options in code or at start for a config, and `DOCUMENT_EAGER=true` fails the start with it too while such a store is attached.',
    examples: [
      {
        id: 'document-connection-scope',
        title: 'The catalog store on a Worker, not yet',
        intro:
          'The team tries the catalog store with one client per request, as a Worker would need. No driver runs that way yet, so the attach refuses it instead of sharing a socket the runtime forbids.',
        source: 'document-mono workspaces/base/README.md "Connection scope"',
        kind: 'run',
        logs: false,
        code: `import { DocumentConnectionScopeItems, DocumentHost, documents } from '@leyyo/document';
import { testTool } from '@leyyo/core/testing'; // hide
${HARNESS}

out('scopes', DocumentConnectionScopeItems);
${start()}
out('connectionScope', documents.get().connectionScope); // process: one client for the process

// one client per request: no driver runs it today
out('request', testTool.codeOf(() => DocumentMemory.create().configure({ connectionScope: 'request' }).attach()));
${STOP}`,
      },
    ],
    nest: 'A client made in a provider lives as long as the module; a per-request client is written by hand.',
  },
  {
    id: 'own-driver',
    principles: ['solid-o', 'solid-l'],
    level: 'extend',
    label: 'A driver of your own',
    summary:
      'A store the platform has no driver for gets one by extending `DocumentBase` and `DocumentCollection`, with a setup class of `DocumentSetup`: the driver opens and closes its library’s client (`open`, `shut`, never `connect` or `close`, which the base keeps for the hooks and the lifecycle), reads and writes documents (`readOne`, `writeNew`, `writeReplace`, ...), compiles the native part of a query and maps its library’s errors to the classes of the area (`mapError`). The base gives it the rest: the pool, the lifecycle, health checks, metrics, hooks, the checks of every query, patches and buffered transactions for stores that lack them, and the scan. `documentSuite` of `@leyyo/document-testing` is the shared suite every driver passes, so a new one proves it behaves like its siblings. A driver says in `static defaultEager` whether its stores open at the start when neither their `eager` nor `DOCUMENT_EAGER` decides: `false` on `DocumentBase`, `true` on `DocumentMemory`, which opens nothing real; it loads its SDK in `open` with `await import(...)` and re-exports it from its `/sdk` entry only.',
    examples: [
      {
        id: 'document-own-driver',
        title: 'A driver for the store a partner runs',
        intro:
          'A partner keeps its bikes in a store we have no driver for. A driver writes the reads, the writes and the native part of a query; the memory store of `@leyyo/document/testing` is a complete one to read.',
        kind: 'code',
        code: `// packages/document-acme/src/document-acme.ts
import { DocumentBase, DocumentCollection, DocumentSetup, type DocumentCapabilities, type DocumentOptions } from '@leyyo/document';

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

// packages/document-acme/test/acme.test.ts: what every driver passes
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
  {
    method: '.attach()',
    takes:
      'adds the store to the pool; it opens at bootstrap when `eager` (the memory store by default), else on its first call',
  },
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
  {
    member: 'store.ping()',
    does: 'answers when the store does; the health check uses it once the store is open (before, `UP` with `connection: idle`)',
  },
  {
    member: 'store.connect(), store.native',
    does: 'opens a store left for its first call; the SDK’s client once open (before, `leyyo.document.not-open`)',
  },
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
    does: 'run by a migration, never on connect; on DynamoDB a global secondary index, and `fillIndexes()` writes the copies of every document again',
  },
];
