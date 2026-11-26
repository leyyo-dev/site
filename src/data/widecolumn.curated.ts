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
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const WIDECOLUMN_SECTIONS: readonly PiiSink[] = [
  {
    id: 'connect',
    principles: ['12f-4'],
    level: 'beginner',
    label: 'A connection, tables, rows and cells',
    summary:
      "A wide-column database keeps tables of rows sorted by key; a row holds cells grouped in column families, `{ family: { qualifier: value } }`, and two rows of one table need not have the same columns. It takes billions of rows and constant writes (telemetry, events, profiles, time lines) and answers a read by key at once. A connection is set up once in `main.ts` with its driver, `WidecolumnBigtable.configure(WIDECOLUMN_BIGTABLE_CONFIG).attach()`; `WidecolumnHost` opens it at the start and closes it at the end. Every database is used through one row model: `createTable(table, families)`, `put(table, key, cells)` (atomic per row), `find(table, key)` (the row, or `undefined`), `delete`. Values are text, or bytes with `as: 'bytes'`.",
    examples: [
      {
        id: 'widecolumn-connect',
        title: 'The state of a bike',
        intro:
          'The memory database here; the same calls run on Bigtable, HBase, Cassandra and Azure Tables.',
        kind: 'run',
        logs: false,
        code: `import { WidecolumnHost, widecolumns } from '@leyyo/widecolumn';
import { WidecolumnMemory } from '@leyyo/widecolumn/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [WidecolumnHost],
  setup: () => {
    WidecolumnMemory.configure({}).attach(); // main.ts: WidecolumnBigtable.configure(WIDECOLUMN_BIGTABLE_CONFIG).attach()
  },
});
const db = widecolumns.get();
await db.createTable('bikes', ['info', 'state']);
await db.put('bikes', 'b-17', { info: { model: 'Trail Blazer', shop: 'kadikoy' }, state: { battery: '81', lock: 'closed' } });
await db.put('bikes', 'b-17', { state: { battery: '64' } }); // only this cell changes
out('the row', await db.find('bikes', 'b-17'));
await db.delete('bikes', 'b-17', ['state:lock']);
out('after deleting one column', (await db.find('bikes', 'b-17'))?.cells.state);
out('a row that does not exist', (await db.find('bikes', 'b-99')) ?? null);
await app.stop();`,
      },
    ],
    nest: 'No module for wide-column databases: `@google-cloud/bigtable` or `cassandra-driver` as a provider, each with its own data model (mutations, CQL rows, entities) and its own calls.',
  },
  {
    id: 'row-keys',
    level: 'beginner',
    label: 'Row keys make the reads',
    summary:
      'A wide-column table has no secondary index: what can be read fast is a row by its key and a run of rows next to each other in key order. So the row key is designed for the reads: `bike#b-17#2026-11-22T08:15` keeps the rides of one bike together and in time order, and `scan(table, { prefix })` reads them; `start` (inclusive) and `end` (exclusive) read a range, such as one day. A key that starts with something that grows (a time alone) writes every new row at the end of the table, onto one server; a key that starts with the bike spreads the writes. Rows sort by the UTF-8 bytes of their keys, so a number in a key is padded (`0042`), a time is ISO 8601, and a prefix ends with its separator: `bike#b-17` also finds `bike#b-170`.',
    examples: [
      {
        id: 'widecolumn-row-keys',
        title: 'The rides of one bike, and of one day',
        intro: 'One table, rows keyed by bike and start time.',
        kind: 'run',
        logs: false,
        code: `import { WidecolumnHost, widecolumns } from '@leyyo/widecolumn';
import { WidecolumnMemory } from '@leyyo/widecolumn/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [WidecolumnHost], setup: () => void WidecolumnMemory.configure({}).attach() });
const db = widecolumns.get();
await db.createTable('rides', ['ride']);
const rides = [
  ['bike#b-21#2026-11-21T18:40', 'moda', '12'],
  ['bike#b-17#2026-11-22T08:15', 'kadikoy', '25'],
  ['bike#b-17#2026-11-21T17:05', 'kadikoy', '40'],
  ['bike#b-17#2026-11-22T12:30', 'moda', '15'],
  ['bike#b-170#2026-11-22T09:00', 'besiktas', '30'],
] as const;
for (const [key, shop, minutes] of rides) await db.put('rides', key, { ride: { shop, minutes } });

const keys = (rows: { key: string }[]) => rows.map((r) => r.key);
out('every ride of b-17, in time order', keys(await db.scan('rides', { prefix: 'bike#b-17#' })));
out('without the last separator, b-170 comes too', keys(await db.scan('rides', { prefix: 'bike#b-17' })));
out('b-17 on 2026-11-22', keys(await db.scan('rides', { start: 'bike#b-17#2026-11-22', end: 'bike#b-17#2026-11-23' })));
out('the first two rows of the table', keys(await db.scan('rides', { limit: 2 })));
await app.stop();`,
      },
    ],
    nest: 'Each client reads a range its own way (a row range of Bigtable, a scanner of HBase, a clustering key of CQL), written for each.',
  },
  {
    id: 'families',
    level: 'beginner',
    label: 'Families and columns',
    summary:
      "A table declares its column families when it is made; their qualifiers are free, so a row of a rental may have a column per stop it made. A read or a scan asks only for what it needs with `columns`: a family (`state`) or one column (`state:battery`), so a row of a thousand cells does not travel whole for one value. `delete` takes the same: a family, columns, or the whole row. Values are text by default; `as: 'bytes'` reads them as bytes (a packed reading, an image thumbnail), and a write takes a `Uint8Array` for them.",
    examples: [
      {
        id: 'widecolumn-families',
        title: 'Only the battery, and a whole family gone',
        intro: 'A ride with a column per stop, read in parts.',
        kind: 'run',
        logs: false,
        code: `import { WidecolumnHost, widecolumns } from '@leyyo/widecolumn';
import { WidecolumnMemory } from '@leyyo/widecolumn/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [WidecolumnHost], setup: () => void WidecolumnMemory.configure({}).attach() });
const db = widecolumns.get();
await db.createTable('rides', ['ride', 'stops', 'raw']);
await db.put('rides', 'bike#b-17#2026-11-22T08:15', {
  ride: { shop: 'kadikoy', minutes: '25' },
  stops: { '08:21': 'moda', '08:33': 'fenerbahce' },
  raw: { gps: new Uint8Array([0x29, 0x0f, 0x3a, 0x12]) },
});
const key = 'bike#b-17#2026-11-22T08:15';
out('one column', await db.find('rides', key, { columns: ['ride:minutes'] }));
out('one family', (await db.find('rides', key, { columns: ['stops'] }))?.cells);
out('as bytes', [...((await db.find('rides', key, { columns: ['raw:gps'], as: 'bytes' }))?.cells.raw?.gps ?? [])]);
await db.delete('rides', key, ['stops']);
out('after deleting the family', Object.keys((await db.find('rides', key))?.cells ?? {}));
await app.stop();`,
      },
    ],
    nest: 'Each client filters columns its own way (a family filter of Bigtable, a column list of HBase, a `SELECT` of CQL).',
  },
  {
    id: 'conditional',
    principles: ['single-source'],
    level: 'expert',
    label: 'Conditional writes: locks and first values',
    summary:
      '`putIf(table, key, check, cells)` writes only while one cell holds a value, or is missing (`value: undefined`), atomically on every database: two processes that read the same value never both write. `deleteIf` deletes the same way. They make locks, leases and first values across pods without another store: a nightly report only one pod runs, a bike reserved by one user only. Each database does it in its own way, a lightweight transaction on Cassandra, `checkAndMutateRow` on Bigtable, check-and-put on HBase, an ETag on Azure Tables; the call is the same.',
    examples: [
      {
        id: 'widecolumn-conditional',
        title: 'Two users reserve the same bike',
        intro:
          'The first one wins; the other is told it lost. The holder gives it back with `deleteIf`.',
        kind: 'run',
        logs: false,
        code: `import { WidecolumnHost, widecolumns } from '@leyyo/widecolumn';
import { WidecolumnMemory } from '@leyyo/widecolumn/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [WidecolumnHost], setup: () => void WidecolumnMemory.configure({}).attach() });
const db = widecolumns.get();
await db.createTable('bikes', ['hold']);
const reserve = (user: string) => db.putIf('bikes', 'b-17', { column: 'hold:user', value: undefined }, { hold: { user, until: '2026-11-22T08:30:00Z' } });
const [ada, bora] = await Promise.all([reserve('u-ada'), reserve('u-bora')]);
out('both try', { 'u-ada': ada, 'u-bora': bora, holder: (await db.find('bikes', 'b-17'))?.cells.hold?.user });
out('bora tries to free it', await db.deleteIf('bikes', 'b-17', { column: 'hold:user', value: 'u-bora' }, ['hold']));
out('ada frees it', await db.deleteIf('bikes', 'b-17', { column: 'hold:user', value: 'u-ada' }, ['hold']));
out('bora reserves it now', await reserve('u-bora'));
await app.stop();`,
      },
    ],
    nest: 'Each client has its own conditional write (an `IF` of CQL, a `checkAndMutate` with filters), when the developer knows it exists.',
  },
  {
    id: 'checks',
    principles: ['fail-fast'],
    level: 'expert',
    label: 'What a call is checked for, and the limit of a scan',
    summary:
      'Every call is checked before it reaches the database, the same on every driver: a row key is not empty, a column is a family or `family:qualifier`, a scan takes a prefix or a range, not both, a conditional write names one cell. A table or a family the database lacks is a `WidecolumnQueryError` of the database, as Bigtable and HBase answer; the memory database answers the same. A scan reads at most `maxScanRows` rows (100 000 by default): a larger `limit` is lowered to it, with a warning logged once per connection, never refused, since a limit may come from a user. `timeoutMs` (5 minutes) bounds every operation.',
    examples: [
      {
        id: 'widecolumn-checks',
        title: 'Mistakes, and a scan that asks for too much',
        intro: '`maxScanRows` is 3 here, so a scan of 50 reads 3.',
        kind: 'run',
        logs: false,
        code: `import { WidecolumnHost, widecolumns } from '@leyyo/widecolumn';
import { WidecolumnMemory } from '@leyyo/widecolumn/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [WidecolumnHost],
  setup: () => void WidecolumnMemory.configure({ maxScanRows: 3 }).attach(), // WIDECOLUMN_BIGTABLE_MAX_SCAN_ROWS
});
const db = widecolumns.get();
await db.createTable('rides', ['ride']);
for (const n of [1, 2, 3, 4, 5]) await db.put('rides', \`bike#b-17#000\${n}\`, { ride: { minutes: String(n * 10) } });
const failure = async (what: string, call: () => Promise<unknown>) => {
  try {
    await call();
  } catch (e) {
    out(what, { error: (e as Error).name, message: (e as Error).message });
  }
};
await failure('an empty key', () => db.find('rides', ''));
await failure('a column without its family', () => db.find('rides', 'bike#b-17#0001', { columns: [':minutes'] }));
await failure('a prefix and a range', () => db.scan('rides', { prefix: 'bike#', start: 'bike#b-1' }));
await failure('a family the table lacks', () => db.put('rides', 'bike#b-17#0001', { battery: { level: '80' } }));
out('a scan of 50', (await db.scan('rides', { limit: 50 })).length);
await app.stop();`,
      },
    ],
    nest: 'The library or the server finds the mistake, each with its own message; a scan without a limit reads the table into memory.',
  },
  {
    id: 'inject',
    principles: ['inversion-of-control', '12f-3'],
    level: 'expert',
    label: 'A telemetry service, injected',
    summary:
      '`@InjectWidecolumn(name)` gives a service the connection of a name; `@InjectWidecolumn(WidecolumnBigtable, name)` typed by its class, so `native` is the library’s client for what only that database has (a garbage-collection policy, a CQL statement). A service writes what comes in at a high rate (the position and battery of every bike every minute) as rows keyed for its reads, and reads the latest ones by key. The health check of the connection lists the classes that inject it.',
    examples: [
      {
        id: 'widecolumn-inject',
        title: 'Readings of bikes, and the last one of each',
        intro: 'A reversed time in the key puts the newest reading first in a scan.',
        kind: 'run',
        logs: false,
        code: `import { Injectable } from '@leyyo/core';
import { InjectWidecolumn, WidecolumnHost, type WidecolumnBase } from '@leyyo/widecolumn';
import { WidecolumnMemory } from '@leyyo/widecolumn/testing';
import { testKit } from '@leyyo/test';

const reversed = (iso: string) => String(9999999999999 - Date.parse(iso)).padStart(13, '0');

@Injectable()
class Telemetry {
  @InjectWidecolumn('telemetry') accessor db!: WidecolumnBase;

  async prepare(): Promise<void> {
    await this.db.createTable('readings', ['r']);
  }

  async record(bikeId: string, at: string, battery: number, lat: number, lng: number): Promise<void> {
    await this.db.put('readings', \`\${bikeId}#\${reversed(at)}\`, { r: { at, battery: String(battery), pos: \`\${lat},\${lng}\` } });
  }

  async latest(bikeId: string) {
    const [row] = await this.db.scan('readings', { prefix: \`\${bikeId}#\`, limit: 1 });
    return row?.cells.r;
  }
}

const app = await testKit.app({
  classes: [WidecolumnHost, Telemetry],
  setup: () => void WidecolumnMemory.create('telemetry').configure({}).attach(), // WidecolumnBigtable.named('telemetry')...
});
const telemetry = app.get(Telemetry);
await telemetry.prepare();
await telemetry.record('b-17', '2026-11-22T08:00:00Z', 82, 40.9901, 29.0263);
await telemetry.record('b-17', '2026-11-22T08:01:00Z', 81, 40.9895, 29.0281);
await telemetry.record('b-21', '2026-11-22T08:00:30Z', 55, 40.9812, 29.0405);
out('the last reading of b-17', await telemetry.latest('b-17'));
await app.stop();`,
      },
    ],
    nest: 'A provider with a token of your own holding the client; nothing tells which classes use it.',
  },
  {
    id: 'errors',
    principles: ['graceful-degradation', 'timeouts'],
    level: 'expert',
    label: 'The errors of a database, and one it can run without',
    summary:
      'Every driver maps its library’s errors to the same classes: a server that cannot be reached or a broken connection is `WidecolumnUnavailableError` (503) and marks the connection down; an operation that timed out `WidecolumnTimeoutError` (504); a throttled one `WidecolumnQuotaError` (429), common on Bigtable and Azure Tables; refused credentials `WidecolumnAuthenticationError`; an operation the database could not run `WidecolumnQueryError`; anything else `WidecolumnDatabaseError`. `.optional()` lets the service start without the database: the features that need it answer 503 while the rest works.',
    examples: [
      {
        id: 'widecolumn-errors',
        title: 'A connection that went away',
        intro: 'The connection is closed by hand to stand for a lost one.',
        kind: 'run',
        logs: false,
        code: `import { WidecolumnHost, widecolumns } from '@leyyo/widecolumn';
import { WidecolumnMemory } from '@leyyo/widecolumn/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [WidecolumnHost], setup: () => void WidecolumnMemory.configure({}).attach() });
const db = widecolumns.get();
await db.createTable('bikes', ['info']);
await db.close();
try {
  await db.find('bikes', 'b-17');
} catch (e) {
  const error = e as Error & { params: Record<string, unknown> };
  out('a find on a lost connection', { error: error.name, status: error.params['$status'], message: error.message });
}
await app.stop();`,
      },
      {
        id: 'widecolumn-optional',
        title: 'A database the service can run without',
        intro: 'Where it is defined, in `main.ts`.',
        kind: 'code',
        code: `import { WIDECOLUMN_BIGTABLE_CONFIG, WidecolumnBigtable } from '@leyyo/widecolumn-bigtable';

WidecolumnBigtable.named('events').configure(WIDECOLUMN_BIGTABLE_CONFIG).optional().attach();
// down at the start: logged once, probed in the background; its operations fail at once with
// WidecolumnUnavailableError until it is back; its health check says required: false`,
      },
    ],
    nest: 'Each client throws its own errors, mapped by hand; a Bigtable `RESOURCE_EXHAUSTED` and a Cassandra `WriteTimeout` look nothing alike.',
  },
  {
    id: 'cassandra',
    level: 'expert',
    label: 'Cassandra and its own tables',
    summary:
      '`@leyyo/widecolumn-cassandra` speaks the Cassandra protocol, so it covers ScyllaDB, Amazon Keyspaces, Azure Cosmos DB for Apache Cassandra and DataStax Astra too. The row methods keep their tables in one shape, a wide row per key, one partition per row, so a `put` is atomic and a wide row is read page by page, never cut off. Cassandra spreads rows by a hash of their key, so there is no key order: `scan` is refused (`hasScan` is `false`), and a read by range is a table of the application’s own with a clustering key, reached with `execute(cql, params)`, prepared, measured and bounded by `executeMaxRows` (100 000) so a large result fails instead of coming back cut off.',
    examples: [
      {
        id: 'widecolumn-cassandra',
        title: 'The row model and a table of your own',
        intro: 'In `main.ts` and in a service; `scan` is not there, CQL is.',
        kind: 'code',
        code: `import { WIDECOLUMN_CASSANDRA_CONFIG, WidecolumnCassandra } from '@leyyo/widecolumn-cassandra';

const profiles = WidecolumnCassandra.named('profiles').configure(WIDECOLUMN_CASSANDRA_CONFIG).attach();
// WIDECOLUMN_CASSANDRA_PROFILES_CONTACT_POINTS, _LOCAL_DATA_CENTER, _KEYSPACE

await profiles.put('users', 'u-7', { profile: { name: 'Ada' } }); // the row model
profiles.hasScan; // false: rows are spread by a hash of their key

// a table of your own, with the rides of a bike clustered by time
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
    level: 'expert',
    label: 'The drivers, and tables made by migrations',
    summary:
      'Bigtable on its SDK, HBase over its REST server, Cassandra and its family on `cassandra-driver`, Azure Table Storage and Cosmos DB for Table on `@azure/data-tables`. The row model is the same on all of them; what differs is said by the driver (`hasScan`, how a check is written) and by its README. A table is made by `createTable`, which does nothing when it exists; a table a service only uses is made once by a migration of `@leyyo/widecolumn-migrate`, run under a lease kept with a conditional write, not by every pod at its start.',
    examples: [
      {
        id: 'widecolumn-drivers',
        title: 'The setup line, per database, and a migration',
        intro: 'In `main.ts` and in a migration file; the services do not change.',
        kind: 'code',
        code: `import { WIDECOLUMN_BIGTABLE_CONFIG, WidecolumnBigtable } from '@leyyo/widecolumn-bigtable';
import { WIDECOLUMN_HBASE_CONFIG, WidecolumnHbase } from '@leyyo/widecolumn-hbase';
import { WIDECOLUMN_AZURE_CONFIG, WidecolumnAzure } from '@leyyo/widecolumn-azure';
import { widecolumnMigrations } from '@leyyo/widecolumn-migrate';

WidecolumnBigtable.named('telemetry').configure(WIDECOLUMN_BIGTABLE_CONFIG).attach(); // _PROJECT_ID, _INSTANCE_ID
WidecolumnHbase.named('history').configure(WIDECOLUMN_HBASE_CONFIG).attach(); // _URL of the REST server
WidecolumnAzure.named('profiles').configure(WIDECOLUMN_AZURE_CONFIG).attach(); // _CONNECTION_STRING

// migrations/0002-readings.ts
widecolumnMigrations.define({
  connection: 'telemetry',
  version: 2,
  name: 'readings-table',
  up: async (db) => {
    await db.createTable('readings', ['r', 'raw']);
  },
});`,
      },
    ],
    nest: 'One client per database, its configuration read by hand; tables made by a script of their own.',
  },
  {
    id: 'operations',
    principles: ['12f-11'],
    level: 'expert',
    label: 'Health, metrics and hooks',
    summary:
      '`WidecolumnHost` gives every connection a non-critical health check, `widecolumn-<name>`, and `widecolumnMetrics` counts its operations: `widecolumn_operations_total` (`connection`, `op`: `find`, `put`, `delete`, `scan`, ...; `result`: `ok`, `not-found`, `error`) and `widecolumn_operation_duration_seconds`. A table, a key or a value is never a label. They reach the endpoints once the application imports `@leyyo/app-infra`. A hook (`widecolumns.hook(...)`) is told when a connection opens and closes, with how it was configured; a secret field goes out as an HMAC digest.',
    examples: [
      {
        id: 'widecolumn-operations',
        title: 'What a hook hears',
        intro: 'A hook on the area, attached before the start.',
        kind: 'run',
        logs: false,
        code: `import { WidecolumnHost, widecolumns } from '@leyyo/widecolumn';
import { WidecolumnMemory } from '@leyyo/widecolumn/testing';
import { testKit } from '@leyyo/test';

const heard: unknown[] = [];
const app = await testKit.app({
  classes: [WidecolumnHost],
  setup: () => {
    widecolumns.hook({
      opened: (e) => void heard.push({ event: 'opened', area: e.area, tech: e.tech, name: e.name, given: e.given, fields: e.fields }),
      closed: (e) => void heard.push({ event: 'closed', name: e.name }),
    });
    WidecolumnMemory.named('telemetry').configure({ maxScanRows: 5000 }).attach();
  },
});
await app.stop();
out('the hook heard', heard);`,
      },
    ],
    nest: 'Health checks with `@nestjs/terminus` and an indicator written for each database; metrics through a library of your choice.',
  },
  {
    id: 'own-driver',
    principles: ['solid-o', 'solid-l'],
    level: 'guru',
    label: 'A driver of your own',
    summary:
      'A database the platform has no driver for gets one by extending `WidecolumnBase`, with a setup of `WidecolumnSetup`: the driver opens, closes and checks its client (`open`, `shut`, `check`), makes and removes tables (`makeTable`, `removeTable`), reads, writes and removes rows, with and without a check (`readRow`, `writeRow`, `writeRowIf`, `removeRow`, `removeRowIf`), scans a range (`scanRows`, or `hasScan = false`) and maps its library’s errors (`errorClassOf`). The base gives it the checks of every key, column, check and range, the limit of a scan, the time limit, the filtering of columns, metrics, health and hooks. `widecolumnSuite` of `@leyyo/widecolumn/testing/suite` is the shared suite every driver passes; it runs against the memory database on every test run.',
    examples: [
      {
        id: 'widecolumn-own-driver',
        title: 'The shape of a driver',
        intro: 'What a driver writes; `WidecolumnMemory` is a complete one to read.',
        kind: 'code',
        code: `import { WidecolumnBase, WidecolumnSetup, WidecolumnUnavailableError, type WidecolumnErrorClass } from '@leyyo/widecolumn';

export class WidecolumnAcme extends WidecolumnBase<AcmeClient, WidecolumnAcmeOptions> {
  static create(name?: string): WidecolumnSetup<WidecolumnAcme, WidecolumnAcmeOptions> { /* the setup */ }
  protected async open(): Promise<AcmeClient> { /* the client, from this.options() */ }
  protected async shut(client: AcmeClient): Promise<void> { /* close it */ }
  protected async check(client: AcmeClient): Promise<void> { /* the server answers */ }
  protected async makeTable(client: AcmeClient, table: string, families: readonly string[]): Promise<void> { /* ... */ }
  // removeTable, readRow, writeRow, removeRow
  protected async writeRowIf(client: AcmeClient, table: string, key: string, check: WidecolumnRawCheck, cells: WidecolumnRawCells) {
    // the database's own atomic check-and-write; true when written
  }
  // removeRowIf, scanRows (or: override readonly hasScan = false)
  protected errorClassOf(e: unknown): WidecolumnErrorClass | undefined {
    return isConnectionLost(e) ? WidecolumnUnavailableError : undefined;
  }
}

// test/acme.test.ts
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
  { method: '.attach()', takes: 'adds the connection to the pool; it opens at bootstrap' },
];

/** What a connection does. */
export const WIDECOLUMN_MEMBERS: readonly { member: string; does: string }[] = [
  {
    member: 'widecolumns.get(name?), widecolumns.get(Class, name?)',
    does: 'the connection of the name (`main` without one), typed by its class',
  },
  {
    member: 'createTable(table, families), dropTable(table)',
    does: 'makes a table when it is missing, drops one when it exists',
  },
  {
    member: 'put(table, key, cells)',
    does: 'writes cells `{ family: { qualifier: value } }`, atomic per row',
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
    does: 'the library’s client; its errors as the classes of the area',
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
