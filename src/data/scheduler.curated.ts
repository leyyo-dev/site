/**
 * The scheduler page (`/scheduler/`): `@leyyo/scheduler` and the workspaces of leyyo/scheduler-mono
 * (croner, node-cron, k8s, sql, document, broker, http). A job and its run, the timing providers,
 * errors and progress, the remote control; one run per time across pods, limits, at least once,
 * resuming and missed times, commands from outside, hooks, Kubernetes CronJobs, settings and
 * metrics; a timing provider, a store and an extension of your own. The examples run in memory:
 * `ManualSchedulerProvider` of `@leyyo/scheduler/testing` (a timing provider that a test drives
 * with `tick`), the memory store, and SQLite in memory for the SQL store. Each runs in a process
 * of its own (`node commands/examples.cjs scheduler`, `isolate`); their outputs go into
 * `scheduler.generated.json`, without ids, times and durations.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const SCHEDULER_SECTIONS: readonly PiiSink[] = [
  {
    id: 'jobs',
    level: 'beginner',
    principles: ['convention-over-configuration'],
    label: 'A job and its run',
    summary:
      'A job is a class with `@Scheduler({ ... })` that extends `BaseScheduler<R, P>` and writes `run(ctx)`: `R` is what a run returns (a `SchedulerResult`, a plain object kept in the record), `P` the payload of a manual trigger. The class is injectable without `@Injectable` and is known by its FQN (its `@Fqn`, else the class name); two jobs with one identity are refused, at the latest at start (`leyyo.scheduler.duplicate-job`). `run` gets a `SchedulerContext`: `job`, `runId`, `trigger` (`schedule`, `start`, `manual`, `takeover`, `misfire`), `scheduledAt` (the time of the pattern, UTC) and `startedAt`, `payload`, `isDryRun`, `signal` (aborted at the timeout, at shutdown and by a cancel; a long loop checks it), `setProgress`, `addError`, `errors` and `previous`. Each run is a call of its own in a `cron` context, with the run id as its correlation id, except a run asked for by a call: the `trigger-job` command (`scheduler.commands.trigger`, also over the HTTP routes) keeps the correlation id of that call, so the call and the run’s log lines share it, and `trigger(Job, { correlationId })` takes the one given. A run ends in a `RunRecord`: its status, result, last progress, `errorCount` and first error, the pod, the times. `scheduler.trigger(Job, { payload, isDryRun, by, correlationId })` runs a job now and gives `{ runId, finished }`; `schedulerTesting.run(Job)` of `@leyyo/scheduler/testing` is the same for a test, and waits for the record. A job without a pattern runs only when triggered or, with `shouldRunOnStart`, once when the application is ready.',
    examples: [
      {
        id: 'scheduler-job',
        title: 'The battery check of the Velo fleet, run once',
        intro:
          'Each bike is a step of the progress; the record keeps the result and where the run was.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Fqn } from '@leyyo/core';
import { BaseScheduler, Scheduler, type SchedulerContext } from '@leyyo/scheduler';
import { schedulerTesting } from '@leyyo/scheduler/testing';

const FQN = defineNamespace('velo.fleet');

const bikes = [
  { frameNo: 'VX-1042', batteryPercent: 81 },
  { frameNo: 'VX-1043', batteryPercent: 12 },
  { frameNo: 'VX-1044', batteryPercent: 64 },
];

@Fqn(FQN)
@Scheduler({ pattern: '*/15 * * * *', description: 'Flags the bikes with a low battery' })
class BatteryCheckScheduler extends BaseScheduler<{ checked: number; low: string[] }> {
  override async run(ctx: SchedulerContext): Promise<{ checked: number; low: string[] }> {
    const low: string[] = [];
    for (const [index, bike] of bikes.entries()) {
      if (ctx.signal.aborted) break; // a timeout, a cancel or the shutdown
      ctx.setProgress({ current: index + 1, total: bikes.length, key: bike.frameNo });
      if (bike.batteryPercent < 20) low.push(bike.frameNo);
    }
    return { checked: bikes.length, low };
  }
}

