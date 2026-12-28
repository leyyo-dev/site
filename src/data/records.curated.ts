/**
 * The records page (`/records/`), in four parts: what it is (the packages, the calls of a
 * collection, the stores and what each does natively, the other names); a record store attached by
 * name, a collection of system records, read-change-write, queries on indexes; work that waits
 * (claims, expiry, the clock), who makes the schema, the databases, the lifecycle with its health
 * check and the connection scope; a feature store on it, testing, a driver of your own and what
 * is not built yet. From the READMEs of leyyo/record-mono and `docs/stores.md` (sections 3 to 3.5)
 * of leyyo/common-mono. The examples run `@leyyo/record` on its memory store; each is run as it is
 * shown by `npm run examples:generate records` (`commands/examples.cjs`, a process per example),
 * and its outputs go into `records.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

/** The test application of an example: the memory record store `main` (hidden on the page). */
const appOf = (store = 'MemoryRecordStore.create().attach()', config = ''): string =>
  `const app = await testKit.app({ classes: [RecordStoreHost], ${config}setup: () => void ${store} }); // hide`;

/** The imports every example hides. */
const HIDDEN = `import { RecordStoreHost } from '@leyyo/record'; // hide
import { MemoryRecordStore } from '@leyyo/record/testing'; // hide
import { testKit } from '@leyyo/test'; // hide`;

