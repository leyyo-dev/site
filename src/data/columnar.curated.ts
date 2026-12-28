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
 * The page draws the examples `natural` (`src/components/natural.ts`). Each example starts from a
 * moment of a Velo developer (a report finance asked for, a pod that ran a job twice) told in its
 * intro, and shows the code where it lives (`main.ts`, a report service, a job), with its file
 * name. The test kit and the stand-in drivers are hidden lines (`// hide`); edge cases and misuse
 * errors are told in the summaries.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const COLUMNAR_SECTIONS: readonly PiiSink[] = [
  {
    id: 'connect',
    principles: ['12f-4'],
    level: 'build',
    label: 'A connection, statements and bulk loads',
    summary:
      "A columnar database keeps a table by columns, so a query that sums one column over a hundred million rows reads that column only: the database of reports, dashboards and event analytics, beside the database of the service’s own records. A connection is set up once in `main.ts` with its driver, `ColumnarClickhouse.configure(COLUMNAR_CLICKHOUSE_CONFIG).attach()`; `ColumnarHost` checks its config at the start, opens it on its first call (or at the start with `eager: true`, `COLUMNAR_CLICKHOUSE_EAGER`, `COLUMNAR_EAGER`, which wins; DuckDB in memory opens at the start unless `eager: false`) and closes it at the end. Until then no library is loaded and readiness answers `UP` with `connection: 'idle'`, so a wrong password or a warehouse that is down shows on that first call; `.native` before it throws `leyyo.columnar.not-open`. The library itself is at the driver’s `/sdk` entry (`import { clickhouse } from '@leyyo/columnar-clickhouse/sdk'`), no longer at its main entry. The base gives every database two calls: `execute(sql, params)` runs one statement in the database’s own SQL and answers `{ rows }`, and `insert(table, rows)` loads rows keyed by column name through the database’s bulk path (an appender, a bulk insert, a load job), never one `INSERT` per row, because a warehouse that is fed one row at a time is slow and, on BigQuery or Snowflake, billed per statement. Everything else goes through the library’s client, `native`. Why a base of its own and not drivers of `@leyyo/sql`: a warehouse loads in bulk, answers huge integers and has no transactions to speak of, so the SQL contract would promise what it cannot keep.",
    examples: [
      {
        id: 'columnar-connect',
        title: 'Revenue per shop, for the Monday meeting',
        intro:
          'Finance asked for the revenue of each shop every Monday, and the query on the rentals database took a minute and slowed down checkout. The rentals now also go to ClickHouse in one load at the end of the day, and the report reads them there. DuckDB in memory stands for ClickHouse on this page; the calls are the same on ClickHouse, BigQuery or Snowflake. `count(*)` is a 64-bit integer, so it comes back as text (the section on parameters tells why).',
        kind: 'run',
        logs: false,
        code: `import { ColumnarHost, columnars } from '@leyyo/columnar';
import { ColumnarDuckdb } from '@leyyo/columnar-duckdb';
import { testKit } from '@leyyo/test'; // hide

// src/main.ts: in production ColumnarClickhouse.configure(COLUMNAR_CLICKHOUSE_CONFIG)
function main(): void {
  ColumnarDuckdb.configure({ file: ':memory:' });
}
const app = await testKit.app({ classes: [ColumnarHost], setup: main }); // hide
const db = columnars.get(); // hide
await db.execute('CREATE TABLE rentals (id INTEGER, shop VARCHAR, day VARCHAR, hours INTEGER, eur DOUBLE)'); // hide

// src/reports/end-of-day.job.ts: the day's rentals in one load, never a row at a time
await columnars.get().insert('rentals', [
  { id: 1, shop: 'kadikoy', day: '2026-11-20', hours: 3, eur: 27 },
  { id: 2, shop: 'moda', day: '2026-11-20', hours: 1, eur: 6 },
  { id: 3, shop: 'kadikoy', day: '2026-11-21', hours: 2, eur: 18 },
  { id: 4, shop: 'moda', day: '2026-11-21', hours: 5, eur: 70 },
  { id: 5, shop: 'besiktas', day: '2026-11-21', hours: 2, eur: 24 },
]);

// src/reports/monday.report.ts
const { rows } = await columnars.get().execute('SELECT shop, count(*) AS rentals, sum(eur) AS eur FROM rentals GROUP BY shop ORDER BY eur DESC');
out('rows', rows);
await app.stop(); // hide`,
      },
    ],
    nest: 'No module for analytical databases: `@clickhouse/client` or `@google-cloud/bigquery` as a provider, each with its own query call, its own parameters and its own load API.',
  },
  {
    id: 'files',
    level: 'build',
    label: 'Files queried where they are',
    summary:
      'DuckDB reads CSV, JSON and Parquet files (on a disk, S3 or a URL) as tables, so an export, a log dump or a data lake is queried in place with SQL, without loading it first; ClickHouse (`file`, `s3`, `url`), BigQuery (external tables) and Snowflake (stages) do the same in their own words. A service that has to answer "how many rentals per hour last month" from a nightly export needs no import job: one statement over the file. The file name is a parameter like any other value.',
    examples: [
      {
        id: 'columnar-files',
        title: 'When do we need more bikes at the shops?',
        intro:
          'Operations wanted to know the busiest hours before they move bikes around. The data was already there, in the nightly CSV export of the rentals; nobody wanted an import job for a question asked once a month, so the service reads the file as a table. The export is written to a temporary folder in hidden lines.',
        kind: 'run',
        logs: false,
        code: `import { mkdtempSync, writeFileSync } from 'node:fs'; // hide
import { tmpdir } from 'node:os'; // hide
import { join } from 'node:path'; // hide
import { ColumnarHost, columnars } from '@leyyo/columnar';
import { ColumnarDuckdb } from '@leyyo/columnar-duckdb';
import { testKit } from '@leyyo/test'; // hide

// hide-start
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
// hide-end
// src/main.ts
function main(): void {
  ColumnarDuckdb.configure({ file: ':memory:' }); // a database for the question, the file is the data
}
const app = await testKit.app({ classes: [ColumnarHost], setup: main }); // hide

// src/operations/busy-hours.report.ts: the two busiest hours of the month
const { rows } = await columnars.get().execute(
  'SELECT hour(started_at) AS hour, count(*) AS rentals, sum(eur) AS eur FROM read_csv($file) GROUP BY hour ORDER BY rentals DESC, hour LIMIT 2',
  { file }, // the path of rentals-2026-11.csv, a parameter like any value
);
out('rows', rows);
await app.stop(); // hide`,
      },
    ],
    nest: 'A file is parsed in the service (a CSV library, a stream) and aggregated in JavaScript, or loaded by a job first.',
  },
  {
    id: 'params',
    principles: ['secure-by-default'],
    level: 'build',
    label: 'Parameters, and numbers that stay whole',
    summary:
      'Values go into a statement as parameters, written the way the database writes them: `$name` or `?` on DuckDB, `{name:Type}` on ClickHouse, `@name` on BigQuery, `?` on Druid. A driver whose database takes none (Pinot’s SQL API) says so in `hasParams` and refuses them (`leyyo.columnar.no-params`) instead of pasting the values in. Sums over many rows outgrow the integers JavaScript keeps exactly (2^53), so 64-bit and wider integers come back as strings in every driver: a result is plain JSON and no digit is lost (on DuckDB the sum of two `BIGINT`s is a `HUGEINT`; two times 9007199254740993 comes back as `"18014398509481986"`). Why strings and not `BigInt`: a `BigInt` breaks `JSON.stringify` the moment a report is sent as an answer, and a `number` would quietly round the last digits; a string is the one form that survives both. The cost is a `Number(...)` where you want arithmetic on a small value. DuckDB takes parameters (`hasParams` is `true`). `affected` is given only where the database tells it.',
    examples: [
      {
        id: 'columnar-params',
        title: 'A shop filter on the report page, and a quote in the name',
        intro:
          "The report page lets a manager type a shop name. Someone typed `kadikoy' OR '1'='1` to see what happens. Nothing happens: the name is a parameter, never a part of the statement, so it is just a shop that does not exist. The count is a 64-bit integer, so it comes back as text.",
        kind: 'run',
        logs: false,
        code: `import { Injectable } from '@leyyo/core';
import { ColumnarHost, InjectColumnar, type ColumnarBase } from '@leyyo/columnar';
import { ColumnarDuckdb } from '@leyyo/columnar-duckdb'; // hide
import { testKit } from '@leyyo/test'; // hide

// src/reports/shop.report.ts
@Injectable()
class ShopReport {
  @InjectColumnar()
  accessor db!: ColumnarBase;

  async rentalsOf(shop: string) {
    // $shop on DuckDB, {shop:String} on ClickHouse, @shop on BigQuery: the database's own way
    const { rows } = await this.db.execute('SELECT count(*) AS rentals FROM rentals WHERE shop = $shop', { shop });
    return rows[0];
  }
}
// hide-start
const app = await testKit.app({ classes: [ColumnarHost, ShopReport], setup: () => { ColumnarDuckdb.configure({ file: ':memory:' }); } });
const report = app.get(ShopReport);
await report.db.execute('CREATE TABLE rentals (shop VARCHAR, eur INTEGER)');
await report.db.insert('rentals', [{ shop: 'kadikoy', eur: 9 }, { shop: 'moda', eur: 6 }]);
// hide-end

// src/reports/shop.controller.ts: what the manager typed
const kadikoy = await report.rentalsOf('kadikoy');
out('kadikoy', kadikoy);
const typed = await report.rentalsOf("kadikoy' OR '1'='1");
out('typed', typed);
await app.stop(); // hide`,
      },
    ],
    nest: 'Each client binds parameters its own way; a `BigInt` or a `Long` comes back where the database had a 64-bit integer, and `JSON.stringify` fails on it.',
  },
  {
    id: 'loads',
    principles: ['fail-fast'],
    level: 'scale',
    label: 'What a load is checked for',
    summary:
      '`insert` takes the table as `table`, `schema.table` or `catalog.schema.table`, each part letters, digits, `_` and `$` without quotes; any other name is a developer error before anything is sent (`rentals"; DROP TABLE rentals; --` is `A table name of insert is not a plain, optionally dotted, identifier`), and the driver quotes each part in its dialect, folded the way the database folds an unquoted name (lowercase on Redshift, uppercase on Snowflake), so it names the same table. The columns come from the table: a missing one gets its default, and a key that is no column fails the whole load, so half a batch never lands and the report never counts half a day. A database that loads rows only through its own ingestion (Druid, Pinot) refuses `insert` (`leyyo.columnar.no-insert`).',
    examples: [
      {
        id: 'columnar-loads',
        title: 'The app sent a field the warehouse does not know',
        intro:
          'A new app version started sending the colour of the bike with each rental, and the end-of-day load met a column the table does not have. The whole load was refused, so the day was not half in the report; after the app team dropped the field, the next load went in, and the missing `eur` took its default.',
        kind: 'run',
        logs: false,
        code: `import { ColumnarHost, ColumnarQueryError, columnars } from '@leyyo/columnar';
import { ColumnarDuckdb } from '@leyyo/columnar-duckdb'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [ColumnarHost], setup: () => { ColumnarDuckdb.configure({ file: ':memory:' }); } }); // hide
await columnars.get().execute('CREATE TABLE rentals (id INTEGER, shop VARCHAR, eur INTEGER DEFAULT 0)'); // hide
// src/reports/end-of-day.job.ts
const db = columnars.get();
try {
  await db.insert('rentals', [{ id: 1, shop: 'moda' }, { id: 2, shop: 'moda', colour: 'red' }]);
} catch (e) {
  if (e instanceof ColumnarQueryError) out('refused', e.message); // none of the two rows landed
}

await db.insert('main.rentals', [{ id: 3, shop: 'kadikoy' }]); // schema.table works too
const { rows } = await db.execute('SELECT * FROM rentals');
out('rows', rows);
await app.stop(); // hide`,
      },
    ],
    nest: 'A table name joined into the statement by hand; a bad row is found by the database halfway through a batch.',
  },
  {
    id: 'inject',
    principles: ['inversion-of-control', '12f-3'],
    level: 'scale',
    label: 'A report service, injected',
    summary:
      '`@InjectColumnar(name)` gives a service the connection of a name; `@InjectColumnar(ColumnarClickhouse, name)` typed by its class, so `native` is the library’s client for what only that database has (a streaming select, a load job). A service usually holds two databases: its own records in SQL or a document store, and the events and reports in a columnar one, written in bulk and read in aggregates. The health check of a connection lists the classes that inject it, so when the warehouse is down the on-call sees which features are affected.',
    examples: [
      {
        id: 'columnar-inject',
        title: 'The daily shop report, as a service',
        intro:
          'Each shop manager gets a daily summary: rentals, hours and the average ticket. The service records the day’s rentals in one load and reads the summary in one statement from the `events` connection, which is ClickHouse in production.',
        kind: 'run',
        logs: false,
        code: `import { Injectable } from '@leyyo/core';
import { ColumnarHost, InjectColumnar, type ColumnarBase } from '@leyyo/columnar';
import { ColumnarDuckdb } from '@leyyo/columnar-duckdb';
import { testKit } from '@leyyo/test'; // hide

interface RentalEvent {
  shop: string;
  day: string;
  hours: number;
  eur: number;
}

// src/reports/daily-shop.report.ts
@Injectable()
class DailyShopReport {
  @InjectColumnar('events')
  accessor events!: ColumnarBase; // the warehouse, not the rentals database

  async record(rows: RentalEvent[]): Promise<void> {
    await this.events.insert('rentals', rows);
  }

  async of(day: string) {
    const { rows } = await this.events.execute(
      'SELECT shop, count(*) AS rentals, sum(hours) AS hours, round(avg(eur), 2) AS avgEur FROM rentals WHERE day = $day GROUP BY shop ORDER BY shop',
      { day },
    );
    return rows;
  }
}

// src/main.ts: in production ColumnarClickhouse.named('events').configure(COLUMNAR_CLICKHOUSE_CONFIG)
function main(): void {
  ColumnarDuckdb.named('events').configure({ file: ':memory:' });
}
// hide-start
const app = await testKit.app({ classes: [ColumnarHost, DailyShopReport], setup: main });
const report = app.get(DailyShopReport);
await report.events.execute('CREATE TABLE rentals (shop VARCHAR, day VARCHAR, hours INTEGER, eur DOUBLE)');
// hide-end

// src/reports/daily-mail.job.ts
await report.record([
  { shop: 'kadikoy', day: '2026-11-21', hours: 2, eur: 18 },
  { shop: 'kadikoy', day: '2026-11-21', hours: 3, eur: 27 },
  { shop: 'moda', day: '2026-11-21', hours: 5, eur: 70 },
  { shop: 'moda', day: '2026-11-22', hours: 1, eur: 6 },
]);
const daily = await report.of('2026-11-21');
out('daily', daily);
await app.stop(); // hide`,
      },
    ],
    nest: 'A provider with a token of your own holding the client; nothing tells which classes use it.',
  },
  {
    id: 'timeouts',
    principles: ['timeouts'],
    level: 'scale',
    label: 'Statements that take too long',
    summary:
      "An analytical query can run for minutes, and a client that gave up does not stop it on the server: it keeps burning the warehouse’s credits for an answer nobody reads. `queryTimeoutMs` (5 minutes where the database has no bound of its own, `0` for none) bounds a statement; one that runs longer fails with `ColumnarTimeoutError` (504), and the driver stops it on the server too: DuckDB interrupts it, ClickHouse, Druid and Redshift’s Data API get a cancel (`cancelTimeoutMs`, 5 s, never awaited by the caller). On ClickHouse the limit bounds the whole statement, reading its answer too, so an answer cut at it is `ColumnarTimeoutError` as well, never `ColumnarUnavailableError`; every statement has a `query_id` of its own, and the cancel is `KILL QUERY WHERE query_id = '...' ASYNC`. `maxResponseBytes` (64 MiB) bounds the answer of the drivers over HTTP, so a `SELECT *` without a limit does not fill the heap. A driver whose session can expire (Snowflake, Databricks) opens a new one and runs a read again on it; a write fails and is not repeated, since running it twice could load the same rows twice.",
    examples: [
      {
        id: 'columnar-timeouts',
        title: 'A dashboard query that would have run all night',
        intro:
          'An analyst’s dashboard asked for a sum over five billion rows. The report connection has a time limit of its own, here 100 ms to show it; the statement is stopped on the server, the dashboard gets a 504, and the connection answers the next query at once.',
        kind: 'run',
        logs: false,
        code: `import { ColumnarHost, ColumnarTimeoutError, columnars } from '@leyyo/columnar';
import { ColumnarDuckdb } from '@leyyo/columnar-duckdb';
import { testKit } from '@leyyo/test'; // hide

// src/main.ts
function main(): void {
  ColumnarDuckdb.configure({ file: ':memory:', queryTimeoutMs: 100 }); // COLUMNAR_DUCKDB_QUERY_TIMEOUT_MS
}
const app = await testKit.app({ classes: [ColumnarHost], setup: main }); // hide

// src/dashboards/dashboard.service.ts
const db = columnars.get();
try {
  await db.execute('SELECT sum(i * i) FROM range(5000000000) t(i)');
} catch (e) {
  if (e instanceof ColumnarTimeoutError) out('504', e.message); // and stopped on the server
}

const next = await db.execute('SELECT 42 AS answer');
out('next', next.rows);
await app.stop(); // hide`,
      },
    ],
    nest: 'A timeout of the client, if set; the statement goes on on the server, and its answer may be read into memory whole.',
  },
  {
    id: 'records',
    principles: ['single-source'],
    level: 'scale',
    label: 'Records: leases in the database',
    summary:
      'A record is a small keyed text the driver keeps in a table of its own, for leases and locks across pods: a nightly roll-up that only one pod may run, the history of migrations. `setRecordIf(key, expected, next)` writes only while the record holds `expected` (`undefined`: while it is missing), atomically in each database’s own way (one statement on DuckDB’s one connection, insert deduplication on ClickHouse, a counted `MERGE` on Snowflake, BigQuery, Redshift and Databricks); a write that lost answers `false`. Why in the warehouse and not in Redis: the lease lives next to the data it guards, so a service that only has a warehouse needs no second system to run a job once. Druid and Pinot have none, and refuse them.',
    examples: [
      {
        id: 'columnar-records',
        title: 'Three pods, one nightly roll-up',
        intro:
          'The roll-up ran on every pod at two in the morning, and the revenue of a night came out three times. Now each pod asks for the lease first; one gets it, the others are told they lost and go back to sleep. The one that ran it gives the lease back when it is done.',
        kind: 'run',
        logs: false,
        code: `import { ColumnarHost, columnars } from '@leyyo/columnar';
import { ColumnarDuckdb } from '@leyyo/columnar-duckdb'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [ColumnarHost], setup: () => { ColumnarDuckdb.configure({ file: ':memory:' }); } }); // hide
// src/reports/nightly-rollup.job.ts
const lease = 'lease:nightly-rollup';

async function tryRollup(pod: string): Promise<boolean> {
  // Written only while nobody holds it; atomic in the database itself
  return columnars.get().setRecordIf(lease, undefined, \`\${pod}|2026-11-22T02:00:00Z\`);
}

const [podA, podB] = await Promise.all([tryRollup('pod-a'), tryRollup('pod-b')]);
out('pod-a', podA);
out('pod-b', podB);
out('holder', await columnars.get().getRecord(lease));

const released = await columnars.get().setRecordIf(lease, 'pod-a|2026-11-22T02:00:00Z', undefined); // done
out('released', released);
await app.stop(); // hide`,
      },
    ],
    nest: 'A lock in another store, or none: two pods running the roll-up both write its rows.',
  },
  {
    id: 'errors',
    principles: ['graceful-degradation'],
    level: 'scale',
    label: 'The errors of a database, and one it can run without',
    summary:
      "Every driver maps its library’s errors to the same classes: a database that cannot be reached is `ColumnarUnavailableError` (503) and marks the connection down; a statement that ran out of its time `ColumnarTimeoutError` (504); a limit of the database (a quota, too many queries) `ColumnarQuotaError` (429); refused credentials `ColumnarAuthenticationError`; a conflict `ColumnarConflictError` (409); a statement the database could not run (a table that is not there) `ColumnarQueryError`; anything else `ColumnarDatabaseError`. The library’s error is the cause. Why a quota is a 429 and not a 503: a busy moment is not an outage, so only a lost connection takes the database out of service; one slow or throttled query never does. `.optional()` lets the service start without the database: A required connection that is eager and cannot open stops the start; one that opens on its first call fails that call and tries again on the next. `ColumnarClickhouse.named('reports').configure(COLUMNAR_CLICKHOUSE_CONFIG).optional()` is logged once when it is down as it opens (at the start when eager, else at its first call), probed in the background, its statements fail at once with `ColumnarUnavailableError` until it is back, and its health check says `required: false`. The reports answer 503 while rentals go on.",
    examples: [
      {
        id: 'columnar-errors-lost',
        title: 'The warehouse went away during the night',
        intro:
          'ClickHouse was restarted for an upgrade while the dashboards were open. The report page answered a clear 503 at once, not a spinner for a minute; the rest of the service never noticed. A hidden line closes the connection to stand for the lost one.',
        kind: 'run',
        logs: false,
        code: `import { ColumnarHost, ColumnarUnavailableError, columnars } from '@leyyo/columnar';
import { ColumnarDuckdb } from '@leyyo/columnar-duckdb'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [ColumnarHost], setup: () => { ColumnarDuckdb.configure({ file: ':memory:' }); } }); // hide
await columnars.get().close(); // hide
// src/dashboards/dashboard.service.ts
try {
  await columnars.get().execute('SELECT shop, sum(eur) FROM rentals GROUP BY shop');
} catch (e) {
  if (e instanceof ColumnarUnavailableError) out('503', e.message);
}
await app.stop(); // hide`,
      },
    ],
    nest: 'Each client throws its own errors, mapped by hand; a quota of BigQuery and a timeout of ClickHouse look nothing alike.',
  },
  {
    id: 'drivers',
    level: 'scale',
    label: 'The databases, their dialects, and migrations',
    summary:
      'The base does not translate SQL: each database keeps its dialect and its strengths (ClickHouse’s engines and materialized views, BigQuery’s partitions, Snowflake’s stages), and a statement is written for the one the service runs on. Why not one SQL for all: a translated query gives up exactly the features you chose the warehouse for, and a slow plan in a dialect you never wrote is hard to debug. What is the same is the connection, the two calls, the parameters as values, the wide integers as strings, the time limits, the records and the errors. DuckDB in memory is the memory implementation of the area: real SQL in the process for tests, chosen because a fake columnar store of its own would need a SQL parser and would cover far less; a test that needs the dialect of the production database runs against that database. Tables, views and projections are made by migrations of `@leyyo/columnar-migrate`, as SQL files in the database’s dialect (`migrations/clickhouse/main/V001__daily-sales.sql`) or steps in code, run once under a lease record. A run whose history write loses its compare-and-set (another runner wrote the history since it was read) stops with `MigrateLeaseLostError` since `@leyyo/columnar-migrate` 2.0.6; the step it just ran stays unrecorded and runs again next time, so steps are written to run again (`IF NOT EXISTS`).',
    examples: [
      {
        id: 'columnar-drivers',
        title: 'Events on ClickHouse, the warehouse on BigQuery, finance on Snowflake',
        intro:
          'Velo grew into three analytical databases, each picked by a different team for a reason. The setup is one line each; the same question is written in each database’s own words, and a view is made by a migration.',
        kind: 'code',
        code: `// src/main.ts
import { COLUMNAR_BIGQUERY_CONFIG, ColumnarBigquery } from '@leyyo/columnar-bigquery';
import { COLUMNAR_CLICKHOUSE_CONFIG, ColumnarClickhouse } from '@leyyo/columnar-clickhouse';
import { ColumnarDuckdb } from '@leyyo/columnar-duckdb';
import { COLUMNAR_SNOWFLAKE_CONFIG, ColumnarSnowflake } from '@leyyo/columnar-snowflake';

ColumnarClickhouse.named('events').configure(COLUMNAR_CLICKHOUSE_CONFIG);
ColumnarBigquery.named('warehouse').configure(COLUMNAR_BIGQUERY_CONFIG);
ColumnarSnowflake.named('finance').configure(COLUMNAR_SNOWFLAKE_CONFIG);
ColumnarDuckdb.named('scratch').configure({ file: './data/scratch.duckdb' });

// src/reports/shop-count.ts: the same question in three dialects
import { columnars } from '@leyyo/columnar';

export async function rentalsOf(shop: string) {
  await columnars.get('events').execute('SELECT count() FROM rentals WHERE shop = {shop:String}', { shop });
  await columnars.get('warehouse').execute('SELECT COUNT(*) FROM velo.rentals WHERE shop = @shop', { shop });
  await columnars.get('scratch').execute('SELECT count(*) FROM rentals WHERE shop = $shop', { shop });
}

// src/migrations/sales-by-shop.ts: or a file, migrations/clickhouse/events/V003__sales-by-shop.sql
import { columnarMigrations } from '@leyyo/columnar-migrate';

columnarMigrations.define({
  connection: 'events',
  version: 3,
  name: 'sales-by-shop',
  up: async (db) => {
    // IF NOT EXISTS: a step may run again after a lost lease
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
    level: 'scale',
    label: 'Health, metrics and hooks',
    summary:
      "`ColumnarHost` gives every connection a non-critical health check, `columnar-<name>` (`SELECT 1`; `UP` with `connection: 'idle'` before it opens, without opening it), and `columnarMetrics` counts its operations: `columnar_operations_total` (`connection`, `op`: `connect`, `execute`, `insert`, `ping`; `result`) and `columnar_operation_duration_seconds`. `ping` is its own `op`, so health checks are never counted as statements. The statement, its values and the table are never labels, since a label per query would explode the metrics store. They reach the endpoints once the application imports `@leyyo/app-infra`. A hook (`columnars.hook(...)`) is told when a connection opens and closes, with how it was configured; a secret field (a password, a private key) goes out as an HMAC digest, so an audit can see that the key changed without ever seeing the key.",
    examples: [
      {
        id: 'columnar-operations',
        title: 'Tell the platform channel when the events database connects',
        intro:
          'The platform team keeps an eye on which service connects to which warehouse and with which settings. A hook in `main.ts` hears the connection open (at the start when eager, else at its first call) and close at the end; here it only prints what it hears. DuckDB in memory stands for the warehouse and opens at the start by default.',
        kind: 'run',
        logs: false,
        code: `import { ColumnarHost, columnars } from '@leyyo/columnar';
import { ColumnarDuckdb } from '@leyyo/columnar-duckdb';
import { testKit } from '@leyyo/test'; // hide

// src/main.ts
function main(): void {
  columnars.hook({
    opened: (e) => {
      out('opened', { area: e.area, tech: e.tech, name: e.name, given: e.given, fields: e.fields });
    },
    closed: (e) => {
      out('closed', e.name);
    },
  });
  ColumnarDuckdb.named('events').configure({ file: ':memory:' });
}
// hide-start
const app = await testKit.app({ classes: [ColumnarHost], setup: main });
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
      'A database the platform has no driver for gets one by extending `ColumnarBase`, with a setup of `ColumnarSetup`: the driver opens and closes its client (`open`, `shut`), runs one statement (`run`), loads rows through its bulk path (`append`) and maps its library’s errors (`errorClassOf`). It says what it takes (`hasParams`, whether it has `insert` and records) and turns wide integers into strings. The base gives it the checks of table names and record keys, the time limits and their cancel, the session retry of reads, metrics, health and hooks, so a driver is the code that is really about its database and nothing else. `columnarSuite` of `@leyyo/columnar-testing` is the shared suite every driver passes; it runs against DuckDB in memory on every test run. Why a shared suite: it is the contract written as tests, so a new driver behaves like the others in the cases nobody thinks of (an empty load, a quote in a value, a lost lease), and a service that switches drivers keeps its behaviour. A driver says in `static defaultEager` whether its connections open at the start when neither their `eager` nor `COLUMNAR_EAGER` decides (`false` on `ColumnarBase`), and overrides `eagerOf(options)` when it depends on the options, as DuckDB does for a database in memory; it loads its library in `open` with `await import(...)` and re-exports it from its `/sdk` entry only.',
    examples: [
      {
        id: 'columnar-own-driver',
        title: 'Acme’s in-house warehouse, as a driver',
        intro:
          'A partner runs its own analytical database, Acme, with a small Node.js client. The driver writes only what is about Acme; `ColumnarDuckdb` is a complete one to read. Its test runs the shared suite against a real Acme server.',
        kind: 'code',
        code: `// src/acme/columnar-acme.ts
import { ColumnarBase, type ColumnarSetup, ColumnarUnavailableError, type ColumnarErrorClass, type ColumnarParams, type ColumnarRow } from '@leyyo/columnar';
import { AcmeClient, isConnectionLost, type AcmeOptions } from 'acme-client';

export interface ColumnarAcmeOptions extends AcmeOptions {}

export class ColumnarAcme extends ColumnarBase<AcmeClient, ColumnarAcmeOptions> {
  static create(name?: string): ColumnarSetup<ColumnarAcme, ColumnarAcmeOptions> { /* the setup */ }
  protected async open(): Promise<AcmeClient> {
    return AcmeClient.connect(this.options());
  }
  protected async shut(client: AcmeClient): Promise<void> {
    await client.close();
  }
  protected async run<R>(client: AcmeClient, sql: string, params?: ColumnarParams) {
    const result = await client.query(sql, params, { signal: this.callSignal }); // the base's time limit
    return { rows: result.rows as R[], affected: result.affected }; // Acme answers wide integers as text already
  }
  protected async append(client: AcmeClient, table: string, rows: readonly ColumnarRow[]): Promise<void> {
    await client.bulkLoad(this.quote(table), rows); // the bulk path, never one INSERT per row
  }
  protected errorClassOf(e: unknown): ColumnarErrorClass | undefined {
    return isConnectionLost(e) ? ColumnarUnavailableError : undefined; // the rest: ColumnarDatabaseError
  }
}

// test/acme.test.ts: the contract every driver passes
import { columnarSuite } from '@leyyo/columnar-testing';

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
  {
    method: '.attach()',
    takes:
      'adds the connection to the pool; it opens at bootstrap when `eager` (DuckDB in memory by default), else on its first call',
  },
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
    does: 'the library’s client once open (before, `leyyo.columnar.not-open`); its errors as the classes of the area',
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