const record = await schedulerTesting.run(BatteryCheckScheduler);
const { runId, correlationId, scheduledAt, startedAt, finishedAt, durationMs, heartbeatAt, pod, ...shown } = record;
out('the record', { ...shown, runId: typeof runId, isCorrelationIdTheRunId: correlationId === runId });`,
      },
    ],
    nest: 'A method with `@Cron(...)` of `@nestjs/schedule` in a provider: it returns nothing that is kept, has no run id, no progress and no record, and is triggered by hand by calling the method yourself.',
  },
  {
    id: 'timing',
    level: 'beginner',
    principles: ['fail-fast', 'inversion-of-control'],
    label: 'When a job runs: patterns, time zones, providers',
    summary:
      'A timing provider says when a job is due, nothing more: `CronerProvider` of `@leyyo/scheduler-croner` or `NodeCronProvider` of `@leyyo/scheduler-node-cron` time the jobs in the process (patterns of 5 fields, or 6 with seconds), `K8sCronJobProvider` of `@leyyo/scheduler-k8s` leaves the timing to Kubernetes. One provider per process, set up once in `main.ts`: `Provider.create().scheduler({ ... }).attach()`, with the library’s own options in `.croner({ ... })` or `.nodeCron({ ... })`. `SchedulerHost` puts the scheduler into the lifecycle: when the application is ready it mounts every `@Scheduler` class, checks it and hands the ones with a pattern to the provider; when it stops, it drains. Every mistake fails at start with a `DeveloperError`, never at the first run: a pattern the provider refuses (`leyyo.scheduler.invalid-pattern`), an unknown time zone (`invalid-timezone`), a job with a pattern and no provider (`no-provider`), a class that is no job (`not-a-job`). The time zone is the job’s `timezone`, else `TZ` of `CommonConfig` of `@leyyo/core`, else UTC. The provider gives the time of the pattern, never the time of the call, and the scheduler cuts it to the second, so every pod computes the same run for the same tick and a tick that comes twice runs once. Overlap, time zones and enabling are Leyyo’s: the libraries’ own options for them (croner’s `protect`, `timezone`, `paused`, `name`, `catch`; node-cron’s `noOverlap`, `timezone`, `name` and its distributed options) are overridden and warned about at start. A job whose `isEnabled` is `false` (or a function that answers `false`) is never handed to the provider.',
    examples: [
      {
        id: 'scheduler-timing',
        title: 'Rebalancing the stations every two hours, in Istanbul time',
        intro:
          'The manual provider of the tests stands for croner: `tick` makes a job due as the library would, here twice for one time.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Fqn } from '@leyyo/core';
import { BaseScheduler, Scheduler, scheduler, SchedulerHost } from '@leyyo/scheduler';
import { ManualSchedulerProvider } from '@leyyo/scheduler/testing';
import { testKit } from '@leyyo/test';

const FQN = defineNamespace('velo.fleet');

@Fqn(FQN)
@Scheduler({ pattern: '0 */2 * * *', timezone: 'Europe/Istanbul', description: 'Moves bikes between the stations' })
class RebalanceScheduler extends BaseScheduler<{ moved: number }> {
  override run(): Promise<{ moved: number }> {
    return Promise.resolve({ moved: 4 });
  }
}

let timing!: ManualSchedulerProvider;
const app = await testKit.app({
  classes: [SchedulerHost, RebalanceScheduler],
  setup: () => {
    // main.ts: CronerProvider.create().scheduler({ maxConcurrency: 2 }).attach();
    timing = ManualSchedulerProvider.create().scheduler({ maxConcurrency: 2 }).attach();
  },
});
out('handed to the provider', [...timing.jobs.values()].map((j) => ({ id: j.id, pattern: j.pattern, timezone: j.timezone })));

const at = new Date('2026-11-25T08:00:00.420Z');
timing.tick('velo.fleet.RebalanceScheduler', at);
timing.tick('velo.fleet.RebalanceScheduler', at); // the same time again
await new Promise((resolve) => setTimeout(resolve, 50));
const { items } = await scheduler.history(RebalanceScheduler);
out('its runs', items.map((r) => ({ trigger: r.trigger, scheduledAt: r.scheduledAt, status: r.status, result: r.result })));
await app.stop();`,
      },
      {
        id: 'scheduler-providers',
        title: 'The providers in main.ts',
        intro: 'One of them per process; `.scheduler({ ... })` is the same on every provider.',
        kind: 'code',
        code: `import { CronerProvider } from '@leyyo/scheduler-croner';
// or: import { NodeCronProvider } from '@leyyo/scheduler-node-cron';

CronerProvider.create()
  .croner({ maxRuns: Infinity }) // croner's own options (CronOptions)
  .scheduler({ maxConcurrency: 4, shutdownWaitMs: 30_000 })
  .attach();

// NodeCronProvider.create().nodeCron({ ... }).scheduler({ ... }).attach();

@Scheduler({ pattern: '*/30 * * * * *' }) // six fields: every 30 seconds
export class StationPingScheduler extends BaseScheduler { ... }`,
        result:
          'The jobs are timed in the process from the start of the application; a pattern croner refuses stops the start with `leyyo.scheduler.invalid-pattern`.',
      },
    ],
    nest: '`ScheduleModule.forRoot()` and `@Cron(pattern, { timeZone })` on cron; an invalid pattern fails when the module starts, and the time a handler gets is the time of its call.',
  },
  {
    id: 'errors',
    level: 'beginner',
    principles: ['fail-fast'],
    label: 'Errors and progress',
    summary:
      '`ctx.addError(e, { ref })` adds the error of one item to the run and logs it with the run’s correlation id. What follows is the job’s `onError`: `stop` (the default) throws it, so the run ends `failed`; `continue` goes on and the run ends `partial`. An error thrown out of `run` always ends it `failed`, whatever `onError` says, and a job that does not write `run` fails with `leyyo.scheduler.run-not-written`. The record keeps errors short: `errorCount` and the first error (its class name, `ref` and message cut to 200 characters), the rest are in the logs under the record’s `correlationId`. `ctx.setProgress({ current, total?, key? })` only sets a value in memory, cheap enough for every step; with a store the last value is written with the heartbeat, never on every call, and it stays in the record, so a failed run shows where it stopped. `key` is the item being worked on (an id, a date, a file name), always a string; a percentage is never stored. The end of a run is logged with its duration and the shape of its result (its type, its number of keys, its size), never its values.',
    examples: [
      {
        id: 'scheduler-errors',
        title: 'The invoices of the rentals, with one card declined',
        intro:
          'The same work three ways: errors collected, the first error ending the run, an error thrown out of `run`.',
        kind: 'run',
        logs: false,
        code: `import { BadRequestError, defineNamespace, Fqn, ServiceUnavailableError } from '@leyyo/core';
import { BaseScheduler, Scheduler, type SchedulerContext } from '@leyyo/scheduler';
import { schedulerTesting } from '@leyyo/scheduler/testing';

const FQN = defineNamespace('velo.billing');

const rentals = ['R-1', 'R-2', 'R-3'];
const charge = (rental: string): void => {
  if (rental === 'R-2') throw new BadRequestError('The card was declined', { rental });
};
const invoice = (ctx: SchedulerContext): { sent: number } => {
  let sent = 0;
  for (const [index, rental] of rentals.entries()) {
    ctx.setProgress({ current: index + 1, total: rentals.length, key: rental });
    try {
      charge(rental);
      sent++;
    } catch (e) {
      ctx.addError(e, { ref: rental });
    }
  }
  return { sent };
};

@Fqn(FQN)
@Scheduler({ onError: 'continue' })
class InvoiceScheduler extends BaseScheduler<{ sent: number }> {
  override async run(ctx: SchedulerContext): Promise<{ sent: number }> {
    return invoice(ctx);
  }
}

@Fqn(FQN)
@Scheduler() // onError: 'stop'
class StrictInvoiceScheduler extends BaseScheduler<{ sent: number }> {
  override async run(ctx: SchedulerContext): Promise<{ sent: number }> {
    return invoice(ctx);
  }
}

@Fqn(FQN)
@Scheduler({ onError: 'continue' })
class PayoutScheduler extends BaseScheduler {
  override async run(): Promise<{ paid: number }> {
    throw new ServiceUnavailableError('The bank does not answer');
  }
}

for (const job of [InvoiceScheduler, StrictInvoiceScheduler, PayoutScheduler]) {
  const r = await schedulerTesting.run(job);
  out(r.job, { status: r.status, result: r.result, progress: r.progress, errorCount: r.errorCount, error: r.error });
}`,
      },
    ],
    nest: 'A `@Cron` method catches its own errors; nothing counts them, keeps the first one or tells a partial run from a failed one, and progress is a log line of your own.',
  },
  {
    id: 'control',
    level: 'beginner',
    label: 'Pausing, switching off and running by hand',
    summary:
      'The declaration of a job is its code; its control is apart from it and changes while the service runs. `scheduler.pause(Job, { reason, from?, until?, by? })` holds from `from` (at once without it) until `until` (until `resume` without it); `disable(Job, { reason?, by? })` / `enable(Job, { reason?, by? })` is the remote switch over the code’s `isEnabled`, and the code wins when it says `false`; `stopAll({ reason?, by? })` / `startAll({ reason?, by? })` switch every job of the process: the stop keeps its reason and its caller in the control, the start (like `enable`) in its change, and both log them (`jobs stopped`, `jobs started`), so the end of an incident is on record as well as its start. A scheduled or start run is then skipped and recorded so (`skipped` with the reason `disabled`, `stopped` or `paused`, checked in that order); a manual trigger is never skipped, since the call is explicit. `schedule(Job, { id, action, at, reason?, by? })` plans a change for a time, `deactivate` (a pause) or `activate` (its end), kept in the store and done before the first run at or after its time, on any pod; `unschedule(Job, id)` removes it. `state(Job)` gives the declaration, the control (`isPaused`, `isDisabled`, `isStopped`, the changes) and the newest run; `history(Job, { limit, offset })` the runs, newest first, as `{ items, pagination }`, with `limit` corrected to 1–100 (20 by default). `clear(runId)` turns a stuck run (`running` without a fresh heartbeat) into `abandoned` and refuses any other with `RunNotStuckError` (409). Without a store a control holds in this process until it restarts; with a store it is durable and every pod reads it before each run.',
    examples: [
      {
        id: 'scheduler-control',
        title: 'The daily report of the stations, paused, switched off and stopped',
        intro: 'Each tick is one evening of the pattern; the outcome is the record of that time.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Fqn } from '@leyyo/core';
import { BaseScheduler, Scheduler, scheduler } from '@leyyo/scheduler';
import { ManualSchedulerProvider } from '@leyyo/scheduler/testing';

const FQN = defineNamespace('velo.reports');

@Fqn(FQN)
@Scheduler({ pattern: '0 21 * * *', timezone: 'UTC' })
class DailyReportScheduler extends BaseScheduler<{ stations: number }> {
  override run(): Promise<{ stations: number }> {
    return Promise.resolve({ stations: 12 });
  }
}

const timing = ManualSchedulerProvider.create().attach();
scheduler.mount({ jobs: [DailyReportScheduler] });
await scheduler.start();

let day = 0;
const evening = async (): Promise<string> => {
  day++;
  const at = new Date(Date.UTC(2026, 10, day, 21));
  timing.tick('velo.reports.DailyReportScheduler', at);
  await new Promise((resolve) => setTimeout(resolve, 30));
  const { items } = await scheduler.history(DailyReportScheduler, { limit: 100 });
  const r = items.find((i) => i.scheduledAt.getTime() === at.getTime());
  return r?.skipReason === undefined ? String(r?.status) : r.status + ' (' + r.skipReason + ')';
};

const outcomes: Record<string, string> = { 'as declared': await evening() };
await scheduler.pause(DailyReportScheduler, { reason: 'stations under maintenance', by: 'ops' });
outcomes['paused'] = await evening();
await scheduler.resume(DailyReportScheduler);
await scheduler.disable(DailyReportScheduler, { reason: 'the report is wrong' });
outcomes['disabled'] = await evening();
await scheduler.enable(DailyReportScheduler, { reason: 'the report is fixed', by: 'ops' });
await scheduler.stopAll({ reason: 'incident', by: 'ops' });
outcomes['stopAll'] = await evening();
await scheduler.startAll({ reason: 'incident over', by: 'ops' });
await scheduler.schedule(DailyReportScheduler, { id: 'winter', action: 'deactivate', at: new Date('2026-11-01T00:00:00Z'), reason: 'winter break' });
outcomes['a deactivate due'] = await evening();
out('the evenings', outcomes);

const manual = await scheduler.trigger(DailyReportScheduler, { by: 'emma' }).finished;
out('a run by hand while paused', { trigger: manual.trigger, status: manual.status, triggeredBy: manual.triggeredBy });
const state = await scheduler.state(DailyReportScheduler);
out('the state', { isPaused: state.isPaused, pause: state.pause?.reason, isDisabled: state.isDisabled, isStopped: state.isStopped, changes: state.changes.length });
out('the history', (await scheduler.history(DailyReportScheduler, { limit: 2 })).pagination);
await scheduler.drain();`,
      },
    ],
    nest: 'The `SchedulerRegistry` stops and starts a `CronJob` of the cron library in the process; nothing is kept, nothing reaches the other pods, and a skipped time leaves no trace.',
  },
  {
    id: 'stores',
    level: 'expert',
    principles: ['single-source'],
    label: 'One run per time across pods: the stores',
    summary:
      'Without a store every pod runs every job and keeps its history in memory. A store makes a scheduled time run once across the pods: the run id of a scheduled run is a UUID v5 of the job and its time, the same on every pod, and the pod whose insert of that id comes first runs it; the others find it taken and do nothing (at most once). A start run (`shouldRunOnStart`) is claimed once per deploy, with the application’s version in place of the time; a manual run gets a UUID v7. With `canOverlap: false` (the default) the claim also looks for a `running` run of the job whose heartbeat is fresh, on any pod, and records the new one `skipped` (`overlap`). When the store cannot be reached at the claim, the run is `skipped` (`store-down`) and the error logged, so "once" is never broken. `sqlSchedulerStore(ref, { shouldCreateTables })` of `@leyyo/scheduler-sql` keeps `scheduler_runs` and `scheduler_controls` on a connection of `@leyyo/sql` (PostgreSQL and SQLite; another database stops the start with `leyyo.scheduler.sql.unsupported-database`); the claim is one `INSERT ... ON CONFLICT DO NOTHING` and a job that cannot overlap holds a lock row by the database’s clock, so of two pods with different run ids exactly one runs. Without `shouldCreateTables` a missing table or column stops the start (`leyyo.scheduler.sql.missing-tables`); the DDL is in the package’s README. `documentSchedulerStore(ref, { runs, controls, shouldCreateCollections })` of `@leyyo/scheduler-document` does the same on a store of `@leyyo/document` (Couchbase, MongoDB, ...): the claim is an `insert` of the run id, times are ISO strings, and its overlap check and insert are two steps, so two different times of one job claimed at the same moment may both run. A plug is given by name, DI token or the object itself, resolved at start, or by a function (`PlugFactory`) called at every use, for a connection made while the application runs (one per tenant). Without a hook that keeps the history, the store removes runs older than 30 days itself, at most once a day per process.',
    examples: [
      {
        id: 'scheduler-sql',
        title: 'The rebalancing on SQLite, one time twice and a time that overlaps',
        intro:
          'SQLite in memory here; in production the same line takes a PostgreSQL connection the pods share.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Fqn } from '@leyyo/core';
import { BaseScheduler, Scheduler, scheduler } from '@leyyo/scheduler';
import { ManualSchedulerProvider } from '@leyyo/scheduler/testing';
import { sqlSchedulerStore } from '@leyyo/scheduler-sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';

const FQN = defineNamespace('velo.fleet');

let finish: () => void = () => undefined;

@Fqn(FQN)
@Scheduler({ pattern: '*/2 * * * *' })
class RebalanceScheduler extends BaseScheduler<{ moved: number }> {
  override async run(): Promise<{ moved: number }> {
    await new Promise<void>((resolve) => { finish = resolve; }); // still moving bikes
    return { moved: 4 };
  }
}

const db = SqlSqlite.create('fleet').configure({ file: ':memory:' }).attach(); // main.ts: SqlPostgres
await db.connect();
const timing = ManualSchedulerProvider.create()
  .scheduler({ store: sqlSchedulerStore('fleet', { shouldCreateTables: true }) })
  .attach();
scheduler.mount({ jobs: [RebalanceScheduler] });
await scheduler.start();

const id = 'velo.fleet.RebalanceScheduler';
timing.tick(id, new Date('2026-11-25T08:00:00Z'));
timing.tick(id, new Date('2026-11-25T08:00:00Z')); // another pod with the same time
await new Promise((resolve) => setTimeout(resolve, 50));
timing.tick(id, new Date('2026-11-25T08:02:00Z')); // the first one still runs
await new Promise((resolve) => setTimeout(resolve, 50));
finish();
await new Promise((resolve) => setTimeout(resolve, 50));

const { rows } = await db.execute('SELECT scheduled_at, trigger_kind, status, skip_reason, result FROM scheduler_runs ORDER BY scheduled_at');
out('scheduler_runs', rows);
await scheduler.drain();`,
      },
      {
        id: 'scheduler-document',
        title: 'The same on Couchbase, and a store per tenant',
        intro: 'A name, a token, the object, or a function called at every use.',
        kind: 'code',
        code: `import { DOCUMENT_COUCHBASE_CONFIG, DocumentCouchbase } from '@leyyo/document-couchbase';
import { CronerProvider } from '@leyyo/scheduler-croner';
import { documentSchedulerStore } from '@leyyo/scheduler-document';
import { sqlSchedulerStore } from '@leyyo/scheduler-sql';

DocumentCouchbase.configure(DOCUMENT_COUCHBASE_CONFIG); // main, DOCUMENT_COUCHBASE_*

CronerProvider.create()
  .scheduler({ store: documentSchedulerStore('main', { shouldCreateCollections: true }) })
  .attach();

// a SQL connection per tenant, attached on demand: resolved at every use, prepared once each
sqlSchedulerStore(() => tenantDbName(), { shouldCreateTables: true });`,
        result:
          'The runs go to `scheduler_runs` and the controls to `scheduler_controls`, with the indexes `ix_scheduler_runs_job_started`, `ix_scheduler_runs_started` and `ix_scheduler_controls_kind_at`; a name with no connection behind it stops the start with `leyyo.scheduler.plug-not-found`.',
      },
    ],
    nest: '`@nestjs/schedule` runs every `@Cron` on every pod; one run per time needs a lock of your own (a Redis lock with a TTL, a library such as a distributed lock), and the history is a table you write.',
  },
  {
    id: 'limits',
    level: 'expert',
    principles: ['timeouts', 'graceful-degradation'],
    label: 'Timeouts, cancels, concurrency and fencing',
    summary:
      'A running JavaScript function cannot be cut from outside, so every stop is a signal the job listens to. At `timeoutMs` the scheduler aborts `ctx.signal` with a `RunTimeoutError`; `scheduler.cancel(runId, { reason?, by? })` aborts it with a `RunCancelledError` (a run of another process is `RunNotActiveError`, 409; an unknown one `RunNotFoundError`, 404). Until the job returns, the run keeps its place of `maxConcurrency`, its `running` record and its heartbeats, so no other run of the job starts beside a job that is still working; then it is recorded `timeout` or `cancelled` (with `cancelledBy`). A job that has not returned one heartbeat after the abort ignores its signal: its run is closed anyway, its place and its lock are freed, and an error is logged. `maxConcurrency` limits the runs of the process; a due run waits for a place, and the wait is logged. With a store, a running run holds its job under a lease: its heartbeat, and another pod takes the job over once that heartbeat is older than three beats. The running pod cannot tell that it lost the lease (the store’s write answers nothing about it), so the scheduler fences itself, as the queues and the brokers do: it keeps the time of the last heartbeat the store took for each run, and when none was taken for two beats (the store down, a write that hangs; one beat before a takeover, the safety margin), the run’s signal is aborted with `RunLeaseLostError` (503), a warning is logged and the run ends `failed`, written when the store takes writes again. A job that listens to its signal thus stops before another pod runs it too; one that ignores it is closed after one more beat, like a timeout. The final write of a run is tried again 5 times over about 30 seconds while its heartbeat keeps the record fresh. At shutdown (`drain`) timing stops, the running runs are aborted and waited for up to `shutdownWaitMs`; a run still going is recorded `interrupted`. A dry run (`isDryRun`) is passed only to a job with `canDryRun`; it is the job that writes nothing then, and any other job refuses it with `DryRunRefusedError` (400).',
    examples: [
      {
        id: 'scheduler-limits',
        title: 'An export that takes too long, and a recount cancelled from the panel',
        intro:
          'Both jobs wait for their signal; the reason it carries is the error that ended them.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Fqn } from '@leyyo/core';
import { BaseScheduler, DryRunRefusedError, Scheduler, scheduler, type SchedulerContext } from '@leyyo/scheduler';

const REPORTS = defineNamespace('velo.reports');
const FLEET = defineNamespace('velo.fleet');

const reasons: string[] = []; // what ctx.signal was aborted with
const untilAborted = (ctx: SchedulerContext): Promise<{ done: boolean }> =>
  new Promise((resolve) => {
    ctx.signal.addEventListener('abort', () => {
      reasons.push(ctx.job + ': ' + (ctx.signal.reason as Error).name);
      resolve({ done: false });
    });
  });

@Fqn(REPORTS)
@Scheduler({ timeoutMs: 50 })
class ExportScheduler extends BaseScheduler<{ done: boolean }> {
  override run(ctx: SchedulerContext): Promise<{ done: boolean }> {
    return untilAborted(ctx);
  }
}

@Fqn(FLEET)
@Scheduler()
class RecountScheduler extends BaseScheduler<{ done: boolean }> {
  override run(ctx: SchedulerContext): Promise<{ done: boolean }> {
    return untilAborted(ctx);
  }
}

const alive = setInterval(() => undefined, 1_000); // the scheduler's timers keep no process alive; a server does
const exported = await scheduler.trigger(ExportScheduler).finished;
out('the export', { status: exported.status, error: exported.error?.name });

const recount = scheduler.trigger(RecountScheduler, { by: 'emma' });
await new Promise((resolve) => setTimeout(resolve, 20));
await scheduler.cancel(recount.runId, { reason: 'wrong station', by: 'ops' });
const cancelled = await recount.finished;
out('the recount', { status: cancelled.status, triggeredBy: cancelled.triggeredBy, cancelledBy: cancelled.cancelledBy });

try {
  scheduler.trigger(RecountScheduler, { isDryRun: true });
} catch (e) {
  out('a dry run of a job without canDryRun', { name: (e as Error).name, isRefused: e instanceof DryRunRefusedError });
}
out('the reasons of the signals', reasons);
clearInterval(alive);`,
      },
    ],
    nest: 'A `@Cron` method that runs too long goes on; there is no timeout, no cancel and no wait at shutdown beyond `enableShutdownHooks` and the code you write in `onModuleDestroy`.',
  },
  {
    id: 'delivery',
    level: 'expert',
    principles: ['graceful-degradation'],
    label: 'At least once, resuming and missed times',
    summary:
      "By default a scheduled time runs at most once, every run starts from the beginning, and a time missed while no pod ran is skipped. Three options of `@Scheduler` change that, each only for a job that asks. `canResume: true`: a run gets in `ctx.previous` the last run of the job that did not finish (`failed`, `timeout`, `interrupted`, `abandoned`, `taken-over`) with its last progress, and goes on from its `key` as it decides; after a finished run there is none. The key is the job’s own, written with `setProgress`; a run of such a job that never writes one is warned about once. Without a store only the previous run of the same process is known. `delivery: 'at-least-once'`: on every beat each pod looks at the newest runs of its such jobs, and a `running` run whose heartbeat is older than three beats and that is not its own is claimed under a takeover id (a UUID v5 of the dead run’s id), so one pod wins; it records the old run `taken-over` and runs the job with the trigger `takeover`, the old run’s time and payload. Only for a job that may run twice; with `canResume` it goes on where the dead pod stopped. It needs a store the pods share (`isShared`), else the start fails with `leyyo.scheduler.at-least-once-without-store`. `misfirePolicy: 'run-once'`: at start, the latest time of the pattern after the newest planned run in the store (`lastScheduled`) runs once with the trigger `misfire`, under the id of that time’s scheduled run, so one pod runs it and a time that did run is not run again; a job with no planned runs has missed nothing. It needs a shared store with `lastScheduled` and a provider with `lastDue` (croner; node-cron looks back at most 31 days), else `leyyo.scheduler.run-once-without-store` or `run-once-not-supported`. `runDue(Job, scheduledAt)` runs a job as the scheduled run of a time and waits for its record (`undefined` when another process has the time): the way in for a trigger from outside, such as a Kubernetes CronJob.",
    examples: [
      {
        id: 'scheduler-resume',
        title: 'Invoices that go on where the mail server stopped them',
        intro: 'The first run fails at the third rental; the next one starts after the second.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Fqn, ServiceUnavailableError } from '@leyyo/core';
import { BaseScheduler, Scheduler, type SchedulerContext } from '@leyyo/scheduler';
import { schedulerTesting } from '@leyyo/scheduler/testing';

const FQN = defineNamespace('velo.billing');

const rentals = ['R-1', 'R-2', 'R-3', 'R-4'];
let isMailDown = true;

@Fqn(FQN)
@Scheduler({ pattern: '0 3 * * *', canResume: true })
class InvoiceMailScheduler extends BaseScheduler<{ resumedAfter: string | null; sent: string[] }> {
  override async run(ctx: SchedulerContext): Promise<{ resumedAfter: string | null; sent: string[] }> {
    const after = ctx.previous?.progress?.key; // the last rental of the run that did not finish
    const todo = after === undefined ? rentals : rentals.slice(rentals.indexOf(after) + 1);
    const sent: string[] = [];
    for (const rental of todo) {
      if (isMailDown && rental === 'R-3') throw new ServiceUnavailableError('The mail server is down');
      sent.push(rental);
      ctx.setProgress({ current: rentals.indexOf(rental) + 1, total: rentals.length, key: rental });
    }
    return { resumedAfter: after ?? null, sent };
  }
}

const first = await schedulerTesting.run(InvoiceMailScheduler);
out('the first run', { status: first.status, progress: first.progress, error: first.error?.name });
isMailDown = false;
const second = await schedulerTesting.run(InvoiceMailScheduler);
out('the next run', { status: second.status, result: second.result });
const third = await schedulerTesting.run(InvoiceMailScheduler);
out('after a finished run', third.result);`,
      },
      {
        id: 'scheduler-misfire',
        title: 'A night the service was down, run once at start',
        intro:
          'The store has the run of 23 November; the provider finds 24 November as the latest time missed since.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Fqn } from '@leyyo/core';
import { BaseScheduler, Scheduler, scheduler, type SchedulerContext } from '@leyyo/scheduler';
import { ManualSchedulerProvider } from '@leyyo/scheduler/testing';
import { sqlSchedulerStore } from '@leyyo/scheduler-sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';

const FQN = defineNamespace('velo.billing');

@Fqn(FQN)
@Scheduler({ pattern: '0 3 * * *', timezone: 'UTC', misfirePolicy: 'run-once' })
class SettlementScheduler extends BaseScheduler<{ day: string }> {
  override async run(ctx: SchedulerContext): Promise<{ day: string }> {
    return { day: ctx.scheduledAt.toISOString().slice(0, 10) };
  }
}

const db = SqlSqlite.create('billing').configure({ file: ':memory:' }).attach();
await db.connect();
const store = sqlSchedulerStore('billing', { shouldCreateTables: true });
await store.open();
const night = new Date('2026-11-23T03:00:00Z');
await store.update({
  job: 'velo.billing.SettlementScheduler', runId: 'run-of-23-november', trigger: 'schedule',
  scheduledAt: night, startedAt: night, finishedAt: night, durationMs: 0, pod: 'velo-billing-1',
  status: 'success', errorCount: 0, correlationId: 'run-of-23-november', isDryRun: false, timezone: 'UTC',
});

const timing = ManualSchedulerProvider.create().scheduler({ store }).attach();
timing.missed = new Date('2026-11-24T03:00:00Z'); // croner: the latest time of the pattern since
scheduler.mount({ jobs: [SettlementScheduler] });
await scheduler.start();
await new Promise((resolve) => setTimeout(resolve, 50));
timing.tick('velo.billing.SettlementScheduler', new Date('2026-11-24T03:00:00Z')); // the same time again
await new Promise((resolve) => setTimeout(resolve, 50));

const { items } = await scheduler.history(SettlementScheduler);
out('its runs', items.map((r) => ({ trigger: r.trigger, scheduledAt: r.scheduledAt, status: r.status, result: r.result })));
await scheduler.drain();`,
      },
    ],
    nest: 'Nothing of it: a pod that dies loses its run, a missed time is lost, and where to go on from is a table and a query of your own.',
  },
  {
    id: 'remote',
    level: 'expert',
    principles: ['least-privilege', 'secure-by-default'],
    label: 'The remote control: commands, the broker, HTTP',
    summary:
      'Every way in goes through one interface, `scheduler.commands` (`SchedulerCommands`): `trigger`, `pause`, `resume`, `enable`, `disable`, `schedule`, `unschedule`, `cancel`, `clear`, `stopAll`, `startAll`, `state`, `jobs`, with jobs named by their FQN and times as ISO strings (`InvalidTimeError`, `InvalidChangeError` for bad ones). A hook transport attached with `scheduler.hook(transport)` brings its command channels (`SCHEDULER_COMMAND_CHANNELS`: `scheduler.trigger-job`, `pause-job`, `resume-job`, `enable-job`, `disable-job`, `schedule-change`, `unschedule-change`, `cancel-run`, `clear-run`, `stop-all`, `start-all`), consumed from the start until the drain: a trigger and a clear `shared` (one pod of the service), every other command `broadcast` (every pod, so a control holds also with the store in memory and only the pod of a run cancels it). `brokerSchedulerCommands(ref)` of `@leyyo/scheduler-broker` takes the same channels as topics (`SCHEDULER_TOPICS`) of a broker of `@leyyo/broker`, as an extension. Both hand the data to `scheduler.runCommand(channel, data)`: a command may name its `service` and runs only where it is missing or equals the service’s own name; `stop-all`, `start-all` and `trigger-job` without it (`SCHEDULER_TARGETED_CHANNELS`) are dropped with a warning; a malformed one is dropped, and a job or a run this process does not have is skipped. With `HUB_VERIFY_KEY` (or `HUB_SIGNING_KEY`) of `@leyyo/core` set, only a command the central application signed runs; without a key whoever can write on the channels is trusted, and a trigger’s payload reaches the job unchecked (`P` is only a TypeScript type), so a job that takes one checks it. `httpSchedulerApi({ authorize })` of `@leyyo/scheduler-http` opens the endpoints of `SchedulerApi` under `/leyyo/scheduler/...` only when the setup asks for them; `POST .../stop-all` and `.../start-all` take an optional `reason`, as their channels take `{ reason?, by? }`. `authorize(call, ctx)` is required and runs before every route, the reading ones and the event stream too (`false` is 403). Who did a command over HTTP is the `sub` of the caller’s claims, never the body. Another service calls the endpoints with a `@Remote` class extending `SchedulerApi`.',
    examples: [
      {
        id: 'scheduler-remote',
        title: 'Commands of the central panel on a transport',
        intro:
          'A transport of the test stands for the HTTP or broker transport; the service is `rentals`.',
        kind: 'run',
        logs: false,
        code: `import { BadRequestError, defineNamespace, Fqn, type HookConsumeOptions, type HookTransport } from '@leyyo/core';
import { BaseScheduler, Scheduler, scheduler, SCHEDULER_COMMAND_CHANNELS, type SchedulerContext } from '@leyyo/scheduler';
import { ManualSchedulerProvider } from '@leyyo/scheduler/testing';

const FQN = defineNamespace('velo.fleet');

/** Keeps the handler of every channel the scheduler consumes; deliver() writes as the panel would. */
class PanelTransport implements HookTransport {
  readonly channels = new Map<string, { mode: string; handler: (data: unknown) => Promise<void> }>();
  send(): Promise<void> {
    return Promise.resolve();
  }
  request<R>(): Promise<R> {
    return Promise.reject(new BadRequestError('not used here'));
  }
  consume(channel: string, handler: (data: unknown) => Promise<void>, options?: HookConsumeOptions): Promise<() => Promise<void>> {
    this.channels.set(channel, { mode: options?.mode ?? 'shared', handler });
    return Promise.resolve(() => Promise.resolve());
  }
  deliver(channel: string, data: unknown): Promise<void> {
    return this.channels.get(channel)?.handler(data) ?? Promise.resolve();
  }
}

@Fqn(FQN)
@Scheduler({ pattern: '0 */2 * * *' })
class RebalanceScheduler extends BaseScheduler<{ moved: number; station: string }, { station?: string }> {
  override async run(ctx: SchedulerContext<{ station?: string }>): Promise<{ moved: number; station: string }> {
    return { moved: 4, station: ctx.payload?.station ?? 'all' };
  }
}

const panel = new PanelTransport();
ManualSchedulerProvider.create().attach();
scheduler.hook(panel);
scheduler.mount({ jobs: [RebalanceScheduler] });
await scheduler.start();
out('consumed', Object.fromEntries([...panel.channels].map(([channel, c]) => [channel, c.mode])));

const ch = SCHEDULER_COMMAND_CHANNELS;
const job = 'velo.fleet.RebalanceScheduler';
await panel.deliver(ch.pauseJob, { job, reason: 'bridge closed', by: 'panel' });
await panel.deliver(ch.stopAll, { reason: 'no service named' }); // dropped
await panel.deliver(ch.stopAll, { service: 'payments', reason: 'another service' }); // skipped
const state = await scheduler.state(RebalanceScheduler);
out('after a pause and two stop-alls', { isPaused: state.isPaused, pausedBy: state.pause?.by, isStopped: state.isStopped });

await panel.deliver(ch.triggerJob, { service: 'rentals', job, payload: { station: 'kadikoy' }, by: 'panel' });
await new Promise((resolve) => setTimeout(resolve, 30));
const [run] = (await scheduler.history(RebalanceScheduler)).items;
out('the trigger', { trigger: run?.trigger, triggeredBy: run?.triggeredBy, result: run?.result });
await scheduler.drain();`,
      },
      {
        id: 'scheduler-http',
        title: 'The endpoints for the panel, behind a check of the caller',
        intro: 'The in-memory server of the test kit stands for the real one.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Fqn } from '@leyyo/core';
import { HttpServerHost } from '@leyyo/server';
import { BaseScheduler, Scheduler, SchedulerHost } from '@leyyo/scheduler';
import { ManualSchedulerProvider } from '@leyyo/scheduler/testing';
import { httpSchedulerApi } from '@leyyo/scheduler-http';
import { testKit } from '@leyyo/test';

const FQN = defineNamespace('velo.reports');

@Fqn(FQN)
@Scheduler({ pattern: '0 21 * * *', description: 'The report of the stations' })
class DailyReportScheduler extends BaseScheduler<{ stations: number }> {
  override run(): Promise<{ stations: number }> {
    return Promise.resolve({ stations: 12 });
  }
}

const asked: string[] = [];
const api = httpSchedulerApi({
  // the real check reads the caller the security layer wrote into ctx
  authorize: (call) => {
    asked.push(call.action);
    return call.action !== 'stopAll';
  },
});
const app = await testKit.app({
  classes: [HttpServerHost, SchedulerHost, DailyReportScheduler, api.controller],
  setup: () => {
    ManualSchedulerProvider.create().scheduler({ extensions: [api] }).attach();
  },
});
const base = '/leyyo/scheduler';
const jobs = await app.inject({ method: 'GET', path: base + '/jobs' });
out('GET /jobs', { status: jobs.status, jobs: (jobs.body as { items: { job: string; pattern: string }[] }).items.map((j) => ({ job: j.job, pattern: j.pattern })) });
const triggered = await app.inject({ method: 'POST', path: base + '/jobs/velo.reports.DailyReportScheduler/trigger', body: {} });
out('POST .../trigger', { status: triggered.status, runId: typeof (triggered.body as { runId: unknown }).runId });
const stopped = await app.inject({ method: 'POST', path: base + '/stop-all', body: { reason: 'test' } });
out('POST /stop-all', { status: stopped.status, error: (stopped.body as { name?: string }).name });
const started = await app.inject({ method: 'POST', path: base + '/start-all', body: { reason: 'incident over' } }); // the reason goes to the log of the start
out('POST /start-all', { status: started.status });
out('authorize was asked for', asked);
await app.stop();`,
      },
      {
        id: 'scheduler-broker',
        title: 'Commands from a broker, and the endpoints in production',
        intro: 'Both are extensions of the setup: opened after the store, closed at the drain.',
        kind: 'code',
        code: `import { AUTH_SCHEME } from '@leyyo/core';
import { Remote } from '@leyyo/http';
import { CronerProvider } from '@leyyo/scheduler-croner';
import { brokerSchedulerCommands } from '@leyyo/scheduler-broker';
import { httpSchedulerApi, SchedulerApi } from '@leyyo/scheduler-http';
import { sqlSchedulerStore } from '@leyyo/scheduler-sql';

CronerProvider.create()
  .scheduler({
    store: sqlSchedulerStore('main'),
    extensions: [
      brokerSchedulerCommands('events'), // a broker of @leyyo/broker: name, token or object
      httpSchedulerApi({
        authorize: (call, ctx) => ctx.find(AUTH_SCHEME) === 'jwt',
        maxEventStreams: 100, // GET /leyyo/scheduler/events, per pod
      }),
    ],
  })
  .attach();

// another service, with @leyyo/http
@Remote({ baseUrl: () => rentalsUrl })
class RentalsSchedulerRemote extends SchedulerApi {}`,
        result:
          'The pods take `scheduler.trigger-job` and `scheduler.clear-run` in the group of the service and every other topic in a broadcast group; `GET /leyyo/scheduler/events` streams the newest run of each job, then every change, and a 101st stream is refused with 503 `EventStreamLimitError` and `Retry-After: 5`.',
      },
    ],
    nest: 'Endpoints of your own around `SchedulerRegistry`, guarded by your own guard, and nothing that reaches the other pods: a pause from one pod pauses that pod only.',
  },
  {
    id: 'hooks',
    level: 'expert',
    label: 'Hooks and events',
    summary:
      '`scheduler.hook(hookOrTransport, options?)` attaches what hears the scheduler; only the application attaches, several hooks may be, and nothing is built while none is. A `SchedulerHook` is an object with any of `announced` (at start: service, version, pod and a `JobDeclaration` of each job, so a central server keeps a registry and ignores an older version’s), `started`, `progressed` (on the heartbeat, only when the progress changed), `finished` (also for skipped, cancelled and abandoned runs), `beat` (every heartbeat: the pod and the ids of its running runs), `controlChanged` (a `JobControlAction`: paused, resumed, enabled, disabled, stopped, started, scheduled, unscheduled, applied, with the control after it, `by` and, for `started` and `enabled`, whose reason is not in the control, `reason`) and `drained` (the runs recorded `interrupted`). A call runs after the work it reports, unawaited: a failing hook is logged and changes nothing. A transport (`HookTransport` of `@leyyo/core`: the HTTP transport of `@leyyo/http`, the broker transport of `@leyyo/broker`, or one of your own) gets each event on `scheduler.{event}` in kebab-case (`scheduler.control-changed`) and brings its command channels. `{ keepsHistory: true }` tells that the receiver keeps the history: the store then no longer removes runs older than 30 days.',
    examples: [
      {
        id: 'scheduler-hooks',
        title: 'What a central panel hears of one service',
        intro: 'A hook object and a transport side by side, from the start to the drain.',
        kind: 'run',
        logs: false,
        code: `import { BadRequestError, defineNamespace, Fqn, type HookTransport } from '@leyyo/core';
import { BaseScheduler, Scheduler, scheduler } from '@leyyo/scheduler';
import { ManualSchedulerProvider } from '@leyyo/scheduler/testing';

const FQN = defineNamespace('velo.reports');

@Fqn(FQN)
@Scheduler({ pattern: '0 21 * * *', description: 'The report of the stations' })
class DailyReportScheduler extends BaseScheduler<{ stations: number }> {
  override run(): Promise<{ stations: number }> {
    return Promise.resolve({ stations: 12 });
  }
}

const heard: string[] = [];
scheduler.hook({
  announced: (e) => { heard.push('announced ' + e.service + ': ' + e.jobs.map((j) => j.job + ' ' + j.pattern).join(', ')); },
  started: (r) => { heard.push('started ' + r.trigger); },
  finished: (r) => { heard.push('finished ' + r.status); },
  controlChanged: (e) => { heard.push('controlChanged ' + e.action + ' by ' + String(e.by)); },
  drained: (e) => { heard.push('drained, interrupted: ' + e.interruptedRunIds.length); },
});
const channels: string[] = [];
const transport: HookTransport = {
  send: (channel) => { channels.push(channel); return Promise.resolve(); },
  request: () => Promise.reject(new BadRequestError('not used here')),
  consume: () => Promise.resolve(() => Promise.resolve()),
};
scheduler.hook(transport, { keepsHistory: true });

ManualSchedulerProvider.create().attach();
scheduler.mount({ jobs: [DailyReportScheduler] });
await scheduler.start();
await scheduler.trigger(DailyReportScheduler).finished;
await scheduler.pause(DailyReportScheduler, { reason: 'holiday', by: 'ops' });
await scheduler.drain();
await new Promise((resolve) => setTimeout(resolve, 20));
out('the hook', heard);
out('the transport', [...new Set(channels)]);`,
      },
    ],
    nest: 'Events of your own with `EventEmitter2` around each `@Cron` method; nothing tells a central server which jobs a service has.',
  },
  {
    id: 'kubernetes',
    level: 'expert',
    principles: ['12f-12'],
    label: 'Kubernetes CronJobs and the one job mode',
    summary:
      "`K8sCronJobProvider` of `@leyyo/scheduler-k8s` times nothing: each job with a pattern is a CronJob that starts the service’s image in the one job mode, so heavy jobs leave the API pods (which still take manual triggers and the remote control). Its `check` takes the schedule of Kubernetes only: five fields (lists, ranges, steps, `*`, `?`, month and day names) or a descriptor (`@daily`, `@hourly`, ...); seconds and a `TZ=` prefix are refused, the time zone is the CronJob’s `timeZone`. `jobs` lists what the CronJobs are made from (FQN, pattern, time zone), filled when the scheduler starts. The one job mode is the task `scheduler.run-job <job FQN> [<scheduled time>]` of `@leyyo/core`: the CronJob sets `LEYYO_TASK` and `LEYYO_TASK_ARGS`, the application starts without serving, the task (`runJobTask`) runs the job through `scheduler.runDue`, and the process exits. The run is the `schedule` run of its time: claimed in the store, so a time Kubernetes starts twice runs once, and skipped when the job is paused, disabled or stopped; only the store is opened, so the pod takes no commands. Without a time the run is the one of the minute the pod started, since a pod cannot read the time its CronJob scheduled. A run that ends `failed`, `timeout`, `interrupted` or `cancelled`, or is skipped because the store cannot be reached, fails the task with `RunFailedError`, so the Job is marked failed; at its `timeoutMs` the run is recorded `timeout` and the task fails at once, also when the job ignores its signal. `misfirePolicy: 'run-once'` is refused with this provider (`leyyo.scheduler.run-once-not-supported`): missed times are the CronJob’s `startingDeadlineSeconds`.",
    examples: [
      {
        id: 'scheduler-k8s',
        title: 'The nightly settlement as a CronJob',
        intro:
          'The task runs as Kubernetes would start it, twice for one time; a schedule with seconds is refused.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, DeveloperError, Fqn, provider } from '@leyyo/core';
import { BaseScheduler, Scheduler } from '@leyyo/scheduler';
import { K8sCronJobProvider, RunFailedError, runJobTask } from '@leyyo/scheduler-k8s';

const FQN = defineNamespace('velo.billing');

@Fqn(FQN)
@Scheduler({ pattern: '0 3 * * *', timezone: 'Europe/Istanbul' })
class SettlementScheduler extends BaseScheduler<{ settled: number }> {
  override run(): Promise<{ settled: number }> {
    return Promise.resolve({ settled: 38 });
  }
}

@Fqn(FQN)
@Scheduler({ pattern: '@daily' })
class ExportScheduler extends BaseScheduler {
  override run(): Promise<{ exported: number }> {
    return Promise.reject(new DeveloperError('velo.export.no-target'));
  }
}

K8sCronJobProvider.create().attach(); // main.ts, with .scheduler({ store: sqlSchedulerStore('main') })
try {
  provider.get(K8sCronJobProvider).check('*/30 * * * * *', 'UTC');
} catch (e) {
  out('a schedule with seconds', { code: (e as DeveloperError).code, problem: (e as DeveloperError).params['problem'] });
}

// LEYYO_TASK=scheduler.run-job LEYYO_TASK_ARGS='["velo.billing.SettlementScheduler","2026-11-25T00:00:00Z"]'
const first = await runJobTask.run(['velo.billing.SettlementScheduler', '2026-11-25T00:00:00Z']);
out('the run', { trigger: first?.trigger, scheduledAt: first?.scheduledAt, status: first?.status, result: first?.result });
out('the same time again', await runJobTask.run(['velo.billing.SettlementScheduler', '2026-11-25T00:00:00Z']));
try {
  await runJobTask.run(['velo.billing.ExportScheduler', '2026-11-25T00:00:00Z']);
} catch (e) {
  out('a failed run fails the task', { name: (e as Error).name, isRunFailed: e instanceof RunFailedError, status: (e as RunFailedError).params['status'] });
}`,
      },
      {
        id: 'scheduler-cronjob',
        title: 'The CronJob of a job',
        intro: 'Written by DevOps from `jobs` of the provider; the image is the service’s own.',
        kind: 'code',
        code: `apiVersion: batch/v1
kind: CronJob
metadata:
  name: rentals-settlement
spec:
  schedule: '0 3 * * *'
  timeZone: Europe/Istanbul
  concurrencyPolicy: Forbid
  startingDeadlineSeconds: 600
  jobTemplate:
    spec:
      backoffLimit: 0 # at most one run
      template:
        spec:
          restartPolicy: Never
          containers:
            - name: rentals
              image: velo/rentals:2.4.0
              env:
                - name: DEPLOY_ENV
                  value: production
                - name: LEYYO_TASK
                  value: scheduler.run-job
                - name: LEYYO_TASK_ARGS
                  value: '["velo.billing.SettlementScheduler"]'`,
        result:
          'The pod runs the job as the run of the minute it started, records it in the store and exits; `leyyo run scheduler.run-job velo.billing.SettlementScheduler 2026-11-25T00:00:00Z` does the same from a shell.',
      },
    ],
    nest: 'A second entry file of your own that bootstraps the application context, calls the method and exits; claiming the time and recording the run are yours.',
  },
  {
    id: 'production',
    level: 'expert',
    principles: ['12f-3', '12f-9'],
    label: 'Settings, the drain and metrics',
    summary:
      '`SchedulerConfig` (`leyyo.scheduler.SchedulerConfig`) reads the numbers of the setup from the environment and the config files: `SCHEDULER_MAX_CONCURRENCY`, `SCHEDULER_SHUTDOWN_WAIT_MS`, `SCHEDULER_CLOSE_TIMEOUT_MS`, `SCHEDULER_OPEN_TIMEOUT_MS` and `SCHEDULER_HEARTBEAT_MS`. What `.scheduler({ ... })` gives in code wins; they are read when the scheduler starts, so a change needs a restart, and a value that is not a positive integer (a time at most 2 147 483 647 ms; `0` allowed for the open timeout: no limit) fails the load with `ConfigLoadError`. The store opens with retries (`openRetry`, `DEFAULT_SCHEDULER_OPEN_RETRY`: 5 tries after the first, from 500 ms doubling up to 10 s), so a database that comes up a few seconds after the service does not fail the start; a failed opening is forgotten and the next call tries again. Each command channel and extension is waited for up to `openTimeoutMs` at start and `closeTimeoutMs` at the drain; one that takes longer is logged and left behind, never holding the runs or the readiness. `scheduler.drainBudgetMs` is the longest a drain may take (the larger of `shutdownWaitMs` and `closeTimeoutMs`, plus 30 s for the final writes; 60 s with the defaults); `SchedulerHost` tells it to `drainNeeds` of `@leyyo/core`, and the shutdown of `@leyyo/app-infra` warns at start when `INFRA_FORCE_EXIT_AFTER_MS` is shorter. The scheduler adds no health check of its own. `schedulerMetrics` counts `scheduler_runs_total{job, status}` (every final status, skipped and cleared runs too) and measures `scheduler_run_duration_seconds{job}` and `scheduler_run_errors_total{job, name}` for executed runs, through `metricFactory` of `@leyyo/core`: they show on the metrics endpoint once `@leyyo/app-infra` is imported. Each run writes its call fields into its `cron` context, `cronCall` (`job`, `runId`, `attempt`, `scheduledAt`), never propagated. A process that imports the package without a job and without a provider (to read `SCHEDULER_COMMAND_CHANNELS` or the command types) starts nothing: no store, no timer, no event (`scheduler.isConfigured`).',
    examples: [
      {
        id: 'scheduler-production',
        title: 'What the platform sees of the invoices',
        intro: 'The recorder of the core’s test tool stands for `@leyyo/app-infra`.',
        kind: 'run',
        logs: false,
        code: `import { BadRequestError, defineNamespace, Fqn } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';
import { BaseScheduler, cronCall, Scheduler, scheduler, type SchedulerContext } from '@leyyo/scheduler';

const FQN = defineNamespace('velo.billing');

@Fqn(FQN)
@Scheduler({ onError: 'continue' })
class InvoiceScheduler extends BaseScheduler<{ sent: number; job: string; attempt: number }> {
  override async run(ctx: SchedulerContext): Promise<{ sent: number; job: string; attempt: number }> {
    ctx.addError(new BadRequestError('The card was declined'), { ref: 'R-2' });
    return { sent: 2, job: String(cronCall.job), attempt: Number(cronCall.attempt) };
  }
}

const infra = testTool.infra().plug(); // stands for @leyyo/app-infra
const record = await scheduler.trigger(InvoiceScheduler).finished;
out('the run', { status: record.status, result: record.result });
const metrics = Object.fromEntries(
  ['scheduler_runs_total', 'scheduler_run_duration_seconds', 'scheduler_run_errors_total'].map((name) => [
    name,
    infra.metrics.get(name)?.calls.map((c) => ({ op: c.op, labels: c.labels })),
  ]),
);
out('the metrics', metrics);
out('the drain budget, ms', scheduler.drainBudgetMs);`,
      },
    ],
    nest: 'Settings, retries, metrics and the shutdown wait are code of your own around `@nestjs/schedule`; `enableShutdownHooks` stops the timers, not the runs.',
  },
  {
    id: 'own-provider',
    level: 'guru',
    principles: ['solid-o', 'solid-l'],
    label: 'A timing provider of your own',
    summary:
      "A timing library becomes a provider by extending `SchedulerProvider` (its area is `scheduler`, one per process) with `check(pattern, timezone)` (throws `DeveloperError` `leyyo.scheduler.invalid-pattern`), `addJob(job)` (a `SchedulerProviderJob`: `id`, `pattern`, `timezone`, `due(scheduledAt)`), `start()`, `stop()` and `native`, and optionally `lastDue(pattern, timezone, after, before)` for `misfirePolicy: 'run-once'`. Its setup is a `SchedulerSetup` (a subclass adds the library’s own method, as `CronerSetup.croner` does) made by a static `create(name?)`; the constructor passes `options.scheduler` to the base, which checks the numbers (`leyyo.scheduler.invalid-options`) and holds `store`, `extensions`, `maxConcurrency`, `shutdownWaitMs`, `closeTimeoutMs`, `openTimeoutMs`, `heartbeatMs` and `openRetry`. A provider only says that a job is due, with the time of the pattern, never of the call: the claim, the overlap check, the limits, the context and the record are the scheduler’s. `schedulerSuite(file, create)` of `@leyyo/scheduler/testing/suite` is the behaviour every provider passes (whole seconds, nothing after `stop`, an invalid pattern, the options, `lastDue`); packages written outside Leyyo are named `leyyo-scheduler-<tech>`.",
    examples: [
      {
        id: 'scheduler-own-provider',
        title: 'A provider for a timing service of the platform',
        intro:
          'It takes descriptors only, and the platform calls `fire` with the planned time; here the test calls it.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, DeveloperError, Fqn, provider, type ProviderFactory } from '@leyyo/core';
import { BaseScheduler, Scheduler, scheduler, SchedulerProvider, SchedulerSetup, type SchedulerProviderJob, type SchedulerSetupOptions } from '@leyyo/scheduler';

const FQN = defineNamespace('velo.reports');

class PlatformTimerProvider extends SchedulerProvider<undefined> {
  readonly native = undefined;
  private readonly _jobs = new Map<string, SchedulerProviderJob>();

  static create(name?: string): SchedulerSetup<PlatformTimerProvider> {
    const factory: ProviderFactory<PlatformTimerProvider, SchedulerSetupOptions> = (o, n) => new PlatformTimerProvider(n, o);
    return new SchedulerSetup(name, factory);
  }

  protected constructor(name: string | undefined, options: Readonly<SchedulerSetupOptions>) {
    super('platform-timer', name, options.scheduler);
  }

  check(pattern: string): void {
    if (!['@hourly', '@daily'].includes(pattern)) {
      throw new DeveloperError('leyyo.scheduler.invalid-pattern', 'The platform timer takes @hourly or @daily', { pattern });
    }
  }
  addJob(job: SchedulerProviderJob): void {
    this._jobs.set(job.id, job);
  }
  start(): void {}
  stop(): void {
    this._jobs.clear();
  }
  /** What the platform calls, with the time it planned. */
  fire(id: string, plannedAt: Date): void {
    this._jobs.get(id)?.due(plannedAt);
  }
}

@Fqn(FQN)
@Scheduler({ pattern: '@hourly' })
class HourlyUsageScheduler extends BaseScheduler<{ rides: number }> {
  override run(): Promise<{ rides: number }> {
    return Promise.resolve({ rides: 214 });
  }
}

const timer = PlatformTimerProvider.create().scheduler({ heartbeatMs: 5_000 }).attach();
out('the provider', { area: timer.area, tech: timer.tech, heartbeatMs: timer.heartbeatMs, isTheAreaProvider: provider.get(PlatformTimerProvider) === timer });
scheduler.mount({ jobs: [HourlyUsageScheduler] });
await scheduler.start();
timer.fire('velo.reports.HourlyUsageScheduler', new Date('2026-11-25T10:00:00Z'));
await new Promise((resolve) => setTimeout(resolve, 30));
const [run] = (await scheduler.history(HourlyUsageScheduler)).items;
out('its run', { trigger: run?.trigger, scheduledAt: run?.scheduledAt, status: run?.status, result: run?.result });
await scheduler.drain();`,
      },
      {
        id: 'scheduler-provider-suite',
        title: 'The shared suite in the provider’s tests',
        intro: 'A Vitest file of the provider’s package.',
        kind: 'code',
        code: `import { schedulerSuite } from '@leyyo/scheduler/testing/suite';
import { PlatformTimerProvider } from '../src/platform-timer.ts';

schedulerSuite(1, (options) => PlatformTimerProvider.create().scheduler(options).attach());`,
        result:
          'The tests of the suite run against the provider: due at whole seconds, nothing due after `stop`, an invalid pattern a `DeveloperError`, the Leyyo options reaching it, and the latest time of a pattern when it has `lastDue`.',
      },
    ],
    nest: '`@nestjs/schedule` wraps the cron library and has no contract for another timing source; a platform timer calls an endpoint of your own.',
  },
  {
    id: 'own-store',
    level: 'guru',
    principles: ['solid-d'],
    label: 'A store and a plug of your own',
    summary:
      "Another database becomes a store by implementing `SchedulerStore`: `name`, `isShared` (whether the pods share it; `at-least-once` needs it, and a store that leaves it out is taken as shared), `open()`, `claim(record, options)` answering a `ClaimOutcome` (`claimed`, `taken`, or `overlap` with the record written `skipped`), atomic also across run ids for a job that cannot overlap, `update(record)` (an ended record never goes back to `running`), `findRun`, `listRuns(job, page)` (newest first, a `RunPage`), `findControl`, `setControl`, `purge(before)`, and optionally `claimChange(claim)` (a due timed change applied once) and `lastScheduled(job)` (for `misfirePolicy: 'run-once'`). `memorySchedulerStore()` is the default, one process, lost on restart. `storedControlCodec.fromStored(parts)` turns the JSON parts of a control (times as ISO strings, `StoredControlParts`) back into a `JobControl`. `schedulerStoreSuite(file, create)` of `@leyyo/scheduler/testing/suite` is the behaviour every store passes. A plug package resolves what it is given with `plugs.resolve(ref, kind)`, where a `PlugKind` says how its pool finds an object by name (`find`) and how to recognise one (`is`); `plugs.isFactory(ref, kind)` tells a function to be called at every use. A name with nothing behind it is `leyyo.scheduler.plug-not-found`, an object or token of another kind `leyyo.scheduler.plug-wrong-kind`.",
    examples: [
      {
        id: 'scheduler-own-store',
        title: 'A store that counts its claims, and a plug resolved four ways',
        intro: 'The store wraps the memory store; the plug kind is a pool of Velo’s own.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Fqn } from '@leyyo/core';
import { BaseScheduler, memorySchedulerStore, plugs, Scheduler, scheduler, storedControlCodec, type ClaimOutcome, type PlugKind, type SchedulerStore } from '@leyyo/scheduler';
import { ManualSchedulerProvider } from '@leyyo/scheduler/testing';

const FQN = defineNamespace('velo.fleet');

const outcomes: ClaimOutcome[] = [];
const memory = memorySchedulerStore();
const counting: SchedulerStore = {
  ...memory,
  name: 'counting',
  open: () => memory.open(),
  claim: async (record, options) => {
    const outcome = await memory.claim(record, options);
    outcomes.push(outcome);
    return outcome;
  },
  update: (r) => memory.update(r),
  findRun: (id) => memory.findRun(id),
  listRuns: (job, page) => memory.listRuns(job, page),
  findControl: (job) => memory.findControl(job),
  setControl: (job, control) => memory.setControl(job, control),
  purge: (before) => memory.purge(before),
};

@Fqn(FQN)
@Scheduler({ pattern: '*/2 * * * *' })
class RebalanceScheduler extends BaseScheduler<{ moved: number }> {
  override run(): Promise<{ moved: number }> {
    return Promise.resolve({ moved: 4 });
  }
}

const timing = ManualSchedulerProvider.create().scheduler({ store: counting }).attach();
scheduler.mount({ jobs: [RebalanceScheduler] });
await scheduler.start();
timing.tick('velo.fleet.RebalanceScheduler', new Date('2026-11-25T08:00:00Z'));
timing.tick('velo.fleet.RebalanceScheduler', new Date('2026-11-25T08:00:00Z'));
await new Promise((resolve) => setTimeout(resolve, 30));
out('the claims', outcomes);
await scheduler.drain();

out('a stored control', storedControlCodec.fromStored({ pause: { reason: 'winter', at: '2026-11-25T08:00:00.000Z', until: '2027-03-01T00:00:00.000Z' } }));

class Ledger {
  constructor(readonly name: string) {}
}
const ledgers = new Map([['main', new Ledger('main')]]);
const ledgerKind: PlugKind<Ledger> = { kind: 'ledger', find: (name) => ledgers.get(name), is: (value): value is Ledger => value instanceof Ledger };
const given = ledgers.get('main');
out('resolved', {
  byName: plugs.resolve('main', ledgerKind).name,
  byObject: given === undefined ? '' : plugs.resolve(given, ledgerKind).name,
  byFunction: plugs.resolve(() => 'main', ledgerKind).name,
  isFactory: plugs.isFactory(() => 'main', ledgerKind),
});
const notALedger = { name: 'main' }; // the shape of a ledger, not one
for (const ref of ['archive', notALedger]) {
  try {
    plugs.resolve(ref, ledgerKind);
  } catch (e) {
    out('refused', (e as { code: string }).code);
  }
}`,
      },
      {
        id: 'scheduler-store-suite',
        title: 'The shared suite in the store’s tests',
        intro: 'A new, opened and empty store for each test.',
        kind: 'code',
        code: `import { schedulerStoreSuite } from '@leyyo/scheduler/testing/suite';
import { redisSchedulerStore } from '../src/redis-store.ts';

schedulerStoreSuite(1, async () => {
  const store = redisSchedulerStore(await freshDatabase());
  await store.open();
  return store;
});`,
        result:
          'The suite checks the first claim of an id winning, overlaps and stale heartbeats, every field of a record kept, newest-first pages, controls with their switches and timed changes, the purge, `lastScheduled` and `claimChange` when the store has them, three claims at once giving one, and a late heartbeat never reopening an ended run.',
      },
    ],
    nest: 'No contract: each project writes its own lock and history table and the code that ties them to `@Cron`.',
  },
  {
    id: 'extensions',
    level: 'guru',
    label: 'An extension of your own',
    summary:
      'Whatever works with the scheduler from outside and lives as long as it does is a `SchedulerExtension`, given in `.scheduler({ extensions: [...] })`: `name` (for the logs), `open()` (called once when the scheduler opens, after the store, and waited for up to `openTimeoutMs`; one that fails within it fails the opening, one that takes longer is logged and the start goes on) and optionally `close()` (at the drain, after the runs are aborted and while they end, within `closeTimeoutMs`). An extension never opens twice at once, and a failed opening closes the extensions it opened, so the next call tries again. The broker commands and the HTTP endpoints are extensions; one of your own calls `scheduler.commands` for what it is asked, or `scheduler.runCommand(channel, data)` for data in the form of the command channels, which checks the signature, the target service and the data the same way on every path. A run triggered over HTTP takes the request’s `Correlation-Id`, so the click and the job’s last log line share one id; `scheduler.trigger(Job, { correlationId })` does the same for an extension of your own.',
    examples: [
      {
        id: 'scheduler-extension',
        title: 'Commands from the operations chat',
        intro: 'The chat client is a stand-in; the extension turns its messages into commands.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Fqn } from '@leyyo/core';
import { BaseScheduler, Scheduler, scheduler, type SchedulerExtension } from '@leyyo/scheduler';
import { ManualSchedulerProvider } from '@leyyo/scheduler/testing';

const FQN = defineNamespace('velo.reports');

/** A stand-in of the chat client: listen() gives every message to the handler until stopped. */
const chat = {
  handler: undefined as ((text: string, author: string) => Promise<void>) | undefined,
  listen(handler: (text: string, author: string) => Promise<void>): void { this.handler = handler; },
  stop(): void { this.handler = undefined; },
};

class ChatCommands implements SchedulerExtension {
  readonly name = 'chat-commands';
  readonly seen: string[] = [];
  open(): Promise<void> {
    this.seen.push('open');
    chat.listen(async (text, author) => {
      const [verb, job] = text.split(' ');
      if (verb === '/pause' && job !== undefined) await scheduler.commands.pause(job, { reason: 'from the chat', by: author });
      if (verb === '/run' && job !== undefined) await scheduler.commands.trigger(job, { by: author });
    });
    return Promise.resolve();
  }
  close(): Promise<void> {
    this.seen.push('close');
    chat.stop();
    return Promise.resolve();
  }
}

@Fqn(FQN)
@Scheduler({ pattern: '0 21 * * *' })
class DailyReportScheduler extends BaseScheduler<{ stations: number }> {
  override run(): Promise<{ stations: number }> {
    return Promise.resolve({ stations: 12 });
  }
}

const commands = new ChatCommands();
ManualSchedulerProvider.create().scheduler({ extensions: [commands] }).attach();
scheduler.mount({ jobs: [DailyReportScheduler] });
await scheduler.start();
await chat.handler?.('/pause velo.reports.DailyReportScheduler', 'emma');
await chat.handler?.('/run velo.reports.DailyReportScheduler', 'emma');
await new Promise((resolve) => setTimeout(resolve, 30));
const state = await scheduler.commands.state('velo.reports.DailyReportScheduler');
out('the job', { isPaused: state.isPaused, pausedBy: state.pause?.by, last: { trigger: state.last?.trigger, triggeredBy: state.last?.triggeredBy, status: state.last?.status } });
await scheduler.drain();
out('the extension', commands.seen);`,
      },
    ],
    nest: 'A provider of your own with `onModuleInit` / `onModuleDestroy` calling the `SchedulerRegistry`; nothing bounds its start or its stop.',
  },
];