export const RECORDS_SECTIONS: readonly PiiSink[] = [
  {
    id: 'stores',
    level: 'build',
    principles: ['fail-fast'],
    label: 'A record store, attached by name',
    summary:
      "A record store is a named connection to a database and its collections. It is attached once in `main.ts`, `main` when no name is given, on a connection the service already has: `PostgresRecordStore.create().database('main').attach()` puts the record store `main` on the SQL connection `main`, `MongoRecordStore.create().store('main').attach()` on a document store. Everything that keeps records finds it by that name: the repositories of `@leyyo/entity`, and every feature that keeps system records (locks, delayed jobs, sessions, webhook deliveries).\n\n**Finding a store.** `recordStores.get(name?)` answers the store or stops with the developer error `leyyo.record.store.not-found`, which lists the names that are attached; `recordStores.find(name?)` answers `undefined` instead, and `recordStores.list()` every store. Two stores of one name are `leyyo.record.store.duplicate-name`, a name that is not kebab-case `leyyo.record.store.invalid-name`, an option of a setup given twice `leyyo.record.store.repeated-option`, and a setup changed after its `attach` `leyyo.record.store.attached`.\n\n**What a store says about itself.** `store.name`, `store.tech` (`postgres`, `mongodb`, `memory`), `store.connectionScope`, and two lists of capabilities. `store.capabilities` is what the database does natively: `hasUniqueIndexes` and `hasTransactions`. `store.recordCapabilities` is how it gives the three things a record collection may need, `claimDue`, `expire` and the `clock`: `native`, `fallback` or `none` (`StoreCapabilityMode`). A feature never guesses: it asks, and a store without what it needs stops the start.\n\n**The lifecycle.** `RecordStoreHost` joins the application when `@leyyo/record` is imported: it opens every attached store at bootstrap, where one that cannot open fails the start, and closes them at shutdown. The memory store of `@leyyo/record/testing` is for tests and the first days; it loses its records with the process.\n\n**Durability.** A store is `durable` (it keeps its records across a restart of its database: every SQL and document store, and the memory store as their stand-in in tests) or `ephemeral` (it may lose them: a cache without disk). A collection says how long its records must live with `durability`: `durable` by default, so an `ephemeral` store stops its first use with `leyyo.record.store.ephemeral` (the outbox, flow runs, delayed jobs, scheduler runs, webhook deliveries); `durability: 'ephemeral'` takes either, for state that may be lost (locks, idempotency keys, rate counters, sessions). An adapter says its own with the `durability` getter of `RecordStore`.",
    examples: [
      {
        id: 'records-stores',
        title: 'Two stores of the rentals service, and what each can do',
        intro:
          'The rentals service keeps its working records in `main` and its audit trail in a store of its own, `audit`. Before the team picked a database for either, they ran on the memory store and read what a store says about itself; the same calls answer for PostgreSQL or MongoDB. A name nobody attached stops with an error that lists the ones that are.',
        kind: 'run',
        logs: false,
        code: `// src/main.ts
import type { DeveloperError } from '@leyyo/core';
import { recordStores } from '@leyyo/record';
import { MemoryRecordStore } from '@leyyo/record/testing';
import { RecordStoreHost } from '@leyyo/record'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [RecordStoreHost], setup: () => { // hide
MemoryRecordStore.create().attach(); // the record store \`main\`
MemoryRecordStore.create('audit').attach();
} }); // hide

const main = recordStores.get();
out('main', { name: main.name, tech: main.tech, connectionScope: main.connectionScope });
out('capabilities', main.capabilities);
out('recordCapabilities', main.recordCapabilities);
out('names', recordStores.list().map((s) => s.name));
out('find', recordStores.find('reports'));
try {
  recordStores.get('reports');
} catch (e) {
  const error = e as DeveloperError;
  out('error', error.code);
  out('params', error.params);
}
await app.stop(); // hide`,
      },
    ],
    nest: 'A module per ORM or driver, each with its own connection options and injection token; nothing names what a database can or cannot do.',
  },
  {
    id: 'collections',
    level: 'build',
    label: 'A collection of system records',
    summary:
      'Some records are not entities: the leases of a lock, the answers kept for an idempotency key, the parts of an upload. A feature keeps them for itself and needs none of what a repository adds (cache, events, outbox, history, trash, isolation, schema versions), but it still wants to run on whatever database the service has. `RecordCollection.define({ namespace, name, store, indexes, ttl, claims })` gives it a typed collection on a record store (`main` when left out), so it writes no SQL and no document driver of its own.\n\n**Names.** The table or collection is `{prefix}{namespace}_{name}`: `leyyo_rentals_unlock_codes`. The prefix is `RECORD_TABLE_PREFIX` (`RecordsConfig`), `leyyo_` by default, snake_case ending with `_`, or empty. Indexes are `ix_{table}_{index}`. Every part is snake_case and every name at most 63 characters (`RECORD_MAX_NAME`, PostgreSQL’s limit, the shortest of the databases): a name that breaks it is the developer error `leyyo.record.invalid-name` at `define`, a prefix of another form `leyyo.record.invalid-prefix` at the start, a store name that is not kebab-case `leyyo.record.invalid-store`, and an index of a wrong form `leyyo.record.invalid-index`.\n\n**A record.** It comes as `{ key, value, revision }` (`SystemRecord`): the key the feature chose, its JSON value, and the revision, the store’s compare-and-set value. `get(key)` answers the record or `undefined`. `insertIfAbsent(key, value)` answers `{ isInserted, record }`: it inserts, or returns the record that is there. `update(key, value, revision)` and `remove(key, revision?)` write at the revision that was read, and throw `RecordConflictError` (409) when someone else wrote or removed the record since; `remove` without a revision removes it as it is.\n\n**`start()`.** Called at bootstrap after the stores opened, it finds the store and checks what the collection needs of it: a TTL or claims need the clock, a TTL `expire`, claims `claimDue`. A store that has `none` of one stops the start with `leyyo.record.store.no-capability`. In development and test it also makes the table (see “Who makes the tables and indexes”). A collection used without `start` finds its store on first use, without the checks.\n\n**Config first.** The table prefix is read from the config, so a script or a test that uses a collection outside an application loads the config first (`config.load(...)`, as `lifecycle.start` does); otherwise the first use fails with “Config is read before it is loaded”.\n\n**Many at once.** `insertMany(entries)` is `insertIfAbsent` of each `{ key, value }`, in order: in one transaction, all or none, where the store has them; else one by one. It writes one statement per record; a native multi-row insert is added when a measurement asks for it.',
    examples: [
      {
        id: 'records-unlock-code',
        title: 'An unlock code used twice at the dock',
        intro:
          'A rider without a phone signal gets a six-digit code from the desk and types it at the dock; it lives two minutes and opens the bike once. A dock on a weak connection sent the same code twice, and both requests read it. The code is a record of the rentals service, not an entity, and the remove at the revision read lets only one of them open the bike.',
        kind: 'run',
        code: `// src/rentals/unlock-codes.ts
import { RecordCollection, RecordConflictError, type StoreValue } from '@leyyo/record';
${HIDDEN}

interface UnlockCode extends StoreValue {
  bike: string;
  rider: string;
  expiresAt: number; // milliseconds since the epoch, by the store's clock
}

const unlockCodes = RecordCollection.define<UnlockCode>({
  namespace: 'rentals',
  name: 'unlock_codes', // the table is leyyo_rentals_unlock_codes
  ttl: 'expiresAt',
});

${appOf()}
await unlockCodes.start(); // at bootstrap; a development run makes the table here

// the desk gives Arjun a code for b-17, two minutes long
const now = await unlockCodes.now();
await unlockCodes.insertIfAbsent('482913', { bike: 'b-17', rider: 'r-arjun', expiresAt: now + 120_000 });

// the dock: unknown, expired or used codes open nothing
async function redeem(code: string): Promise<string | undefined> {
  const found = await unlockCodes.get(code);
  if (found === undefined) return undefined;
  try {
    await unlockCodes.remove(code, found.revision);
    return found.value.bike;
  } catch (e) {
    if (e instanceof RecordConflictError) return undefined; // the other request used it
    throw e;
  }
}

out('opened', await Promise.all([redeem('482913'), redeem('482913')]));
await app.stop(); // hide`,
      },
    ],
    nest: 'A table and its statements written per feature and per database, or a Redis key that a restart loses.',
  },
  {
    id: 'modify',
    level: 'build',
    label: 'Read, change, write: `upsert` and `modify`',
    summary:
      'A counter, a set of ids, a status that moves forward: steps that write a record from its last value. Two pods doing it at once with a plain read and write lose one of the changes. `modify(key, change)` reads the record, hands its value (`undefined` when it is missing or expired) to `change`, and writes what comes back under the revision it read: it inserts when nothing was there, replaces otherwise, and removes the record when `change` returns `undefined`.\n\n**A lost race runs again.** When another writer got there first, `modify` reads again and calls `change` again, up to 10 times in all, and then throws the `RecordConflictError`. So `change` is a pure function of the value it gets: no call to another service, no counter of its own inside it. Writers at once lose no change, on every store, because the write is a compare-and-set and not a database feature that only some have.\n\n**`upsert(key, value)`** is `modify` with a value that does not depend on the last one: it writes the record whether or not one is there, and answers it with its new revision.\n\n**Why no `increment`.** One call covers counters, sets and every other read-change-write step, without an operation per database to keep the same everywhere. A native increment would be added only if a measurement asked for it.',
    examples: [
      {
        id: 'records-modify',
        title: 'Rides counted per dock, by eight requests at once',
        intro:
          'Velo shows how many rides started at each dock today. The first version read the counter, added one and wrote it back, and on a busy morning the screen stood at 31 when 40 bikes had left: requests on different pods overwrote each other. With `modify` each of them writes under the revision it read and goes again when it lost. `upsert` keeps the dock’s last heartbeat, where only the newest value matters.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/dock-counters.ts
import { RecordCollection, type StoreValue } from '@leyyo/record';
${HIDDEN}

interface DockCounter extends StoreValue {
  rides: number;
}
interface DockHeartbeat extends StoreValue {
  firmware: string;
  seenAt: number;
}

const dockCounters = RecordCollection.define<DockCounter>({ namespace: 'rentals', name: 'dock_counters' });
const dockHeartbeats = RecordCollection.define<DockHeartbeat>({ namespace: 'rentals', name: 'dock_heartbeats' });

${appOf()}
await dockCounters.start();
await dockHeartbeats.start();

// eight bikes leave dock d-4 at the same moment
const key = 'd-4::2026-12-07';
const rideStarted = () => dockCounters.modify(key, (c) => ({ rides: (c?.rides ?? 0) + 1 }));
await Promise.all(Array.from({ length: 8 }, rideStarted));
out('counter', (await dockCounters.get(key))?.value);

// the day is over: a change that returns undefined removes the record
out('removed', await dockCounters.modify(key, () => undefined));

// a heartbeat: the newest value, whether or not one was there
await dockHeartbeats.upsert('d-4', { firmware: '2.0', seenAt: 1_796_630_400_000 });
const last = await dockHeartbeats.upsert('d-4', { firmware: '2.1', seenAt: 1_796_630_460_000 });
out('heartbeat', last.value);
await app.stop(); // hide`,
      },
    ],
    nest: 'A transaction with a row lock, an atomic update of the driver, or a Redis `INCR`: one per database, written by the application.',
  },
  {
    id: 'transactions',
    level: 'build',
    label: 'Several records or none: `join` and `transaction`',
    summary:
      'Some steps write two records that must not part: a ride and the mark that its bike is taken, a job and the note that it was queued. A collection joins a transaction of its record store with `join(tx)`: its reads see the transaction’s own writes, and its writes happen with the rest of the transaction or not at all. Several collections of one store join the same transaction, opened with `recordStores.get().transaction(async (tx) => ...)`; one collection alone opens its own with `collection.transaction(async (view) => ...)`.\n\n**The view.** `join` gives a `RecordTransactionView` with `get`, `insertIfAbsent`, `update`, `remove`, `upsert` and `modify`, as the collection has them; an expired record reads as missing there too. Writes return no revision, since the database gives it at the commit: `insertIfAbsent` answers `isInserted` and the value (`RecordTransactionInsert`), and the record is read after the commit when its revision is needed.\n\n**Nothing runs again inside.** A record at another revision, or gone, is a `RecordConflictError` that rolls the whole transaction back, also when the database finds the race only at the commit. `modify` there calls `change` once. The caller runs the transaction again if it wants to, with work that depends only on what it reads inside.\n\n**One store.** A collection joins only a transaction of its own store; another one is the developer error `leyyo.record.foreign-transaction`. A store without transactions (the ClickHouse replica) refuses `transaction` with `leyyo.record.store.no-transactions`, and `store.capabilities.hasTransactions` says which have them.\n\n**For a feature’s own records.** An area whose records must be written with the caller’s own work takes the caller’s transaction and joins it, instead of writing on its own afterwards.\n\n**Counters in a transaction.** `increment` always runs outside the open transaction, on a connection of its own: a counter in it would block every other writer until the commit, and a rollback leaves a gap in the numbers. Since `@leyyo/sql` 2.0.60 the pool keeps one connection free for such work, so counters in many transactions at once wait their turn; a pool of one has none to leave, and the work fails with `leyyo.record.sql.pool-too-small` (`@leyyo/record` 0.1.28). With an older `@leyyo/sql`, keep `pool.max` above the number of transactions open at once, or count before the transaction. Nor can it wait for the locks of its own transaction: `increment` of a counter whose row the transaction holds is `leyyo.record.sql.counter-in-transaction`.',
    examples: [
      {
        id: 'records-transactions',
        title: 'A ride and its bike mark, written together or not at all',
        intro:
          'Starting a ride writes two records: the ride, and a mark that the bike is out. Once the mark was written and the ride failed on a full dock check, and the bike b-7 stayed “out” for a day with nobody on it. Both writes now join one transaction: when the work throws, neither is there.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/ride-start.ts
import { ConflictError } from '@leyyo/core';
import { RecordCollection, recordStores, type StoreValue } from '@leyyo/record';
${HIDDEN}

interface Ride extends StoreValue {
  bike: string;
  rider: string;
}
interface BikeMark extends StoreValue {
  ride: string;
}

const rides = RecordCollection.define<Ride>({ namespace: 'rentals', name: 'rides' });
const bikeMarks = RecordCollection.define<BikeMark>({ namespace: 'rentals', name: 'bike_marks' });

${appOf()}
await rides.start();
await bikeMarks.start();

const startRide = (id: string, bike: string, rider: string) =>
  recordStores.get().transaction(async (tx) => {
    const mark = await bikeMarks.join(tx).insertIfAbsent(bike, { ride: id });
    if (!mark.isInserted) {
      return false; // the bike is out already
    }
    if (rider === 'u-blocked') {
      throw new ConflictError('the rider may not rent', { rider }); // any failure of the work
    }
    await rides.join(tx).upsert(id, { bike, rider });
    return true;
  });

out('emma', await startRide('r-1', 'b-7', 'u-emma'));
out('same bike', await startRide('r-2', 'b-7', 'u-liam'));

// the work fails after the mark was written: the mark is undone with it
await startRide('r-3', 'b-9', 'u-blocked').catch(() => undefined);
out('mark of b-9', await bikeMarks.get('b-9'));
out('ride r-3', await rides.get('r-3'));

// one collection alone: read and change in one transaction
await rides.transaction(async (view) => {
  const found = await view.get('r-1');
  if (found !== undefined) {
    await view.upsert('r-1', { ...found.value, rider: 'u-liam' }); // Emma hands the bike over
  }
});
out('r-1', (await rides.get('r-1'))?.value);
await app.stop(); // hide`,
      },
    ],
    nest: 'A transaction of the ORM or the driver, with the session passed by hand to every call that must be in it.',
  },
  {
    id: 'queries',
    level: 'build',
    principles: ['fail-fast'],
    label: 'Queries on indexes, pages and counts',
    summary:
      'The queries of a feature are known before they run, so a collection declares them as indexes and `find` reads only through those: `find({ where, orderBy, limit, offset?, after?, select? })`. A condition is `{ path, op, values }` with the filter operators of `@leyyo/entity-types` (`eq`, `in`, `gt`, `lte`, `between`, ...), the conditions joined with AND; an order is `{ path, direction }`.\n\n**Indexed fields only.** A condition or an order on a field that no index of the collection covers is the developer error `leyyo.record.not-indexed`, on every store, the memory one too. A query that would scan a table in production fails in the first test instead. `limit` is needed, from 1 to 1000 (`RECORD_MAX_LIMIT`; `leyyo.record.invalid-limit`).\n\n**Pages.** `offset` is a whole number from 0 (`leyyo.record.invalid-offset`), given together with an `orderBy`; `count(where?)` with the same conditions is the total of the list. Both see only the live records: one past its TTL is left out. Every store ends the order of a find with the key of the record, so the pages of an ordered find never skip or repeat a record that did not change between them, also when many records share the values of the `orderBy`; the caller adds no field. The key runs in the direction of the last `orderBy` term (`storeMatcher.keyDirection(orderBy)`, record 0.1.21): the ties of a descending order come greater key first. A store of your own that gets `after` and answers a page with the record of its place is the developer error `leyyo.record.store.ignored-after`, which names the store whose find reads no `after`. Before, SQL Server 2025, PostgreSQL 16 and MySQL 8.4 lost and repeated records so. A find without an `orderBy` promises no order and no stable pages, and no sort is added to it; a paged list gives an `orderBy`.\n\n**`select`.** `select` reads only the given dotted paths of each record, indexed or not, with its key and its revision. The document stores push it down; the SQL stores build the cut record in SQL, so only those paths cross the network. A record read so can still be removed, by its revision or without one.\n\n**Indexes.** An index is `{ name, fields, unique?, where? }`: `unique` on a store with `hasUniqueIndexes` (a write that breaks it is `StoreExistsError`, with `index` in its params; a store without them refuses the index, `leyyo.record.store.no-unique-indexes`), and `where` for a partial index over the records that match. The TTL field is indexed as `ttl` and the due field of the claims as `due` by themselves.\n\n**Indexes the database reads.** The SQL stores write the index and the statements with the same expressions of a field, from one place in each driver, so the planner matches them: an equality or a range on the first fields of an index and an ascending `orderBy` on the next ones come off the index without a sort on PostgreSQL, MySQL, SQL Server, Oracle and SQLite. The planner still decides: SQL Server took the index at 20 000 records, not at 4 000, and Oracle needs the statistics of the table, with a histogram on the index columns for a common value. The limits: on MySQL and SQL Server a string is sorted by its first 250 characters, on Oracle by its first 1000 bytes, so longer strings that share them come in no promised order; a descending page still sorts everywhere but on PostgreSQL; a negation, the string operators and a condition inside an `any` use no index. An index made by an older version stays as it is: the store says so once at the start, as the developer warning `leyyo.record.changed.index`, and goes on; drop it in a migration and run `leyyo run core.schema` to make it anew.\n\n**Index drift.** An index counts as changed also when its declaration changed since it was made, another list of fields under the same name: the SQL stores compare what the catalog of the database tells with the declaration and give the same warning. PostgreSQL compares the paths of the fields in their order, the key column at the end, `UNIQUE` and the paths of the conditions; MySQL three key parts per field with the path of each, uniqueness and whether it has conditions; SQLite the whole statement from its columns on; SQL Server three computed columns per field with the path of each; Oracle only the number of columns and uniqueness, so a list of as many other fields is not told there. Such an index is still correct (a unique one still guards), but the finds may not read it. PostgreSQL, MySQL and SQLite are run on their databases; the catalog forms of SQL Server and Oracle are written from their documentation and tested on samples only.\n\n**Keyset pages.** A loop over a set that changes while it is read (a sweep that removes or rewrites what it reads) pages by `after` instead of `offset`. `find` with `after` gives the records strictly after a place in the order of the query: the `orderBy` fields with their directions, then the key ascending. The place, `StoreAfter`, is `{ values, key }` of the last record read, one value per `orderBy` term; `storeMatcher.position(last, orderBy)` makes it. Nothing before the place moves the page: a record that leaves an earlier page, the record of the place itself being removed, an insert before it. No record that stays is skipped or read twice, and one written behind the place is read when its turn comes. `after` needs an `orderBy`; together with an `offset`, with another number of values than the order has terms, with an empty key or a value that is no JSON value, it is the developer error `leyyo.record.store.invalid-after`. With a `select`, the `orderBy` paths must be among the selected ones for the place to be made. A field the record does not have is `undefined` in the place, another place than `null`, so a place kept as JSON (a cursor handed to a client) must keep which values were missing: `JSON.stringify` writes `undefined` in an array as `null`.\n\n**Where the place is sought.** The SQL stores and the memory store compare the place in the statement, over the same key expressions the `ORDER BY` and the index use, so an index of the condition and the order is read from the place on, without a sort. Measured with an index `(state, n)`, `state = ?` ordered by `n`, a page of 20: PostgreSQL 16 an `Index Scan` with `state = ? AND n >= ?` as its index condition (0.06 ms over 20 000 rows), MySQL 8.4 an `Index range scan` without a filesort, SQLite an index search without a temporary B-tree; SQL Server and Oracle are checked on a fake database only. A descending first order term has no such bound: the index still gives the order and the rows before the place are filtered. The stores on `@leyyo/document` hand the place to the document layer (2.0.47 and later), which seeks where its database can; the document store page has the table per database. A store of your own gets the `after` of the query in `readQuery` and answers it itself.\n\n**Groups.** The groups of an `aggregate` with a `groupBy` come in a total order whenever the query has an `orderBy`, a `limit` or an `offset`: the `groupBy` paths the order does not name end it, ascending, in every store. So groups that are equal in the order keep their places between two pages, and a window without an order is a window of the groups by their keys. A group read with none of the three promises no order.\n\n**Big records on MySQL.** An ordered read never fails for the size of its records. Where an index gives the order nothing is sorted, but the database sorts a descending order, an order no index has, or a table the planner would rather scan (a new one without statistics). MySQL holds the whole rows in that sort, the `JSON` value too (since 8.0.20), and fails with error 1038 (`ER_OUT_OF_SORTMEMORY`) on a row that does not fit `sort_buffer_size`; a `select` of small fields does not help, since MySQL sorts the columns the statement reads. `@leyyo/record-mysql` always sends the plain statement first, the one an index answers a page at a time, and when it fails with 1038 (in 1 to 6 ms, measured) sends the same find again in two steps: the key and the order keys of every matching record in a derived table, that table sorted and cut to the window, the records joined to it by their key. The sort then holds keys alone; the price is a read of every matching record before the window. A claim whose sort fails so is done by compare-and-set instead. Measured on MySQL 8.4 with 40 records of a mebibyte: the whole read off the index 202 ms, the same records descending, which failed before, 208 ms with the failed try and the two steps. The other SQL stores never failed on the same records: PostgreSQL sorts rows with a pointer to the value (TOAST), SQLite keeps the rows in its temporary B-tree, SQL Server 2025 and Oracle 23 Free were run for the outcome only. To keep the first try from failing, declare the index of the condition and the order and read ascending, or raise `sort_buffer_size` above the biggest record. Measured 2026-12-24 (MySQL 8.4, 200 records, 20 a page): the plain sort fails when a record is larger than `sort_buffer_size` (256 KiB by default), and a buffer of twice the largest record never failed; the two steps were answered at every size and about as fast or faster (300 KiB records at a 1 MiB buffer: 112 ms plain, 39 ms in two steps), so raising the buffer saves only the failed first try. Several claimers at once on big records (40 records, 5 a claim) gave each record to one claimer without an error, but more claimers did not help: 1 MiB records took 1.6 s with one claimer, 2.3 s with four, 3.5 s with eight, since they read records another then takes. Keep big values out of claimed records (a file, a second collection).',
    examples: [
      {
        id: 'records-find',
        title: 'The last alerts of a dock, a page at a time',
        intro:
          'A dock raises an alert when a bike is forced or its power drops. The operations screen lists the alerts of one dock, newest first, two per page, with the total. The collection declares that one query as an index. When someone later filtered by `reason` for a report, the query stopped in its first test: nothing indexes `reason`.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/dock-alerts.ts
import type { DeveloperError } from '@leyyo/core';
import { RecordCollection, type StoreCondition, type StoreValue } from '@leyyo/record';
${HIDDEN}

interface DockAlert extends StoreValue {
  dock: string;
  at: number;
  reason: string;
  detail: { bike?: string; volts?: number };
}

const dockAlerts = RecordCollection.define<DockAlert>({
  namespace: 'rentals',
  name: 'dock_alerts',
  indexes: [{ name: 'dock', fields: ['dock', 'at'] }],
});

${appOf()}
await dockAlerts.start();
// hide-start
const seed: [string, DockAlert][] = [
  ['a-1', { dock: 'd-4', at: 100, reason: 'forced', detail: { bike: 'b-17' } }],
  ['a-2', { dock: 'd-9', at: 110, reason: 'power', detail: { volts: 9.1 } }],
  ['a-3', { dock: 'd-4', at: 120, reason: 'power', detail: { volts: 10.4 } }],
  ['a-4', { dock: 'd-4', at: 130, reason: 'forced', detail: { bike: 'b-22' } }],
];
for (const [key, value] of seed) await dockAlerts.insertIfAbsent(key, value);
// hide-end

const ofDock: StoreCondition[] = [{ path: 'dock', op: 'eq', values: ['d-4'] }];
const page = await dockAlerts.find({
  where: ofDock,
  orderBy: [{ path: 'at', direction: 'desc' }],
  limit: 2,
  offset: 0,
  select: ['at', 'reason'],
});
out('page', page.map((r) => ({ key: r.key, ...r.value })));
out('total', await dockAlerts.count(ofDock));

try {
  await dockAlerts.find({ where: [{ path: 'reason', op: 'eq', values: ['forced'] }], limit: 10 });
} catch (e) {
  const error = e as DeveloperError;
  out('error', error.code);
  out('params', error.params);
}
await app.stop(); // hide`,
      },
      {
        id: 'records-keyset',
        title: 'Lapsed holds released, a hundred at a time',
        intro:
          'A rider may hold a bike for fifteen minutes. Every night a job releases the holds that lapsed, and releasing one removes it from the very set the job is reading. With `offset` the second page would skip a hundred holds; the job remembers the last hold it read instead and asks for what comes after it.',
        kind: 'code',
        code: `// src/rentals/release-lapsed-holds.ts
import { RecordCollection, storeMatcher, type StoreAfter, type StoreValue } from '@leyyo/record';

interface BikeHold extends StoreValue {
  state: 'held' | 'released';
  bike: string;
  expiresAtMs: number;
}

const holds = RecordCollection.define<BikeHold>({
  namespace: 'rentals',
  name: 'bike_holds',
  indexes: [{ name: 'lapsing', fields: ['state', 'expiresAtMs'] }],
});

export async function releaseLapsedHolds(now: number): Promise<void> {
  const orderBy = [{ path: 'expiresAtMs', direction: 'asc' }] as const;
  let after: StoreAfter | undefined;
  for (;;) {
    const page = await holds.find({
      where: [
        { path: 'state', op: 'eq', values: ['held'] },
        { path: 'expiresAtMs', op: 'lte', values: [now] },
      ],
      orderBy,
      limit: 100,
      ...(after === undefined ? {} : { after }),
    });
    const last = page.at(-1);
    if (last === undefined) {
      break;
    }
    for (const hold of page) {
      await holds.remove(hold.key, hold.revision); // the bike is free again
    }
    after = storeMatcher.position(last, orderBy); // the place stays valid though its record is gone
  }
}`,
      },
    ],
    nest: 'Queries written per ORM; an unindexed filter is found by a slow query in production, not by a test.',
  },
  {
    id: 'claims',
    level: 'scale',
    label: 'Work that waits: claims, expiry and one clock',
    summary:
      'Jobs, deliveries and reminders are records that wait for their time, and several pods look for them at once. A collection with `claims: { due, token, until }` names three of its fields: the time the record is due, the token of the claimer that holds it, and until when the claim holds.\n\n**`claimDue`.** `claimDue({ limit, leaseMs, token?, where?, now? })` claims up to `limit` records whose due field is at or before the store’s `now`, whose claim is missing, `null` or ran out, and that match `where`, the earliest due first, and writes the token and `now + leaseMs` into them. Claimers at once never get the same record. A claimer finishes a record with `update` or `remove` at the revision the claim returned; one that dies leaves it to be claimed again when the lease runs out. A collection without `claims` refuses the call (`leyyo.record.no-claims`), a `limit` over 1000 too (`STORE_MAX_CLAIM`; `leyyo.record.store.invalid-claim`).\n\n**Native or a loop.** PostgreSQL, MySQL and SQL Server claim with a row lock that skips locked rows, in one statement. The other stores run a compare-and-set loop: read the due records, write each under the revision read (a record another claimer took fails and is left), and read again while records were lost. Both are correct; the table under “What it is” says which store does which.\n\n**TTL.** The TTL field holds the time the record expires, in milliseconds since the epoch. An expired record reads as missing at once (`get`, `find`, `count`, `insertIfAbsent`, `claimDue`), whether or not anything removed it; `expire()` only frees the space, and answers how many records went. Run it from a scheduled job. `expire({ field, now })` removes by another indexed time field that is no TTL, for a purge before a given time; a collection with neither is `leyyo.record.no-ttl`.\n\n**One clock.** `now()` reads the store’s clock, the database’s where it has one, and keeps its offset to the process clock for `clockRefreshMs` (10 s by default; `0` reads it every time). Due times, leases and TTLs are then compared with one clock on every pod, however far the pods’ own clocks drift. A feature takes its times from `now()`, never from `Date.now()`. DynamoDB has no clock to read: its pods need synchronized clocks, and a lease should be longer than their skew.\n\n**Races of the database.** A write the database stops against another one and rolls back (`SqlDeadlockError` of `@leyyo/sql`; MySQL stops one of two inserts of one key so) runs again by itself, up to 3 times in all; a stale revision stays a `RecordConflictError`. A feature needs no retry of its own for them.\n\n**The store’s abort.** `StoreAbortedError` (409) is the one error of every store for “the database stopped this call for another write or transaction, nothing of it was written, the same call may be tried again”: a deadlock or a serialization failure of a SQL database (PostgreSQL 40001 and 40P01, MySQL 1213 and 1205, SQL Server 1205 and 3960, Oracle ORA-00060 and ORA-08177) and an aborted or conflicting transaction of a document store (Firestore `ABORTED`, a cancelled DynamoDB transaction, Cosmos DB 449, a CouchDB 409 that is no revision of the caller). The driver’s error is its cause; its params name the store (`connection`, `driver`) and, for a call of a collection, `collection` and `key`.\n\n**Pods that start together.** Tables (`ensureTable`) and indexes (`ensureIndex`) of `@leyyo/record-sql` are made by a command, never on connect. Stores that make the same ones at once all succeed (record-sql 0.1.14): a creation that lost to another session, or was stopped as a deadlock (SQL Server, PostgreSQL), runs again, 5 times at most; any other error is thrown at once.',
    examples: [
      {
        id: 'records-claims',
        title: 'Return reminders, sent by two pods without a duplicate',
        intro:
          'Riders get a reminder ten minutes before their rental ends. Two pods of the rentals service wake every minute and send what is due. Each claims with its own token, so no reminder goes out twice; the pod `p-2` then dies with one in its hands, and when its lease ran out `p-1` takes that one over. The clock of the store is set by hand here (hidden), so the output never depends on the time of the run.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/return-reminders.ts
import { RecordCollection, type StoreValue } from '@leyyo/record';
${HIDDEN}

interface Reminder extends StoreValue {
  rider: string;
  dueAt: number;
  claim?: string;
  claimUntil?: number | null;
  expiresAt: number;
}

const reminders = RecordCollection.define<Reminder>({
  namespace: 'rentals',
  name: 'return_reminders',
  ttl: 'expiresAt',
  claims: { due: 'dueAt', token: 'claim', until: 'claimUntil' },
  clockRefreshMs: 0, // hide
});

let clock = 1_000_000; // hide
${appOf('MemoryRecordStore.create().clock(() => clock).attach()')}
await reminders.start();
const now = await reminders.now();
for (const [key, rider, inMs] of [['r-1', 'arjun', -3000], ['r-2', 'mei', -2000], ['r-3', 'sofia', -1000], ['r-4', 'omar', 60_000]] as const) {
  await reminders.insertIfAbsent(key, { rider, dueAt: now + inMs, expiresAt: now + 3_600_000 });
}

// both pods wake in the same second and ask for up to two each
const [first, second] = await Promise.all([
  reminders.claimDue({ limit: 2, leaseMs: 30_000, token: 'p-1' }),
  reminders.claimDue({ limit: 2, leaseMs: 30_000, token: 'p-2' }),
]);
const claimed = [...first, ...second].map((r) => r.key).sort();
out('claimed once each', claimed);

// p-1 sends its reminders and removes them at the revision of its claim
for (const r of first) await reminders.remove(r.key, r.revision);
// p-2 died; 31 seconds later its lease has run out
clock += 31_000; // hide
const taken = await reminders.claimDue({ limit: 10, leaseMs: 30_000, token: 'p-1' });
out('taken over', taken.map((r) => ({ key: r.key, claim: r.value.claim })));
for (const r of taken) await reminders.remove(r.key, r.revision);

// the pods were down for an hour: r-4 was never sent and has expired; it reads as missing, then the space is freed
clock += 3_600_000; // hide
out('r-4', await reminders.get('r-4'));
out('expired', await reminders.expire());
await app.stop(); // hide`,
      },
    ],
    nest: 'BullMQ on Redis for the waiting work, or a `SELECT ... FOR UPDATE SKIP LOCKED` written for one database.',
  },
  {
    id: 'schema',
    level: 'scale',
    principles: ['12f-12'],
    label: 'Who makes the tables and indexes',
    summary:
      '`define` adds the collection to a schema step of `@leyyo/core` (`schemaSteps`), one per namespace and record store: `records.{namespace}.{store}`, the namespace in kebab-case (`records.rentals.main`, `records.caller-session.audit`). So `leyyo run core.schema` makes the table and indexes of every record collection the application defined, its own and those of the packages it uses, with no code in the feature; `--step records.rentals.main` runs one step, and `--dry-run` prints the plan, one line per collection, with the prefix of the loaded config. A unique index reads `unique index`, a partial one ends with `partial`.\n\n**On a laptop.** In development and test `start()` makes the table and indexes itself before its check, where `schemaSteps.isOnStart()` says so: the feature’s own key first, then `SCHEMA_ON_START` of the core, on by default in a stated `development` or `test` and never in `staging`, `production` or a run of `leyyo run`. A developer runs no command. A feature with a key of its own hands it over at `define`: `schemaOnStart: () => config.get(DelayedSchemaConfig).onStart`; its `false` keeps the start from making the table, `undefined` falls back to `SCHEMA_ON_START`.\n\n**A deploy step, then a check.** In staging and production a deploy step runs the command before the new version starts (a Kubernetes Job or an init container), and the start only checks. Why: the application’s own database user should not be allowed to change the schema, and ten pods starting at once would all try to make the same tables. The step runs `ensure()` of each collection, which makes what is missing and leaves what exists, so a second run is harmless; it tries up to three times, because on PostgreSQL a `CREATE ... IF NOT EXISTS` can fail on the catalog while another Job makes the same object. A failure that stays (a missing permission) is thrown by the last try. A collection defined twice with the same namespace, name and store is in its step once.\n\n**The check.** After that `start()` asks the store whether the table or collection and its indexes exist (`StoreCollection.inspect()`, read from the database’s catalog, nothing created). A collection whose table or one of whose indexes is missing stops the start with the developer error `leyyo.record.missing-collection`. Its params are `collection`, `table`, `store`, `tech`, `hasCollection` and the missing `indexes`, and its fix names `leyyo run core.schema` with the collection’s step, `SCHEMA_ON_START` and the feature store’s `shouldCreateCollections`. A version deployed before its schema step stops at its start, where the rollout halts and the old pods keep serving, instead of starting and meeting the database’s own error at its first write.\n\n**The check per store.** PostgreSQL reads `pg_class` and `pg_index` in the store’s schema or `current_schema()`, MySQL `information_schema.TABLES` and `.STATISTICS`, SQL Server `sys.tables` and `sys.indexes`, Oracle `all_tables` and `all_indexes`, MongoDB `listCollections` and `listIndexes` (it makes a collection at the first write, but never its indexes). No check yet on Couchbase, Cosmos DB, DynamoDB and Firestore, where the store cannot be asked, so there the first write meets a missing object as before. The memory store makes a collection on first use and is not checked either; `.strictSchema(true)` of its setup makes it answer like a database, for a test of a start. `start({ shouldCheck: false })` neither makes nor checks, for a feature store that makes its collections right after.',
    examples: [
      {
        id: 'records-missing-collection',
        title: 'A version that reached the cluster before its schema step',
        intro:
          'The rentals service got a new collection for the alerts of a dock, and in production the rollout began before the deploy Job that runs `leyyo run core.schema` had run. The first new pod stops at its start and says which table and which index are missing, so the rollout halts with the old pods still serving. Once the Job ran the step `records.rentals.main`, the same start passes. On a developer’s machine the start would have made the table. The memory store here (hidden) answers like a database with `.strictSchema(true)`, and the application runs with `DEPLOY_ENV=production`.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/dock-alerts.ts
import type { DeveloperError } from '@leyyo/core';
import { schemaSteps } from '@leyyo/core';
import { RecordCollection, type StoreValue } from '@leyyo/record';
${HIDDEN}

interface DockAlert extends StoreValue {
  dock: string;
  at: number;
  reason: string;
}

const dockAlerts = RecordCollection.define<DockAlert>({
  namespace: 'rentals',
  name: 'dock_alerts',
  indexes: [{ name: 'dock', fields: ['dock', 'at'] }],
});

${appOf('MemoryRecordStore.create().strictSchema(true).attach()', "config: { DEPLOY_ENV: 'production', DI_RECORDS_MISSING_REASON: 'an example without a build' }, ")}
// at bootstrap in production, before the schema step ran
try {
  await dockAlerts.start();
} catch (e) {
  const error = e as DeveloperError;
  out('error', error.code);
  out('params', error.params);
}

// what leyyo run core.schema does in the deploy Job
await schemaSteps.list().find((s) => s.name === 'records.rentals.main')?.apply();
await dockAlerts.start(); // the next pod starts
await app.stop(); // hide`,
      },
      {
        id: 'records-schema-plan',
        title: 'What the deploy will make, read before it runs',
        intro:
          'Velo’s DBA wants to see every table before a deploy touches the production database. `leyyo run core.schema --dry-run` prints the plan of each step and changes nothing; this is the plan of the step that the two collections of the rentals service joined when they were defined. Nobody wrote a schema step for them.',
        kind: 'run',
        logs: false,
        code: `// what leyyo run core.schema --step records.rentals.main --dry-run prints
import { schemaSteps } from '@leyyo/core';
import { RecordCollection, type StoreValue } from '@leyyo/record';
${HIDDEN}

interface UnlockCode extends StoreValue {
  bike: string;
  rider: string;
  expiresAt: number;
}

interface DockAlert extends StoreValue {
  dock: string;
  at: number;
  reason: string;
}

// src/rentals/unlock-codes.ts
RecordCollection.define<UnlockCode>({ namespace: 'rentals', name: 'unlock_codes', ttl: 'expiresAt' });
// src/rentals/dock-alerts.ts
RecordCollection.define<DockAlert>({
  namespace: 'rentals',
  name: 'dock_alerts',
  indexes: [{ name: 'dock', fields: ['dock', 'at'] }],
});

${appOf('MemoryRecordStore.create().attach()', "config: { DEPLOY_ENV: 'production', DI_RECORDS_MISSING_REASON: 'an example without a build' }, ")}
const step = schemaSteps.list().find((s) => s.name === 'records.rentals.main');
out('plan', await step?.plan());
await app.stop(); // hide`,
      },
    ],
    nest: 'Migrations of the ORM, written and ordered by hand per feature; a table that is missing shows as a failed query.',
  },
  {
    id: 'databases',
    level: 'scale',
    label: 'The databases',
    summary:
      'A driver package puts the record store on a connection the service already has; an application installs the driver of its database and attaches it once. The stores on SQL share `@leyyo/record-sql`, those on document databases `@leyyo/record-document`; an application never uses these two directly, they come as dependencies of its driver.\n\n**SQL.** `@leyyo/record-postgres`, `-mysql`, `-mssql` and `-oracle` keep each collection as one table, `(key, value <json>, cas)`: `jsonb` on PostgreSQL, `JSON` on MySQL, `json` on SQL Server 2025, `JSON` on Oracle 21c or later. No typed column per field, so a new field needs no `ALTER TABLE`. Every condition, order and group runs in SQL on the database’s JSON functions; nothing is parsed or filtered in the process. `.database(...)` takes the database of `@leyyo/sql` by its name, a DI token or itself, and `.schema(...)` the schema of the tables (`leyyo.record.sql.invalid-schema` for a name that is no identifier). Writes are guarded by the `cas` column. A `matches` pattern with `*` and `?` runs as `LIKE`, its wildcards escaped per dialect; only `/.../` goes to the database’s regular expressions.\n\n**Documents.** `@leyyo/record-mongodb`, `-couchbase`, `-firestore`, `-dynamodb` and `-cosmos` keep the records in a document store of `@leyyo/document`; `.store(...)` takes it by its name, a DI token or itself, `main` when left out. The adapter connects the document store when it is not connected and never closes it. Its errors come out as the errors of `@leyyo/record` (`StoreExistsError`, `StoreChangedError`, ...).\n\n**Cosmos DB.** Every collection lives in the one container of the document store, partitioned by `/pk`, and a transaction of Cosmos DB stays inside one partition key value (at most 100 documents and 2 MB). By default every document goes to one logical partition (at most 20 GB and about 10 000 RU/s): give the document store no partitioner. One partition per isolation is `.isolationKeys(true)` together with `cosmosRecordPartitions.partitioner` on the document store, on a new container or after moving the documents to their new keys; this pair has not yet been run on an account. Cosmos DB has no unique indexes after a container is made, so unique fields are kept with key records.\n\n**A connection of another kind.** A store attached on a database or document store of another driver stops the start with `leyyo.record.store.wrong-connection`; one that is not connected when it is used is `leyyo.record.store.not-connected`.\n\n**ClickHouse.** `@leyyo/entity-clickhouse` is a record store too, but a replica for reports, fed from the outbox of the entities: it has `none` of `claimDue`, `expire` and the clock, so no record collection with a TTL or claims starts on it.\n\n**Tested on.** The shared suites run on the memory store always, and on PostgreSQL, MySQL, SQL Server, Oracle, MongoDB and Couchbase servers. Cosmos DB, DynamoDB and Firestore run them when their account or emulator is set; the catalog statements of SQL Server and Oracle for the start’s check are tested but not yet run on a server.',
    examples: [
      {
        id: 'records-postgres',
        title: 'The record store of the rentals service on PostgreSQL',
        intro:
          'The rentals service already has a PostgreSQL connection for its own tables. The record store goes onto the same connection, in a schema of its own so the system tables do not mix with the service’s; the locks, the delayed jobs and the entities of the service all find it as `main`.',
        kind: 'code',
        result:
          'one table per collection in the schema `velo_records`: `leyyo_rentals_unlock_codes (key text PRIMARY KEY, value jsonb, cas text)`',
        code: `// src/main.ts
import { PostgresRecordStore } from '@leyyo/record-postgres';
import { SQL_POSTGRES_CONFIG, SqlPostgres } from '@leyyo/sql-postgres';

SqlPostgres.create().configure(SQL_POSTGRES_CONFIG).attach(); // SQL_POSTGRES_HOST, ...
PostgresRecordStore.create().database('main').schema('velo_records').attach(); // the record store "main"

// npm install @leyyo/sql @leyyo/sql-postgres @leyyo/record @leyyo/record-sql @leyyo/record-postgres
// staging and production, once per deploy:  leyyo run core.schema`,
      },
      {
        id: 'records-mongodb',
        title: 'A second store for the audit trail, on MongoDB',
        intro:
          "The audit trail of the docks grows fast and is read by time, and the team keeps it away from the service’s PostgreSQL. A second record store, `audit`, sits on the MongoDB document store of the same name; a collection picks it with `store: 'audit'`, and its schema step is `records.rentals.audit`.",
        kind: 'code',
        code: `// src/main.ts
import { DocumentMongodb, DOCUMENT_MONGODB_CONFIG } from '@leyyo/document-mongodb';
import { MongoRecordStore } from '@leyyo/record-mongodb';

DocumentMongodb.create('audit').configure(DOCUMENT_MONGODB_CONFIG).attach();
MongoRecordStore.create('audit').store('audit').attach(); // the record store "audit"

// src/rentals/dock-audit.ts
import { RecordCollection, type StoreValue } from '@leyyo/record';

interface DockAudit extends StoreValue {
  dock: string;
  at: number;
  what: string;
}

export const dockAudit = RecordCollection.define<DockAudit>({
  namespace: 'rentals',
  name: 'dock_audit',
  store: 'audit',
  indexes: [{ name: 'dock', fields: ['dock', 'at'] }],
});`,
      },
      {
        id: 'records-cosmos-partitions',
        title: 'Cosmos DB with a partition per tenant',
        intro:
          'A Velo franchise platform keeps every city as a tenant, and one logical partition of 20 GB would not hold them all. With isolation keys every key a repository writes starts with the tenant, and the partitioner gives Cosmos DB that first segment, so a tenant’s records, unique keys and outbox events stay in one partition and one transaction.',
        kind: 'code',
        result:
          'keys such as `t1::42`, `t1::unique::code::A` and `t1::counter`, each in the partition `t1`; `_` for global entities',
        code: `// src/main.ts
import { DocumentCosmos } from '@leyyo/document-cosmos';
import { CosmosRecordStore, cosmosRecordPartitions } from '@leyyo/record-cosmos';

DocumentCosmos.create('main')
  .configure({ endpoint, key, database: 'velo' })
  .native({ partitioner: cosmosRecordPartitions.partitioner })
  .attach();
CosmosRecordStore.create().store('main').isolationKeys(true).attach();`,
      },
    ],
    nest: 'An ORM and its dialect per database; the document databases through a different library with different calls.',
  },
  {
    id: 'health',
    level: 'scale',
    label: 'The lifecycle, health and the connection scope',
    summary:
      '`RecordStoreHost` puts the record stores into the lifecycle. At bootstrap it opens every attached store through `connections` of `@leyyo/core`, in the area `record-store`; a store is always required, so one that cannot open stops the start, and its state shows in `/infra/ready`. At shutdown it closes them at once, reports one that fails to close and leaves one that hangs past the deadline, so the other stores still close.\n\n**Health.** Every store gets a non-critical health check, `record-store-<name>`, which runs `ping()` of the store. A store that cannot be reached makes the service `DEGRADED`, not `DOWN`, and the report shows the store’s connection (`required`, `usedBy`). The check runs once the application has imported `@leyyo/app-infra`, which plugs itself into the core; `@leyyo/record` never depends on it. Tests read the check from the recorder of `testTool.infra()` (`@leyyo/core/testing`).\n\n**Metrics.** The package has none of its own: the stores measure through the areas they are built on, the statements of `@leyyo/sql` and the calls of `@leyyo/document`.\n\n**With entities.** `EntityRepoHost` of `@leyyo/entity` checks the repositories (encrypted fields need data protection, file relations their hooks) before `RecordStoreHost` opens the stores, so a wrong setup stops the start before any connection is made.\n\n**The connection scope.** `store.connectionScope` (`RecordConnectionScope`, the literal `leyyo.record.RecordConnectionScope` whose values `RecordConnectionScopeItems` lists) says how long the client under a store lives: `process`, one client shared by every call until shutdown (Node.js), or `request`, one client per request, for a runtime that forbids reusing a socket across requests (Cloudflare Workers). The memory store is always `process`; a store over a connection of another package (`PooledRecordStore`: the SQL and document adapters, ClickHouse) takes the `connectionScope` of that connection, `process` when it does not say. Every adapter runs `process` only today: a store whose connection asks for `request` stops the start at `connect` with the developer error `leyyo.record.store.unsupported-scope` (params `store`, `tech`, `adapter`, `scope`, `scopes`), so a client per request is never kept for the process. Leave `connectionScope` out of the options of that connection.',
    examples: [
      {
        id: 'records-health',
        title: 'The health check a store brings with it',
        intro:
          'The on-call engineer of Velo asked why `/infra/health` said `DEGRADED` during a database failover while the service kept answering reads from its cache. Each record store registers a check of its own, marked non-critical: an unreachable store lowers the report without taking the pod out of the load balancer. Here the check is read from the recorder of the core’s test tools and run once.',
        kind: 'run',
        logs: false,
        code: `// test/record-health.test.ts
import { testTool } from '@leyyo/core/testing';
${HIDDEN}

const infra = testTool.infra();
const app = await testKit.app({ classes: [RecordStoreHost], setup: () => { // hide
MemoryRecordStore.create().attach();
MemoryRecordStore.create('audit').attach();
} }); // hide

out('checks', [...infra.checks.keys()].filter((name) => name.startsWith('record-store-')));
const check = infra.checks.get('record-store-audit');
out('critical', check?.critical);
out('connection', check?.connection?.name);
await check?.check(new AbortController().signal); // ping() of the store; throws when it is down
await app.stop(); // hide`,
      },
    ],
    nest: 'A health indicator written per connection with `@nestjs/terminus`, and its criticality decided in each one.',
  },
  {
    id: 'feature-store',
    level: 'extend',
    label: 'A feature store on the records',
    summary:
      "A feature of leyyo, or of an application, that keeps state of its own writes a small store on a record collection, in its own package: it depends on `@leyyo/record` only, never on `@leyyo/entity`, and runs on every database a record store runs on.\n\n**What it implements.** A `RecordCollection.define` with its namespace, its name, the indexes of its queries, its TTL field and, for work that waits, its claim fields. `start()` at its bootstrap, or `start({ shouldCheck: false })` when it makes its collections right after with an option of its own (`shouldCreateCollections`, then `ensure()`); its schema step comes from `define`, so it writes none. Its state changes as `update` and `remove` at the revision it read, treating `RecordConflictError` as “someone else got there first”, and its counters as `modify`. Its times come from `now()`. A scheduled `expire()` when it has a TTL.\n\n**The layers.** `RecordCollection` is a table gateway: keys, revisions and indexed queries, with no meaning of its own. The feature’s contract (`LockStore`, `WebhookStore`, `DelayedStore`) is the repository over it, with the feature’s words, and the package that implements it on records is the `-records` package of the feature. An entity’s `Repo` is the same idea for the application’s own data, with the cache, the events and the isolation a system record does not need.\n\n**Built this way.** The locks (`@leyyo/lock-records`), the webhooks (`@leyyo/webhook-records`), the runs and controls of the scheduler (`@leyyo/scheduler-records`), the delayed jobs (`@leyyo/delayed-records`), the chunked uploads (`@leyyo/file-chunked-records`), the idempotency keys of routes (`@leyyo/caller-idempotency-records`), the sessions (`@leyyo/caller-session-records`) and the runs of the flow engine (`@leyyo/flow-records`). Each takes the name of the record store (`store: 'main'`) and nothing else about the database.",
    examples: [
      {
        id: 'records-feature-store',
        title: 'The store of a waiting list, written once for every database',
        intro:
          'Velo lets a rider wait for a bike at a full dock: first come, first served, and a place lapses after fifteen minutes. The team wrote the feature as a small package of its own. Its contract speaks of riders and docks; underneath is one record collection, so the package has no SQL and no driver, and the same code ran on the memory store in its tests and on PostgreSQL in production.',
        kind: 'run',
        logs: false,
        code: `// packages/waitlist/src/waitlist.store.ts
import { RecordCollection, RecordConflictError, type StoreValue } from '@leyyo/record';
${HIDDEN}

interface Place extends StoreValue {
  dock: string;
  rider: string;
  at: number;
  expiresAt: number;
}

const HOLD_MS = 15 * 60_000;

class WaitlistStore {
  private readonly _places = RecordCollection.define<Place>({
    namespace: 'waitlist',
    name: 'places',
    indexes: [{ name: 'dock', fields: ['dock', 'at'] }],
    ttl: 'expiresAt',
  });

  /** At the bootstrap of the application, after the record stores opened. */
  start(): Promise<void> {
    return this._places.start();
  }

  /** Adds the rider once per dock; answers whether the place is new. */
  async join(dock: string, rider: string): Promise<boolean> {
    const at = await this._places.now();
    const place = { dock, rider, at, expiresAt: at + HOLD_MS };
    return (await this._places.insertIfAbsent(\`\${dock}::\${rider}\`, place)).isInserted;
  }

  /** Gives the next bike of a dock to the rider who waited longest; undefined when nobody waits. */
  async next(dock: string): Promise<string | undefined> {
    for (;;) {
      const [first] = await this._places.find({
        where: [{ path: 'dock', op: 'eq', values: [dock] }],
        orderBy: [{ path: 'at', direction: 'asc' }],
        limit: 1,
      });
      if (first === undefined) return undefined;
      try {
        await this._places.remove(first.key, first.revision);
        return first.value.rider;
      } catch (e) {
        if (!(e instanceof RecordConflictError)) throw e; // another pod served this rider: look again
      }
    }
  }
}

let clock = 1_000_000; // hide
${appOf('MemoryRecordStore.create().clock(() => clock++).attach()')}
const waitlist = new WaitlistStore();
await waitlist.start();
out('joined', [await waitlist.join('d-4', 'mei'), await waitlist.join('d-4', 'omar'), await waitlist.join('d-4', 'mei')]);
// two bikes come back at once, on two pods
out('served', (await Promise.all([waitlist.next('d-4'), waitlist.next('d-4')])).sort());
out('then', await waitlist.next('d-4'));
await app.stop(); // hide`,
      },
    ],
    nest: 'A repository per ORM for each feature, or a library that supports the one database its author used.',
  },
  {
    id: 'testing',
    level: 'extend',
    label: 'Testing: the memory store and the shared suites',
    summary:
      '`MemoryRecordStore` of `@leyyo/record/testing` is a record store in the process: the same checks of queries, the same compare-and-set, the same claims and expiry as a database, with no server. It needs no Vitest, so it ships in the package itself. `MemoryRecordStore.create(name?)` answers its setup (`MemoryStoreSetup`): `.clock(() => now)` gives it a clock a test moves by hand, `.strictSchema(true)` makes it answer a missing table like a database (for a test of a start), `.uniqueIndexes(false)` makes it a store without unique indexes and `.isolationKeys(true)` one whose keys start with the isolation, to test a feature against both kinds of store.\n\n**Between tests.** The pool of the stores goes back to empty with the test resets of the core (`testResets.$testRun()` of `@leyyo/core`, which `testKit` of `@leyyo/test` runs for an application); a test that attaches stores by hand may call `recordStores.$testReset()` itself.\n\n**The shared suites.** `@leyyo/record-testing` is a dev dependency with three suites on Vitest, so every store behaves the same. `recordStoreSuite(n, create)` is the behaviour every driver must have, on a queryable collection: writes by CAS, every filter operator, orders, groups, patches, transactions where the store has them; it closes the store at the end. `recordStoreUniqueSuite(n, m, create)` checks unique indexes: a store with `hasUniqueIndexes` enforces them, one without refuses them. `recordCollectionSuite(create)` runs `RecordCollection` on a store: writes by revision, `upsert` and `modify`, indexed queries, pages, counts and `select`, TTL, claims (also claimers at once) and a time the caller gives, the clock and the start’s strict schema check. The numbers are the suite’s place in the test numbering of the package that runs it.\n\n**A dev dependency only.** An application installed with `npm ci --omit=dev` carries neither the suites nor Vitest.',
    examples: [
      {
        id: 'records-suites',
        title: 'The test file of a driver',
        intro:
          'A team that runs CockroachDB wrote a record store of its own for it. Its test file runs the shared suites against a real server when the server’s keys are set, each with a factory that opens the store and answers an empty collection under a name the suite gives. What the suites pass on PostgreSQL, the new store has to pass too.',
        kind: 'code',
        code: `// test/servers.test.ts
import { describe } from 'vitest';
import { recordCollectionSuite, recordStoreSuite, recordStoreUniqueSuite } from '@leyyo/record-testing';
import { CockroachRecordStore } from '../src/index.ts';

const isOn = process.env['SQL_COCKROACH_HOST'] !== undefined;

describe.skipIf(!isOn)('the record store on CockroachDB', () => {
  // every call gets a collection of its own; dispose removes it afterwards
  recordStoreSuite(2, async (name) => {
    const store = await openStore();
    const collection = store.collection(name);
    await collection.ensure();
    return { collection, dispose: () => dropTable(store, name) };
  });
  recordStoreUniqueSuite(2, 5, async (name) => {
    const store = await openStore();
    return { collection: store.collection(name), dispose: () => dropTable(store, name) };
  });
  recordCollectionSuite(async () => ({ store: await openStore(), dispose: dropAll }));
});`,
      },
    ],
    nest: 'An in-memory SQLite or mongodb-memory-server per ORM, which behaves like one database only.',
  },
  {
    id: 'driver',
    level: 'extend',
    label: 'A store of your own',
    summary:
      'A database without a driver gets one by extending the two classes of `@leyyo/record`. `RecordStore` is the connection: `connect`, `close`, `collection(name)`, `capabilities`, and where the database has them `recordCapabilities`, a clock (`readClock`) and transactions (`runTransaction`). `StoreCollection` is one collection: it implements the reads and writes the base calls (`readOne`, `readMany`, `writeNew`, `writeUpsert`, `writeRemove`, `readQuery`, `readCount`, `readGroups`, `writeCollection`, `writeIndex`, and `readSchema` for the start’s check); the base checks every query before the driver sees it (`storeCheck`), so a driver never meets a path or an operator it would have to refuse.\n\n**On a pooled connection.** A store over a connection of `@leyyo/sql` or `@leyyo/document` extends `PooledRecordStore` instead: it takes the connection by name, token or instance, opens it late, takes over its `connectionScope` and maps its errors with `mapped(params, call)` to the errors of the records (`StoreUnavailableError`, `StoreExistsError`, `StoreChangedError`, `StoreMissingError`, `StoreFailedError`). A database that speaks SQL extends `SqlRecordStore` of `@leyyo/record-sql` with a `SqlDialect` that gives the JSON expressions of the database; the meaning of each operator stays in `SqlBuilder`, in one place. CockroachDB, TiDB and YugabyteDB speak the PostgreSQL or MySQL protocol and ride those stores.\n\n**The setup.** `RecordStoreSetup` is the fluent setup an application calls (`create()`, its options, `attach()`): `attach` adds the store to `recordStores`, and an option given twice is `leyyo.record.store.repeated-option`.\n\n**What the base does for a driver.** What a database cannot do, the base runs correctly in the process: `storeMatcher` evaluates a query in JavaScript (the scan path), `storePatcher` applies a patch to a record read under its CAS, and claims and expiry fall back to the compare-and-set loop and the sweep. A driver starts with the few calls above, passes the shared suites, and replaces a fallback with a native statement when it is worth it.\n\n**The connection scope.** An adapter says which scopes it runs on with the protected getter `connectionScopes`, `process` only by default. It adds `request` only when it never keeps the client beyond a request, its statements and transactions included.',
    examples: [
      {
        id: 'records-driver-scope',
        title: 'A driver that may run on a client per request',
        intro:
          'A team deploys to an edge runtime where a socket may not outlive its request, over an HTTP database client that opens nothing lasting. Their store keeps no client in a field and reads `native` of the connection where it uses it, so it may say that it runs on both scopes; a store that does not say so stops the start instead of holding on to a client it must not keep.',
        kind: 'code',
        code: `// src/edge-record-store.ts
import { PooledRecordStore, type RecordConnectionScope } from '@leyyo/record';
import type { EdgeDatabase } from './edge-database.ts';

export class EdgeRecordStore extends PooledRecordStore<EdgeDatabase> {
  // a getter, since connect() asks it
  protected override get connectionScopes(): readonly RecordConnectionScope[] {
    return ['process', 'request'];
  }
  // ... capabilities, collection(name), mapped(params, call)
}`,
      },
    ],
    nest: 'A custom repository or a TypeORM driver, with the ORM’s whole surface to implement.',
  },
  {
    id: 'not-yet',
    level: 'extend',
    label: 'What is not built yet',
    summary:
      '`@leyyo/record`, `@leyyo/record-sql`, `@leyyo/record-document` and `@leyyo/record-testing` are stable; the nine drivers are experimental (0.x): they work and are tested on their databases, with no stability promise yet.\n\n**A view inside a transaction.** A record collection cannot yet be used inside a transaction of its store together with the caller’s own writes; `store.transaction(...)` exists on the stores that have transactions (`leyyo.record.store.no-transactions` on the others), and the entities use it, but `RecordCollection` has no `in(tx)`. A message that must commit with business data goes through the outbox.\n\n**Durable or ephemeral.** A backend does not yet say whether it keeps its records across a restart. Once it does, a cache can back the features whose state may be lost (locks, idempotency keys, sessions) and is refused by those that need to keep it (the outbox, flow runs, delayed jobs, webhook deliveries).\n\n**Batch inserts.** Several inserts in one call, for features that write many records at once (upload parts).\n\n**Native TTL.** The TTL indexes of MongoDB, Cosmos DB, DynamoDB and Couchbase need the document stores to write their own expiry form, which `@leyyo/document` does not offer yet; until then the sweep of `expire()` removes the records, and reads never depend on it.\n\n**A schema check on four stores.** Couchbase, Cosmos DB, DynamoDB and Firestore cannot yet be asked whether a collection and its indexes exist.\n\n**Not run on a server yet.** The catalog statements of SQL Server and Oracle for the start’s check, and one partition per isolation on Cosmos DB.',
    examples: [],
    nest: '',
  },
];

