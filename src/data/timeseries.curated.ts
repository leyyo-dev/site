/**
 * The time series page (`/timeseries/`), in four parts: a connection, points written and read
 * back, buckets and series, tags and fields; large results, batches, the checks of a read, a
 * service injected, records for leases, queries in the database’s language, the errors, the
 * drivers and migrations, health and hooks; a driver of your own. The examples run on
 * `TimeseriesMemory` of `@leyyo/timeseries/testing` (nothing to install). Each example's code is
 * shown as it is written here and run as it is by `npm run examples:generate timeseries`
 * (`commands/examples.cjs`); its outputs go into `timeseries.generated.json`.
 *
 * The page draws the examples `natural` (`src/components/natural.ts`): each `out('label', expr);`
 * is shown as `console.log(expr);`, so an example reads as an application's code, one scenario
 * each. The test kit and the stand-in drivers are hidden lines (`// hide`); edge cases and
 * misuse errors are told in the summaries.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const TIMESERIES_SECTIONS: readonly PiiSink[] = [
  {
    id: 'connect',
    principles: ['12f-4'],
    level: 'beginner',
    label: 'A connection, points written and read back',
    summary:
      'A time series database keeps points: a measurement (`battery`), tags that say whose it is (`bike`, `shop`), fields with the values (`level`, `voltage`) and a time. It takes millions of points a minute and answers questions over time windows: the battery of a bike over the last hour, the average per shop every five minutes. A connection is set up once in `main.ts` with its driver, `TimeseriesInflux.configure(TIMESERIES_INFLUX_CONFIG).attach()`; `TimeseriesHost` opens it at the start and closes it at the end. `write(points)` writes in the model of InfluxDB’s line protocol on every database (a point without a time gets the time of the write), and `range({ measurement, field, from, to })` reads one field back the same way on every driver, as series of points.',
    examples: [
      {
        id: 'timeseries-connect',
        title: 'The battery of a bike over a morning',
        intro:
          'The memory database of `@leyyo/timeseries/testing` stands for InfluxDB here; the same calls run on InfluxDB, TimescaleDB, QuestDB, Redis and MongoDB.',
        kind: 'run',
        logs: false,
        code: `import { TimeseriesHost, timeseries } from '@leyyo/timeseries';
import { TimeseriesMemory } from '@leyyo/timeseries/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

// main.ts: TimeseriesInflux.configure(TIMESERIES_INFLUX_CONFIG).attach();
const app = await testKit.app({ classes: [TimeseriesHost], setup: () => { TimeseriesMemory.configure({}).attach(); } }); // hide
const db = timeseries.get();
await db.write([
  { measurement: 'battery', tags: { bike: 'b-17', shop: 'kadikoy' }, fields: { level: 92, voltage: 41.8 }, time: new Date('2026-11-22T08:00:00Z') },
  { measurement: 'battery', tags: { bike: 'b-17', shop: 'kadikoy' }, fields: { level: 85, voltage: 41.1 }, time: new Date('2026-11-22T08:10:00Z') },
  { measurement: 'battery', tags: { bike: 'b-17', shop: 'kadikoy' }, fields: { level: 77, voltage: 40.2 }, time: new Date('2026-11-22T08:20:00Z') },
  { measurement: 'battery', tags: { bike: 'b-21', shop: 'moda' }, fields: { level: 64, voltage: 39.5 }, time: new Date('2026-11-22T08:05:00Z') },
]);

const series = await db.range({
  measurement: 'battery',
  field: 'level',
  from: new Date('2026-11-22T08:00:00Z'),
  to: new Date('2026-11-22T09:00:00Z'),
  where: { bike: 'b-17' },
});
out('series', series);
await app.stop(); // hide`,
      },
    ],
    nest: 'No module for time series: `@influxdata/influxdb3-client` or a `pg` pool for TimescaleDB as a provider, each with its own write format and its own query language.',
  },
  {
    id: 'buckets',
    level: 'beginner',
    label: 'Buckets and series',
    summary:
      'A dashboard does not want every point; it wants one value per interval. `aggregate: { fn, everyMs }` puts the points into buckets of `everyMs` aligned to the epoch, each with one value of `fn` (`avg`, `min`, `max`, `sum`, `count`, `first`, `last`); a bucket without points is left out. `groupBy` splits the points into one series per combination of tag values, one line per shop on a chart. The same request runs on every driver, compiled into its own words (`date_bin`, `SAMPLE BY`, `TS.RANGE ... AGGREGATION`, `$dateTrunc`), so a chart does not change when the database does.',
    examples: [
      {
        id: 'timeseries-buckets',
        title: 'The lowest battery per shop, every 15 minutes',
        intro:
          'Six points of three bikes in two shops, read as two series of buckets: one line per shop on a chart.',
        kind: 'run',
        logs: false,
        code: `import { TimeseriesHost, timeseries } from '@leyyo/timeseries';
import { TimeseriesMemory } from '@leyyo/timeseries/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [TimeseriesHost], setup: () => { TimeseriesMemory.configure({}).attach(); } }); // hide
const db = timeseries.get();
const reading = (bike: string, shop: string, time: string, level: number) =>
  ({ measurement: 'battery', tags: { bike, shop }, fields: { level }, time: new Date(\`2026-11-22T\${time}:00Z\`) });
await db.write([
  reading('b-17', 'kadikoy', '08:02', 92), reading('b-17', 'kadikoy', '08:20', 77),
  reading('b-30', 'kadikoy', '08:05', 58), reading('b-30', 'kadikoy', '08:25', 51),
  reading('b-21', 'moda', '08:07', 64), reading('b-21', 'moda', '08:40', 49),
]);

const chart = await db.range({
  measurement: 'battery',
  field: 'level',
  from: new Date('2026-11-22T08:00:00Z'),
  to: new Date('2026-11-22T09:00:00Z'),
  groupBy: ['shop'],
  aggregate: { fn: 'min', everyMs: 15 * 60_000 },
});
out('chart', chart);
await app.stop(); // hide`,
      },
    ],
    nest: 'A `GROUP BY time(...)`, a `date_bin` or a `SAMPLE BY` written for each database; moving a chart to another database rewrites its queries.',
  },
  {
    id: 'tags-fields',
    level: 'beginner',
    label: 'Tags and fields',
    summary:
      'Tags are short texts that say whose a point is; the database indexes them, so `where` and `groupBy` take tags only. Fields are the values (numbers, booleans, texts) and are what `range` reads and aggregates. A value that has many different values (a ride id, a user id, a timestamp) is a field, never a tag: every new tag value is a new series, and millions of series (high cardinality) slow every database down. A tag name is a label name (`[A-Za-z_][A-Za-z0-9_]*`) and a tag value is never empty; a point needs at least one field (`A point needs a measurement and at least one field`).',
    examples: [
      {
        id: 'timeseries-tags-fields',
        title: 'Rides as points: the bike as a tag, the ride as a field',
        intro: 'The ride id would make every point a series of its own, so it is a field.',
        kind: 'run',
        logs: false,
        code: `import { TimeseriesHost, timeseries } from '@leyyo/timeseries';
import { TimeseriesMemory } from '@leyyo/timeseries/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [TimeseriesHost], setup: () => { TimeseriesMemory.configure({}).attach(); } }); // hide
const db = timeseries.get();
await db.write([
  { measurement: 'ride', tags: { bike: 'b-17', shop: 'kadikoy' }, fields: { minutes: 25, eur: 9, rideId: 'r-1001', isElectric: false }, time: new Date('2026-11-22T08:15:00Z') },
  { measurement: 'ride', tags: { bike: 'b-17', shop: 'kadikoy' }, fields: { minutes: 40, eur: 14, rideId: 'r-1007', isElectric: false }, time: new Date('2026-11-22T10:05:00Z') },
  { measurement: 'ride', tags: { bike: 'b-30', shop: 'moda' }, fields: { minutes: 15, eur: 7, rideId: 'r-1004', isElectric: true }, time: new Date('2026-11-22T09:30:00Z') },
]);

const revenue = await db.range({
  measurement: 'ride',
  field: 'eur',
  from: new Date('2026-11-22T00:00:00Z'),
  to: new Date('2026-11-23T00:00:00Z'),
  groupBy: ['shop'],
  aggregate: { fn: 'sum', everyMs: 86_400_000 },
});
out('revenue', revenue.map((s) => ({ shop: s.tags.shop, eur: s.points[0]?.value })));
await app.stop(); // hide`,
      },
    ],
    nest: 'Each client has its own point type (a `Point` of InfluxDB, a row of a hypertable, a document of MongoDB); nothing says which values are tags.',
  },
  {
    id: 'large',
    principles: ['fail-fast'],
    level: 'expert',
    label: 'Large results, never cut silently',
    summary:
      'A raw `range` over a long window, or a query without a bound, would hold every row in memory. Each read stops at `maxRows` (100 000 by default) with `TimeseriesTooManyRowsError`, while it reads where the driver can (a stream or a cursor closed at `maxRows + 1`, a `LIMIT`, a count as rows arrive), and never returns the first 100 000 rows as if they were all. To read more: page by time (`[from, from + step)`, then the next step), which works on every driver; aggregate, which on InfluxDB, QuestDB, MongoDB and TimescaleDB gives one row per bucket and series, while on Redis, VictoriaMetrics and the memory database the raw points are read and bucketed by the base, so they still count; or raise `maxRows` where the memory allows it.',
    examples: [
      {
        id: 'timeseries-large',
        title: 'A day of readings with a limit of 100 rows',
        intro:
          'A reading every five minutes, 288 in a day; `maxRows` is 100 here (`TIMESERIES_INFLUX_MAX_ROWS` in a service). The raw read of the day stops.',
        kind: 'run',
        logs: false,
        code: `import { TimeseriesHost, TimeseriesTooManyRowsError, timeseries } from '@leyyo/timeseries';
import { TimeseriesMemory } from '@leyyo/timeseries/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [TimeseriesHost], setup: () => { TimeseriesMemory.configure({ maxRows: 100 }).attach(); } }); // hide
const db = timeseries.get();
const start = Date.parse('2026-11-22T00:00:00Z');
// hide-start
await db.write(Array.from({ length: 24 * 12 }, (_, index) => ({
  measurement: 'battery',
  tags: { bike: 'b-17' },
  fields: { level: 100 - Math.floor(index / 3) },
  time: new Date(start + index * 5 * 60_000),
})));
// hide-end

try {
  await db.range({ measurement: 'battery', field: 'level', from: new Date(start), to: new Date(start + 86_400_000) });
} catch (e) {
  if (e instanceof TimeseriesTooManyRowsError) out('too many', e.message);
}
await app.stop(); // hide`,
      },
      {
        id: 'timeseries-large-windows',
        title: 'The same day, in windows of six hours',
        intro: 'Paging by time works on every driver; each window holds 72 readings.',
        kind: 'run',
        logs: false,
        code: `import { TimeseriesHost, timeseries } from '@leyyo/timeseries';
import { TimeseriesMemory } from '@leyyo/timeseries/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [TimeseriesHost], setup: () => { TimeseriesMemory.configure({ maxRows: 100 }).attach(); } }); // hide
const db = timeseries.get();
const start = Date.parse('2026-11-22T00:00:00Z');
// hide-start
await db.write(Array.from({ length: 24 * 12 }, (_, index) => ({
  measurement: 'battery',
  tags: { bike: 'b-17' },
  fields: { level: 100 - Math.floor(index / 3) },
  time: new Date(start + index * 5 * 60_000),
})));
// hide-end

const step = 6 * 3_600_000;
for (let from = start; from < start + 86_400_000; from += step) {
  const [series] = await db.range({ measurement: 'battery', field: 'level', from: new Date(from), to: new Date(from + step) });
  out('window', series?.points.length);
}
await app.stop(); // hide`,
      },
    ],
    nest: 'A query returns what the database sends, all of it, or what a limit written by hand cut without saying.',
  },
  {
    id: 'batches',
    level: 'expert',
    label: 'Writes in batches',
    summary:
      'A device fleet sends points in bursts. `write(points)` sends them in batches of `maxBatchPoints` (5000 by default), one after another, so a write of 50 000 points never becomes one request a server refuses for its size. A write counts once in the metrics, whatever number of batches it sends. Every point is checked before the first batch: a measurement, at least one field, tag names and values, a time that is a valid `Date`; a write with one bad point sends nothing.',
    examples: [
      {
        id: 'timeseries-batches',
        title: 'Twelve thousand readings in one write',
        intro:
          'A burst of the fleet, sent in batches of `maxBatchPoints` (5000); a count per day reads what landed.',
        kind: 'run',
        logs: false,
        code: `import { TimeseriesHost, timeseries } from '@leyyo/timeseries';
import { TimeseriesMemory } from '@leyyo/timeseries/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [TimeseriesHost], setup: () => { TimeseriesMemory.configure({ maxBatchPoints: 5000 }).attach(); } }); // hide
const db = timeseries.get();
const start = Date.parse('2026-11-22T00:00:00Z');
const readings = Array.from({ length: 12_000 }, (_, index) => ({
  measurement: 'battery',
  tags: { bike: \`b-\${index % 400}\` },
  fields: { level: 50 + (index % 50) },
  time: new Date(start + index * 1000),
}));
await db.write(readings);

const [day] = await db.range({
  measurement: 'battery',
  field: 'level',
  from: new Date(start),
  to: new Date(start + 86_400_000),
  aggregate: { fn: 'count', everyMs: 86_400_000 },
});
out('readings', day?.points[0]?.value);
await app.stop(); // hide`,
      },
    ],
    nest: 'The batching of each client, or none: a large write is one request, refused or slow.',
  },
  {
    id: 'checks',
    principles: ['fail-fast'],
    level: 'expert',
    label: 'What a read is checked for',
    summary:
      'A `range` is checked before it reaches the database, the same on every driver: `from` before `to`, both valid times; tag names of `where` and `groupBy` that are label names, values that are not empty; an aggregate of a known function with a positive `everyMs`. A mistake is a developer error with the reason (`A range needs from before to`, `A range groups by tag names only` for `shop-id`, `A range filters by tag values that are not empty`, `A range has an unknown aggregate` for a `median`, `A range needs everyMs as a positive integer`), never a query that a database runs blindly or answers in its own words. `timeoutMs` (5 minutes, `0` for none) bounds every call: one that runs longer fails with `TimeseriesTimeoutError` and the connection stays up.',
    examples: [
      {
        id: 'timeseries-checks',
        title: 'A chart asked backwards',
        intro:
          'The date picker of a dashboard sent `to` before `from`; nothing reaches the database.',
        kind: 'run',
        logs: false,
        code: `import { DeveloperError } from '@leyyo/core';
import { TimeseriesHost, timeseries } from '@leyyo/timeseries';
import { TimeseriesMemory } from '@leyyo/timeseries/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [TimeseriesHost], setup: () => { TimeseriesMemory.configure({}).attach(); } }); // hide
const db = timeseries.get();

try {
  await db.range({ measurement: 'battery', field: 'level', from: new Date('2026-11-22T09:00:00Z'), to: new Date('2026-11-22T08:00:00Z') });
} catch (e) {
  if (e instanceof DeveloperError) out('refused', e.message);
}
await app.stop(); // hide`,
      },
    ],
    nest: 'The database finds the mistake, each in its own words, or runs a query over the wrong window.',
  },
  {
    id: 'inject',
    principles: ['inversion-of-control', '12f-3'],
    level: 'expert',
    label: 'A fleet service, injected',
    summary:
      '`@InjectTimeseries(name)` gives a service the connection of a name; `@InjectTimeseries(TimeseriesInflux, name)` typed by its class, so `native` is the library’s client for what only that database has (retention policies, continuous aggregates). A service writes what devices send and answers what an operator asks: the bikes whose battery fell below a level in the last half hour. The health check of the connection lists the classes that inject it.',
    examples: [
      {
        id: 'timeseries-inject',
        title: 'Bikes to charge',
        intro: 'The last value of each bike in the last 30 minutes, below 30 %.',
        kind: 'run',
        logs: false,
        code: `import { Injectable } from '@leyyo/core';
import { InjectTimeseries, TimeseriesHost, type TimeseriesBase } from '@leyyo/timeseries';
import { TimeseriesMemory } from '@leyyo/timeseries/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

@Injectable()
class Fleet {
  @InjectTimeseries('fleet') accessor db!: TimeseriesBase;

  async report(bike: string, shop: string, level: number, time: Date): Promise<void> {
    await this.db.write([{ measurement: 'battery', tags: { bike, shop }, fields: { level }, time }]);
  }

  async toCharge(now: Date, below: number): Promise<string[]> {
    const series = await this.db.range({
      measurement: 'battery',
      field: 'level',
      from: new Date(now.getTime() - 30 * 60_000),
      to: now,
      groupBy: ['bike'],
      aggregate: { fn: 'last', everyMs: 30 * 60_000 },
    });
    return series.filter((s) => (s.points.at(-1)?.value ?? 100) < below).map((s) => s.tags.bike ?? '').sort();
  }
}

// main.ts: TimeseriesInflux.named('fleet').configure(TIMESERIES_INFLUX_CONFIG).attach();
// hide-start
const app = await testKit.app({
  classes: [TimeseriesHost, Fleet],
  setup: () => { TimeseriesMemory.create('fleet').configure({}).attach(); },
});
// hide-end
const fleet = app.get(Fleet);
await fleet.report('b-17', 'kadikoy', 41, new Date('2026-11-22T08:10:00Z'));
await fleet.report('b-17', 'kadikoy', 28, new Date('2026-11-22T08:25:00Z'));
await fleet.report('b-21', 'moda', 22, new Date('2026-11-22T08:12:00Z'));
await fleet.report('b-21', 'moda', 95, new Date('2026-11-22T08:20:00Z')); // charged
await fleet.report('b-30', 'moda', 18, new Date('2026-11-22T08:28:00Z'));

const toCharge = await fleet.toCharge(new Date('2026-11-22T08:30:00Z'), 30);
out('to charge', toCharge);
await app.stop(); // hide`,
      },
    ],
    nest: 'A provider with a token of your own holding the client; nothing tells which classes use it.',
  },
  {
    id: 'records',
    principles: ['single-source'],
    level: 'expert',
    label: 'Records: leases and histories',
    summary:
      'A record is a small keyed text the driver keeps beside the series, where no retention removes it: the lease of a downsampling job only one pod runs, the history of migrations. PostgreSQL, MongoDB, Redis and the memory database (which has plain records too) write them atomically (`hasRecords`): `setRecordIf(key, expected, next)` writes only while the record holds `expected`, and a write that lost answers `false`. InfluxDB 3 and QuestDB keep plain records (`hasPlainRecords`): `setRecord` for one writer such as a deploy task. VictoriaMetrics keeps only numbers and has none; they are refused, never faked.',
    examples: [
      {
        id: 'timeseries-records',
        title: 'Two pods want to downsample',
        intro:
          'Both start the nightly job at once; one takes the lease, the other is told it lost.',
        kind: 'run',
        logs: false,
        code: `import { TimeseriesHost, timeseries } from '@leyyo/timeseries';
import { TimeseriesMemory } from '@leyyo/timeseries/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [TimeseriesHost], setup: () => { TimeseriesMemory.configure({}).attach(); } }); // hide
const db = timeseries.get();
const lease = 'lease:downsample';

const [podA, podB] = await Promise.all([
  db.setRecordIf(lease, undefined, 'pod-a|2026-11-22T03:00:00Z'),
  db.setRecordIf(lease, undefined, 'pod-b|2026-11-22T03:00:00Z'),
]);
out('pod-a', podA);
out('pod-b', podB);
out('holder', await db.getRecord(lease));

const released = await db.setRecordIf(lease, 'pod-a|2026-11-22T03:00:00Z', undefined); // pod-a is done
out('released', released);
await app.stop(); // hide`,
      },
    ],
    nest: 'A lock in another store, or none: two pods downsampling at once write each bucket twice.',
  },
  {
    id: 'query',
    level: 'expert',
    label: 'Queries in the database’s language',
    summary:
      '`range` is the read every driver answers the same way; what goes beyond it (a join with the bikes table on TimescaleDB, a `LATEST ON` of QuestDB, a PromQL rate on VictoriaMetrics) is `query(text, params)` in the database’s own language, where `hasQuery` is true, with the same `maxRows`, time limit, metrics and errors. The memory database has no language (`hasQuery` is `false`), and code that runs on several databases asks before it calls.',
    examples: [
      {
        id: 'timeseries-query',
        title: 'The same question in three languages',
        intro: 'In a service; each statement is the database’s own.',
        kind: 'code',
        code: `// TimescaleDB, through @leyyo/timeseries-postgres
await timeseries.get('fleet').query(
  "SELECT time_bucket('5 minutes', time) AS bucket, avg(level) FROM battery WHERE bike = $1 AND time > now() - interval '1 hour' GROUP BY bucket ORDER BY bucket",
  ['b-17'],
);

// InfluxDB 3 (SQL)
await timeseries.get('metrics').query(
  "SELECT date_bin(INTERVAL '5 minutes', time) AS bucket, avg(level) FROM battery WHERE bike = $bike AND time > now() - INTERVAL '1 hour' GROUP BY bucket",
  { bike: 'b-17' },
);

// QuestDB
await timeseries.get('ticks').query('SELECT bike, level FROM battery LATEST ON time PARTITION BY bike');`,
      },
    ],
    nest: 'The client of each database, and its language, everywhere; nothing is shared between them.',
  },
  {
    id: 'errors',
    principles: ['graceful-degradation', 'timeouts'],
    level: 'expert',
    label: 'The errors of a database, and one it can run without',
    summary:
      'Every driver maps its library’s errors to the same classes: a database that cannot be reached is `TimeseriesUnavailableError` (503), the only one that marks an optional connection down; a call that ran out of its time `TimeseriesTimeoutError` (504); a limit of the database `TimeseriesQuotaError` (429), common on the cloud plans; refused credentials `TimeseriesAuthenticationError`; a query the database could not run `TimeseriesQueryError` (and `TimeseriesTooManyRowsError`, one of its kind); anything else `TimeseriesDatabaseError`. `.optional()` lets the service start without the database: points that cannot be written fail at once while the rest of the service works.',
    examples: [
      {
        id: 'timeseries-errors',
        title: 'A connection that went away',
        intro: 'A hidden line closes the connection to stand for a lost one.',
        kind: 'run',
        logs: false,
        code: `import { TimeseriesHost, TimeseriesUnavailableError, timeseries } from '@leyyo/timeseries';
import { TimeseriesMemory } from '@leyyo/timeseries/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [TimeseriesHost], setup: () => { TimeseriesMemory.configure({}).attach(); } }); // hide
const db = timeseries.get();
await db.close(); // hide

try {
  await db.write([{ measurement: 'battery', tags: { bike: 'b-17' }, fields: { level: 80 } }]);
} catch (e) {
  if (e instanceof TimeseriesUnavailableError) out('503', e.message);
}
await app.stop(); // hide`,
      },
      {
        id: 'timeseries-optional',
        title: 'A database the service can run without',
        intro: 'Where it is defined, in `main.ts`.',
        kind: 'code',
        code: `import { TIMESERIES_INFLUX_CONFIG, TimeseriesInflux } from '@leyyo/timeseries-influx';

TimeseriesInflux.named('sensors').configure(TIMESERIES_INFLUX_CONFIG).optional().attach();
// down at the start: logged once, probed in the background; its calls fail at once with
// TimeseriesUnavailableError until it is back; its health check says required: false`,
      },
    ],
    nest: 'Each client throws its own errors, mapped by hand; a write that InfluxDB refused and one that never left look alike.',
  },
  {
    id: 'drivers',
    level: 'expert',
    label: 'The drivers, and changes made by migrations',
    summary:
      'InfluxDB 3 on its client, VictoriaMetrics over the line protocol and PromQL, QuestDB on its client and SQL, and the time series of a database the service already has: TimescaleDB on PostgreSQL, RedisTimeSeries, MongoDB time series collections. A driver on a database falls back to that database’s keys (secrets excepted) and shares a connection the service attached already when its parameters match. What must happen once (a hypertable, a retention policy, a continuous aggregate) is a step of `@leyyo/timeseries-migrate`, run under a lease record, or from one task on a database with plain records. A run whose history write loses its compare-and-set (another runner wrote the history since it was read) stops with `MigrateLeaseLostError` since `@leyyo/timeseries-migrate` 2.0.6; the step it just ran stays unrecorded and runs again next time, so steps are written to run again.',
    examples: [
      {
        id: 'timeseries-drivers',
        title: 'The setup line, per database, and a migration',
        intro: 'In `main.ts` and in a migration file; the services do not change.',
        kind: 'code',
        code: `import { TIMESERIES_INFLUX_CONFIG, TimeseriesInflux } from '@leyyo/timeseries-influx';
import { TIMESERIES_POSTGRES_CONFIG, TimeseriesPostgres } from '@leyyo/timeseries-postgres';
import { TIMESERIES_REDIS_CONFIG, TimeseriesRedis } from '@leyyo/timeseries-redis';
import { timeseriesMigrations } from '@leyyo/timeseries-migrate';

TimeseriesInflux.named('metrics').configure(TIMESERIES_INFLUX_CONFIG).attach(); // _HOST, _TOKEN, _DATABASE
TimeseriesPostgres.named('fleet').configure(TIMESERIES_POSTGRES_CONFIG).attach(); // falls back to SQL_POSTGRES_*, shares its pool
TimeseriesRedis.named('live').configure(TIMESERIES_REDIS_CONFIG).attach(); // falls back to CACHE_REDIS_*

// migrations/0002-battery-hypertable.ts
timeseriesMigrations.define({
  connection: 'fleet',
  version: 2,
  name: 'battery-hypertable',
  up: async (db) => {
    await db.query("SELECT create_hypertable('battery', 'time', if_not_exists => TRUE)");
    await db.query("SELECT add_retention_policy('battery', INTERVAL '90 days', if_not_exists => TRUE)");
  },
});`,
      },
    ],
    nest: 'One client per database, its configuration read by hand; a hypertable made by a script of its own.',
  },
  {
    id: 'operations',
    principles: ['12f-11'],
    level: 'expert',
    label: 'Health, metrics and hooks',
    summary:
      '`TimeseriesHost` gives every connection a non-critical health check, `timeseries-<name>`, and `timeseriesMetrics` counts its operations: `timeseries_operations_total` (`connection`, `op`: `write`, `query`, `range`, `ping`; `result`) and `timeseries_operation_duration_seconds`. A measurement, a tag or the text of a query is never a label. They reach the endpoints once the application imports `@leyyo/app-infra`. A hook (`timeseries.hook(...)`) is told when a connection opens and closes, with how it was configured; a secret field (a token) goes out as an HMAC digest.',
    examples: [
      {
        id: 'timeseries-operations',
        title: 'What a hook hears',
        intro:
          'A hook on the area, added in `main.ts` before the start; it hears the connection open at the start and close at the end. The memory database stands for the real one.',
        kind: 'run',
        logs: false,
        code: `import { TimeseriesHost, timeseries } from '@leyyo/timeseries';
import { TimeseriesMemory } from '@leyyo/timeseries/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

// hide-start
const app = await testKit.app({
  classes: [TimeseriesHost],
  setup: () => {
// hide-end
timeseries.hook({
  opened: (e) => {
    out('opened', { area: e.area, tech: e.tech, name: e.name, given: e.given, fields: e.fields });
  },
  closed: (e) => {
    out('closed', e.name);
  },
});
// hide-start
    TimeseriesMemory.named('fleet').configure({ maxRows: 50_000 }).attach();
  },
});
await app.stop();
// hide-end`,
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
      'A database the platform has no driver for gets one by extending `TimeseriesBase`, with a setup of `TimeseriesSetup`: the driver opens and closes its client (`open`, `shut`), pings it (`sendPing`), writes a batch of points (`append`), reads the rows of a range (`fetch`), runs a query where it has a language (`run`, `hasQuery`) and maps its library’s errors (`errorClassOf`). The base gives it the checks of every point and range, the batches, `maxRows` and the time limit, the bucketing of raw rows (`rangeTool`) for a driver that cannot aggregate itself, metrics, health and hooks; `timeseriesDriverTool` has the socket codes, tag values and SQL names the drivers share. `timeseriesSuite` of `@leyyo/timeseries/testing/suite` is the shared suite every driver passes.',
    examples: [
      {
        id: 'timeseries-own-driver',
        title: 'The shape of a driver',
        intro: 'What a driver writes; `TimeseriesMemory` is a complete one to read.',
        kind: 'code',
        code: `import { TimeseriesBase, TimeseriesSetup, TimeseriesUnavailableError, type TimeseriesErrorClass, type TimeseriesStampedPoint } from '@leyyo/timeseries';

export class TimeseriesAcme extends TimeseriesBase<AcmeClient, TimeseriesAcmeOptions> {
  static create(name?: string): TimeseriesSetup<TimeseriesAcme, TimeseriesAcmeOptions> { /* the setup */ }
  override readonly hasQuery = true;
  protected async open(): Promise<AcmeClient> { /* the client, from this.options() */ }
  protected async shut(client: AcmeClient): Promise<void> { /* close it */ }
  protected async sendPing(client: AcmeClient): Promise<void> { /* ... */ }
  protected async append(client: AcmeClient, points: readonly TimeseriesStampedPoint[]): Promise<void> {
    await client.writeLines(points.map(toLineProtocol)); // one batch, maxBatchPoints at most
  }
  protected async fetch(client: AcmeClient, range: TimeseriesRange) { /* rows of { time, tags, value }, bucketed when it can */ }
  protected async run<R>(client: AcmeClient, text: string, params?: TimeseriesParams) { /* rows, stopped at maxRows + 1 */ }
  protected errorClassOf(e: unknown): TimeseriesErrorClass | undefined {
    return isConnectionLost(e) ? TimeseriesUnavailableError : undefined;
  }
}