/** The options of `@Scheduler`, with their defaults. */
export const SCHEDULER_JOB_OPTIONS: readonly { option: string; does: string }[] = [
  {
    option: 'pattern',
    does: 'the cron pattern, or a function read at start after the config is loaded; without one the job runs only on start or by hand',
  },
  {
    option: 'timezone',
    does: 'the IANA time zone of the pattern; `TZ` of `CommonConfig`, else UTC',
  },
  {
    option: 'shouldRunOnStart',
    does: '`false`; runs once when the application is ready: once per deploy with a shared store, once per process without',
  },
  {
    option: 'isEnabled',
    does: '`true`; the code’s switch, a function for one per environment; a remote `enable` never overrides `false`',
  },
  {
    option: 'canOverlap',
    does: '`false`; a run due while the previous one goes on (on any pod, with a store) is skipped (`overlap`)',
  },
  {
    option: 'timeoutMs',
    does: 'none; `ctx.signal` is aborted when it passes and the run ends `timeout` (at most 2 147 483 647)',
  },
  {
    option: 'onError',
    does: '`stop`; what `ctx.addError` does: end the run `failed`, or `continue` and end `partial`',
  },
  {
    option: 'misfirePolicy',
    does: '`skip`; `run-once` runs the latest missed time once at start (a shared store and `lastDue` needed)',
  },
  {
    option: 'delivery',
    does: '`at-most-once`; `at-least-once` takes over the run of a dead pod (an idempotent job, a shared store)',
  },
  {
    option: 'canResume',
    does: '`false`; a run gets the previous unfinished run with its last progress in `ctx.previous`',
  },
  {
    option: 'canDryRun',
    does: '`false`; the job honours `ctx.isDryRun`, else a dry run is refused',
  },
  { option: 'description', does: 'for people only: logs, reports, the panel' },
];

