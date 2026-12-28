/**
 * The wide-column page (`/widecolumn/`), in four parts: a connection, tables, rows and cells,
 * row keys that make the reads, families and columns; conditional writes, the checks of a call,
 * scans and their limit, a connection injected into a service, the errors, Cassandra and its own
 * tables, the drivers and migrations, health and hooks; a driver of your own. The examples run on
 * `WidecolumnMemory` of `@leyyo/widecolumn/testing` (nothing to install), which sorts rows by the
 * UTF-8 bytes of their keys like Bigtable and HBase. Each example's code is shown as it is written
 * here and run as it is by `npm run examples:generate widecolumn` (`commands/examples.cjs`); its
 * outputs go into `widecolumn.generated.json`.
 *
 * The page draws the examples `natural` (`src/components/natural.ts`): each `out('label', expr);`
 * is shown as `console.log(expr);`, so an example reads as an application's code, one scenario
 * each. The test kit and the stand-in drivers are hidden lines (`// hide`); edge cases and
 * misuse errors are told in the summaries.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const WIDECOLUMN_SECTIONS: readonly PiiSink[] = [
  {
    id: 'connect',
    principles: ['12f-4'],
    level: 'build',
    label: 'A connection, tables, rows and cells',
    summary:
      "A wide-column database keeps tables of rows sorted by key; a row holds cells grouped in column families, `{ family: { qualifier: value } }`, and two rows of one table need not have the same columns. It takes billions of rows and constant writes (telemetry, events, profiles, time lines) and answers a read by key at once. A connection is set up once in `main.ts` with its driver, `WidecolumnBigtable.configure(WIDECOLUMN_BIGTABLE_CONFIG).attach()`; `WidecolumnHost` checks its config at the start, opens it on its first call (or at the start with `eager: true`, `WIDECOLUMN_BIGTABLE_EAGER`, `WIDECOLUMN_EAGER`, which wins; the memory database opens at the start unless `eager: false`) and closes it at the end. Until then no library is loaded and readiness answers `UP` with `connection: 'idle'`, so a wrong credential or a cluster that is down shows on that first call; `.native` before it throws `leyyo.widecolumn.not-open`. The library itself is at the driver’s `/sdk` entry (`import { bigtable } from '@leyyo/widecolumn-bigtable/sdk'`), no longer at its main entry. Every database is used through one row model: `createTable(table, families)`, `put(table, key, cells)` (atomic per row), `find(table, key)` (the row, or `undefined`), `delete`. Values are text, or bytes with `as: 'bytes'`. Why the row model and not CQL as the common API: rows by key with cells by family and qualifier is what Bigtable, HBase and Azure Tables share; Cassandra holds it in tables of a fixed shape and keeps CQL in its own `execute` (widecolumn-mono’s design, decision 1). Why a memory database in the base: there is no embedded wide-column engine to stand in for one (decision 9).",
    examples: [
      {
        id: 'widecolumn-connect',
        title: 'The live state of every bike, one row each',
        intro:
          'The app shows each bike’s battery and lock as they change, for forty thousand bikes, many times a minute. Each bike is one row; a new battery reading changes one cell and leaves the rest alone. When the lock reports it was removed, that column goes; a bike that was never seen has no row. The memory database of `@leyyo/widecolumn/testing` stands for Bigtable here; the same calls run on Bigtable, HBase, Cassandra and Azure Tables.',
        kind: 'run',
        logs: false,
        code: `import { WidecolumnHost, widecolumns } from '@leyyo/widecolumn';
import { WidecolumnMemory } from '@leyyo/widecolumn/testing';
import { testKit } from '@leyyo/test'; // hide

// src/main.ts: in production WidecolumnBigtable.configure(WIDECOLUMN_BIGTABLE_CONFIG)
function main(): void {
  WidecolumnMemory.configure({});
}
const app = await testKit.app({ classes: [WidecolumnHost], setup: main }); // hide
await widecolumns.get().createTable('bikes', ['info', 'state']); // hide

// src/fleet/bike-state.listener.ts
const db = widecolumns.get();
await db.put('bikes', 'b-17', { info: { model: 'Trail Blazer', shop: 'kadikoy' }, state: { battery: '81', lock: 'closed' } });
await db.put('bikes', 'b-17', { state: { battery: '64' } }); // only this cell changes
await db.delete('bikes', 'b-17', ['state:lock']); // the lock was taken off

// src/fleet/bike-state.controller.ts
const bike = await db.find('bikes', 'b-17');
out('bike', bike);
const missing = await db.find('bikes', 'b-99');
out('b-99', missing);
await app.stop(); // hide`,
      },
    ],
    nest: 'No module for wide-column databases: `@google-cloud/bigtable` or `cassandra-driver` as a provider, each with its own data model (mutations, CQL rows, entities) and its own calls.',
  },
  {
    id: 'row-keys',
    level: 'build',
    label: 'Row keys make the reads',
    summary:
      'A wide-column table has no secondary index: what can be read fast is a row by its key and a run of rows next to each other in key order. So the row key is designed for the reads: `bike#b-17#2026-11-22T08:15` keeps the rides of one bike together and in time order, and `scan(table, { prefix })` reads them; `start` (inclusive) and `end` (exclusive) read a range, such as one day. A key that starts with something that grows (a time alone) writes every new row at the end of the table, onto one server; a key that starts with the bike spreads the writes. Rows sort by the UTF-8 bytes of their keys, so a number in a key is padded (`0042`), a time is ISO 8601, and a prefix ends with its separator: `bike#b-17` also finds `bike#b-170`. A scan with only a `limit` reads the first rows of the table in key order.',
    examples: [
      {
        id: 'widecolumn-row-keys',
        title: 'A bike’s ride history, and the bug with b-170',
        intro:
          'The ride history of a bike is a run of rows whose keys start with the bike, so one scan reads it in time order. The first version scanned the prefix `bike#b-17` and showed b-170’s rides too; the prefix ends with its separator now. One day of the bike is a range of keys.',
        kind: 'run',
        logs: false,
        code: `import { WidecolumnHost, widecolumns } from '@leyyo/widecolumn';
import { WidecolumnMemory } from '@leyyo/widecolumn/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [WidecolumnHost], setup: () => { WidecolumnMemory.configure({}); } }); // hide
// src/rentals/ride-ended.listener.ts: keys by bike, then start time, so writes spread and reads stay together
const db = widecolumns.get();
await db.createTable('rides', ['ride']);
await db.put('rides', 'bike#b-21#2026-11-21T18:40', { ride: { shop: 'moda', minutes: '12' } });
await db.put('rides', 'bike#b-17#2026-11-22T08:15', { ride: { shop: 'kadikoy', minutes: '25' } });
await db.put('rides', 'bike#b-17#2026-11-21T17:05', { ride: { shop: 'kadikoy', minutes: '40' } });
await db.put('rides', 'bike#b-17#2026-11-22T12:30', { ride: { shop: 'moda', minutes: '15' } });
await db.put('rides', 'bike#b-170#2026-11-22T09:00', { ride: { shop: 'besiktas', minutes: '30' } });

// src/rentals/ride-history.controller.ts
const history = await db.scan('rides', { prefix: 'bike#b-17#' }); // the # keeps b-170 out
out('b-17', history.map((r) => r.key));

const oneDay = await db.scan('rides', { start: 'bike#b-17#2026-11-22', end: 'bike#b-17#2026-11-23' }); // end is exclusive
out('b-17 on 2026-11-22', oneDay.map((r) => r.key));
await app.stop(); // hide`,
      },
    ],
    nest: 'Each client reads a range its own way (a row range of Bigtable, a scanner of HBase, a clustering key of CQL), written for each.',
  },
  {
    id: 'families',
    level: 'build',
    label: 'Families and columns',
    summary:
      "A table declares its column families when it is made; their qualifiers are free, so a row of a rental may have a column per stop it made. A read or a scan asks only for what it needs with `columns`: a family (`state`) or one column (`state:battery`), so a row of a thousand cells does not travel whole for one value. `delete` takes the same: a family (the row keeps its other families), columns, or the whole row. Values are text by default; `as: 'bytes'` reads them as bytes (a packed reading, an image thumbnail), and a write takes a `Uint8Array` for them.",
    examples: [
      {
        id: 'widecolumn-families',
        title: 'The ride card needs the minutes, not the GPS trace',
        intro:
          'A ride row holds its summary, a column per stop and the raw GPS trace as bytes. The ride card of the app read the whole row and was slow on mobile data; now each screen asks only for the columns it shows, and the support tool reads the GPS as bytes.',
        kind: 'run',
        logs: false,
        code: `import { WidecolumnHost, widecolumns } from '@leyyo/widecolumn';
import { WidecolumnMemory } from '@leyyo/widecolumn/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [WidecolumnHost], setup: () => { WidecolumnMemory.configure({}); } }); // hide
await widecolumns.get().createTable('rides', ['ride', 'stops', 'raw']); // hide
const key = 'bike#b-17#2026-11-22T08:15';
// src/rentals/ride-ended.listener.ts: the qualifiers of a family are free, one column per stop
await widecolumns.get().put('rides', key, {
  ride: { shop: 'kadikoy', minutes: '25' },
  stops: { '08:21': 'moda', '08:33': 'fenerbahce' },
  raw: { gps: new Uint8Array([0x29, 0x0f, 0x3a, 0x12]) },
});

// src/rentals/ride-card.controller.ts: one column
const minutes = await widecolumns.get().find('rides', key, { columns: ['ride:minutes'] });
out('minutes', minutes?.cells);

// src/rentals/ride-map.controller.ts: one family
const stops = await widecolumns.get().find('rides', key, { columns: ['stops'] });
out('stops', stops?.cells);

// src/support/gps-trace.controller.ts: bytes, not text
const raw = await widecolumns.get().find('rides', key, { columns: ['raw:gps'], as: 'bytes' });
const gps = raw?.cells.raw?.gps as Uint8Array;
out('gps', Buffer.from(gps).toString('hex'));
await app.stop(); // hide`,
      },
    ],
    nest: 'Each client filters columns its own way (a family filter of Bigtable, a column list of HBase, a `SELECT` of CQL).',
  },
  {
    id: 'conditional',
    principles: ['single-source'],
    level: 'scale',
    label: 'Conditional writes: locks and first values',
    summary:
      '`putIf(table, key, check, cells)` writes only while one cell holds a value, or is missing (`value: undefined`), atomically on every database: two processes that read the same value never both write. `deleteIf` deletes the same way, so only the holder of a lock frees it; once it is freed, the next `putIf` with `value: undefined` takes it. They make locks, leases and first values across pods without another store: a nightly report only one pod runs, a bike reserved by one user only. Each database does it in its own way, a lightweight transaction on Cassandra, `checkAndMutateRow` on Bigtable, check-and-put on HBase, an ETag on Azure Tables; the call is the same. Why in the database and not in Redis: a lock kept beside the row it guards needs no second system, and it survives a Redis restart that the cache is allowed to have.',
    examples: [
      {
        id: 'widecolumn-conditional',
        title: 'Two riders tap “reserve” on the same bike',
        intro:
          'Ada and Bora both tapped “reserve” on b-17 within the same second, and both got a reservation. Now the hold is written only while nobody holds the bike: Ada wins, Bora is told it is taken. Later Bora’s app, confused, tries to free the bike and changes nothing, because only the holder frees it.',
        kind: 'run',
        logs: false,
        code: `import { WidecolumnHost, widecolumns } from '@leyyo/widecolumn';
import { WidecolumnMemory } from '@leyyo/widecolumn/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [WidecolumnHost], setup: () => { WidecolumnMemory.configure({}); } }); // hide
await widecolumns.get().createTable('bikes', ['hold']); // hide
// src/rentals/reservation.service.ts
function reserve(user: string): Promise<boolean> {
  // Written only while hold:user is missing; atomic on every database
  return widecolumns.get().putIf('bikes', 'b-17', { column: 'hold:user', value: undefined }, { hold: { user, until: '2026-11-22T08:30:00Z' } });
}

function release(user: string): Promise<boolean> {
  // Deleted only while this user holds it
  return widecolumns.get().deleteIf('bikes', 'b-17', { column: 'hold:user', value: user }, ['hold']);
}

const [ada, bora] = await Promise.all([reserve('u-ada'), reserve('u-bora')]);
out('ada', ada);
out('bora', bora);

out('freed by bora', await release('u-bora'));
out('freed by ada', await release('u-ada'));
await app.stop(); // hide`,
      },
    ],
    nest: 'Each client has its own conditional write (an `IF` of CQL, a `checkAndMutate` with filters), when the developer knows it exists.',
  },
  {
    id: 'counters',
    principles: ['single-source'],
    level: 'scale',
    label: 'Counters: increment',
    summary:
      "A counter read, raised and written back loses counts as soon as two processes do it at once. `increment(table, key, column, by = 1)` adds `by` (a safe integer, negative to count down) to one cell atomically and gives the new value as a `bigint`; a missing cell counts from 0, and increments made at once all count (`@leyyo/widecolumn` 2.0.38).\n\n**How each database does it.** Bigtable adds in the database (`ReadModifyWriteRow`). Cassandra, HBase, Azure Tables and the memory driver read the cell and write it back with `putIf` on the value read, again while another writer won.\n\n**The cell** holds a signed 64-bit big-endian integer, the form of Bigtable’s and HBase’s counters, so a counter written here is one their own tools read. Read it with `as: 'bytes'` and `widecolumnCounter.decode(...)`.\n\n**Limits to know.** A cell that holds something else than 8 bytes, or a sum out of the 64-bit range, is `WidecolumnQueryError`; a column without a qualifier is `leyyo.widecolumn.invalid-check` and a `by` that is no safe integer `leyyo.widecolumn.invalid-increment`. Where the cell is read and written back, a writer that loses 50 times in a row gets `WidecolumnTimeoutError`: a counter written by very many processes at once belongs on Bigtable, or in a counter table of Cassandra through `execute`. The metrics count it as the operation `increment`.",
    examples: [
      {
        id: 'widecolumn-counters',
        title: 'How many times a station was visited',
        intro:
          'Every unlock at a station adds one to its visits, from many pods at once. Forty unlocks arrive together and none is lost; a bike returned by mistake takes one back.',
        kind: 'run',
        logs: false,
        code: `import { WidecolumnHost, widecolumnCounter, widecolumns } from '@leyyo/widecolumn';
import { WidecolumnMemory } from '@leyyo/widecolumn/testing';
import { testKit } from '@leyyo/test'; // hide

// hide-start
function main(): void {
  WidecolumnMemory.configure({});
}
const app = await testKit.app({ classes: [WidecolumnHost], setup: main });
await widecolumns.get().createTable('stations', ['stats']);
// hide-end
// src/fleet/unlock.listener.ts
const db = widecolumns.get();
const first = await db.increment('stations', 'kadikoy', 'stats:visits'); // a bigint: 1n
out('first unlock', Number(first));

await Promise.all(Array.from({ length: 40 }, () => db.increment('stations', 'kadikoy', 'stats:visits')));
out('after 40 at once, one taken back', Number(await db.increment('stations', 'kadikoy', 'stats:visits', -1)));

// the cell as the database keeps it
const row = await db.find('stations', 'kadikoy', { columns: ['stats:visits'], as: 'bytes' });
out('decoded', Number(widecolumnCounter.decode(row!.cells.stats!.visits!)));
await app.stop(); // hide`,
      },
    ],
    nest: 'Each client’s own call: `row.increment` of `@google-cloud/bigtable`, a `counter` column in CQL, nothing on Azure Tables.',
  },
  {
    id: 'versions',
    principles: ['fail-fast'],
    level: 'scale',
    label: 'Timestamps, versions and time to live',
    summary:
      'A cell has a timestamp; a family may keep several versions of a cell and may expire its cells, and one write may expire its own (`@leyyo/widecolumn` 2.0.39). `put` and `putMany` take `{ timestampMs, ttlSeconds }`; `createTable` takes a family as a name or `{ name, maxVersions, ttlSeconds }`; `findVersions(table, key, { columns?, as?, maxVersions? })` gives the versions of each cell with their timestamps, the newest first, or `undefined`, in milliseconds on every database, and `find` stays the latest value.\n\n**Timestamps.** `timestampMs` is milliseconds since the epoch, a whole number from 1; without it the write gets the time of the write. The newest timestamp is the value `find` gives: a write with an older one never replaces it, and a timestamp in the future hides later writes without one until then. Take the timestamps of a table from one source: all from the callers, or none. `findVersions` gives at most `maxVersions` of a cell, every version the family keeps without it, and reads one row; a database of one version (Cassandra) gives that one with its timestamp.\n\n**Time to live.** `ttlSeconds` is whole seconds from 1 to `MAX_TTL_SECONDS` (20 years); `0` is refused (`leyyo.widecolumn.invalid-ttl`), since the databases read it in opposite ways (no limit on Cassandra, expired at once elsewhere): leave it out for no limit. A family’s time counts from the timestamp of each cell, a write’s from the moment of the write. A cell past its time is never read, also while the database still holds it: Bigtable collects its garbage when it compacts, up to a week later, so its driver reads the rules of a table once per connection (`GetTable`, the principal needs `bigtable.tables.get`) and leaves such cells out.\n\n**What each database has.** The connection says it with four flags, `hasTimestamps`, `hasVersions`, `hasCellTtl` and `hasFamilyTtl` (the table below the example), and the rest is refused with a `DeveloperError` that names the fix, never left out silently. The four refusals are `leyyo.widecolumn.no-timestamps`, `no-versions`, `no-cell-ttl` and `no-family-ttl`; the fix of a time to live in the wrong place names the form the database has (Cassandra takes `ttlSeconds` per write, `USING TTL`; Bigtable and HBase per family, as their garbage collection rule or `VERSIONS` and `TTL` of the schema). Azure Table Storage keeps one version of an entity, sets its `Timestamp` itself and has no time to live, so it refuses all four: expire its rows with a job that deletes them.\n\n**Limits to know.** A table that exists keeps the versions and the time to live it has; `createTable` changes none, and a family given twice with different settings is `leyyo.widecolumn.invalid-family`. `putIf`, `deleteIf` and `increment` take no timestamp and no time to live. A delete removes every version (on Cassandra a cell with a later timestamp than the delete stays). The metrics count `findVersions` as the operation `find-versions`.',
    examples: [
      {
        id: 'widecolumn-versions',
        title: 'The three last positions of a bike, and a message that came late',
        intro:
          'The fleet keeps the three newest positions of each bike, each at the time the bike measured it, not the time the message reached a pod, and for thirty days. Messages arrive late and out of order: one measured before the newest arrives last and never becomes the position. The memory database has every flag; on Bigtable and HBase the same calls run, on Cassandra the family keeps one version.',
        kind: 'run',
        logs: false,
        code: `import { WidecolumnHost, widecolumns } from '@leyyo/widecolumn';
import { WidecolumnMemory } from '@leyyo/widecolumn/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [WidecolumnHost], setup: () => { WidecolumnMemory.configure({}); } }); // hide
// src/migrations/0003-positions.ts: three versions of a position, for thirty days
const db = widecolumns.get();
await db.createTable('bikes', ['profile', { name: 'position', maxVersions: 3, ttlSeconds: 2_592_000 }]);

// src/fleet/position.listener.ts: the timestamp is when the bike measured it
const now = Date.now();
await db.put('bikes', 'b-17', { position: { at: '41.01,28.97' } }, { timestampMs: now - 3000 });
await db.put('bikes', 'b-17', { position: { at: '41.02,28.98' } }, { timestampMs: now - 1000 });
await db.put('bikes', 'b-17', { position: { at: '41.00,28.96' } }, { timestampMs: now - 2000 }); // came late

// src/fleet/bike-map.controller.ts
const latest = await db.find('bikes', 'b-17', { columns: ['position'] });
out('position', latest?.cells.position);
const trail = await db.findVersions('bikes', 'b-17', { columns: ['position'] });
out('trail', trail?.cells.position?.at?.map((v) => v.value)); // the newest first
out('flags', { hasVersions: db.hasVersions, hasCellTtl: db.hasCellTtl, hasFamilyTtl: db.hasFamilyTtl });
await app.stop(); // hide`,
      },
    ],
    nest: 'Each driver’s API by hand: `USING TIMESTAMP` and `USING TTL` in CQL, a cell `timestamp` and a garbage collection rule on Bigtable, `timestamp`, `?v=` and `TTL` on the HBase REST server, each with its own unit; a scheduled delete on Azure Tables.',
  },
  {
    id: 'checks',
    principles: ['fail-fast'],
    level: 'scale',
    label: 'What a call is checked for, and the limit of a scan',
    summary:
      'Every call is checked before it reaches the database, the same on every driver: a row key is not empty, a column is a family or `family:qualifier`, a scan takes a prefix or a range, not both, a conditional write names one cell (`A row key is not empty`, `A scan takes a prefix or a range of keys, not both`: developer errors). A table or a family the database lacks is a `WidecolumnQueryError` of the database, as Bigtable and HBase answer; the memory database answers the same. A scan reads at most `maxScanRows` rows (100 000 by default): a larger `limit` is lowered to it, with a warning logged once per connection, never refused, since a limit may come from a user. `timeoutMs` (5 minutes) bounds every operation. Why lower the limit instead of refusing it: the limit may come from a user, and an admin page that asked for a bit much should get a page, not an error.',
    examples: [
      {
        id: 'widecolumn-checks',
        title: 'The admin panel asks for fifty rides, the service allows three',
        intro:
          'An admin page lets support choose how many rides to list, and someone chose fifty thousand. A scan reads at most `maxScanRows`; a larger limit is lowered with a warning, never refused. `maxScanRows` is 3 here to show it (`WIDECOLUMN_BIGTABLE_MAX_SCAN_ROWS` in a service, 100 000 by default).',
        kind: 'run',
        logs: false,
        code: `import { WidecolumnHost, widecolumns } from '@leyyo/widecolumn';
import { WidecolumnMemory } from '@leyyo/widecolumn/testing';
import { testKit } from '@leyyo/test'; // hide

// src/main.ts
function main(): void {
  WidecolumnMemory.configure({ maxScanRows: 3 });
}
const app = await testKit.app({ classes: [WidecolumnHost], setup: main }); // hide
await widecolumns.get().createTable('rides', ['ride']); // hide
for (const n of [1, 2, 3, 4, 5]) await widecolumns.get().put('rides', \`bike#b-17#000\${n}\`, { ride: { minutes: String(n * 10) } }); // hide

// src/support/rides-admin.controller.ts: the limit came from the page
const rows = await widecolumns.get().scan('rides', { limit: 50 });
out('rows', rows.length);
await app.stop(); // hide`,
      },
    ],
    nest: 'The library or the server finds the mistake, each with its own message; a scan without a limit reads the table into memory.',
  },
  {
    id: 'inject',
    principles: ['inversion-of-control', '12f-3'],
    level: 'scale',
    label: 'A telemetry service, injected',
    summary:
      '`@InjectWidecolumn(name)` gives a service the connection of a name; `@InjectWidecolumn(WidecolumnBigtable, name)` typed by its class, so `native` is the library’s client for what only that database has (a garbage-collection policy, a CQL statement). A service writes what comes in at a high rate (the position and battery of every bike every minute) as rows keyed for its reads, and reads the latest ones by key. The health check of the connection lists the classes that inject it.',
    examples: [
      {
        id: 'widecolumn-inject',
        title: 'Where is b-17 right now?',
        intro:
          'Every bike sends its position and battery each minute, and the map asks for the latest one of a bike. The key puts the time in reverse after the bike, so the newest reading comes first in a scan and the latest is one row.',
        kind: 'run',
        logs: false,
        code: `import { Injectable } from '@leyyo/core';
import { InjectWidecolumn, WidecolumnHost, type WidecolumnBase } from '@leyyo/widecolumn';
import { WidecolumnMemory } from '@leyyo/widecolumn/testing';
import { testKit } from '@leyyo/test'; // hide

// src/telemetry/telemetry.service.ts
// The time in reverse, padded: later readings sort first
const reversed = (iso: string) => String(9999999999999 - Date.parse(iso)).padStart(13, '0');

@Injectable()
class Telemetry {
  @InjectWidecolumn('telemetry')
  accessor db!: WidecolumnBase;

  async record(bikeId: string, at: string, battery: number, lat: number, lng: number): Promise<void> {
    await this.db.put('readings', \`\${bikeId}#\${reversed(at)}\`, { r: { at, battery: String(battery), pos: \`\${lat},\${lng}\` } });
  }

  async latest(bikeId: string) {
    const [row] = await this.db.scan('readings', { prefix: \`\${bikeId}#\`, limit: 1 });
    return row?.cells.r;
  }
}

// src/main.ts: in production WidecolumnBigtable.named('telemetry').configure(WIDECOLUMN_BIGTABLE_CONFIG)
function main(): void {
  WidecolumnMemory.create('telemetry').configure({});
}
// hide-start
const app = await testKit.app({ classes: [WidecolumnHost, Telemetry], setup: main });
const telemetry = app.get(Telemetry);
await telemetry.db.createTable('readings', ['r']);
// hide-end

// src/telemetry/readings.listener.ts
await telemetry.record('b-17', '2026-11-22T08:00:00Z', 82, 40.9901, 29.0263);
await telemetry.record('b-17', '2026-11-22T08:01:00Z', 81, 40.9895, 29.0281);
await telemetry.record('b-21', '2026-11-22T08:00:30Z', 55, 40.9812, 29.0405);

// src/map/bike-position.controller.ts
const latest = await telemetry.latest('b-17');
out('latest', latest);
await app.stop(); // hide`,
      },
    ],
    nest: 'A provider with a token of your own holding the client; nothing tells which classes use it.',
  },
  {
    id: 'errors',
    principles: ['graceful-degradation', 'timeouts'],
    level: 'scale',
    label: 'The errors of a database, and one it can run without',
    summary:
      "Every driver maps its library’s errors to the same classes: a server that cannot be reached or a broken connection is `WidecolumnUnavailableError` (503) and marks the connection down; an operation that timed out `WidecolumnTimeoutError` (504); a throttled one `WidecolumnQuotaError` (429), common on Bigtable and Azure Tables; refused credentials `WidecolumnAuthenticationError`; an operation the database could not run `WidecolumnQueryError`; anything else `WidecolumnDatabaseError`. `.optional()` lets the service start without the database: the features that need it answer 503 while the rest works. `WidecolumnBigtable.named('events').configure(WIDECOLUMN_BIGTABLE_CONFIG).optional()` is logged once when it is down as it opens (at the start when eager, else at its first call), probed in the background, its operations fail at once with `WidecolumnUnavailableError` until it is back, and its health check says `required: false`. Why throttling is a 429 and not a 503: a busy table is not a lost one, so only a broken connection takes it out of service.",
    examples: [
      {
        id: 'widecolumn-errors',
        title: 'Bigtable is unreachable; the map says so at once',
        intro:
          'A network policy change cut the pods off from Bigtable for a few minutes. The map’s bike position answered a quick 503 instead of hanging, and the app showed the last known position. A hidden line closes the connection to stand for the lost one.',
        kind: 'run',
        logs: false,
        code: `import { WidecolumnHost, WidecolumnUnavailableError, widecolumns } from '@leyyo/widecolumn';
import { WidecolumnMemory } from '@leyyo/widecolumn/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [WidecolumnHost], setup: () => { WidecolumnMemory.configure({}); } }); // hide
await widecolumns.get().createTable('bikes', ['info']); // hide
await widecolumns.get().close(); // hide
// src/map/bike-position.controller.ts
try {
  await widecolumns.get().find('bikes', 'b-17');
} catch (e) {
  if (e instanceof WidecolumnUnavailableError) out('503', e.message); // at once, no network timeout
}
await app.stop(); // hide`,
      },
    ],
    nest: 'Each client throws its own errors, mapped by hand; a Bigtable `RESOURCE_EXHAUSTED` and a Cassandra `WriteTimeout` look nothing alike.',
  },
  {
    id: 'cassandra',
    level: 'scale',
    label: 'Cassandra and its own tables',
    summary:
      '`@leyyo/widecolumn-cassandra` speaks the Cassandra protocol, so it covers ScyllaDB, Amazon Keyspaces, Azure Cosmos DB for Apache Cassandra and DataStax Astra too. The row methods keep their tables in one shape, a wide row per key, one partition per row, so a `put` is atomic and a wide row is read page by page, never cut off. Cassandra spreads rows by a hash of their key, so there is no key order: `scan` is refused (`hasScan` is `false`), and a read by range is a table of the application’s own with a clustering key, reached with `execute(cql, params)`, prepared, measured and bounded by `executeMaxRows` (100 000) so a large result fails instead of coming back cut off. Why refuse `scan` instead of scanning anyway: rows in hash order come back in no useful order, and a “range” that silently means “everything” would read the whole cluster.',
    examples: [
      {
        id: 'widecolumn-cassandra',
        title: 'Rider profiles on Cassandra, and rides by time in a table of their own',
        intro:
          'Rider profiles live on Cassandra through the row model. The rides of a bike by time need an order Cassandra’s hash does not give, so they are a table of the application with a clustering key, read with CQL.',
        kind: 'code',
        code: `// src/main.ts
import { WIDECOLUMN_CASSANDRA_CONFIG, WidecolumnCassandra } from '@leyyo/widecolumn-cassandra';

// WIDECOLUMN_CASSANDRA_PROFILES_CONTACT_POINTS, _LOCAL_DATA_CENTER, _KEYSPACE
export const profiles = WidecolumnCassandra.named('profiles').configure(WIDECOLUMN_CASSANDRA_CONFIG).attach();

// src/riders/profile.service.ts
await profiles.put('users', 'u-7', { profile: { name: 'Ada' } }); // the row model
profiles.hasScan; // false: rows are spread by a hash of their key

// src/rentals/rides-by-bike.repo.ts: a table of your own, clustered by start time
await profiles.execute(
  'SELECT started_at, minutes FROM rides_by_bike WHERE bike_id = ? AND started_at >= ? LIMIT 20',
  ['b-17', new Date('2026-11-22T00:00:00Z')],
);`,
      },
    ],
    nest: '`cassandra-driver` as a provider: CQL everywhere, its paging and its errors handled by hand.',
  },
  {
    id: 'drivers',
    level: 'scale',
    label: 'The drivers, and tables made by migrations',
    summary:
      'Bigtable on its SDK, HBase over its REST server, Cassandra and its family on `cassandra-driver`, Azure Table Storage and Cosmos DB for Table on `@azure/data-tables`. The row model is the same on all of them; what differs is said by the driver (`hasScan`, how a check is written) and by its README. On HBase a `scan` with a `prefix` is sent as the range of its keys, never as the REST scanner’s own prefix: on HBase 2.1 that one starts at the prefix and reads on to the end of the table. A table is made by `createTable`, which does nothing when it exists; a table a service only uses is made once by a migration of `@leyyo/widecolumn-migrate`, run under a lease kept with a conditional write, not by every pod at its start.',
    examples: [
      {
        id: 'widecolumn-drivers',
        title: 'Telemetry on Bigtable, history on HBase, profiles on Azure Tables',
        intro:
          'Three teams, three clouds. Each database is one setup line, and the readings table is made once by a migration instead of by every pod at its start.',
        kind: 'code',
        code: `// src/main.ts
import { WIDECOLUMN_AZURE_CONFIG, WidecolumnAzure } from '@leyyo/widecolumn-azure';
import { WIDECOLUMN_BIGTABLE_CONFIG, WidecolumnBigtable } from '@leyyo/widecolumn-bigtable';
import { WIDECOLUMN_HBASE_CONFIG, WidecolumnHbase } from '@leyyo/widecolumn-hbase';

WidecolumnBigtable.named('telemetry').configure(WIDECOLUMN_BIGTABLE_CONFIG); // _PROJECT_ID, _INSTANCE_ID
WidecolumnHbase.named('history').configure(WIDECOLUMN_HBASE_CONFIG); // _URL of the REST server
WidecolumnAzure.named('profiles').configure(WIDECOLUMN_AZURE_CONFIG); // _CONNECTION_STRING

// src/migrations/0002-readings.ts
import { widecolumnMigrations } from '@leyyo/widecolumn-migrate';

widecolumnMigrations.define({
  connection: 'telemetry',
  version: 2,
  name: 'readings-table',
  up: async (db) => {
    await db.createTable('readings', ['r', 'raw']); // does nothing when it exists
  },
});`,
      },
    ],
    nest: 'One client per database, its configuration read by hand; tables made by a script of their own.',
  },
  {
    id: 'operations',
    principles: ['12f-11'],
    level: 'scale',
    label: 'Health, metrics and hooks',
    summary:
      "`WidecolumnHost` gives every connection a non-critical health check, `widecolumn-<name>` (`UP` with `connection: 'idle'` before it opens, without opening it), and `widecolumnMetrics` counts its operations: `widecolumn_operations_total` (`connection`, `op`: `find`, `put`, `delete`, `scan`, ...; `result`: `ok`, `not-found`, `error`) and `widecolumn_operation_duration_seconds`. A table, a key or a value is never a label. They reach the endpoints once the application imports `@leyyo/app-infra`. A hook (`widecolumns.hook(...)`) is told when a connection opens and closes, with how it was configured; a secret field goes out as an HMAC digest.",
    examples: [
      {
        id: 'widecolumn-operations',
        title: 'What the platform hears when telemetry connects',
        intro:
          'The platform team keeps track of which service uses which wide-column database and with which limits. A hook in `main.ts` hears the connection open (at the start when eager, else at its first call) and close at the end; here it prints what it hears, with the memory database standing for the real one (it opens at the start by default).',
        kind: 'run',
        logs: false,
        code: `import { WidecolumnHost, widecolumns } from '@leyyo/widecolumn';
import { WidecolumnMemory } from '@leyyo/widecolumn/testing';
import { testKit } from '@leyyo/test'; // hide

// src/main.ts
function main(): void {
  widecolumns.hook({
    opened: (e) => {
      out('opened', { area: e.area, tech: e.tech, name: e.name, given: e.given, fields: e.fields });
    },
    closed: (e) => {
      out('closed', e.name);
    },
  });
  WidecolumnMemory.named('telemetry').configure({ maxScanRows: 5000 });
}
// hide-start
const app = await testKit.app({ classes: [WidecolumnHost], setup: main });
await app.stop();
// hide-end`,
      },
    ],
    nest: 'Health checks with `@nestjs/terminus` and an indicator written for each database; metrics through a library of your choice.',
  },
  {
    id: 'own-driver',
    principles: ['solid-o', 'solid-l'],
    level: 'extend',
    label: 'A driver of your own',
    summary:
      'A database the platform has no driver for gets one by extending `WidecolumnBase`, with a setup of `WidecolumnSetup`: the driver opens, closes and checks its client (`open`, `shut`, `check`), makes and removes tables (`makeTable`, `removeTable`), reads, writes and removes rows, with and without a check (`readRow`, `writeRow`, `writeRowIf`, `removeRow`, `removeRowIf`), scans a range (`scanRows`, or `hasScan = false`) and maps its library’s errors (`errorClassOf`). The base gives it the checks of every key, column, check and range, the limit of a scan, the time limit, the filtering of columns, metrics, health and hooks. `widecolumnSuite` of `@leyyo/widecolumn-testing` is the shared suite every driver passes; it runs against the memory database on every test run. Why a shared suite: it is the contract written as tests, so a new database keeps keys, families, conditional writes and scan limits like the others, and a service that moves to it keeps its behaviour. A driver says in `static defaultEager` whether its connections open at the start when neither their `eager` nor `WIDECOLUMN_EAGER` decides: `false` on `WidecolumnBase`, `true` on `WidecolumnMemory`, which opens nothing real; it loads its library in `open` with `await import(...)` and re-exports it from its `/sdk` entry only.',
    examples: [
      {
        id: 'widecolumn-own-driver',
        title: 'Acme’s table store, as a driver',
        intro:
          'A partner runs a table store of its own, Acme, with an atomic check-and-write. The driver writes only what is about Acme; `WidecolumnMemory` is a complete one to read. Its test runs the shared suite against a real Acme server.',
        kind: 'code',
        code: `// src/acme/widecolumn-acme.ts
import { WidecolumnBase, type WidecolumnSetup, WidecolumnUnavailableError, type WidecolumnErrorClass, type WidecolumnRawCells, type WidecolumnRawCheck } from '@leyyo/widecolumn';
import { AcmeClient, isConnectionLost, type AcmeOptions } from 'acme-tables';

export interface WidecolumnAcmeOptions extends AcmeOptions {}

export class WidecolumnAcme extends WidecolumnBase<AcmeClient, WidecolumnAcmeOptions> {
  static create(name?: string): WidecolumnSetup<WidecolumnAcme, WidecolumnAcmeOptions> { /* the setup */ }
  protected async open(): Promise<AcmeClient> {
    return new AcmeClient(this.options());
  }
  protected async shut(client: AcmeClient): Promise<void> {
    await client.close();
  }
  protected async check(client: AcmeClient): Promise<void> { /* the server answers */ }
  protected async makeTable(client: AcmeClient, table: string, families: readonly string[]): Promise<void> { /* ... */ }
  // removeTable, readRow, writeRow, removeRow
  protected async writeRowIf(client: AcmeClient, table: string, key: string, check: WidecolumnRawCheck, cells: WidecolumnRawCells) {
    // Acme's own atomic check-and-write; true when written
  }
  // removeRowIf, scanRows (or: override readonly hasScan = false)
  protected errorClassOf(e: unknown): WidecolumnErrorClass | undefined {
    return isConnectionLost(e) ? WidecolumnUnavailableError : undefined; // the rest: WidecolumnDatabaseError
  }
}