/** The packages of leyyo/record-mono. */
export const RECORDS_PACKAGES: readonly { pkg: string; what: string }[] = [
  {
    pkg: '@leyyo/record',
    what: 'the store contract (`RecordStore`, `StoreCollection`, `recordStores`), `RecordStoreHost`, `RecordCollection`, the errors; the memory store in `@leyyo/record/testing`',
  },
  {
    pkg: '@leyyo/record-sql',
    what: 'the shared part of the SQL stores: `SqlRecordStore`, `SqlBuilder`, `SqlDialect`; a dependency of the four drivers below',
  },
  { pkg: '@leyyo/record-postgres', what: '`PostgresRecordStore`, on `@leyyo/sql-postgres`' },
  { pkg: '@leyyo/record-mysql', what: '`MysqlRecordStore`, on `@leyyo/sql-mysql` (MySQL 8)' },
  {
    pkg: '@leyyo/record-mssql',
    what: '`MssqlRecordStore`, on `@leyyo/sql-mssql` (SQL Server 2025)',
  },
  {
    pkg: '@leyyo/record-oracle',
    what: '`OracleRecordStore`, on `@leyyo/sql-oracle` (21c or later)',
  },
  {
    pkg: '@leyyo/record-document',
    what: 'the shared part of the document stores: `DocumentRecordStore`; a dependency of the five drivers below',
  },
  { pkg: '@leyyo/record-mongodb', what: '`MongoRecordStore`, on `@leyyo/document-mongodb`' },
  {
    pkg: '@leyyo/record-couchbase',
    what: '`CouchbaseRecordStore`, on `@leyyo/document-couchbase`',
  },
  {
    pkg: '@leyyo/record-firestore',
    what: '`FirestoreRecordStore`, on `@leyyo/document-firestore`',
  },
  { pkg: '@leyyo/record-dynamodb', what: '`DynamoRecordStore`, on `@leyyo/document-dynamodb`' },
  {
    pkg: '@leyyo/record-cosmos',
    what: '`CosmosRecordStore` and `cosmosRecordPartitions`, on `@leyyo/document-cosmos`',
  },
  {
    pkg: '@leyyo/record-testing',
    what: 'a dev dependency: `recordStoreSuite`, `recordStoreUniqueSuite` and `recordCollectionSuite`, the tests every store passes',
  },
];