// test/acme.test.ts
timeseriesSuite(3, () => TimeseriesAcme.create().configure({ url: process.env.TIMESERIES_ACME_URL! }));`,
      },
    ],
    nest: 'A service of your own around the client; nothing it shares with the services of other databases.',
  },
];

/** The setup of a connection, the same for every driver. */
export const TIMESERIES_SETUP: readonly { method: string; takes: string }[] = [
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
export const TIMESERIES_MEMBERS: readonly { member: string; does: string }[] = [
  {
    member: 'timeseries.get(name?), timeseries.get(Class, name?)',
    does: 'the connection of the name (`main` without one), typed by its class',
  },
  { member: 'write(points)', does: 'points (measurement, tags, fields, time), in batches' },
  {
    member: 'range({ measurement, field, from, to, where?, groupBy?, aggregate? })',
    does: 'the same read on every driver: raw points or epoch buckets, one series per `groupBy`',
  },
  {
    member: 'query(text, params?)',
    does: 'a query in the database’s language, where `hasQuery` is true',
  },
  {
    member: 'getRecord, setRecordIf, setRecord',
    does: 'small keyed texts beside the series; atomic where `hasRecords`, plain where `hasPlainRecords`',
  },
  { member: 'ping()', does: 'the health check' },
  {
    member: 'native, mapError(e, op?)',
    does: 'the library’s client; its errors as the classes of the area',
  },
];

/** The shared limits, with their defaults. */
export const TIMESERIES_LIMITS: readonly { option: string; does: string }[] = [
  { option: 'maxBatchPoints', does: '5000, the points one request of `write` sends' },
  {
    option: 'maxRows',
    does: '100000, the most rows one `range` or `query` reads; one more is `TimeseriesTooManyRowsError`',
  },
  {
    option: 'timeoutMs',
    does: '300000 (5 minutes), `0` for none; a longer call fails with `TimeseriesTimeoutError`',
  },
];
