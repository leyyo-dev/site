/**
 * The columnar database page (`/columnar/`), in four parts: a connection, statements and
 * bulk loads, files queried in place, parameters and wide integers; the checks of a load, a
 * connection injected into a report service, time limits, records for leases, the errors, the
 * dialects and the drivers, migrations, health and hooks; a driver of your own. The examples run
 * on DuckDB in memory (`@leyyo/columnar-duckdb` with `file: ':memory:'`), the memory
 * implementation of the area: real SQL in the process, nothing to install. Each example's code is
 * shown as it is written here and run as it is by `npm run examples:generate columnar`
 * (`commands/examples.cjs`); its outputs go into `columnar.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const COLUMNAR_SECTIONS: readonly PiiSink[] = [
  {
    id: 'connect',
    principles: ['12f-4'],
    level: 'beginner',
    label: 'A connection, statements and bulk loads',
    summary:
      'A columnar database keeps a table by columns, so a query that sums one column over a hundred million rows reads that column only: the database of reports, dashboards and event analytics, beside the database of the service’s own records. A connection is set up once in `main.ts` with its driver, `ColumnarClickhouse.configure(COLUMNAR_CLICKHOUSE_CONFIG).attach()`; `ColumnarHost` opens it at the start and closes it at the end. The base gives every database two calls: `execute(sql, params)` runs one statement in the database’s own SQL and answers `{ rows }`, and `insert(table, rows)` loads rows keyed by column name through the database’s bulk path (an appender, a bulk insert, a load job), never one `INSERT` per row. Everything else goes through the library’s client, `native`.',
    examples: [
      {
        id: 'columnar-connect',
        title: 'Rentals loaded, and the revenue of each shop',
        intro:
          'DuckDB in memory here; the calls are the same on ClickHouse, BigQuery or Snowflake. `count(*)` is a 64-bit integer, so it comes back as text (see the parameters below).',
        kind: 'run',
        logs: false,
        code: `import { ColumnarHost, columnars } from '@leyyo/columnar';
import { ColumnarDuckdb } from '@leyyo/columnar-duckdb';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [ColumnarHost],
  setup: () => {
    ColumnarDuckdb.configure({ file: ':memory:' }).attach(); // main.ts: ColumnarClickhouse.configure(COLUMNAR_CLICKHOUSE_CONFIG).attach()
  },
});
const db = columnars.get();
await db.execute('CREATE TABLE rentals (id INTEGER, shop VARCHAR, day VARCHAR, hours INTEGER, eur DOUBLE)');
await db.insert('rentals', [
  { id: 1, shop: 'kadikoy', day: '2026-11-20', hours: 3, eur: 27 },
  { id: 2, shop: 'moda', day: '2026-11-20', hours: 1, eur: 6 },
  { id: 3, shop: 'kadikoy', day: '2026-11-21', hours: 2, eur: 18 },
  { id: 4, shop: 'moda', day: '2026-11-21', hours: 5, eur: 70 },
  { id: 5, shop: 'besiktas', day: '2026-11-21', hours: 2, eur: 24 },
]);
const { rows } = await db.execute('SELECT shop, count(*) AS rentals, sum(eur) AS eur FROM rentals GROUP BY shop ORDER BY eur DESC');
out('revenue by shop', rows);
await app.stop();`,
      },
    ],
    nest: 'No module for analytical databases: `@clickhouse/client` or `@google-cloud/bigquery` as a provider, each with its own query call, its own parameters and its own load API.',
  },
  {
    id: 'files',
    level: 'beginner',
    label: 'Files queried where they are',
    summary:
      'DuckDB reads CSV, JSON and Parquet files (on a disk, S3 or a URL) as tables, so an export, a log dump or a data lake is queried in place with SQL, without loading it first; ClickHouse (`file`, `s3`, `url`), BigQuery (external tables) and Snowflake (stages) do the same in their own words. A service that has to answer "how many rentals per hour last month" from a nightly export needs no import job: one statement over the file. The file name is a parameter like any other value.',
    examples: [
      {
        id: 'columnar-files',
        title: 'The busiest hours, from a nightly CSV export',
        intro: 'A temporary file stands for the export; `read_csv` reads it as a table.',
        kind: 'run',
        logs: false,
        code: `import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ColumnarHost, columnars } from '@leyyo/columnar';
import { ColumnarDuckdb } from '@leyyo/columnar-duckdb';
import { testKit } from '@leyyo/test';

const file = join(mkdtempSync(join(tmpdir(), 'velo-')), 'rentals-2026-11.csv');
writeFileSync(file, [
  'id,shop,started_at,eur',
  '1,kadikoy,2026-11-20 08:15:00,9',
  '2,moda,2026-11-20 08:40:00,6',
  '3,kadikoy,2026-11-20 17:05:00,18',
  '4,moda,2026-11-20 17:30:00,12',
  '5,moda,2026-11-20 17:55:00,6',
  '6,besiktas,2026-11-21 12:10:00,8',
].join('\\n'));

const app = await testKit.app({ classes: [ColumnarHost], setup: () => void ColumnarDuckdb.configure({ file: ':memory:' }).attach() });
const { rows } = await columnars.get().execute(
  'SELECT hour(started_at) AS hour, count(*) AS rentals, sum(eur) AS eur FROM read_csv($file) GROUP BY hour ORDER BY rentals DESC, hour LIMIT 2',
  { file },
);
out('the two busiest hours', rows);
await app.stop();`,
      },
    ],
    nest: 'A file is parsed in the service (a CSV library, a stream) and aggregated in JavaScript, or loaded by a job first.',
  },
  {
    id: 'params',
    principles: ['secure-by-default'],
    level: 'beginner',
    label: 'Parameters, and numbers that stay whole',
    summary:
      'Values go into a statement as parameters, written the way the database writes them: `$name` or `?` on DuckDB, `{name:Type}` on ClickHouse, `@name` on BigQuery, `?` on Druid. A driver whose database takes none (Pinot’s SQL API) says so in `hasParams` and refuses them (`leyyo.columnar.no-params`) instead of pasting the values in. Sums over many rows outgrow the integers JavaScript keeps exactly (2^53), so 64-bit and wider integers come back as strings in every driver: a result is plain JSON and no digit is lost. `affected` is given only where the database tells it.',
    examples: [
      {
        id: 'columnar-params',
        title: 'A shop chosen by a user, and a sum past 2^53',
        intro: 'The name a user typed is a parameter, never a part of the statement.',
        kind: 'run',
        logs: false,
        code: `import { ColumnarHost, columnars } from '@leyyo/columnar';
import { ColumnarDuckdb } from '@leyyo/columnar-duckdb';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [ColumnarHost], setup: () => void ColumnarDuckdb.configure({ file: ':memory:' }).attach() });
const db = columnars.get();
await db.execute('CREATE TABLE rentals (shop VARCHAR, eur INTEGER)');
await db.insert('rentals', [{ shop: 'kadikoy', eur: 9 }, { shop: 'moda', eur: 6 }]);
const typed = "kadikoy' OR '1'='1";
out('a name with a quote, as a parameter', (await db.execute('SELECT count(*) AS n FROM rentals WHERE shop = $shop', { shop: typed })).rows);
out('by position', (await db.execute('SELECT shop FROM rentals WHERE eur > ? ORDER BY shop', [5])).rows);
out('a sum past 2^53', (await db.execute('SELECT sum(x) AS total, typeof(sum(x)) AS type FROM (VALUES (9007199254740993::BIGINT), (9007199254740993::BIGINT)) t(x)')).rows);
out('takes parameters', db.hasParams);
await app.stop();`,
      },
    ],
    nest: 'Each client binds parameters its own way; a `BigInt` or a `Long` comes back where the database had a 64-bit integer, and `JSON.stringify` fails on it.',
  },
  {
    id: 'loads',
    principles: ['fail-fast'],
    level: 'expert',
    label: 'What a load is checked for',
    summary:
      '`insert` takes the table as `table`, `schema.table` or `catalog.schema.table`, each part letters, digits, `_` and `$` without quotes; any other name is a developer error before anything is sent, and the driver quotes each part in its dialect, folded the way the database folds an unquoted name (lowercase on Redshift, uppercase on Snowflake), so it names the same table. The columns come from the table: a missing one gets its default, and a key that is no column fails the whole load, so half a batch never lands. A database that loads rows only through its own ingestion (Druid, Pinot) refuses `insert` (`leyyo.columnar.no-insert`).',
    examples: [
      {
        id: 'columnar-loads',
        title: 'A table name that is no name, a column that is no column',
        intro: 'The count after the failed load shows that none of its rows landed.',
        kind: 'run',
        logs: false,
        code: `import { ColumnarHost, columnars } from '@leyyo/columnar';
import { ColumnarDuckdb } from '@leyyo/columnar-duckdb';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [ColumnarHost], setup: () => void ColumnarDuckdb.configure({ file: ':memory:' }).attach() });
const db = columnars.get();
await db.execute("CREATE TABLE rentals (id INTEGER, shop VARCHAR, eur INTEGER DEFAULT 0)");
const failure = async (what: string, call: () => Promise<unknown>) => {
  try {
    await call();
  } catch (e) {
    const error = e as Error & { params?: Record<string, unknown> };
    out(what, { error: error.name, message: error.message, status: error.params?.['$status'] ?? null });
  }
};
await failure('a table name with a quote', () => db.insert('rentals"; DROP TABLE rentals; --', [{ id: 1 }]));
await failure('a column that is no column', () => db.insert('rentals', [{ id: 1, shop: 'moda' }, { id: 2, shop: 'moda', colour: 'red' }]));
await db.insert('main.rentals', [{ id: 3, shop: 'kadikoy' }]); // eur takes its default
out('what landed', (await db.execute('SELECT * FROM rentals')).rows);
await app.stop();`,
      },
    ],
    nest: 'A table name joined into the statement by hand; a bad row is found by the database halfway through a batch.',
  },
  {
    id: 'inject',
    principles: ['inversion-of-control', '12f-3'],
    level: 'expert',
    label: 'A report service, injected',
    summary:
      '`@InjectColumnar(name)` gives a service the connection of a name; `@InjectColumnar(ColumnarClickhouse, name)` typed by its class, so `native` is the library’s client for what only that database has (a streaming select, a load job). A service usually holds two databases: its own records in SQL or a document store, and the events and reports in a columnar one, written in bulk and read in aggregates. The health check of a connection lists the classes that inject it.',
    examples: [
      {
        id: 'columnar-inject',
        title: 'The daily report of the shops',
        intro:
          'The service writes the day’s rentals in one load and reads the report in one statement.',
        kind: 'run',
        logs: false,
        code: `import { Injectable } from '@leyyo/core';
import { ColumnarHost, InjectColumnar, type ColumnarBase } from '@leyyo/columnar';
import { ColumnarDuckdb } from '@leyyo/columnar-duckdb';
import { testKit } from '@leyyo/test';

@Injectable()
class ShopReport {
  @InjectColumnar('events') accessor events!: ColumnarBase;

  async prepare(): Promise<void> {
    await this.events.execute('CREATE TABLE rentals (shop VARCHAR, day VARCHAR, hours INTEGER, eur DOUBLE)');
  }

  async record(rows: { shop: string; day: string; hours: number; eur: number }[]): Promise<void> {
    await this.events.insert('rentals', rows);
  }

  async daily(day: string) {
    const { rows } = await this.events.execute(
      'SELECT shop, count(*) AS rentals, sum(hours) AS hours, round(avg(eur), 2) AS avgEur FROM rentals WHERE day = $day GROUP BY shop ORDER BY shop',
      { day },
    );
    return rows;
  }
}

const app = await testKit.app({
  classes: [ColumnarHost, ShopReport],
  setup: () => void ColumnarDuckdb.create('events').configure({ file: ':memory:' }).attach(), // ColumnarClickhouse.named('events')...
});
const report = app.get(ShopReport);
await report.prepare();
await report.record([
  { shop: 'kadikoy', day: '2026-11-21', hours: 2, eur: 18 },
  { shop: 'kadikoy', day: '2026-11-21', hours: 3, eur: 27 },
  { shop: 'moda', day: '2026-11-21', hours: 5, eur: 70 },
  { shop: 'moda', day: '2026-11-22', hours: 1, eur: 6 },
]);
out('2026-11-21', await report.daily('2026-11-21'));
await app.stop();`,
      },
    ],
    nest: 'A provider with a token of your own holding the client; nothing tells which classes use it.',
  },
  {
    id: 'timeouts',
    principles: ['timeouts'],
    level: 'expert',
    label: 'Statements that take too long',
    summary:
      'An analytical query can run for minutes, and a client that gave up does not stop it on the server. `queryTimeoutMs` (5 minutes where the database has no bound of its own, `0` for none) bounds a statement; one that runs longer fails with `ColumnarTimeoutError` (504), and the driver stops it on the server too: DuckDB interrupts it, ClickHouse, Druid and Redshift’s Data API get a cancel (`cancelTimeoutMs`, 5 s, never awaited by the caller). `maxResponseBytes` (64 MiB) bounds the answer of the drivers over HTTP, so a `SELECT *` without a limit does not fill the heap. A driver whose session can expire (Snowflake, Databricks) opens a new one and runs a read again on it; a write fails and is not repeated.',
    examples: [
      {
        id: 'columnar-timeouts',
        title: 'A sum over five billion rows, with 100 ms',
        intro: 'The statement is interrupted; the connection answers the next one.',
        kind: 'run',
        logs: false,
        code: `import { ColumnarHost, columnars } from '@leyyo/columnar';
import { ColumnarDuckdb } from '@leyyo/columnar-duckdb';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [ColumnarHost],
  setup: () => void ColumnarDuckdb.configure({ file: ':memory:', queryTimeoutMs: 100 }).attach(), // COLUMNAR_DUCKDB_QUERY_TIMEOUT_MS
});
const db = columnars.get();
try {
  await db.execute('SELECT sum(i * i) FROM range(5000000000) t(i)');
} catch (e) {
  const error = e as Error & { params: Record<string, unknown> };
  out('the long one', { error: error.name, status: error.params['$status'], message: error.message });
}
out('the next one', (await db.execute('SELECT 42 AS answer')).rows);
await app.stop();`,
      },
    ],
    nest: 'A timeout of the client, if set; the statement goes on on the server, and its answer may be read into memory whole.',
  },
  {
    id: 'records',
    principles: ['single-source'],
    level: 'expert',
    label: 'Records: leases in the database',
    summary:
      'A record is a small keyed text the driver keeps in a table of its own, for leases and locks across pods: a nightly roll-up that only one pod may run, the history of migrations. `setRecordIf(key, expected, next)` writes only while the record holds `expected` (`undefined`: while it is missing), atomically in each database’s own way (one statement on DuckDB’s one connection, insert deduplication on ClickHouse, a counted `MERGE` on Snowflake, BigQuery, Redshift and Databricks); a write that lost answers `false`. Druid and Pinot have none, and refuse them.',
    examples: [
      {
        id: 'columnar-records',
        title: 'Two pods want the nightly roll-up',
        intro: 'One takes the lease; the other is told it lost.',
        kind: 'run',
        logs: false,
        code: `import { ColumnarHost, columnars } from '@leyyo/columnar';
import { ColumnarDuckdb } from '@leyyo/columnar-duckdb';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [ColumnarHost], setup: () => void ColumnarDuckdb.configure({ file: ':memory:' }).attach() });
const db = columnars.get();
const [a, b] = await Promise.all([
  db.setRecordIf('lease:nightly-rollup', undefined, 'pod-a|2026-11-22T02:00:00Z'),
  db.setRecordIf('lease:nightly-rollup', undefined, 'pod-b|2026-11-22T02:00:00Z'),
]);
out('both try', { 'pod-a': a, 'pod-b': b, holder: await db.getRecord('lease:nightly-rollup') });
out('pod-a is done', await db.setRecordIf('lease:nightly-rollup', 'pod-a|2026-11-22T02:00:00Z', undefined));
await app.stop();`,
      },
    ],
    nest: 'A lock in another store, or none: two pods running the roll-up both write its rows.',
  },
  {
    id: 'errors',
    principles: ['graceful-degradation'],
    level: 'expert',
    label: 'The errors of a database, and one it can run without',
    summary:
      'Every driver maps its library’s errors to the same classes: a database that cannot be reached is `ColumnarUnavailableError` (503) and marks the connection down; a statement that ran out of its time `ColumnarTimeoutError` (504); a limit of the database (a quota, too many queries) `ColumnarQuotaError` (429); refused credentials `ColumnarAuthenticationError`; a conflict `ColumnarConflictError` (409); a statement the database could not run `ColumnarQueryError`; anything else `ColumnarDatabaseError`. The library’s error is the cause. `.optional()` lets the service start without the database: the reports answer 503 while the rest works.',
    examples: [
      {
        id: 'columnar-errors',
        title: 'A statement the database refuses, and a connection that went away',
        intro: 'The connection is closed by hand to stand for a lost one.',
        kind: 'run',
        logs: false,
        code: `import { ColumnarHost, columnars } from '@leyyo/columnar';
import { ColumnarDuckdb } from '@leyyo/columnar-duckdb';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [ColumnarHost], setup: () => void ColumnarDuckdb.configure({ file: ':memory:' }).attach() });
const db = columnars.get();
const failure = async (what: string, call: () => Promise<unknown>) => {
  try {
    await call();
  } catch (e) {
    const error = e as Error & { params: Record<string, unknown> };
    out(what, { error: error.name, status: error.params['$status'] ?? null, message: error.message });
  }
};
await failure('a table that does not exist', () => db.execute('SELECT * FROM bookings'));
await db.close();
await failure('a statement on a lost connection', () => db.execute('SELECT 1'));
await app.stop();`,
      },
      {
        id: 'columnar-optional',
        title: 'A database the service can run without',
        intro: 'Where it is defined, in `main.ts`.',
        kind: 'code',
        code: `import { COLUMNAR_CLICKHOUSE_CONFIG, ColumnarClickhouse } from '@leyyo/columnar-clickhouse';

ColumnarClickhouse.named('reports').configure(COLUMNAR_CLICKHOUSE_CONFIG).optional().attach();
// down at the start: logged once, probed in the background; its statements fail at once with
// ColumnarUnavailableError until it is back; its health check says required: false`,
      },
    ],
    nest: 'Each client throws its own errors, mapped by hand; a quota of BigQuery and a timeout of ClickHouse look nothing alike.',
  },
  {
    id: 'drivers',
    level: 'expert',
    label: 'The databases, their dialects, and migrations',
    summary:
      'The base does not translate SQL: each database keeps its dialect and its strengths (ClickHouse’s engines and materialized views, BigQuery’s partitions, Snowflake’s stages), and a statement is written for the one the service runs on. What is the same is the connection, the two calls, the parameters as values, the wide integers as strings, the time limits, the records and the errors. DuckDB in memory is the memory implementation of the area: real SQL in the process for tests; a test that needs the dialect of the production database runs against that database. Tables, views and projections are made by migrations of `@leyyo/columnar-migrate`, as SQL files in the database’s dialect (`migrations/clickhouse/main/V001__daily-sales.sql`) or steps in code, run once under a lease record.',
    examples: [
      {
        id: 'columnar-drivers',
        title: 'The setup line, per database, and a migration',
        intro:
          'In `main.ts` and in a migration; the parameters are written as each database writes them.',
        kind: 'code',
        code: `import { COLUMNAR_CLICKHOUSE_CONFIG, ColumnarClickhouse } from '@leyyo/columnar-clickhouse';
import { COLUMNAR_BIGQUERY_CONFIG, ColumnarBigquery } from '@leyyo/columnar-bigquery';
import { COLUMNAR_SNOWFLAKE_CONFIG, ColumnarSnowflake } from '@leyyo/columnar-snowflake';
import { ColumnarDuckdb } from '@leyyo/columnar-duckdb';
import { columnarMigrations } from '@leyyo/columnar-migrate';

ColumnarClickhouse.named('events').configure(COLUMNAR_CLICKHOUSE_CONFIG).attach();
ColumnarBigquery.named('warehouse').configure(COLUMNAR_BIGQUERY_CONFIG).attach();
ColumnarSnowflake.named('finance').configure(COLUMNAR_SNOWFLAKE_CONFIG).attach();
ColumnarDuckdb.named('scratch').configure({ file: './data/scratch.duckdb' }).attach();

// the same question in three dialects
await columnars.get('events').execute('SELECT count() FROM rentals WHERE shop = {shop:String}', { shop });
await columnars.get('warehouse').execute('SELECT COUNT(*) FROM velo.rentals WHERE shop = @shop', { shop });
await columnars.get('scratch').execute('SELECT count(*) FROM rentals WHERE shop = $shop', { shop });

// migrations/clickhouse/events/V002__daily-sales.sql, or in code:
columnarMigrations.define({
  connection: 'events',
  version: 3,
  name: 'sales-by-shop',
  up: async (db) => {
    await db.execute('CREATE MATERIALIZED VIEW IF NOT EXISTS sales_by_shop ENGINE = SummingMergeTree ORDER BY shop AS SELECT shop, sum(eur) AS eur FROM rentals GROUP BY shop');
  },
});`,
      },
    ],
    nest: 'One client per database, its configuration read by hand; migrations of a warehouse in a tool of its own.',
  },
  {
    id: 'operations',
    principles: ['12f-11'],
    level: 'expert',
    label: 'Health, metrics and hooks',
    summary:
      '`ColumnarHost` gives every connection a non-critical health check, `columnar-<name>` (`SELECT 1`), and `columnarMetrics` counts its operations: `columnar_operations_total` (`connection`, `op`: `connect`, `execute`, `insert`, `ping`; `result`) and `columnar_operation_duration_seconds`. The statement, its values and the table are never labels. They reach the endpoints once the application imports `@leyyo/app-infra`. A hook (`columnars.hook(...)`) is told when a connection opens and closes, with how it was configured; a secret field (a password, a private key) goes out as an HMAC digest.',
    examples: [
      {
        id: 'columnar-operations',
        title: 'What a hook hears',
        intro: 'A hook on the area, attached before the start.',
        kind: 'run',
        logs: false,
        code: `import { ColumnarHost, columnars } from '@leyyo/columnar';
import { ColumnarDuckdb } from '@leyyo/columnar-duckdb';
import { testKit } from '@leyyo/test';

const heard: unknown[] = [];
const app = await testKit.app({
  classes: [ColumnarHost],
  setup: () => {
    columnars.hook({
      opened: (e) => void heard.push({ event: 'opened', area: e.area, tech: e.tech, name: e.name, given: e.given, fields: e.fields }),
      closed: (e) => void heard.push({ event: 'closed', name: e.name }),
    });
    ColumnarDuckdb.named('events').configure({ file: ':memory:' }).attach();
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
      'A database the platform has no driver for gets one by extending `ColumnarBase`, with a setup of `ColumnarSetup`: the driver opens and closes its client (`open`, `shut`), runs one statement (`run`), loads rows through its bulk path (`append`) and maps its library’s errors (`errorClassOf`). It says what it takes (`hasParams`, whether it has `insert` and records) and turns wide integers into strings. The base gives it the checks of table names and record keys, the time limits and their cancel, the session retry of reads, metrics, health and hooks. `columnarSuite` of `@leyyo/columnar/testing/suite` is the shared suite every driver passes; it runs against DuckDB in memory on every test run.',
    examples: [
      {
        id: 'columnar-own-driver',
        title: 'The shape of a driver',
        intro: 'What a driver writes; `ColumnarDuckdb` is a complete one to read.',
        kind: 'code',
        code: `import { ColumnarBase, ColumnarSetup, ColumnarUnavailableError, type ColumnarErrorClass, type ColumnarRow } from '@leyyo/columnar';

export class ColumnarAcme extends ColumnarBase<AcmeClient, ColumnarAcmeOptions> {
  static create(name?: string): ColumnarSetup<ColumnarAcme, ColumnarAcmeOptions> { /* the setup */ }
  protected async open(): Promise<AcmeClient> { /* the client, from this.options() */ }
  protected async shut(client: AcmeClient): Promise<void> { /* close it */ }
  protected async run<R>(client: AcmeClient, sql: string, params?: ColumnarParams) {
    const result = await client.query(sql, params, { signal: this.callSignal });
    return { rows: result.rows.map(widenToStrings) as R[], affected: result.affected };
  }
  protected async append(client: AcmeClient, table: string, rows: readonly ColumnarRow[]): Promise<void> {
    await client.bulkLoad(this.quote(table), rows); // the bulk path, never one INSERT per row
  }
  protected errorClassOf(e: unknown): ColumnarErrorClass | undefined {
    return isConnectionLost(e) ? ColumnarUnavailableError : undefined;
  }
}