/** The calls of a record collection. */
export const RECORDS_MEMBERS: readonly { member: string; does: string }[] = [
  {
    member: 'RecordCollection.define<T>(options)',
    does: 'a collection: `namespace`, `name`, `store`, `indexes`, `ttl`, `claims`, `clockRefreshMs`, `schemaOnStart`; joins its schema step',
  },
  {
    member: 'start(options?)',
    does: 'finds the store, checks its capabilities, makes the schema where the start may, then checks it; `shouldCheck: false` skips both',
  },
  {
    member: 'ensure() / plan()',
    does: 'makes the table and indexes unless they exist; the collection’s line of the plan',
  },
  { member: 'get(key)', does: 'the record, or `undefined` (also when it expired)' },
  {
    member: 'insertIfAbsent(key, value)',
    does: '`{ isInserted, record }`: inserts, or returns the record there; an expired one is removed first',
  },
  {
    member: 'update(key, value, revision)',
    does: 'replaces at the revision read; `RecordConflictError` when it moved on or is gone',
  },
  {
    member: 'remove(key, revision?)',
    does: 'removes at the revision read, or as it is without one',
  },
  { member: 'upsert(key, value)', does: 'writes the record whether or not one is there' },
  {
    member: 'modify(key, change)',
    does: 'reads, hands the value to `change`, writes what comes back at that revision; again on a lost race, 10 tries',
  },
  {
    member: 'find({ where, orderBy, limit, offset?, after?, select? })',
    does: 'the live records, on indexed fields only; `limit` 1 to 1000; a page by `offset` or, over a set that changes, by `after` (`storeMatcher.position(last, orderBy)`)',
  },
  { member: 'count(where?)', does: 'how many live records match, on indexed fields' },
  {
    member: 'claimDue({ limit, leaseMs, token?, where?, now? })',
    does: 'claims the due records atomically, the earliest first',
  },
  {
    member: 'expire({ field?, now? })',
    does: 'removes the expired records, or those whose indexed `field` is at or before `now`; how many went',
  },
  { member: 'now()', does: 'the store’s clock, in milliseconds since the epoch' },
  {
    member: 'table / store / collection / options',
    does: 'the resolved table name, the record store, its `StoreCollection`, and what `define` got',
  },
];