// test/acme.test.ts: the contract every driver passes
import { widecolumnSuite } from '@leyyo/widecolumn-testing';

widecolumnSuite(3, () => WidecolumnAcme.create().configure({ url: process.env.WIDECOLUMN_ACME_URL! }));`,
      },
    ],
    nest: 'A service of your own around the client; nothing it shares with the services of other databases.',
  },
];

/** The setup of a connection, the same for every driver. */
export const WIDECOLUMN_SETUP: readonly { method: string; takes: string }[] = [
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
    takes: 'once: the service starts without the database; a probe opens it later',
  },
  {
    method: '.hook(hook)',
    takes: 'any number: a hook of this connection only, told when it opens and closes',
  },
  {
    method: '.attach()',
    takes:
      'adds the connection to the pool; it opens at bootstrap when `eager` (the memory database by default), else on its first call',
  },
];

/** What a connection does. */
export const WIDECOLUMN_MEMBERS: readonly { member: string; does: string }[] = [
  {
    member: 'widecolumns.get(name?), widecolumns.get(Class, name?)',
    does: 'the connection of the name (`main` without one), typed by its class',
  },
  {
    member: 'createTable(table, families), dropTable(table)',
    does: 'makes a table when it is missing, drops one when it exists; a family is a name, or `{ name, maxVersions?, ttlSeconds? }`',
  },
  {
    member: 'put(table, key, cells, { timestampMs?, ttlSeconds? }?)',
    does: 'writes cells `{ family: { qualifier: value } }`, atomic per row; a timestamp and a time to live where the database has them',
  },
  {
    member: 'findVersions(table, key, { columns?, as?, maxVersions? })',
    does: 'the versions of each cell with their timestamps, the newest first, or `undefined`; refused where `hasTimestamps` is false',
  },
  {
    member: 'find(table, key, { columns?, as? })',
    does: "the row, or `undefined`; values as text, or bytes with `as: 'bytes'`",
  },
  { member: 'delete(table, key, columns?)', does: 'the row, or its families and columns' },
  {
    member: 'putIf, deleteIf (table, key, check, ...)',
    does: 'only while one cell holds a value (or is missing), atomically; `true` when done',
  },
  {
    member: 'scan(table, { prefix?, start?, end?, limit?, columns? })',
    does: 'rows in key order, 100 by default, at most `maxScanRows`; refused where `hasScan` is false',
  },
  { member: 'ping()', does: 'the health check' },
  {
    member: 'native, mapError(e, op?)',
    does: 'the library’s client once open (before, `leyyo.widecolumn.not-open`); its errors as the classes of the area',
  },
];

/** What each database has, by the flags of a connection (`@leyyo/widecolumn` README). */
export const WIDECOLUMN_FEATURES: readonly {
  flag: string;
  allows: string;
  memory: string;
  cassandra: string;
  bigtable: string;
  hbase: string;
  azure: string;
}[] = [
  {
    flag: 'hasTimestamps',
    allows: '`timestampMs` of `put`/`putMany`, `findVersions`',
    memory: 'yes',
    cassandra: 'yes',
    bigtable: 'yes',
    hbase: 'yes',
    azure: 'no',
  },
  {
    flag: 'hasVersions',
    allows: '`maxVersions` above 1 of a family',
    memory: 'yes',
    cassandra: 'no',
    bigtable: 'yes',
    hbase: 'yes',
    azure: 'no',
  },
  {
    flag: 'hasCellTtl',
    allows: '`ttlSeconds` of `put`/`putMany`',
    memory: 'yes',
    cassandra: 'yes',
    bigtable: 'no',
    hbase: 'no',
    azure: 'no',
  },
  {
    flag: 'hasFamilyTtl',
    allows: '`ttlSeconds` of a family',
    memory: 'yes',
    cassandra: 'no',
    bigtable: 'yes',
    hbase: 'yes',
    azure: 'no',
  },
];

/** The shared limits, with their defaults (`WIDECOLUMN_LIMIT_DEFAULTS`); `0` turns each off. */
export const WIDECOLUMN_LIMITS: readonly { option: string; does: string }[] = [
  {
    option: 'timeoutMs',
    does: '300000 (5 minutes) per operation; Cassandra and HBase keep their library’s own bound when it is missing',
  },
  {
    option: 'maxScanRows',
    does: '100000, the most rows one scan reads; a larger `limit` is lowered to it, with a warning once per connection',
  },
];