// test/acme.test.ts
columnarSuite(3, () => ColumnarAcme.create().configure({ url: process.env.COLUMNAR_ACME_URL! }));`,
      },
    ],
    nest: 'A service of your own around the client; nothing it shares with the services of other databases.',
  },
];

/** The setup of a connection, the same for every driver. */
export const COLUMNAR_SETUP: readonly { method: string; takes: string }[] = [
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
export const COLUMNAR_MEMBERS: readonly { member: string; does: string }[] = [
  {
    member: 'columnars.get(name?), columnars.get(Class, name?)',
    does: 'the connection of the name (`main` without one), typed by its class',
  },
  {
    member: 'execute(sql, params?)',
    does: 'one statement in the database’s SQL, parameters as it writes them; `{ rows, affected? }`',
  },
  {
    member: 'insert(table, rows)',
    does: 'rows keyed by column name, through the bulk path; all or none',
  },
  { member: 'hasParams', does: 'whether the database takes parameters' },
  {
    member: 'getRecord, setRecordIf',
    does: 'small keyed texts written atomically, for leases',
  },
  { member: 'ping()', does: '`SELECT 1`; the health check uses it' },
  {
    member: 'native, mapError(e, op?)',
    does: 'the library’s client; its errors as the classes of the area',
  },
];

/** The shared limits, with their defaults (`COLUMNAR_LIMIT_DEFAULTS`); `0` turns each off. */
export const COLUMNAR_LIMITS: readonly { option: string; does: string }[] = [
  {
    option: 'queryTimeoutMs',
    does: '300000 (5 minutes), where the database has no bound of its own; a longer statement fails with `ColumnarTimeoutError` and is stopped',
  },
  {
    option: 'maxResponseBytes',
    does: '67108864 (64 MiB), the answer of a driver over HTTP',
  },
  {
    option: 'cancelTimeoutMs',
    does: '5000, the cancel sent for a statement the client gave up on',
  },
];