/** How each store gives the three capabilities of the record layer. */
export const RECORDS_CAPABILITIES: readonly {
  store: string;
  claim: string;
  expire: string;
  clock: string;
}[] = [
  {
    store: 'PostgreSQL',
    claim: 'native: `FOR UPDATE OF d SKIP LOCKED` with `LIMIT`',
    expire: 'native: one `DELETE`',
    clock: 'native: `clock_timestamp()`',
  },
  {
    store: 'MySQL 8',
    claim: 'native: `FOR UPDATE SKIP LOCKED` with `LIMIT`',
    expire: 'native: one `DELETE`',
    clock: 'native: `NOW(3)`',
  },
  {
    store: 'SQL Server',
    claim: 'native: `TOP (n)` with `UPDLOCK, READPAST, ROWLOCK`',
    expire: 'native: one `DELETE`',
    clock: 'native: `SYSUTCDATETIME()`',
  },
  {
    store: 'Oracle',
    claim: 'fallback: CAS loop (Oracle refuses `SKIP LOCKED` with a row limit)',
    expire: 'native: one `DELETE`',
    clock: 'native: `SYSTIMESTAMP`',
  },
  {
    store: 'MongoDB',
    claim: 'fallback: CAS loop',
    expire: 'fallback: sweep',
    clock: 'native: `localTime` of `hello`',
  },
  {
    store: 'Couchbase',
    claim: 'fallback: CAS loop',
    expire: 'fallback: sweep',
    clock: 'native: `NOW_MILLIS()`',
  },
  {
    store: 'Cosmos DB',
    claim: 'fallback: CAS loop',
    expire: 'fallback: sweep',
    clock: 'native: `GetCurrentTimestamp()`',
  },
  {
    store: 'Firestore',
    claim: 'fallback: CAS loop',
    expire: 'fallback: sweep',
    clock: 'fallback: the server time of a write (`leyyo_clock/clock`)',
  },
  {
    store: 'DynamoDB',
    claim: 'fallback: CAS loop',
    expire: 'fallback: sweep',
    clock: 'fallback: the process clock (no server time)',
  },
  {
    store: 'memory',
    claim: 'fallback: CAS loop',
    expire: 'fallback: sweep',
    clock: 'native: the process clock, or the setup’s `.clock(...)`',
  },
  {
    store: 'ClickHouse',
    claim: 'none',
    expire: 'none',
    clock: 'none (a replica, never the owner of records)',
  },
];