/** The options of `.scheduler({ ... })`, the same on every timing provider. */
export const SCHEDULER_SETUP_OPTIONS: readonly { option: string; does: string }[] = [
  {
    option: 'store',
    does: 'a `SchedulerStore`: `sqlSchedulerStore(ref)`, `documentSchedulerStore(ref)`; in memory by default',
  },
  {
    option: 'extensions',
    does: '`SchedulerExtension`s: `brokerSchedulerCommands(ref)`, `httpSchedulerApi({ authorize })`',
  },
  { option: 'maxConcurrency', does: 'the most runs of the process at once; no limit by default' },
  {
    option: 'shutdownWaitMs',
    does: 'how long a drain waits for the running runs; 30 000, then they are `interrupted`',
  },
  {
    option: 'closeTimeoutMs',
    does: 'how long a drain waits for each command channel and extension; 10 000',
  },
  {
    option: 'openTimeoutMs',
    does: 'how long the start waits for each command channel and extension; 30 000, `0` for no limit',
  },
  {
    option: 'heartbeatMs',
    does: 'how often a running run writes its heartbeat and progress; 10 000; stuck after three missed',
  },
  {
    option: 'openRetry',
    does: 'how opening the store is tried again (`RetryOptions` of `@leyyo/util-retry`); `DEFAULT_SCHEDULER_OPEN_RETRY`',
  },
];

