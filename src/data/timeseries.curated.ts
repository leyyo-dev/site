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
    level: 'build',
    label: 'A connection, points written and read back',
    summary:
      "A time series database keeps points: a measurement (`battery`), tags that say whose it is (`bike`, `shop`), fields with the values (`level`, `voltage`) and a time. It takes millions of points a minute and answers questions over time windows: the battery of a bike over the last hour, the average per shop every five minutes. A connection is set up once in `main.ts` with its driver, `TimeseriesInflux.configure(TIMESERIES_INFLUX_CONFIG).attach()`; `TimeseriesHost` checks its config at the start, opens it on its first call (or at the start with `eager: true`, `TIMESERIES_INFLUX_EAGER`, `TIMESERIES_EAGER`, which wins; the memory database opens at the start unless `eager: false`) and closes it at the end. Until then no library is loaded and readiness answers `UP` with `connection: 'idle'`, so a wrong token or a database that is down shows on that first call; `.native` before it throws `leyyo.timeseries.not-open`. The client itself is at the driver’s `/sdk` entry (`import { influxdb } from '@leyyo/timeseries-influx/sdk'`, `questdb` from `@leyyo/timeseries-quest/sdk`), no longer at its main entry. `write(points)` writes in the model of InfluxDB’s line protocol on every database (a point without a time gets the time of the write), and `range({ measurement, field, from, to })` reads one field back the same way on every driver, as series of points. Why a base of its own and not drivers of SQL: InfluxDB and Redis speak no SQL, and points (measurement, tags, fields, time) are the ground they all share; why `range` beside the database’s own language: a chart should not change when the database does (timeseries-mono’s design, decisions 1, 2 and 12).",
    examples: [
      {
        id: 'timeseries-connect',
        title: 'How fast does b-17 lose its charge?',
        intro:
          'A rider complained that bike b-17 was empty after twenty minutes. The bikes report their battery every ten minutes; the fleet team writes the readings and reads one bike’s morning back. The memory database of `@leyyo/timeseries/testing` stands for InfluxDB here; the same calls run on InfluxDB, TimescaleDB, QuestDB, Redis and MongoDB.',
        kind: 'run',
        logs: false,
        code: `import { TimeseriesHost, timeseries } from '@leyyo/timeseries';
import { TimeseriesMemory } from '@leyyo/timeseries/testing';
import { testKit } from '@leyyo/test'; // hide

// src/main.ts: in production TimeseriesInflux.configure(TIMESERIES_INFLUX_CONFIG)
function main(): void {
  TimeseriesMemory.configure({});
}
const app = await testKit.app({ classes: [TimeseriesHost], setup: main }); // hide

// src/fleet/battery.listener.ts: what the bikes report; a point without a time gets the time of the write
await timeseries.get().write([
  { measurement: 'battery', tags: { bike: 'b-17', shop: 'kadikoy' }, fields: { level: 92, voltage: 41.8 }, time: new Date('2026-11-22T08:00:00Z') },
  { measurement: 'battery', tags: { bike: 'b-17', shop: 'kadikoy' }, fields: { level: 85, voltage: 41.1 }, time: new Date('2026-11-22T08:10:00Z') },
  { measurement: 'battery', tags: { bike: 'b-17', shop: 'kadikoy' }, fields: { level: 77, voltage: 40.2 }, time: new Date('2026-11-22T08:20:00Z') },
  { measurement: 'battery', tags: { bike: 'b-21', shop: 'moda' }, fields: { level: 64, voltage: 39.5 }, time: new Date('2026-11-22T08:05:00Z') },
]);

// src/fleet/bike-battery.controller.ts: one field of one bike, over the morning
const series = await timeseries.get().range({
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
    level: 'build',
    label: 'Buckets and series',
    summary:
      'A dashboard does not want every point; it wants one value per interval. `aggregate: { fn, everyMs }` puts the points into buckets of `everyMs` aligned to the epoch, each with one value of `fn` (`avg`, `min`, `max`, `sum`, `count`, `first`, `last`); a bucket without points is left out. `groupBy` splits the points into one series per combination of tag values, one line per shop on a chart. The same request runs on every driver, compiled into its own words (`date_bin`, `SAMPLE BY`, `TS.RANGE ... AGGREGATION`, `$dateTrunc`), so a chart does not change when the database does.',
    examples: [
      {
        id: 'timeseries-buckets',
        title: 'The shop dashboard: the weakest battery every 15 minutes',
        intro:
          'Shop managers want one line per shop on their dashboard: the lowest battery of any bike in the shop, every quarter of an hour, so they know when to swap packs. Six readings of three bikes in two shops become two series of buckets.',
        kind: 'run',
        logs: false,
        code: `import { TimeseriesHost, timeseries } from '@leyyo/timeseries';
import { TimeseriesMemory } from '@leyyo/timeseries/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [TimeseriesHost], setup: () => { TimeseriesMemory.configure({}); } }); // hide
// hide-start
const reading = (bike: string, shop: string, time: string, level: number) =>
  ({ measurement: 'battery', tags: { bike, shop }, fields: { level }, time: new Date(\`2026-11-22T\${time}:00Z\`) });
await timeseries.get().write([
  reading('b-17', 'kadikoy', '08:02', 92), reading('b-17', 'kadikoy', '08:20', 77),
  reading('b-30', 'kadikoy', '08:05', 58), reading('b-30', 'kadikoy', '08:25', 51),
  reading('b-21', 'moda', '08:07', 64), reading('b-21', 'moda', '08:40', 49),
]);
// hide-end
// src/dashboards/shop-battery.controller.ts
const chart = await timeseries.get().range({
  measurement: 'battery',
  field: 'level',
  from: new Date('2026-11-22T08:00:00Z'),
  to: new Date('2026-11-22T09:00:00Z'),
  groupBy: ['shop'], // one line per shop
  aggregate: { fn: 'min', everyMs: 15 * 60_000 }, // buckets aligned to the epoch; an empty one is left out
});
out('chart', chart);
await app.stop(); // hide`,
      },
    ],
    nest: 'A `GROUP BY time(...)`, a `date_bin` or a `SAMPLE BY` written for each database; moving a chart to another database rewrites its queries.',
  },
  {
    id: 'tags-fields',
    level: 'build',
    label: 'Tags and fields',
    summary:
      'Tags are short texts that say whose a point is; the database indexes them, so `where` and `groupBy` take tags only. Fields are the values (numbers, booleans, texts) and are what `range` reads and aggregates. A value that has many different values (a ride id, a user id, a timestamp) is a field, never a tag: every new tag value is a new series, and millions of series (high cardinality) slow every database down. A tag name is a label name (`[A-Za-z_][A-Za-z0-9_]*`) and a tag value is never empty; a point needs at least one field (`A point needs a measurement and at least one field`).',
    examples: [
      {
        id: 'timeseries-tags-fields',
        title: 'Rides as points, and the day InfluxDB slowed down',
        intro:
          'The first version made the ride id a tag, and after a month InfluxDB had a million series and every query crawled. A ride id is different on every point, so it is a field; the bike and the shop, which repeat, are tags. Revenue per shop is then one read.',
        kind: 'run',
        logs: false,
        code: `import { TimeseriesHost, timeseries } from '@leyyo/timeseries';
import { TimeseriesMemory } from '@leyyo/timeseries/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [TimeseriesHost], setup: () => { TimeseriesMemory.configure({}); } }); // hide
// src/rentals/ride-ended.listener.ts: tags say whose, fields say what
await timeseries.get().write([
  { measurement: 'ride', tags: { bike: 'b-17', shop: 'kadikoy' }, fields: { minutes: 25, eur: 9, rideId: 'r-1001', isElectric: false }, time: new Date('2026-11-22T08:15:00Z') },
  { measurement: 'ride', tags: { bike: 'b-17', shop: 'kadikoy' }, fields: { minutes: 40, eur: 14, rideId: 'r-1007', isElectric: false }, time: new Date('2026-11-22T10:05:00Z') },
  { measurement: 'ride', tags: { bike: 'b-30', shop: 'moda' }, fields: { minutes: 15, eur: 7, rideId: 'r-1004', isElectric: true }, time: new Date('2026-11-22T09:30:00Z') },
]);

// src/reports/daily-revenue.report.ts
const revenue = await timeseries.get().range({
  measurement: 'ride',
  field: 'eur',
  from: new Date('2026-11-22T00:00:00Z'),
  to: new Date('2026-11-23T00:00:00Z'),
  groupBy: ['shop'], // groups and filters take tags only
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
    level: 'scale',
    label: 'Large results, never cut silently',
    summary:
      'A raw `range` over a long window, or a query without a bound, would hold every row in memory. Each read stops at `maxRows` (100 000 by default) with `TimeseriesTooManyRowsError`, while it reads where the driver can (a stream or a cursor closed at `maxRows + 1`, a `LIMIT`, a count as rows arrive), and never returns the first 100 000 rows as if they were all. To read more: page by time (`[from, from + step)`, then the next step), which works on every driver; aggregate, which on InfluxDB, QuestDB, MongoDB, TimescaleDB and Redis is done in the database and gives one row per bucket and series, so `maxRows` counts buckets there (on Redis only `first` and `last` over several series of one `groupBy` group, or more series than `maxRows`, still read the raw points), while on VictoriaMetrics and the memory database the raw points are read and bucketed in the process, so they still count and such a window is paged by time; or raise `maxRows` where the memory allows it. With a limit of 100 rows, a day of readings every five minutes (288) in windows of six hours reads 72 per window. Why an error and not the first rows: a chart that silently shows the first 100 000 points looks right and is wrong, and nobody notices until a decision was made on it. On VictoriaMetrics (timeseries-victoria 2.0.29) a `range` with `aggregate` runs in the database, as MetricsQL rollups merged over the series of a `groupBy` group, so `maxRows` counts buckets there, not raw points: a year in hourly averages is 8 760 rows however many points were written. Only `first` and `last` still read the raw points and bucket them in the process, and there `maxRows` counts the raw points.',
    examples: [
      {
        id: 'timeseries-large',
        title: 'A full day of one bike, and a pod that ran out of memory',
        intro:
          'An export asked for every raw reading of a bike over a month and took a pod down. Reads now stop at `maxRows` with an error instead of filling the heap; the export reads the day in windows of six hours instead. A reading every five minutes is 288 a day; `maxRows` is 100 here (`TIMESERIES_INFLUX_MAX_ROWS` in a service).',
        kind: 'run',
        logs: false,
        code: `import { TimeseriesHost, TimeseriesTooManyRowsError, timeseries } from '@leyyo/timeseries';
import { TimeseriesMemory } from '@leyyo/timeseries/testing';
import { testKit } from '@leyyo/test'; // hide

// src/main.ts
function main(): void {
  TimeseriesMemory.configure({ maxRows: 100 }); // 100 000 by default
}
const app = await testKit.app({ classes: [TimeseriesHost], setup: main }); // hide
const start = Date.parse('2026-11-22T00:00:00Z');
// hide-start
await timeseries.get().write(Array.from({ length: 24 * 12 }, (_, index) => ({
  measurement: 'battery',
  tags: { bike: 'b-17' },
  fields: { level: 100 - Math.floor(index / 3) },
  time: new Date(start + index * 5 * 60_000),
})));
// hide-end

// src/exports/battery-export.job.ts: the whole day at once is refused, never cut
try {
  await timeseries.get().range({ measurement: 'battery', field: 'level', from: new Date(start), to: new Date(start + 86_400_000) });
} catch (e) {
  if (e instanceof TimeseriesTooManyRowsError) out('too many', e.message);
}

// in windows of six hours, which works on every driver
const step = 6 * 3_600_000;
for (let from = start; from < start + 86_400_000; from += step) {
  const [series] = await timeseries.get().range({ measurement: 'battery', field: 'level', from: new Date(from), to: new Date(from + step) });
  out('window', series?.points.length);
}
await app.stop(); // hide`,
      },
    ],
    nest: 'A query returns what the database sends, all of it, or what a limit written by hand cut without saying.',
  },
  {
    id: 'batches',
    level: 'scale',
    label: 'Writes in batches',
    summary:
      'A device fleet sends points in bursts. `write(points)` sends them in batches of `maxBatchPoints` (5000 by default), one after another, so a write of 50 000 points never becomes one request a server refuses for its size. A write counts once in the metrics, whatever number of batches it sends. Every point is checked before the first batch: a measurement, at least one field, tag names and values, a time that is a valid `Date`; a write with one bad point sends nothing. Why check every point before the first batch: a write that fails halfway leaves half a burst in the database and no way to tell which half.',
    examples: [
      {
        id: 'timeseries-batches',
        title: 'The morning burst: twelve thousand readings at once',
        intro:
          'At seven every bike wakes up and reports at once, and the gateway hands the service twelve thousand readings in one call. One request that size was refused by the server; now the write goes in batches of 5000, one after another, and a count per day reads what landed.',
        kind: 'run',
        logs: false,
        code: `import { TimeseriesHost, timeseries } from '@leyyo/timeseries';
import { TimeseriesMemory } from '@leyyo/timeseries/testing';
import { testKit } from '@leyyo/test'; // hide

// src/main.ts
function main(): void {
  TimeseriesMemory.configure({ maxBatchPoints: 5000 }); // the default; TIMESERIES_INFLUX_MAX_BATCH_POINTS
}
const app = await testKit.app({ classes: [TimeseriesHost], setup: main }); // hide
const start = Date.parse('2026-11-22T00:00:00Z');

// src/fleet/morning-burst.listener.ts
const readings = Array.from({ length: 12_000 }, (_, index) => ({
  measurement: 'battery',
  tags: { bike: \`b-\${index % 400}\` },
  fields: { level: 50 + (index % 50) },
  time: new Date(start + index * 1000),
}));
await timeseries.get().write(readings); // three batches, one write in the metrics

const [day] = await timeseries.get().range({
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
    level: 'scale',
    label: 'What a read is checked for',
    summary:
      'A `range` is checked before it reaches the database, the same on every driver: `from` before `to`, both valid times; tag names of `where` and `groupBy` that are label names, values that are not empty; an aggregate of a known function with a positive `everyMs`. A mistake is a developer error with the reason (`A range needs from before to`, `A range groups by tag names only` for `shop-id`, `A range filters by tag values that are not empty`, `A range has an unknown aggregate` for a `median`, `A range needs everyMs as a positive integer`), never a query that a database runs blindly or answers in its own words. `timeoutMs` (5 minutes, `0` for none) bounds every call: one that runs longer fails with `TimeseriesTimeoutError` and the connection stays up.',
    examples: [
      {
        id: 'timeseries-checks',
        title: 'The date picker sent the range backwards',
        intro:
          'A dashboard’s date picker had a bug and sent `to` before `from`. InfluxDB answered an empty chart, and the manager thought the shop had no bikes. Now the range is refused before it reaches any database, with the reason in the log.',
        kind: 'run',
        logs: false,
        code: `import { DeveloperError } from '@leyyo/core';
import { TimeseriesHost, timeseries } from '@leyyo/timeseries';
import { TimeseriesMemory } from '@leyyo/timeseries/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [TimeseriesHost], setup: () => { TimeseriesMemory.configure({}); } }); // hide
// src/dashboards/shop-battery.controller.ts
try {
  await timeseries.get().range({ measurement: 'battery', field: 'level', from: new Date('2026-11-22T09:00:00Z'), to: new Date('2026-11-22T08:00:00Z') });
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
    level: 'scale',
    label: 'A fleet service, injected',
    summary:
      '`@InjectTimeseries(name)` gives a service the connection of a name; `@InjectTimeseries(TimeseriesInflux, name)` typed by its class, so `native` is the library’s client for what only that database has (retention policies, continuous aggregates). A service writes what devices send and answers what an operator asks: the bikes whose battery fell below a level in the last half hour. The health check of the connection lists the classes that inject it.',
    examples: [
      {
        id: 'timeseries-inject',
        title: 'Which bikes need a charge before the evening rush?',
        intro:
          'At half past eight the night crew asks which bikes to charge: the last battery reading of each bike in the last 30 minutes, below 30 %. A bike that was charged in the meantime is not on the list. The fleet service writes what the bikes send and answers the crew.',
        kind: 'run',
        logs: false,
        code: `import { Injectable } from '@leyyo/core';
import { InjectTimeseries, TimeseriesHost, type TimeseriesBase } from '@leyyo/timeseries';
import { TimeseriesMemory } from '@leyyo/timeseries/testing';
import { testKit } from '@leyyo/test'; // hide

// src/fleet/fleet.service.ts
@Injectable()
class Fleet {
  @InjectTimeseries('fleet')
  accessor db!: TimeseriesBase;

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
      aggregate: { fn: 'last', everyMs: 30 * 60_000 }, // the latest reading counts, not the lowest
    });
    return series.filter((s) => (s.points.at(-1)?.value ?? 100) < below).map((s) => s.tags.bike ?? '').sort();
  }
}

// src/main.ts: in production TimeseriesInflux.named('fleet').configure(TIMESERIES_INFLUX_CONFIG)
function main(): void {
  TimeseriesMemory.create('fleet').configure({});
}
// hide-start
const app = await testKit.app({ classes: [TimeseriesHost, Fleet], setup: main });
const fleet = app.get(Fleet);
// hide-end

// src/fleet/battery.listener.ts: what the bikes reported
await fleet.report('b-17', 'kadikoy', 41, new Date('2026-11-22T08:10:00Z'));
await fleet.report('b-17', 'kadikoy', 28, new Date('2026-11-22T08:25:00Z'));
await fleet.report('b-21', 'moda', 22, new Date('2026-11-22T08:12:00Z'));
await fleet.report('b-21', 'moda', 95, new Date('2026-11-22T08:20:00Z')); // charged since
await fleet.report('b-30', 'moda', 18, new Date('2026-11-22T08:28:00Z'));

// src/fleet/night-crew.controller.ts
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
    level: 'scale',
    label: 'Records: leases and histories',
    summary:
      'A record is a small keyed text the driver keeps beside the series, where no retention removes it: the lease of a downsampling job only one pod runs, the history of migrations. PostgreSQL, MongoDB, Redis and the memory database (which has plain records too) write them atomically (`hasRecords`): `setRecordIf(key, expected, next)` writes only while the record holds `expected`, and a write that lost answers `false`. InfluxDB 3 and QuestDB keep plain records (`hasPlainRecords`): `setRecord` for one writer such as a deploy task. VictoriaMetrics keeps only numbers and has none; they are refused, never faked. Why beside the series and not in them: a retention policy deletes old points, and a lease or a migration history that expires with them would run every step again.',
    examples: [
      {
        id: 'timeseries-records',
        title: 'The nightly downsampling runs on one pod',
        intro:
          'Every night at three a job rolls the day’s raw readings up into hourly buckets. With four pods it ran four times and every bucket was written four times. Now the job takes a lease first; one pod gets it, the others are told they lost.',
        kind: 'run',
        logs: false,
        code: `import { TimeseriesHost, timeseries } from '@leyyo/timeseries';
import { TimeseriesMemory } from '@leyyo/timeseries/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [TimeseriesHost], setup: () => { TimeseriesMemory.configure({}); } }); // hide
// src/fleet/downsample.job.ts
const lease = 'lease:downsample';

async function tryDownsample(pod: string): Promise<boolean> {
  // Written only while nobody holds the lease; atomic on PostgreSQL, MongoDB, Redis
  return timeseries.get().setRecordIf(lease, undefined, \`\${pod}|2026-11-22T03:00:00Z\`);
}

const [podA, podB] = await Promise.all([tryDownsample('pod-a'), tryDownsample('pod-b')]);
out('pod-a', podA);
out('pod-b', podB);
out('holder', await timeseries.get().getRecord(lease));

const released = await timeseries.get().setRecordIf(lease, 'pod-a|2026-11-22T03:00:00Z', undefined); // done
out('released', released);
await app.stop(); // hide`,
      },
    ],
    nest: 'A lock in another store, or none: two pods downsampling at once write each bucket twice.',
  },
  {
    id: 'policies',
    level: 'scale',
    label: 'Retention and downsampling, as migration steps',
    summary:
      "How long points stay and which coarser series the database keeps are steps of a migration, versioned and reviewed with the rest of the database, never options of a connection. `timeseriesPolicies` of `@leyyo/timeseries-migrate` sets them, in each database’s own way. `retain(db, { measurement?, keepMs })` has the database drop older points; `keepMs: 0` keeps them for ever, and running it again replaces the retention. `downsample(db, { measurement, into, fields, fn, everyMs, tags, keepMs? })` has the database keep buckets of `everyMs` (aligned to the epoch) of each field in the measurement `into`, with `fn` (`avg`, `min`, `max`, `sum`, `count`, `first`, `last`); `range({ measurement: 'charge_1h' })` reads them like any measurement. `tags` says what the buckets keep: `'all'` keeps every series apart, a list keeps those tags and aggregates the series that differ only in the others. Running it again leaves an existing `into` as it is; a changed rule is a new `into`.\n\n**Checked first, never silent.** A wrong value (a negative `keepMs`, `into` equal to `measurement`, no fields, a tag that is no label name) is the developer error `leyyo.timeseries.invalid-policy`, before anything reaches the database. A driver or a server that cannot hold a policy fails the step, which stays unrecorded, with a developer error whose hint says why and whose fix says what to do instead: `leyyo.timeseries.no-retention`, `leyyo.timeseries.no-downsampling`, `leyyo.timeseries.retention-scope`, `leyyo.timeseries.downsampling-tags`.\n\n**Per driver.** Redis: `TS.ALTER ... RETENTION` per measurement, kept for series made later, and `TS.CREATERULE` per series (`tags: 'all'` only). PostgreSQL on TimescaleDB: `add_retention_policy` and a continuous aggregate (`tags` a list); without TimescaleDB neither. QuestDB: the table’s TTL in whole hours and a materialized view. InfluxDB 3: a retention of the whole database in whole seconds (no `measurement`), no downsampling. MongoDB: `expireAfterSeconds` per measurement, no downsampling. VictoriaMetrics refuses both (its retention is a server flag). The memory driver only records them (`store.retentions()`, `store.downsamplings()`), for tests.",
    examples: [
      {
        id: 'timeseries-policies',
        title: 'Raw charge readings for 30 days, hourly averages for a year',
        intro:
          'The charging stations of Velo write a reading every few seconds. The dashboard of last year needs hourly averages per station, not every reading.',
        source: 'timeseries-mono workspaces/migrate/README.md "Retention and downsampling"',
        kind: 'code',
        code: `// src/migrations/0003-charge-policies.ts
import { timeseriesMigrations, timeseriesPolicies } from '@leyyo/timeseries-migrate';

const DAY = 86_400_000;

timeseriesMigrations.define({
  connection: 'main',
  version: 3,
  name: 'charge-policies',
  up: async (db) => {
    // Raw readings for 30 days.
    await timeseriesPolicies.retain(db, { measurement: 'charge', keepMs: 30 * DAY });
    // Hourly averages per station for a year.
    await timeseriesPolicies.downsample(db, {
      measurement: 'charge',
      into: 'charge_1h',
      fields: ['kwh', 'voltage'],
      fn: 'avg',
      everyMs: 3_600_000,
      tags: ['station'],
      keepMs: 365 * DAY,
    });
  },
});`,
        result:
          'On TimescaleDB: a retention policy on charge and a continuous aggregate charge_1h. On MongoDB the step fails with leyyo.timeseries.no-downsampling and stays unrecorded.',
      },
    ],
    nest: 'Retention and continuous aggregates written as SQL or shell per database, outside the application.',
  },
  {
    id: 'query',
    level: 'scale',
    label: 'Queries in the database’s language',
    summary:
      '`range` is the read every driver answers the same way; what goes beyond it (a join with the bikes table on TimescaleDB, a `LATEST ON` of QuestDB, a PromQL rate on VictoriaMetrics) is `query(text, params)` in the database’s own language, where `hasQuery` is true, with the same `maxRows`, time limit, metrics and errors. The memory database has no language (`hasQuery` is `false`), and code that runs on several databases asks before it calls.',
    examples: [
      {
        id: 'timeseries-query',
        title: 'Five-minute averages of b-17, in each database’s words',
        intro:
          'The battery engineer wanted a five-minute average with a join and a time function `range` does not have. Each database answers in its own language through `query`; the memory database has none, so code that runs on several asks `hasQuery` first.',
        kind: 'code',
        code: `// src/fleet/battery-analysis.ts
import { timeseries } from '@leyyo/timeseries';

export async function fiveMinuteAverages() {
  // TimescaleDB, through @leyyo/timeseries-postgres
  await timeseries.get('fleet').query(
    "SELECT time_bucket('5 minutes', time) AS bucket, avg(level) FROM battery WHERE bike = $1 AND time > now() - interval '1 hour' GROUP BY bucket ORDER BY bucket",
    ['b-17'],
  );

  // InfluxDB 3 (SQL)
  await timeseries.get('metrics').query(
    "SELECT date_bin(INTERVAL '5 minutes', time) AS bucket, avg(level) FROM battery WHERE bike = $bike AND time > now() - INTERVAL '1 hour' GROUP BY bucket",
    { bike: 'b-17' },
  );

  // QuestDB: the latest reading of every bike
  await timeseries.get('ticks').query('SELECT bike, level FROM battery LATEST ON time PARTITION BY bike');
}`,
      },
    ],
    nest: 'The client of each database, and its language, everywhere; nothing is shared between them.',
  },
  {
    id: 'errors',
    principles: ['graceful-degradation', 'timeouts'],
    level: 'scale',
    label: 'The errors of a database, and one it can run without',
    summary:
      "Every driver maps its library’s errors to the same classes: a database that cannot be reached is `TimeseriesUnavailableError` (503), the only one that marks an optional connection down; a call that ran out of its time `TimeseriesTimeoutError` (504); a limit of the database `TimeseriesQuotaError` (429), common on the cloud plans; refused credentials `TimeseriesAuthenticationError`; a query the database could not run `TimeseriesQueryError` (and `TimeseriesTooManyRowsError`, one of its kind); anything else `TimeseriesDatabaseError`. A required connection that is eager and cannot open stops the start; one that opens on its first call fails that call and tries again on the next. `.optional()` lets the service start without the database: points that cannot be written fail at once while the rest of the service works. `TimeseriesInflux.named('sensors').configure(TIMESERIES_INFLUX_CONFIG).optional()` is logged once when it is down as it opens (at the start when eager, else at its first call), probed in the background, its calls fail at once with `TimeseriesUnavailableError` until it is back, and its health check says `required: false`. A driver built on another connection speaks the area’s errors too: `connect` of `@leyyo/timeseries-redis` against a server that is away fails with `TimeseriesUnavailableError`, never with the error of the cache connection below it or of the library, so one `catch` covers every driver.",
    examples: [
      {
        id: 'timeseries-errors',
        title: 'InfluxDB is down; rentals are not',
        intro:
          'InfluxDB was moved to a new node and was gone for ten minutes. Battery readings failed at once with a 503 and the gateway kept them to send again; rentals never touched InfluxDB and went on. A hidden line closes the connection to stand for the lost one.',
        kind: 'run',
        logs: false,
        code: `import { TimeseriesHost, TimeseriesUnavailableError, timeseries } from '@leyyo/timeseries';
import { TimeseriesMemory } from '@leyyo/timeseries/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [TimeseriesHost], setup: () => { TimeseriesMemory.configure({}); } }); // hide
await timeseries.get().close(); // hide
// src/fleet/battery.listener.ts
try {
  await timeseries.get().write([{ measurement: 'battery', tags: { bike: 'b-17' }, fields: { level: 80 } }]);
} catch (e) {
  if (e instanceof TimeseriesUnavailableError) out('503', e.message); // at once, no network timeout
}
await app.stop(); // hide`,
      },
    ],
    nest: 'Each client throws its own errors, mapped by hand; a write that InfluxDB refused and one that never left look alike.',
  },
  {
    id: 'drivers',
    level: 'scale',
    label: 'The drivers, and changes made by migrations',
    summary:
      "InfluxDB 3 on its client, VictoriaMetrics over the line protocol and PromQL, QuestDB on its client and SQL, and the time series of a database the service already has: TimescaleDB on PostgreSQL, RedisTimeSeries, MongoDB time series collections. A driver on a database falls back to that database’s keys (secrets excepted) and, when it opens (on its first call, or at the start when eager), shares a connection the service attached already when its parameters match, opening that one too if it is not open yet; `eager` is not one of those parameters. Its own `_EAGER` key falls back to the key of that database: `TIMESERIES_POSTGRES_EAGER` to `SQL_POSTGRES_EAGER`, `TIMESERIES_MONGO_EAGER` to `DOCUMENT_MONGODB_EAGER`, `TIMESERIES_REDIS_EAGER` to `CACHE_REDIS_EAGER`; `TIMESERIES_EAGER` wins over both. What must happen once (a hypertable, a retention policy, a continuous aggregate) is a step of `@leyyo/timeseries-migrate`, run under a lease record, or from one task on a database with plain records. A run whose history write loses its compare-and-set (another runner wrote the history since it was read) stops with `MigrateLeaseLostError` since `@leyyo/timeseries-migrate` 2.0.6; the step it just ran stays unrecorded and runs again next time, so steps are written to run again. A point written to VictoriaMetrics is not readable at once: the server keeps fresh points where queries do not see them for a few seconds, and `write` returns when the server took them, not when they are searchable. The driver does not flush; a test calls the server’s `/internal/force_flush` through the client before it reads (`await db.native.get('internal/force_flush')`), which is not for production.",
    examples: [
      {
        id: 'timeseries-drivers',
        title: 'Three databases, and a hypertable made once',
        intro:
          'App metrics on InfluxDB, the fleet’s battery readings on the TimescaleDB of the PostgreSQL the service already has, live positions on Redis. The battery table becomes a hypertable with a 90-day retention through a migration, once, not at every start.',
        kind: 'code',
        code: `// src/main.ts
import { TIMESERIES_INFLUX_CONFIG, TimeseriesInflux } from '@leyyo/timeseries-influx';
import { TIMESERIES_POSTGRES_CONFIG, TimeseriesPostgres } from '@leyyo/timeseries-postgres';
import { TIMESERIES_REDIS_CONFIG, TimeseriesRedis } from '@leyyo/timeseries-redis';

TimeseriesInflux.named('metrics').configure(TIMESERIES_INFLUX_CONFIG); // _HOST, _TOKEN, _DATABASE
TimeseriesPostgres.named('fleet').configure(TIMESERIES_POSTGRES_CONFIG); // falls back to SQL_POSTGRES_*, shares its pool
// Falls back to CACHE_REDIS_*, but its URL is its own: the cache's Redis keeps nothing across a restart
TimeseriesRedis.named('live').configure(TIMESERIES_REDIS_CONFIG);

// src/migrations/0002-battery-hypertable.ts
import { timeseriesMigrations } from '@leyyo/timeseries-migrate';

timeseriesMigrations.define({
  connection: 'fleet',
  version: 2,
  name: 'battery-hypertable',
  up: async (db) => {
    // if_not_exists: a step may run again after a lost lease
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
    level: 'scale',
    label: 'Health, metrics and hooks',
    summary:
      "`TimeseriesHost` gives every connection a non-critical health check, `timeseries-<name>` (`UP` with `connection: 'idle'` before it opens, without opening it), and `timeseriesMetrics` counts its operations: `timeseries_operations_total` (`connection`, `op`: `write`, `query`, `range`, `ping`; `result`) and `timeseries_operation_duration_seconds`. A measurement, a tag or the text of a query is never a label. They reach the endpoints once the application imports `@leyyo/app-infra`. A hook (`timeseries.hook(...)`) is told when a connection opens and closes, with how it was configured; a secret field (a token) goes out as an HMAC digest.",
    examples: [
      {
        id: 'timeseries-operations',
        title: 'What the platform hears when the fleet database connects',
        intro:
          'The platform team logs which service connects to which time series database, with which settings. A hook in `main.ts` hears the connection open (at the start when eager, else at its first call) and close at the end; here it prints what it hears, with the memory database standing for the real one (it opens at the start by default).',
        kind: 'run',
        logs: false,
        code: `import { TimeseriesHost, timeseries } from '@leyyo/timeseries';
import { TimeseriesMemory } from '@leyyo/timeseries/testing';
import { testKit } from '@leyyo/test'; // hide

// src/main.ts
function main(): void {
  timeseries.hook({
    opened: (e) => {
      out('opened', { area: e.area, tech: e.tech, name: e.name, given: e.given, fields: e.fields });
    },
    closed: (e) => {
      out('closed', e.name);
    },
  });
  TimeseriesMemory.named('fleet').configure({ maxRows: 50_000 });
}
// hide-start
const app = await testKit.app({ classes: [TimeseriesHost], setup: main });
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
      'A database the platform has no driver for gets one by extending `TimeseriesBase`, with a setup of `TimeseriesSetup`: the driver opens and closes its client (`open`, `shut`), pings it (`sendPing`), writes a batch of points (`append`), reads the rows of a range (`fetch`), runs a query where it has a language (`run`, `hasQuery`) and maps its library’s errors (`errorClassOf`). The base gives it the checks of every point and range, the batches, `maxRows` and the time limit, the bucketing of raw rows (`rangeTool`) for a driver that cannot aggregate itself, metrics, health and hooks; `timeseriesDriverTool` has the socket codes, tag values and SQL names the drivers share. `timeseriesSuite` of `@leyyo/timeseries-testing` is the shared suite every driver passes. Why a shared suite: it is the contract written as tests, so a new database answers ranges, buckets and limits like the others, and a dashboard that moves to it keeps its charts. A driver says in `static defaultEager` whether its connections open at the start when neither their `eager` nor `TIMESERIES_EAGER` decides: `false` on `TimeseriesBase`, `true` on `TimeseriesMemory`, which opens nothing real; it loads its library in `open` with `await import(...)` and re-exports it from its `/sdk` entry only.',
    examples: [
      {
        id: 'timeseries-own-driver',
        title: 'Acme’s sensor database, as a driver',
        intro:
          'A partner stores sensor data in a database of its own, Acme, that speaks a line protocol and SQL. The driver writes only what is about Acme; `TimeseriesMemory` is a complete one to read. Its test runs the shared suite against a real Acme server.',
        kind: 'code',
        code: `// src/acme/timeseries-acme.ts
import { TimeseriesBase, type TimeseriesSetup, TimeseriesUnavailableError, type TimeseriesErrorClass, type TimeseriesParams, type TimeseriesRange, type TimeseriesStampedPoint } from '@leyyo/timeseries';
import { AcmeClient, isConnectionLost, toLineProtocol, type AcmeOptions } from 'acme-sensors';

export interface TimeseriesAcmeOptions extends AcmeOptions {}

export class TimeseriesAcme extends TimeseriesBase<AcmeClient, TimeseriesAcmeOptions> {
  static create(name?: string): TimeseriesSetup<TimeseriesAcme, TimeseriesAcmeOptions> { /* the setup */ }
  override readonly hasQuery = true; // Acme runs SQL
  protected async open(): Promise<AcmeClient> {
    return new AcmeClient(this.options());
  }
  protected async shut(client: AcmeClient): Promise<void> {
    await client.close();
  }
  protected async sendPing(client: AcmeClient): Promise<void> { /* ... */ }
  protected async append(client: AcmeClient, points: readonly TimeseriesStampedPoint[]): Promise<void> {
    await client.writeLines(points.map(toLineProtocol)); // one batch, maxBatchPoints at most
  }
  protected async fetch(client: AcmeClient, range: TimeseriesRange) { /* rows of { time, tags, value }, bucketed when it can */ }
  protected async run<R>(client: AcmeClient, text: string, params?: TimeseriesParams) { /* rows, stopped at maxRows + 1 */ }
  protected errorClassOf(e: unknown): TimeseriesErrorClass | undefined {
    return isConnectionLost(e) ? TimeseriesUnavailableError : undefined; // the rest: TimeseriesDatabaseError
  }
}

// test/acme.test.ts: the contract every driver passes
import { timeseriesSuite } from '@leyyo/timeseries-testing';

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
  {
    method: '.attach()',
    takes:
      'adds the connection to the pool; it opens at bootstrap when `eager` (the memory database by default), else on its first call',
  },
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
    does: 'the library’s client once open (before, `leyyo.timeseries.not-open`); its errors as the classes of the area',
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
  {
    option: 'eager',
    does: 'off (on for the memory database): opens the connection at the start instead of on its first call; `TIMESERIES_EAGER` wins',
  },
];