/** The other exported names. */
export const RECORDS_NAMES: readonly { name: string; pkg: string; what: string }[] = [
  {
    name: 'recordStores',
    pkg: '@leyyo/record',
    what: 'the attached stores: `get`, `find`, `list`; `$testReset()` for tests',
  },
  {
    name: 'RECORD_DEFAULT_NAME',
    pkg: '@leyyo/record',
    what: '`main`, the name of a store attached without one',
  },
  {
    name: 'RecordStore, StoreCollection',
    pkg: '@leyyo/record',
    what: 'the two classes a driver extends',
  },
  {
    name: 'PooledRecordStore',
    pkg: '@leyyo/record',
    what: 'a store over a connection of another package (`PooledConnection`, `PooledConnectionRef`)',
  },
  {
    name: 'RecordStoreSetup',
    pkg: '@leyyo/record',
    what: 'the fluent setup of a store (`RecordStoreFactory`)',
  },
  {
    name: 'RecordStoreHost',
    pkg: '@leyyo/record',
    what: 'opens the stores at bootstrap, closes them at shutdown, registers their health checks',
  },
  {
    name: 'RecordsConfig',
    pkg: '@leyyo/record',
    what: '`RECORD_TABLE_PREFIX`, the start of every system table; `leyyo_` by default',
  },
  {
    name: 'RecordConflictError',
    pkg: '@leyyo/record',
    what: '409: a write by revision found the record at another revision, or gone',
  },
  {
    name: 'StoreExistsError, StoreChangedError, StoreMissingError',
    pkg: '@leyyo/record',
    what: 'a taken key or unique index; a CAS that does not match; no record of the key',
  },
  {
    name: 'StoreUnavailableError, StoreFailedError, StoreRegexLimitError',
    pkg: '@leyyo/record',
    what: 'the store cannot be reached; any other failure; a regular expression stopped at the engine’s limit',
  },
  {
    name: 'RecordConnectionScope, RecordConnectionScopeItems',
    pkg: '@leyyo/record',
    what: 'the literal `process` or `request`, and its values',
  },
  {
    name: 'StoreCapabilityMode, StoreCapabilityModeItems',
    pkg: '@leyyo/record',
    what: 'the literal `native`, `fallback` or `none`, and its values',
  },
  {
    name: 'StoreCapabilities, StoreRecordCapabilities',
    pkg: '@leyyo/record',
    what: 'what `store.capabilities` and `store.recordCapabilities` answer',
  },
  {
    name: 'SystemRecord, RecordInsert, RecordQuery',
    pkg: '@leyyo/record',
    what: 'a record of a collection, the answer of `insertIfAbsent`, the input of `find`',
  },
  {
    name: 'RecordCollectionOptions, RecordIndex, RecordStartOptions',
    pkg: '@leyyo/record',
    what: 'the inputs of `define` and `start`',
  },
  {
    name: 'RecordClaimOptions, RecordExpireOptions',
    pkg: '@leyyo/record',
    what: 'the inputs of `claimDue` and `expire`',
  },
  {
    name: 'RECORD_MAX_LIMIT, RECORD_MAX_NAME, STORE_MAX_CLAIM',
    pkg: '@leyyo/record',
    what: '1000 records per `find`, 63 characters per name, 1000 records per claim',
  },
  {
    name: 'StoreValue, StoreRecord, StoreIndex, StoreClaim, StoreClaimPaths',
    pkg: '@leyyo/record',
    what: 'a JSON value, a record with its CAS, an index, a claim and its three fields',
  },
  {
    name: 'StoreQuery, StoreWhere, StoreCondition, StoreAny, StoreOr, StoreOrder, StoreScalar',
    pkg: '@leyyo/record',
    what: 'the query of a store: conditions (AND, any of, OR), orders and the window',
  },
  {
    name: 'StoreGroupQuery, StoreGroup, StoreGroupValue, StoreHaving, StoreGroupOrder, StoreGroupResult',
    pkg: '@leyyo/record',
    what: 'a grouped query of a store, for the reports of entities',
  },
  {
    name: 'RecordTransactionView, RecordTransactionInsert',
    pkg: '@leyyo/record',
    what: 'a collection inside a transaction of its store (`collection.join(tx)`), and what its `insertIfAbsent` answers: `isInserted` and the value, without a revision',
  },
  {
    name: 'StorePatch, StoreIncrement, StoreWriteOptions, StoreSchemaState, StoreTransaction',
    pkg: '@leyyo/record',
    what: 'a patch, a counter step, the CAS of a write, what `inspect` found, a transaction of a store',
  },
  {
    name: 'storeCheck, storeMatcher, storePatcher',
    pkg: '@leyyo/record',
    what: 'checks a query before a driver sees it; evaluates one in JavaScript; applies a patch in memory (`StoreCheck`, `StoreMatcher`, `StorePatcher`)',
  },
  {
    name: 'FIELD_TYPE_OPS, FIELD_TYPE_VALUES, FILTER_ARITY, STRING_OPS, ORDER_OPS, HAVING_OPS, FORBIDDEN_SEGMENTS, VALUE_NAME, FilterFieldType',
    pkg: '@leyyo/record',
    what: 'the tables the query check reads: operators per field type, how many values each takes, path segments no query may name',
  },
  {
    name: 'MemoryRecordStore, MemoryStoreSetup, MemoryStoreCollection',
    pkg: '@leyyo/record/testing',
    what: 'the memory store, its setup (`clock`, `strictSchema`, `uniqueIndexes`, `isolationKeys`) and its collection',
  },
  {
    name: 'SqlRecordStore, SqlRecordStoreSetup, SqlStoreCollection, SqlBuilder, SqlDialect, sqlText',
    pkg: '@leyyo/record-sql',
    what: 'the base of a SQL store, the query builder, what a dialect gives, a statement with its values (`SqlRecordStoreOptions`, `SqlRun`, `SqlSession`, `SqlTransactionSteps`, `SqlSelectNode`, `SqlClaimParts`, `SqlText`)',
  },
  {
    name: 'DocumentRecordStore, DocumentRecordStoreSetup, DocumentStoreCollection',
    pkg: '@leyyo/record-document',
    what: 'the base of a store on a document store of `@leyyo/document`, its setup and its collection (`DocumentRecordStoreOptions`)',
  },
  {
    name: 'PostgresRecordStoreSetup, MysqlRecordStoreSetup, MssqlRecordStoreSetup, OracleRecordStoreSetup',
    pkg: 'the SQL drivers',
    what: 'the setups: `.database(...)`, `.schema(...)`, `.attach()`',
  },
  {
    name: 'MongoRecordStoreSetup, CouchbaseRecordStoreSetup, FirestoreRecordStoreSetup, DynamoRecordStoreSetup',
    pkg: 'the document drivers',
    what: 'the setups: `.store(...)`, `.attach()`; `MongoStoreCollection` is MongoDB’s collection',
  },
  {
    name: 'CosmosRecordStoreSetup, CosmosRecordPartitions, cosmosRecordPartitions',
    pkg: '@leyyo/record-cosmos',
    what: 'the setup (`.store(...)`, `.isolationKeys(...)`) and the partitioner that gives Cosmos DB the first segment of a key',
  },
  {
    name: 'RecordStoreSuiteFactory, RecordStoreSuiteTarget, RecordCollectionSuiteFactory, RecordCollectionSuiteTarget',
    pkg: '@leyyo/record-testing',
    what: 'what a suite asks of the test file: how to open an empty collection or store, and how to remove it',
  },
];