/** The members of `scheduler`, the engine of the process. */
export const SCHEDULER_MEMBERS: readonly { member: string; does: string }[] = [
  {
    member: 'trigger(Job, { payload, isDryRun, by, correlationId })',
    does: 'runs a job now: `{ runId, finished }`; `JobNotFoundError`, `DryRunRefusedError`, 503 while draining',
  },
  {
    member: 'runDue(Job, scheduledAt)',
    does: 'runs a job as the scheduled run of a time and waits; `undefined` when another process has it',
  },
  {
    member: 'pause(Job, { reason, from?, until?, by? }), resume(Job)',
    does: 'skips its scheduled and start runs, or ends the pause',
  },
  {
    member: 'disable(Job, { reason?, by? }), enable(Job, { reason?, by? })',
    does: 'the remote switch over `isEnabled` (the code wins)',
  },
  {
    member: 'schedule(Job, change), unschedule(Job, id)',
    does: 'a pause (`deactivate`) or its end (`activate`) at a time, kept in the store',
  },
  {
    member: 'stopAll({ reason?, by? }), startAll({ reason?, by? })',
    does: 'skips the runs of every job (`stopped`), or ends it; the reason is logged and kept (in `stopped`, or in the `started` change)',
  },
  {
    member: 'cancel(runId, { reason?, by? })',
    does: 'aborts the run’s signal; it ends `cancelled` when its job returns',
  },
  { member: 'clear(runId)', does: 'a stuck run becomes `abandoned`; `RunNotStuckError` otherwise' },
  {
    member: 'state(Job), history(Job, { limit, offset })',
    does: 'the declaration, control and newest run; the runs, newest first, `{ items, pagination }`',
  },
  {
    member: 'commands, runCommand(channel, data)',
    does: '`SchedulerCommands` (jobs by FQN, ISO times); the data of a command channel, checked',
  },
  { member: 'hook(hookOrTransport, options?)', does: 'attaches a `SchedulerHook` or a transport' },
  {
    member: 'mount(), start(), drain()',
    does: 'what `SchedulerHost` calls on ready and at shutdown; `jobs`, `isConfigured`, `drainBudgetMs`',
  },
];
