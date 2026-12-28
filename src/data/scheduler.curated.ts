/**
 * The scheduler page (`/scheduler/`): `@leyyo/scheduler` and the workspaces of leyyo/scheduler-mono
 * (croner, node-cron, k8s, records, broker, http). A job and its run, the timing providers,
 * errors and progress, the remote control; one run per time across pods, limits, at least once,
 * resuming and missed times, commands from outside, hooks, Kubernetes CronJobs, settings and
 * metrics; the records store; a timing provider, a store and an extension of your own. The examples run in memory:
 * `ManualSchedulerProvider` of `@leyyo/scheduler/testing` (a timing provider that a test drives
 * with `tick`), the memory store, and the records store on `MemoryRecordStore` of
 * `@leyyo/record/testing`, which stands for the PostgreSQL or MongoDB a service runs. Each runs in a process
 * of its own (`node commands/examples.cjs scheduler`, `isolate`); their outputs go into
 * `scheduler.generated.json`, without ids, times and durations.
 *
 * The page draws the examples `natural` (`src/components/natural.ts`): each `out('label', expr);`
 * is shown as `console.log(expr);`, so an example reads as an application's code, one scenario
 * each; lines of the test harness end with `// hide`. Edge cases and misuse errors are told in
 * the summary.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const SCHEDULER_SECTIONS: readonly PiiSink[] = [
  {
    id: 'jobs',
    level: 'build',
    principles: ['convention-over-configuration'],
    label: 'A job and its run',
    summary:
      'A job is a class with `@Scheduler({ ... })` that extends `BaseScheduler<R, P>` and writes `run(ctx)`: `R` is what a run returns (a `SchedulerResult`, a plain object kept in the record), `P` the payload of a manual trigger. The class is injectable without `@Injectable` and is known by its FQN (its `@Fqn`, else the class name); two jobs with one identity are refused, at the latest at start (`leyyo.scheduler.duplicate-job`). That identity is the job’s name in the store, in the commands of the panel and in a CronJob’s arguments (`velo.fleet.BatteryCheckScheduler`), so renaming the class or its namespace renames the job, and its earlier runs and controls stay under the old name. A job class an application overrides (`@Overrider` of `@leyyo/core`, on the overrider page) is one job: it is mounted and run once, as the overrider, also when a list given by hand (`scheduler.mount({ jobs })`) names both classes or the job is triggered by either class, and it keeps the name of the class it overrides, so its runs, pauses and triggers are still found (since 2.0.42; before, a hand-written list naming both mounted the job twice, and it ran twice at each time). `run` gets a `SchedulerContext`: `job`, `runId`, `trigger` (`schedule`, `start`, `manual`, `takeover`, `misfire`), `scheduledAt` (the time of the pattern, UTC) and `startedAt`, `payload`, `isDryRun`, `signal` (aborted at the timeout, at shutdown and by a cancel; a long loop checks it), `setProgress`, `addError`, `errors` and `previous`. Each run is a call of its own in a `cron` context, with the run id as its correlation id, except a run asked for by a call: the `trigger-job` command (`scheduler.commands.trigger`, also over the HTTP routes) keeps the correlation id of that call, so the call and the run’s log lines share it, and `trigger(Job, { correlationId })` takes the one given. A run ends in a `RunRecord`: its status, result, last progress, `errorCount` and first error, the pod, the times. `scheduler.trigger(Job, { payload, isDryRun, by, correlationId })` runs a job now and gives `{ runId, finished }`; `schedulerTesting.run(Job)` of `@leyyo/scheduler/testing` is the same for a test, and waits for the record. A job without a pattern runs only when triggered or, with `shouldRunOnStart`, once when the application is ready. Why a run has an id, a record and a result, when a cron function would be shorter: the question after a night job is always “did it run, on which pod, how far did it get, what did it find?”, and a function that returns nothing leaves only log lines to answer it.',
    examples: [
      {
        id: 'scheduler-job',
        title: 'Find the bikes with a low battery, every fifteen minutes',
        intro:
          'The vans that swap batteries used to drive a fixed route, and riders still found empty bikes. Now a job checks the fleet every fifteen minutes and lists the bikes under 20 %. Each bike is a step of the progress, so a run that stops halfway shows where. Here the run is started by hand, as from the panel, and its record is what the panel shows.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Fqn } from '@leyyo/core';
import { BaseScheduler, Scheduler, scheduler, type SchedulerContext } from '@leyyo/scheduler';
import { schedulers } from '@leyyo/scheduler'; // hide
schedulers.attachMemory('main', { memory: { reason: 'an example' } }); // hide

const FQN = defineNamespace('velo.fleet');

const bikes = [
  { frameNo: 'VX-1042', batteryPercent: 81 },
  { frameNo: 'VX-1043', batteryPercent: 12 },
  { frameNo: 'VX-1044', batteryPercent: 64 },
];

// src/fleet/battery-check.scheduler.ts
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
    return { checked: bikes.length, low }; // kept in the run's record
  }
}

const run = await scheduler.trigger(BatteryCheckScheduler, { by: 'emma' }).finished;
out('run', { job: run.job, trigger: run.trigger, status: run.status, result: run.result, progress: run.progress });`,
      },
    ],
    nest: 'A method with `@Cron(...)` of `@nestjs/schedule` in a provider: it returns nothing that is kept, has no run id, no progress and no record, and is triggered by hand by calling the method yourself.',
  },
  {
    id: 'timing',
    level: 'build',
    principles: ['fail-fast', 'inversion-of-control'],
    label: 'When a job runs: patterns, time zones, providers',
    summary:
      'A timing provider says when a job is due, nothing more: `CronerProvider` of `@leyyo/scheduler-croner` or `NodeCronProvider` of `@leyyo/scheduler-node-cron` time the jobs in the process (patterns of 5 fields, or 6 with seconds), `K8sCronJobProvider` of `@leyyo/scheduler-k8s` leaves the timing to Kubernetes. One provider per process, set up once in `main.ts`: `Provider.create().scheduler({ ... }).attach()`, with the library’s own options in `.croner({ ... })` or `.nodeCron({ ... })`. `SchedulerHost` puts the scheduler into the lifecycle: when the application is ready it mounts the `@Scheduler` classes of the application it runs in (those its container sees, never every job of the process; their instances, lazy jobs’ included, come from that container), checks them and hands the ones with a pattern to the provider; when it stops, it drains. An application that lists its own `classes` (a test’s `testKit.app({ classes })` too) lists its jobs there: a job that is only imported is no longer timed; one on the global container sees every job it imported. By hand, `scheduler.mount({ jobs })` mounts the given classes, `scheduler.mount({ container })` the jobs of that container, `scheduler.mount()` those of the global one. Every mistake fails at start with a `DeveloperError`, never at the first run: a pattern the provider refuses (`leyyo.scheduler.invalid-pattern`), an unknown time zone (`invalid-timezone`), a job with a pattern and no provider (`no-provider`), a class that is no job (`not-a-job`). The time zone is the job’s `timezone`, else `TZ` of `CommonConfig` of `@leyyo/core`, else UTC. The provider gives the time of the pattern, never the time of the call, and the scheduler cuts it to the second, so every pod computes the same run for the same tick and a tick that comes twice runs once. Overlap, time zones and enabling are Leyyo’s: the libraries’ own options for them (croner’s `protect`, `timezone`, `paused`, `name`, `catch`; node-cron’s `noOverlap`, `timezone`, `name` and its distributed options) are overridden and warned about at start. A job whose `isEnabled` is `false` (or a function that answers `false`) is never handed to the provider.',
    examples: [
      {
        id: 'scheduler-timing',
        title: 'Rebalance the stations every two hours, in Istanbul time',
        intro:
          'Bikes pile up downhill at Kadıköy pier and run out uphill, so a van moves them every two hours, by the clock of the city, not of the server. Here the clock is driven by hand: 08:00 comes twice, as when two ticks of one minute fire, and the job runs once. The manual provider of the tests stands for croner.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Fqn } from '@leyyo/core';
import { BaseScheduler, Scheduler, scheduler, SchedulerHost } from '@leyyo/scheduler';
import { ManualSchedulerProvider } from '@leyyo/scheduler/testing'; // hide
import { testKit } from '@leyyo/test'; // hide
import { schedulers } from '@leyyo/scheduler'; // hide
schedulers.attachMemory('main', { memory: { reason: 'an example' } }); // hide

const FQN = defineNamespace('velo.fleet');

// src/fleet/rebalance.scheduler.ts
@Fqn(FQN)
@Scheduler({ pattern: '0 */2 * * *', timezone: 'Europe/Istanbul', description: 'Moves bikes between the stations' })
class RebalanceScheduler extends BaseScheduler<{ moved: number }> {
  override run(): Promise<{ moved: number }> {
    return Promise.resolve({ moved: 4 });
  }
}

// src/main.ts: CronerProvider.create().scheduler({ maxConcurrency: 2 }).attach();
// hide-start
let timing!: ManualSchedulerProvider;
const app = await testKit.app({
  classes: [SchedulerHost, RebalanceScheduler],
  setup: () => {
    timing = ManualSchedulerProvider.create().scheduler({ maxConcurrency: 2 }).attach();
  },
});
const due = new Date('2026-11-25T08:00:00.420Z');
timing.tick('velo.fleet.RebalanceScheduler', due);
timing.tick('velo.fleet.RebalanceScheduler', due);
await new Promise((resolve) => setTimeout(resolve, 50));
// hide-end
// 08:00 in UTC came twice, 420 ms after the minute
const { items: runs } = await scheduler.history(RebalanceScheduler);
out('runs', runs.map((run) => ({ trigger: run.trigger, scheduledAt: run.scheduledAt, status: run.status, result: run.result })));
await app.stop(); // hide`,
      },
      {
        id: 'scheduler-providers',
        title: 'The provider in main.ts, and a ping every thirty seconds',
        intro:
          'The station screens must answer a ping every thirty seconds, so that job needs seconds in its pattern. One provider per process; `.scheduler({ ... })` is the same on every provider.',
        kind: 'code',
        code: `// src/main.ts
import { CronerProvider } from '@leyyo/scheduler-croner';
// or: import { NodeCronProvider } from '@leyyo/scheduler-node-cron';

CronerProvider.create()
  .croner({ maxRuns: Infinity }) // croner's own options (CronOptions)
  .scheduler({ maxConcurrency: 4, shutdownWaitMs: 30_000 })
  .attach();

// NodeCronProvider.create().nodeCron({ ... }).scheduler({ ... }).attach();

// src/stations/station-ping.scheduler.ts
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
    level: 'build',
    principles: ['fail-fast'],
    label: 'Errors and progress',
    summary:
      '`ctx.addError(e, { ref })` adds the error of one item to the run and logs it with the run’s correlation id. What follows is the job’s `onError`: `stop` (the default) throws it, so the run ends `failed`; `continue` goes on and the run ends `partial`: the same invoices with the default `stop` end `failed` at `R-2`, the progress at 2 of 3. An error thrown out of `run` always ends it `failed`, whatever `onError` says (a payout whose bank does not answer: `failed`, its `ServiceUnavailableError` the first error), and a job that does not write `run` fails with `leyyo.scheduler.run-not-written`. The record keeps errors short: `errorCount` and the first error (its class name, `ref` and message cut to 200 characters), the rest are in the logs under the record’s `correlationId`. `ctx.setProgress({ current, total?, key? })` only sets a value in memory, cheap enough for every step; with a store the last value is written with the heartbeat, never on every call, and it stays in the record, so a failed run shows where it stopped. `key` is the item being worked on (an id, a date, a file name), always a string; a percentage is never stored. The end of a run is logged with its duration and the shape of its result (its type, its number of keys, its size), never its values.',
    examples: [
      {
        id: 'scheduler-errors',
        title: 'One declined card does not stop the other invoices',
        intro:
          "The nightly invoice run stopped at the first declined card, and forty riders got no invoice that day. Now the job notes the error of each rental and goes on (`onError: 'continue'`); the run ends `partial`, and the record says which rental failed and why. `charge` stands for the payment provider.",
        kind: 'run',
        logs: false,
        code: `import { BadRequestError, defineNamespace, Fqn } from '@leyyo/core';
import { BaseScheduler, Scheduler, scheduler, type SchedulerContext } from '@leyyo/scheduler';
import { schedulers } from '@leyyo/scheduler'; // hide
schedulers.attachMemory('main', { memory: { reason: 'an example' } }); // hide

const FQN = defineNamespace('velo.billing');

const rentals = ['R-1', 'R-2', 'R-3'];
// hide-start
const charge = (rental: string): void => {
  if (rental === 'R-2') throw new BadRequestError('The card was declined', { rental });
};
// hide-end

// src/billing/invoice.scheduler.ts
@Fqn(FQN)
@Scheduler({ onError: 'continue' }) // one rider's card is not a reason to skip the others
class InvoiceScheduler extends BaseScheduler<{ sent: number }> {
  override async run(ctx: SchedulerContext): Promise<{ sent: number }> {
    let sent = 0;
    for (const [index, rental] of rentals.entries()) {
      ctx.setProgress({ current: index + 1, total: rentals.length, key: rental });
      try {
        charge(rental);
        sent++;
      } catch (e) {
        ctx.addError(e, { ref: rental }); // logged with the run's correlation id, counted in the record
      }
    }
    return { sent };
  }
}

const run = await scheduler.trigger(InvoiceScheduler).finished;
out('run', { status: run.status, result: run.result, errorCount: run.errorCount, error: run.error });`,
      },
    ],
    nest: 'A `@Cron` method catches its own errors; nothing counts them, keeps the first one or tells a partial run from a failed one, and progress is a log line of your own.',
  },
  {
    id: 'control',
    level: 'build',
    label: 'Pausing, switching off and running by hand',
    summary:
      'The declaration of a job is its code; its control is apart from it and changes while the service runs. `scheduler.pause(Job, { reason, from?, until?, by? })` holds from `from` (at once without it) until `until` (until `resume` without it); `disable(Job, { reason?, by? })` / `enable(Job, { reason?, by? })` is the remote switch over the code’s `isEnabled`, and the code wins when it says `false`; `stopAll({ reason?, by? })` / `startAll({ reason?, by? })` switch every job of the process: the stop keeps its reason and its caller in the control, the start (like `enable`) in its change, and both log them (`jobs stopped`, `jobs started`), so the end of an incident is on record as well as its start. A scheduled or start run is then skipped and recorded so (`skipped` with the reason `disabled`, `stopped` or `paused`, checked in that order); a manual trigger is never skipped, since the call is explicit. `schedule(Job, { id, action, at, reason?, by? })` plans a change for a time, `deactivate` (a pause) or `activate` (its end), kept in the store and done before the first run at or after its time, on any pod; `unschedule(Job, id)` removes it. `state(Job)` gives the declaration, the control (`isPaused`, `isDisabled`, `isStopped`, the changes) and the newest run; `history(Job, { limit, offset })` the runs, newest first, as `{ items, pagination }`, with `limit` corrected to 1–100 (20 by default). `clear(runId)` turns a stuck run (`running` without a fresh heartbeat) into `abandoned` and refuses any other with `RunNotStuckError` (409). Without a store a control holds in this process until it restarts; with a store it is durable and every pod reads it before each run.',
    examples: [
      {
        id: 'scheduler-control',
        title: 'Pause the daily report while the stations are serviced',
        intro:
          'The station sensors were being replaced, and the daily report would have told the city that every station was empty. Operations paused the job for the evening; the 21:00 run was skipped and recorded so, and Emma still ran it by hand once to check the new sensors. The manual provider stands for croner.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Fqn } from '@leyyo/core';
import { BaseScheduler, Scheduler, scheduler } from '@leyyo/scheduler';
import { ManualSchedulerProvider } from '@leyyo/scheduler/testing'; // hide
import { schedulers } from '@leyyo/scheduler'; // hide
schedulers.attachMemory('main', { memory: { reason: 'an example' } }); // hide

const FQN = defineNamespace('velo.reports');

// src/reports/daily-report.scheduler.ts
@Fqn(FQN)
@Scheduler({ pattern: '0 21 * * *', timezone: 'UTC' })
class DailyReportScheduler extends BaseScheduler<{ stations: number }> {
  override run(): Promise<{ stations: number }> {
    return Promise.resolve({ stations: 12 });
  }
}

const timing = ManualSchedulerProvider.create().attach(); // hide
scheduler.mount({ jobs: [DailyReportScheduler] }); // hide
await scheduler.start(); // hide
// the panel of operations
await scheduler.pause(DailyReportScheduler, { reason: 'stations under maintenance', by: 'ops' });

// 21:00 comes
timing.tick('velo.reports.DailyReportScheduler', new Date('2026-11-02T21:00:00Z')); // hide
await new Promise((resolve) => setTimeout(resolve, 30)); // hide
const { items: [evening] } = await scheduler.history(DailyReportScheduler);
out('evening', { status: evening?.status, skipReason: evening?.skipReason });

// Emma runs it by hand: an explicit call is never skipped
const manual = await scheduler.trigger(DailyReportScheduler, { by: 'emma' }).finished;
out('manual', { status: manual.status, triggeredBy: manual.triggeredBy });

const state = await scheduler.state(DailyReportScheduler);
out('state', { isPaused: state.isPaused, reason: state.pause?.reason });
await scheduler.drain(); // hide`,
      },
    ],
    nest: 'The `SchedulerRegistry` stops and starts a `CronJob` of the cron library in the process; nothing is kept, nothing reaches the other pods, and a skipped time leaves no trace.',
  },
  {
    id: 'stores',
    level: 'scale',
    principles: ['single-source'],
    label: 'One run per time across pods: memory or records',
    summary:
      "The scheduler reads the store `main` of `schedulers`, which a setup of a store package attaches. Without one every pod runs every job and keeps its history in memory (`schedulers.attachMemory()` makes that store by hand): at most `SCHEDULER_MAX_RUNS_PER_JOB` runs per job (100; `schedulers.attachMemory('main', { maxRunsPerJob })` when given in code) besides the age of `purge`, the oldest ended runs dropped first when a run is claimed or ends, a `running` run never, so a job that runs every minute does not grow the pod’s memory without end, also while a hook keeps the history elsewhere. It is for one pod and for tests: it is not shared (`isShared: false`), so `delivery: 'at-least-once'` and `misfirePolicy: 'run-once'` refuse it at start. The memory store is a developer warning in `development` and `test` (`leyyo.scheduler.memory`) and refused at the start elsewhere (`leyyo.scheduler.memory-refused`), since there every pod would run every job, unless a reason is given: `schedulers.attachMemory('main', { memory: { reason: 'a single pod' } })` or `SCHEDULER_MEMORY_REASON`. A store the pods share makes a scheduled time run once across them: the run id of a scheduled run is a UUID v5 of the job and its time, the same on every pod, and the pod whose insert of that id comes first runs it; the others find it taken and do nothing (at most once). A start run (`shouldRunOnStart`) is claimed once per deploy, with the application’s version in place of the time; a manual run gets a UUID v7. A job does not overlap unless it says `canOverlap: true`, and who keeps two runs of it apart depends on the store. The memory store checks it in its own claim, since one process sees every run of the job. The records store has no such check (`hasOverlapCheck: false`), so on it a run holds the lock `scheduler:running:<job>` of `@leyyo/lock`, in the lock store the application attaches once in its setup: `LockRecords.create().configure({ store: 'main' }).attach()` of `@leyyo/lock-records`, on the same record store, or `LockCache.create().configure({ cache: 'main' }).attach()` of `@leyyo/lock-cache` on Redis. The lock is taken right after the claim of the run’s id, never before: taken first, a pod that loses the lock to the pod about to run the same time would write that time `skipped` before the winner’s claim, and the time would never run. A run that does not get the lock is recorded `skipped` (`overlap`) over its own claim, so of two pods with different run ids exactly one runs; the lease is three beats, renewed every beat, and freed once the run’s record is final. Without a lock store, a job that cannot overlap on the records store stops the start with `leyyo.scheduler.overlap-without-lock-store` (the records store, below); a job with `canOverlap: true` needs none. When the store cannot be reached at the claim, or the lock store when the lock is taken, the run is `skipped` (`store-down`) and the error logged, so \"once\" is never broken. Why the claim is a record in the database and not a Redis lock with a time to live: Redis is a cache here, and a restart of it would forget the claim and let a second pod run the same time; the insert of an id every pod computes alike needs no lock and no cleanup. The overlap is another matter, a lease with a holder, which is what the locks are (one clock, one lease rule and a fence on every store), so since 2026-12-02 the scheduler holds one instead of keeping a mark of its own. The price: “at most once” means a pod that dies in the middle of a run loses that run, unless the job asks for `delivery: 'at-least-once'` (below). The run of a dead pod is never run again: once its lease ran out (no heartbeat for 3 beats), the next pod that reads it closes it as `abandoned` and logs a warning, `run of a dead pod abandoned, its lease ran out`, with the job, the run id, the pod that held it and when its lease ended (`leaseEndedAt`); the store closes the run only while it is still the one read (`abandon` of `SchedulerStore`), so of the pods that read it one closes it, and a run whose pod wrote a heartbeat since stays `running`. With `canResume` the next run goes on from it. The shared store is attached with `SchedulerRecords.create().configure({ store: 'main' }).attach()` of `@leyyo/scheduler-records`, a statement of its own beside the timing provider: it keeps the runs and the controls as system records of `@leyyo/record` on the record store the repositories already use, so the scheduler runs on every database the record stores run on (PostgreSQL, MySQL, SQL Server, Oracle, MongoDB, Couchbase, Cosmos DB, Firestore, DynamoDB) without a driver of its own. It replaced `@leyyo/scheduler-sql` and `@leyyo/scheduler-document` on 2026-12-02, which are gone. Without a hook that keeps the history, the store removes runs older than 30 days itself, at most once a day per process.",
    examples: [
      {
        id: 'scheduler-records',
        title: 'Three pods, one rebalancing at 08:00, none beside a run that is still moving bikes',
        intro:
          'With three pods each running croner, the vans got three orders at 08:00 to move the same bikes. Now the runs go into a table the pods share: the first insert of 08:00 wins and the second finds it taken; at 08:02 the 08:00 run is still moving bikes, so that time is skipped as an overlap: the 08:00 run holds the job’s lock, in the lock store attached next to the scheduler’s. The memory record store stands for the PostgreSQL of the service, and the second tick stands for another pod.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Fqn } from '@leyyo/core';
import { config, envSource } from '@leyyo/core'; // hide
import { MemoryRecordStore } from '@leyyo/record/testing'; // hide
import { locks } from '@leyyo/lock';
import { LockRecords } from '@leyyo/lock-records';
import { BaseScheduler, Scheduler, scheduler } from '@leyyo/scheduler';
import { ManualSchedulerProvider } from '@leyyo/scheduler/testing'; // hide
import { SchedulerRecords } from '@leyyo/scheduler-records';

const FQN = defineNamespace('velo.fleet');

let finishMoving: () => void = () => undefined; // hide

// src/fleet/rebalance.scheduler.ts
@Fqn(FQN)
@Scheduler({ pattern: '*/2 * * * *' }) // canOverlap is false by default
class RebalanceScheduler extends BaseScheduler<{ moved: number }> {
  override async run(): Promise<{ moved: number }> {
    await new Promise<void>((resolve) => { finishMoving = resolve; }); // still moving bikes
    return { moved: 4 };
  }
}

// src/main.ts
config.load({ sources: [envSource({ env: {} })] }); // hide
await MemoryRecordStore.create('main').attach().connect(); // hide
// PostgresRecordStore.create().database('main').attach(); the record store of the repositories
const store = SchedulerRecords.create()
  .configure({ store: 'main', shouldCreateCollections: true })
  .attach(); // the pods share its tables
const timing = ManualSchedulerProvider.create().attach(); // CronerProvider.create().attach() in production
LockRecords.create().configure({ store: 'main' }).attach(); // a running job holds scheduler:running:<job> here
scheduler.mount({ jobs: [RebalanceScheduler] }); // hide
await scheduler.start(); // hide

// 08:00 on two pods, then 08:02 while 08:00 still runs
// hide-start
timing.tick('velo.fleet.RebalanceScheduler', new Date('2026-11-25T08:00:00Z'));
timing.tick('velo.fleet.RebalanceScheduler', new Date('2026-11-25T08:00:00Z'));
await new Promise((resolve) => setTimeout(resolve, 50));
timing.tick('velo.fleet.RebalanceScheduler', new Date('2026-11-25T08:02:00Z'));
await new Promise((resolve) => setTimeout(resolve, 50));
finishMoving();
await new Promise((resolve) => setTimeout(resolve, 50));
// hide-end
const rows = await store.runs.collection.find({ isConsistent: true });
out('leyyo_scheduler_runs', rows
  .map((r) => r.value)
  .sort((a, b) => Number(a['scheduledMs']) - Number(b['scheduledMs']))
  .map((run) => ({ scheduledAt: run['scheduledAt'], trigger: run['trigger'], status: run['status'], skipReason: run['skipReason'], result: run['result'] })));
await scheduler.drain(); // hide`,
      },
    ],
    nest: '`@nestjs/schedule` runs every `@Cron` on every pod; one run per time is `@OnOneInstance()` of the official `@nestjs/locks` (1.0), a lock and no record of the runs, so the history is a table you write.',
  },
  {
    id: 'records',
    level: 'scale',
    principles: ['solid-d', 'fail-fast'],
    label: 'The records store: what to attach',
    summary:
      "`SchedulerRecords.create(name?).configure({ store, clockRefreshMs?, shouldCreateCollections? }).attach()` (`SchedulerRecordsOptions`) names the store in `schedulers` (`main` by default, the one the scheduler reads) and takes the record store by its name, never a driver: the application attaches the record store as it does for its repositories (`PostgresRecordStore.create().database('main').attach()`, a MongoDB or a Couchbase one alike), and the scheduler follows. The store’s `name`, in the logs, is `records:{store}`, and it is shared (`isShared: true`), which at least once and run once need. `open()`, which the scheduler calls before its first use of the store, finds the record store and checks that it has a clock (the heartbeats of running runs) and expiry (the purge): a record store that is not attached stops it with `leyyo.record.store.not-found`, one without a clock or expiry with `leyyo.record.store.no-capability`. These are the developer errors of `@leyyo/entity`; the setup’s own are `leyyo.scheduler.records.configured` (a second `configure`), `leyyo.scheduler.records.not-configured` (`attach()` without it) and `leyyo.scheduler.name-taken` (a name attached before). The scheduler does not try such an opening again: a developer error (a wrong store name, a missing capability, a missing collection) is a mistake of the setup that no wait heals, so it stops the start at once, while a database that is not up yet is tried again (`openRetry`, in the settings below). The store keeps a job’s runs apart by a lock of `@leyyo/lock`, not by a record of its own, so beside the record store the application attaches a lock store, `LockRecords.create().configure({ store: 'main' }).attach()` (the record store of the scheduler’s records does) or `LockCache.create().configure({ cache: 'main' }).attach()`; the install line is `@leyyo/scheduler-records`, `@leyyo/entity`, `@leyyo/record`, `@leyyo/lock` and `@leyyo/lock-records`. A service whose jobs cannot overlap and that attaches none stops at `scheduler.start()` with `leyyo.scheduler.overlap-without-lock-store`, which names the jobs and the store; only a service whose every job says `canOverlap: true` runs without one. The record store is given by name only, never by a token, an object or a function per tenant as the broker and HTTP plugs may be, since the record layer defines its collections once, for one record store. Why on the record layer rather than SQL and document code of its own: one claim, one clock and one write order on every database, the same ones the locks and the webhooks use, and one package to keep instead of two. The package is experimental: no stability promise yet.",
    examples: [
      {
        id: 'scheduler-records-not-found',
        title: 'A store named after the wrong database stops the start',
        intro:
          'The billing service attaches its record store as `main`, and a developer wrote the scheduler’s store for `billing`, the name of the database. The opening stops at once with a key that says what is missing, instead of jobs that seem to run and keep no record.',
        kind: 'run',
        logs: false,
        code: `// src/main.ts
import type { DeveloperError } from '@leyyo/core';
import { config, envSource } from '@leyyo/core'; // hide
import { MemoryRecordStore } from '@leyyo/record/testing'; // hide
import { SchedulerRecords } from '@leyyo/scheduler-records';

config.load({ sources: [envSource({ env: {} })] }); // hide
await MemoryRecordStore.create('main').attach().connect(); // hide
try {
  const store = SchedulerRecords.create().configure({ store: 'billing' }).attach();
  await store.open(); // what the scheduler does before its first run
} catch (e) {
  out('error', (e as DeveloperError).code);
}`,
      },
      {
        id: 'scheduler-records-no-lock-store',
        title:
          'The first start after the upgrade: the job cannot overlap, and nothing holds its lock',
        intro:
          'The fleet service moved to the records store and started as before, with the record store and the scheduler’s store attached and no lock store. The start stops and says which job needs the lock and what to attach, instead of two pods rebalancing the same station.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Fqn, type DeveloperError } from '@leyyo/core';
import { config, envSource } from '@leyyo/core'; // hide
import { MemoryRecordStore } from '@leyyo/record/testing'; // hide
import { BaseScheduler, Scheduler, scheduler } from '@leyyo/scheduler';
import { ManualSchedulerProvider } from '@leyyo/scheduler/testing'; // hide
import { SchedulerRecords } from '@leyyo/scheduler-records';

const FQN = defineNamespace('velo.fleet');

// src/fleet/rebalance.scheduler.ts
@Fqn(FQN)
@Scheduler({ pattern: '*/2 * * * *' })
class RebalanceScheduler extends BaseScheduler<{ moved: number }> {
  override async run(): Promise<{ moved: number }> {
    return { moved: 4 };
  }
}

// src/main.ts
config.load({ sources: [envSource({ env: {} })] }); // hide
await MemoryRecordStore.create('main').attach().connect(); // hide
SchedulerRecords.create().configure({ store: 'main', shouldCreateCollections: true }).attach();
ManualSchedulerProvider.create().attach(); // CronerProvider.create().attach() in production
// missing: LockRecords.create().configure({ store: 'main' }).attach();
scheduler.mount({ jobs: [RebalanceScheduler] }); // hide
try {
  await scheduler.start();
} catch (e) {
  const error = e as DeveloperError;
  out('error', { code: error.code, jobs: error.params['jobs'], store: error.params['store'] });
  out('fix', error.params['fix']);
}`,
      },
    ],
    nest: 'A lock and a history table per database the service may run on, each written by hand.',
  },
  {
    id: 'store-tables',
    level: 'scale',
    principles: ['single-source'],
    label: 'Collections and the schema',
    summary:
      'Two collections in the namespace `scheduler` of the record layer, named with the prefix `RECORD_TABLE_PREFIX` of `@leyyo/record` (`leyyo_` by default): tables on a SQL database, collections on a document one. `leyyo_scheduler_runs` keeps a run under its id: the `RunRecord` in JSON with its times as ISO strings, plus `startedMs` and `scheduledMs` for the queries; its indexes are `job` (job, startedMs, runId) for the history, `planned` (job, trigger, scheduledMs) for `lastScheduled` and `started` (startedMs) for the purge. `leyyo_scheduler_controls` keeps two kinds of record: a job’s control under its FQN (`pause`, `disabled`, `stopped`, `changes`) and the claim of a timed change under `change:<claim id>`, with the time of the change in `keptMs`; its index `kept` (keptMs) serves the purge. A job’s FQN has no colon, so these keys never meet a control. The running run of a job that cannot overlap is not kept here any more: it is the lock `scheduler:running:<job>` in the lock store (`leyyo_lock_leases` with the records lock store). The releases before 2026-12-02 kept it as `running:<job>`; nothing reads such a record now, and the purge removes it once its last heartbeat is older than the purge’s time. Every write is an insert of an absent key or a write at the revision read, so of many pods one wins and no write needs a transaction; a control two pods change at once is read again, up to five times, then `JobControlConflictError`. The purge is `expire` of the record layer: one `DELETE` where the database has it, else a sweep by revision. The history is a query on the index `job`, newest first, with its offset and its count. `leyyo run core.schema` makes the two collections in the deploy, as the step `records.scheduler.main` that the record layer adds for them (the system records of the entity page), and in development and test `open` makes them itself. `store.planSchema()` lists what the store makes and `store.applySchema()` makes it, for a script; `shouldCreateCollections: true` runs it at `open` in any environment, before the record layer’s check. In staging and production without it, the collections must exist: `open` stops with `leyyo.record.missing-collection`, at once and without the retries of `openRetry`, naming the table and the missing indexes (the system records of the entity page; no check yet on Couchbase, Cosmos DB, DynamoDB and Firestore). Pods that start together may all make them: on PostgreSQL the second `CREATE TABLE IF NOT EXISTS` may fail on the catalog while the first runs, so a failed creation runs again, three times in all, and finds what the other pod made. The tables of the old SQL store (`scheduler_runs`, `scheduler_controls`) and the collections of the document store are not read: a service that moves starts a new history, and the old one stays in those tables until the service drops them.',
    examples: [
      {
        id: 'scheduler-records-plan',
        title: 'What the DBA reads before the first deploy',
        intro:
          'Velo’s DBA wanted to see what the scheduler would create in the billing database before the first deploy, not find it there afterwards. The plan names every collection and index; the same plan makes tables on PostgreSQL and collections on MongoDB.',
        kind: 'run',
        logs: false,
        code: `// scripts/scheduler-schema.ts
import { config, envSource } from '@leyyo/core'; // hide
import { MemoryRecordStore } from '@leyyo/record/testing'; // hide
import { SchedulerRecords } from '@leyyo/scheduler-records';

config.load({ sources: [envSource({ env: {} })] }); // hide
await MemoryRecordStore.create('main').attach().connect(); // hide
const store = SchedulerRecords.create().configure({ store: 'main' }).attach();
// the dry run
out('plan', await store.planSchema());
// what a deploy step runs; shouldCreateCollections: true does it at open
await store.applySchema();`,
      },
    ],
    nest: 'A migration written by hand for each database the service may run on.',
  },
  {
    id: 'store-clock',
    level: 'scale',
    principles: ['timeouts'],
    label: 'The store’s clock',
    summary:
      "Pods’ clocks differ, so whether a job is still running is judged by one clock. The lock of a running run that blocks an overlap (`scheduler:running:<job>`) is a lease of three beats, renewed every beat and measured by the clock of the lock store, never of the pod that asks: with the records lock store that is `now()` of the record layer, the database’s own time on PostgreSQL, MySQL, SQL Server and Oracle, `localTime` of MongoDB, `NOW_MILLIS()` of Couchbase, `GetCurrentTimestamp()` of Cosmos DB, the same clock the webhooks use; with the cache lock store it is the time of the Redis server. A new run gets the job only once that lease ended by the same clock, so a pod whose clock runs ahead does not find a live run stale; the claim’s `staleMs` is not used on the records store. The scheduler’s store has the record layer’s clock too: it reads that clock at most every `clockRefreshMs` (10 s; `0` reads it every time) and uses the offset between; `store.now()` gives the store’s time. The run record keeps its own `heartbeatAt` from the pod, which the takeover of `delivery: 'at-least-once'` reads, and the purge’s time is the scheduler’s (now less 30 days), handed to the store.",
    examples: [],
    nest: 'Each worker compares heartbeats with its own clock.',
  },
  {
    id: 'store-testing',
    level: 'build',
    principles: ['fail-fast'],
    label: 'Testing with the records store',
    summary:
      'A test of a job needs no store: the memory store is the default, and `schedulerTesting.run(Job)` runs it at once. Where a test should run the claim, the overlap lock and the controls of production, give it the records store on `MemoryRecordStore` of `@leyyo/record/testing`, with `shouldCreateCollections: true`, and a lock store for the jobs that cannot overlap: `locks.attachMemory()` of `@leyyo/lock`, whose `clock` option (`fakeLockClock()` of `@leyyo/lock-testing`) moves the lease by hand; `.clock(fn)` of the memory record store moves the store’s clock. Without the lock store the start of the test fails as the service’s would (`leyyo.scheduler.overlap-without-lock-store`). Between tests, `recordStores.$testReset()` forgets the record stores, `locks.$testReset()` the lock stores and `schedulerTesting.reset()` the jobs, the runs and the timing provider, so each test attaches its own. The records store passes the shared suite of the stores (`schedulerStoreSuite`) on the memory record store, and on PostgreSQL, MySQL, MongoDB and Couchbase in its own tests.',
    examples: [
      {
        id: 'scheduler-records-test',
        title: 'The records store in a test, on the memory record store',
        intro:
          'Velo’s fleet tests check that the 08:00 rebalancing runs once when two pods tick it, and the team wanted the claim of production in that test, not a map in memory.',
        kind: 'code',
        code: `// test/rebalance.test.ts
import { beforeAll, beforeEach } from 'vitest';
import { config } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';
import { recordStores } from '@leyyo/record';
import { MemoryRecordStore } from '@leyyo/record/testing';
import { locks } from '@leyyo/lock';
import { ManualSchedulerProvider, schedulerTesting } from '@leyyo/scheduler/testing';
import { SchedulerRecords } from '@leyyo/scheduler-records';

beforeAll(() => {
  // the table prefix is read from the config; a test without an application loads it
  if (!config.isLoaded) config.load({ sources: [testTool.source({})] });
});
beforeEach(async () => {
  recordStores.$testReset();
  locks.$testReset();
  schedulerTesting.reset();
  await MemoryRecordStore.create('main').attach().connect();
  locks.attachMemory(); // the overlap lock of the jobs, in memory
  SchedulerRecords.create().configure({ store: 'main', shouldCreateCollections: true }).attach();
  ManualSchedulerProvider.create().attach();
});`,
        result:
          'Every test runs on an empty record store `main`, with the claims and the controls the service has in production, and the overlap lock in a memory lock store.',
      },
    ],
    nest: 'A mocked lock, or a test database the whole suite shares.',
  },
  {
    id: 'lazy-jobs',
    level: 'scale',
    principles: ['single-source'],
    label: 'A daily job loaded only by the pod that runs it',
    summary:
      "A job of `@Scheduler` is imported at start, since its decorator must run for the job to be known. A report that runs once a day need not be loaded for the other 23 hours, nor on the nine pods of ten that never claim its run. A lazy job is declared by the FQN of its class with `scheduler.lazy(fqn, options)` and found through a unit of `@leyyo/core` (`defineUnit`); at start its pattern and time zone are checked and the next time is computed, but nothing is imported. When a time is due, every pod claims the run in the store as for every job, and only the pod that wins imports the file and runs it: a daily job on ten pods loads on one.\n\n**Where the options sit.** Why the options sit on `scheduler.lazy` and nowhere else: the scheduler must know when to run a job it has not loaded, so the declaration is the only source, and a class that declares options too is refused (`leyyo.scheduler.lazy-declared-twice`); an FQN that no unit lists stops the start (`leyyo.scheduler.lazy-without-unit`). `preloadMs` imports the job that long before its next time so the first run does not wait for the import; it is off by default, because a preload runs on every pod that times the job, which is what the claim saves.\n\n**State, failed loads and cost.** `state`, `history`, pause and resume, enable and disable work by FQN on a job never loaded (`state` says `isLazy` and `isLoaded`); a trigger loads it on the pod that runs it. A failed load fails that run only, with `leyyo.scheduler.lazy-load-failed` or `lazy-not-a-job`, and the next run tries again. Measured over a simulated week, a lazy job starts the service with 403 modules against 1,349 for a job that imports its package, and its first weekly run pays the import (about 103 ms against 13 ms); after that run both hold the same. What it does not do: loaded code stays until the process ends (JavaScript can not unload a module), unless the job is isolated (below), and a unit loads whole, so a job meant to load alone has a unit of its own.\n\n**Lazy by a decorator.** A job can instead keep its options on its class and be marked `@Lazy()` of `@leyyo/core`: `leyyo extract` writes the options of its `@Scheduler` into `src/leyyo/gen/lazy.ts` (a record of kind `scheduler`), which `main.ts` imports first, and no unit and no `scheduler.lazy` call is written. At start the job is mounted from its record (`lazyRecords.of('scheduler')`), importing nothing: its options are checked as a class’s would be (a broken pattern or time zone stops the start), it is timed, and `state` says `isLazy: true`; a process with records and no other job still counts as configured. On its first run it behaves as a job of `scheduler.lazy`, and `preloadMs` is an option of `@Scheduler` too, used only for a lazy job.\n\n**Stale records and early loads.** When the class loads, its options are compared with the record: a difference (`leyyo extract` was not run after they changed) is the developer warning `leyyo.core.lazy.stale.record`, and the job keeps the recorded options, its recorded pattern too, until the next start. Loaded at start (`LEYYO_LAZY=off` in tests, or another module imported the file), the job is mounted from its class as an eager one (`isLazy: false`), and core warns `leyyo.core.lazy.loaded.at.start` unless `LEYYO_LAZY=off`. A job marked `@Lazy()` and declared with `scheduler.lazy` too fails the start with `leyyo.scheduler.duplicate-job`; the options must be literal values, which `leyyo extract` checks.\n\n**Isolated lazy jobs.** A job marked `@Isolated()` of `@leyyo/core` as well (`@Lazy() @Isolated() @Scheduler`) keeps what it imports off the main thread, every run in a worker of its own: `leyyo extract` writes `url` and `isolated: true` on its record, it is timed from the record like every `@Lazy()` job, and `state` says `isLazy: true`, `isLoaded: false` and `isIsolated: true`, `isLoaded` staying `false` after its runs. The pod that claims a run imports nothing: it opens the run’s `cron` context and calls a worker of its own through `isolated.entry(record.fqn, record.url)`, which imports the class, runs that one run and is terminated.\n\n**Inside the worker.** In the worker `run(ctx)` sees the same context and a `SchedulerContext` with the run’s `job`, `runId`, `trigger`, `scheduledAt`, `startedAt`, `payload`, `isDryRun`, `previous` and `signal`; `ctx.setProgress` and `ctx.addError` reach the run on the main thread as notices (`isolated.notify`), an added error revived as its class; `onError`, triggers, dry runs and payloads work as for any job, and the worker’s log lines are written by the main thread in the run’s context. `timeoutMs` is the deadline of the worker too (the run ends `timeout` with `RunTimeoutError`); a cancel, the timeout and the drain abort the worker’s `isolated.signal`, a worker that ignores it is terminated one heartbeat later, and the application’s stop terminates any worker still alive after the drain hooks. An error the job throws fails the run and is logged once, in the worker; a failure before `run` began (the worker did not start, a module that does not export the class: `leyyo.core.isolated.wrong-module`) or of the worker itself fails the run and is logged on the main thread as `isolated run failed in its worker`, and the next run starts a new worker.\n\n**Stale options, preload and cost.** Since the main thread never loads the class, the worker compares its `@Scheduler` options with the record’s hash: a difference is the developer warning `leyyo.scheduler.isolated.stale.record`, the run goes on, and the job keeps its recorded options until the next start. `preloadMs` is ignored, since each run imports the class in its own worker anyway. Under `LEYYO_LAZY=off`, or when another module imported the file, the job runs on the main thread like every `@Lazy()` job loaded at start. Each run costs a worker start and the imports again, about 70 ms on a built application (the isolated workers page): for a job that runs a few times a day, not every few seconds.\n\n**The same form elsewhere.** The other areas that run handlers have the same form: `listeners.lazy` of `@leyyo/broker`, `workers.lazy` of `@leyyo/queue`, `subscribers.lazy` of `@leyyo/pubsub`, `mqttSubscribers.lazy` of `@leyyo/mqtt` and `wsServer.lazy` of `@leyyo/websocket` declare a class by its FQN with its topics, queues, channels, filters or message types, subscribe or route at start and load the class on its first message or job. All rest on `lazyHost` of `@leyyo/core`, so the check at start, the shared load and the failed load tried again on the next use are the same; what a failed load costs is each area’s own (the lazy loading page lists them).",
    examples: [
      {
        id: 'scheduler-lazy-job',
        title: 'The nightly report, loaded at 03:00 on one pod of ten',
        intro:
          'The finance report pulls in a spreadsheet library and runs once a night, yet every pod of the rentals service loaded it at every deploy. Now the report is declared by its FQN; the pods time it, and only the one that claims tonight’s run imports the file.',
        source:
          'scheduler-mono workspaces/base/README.md "Lazy jobs"; use cases scheduler-u241, e242, e243, d244',
        kind: 'code',
        result:
          'at start: the pattern is checked and 03:00 is timed; nothing is imported, and `state` answers `isLazy: true, isLoaded: false` on every pod. At 03:00 one pod wins the claim, imports report.scheduler.ts and runs it; the other nine import nothing. A trigger from the panel loads it on the pod that runs the trigger.',
        code: `// src/reports/report.scheduler.ts: the class declares nothing but its FQN
import { Fqn } from '@leyyo/core';
import { BaseScheduler, Scheduler, type SchedulerContext } from '@leyyo/scheduler';

@Fqn('velo.reports.ReportScheduler')
@Scheduler()
export class ReportScheduler extends BaseScheduler<{ rows: number }> {
  override async run(ctx: SchedulerContext): Promise<{ rows: number }> {
    const { buildWorkbook } = await import('./workbook.ts'); // the heavy part
    return { rows: await buildWorkbook(ctx.signal) };
  }
}

// src/reports/reports.unit.ts: imported at start; it names the file without importing it
import { defineUnit } from '@leyyo/core';
import { scheduler } from '@leyyo/scheduler';

export const reportsUnit = defineUnit('velo.reports.ReportsUnit', {
  entries: { 'velo.reports.ReportScheduler': () => import('./report.scheduler.ts') },
});

// the only declaration of the job: when, and how
scheduler.lazy('velo.reports.ReportScheduler', {
  pattern: '0 3 * * *',
  timeoutMs: 600_000,
  delivery: 'at-least-once',
  // preloadMs: 60_000, // import it a minute early, on every pod that times it
});`,
      },
      {
        id: 'scheduler-lazy-record',
        title: 'The same job, its options kept on the class',
        intro:
          'The team wanted the options of the report next to its code again, where every other job has them. Marked `@Lazy()`, the job keeps its `@Scheduler`; `leyyo extract` records them, and the pods still time it without importing the file.',
        source:
          'scheduler-mono workspaces/base/README.md "A job marked `@Lazy()`"; common-mono workspaces/core/README.md "Lazy classes from records: `@Lazy()`"; use case scheduler-u266',
        kind: 'code',
        result:
          'at start the job is timed from its record, nothing is imported, and `state` answers `isLazy: true`; at 03:00 the pod that claims the run imports report.scheduler.ts. Changing the pattern without running `leyyo extract` logs `leyyo.core.lazy.stale.record` when the class loads, and the job keeps the recorded pattern until the next start.',
        code: `// src/reports/report.scheduler.ts: never imported at start (other code uses import type only)
import { Fqn, Lazy } from '@leyyo/core';
import { BaseScheduler, Scheduler, type SchedulerContext } from '@leyyo/scheduler';

@Fqn('velo.reports.ReportScheduler')
@Lazy()
@Scheduler({ pattern: '0 3 * * *', timeoutMs: 600_000, preloadMs: 60_000 })
export class ReportScheduler extends BaseScheduler<{ rows: number }> {
  override async run(ctx: SchedulerContext): Promise<{ rows: number }> {
    const { buildWorkbook } = await import('./workbook.ts');
    return { rows: await buildWorkbook(ctx.signal) };
  }
}

// src/main.ts: the records first, never the files of the lazy classes
import './leyyo/gen/lazy.ts'; // written by leyyo extract (npm run dev runs leyyo extract --watch)`,
      },
      {
        id: 'scheduler-isolated-job',
        title: 'The nightly report, freed after every run',
        intro:
          'As a lazy job the report loaded its spreadsheet library on the pod that ran it once, and kept it there until the next deploy. Isolated, each night’s run imports it in a worker of its own: the main thread never holds it, and the pod’s memory goes back some seconds after the run, once the pod is idle.',
        source:
          'scheduler-mono workspaces/base/README.md "An isolated job: `@Lazy() @Isolated()`"; use case scheduler-u271',
        kind: 'code',
        result:
          '`state` answers `isLazy: true, isLoaded: false, isIsolated: true` before and after the runs; at 03:00 the pod that claims the run starts a worker, which imports report.scheduler.ts, runs it with the run’s context and is terminated; progress set with `ctx.setProgress` shows on the run as it goes. Options changed without `leyyo extract` log `leyyo.scheduler.isolated.stale.record` in the worker, and the recorded ones still apply.',
        code: `// src/jobs/report.scheduler.ts: only its worker imports this file
import { Fqn, Isolated, Lazy } from '@leyyo/core';
import { BaseScheduler, Scheduler, type SchedulerContext } from '@leyyo/scheduler';
import { buildWorkbook } from './workbook.ts'; // pulls in a large spreadsheet library

@Fqn('velo.reports.ReportScheduler')
@Lazy()
@Isolated()
@Scheduler({ pattern: '0 3 * * *', timeoutMs: 600_000, onError: 'continue' })
export class ReportScheduler extends BaseScheduler<{ rows: number }> {
  override async run(ctx: SchedulerContext): Promise<{ rows: number }> {
    return { rows: await buildWorkbook(ctx) }; // ctx.setProgress(...) reaches the run on the main thread
  }
}

// src/leyyo/gen/lazy.ts, written by leyyo extract
export const reportSchedulerEntry: LazyEntry<ReportScheduler> = lazyRecords.register({
  fqn: 'velo.reports.ReportScheduler',
  kind: 'scheduler',
  file: 'src/jobs/report.scheduler.ts',
  data: { pattern: '0 3 * * *', timeoutMs: 600_000, onError: 'continue' },
  hash: '…',
  load: () => import('./jobs/report.scheduler.ts'),
  url: new URL('./jobs/report.scheduler.ts', import.meta.url).href,
  isolated: true,
});`,
      },
    ],
    nest: '`@Cron` of `@nestjs/schedule` runs in the class that declares it, so its module and the libraries it imports load at start on every pod; `LazyModuleLoader` can load a module later, but nothing times a job before its module is loaded.',
  },
  {
    id: 'limits',
    level: 'scale',
    principles: ['timeouts', 'graceful-degradation'],
    label: 'Timeouts, cancels, concurrency and fencing',
    summary:
      'A running JavaScript function cannot be cut from outside, so every stop is a signal the job listens to, and listening is the job’s duty. At `timeoutMs` the scheduler aborts `ctx.signal` with a `RunTimeoutError`; `scheduler.cancel(runId, { reason?, by? })` aborts it with a `JobRunCancelledError` (a run of another process is `RunNotActiveError`, 409; an unknown one `RunNotFoundError`, 404). Until the job returns, the run keeps its place of `maxConcurrency`, its `running` record and its heartbeats, so no other run of the job starts beside a job that is still working; then it is recorded `timeout` or `cancelled` (with `cancelledBy`). A job that has not returned one heartbeat after the abort ignores its signal: its run is closed anyway, its place and its lock are freed, and an error is logged. `maxConcurrency` limits the runs of the process; a due run waits for a place, and the wait is logged. With a store, a running run holds its job under a lease: its heartbeat, and another pod takes the job over once that heartbeat is older than three beats. The running pod cannot tell that it lost the lease (the store’s write answers nothing about it), so the scheduler fences itself, as the queues and the brokers do: it keeps the time of the last heartbeat the store took for each run, and when none was taken for two beats (the store down, a write that hangs; one beat before a takeover, the safety margin), the run’s signal is aborted with `RunLeaseLostError` (503), a warning is logged and the run ends `failed`, written when the store takes writes again. The lock of a job that cannot overlap (the records store, above) is fenced the same way: a renewal that finds another holder, or a lease that ran out before a renewal got through, aborts the run’s signal with `RunLeaseLostError` too, and the run ends `failed`. A job that listens to its signal thus stops before another pod runs it too; one that ignores it is closed after one more beat, like a timeout. The final write of a run is tried again 5 times over about 30 seconds while its heartbeat keeps the record fresh. At shutdown (`drain`) timing stops, the running runs are aborted and waited for up to `shutdownWaitMs`; a run still going is recorded `interrupted`, and an at-least-once job runs it again at once rather than at its next time. A job that has confirmed every write of its run calls `ctx.markDone()`: a shutdown after it leaves the run `success` (`partial` with added errors), and it is not run again. The reads and the claim before a run end after 15 seconds (`SCHEDULER_STORE_TIMEOUT_MS`); a claim without an answer skips the run as `store-down`. A dry run (`isDryRun`) is passed only to a job with `canDryRun`; it is the job that writes nothing then, and any other job refuses it with `DryRunRefusedError` (400).',
    examples: [
      {
        id: 'scheduler-limits',
        title: 'The rentals export that ran into the morning',
        intro:
          'The export for the city council once ran for six hours on a slow query and was still holding its connection when the morning rush began. Now it has a time limit, 50 ms here: at the limit its signal is aborted, the query given that signal stops, and the run is recorded `timeout`. `exportRentals` stands for the query.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Fqn } from '@leyyo/core';
import { BaseScheduler, Scheduler, scheduler, type SchedulerContext } from '@leyyo/scheduler';
import { schedulers } from '@leyyo/scheduler'; // hide
schedulers.attachMemory('main', { memory: { reason: 'an example' } }); // hide

const FQN = defineNamespace('velo.reports');

const alive = setTimeout(() => undefined, 60_000); // hide
// hide-start
const exportRentals = (signal: AbortSignal): Promise<void> =>
  new Promise((resolve) => signal.addEventListener('abort', () => resolve()));
// hide-end
// src/reports/export.scheduler.ts
@Fqn(FQN)
@Scheduler({ timeoutMs: 50 })
class ExportScheduler extends BaseScheduler<{ done: boolean }> {
  override async run(ctx: SchedulerContext): Promise<{ done: boolean }> {
    await exportRentals(ctx.signal); // aborted with RunTimeoutError at the limit
    return { done: !ctx.signal.aborted };
  }
}

const run = await scheduler.trigger(ExportScheduler).finished;
out('run', { status: run.status, error: run.error?.name });
clearTimeout(alive); // hide`,
      },
      {
        id: 'scheduler-limits-cancel',
        title: 'A recount of the wrong station, cancelled from the panel',
        intro:
          'Emma started a recount of the bikes at Moda, but the vans were at Moda Pier, and a recount locks the station’s docks. Operations cancelled it from the panel while it ran; the job’s signal was aborted, and the record says who started it and who stopped it.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Fqn } from '@leyyo/core';
import { BaseScheduler, Scheduler, scheduler, type SchedulerContext } from '@leyyo/scheduler';
import { schedulers } from '@leyyo/scheduler'; // hide
schedulers.attachMemory('main', { memory: { reason: 'an example' } }); // hide

const FQN = defineNamespace('velo.fleet');

const alive = setTimeout(() => undefined, 60_000); // hide
// hide-start
const recountStation = (signal: AbortSignal): Promise<void> =>
  new Promise((resolve) => signal.addEventListener('abort', () => resolve()));
// hide-end
// src/fleet/recount.scheduler.ts
@Fqn(FQN)
@Scheduler()
class RecountScheduler extends BaseScheduler<{ done: boolean }> {
  override async run(ctx: SchedulerContext): Promise<{ done: boolean }> {
    await recountStation(ctx.signal); // aborted with RunCancelledError by the cancel
    return { done: !ctx.signal.aborted };
  }
}

const recount = scheduler.trigger(RecountScheduler, { by: 'emma' });
await new Promise((resolve) => setTimeout(resolve, 20)); // hide
// the panel, a moment later
await scheduler.cancel(recount.runId, { reason: 'wrong station', by: 'ops' });

const run = await recount.finished;
out('run', { status: run.status, triggeredBy: run.triggeredBy, cancelledBy: run.cancelledBy });
clearTimeout(alive); // hide`,
      },
    ],
    nest: 'A `@Cron` method that runs too long goes on; there is no timeout, no cancel and no wait at shutdown beyond `enableShutdownHooks` and the code you write in `onModuleDestroy`.',
  },
  {
    id: 'delivery',
    level: 'scale',
    principles: ['graceful-degradation'],
    label: 'At least once, resuming and missed times',
    summary:
      "By default a scheduled time runs at most once, every run starts from the beginning, and a time missed while no pod ran is skipped. Why at most once is the default: a pod that dies in the middle may have done part of the work, and a job that is run again from another pod does that part twice (invoices sent twice); only the job knows whether that is safe. So three options of `@Scheduler` change it, each only for a job that asks. `canResume: true`: a run gets in `ctx.previous` the last run of the job that did not finish (`failed`, `timeout`, `interrupted`, `abandoned`, `taken-over`) with its last progress, and goes on from its `key` as it decides; after a finished run there is none. The key is the job’s own, written with `setProgress`; a run of such a job that never writes one is warned about once. Without a store only the previous run of the same process is known. `delivery: 'at-least-once'`: on every beat each pod looks at the newest runs of its such jobs, and a `running` run whose heartbeat is older than three beats and that is not its own is claimed under a takeover id (a UUID v5 of the dead run’s id), so one pod wins; it records the old run `taken-over` and runs the job with the trigger `takeover`, the old run’s time and payload; on the records store it waits up to one beat for the dead run’s overlap lock to run out. Only for a job that may run twice; with `canResume` it goes on where the dead pod stopped. It needs a store the pods share (`isShared`), else the start fails with `leyyo.scheduler.at-least-once-without-store`. `misfirePolicy: 'run-once'`: at start, the latest time of the pattern after the newest planned run in the store (`lastScheduled`) runs once with the trigger `misfire`, under the id of that time’s scheduled run, so one pod runs it and a time that did run is not run again; a job with no planned runs has missed nothing. It needs a shared store with `lastScheduled` and a provider with `lastDue` (croner; node-cron looks back at most 31 days), else `leyyo.scheduler.run-once-without-store` or `run-once-not-supported`. `runDue(Job, scheduledAt)` runs a job as the scheduled run of a time and waits for its record (`undefined` when another process has the time): the way in for a trigger from outside, such as a Kubernetes CronJob.",
    examples: [
      {
        id: 'scheduler-resume',
        title: 'Invoice mails that go on where the mail server stopped them',
        intro:
          'At 03:00 the mail server went down after the second invoice. The next night the job sent every invoice again, and two riders got theirs twice. Now the job reads where the last unfinished run stopped and starts after it.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Fqn, ServiceUnavailableError } from '@leyyo/core';
import { BaseScheduler, Scheduler, scheduler, type SchedulerContext } from '@leyyo/scheduler';
import { schedulers } from '@leyyo/scheduler'; // hide
schedulers.attachMemory('main', { memory: { reason: 'an example' } }); // hide

const FQN = defineNamespace('velo.billing');

const rentals = ['R-1', 'R-2', 'R-3', 'R-4'];
const mailServer = { isDown: true };

// src/billing/invoice-mail.scheduler.ts
@Fqn(FQN)
@Scheduler({ pattern: '0 3 * * *', canResume: true })
class InvoiceMailScheduler extends BaseScheduler<{ sent: string[] }> {
  override async run(ctx: SchedulerContext): Promise<{ sent: string[] }> {
    const after = ctx.previous?.progress?.key; // the last rental of the run that did not finish
    const todo = after === undefined ? rentals : rentals.slice(rentals.indexOf(after) + 1);
    const sent: string[] = [];
    for (const rental of todo) {
      if (mailServer.isDown && rental === 'R-3') throw new ServiceUnavailableError('The mail server is down');
      sent.push(rental);
      ctx.setProgress({ current: rentals.indexOf(rental) + 1, total: rentals.length, key: rental }); // after the mail, never before
    }
    return { sent };
  }
}

const night = await scheduler.trigger(InvoiceMailScheduler).finished;
out('night', { status: night.status, progress: night.progress, error: night.error?.name });

mailServer.isDown = false; // the next night
const nextNight = await scheduler.trigger(InvoiceMailScheduler).finished;
out('nextNight', { status: nextNight.status, result: nextNight.result });`,
      },
      {
        id: 'scheduler-misfire',
        title: 'The settlement of a night the service was down',
        intro:
          'A failed deploy kept the billing service down from the evening of 23 November until the morning of the 25th, and the 03:00 settlement of the 24th never ran; finance found the gap a week later. Now the missed time runs once when the service starts. The store already has the run of the 23rd (written into it here, hidden); the provider finds the 24th as the latest time missed since.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Fqn } from '@leyyo/core';
import { BaseScheduler, Scheduler, scheduler, type SchedulerContext } from '@leyyo/scheduler';
import { config, envSource } from '@leyyo/core'; // hide
import { MemoryRecordStore } from '@leyyo/record/testing'; // hide
import { locks } from '@leyyo/lock';
import { LockRecords } from '@leyyo/lock-records';
import { ManualSchedulerProvider } from '@leyyo/scheduler/testing'; // hide
import { SchedulerRecords } from '@leyyo/scheduler-records';

const FQN = defineNamespace('velo.billing');

// src/billing/settlement.scheduler.ts
@Fqn(FQN)
@Scheduler({ pattern: '0 3 * * *', timezone: 'UTC', misfirePolicy: 'run-once' })
class SettlementScheduler extends BaseScheduler<{ day: string }> {
  override async run(ctx: SchedulerContext): Promise<{ day: string }> {
    return { day: ctx.scheduledAt.toISOString().slice(0, 10) }; // the night it is for, not today
  }
}

// src/main.ts
config.load({ sources: [envSource({ env: {} })] }); // hide
await MemoryRecordStore.create('main').attach().connect(); // hide
const store = SchedulerRecords.create().configure({ store: 'main', shouldCreateCollections: true }).attach();
LockRecords.create().configure({ store: 'main' }).attach(); // the settlement cannot overlap, so it holds a lock
// hide-start
await store.open();
const night = new Date('2026-11-23T03:00:00Z');
await store.update({
  job: 'velo.billing.SettlementScheduler', runId: 'run-of-23-november', trigger: 'schedule',
  scheduledAt: night, startedAt: night, finishedAt: night, durationMs: 0, pod: 'velo-billing-1',
  status: 'success', errorCount: 0, correlationId: 'run-of-23-november', isDryRun: false, timezone: 'UTC',
});
const timing = ManualSchedulerProvider.create().attach();
timing.missed = new Date('2026-11-24T03:00:00Z');
scheduler.mount({ jobs: [SettlementScheduler] });
await scheduler.start();
await new Promise((resolve) => setTimeout(resolve, 50));
timing.tick('velo.billing.SettlementScheduler', new Date('2026-11-24T03:00:00Z'));
await new Promise((resolve) => setTimeout(resolve, 50));
// hide-end
// the service starts on the 25th; a late tick of the 24th afterwards runs nothing again
const { items: runs } = await scheduler.history(SettlementScheduler);
out('runs', runs.map((run) => ({ trigger: run.trigger, scheduledAt: run.scheduledAt, status: run.status, result: run.result })));
await scheduler.drain(); // hide`,
      },
    ],
    nest: 'Nothing of it: a pod that dies loses its run, a missed time is lost, and where to go on from is a table and a query of your own.',
  },
  {
    id: 'remote',
    level: 'scale',
    principles: ['least-privilege', 'secure-by-default'],
    label: 'The remote control: commands, the broker, HTTP',
    summary:
      'Every way in goes through one interface, `scheduler.commands` (`SchedulerCommands`): `trigger`, `pause`, `resume`, `enable`, `disable`, `schedule`, `unschedule`, `cancel`, `clear`, `stopAll`, `startAll`, `state`, `jobs`, with jobs named by their FQN and times as ISO strings (`InvalidTimeError`, `InvalidChangeError` for bad ones). A hook transport attached with `scheduler.hook(transport)` brings its command channels (`SCHEDULER_COMMAND_CHANNELS`: `scheduler.trigger-job`, `pause-job`, `resume-job`, `enable-job`, `disable-job`, `schedule-change`, `unschedule-change`, `cancel-run`, `clear-run`, `stop-all`, `start-all`), consumed from the start until the drain: a trigger and a clear `shared` (one pod of the service), every other command `broadcast` (every pod, so a control holds also with the store in memory and only the pod of a run cancels it). Why broadcast for a pause: each pod reads the control before each run, and a pod with no shared store would never hear a pause that reached only one of its siblings; a broadcast group is one group per pod, named after its `HOSTNAME`. `brokerSchedulerCommands(ref)` of `@leyyo/scheduler-broker` takes the same channels as topics (`SCHEDULER_TOPICS`) of a broker of `@leyyo/broker`, as an extension. Both hand the data to `scheduler.runCommand(channel, data)`: a command may name its `service` and runs only where it is missing or equals the service’s own name; `stop-all`, `start-all` and `trigger-job` without it (`SCHEDULER_TARGETED_CHANNELS`) are dropped with a warning; a malformed one is dropped, and a job or a run this process does not have is skipped. With `HUB_VERIFY_KEY` (or `HUB_SIGNING_KEY`) of `@leyyo/core` set, only a command the central application signed runs; without a key, outside production, whoever can write on the channels is trusted. In production (`deployment.environment` of `@leyyo/core`, which is `production` until `DEPLOY_ENV` or `NODE_ENV` states the environment, and not `IS_LOCAL=true`) a command without a key is refused as `unsigned`, and a scheduler that takes commands (a transport of `scheduler.hook`, the broker plug) says so once at start with an error line; the jobs still run as timed. A trigger’s payload reaches the job unchecked (`P` is only a TypeScript type), so a job that takes one checks it. `httpSchedulerApi({ authorize })` of `@leyyo/scheduler-http` opens the endpoints of `SchedulerApi` under `/leyyo/scheduler/...` only when the setup asks for them; `POST .../stop-all` and `.../start-all` take an optional `reason`, as their channels take `{ reason?, by? }`. `authorize(call, ctx)` is required and runs before every route, the reading ones and the event stream too (`false` is 403); a trigger answers 202 with its run id, `start-all` 204. Who did a command over HTTP is the `sub` of the caller’s claims, never the body. Another service calls the endpoints with a `@Remote` class extending `SchedulerApi`.',
    examples: [
      {
        id: 'scheduler-remote',
        title: 'The central panel pauses the rebalancing, then runs it for one station',
        intro:
          'The Galata bridge closed for a marathon, and the vans could not cross. From the central panel, operations paused the rebalancing on every pod, then ran it once for Kadıköy alone. `panel` stands for the HTTP or broker transport the panel writes on (hidden: it keeps the handler of each channel and delivers what the panel sends); the service is `rentals`. The panel signs what it sends with the hub’s key (`hubSigning.sign`, which the central application does), and the deploy gives the service the key to check it (hidden): in production an unsigned command is dropped.',
        kind: 'run',
        logs: false,
        code: `import { BadRequestError, config, defineNamespace, envSource, Fqn, hubSigning, type HookConsumeOptions, type HookTransport } from '@leyyo/core';
import { BaseScheduler, Scheduler, scheduler, SCHEDULER_COMMAND_CHANNELS, type SchedulerContext } from '@leyyo/scheduler';
import { ManualSchedulerProvider } from '@leyyo/scheduler/testing'; // hide
import { schedulers } from '@leyyo/scheduler'; // hide
schedulers.attachMemory('main', { memory: { reason: 'an example' } }); // hide

const FQN = defineNamespace('velo.fleet');

// hide-start
config.load({ sources: [envSource({ env: { HUB_SIGNING_KEY: 'velo-hub-signing-key-of-32-bytes-at-least' } })] });
class PanelTransport implements HookTransport {
  readonly channels = new Map<string, (data: unknown) => Promise<void>>();
  send(): Promise<void> {
    return Promise.resolve();
  }
  request<R>(): Promise<R> {
    return Promise.reject(new BadRequestError('not used here'));
  }
  consume(channel: string, handler: (data: unknown) => Promise<void>, _options?: HookConsumeOptions): Promise<() => Promise<void>> {
    this.channels.set(channel, handler);
    return Promise.resolve(() => Promise.resolve());
  }
  deliver(channel: string, data: unknown): Promise<void> {
    return this.channels.get(channel)?.(data) ?? Promise.resolve();
  }
}
// hide-end
// src/fleet/rebalance.scheduler.ts
@Fqn(FQN)
@Scheduler({ pattern: '0 */2 * * *' })
class RebalanceScheduler extends BaseScheduler<{ moved: number; station: string }, { station?: string }> {
  override async run(ctx: SchedulerContext<{ station?: string }>): Promise<{ moved: number; station: string }> {
    return { moved: 4, station: ctx.payload?.station ?? 'all' }; // P is only a type: a payload from outside is checked by the job
  }
}

const panel = new PanelTransport(); // hide
ManualSchedulerProvider.create().attach(); // hide
// src/main.ts: the transport of the central panel brings its command channels
scheduler.hook(panel);
scheduler.mount({ jobs: [RebalanceScheduler] }); // hide
await scheduler.start(); // hide

// what the panel sends, on scheduler.pause-job (every pod) and scheduler.trigger-job (one pod)
const job = 'velo.fleet.RebalanceScheduler';
await panel.deliver(SCHEDULER_COMMAND_CHANNELS.pauseJob, await hubSigning.sign(SCHEDULER_COMMAND_CHANNELS.pauseJob, { job, reason: 'bridge closed', by: 'panel' }));
const state = await scheduler.state(RebalanceScheduler);
out('state', { isPaused: state.isPaused, pausedBy: state.pause?.by });

await panel.deliver(SCHEDULER_COMMAND_CHANNELS.triggerJob, await hubSigning.sign(SCHEDULER_COMMAND_CHANNELS.triggerJob, { service: 'rentals', job, payload: { station: 'kadikoy' }, by: 'panel' }));
await new Promise((resolve) => setTimeout(resolve, 30)); // hide
const { items: [run] } = await scheduler.history(RebalanceScheduler);
out('run', { trigger: run?.trigger, triggeredBy: run?.triggeredBy, result: run?.result });
await scheduler.drain(); // hide`,
      },
      {
        id: 'scheduler-http',
        title: 'The endpoints for the panel, and a stop-all nobody may call',
        intro:
          'A support agent once stopped every job of the rental service with one click while trying to stop one. Now the endpoints check the caller first; this `authorize` lets every caller read and trigger, and nobody stop everything. `request` is a call of the panel to the running service; the lines that start the service are left out.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Fqn } from '@leyyo/core';
import { HttpServerHost } from '@leyyo/server'; // hide
import { BaseScheduler, Scheduler, SchedulerHost } from '@leyyo/scheduler';
import { ManualSchedulerProvider } from '@leyyo/scheduler/testing'; // hide
import { httpSchedulerApi } from '@leyyo/scheduler-http';
import { testKit } from '@leyyo/test'; // hide
import { schedulers } from '@leyyo/scheduler'; // hide
schedulers.attachMemory('main', { memory: { reason: 'an example' } }); // hide

const FQN = defineNamespace('velo.reports');

@Fqn(FQN)
@Scheduler({ pattern: '0 21 * * *', description: 'The report of the stations' })
class DailyReportScheduler extends BaseScheduler<{ stations: number }> {
  override run(): Promise<{ stations: number }> {
    return Promise.resolve({ stations: 12 });
  }
}

// src/main.ts
const api = httpSchedulerApi({
  authorize: (call) => call.action !== 'stopAll', // the real check reads the caller from ctx
});
// CronerProvider.create().scheduler({ extensions: [api] }).attach();
// hide-start
const app = await testKit.app({
  classes: [HttpServerHost, SchedulerHost, DailyReportScheduler, api.controller],
  setup: () => {
    ManualSchedulerProvider.create().scheduler({ extensions: [api] }).attach();
  },
});
const request = (line: string, body?: unknown) => {
  const [method, path] = line.split(' ') as ['GET' | 'POST', string];
  return app.inject({ method, path, ...(body === undefined ? {} : { body }) });
};
// hide-end

const jobs = await request('GET /leyyo/scheduler/jobs');
const { items } = jobs.body as { items: { job: string; pattern: string }[] };
out('jobs', items.map((item) => ({ job: item.job, pattern: item.pattern })));

const trigger = await request('POST /leyyo/scheduler/jobs/velo.reports.DailyReportScheduler/trigger', {});
out('trigger', trigger.status);

const stopAll = await request('POST /leyyo/scheduler/stop-all', { reason: 'incident' }); // refused by authorize
out('stopAll', stopAll.status);
await app.stop(); // hide`,
      },
      {
        id: 'scheduler-broker',
        title: 'Commands from Kafka, and the endpoints in production',
        intro:
          'In production the panel reaches the pods both ways: commands over Kafka, reads over HTTP with a token. Both are extensions of the setup: opened after the store, closed at the drain.',
        kind: 'code',
        code: `// src/main.ts
import { AUTH_SCHEME } from '@leyyo/core';
import { Remote } from '@leyyo/http';
import { CronerProvider } from '@leyyo/scheduler-croner';
import { brokerSchedulerCommands } from '@leyyo/scheduler-broker';
import { httpSchedulerApi, SchedulerApi } from '@leyyo/scheduler-http';
import { SchedulerRecords } from '@leyyo/scheduler-records';

SchedulerRecords.create().configure({ store: 'main' }).attach();
CronerProvider.create()
  .scheduler({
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
    level: 'scale',
    label: 'Hooks and events',
    summary:
      '`scheduler.hook(hookOrTransport, options?)` attaches what hears the scheduler; only the application attaches, several hooks may be, and nothing is built while none is. A `SchedulerHook` is an object with any of `announced` (at start: service, version, pod and a `JobDeclaration` of each job, so a central server keeps a registry and ignores an older version’s), `started`, `progressed` (on the heartbeat, only when the progress changed), `finished` (also for skipped, cancelled and abandoned runs), `beat` (every heartbeat: the pod and the ids of its running runs), `controlChanged` (a `JobControlAction`: paused, resumed, enabled, disabled, stopped, started, scheduled, unscheduled, applied, with the control after it, `by` and, for `started` and `enabled`, whose reason is not in the control, `reason`) and `drained` (the runs recorded `interrupted`). A call runs after the work it reports, unawaited: a failing hook is logged and changes nothing. A transport (`HookTransport` of `@leyyo/core`: the HTTP transport of `@leyyo/http`, the broker transport of `@leyyo/broker`, or one of your own) gets each event on `scheduler.{event}` in kebab-case (`scheduler.control-changed`) and brings its command channels. `{ keepsHistory: true }` tells that the receiver keeps the history: the store then no longer removes runs older than 30 days.',
    examples: [
      {
        id: 'scheduler-hooks',
        title: 'What the central panel hears of the report service',
        intro:
          'The central panel lists every job of every service and its last run, without asking each service. It hears them through a hook: a hook object and a transport side by side here, from the start to the drain; the transport only notes the channels it is given.',
        kind: 'run',
        logs: false,
        code: `import { BadRequestError, defineNamespace, Fqn, type HookTransport } from '@leyyo/core';
import { BaseScheduler, Scheduler, scheduler } from '@leyyo/scheduler';
import { ManualSchedulerProvider } from '@leyyo/scheduler/testing'; // hide
import { schedulers } from '@leyyo/scheduler'; // hide
schedulers.attachMemory('main', { memory: { reason: 'an example' } }); // hide

const FQN = defineNamespace('velo.reports');

@Fqn(FQN)
@Scheduler({ pattern: '0 21 * * *', description: 'The report of the stations' })
class DailyReportScheduler extends BaseScheduler<{ stations: number }> {
  override run(): Promise<{ stations: number }> {
    return Promise.resolve({ stations: 12 });
  }
}

// src/main.ts
scheduler.hook({
  announced: (e) => {
    out('announced', { service: e.service, jobs: e.jobs.map((j) => \`\${j.job} \${j.pattern}\`) });
  },
  started: (run) => {
    out('started', run.trigger);
  },
  finished: (run) => {
    out('finished', run.status);
  },
  controlChanged: (e) => {
    out('controlChanged', { action: e.action, by: e.by });
  },
  drained: (e) => {
    out('drained', e.interruptedRunIds);
  },
});

const channels = new Set<string>();
const transport: HookTransport = {
  send: (channel) => { channels.add(channel); return Promise.resolve(); },
  request: () => Promise.reject(new BadRequestError('not used here')),
  consume: () => Promise.resolve(() => Promise.resolve()),
};
scheduler.hook(transport, { keepsHistory: true }); // the panel keeps the history: no purge after 30 days here

ManualSchedulerProvider.create().attach(); // hide
scheduler.mount({ jobs: [DailyReportScheduler] }); // hide
await scheduler.start(); // hide
await scheduler.trigger(DailyReportScheduler).finished;
await scheduler.pause(DailyReportScheduler, { reason: 'holiday', by: 'ops' });
await scheduler.drain();
await new Promise((resolve) => setTimeout(resolve, 20)); // hide

out('channels', [...channels]);`,
      },
    ],
    nest: 'Events of your own with `EventEmitter2` around each `@Cron` method; nothing tells a central server which jobs a service has.',
  },
  {
    id: 'kubernetes',
    level: 'scale',
    principles: ['12f-12'],
    label: 'Kubernetes CronJobs and the one job mode',
    summary:
      "`K8sCronJobProvider` of `@leyyo/scheduler-k8s` times nothing: each job with a pattern is a CronJob that starts the service’s image in the one job mode, so heavy jobs leave the API pods (which still take manual triggers and the remote control). Its `check` takes the schedule of Kubernetes only: five fields (lists, ranges, steps, `*`, `?`, month and day names) or a descriptor (`@daily`, `@hourly`, ...); seconds and a `TZ=` prefix are refused (`*/30 * * * * *` is `leyyo.scheduler.invalid-pattern` with the `problem` `6 fields, not 5`), the time zone is the CronJob’s `timeZone`. `jobs` lists what the CronJobs are made from (FQN, pattern, time zone), filled when the scheduler starts. The one job mode is the task `scheduler.run-job <job FQN> [<scheduled time>]` of `@leyyo/core`: the CronJob sets `LEYYO_TASK` and `LEYYO_TASK_ARGS`, the application starts without serving, the task (`runJobTask`) runs the job through `scheduler.runDue`, and the process exits. The run is the `schedule` run of its time: claimed in the store, so a time Kubernetes starts twice runs once (the second `runJobTask.run` answers `undefined`), and skipped when the job is paused, disabled or stopped; only the store is opened, so the pod takes no commands. Without a time the run is the one of the minute the pod started, since a pod cannot read the time its CronJob scheduled. A run that ends `failed`, `timeout`, `interrupted` or `cancelled`, or is skipped because the store cannot be reached, fails the task with `RunFailedError`, so the Job is marked failed; at its `timeoutMs` the run is recorded `timeout` and the task fails at once, also when the job ignores its signal. `misfirePolicy: 'run-once'` is refused with this provider (`leyyo.scheduler.run-once-not-supported`): missed times are the CronJob’s `startingDeadlineSeconds`.",
    examples: [
      {
        id: 'scheduler-k8s',
        title: 'The nightly settlement leaves the API pods',
        intro:
          'The settlement takes twenty minutes of CPU, and while it ran on an API pod the rental endpoints of that pod slowed down. Now Kubernetes starts a pod of the same image for it at 03:00, which runs the job and exits. The task runs here as Kubernetes would start it, with `LEYYO_TASK=scheduler.run-job` and the job and its time in `LEYYO_TASK_ARGS`.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Fqn } from '@leyyo/core';
import { BaseScheduler, Scheduler } from '@leyyo/scheduler';
import { K8sCronJobProvider, runJobTask } from '@leyyo/scheduler-k8s';
import { schedulers } from '@leyyo/scheduler'; // hide
schedulers.attachMemory('main', { memory: { reason: 'an example' } }); // hide

const FQN = defineNamespace('velo.billing');

@Fqn(FQN)
@Scheduler({ pattern: '0 3 * * *', timezone: 'Europe/Istanbul' })
class SettlementScheduler extends BaseScheduler<{ settled: number }> {
  override run(): Promise<{ settled: number }> {
    return Promise.resolve({ settled: 38 });
  }
}

K8sCronJobProvider.create().attach(); // main.ts, with SchedulerRecords.create().configure({ store: 'main' }).attach()

// LEYYO_TASK_ARGS='["velo.billing.SettlementScheduler","2026-11-25T00:00:00Z"]'
const run = await runJobTask.run(['velo.billing.SettlementScheduler', '2026-11-25T00:00:00Z']);
out('run', { trigger: run?.trigger, scheduledAt: run?.scheduledAt, status: run?.status, result: run?.result });`,
      },
      {
        id: 'scheduler-cronjob',
        title: 'The CronJob of the settlement',
        intro:
          'Written by DevOps from `jobs` of the provider; the image is the service’s own, so the job runs the code of the release it belongs to.',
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
    id: 'platform-cron',
    level: 'scale',
    label: 'A platform cron',
    summary:
      '`SchedulerHost` adds the round `leyyo.scheduler` to `scheduledRounds` of `@leyyo/core` at bootstrap and removes it at shutdown; the round runs `scheduler.runTick(tick.at, tick.cron)`. The application never calls `runTick` itself: a Workers `scheduled` handler or the entry of a Kubernetes CronJob calls only `scheduledRounds.run({ at, cron, deadline, waitUntil })`, which runs the rounds of every package (the scheduled entry point page, /scheduled-entry-point/). A tick stands for its minute (`at` is cut to the minute): a job is due when the timing provider’s `matches(pattern, timezone, at)` says its pattern has that minute’s first second, in the job’s own time zone. Each run is the scheduled run of that minute, with its run id and its claim, so a tick sent twice, two isolates or pods, or a pod whose timer fired at the same minute run the job once: the round is added always, also next to a provider that times jobs in the process, and a minute a timer already ran is not run twice. Paused, disabled and stopped jobs are recorded `skipped`, a lazy job is imported by the one that won the claim, and the tick also does the beat (the takeover of dead runs of `at-least-once` jobs). Without jobs a tick does nothing; in the worker of an isolated job no round is added.',
    examples: [
      {
        id: 'scheduler-platform-cron',
        title: 'The scheduler on a Worker’s cron trigger',
        source: 'scheduler-mono workspaces/base/README.md "A platform cron"',
        intro:
          'The Worker’s cron trigger fires every minute. The handler starts the application on its first call and hands the tick over; the round of the scheduler runs the jobs due in that minute, next to the rounds of the other packages.',
        kind: 'code',
        code: `// src/worker.ts: wrangler.toml's [triggers] crons = ["* * * * *"]
import { config, lifecycle, scheduledRounds } from '@leyyo/core';

export default {
  async scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext) {
    if (!config.isLoaded) {
      config.load({ env });
      await lifecycle.start();
    }
    await scheduledRounds.run({
      at: new Date(controller.scheduledTime),
      cron: controller.cron,
      waitUntil: ctx.waitUntil.bind(ctx),
    });
  },
};`,
        result:
          'Each tick runs the jobs whose pattern has that minute, once across isolates and pods; a CronJob entry does the same with one tick per run and exits with 1 when a round failed.',
      },
    ],
    nest: '`@nestjs/schedule` needs a running process; on a platform cron the handler calls the job by hand, with no claim against a second run.',
  },
  {
    id: 'production',
    level: 'scale',
    principles: ['12f-3', '12f-9'],
    label: 'Settings, the drain and metrics',
    summary:
      '`SchedulerConfig` (`leyyo.scheduler.SchedulerConfig`) reads the numbers of the setup from the environment and the config files: `SCHEDULER_MAX_CONCURRENCY`, `SCHEDULER_SHUTDOWN_WAIT_MS`, `SCHEDULER_CLOSE_TIMEOUT_MS`, `SCHEDULER_OPEN_TIMEOUT_MS` and `SCHEDULER_HEARTBEAT_MS`. What `.scheduler({ ... })` gives in code wins; they are read when the scheduler starts, so a change needs a restart, and a value that is not a positive integer (a time at most 2 147 483 647 ms; `0` allowed for the open timeout: no limit) fails the load with `ConfigLoadError`. The store opens with retries (`openRetry`, `DEFAULT_SCHEDULER_OPEN_RETRY`: 5 tries after the first, from 500 ms doubling up to 10 s), so a database that comes up a few seconds after the service does not fail the start; a failed opening is forgotten and the next call tries again. A developer error is not retried: a store named after a record store that is not attached (`leyyo.record.store.not-found`), one without a clock or expiry (`leyyo.record.store.no-capability`) or one whose collections the deploy has not made (`leyyo.record.missing-collection`) fails the start at the first try, since waiting fifteen seconds would only delay the same error. Each command channel and extension is waited for up to `openTimeoutMs` at start and `closeTimeoutMs` at the drain; one that takes longer is logged and left behind, never holding the runs or the readiness. `scheduler.drainBudgetMs` is the longest a drain may take (80 s with the defaults); `SchedulerHost` tells it to `drainNeeds` of `@leyyo/core`, and the shutdown of `@leyyo/app-infra` warns at start when `INFRA_FORCE_EXIT_AFTER_MS` is shorter. The scheduler adds no health check of its own. `schedulerMetrics` counts `scheduler_runs_total{job, status}` (every final status, skipped and cleared runs too) and measures `scheduler_run_duration_seconds{job}` and `scheduler_run_errors_total{job, name}` for executed runs, through `metricFactory` of `@leyyo/core`: they show on the metrics endpoint once `@leyyo/app-infra` is imported. Each run writes its call fields into its `cron` context, `cronCall` (`job`, `runId`, `attempt`, `scheduledAt`), never propagated. A process that imports the package without a job and without a provider (to read `SCHEDULER_COMMAND_CHANNELS` or the command types) starts nothing: no store, no timer, no event (`scheduler.isConfigured`).',
    examples: [
      {
        id: 'scheduler-production',
        title: 'What the dashboards see of the invoice run',
        intro:
          'Finance asked for an alert when invoices fail. The metrics of the run carry the job and the error class, and the run’s context says which job it is. A recorder (hidden) stands for `@leyyo/app-infra` and its metrics endpoint.',
        kind: 'run',
        logs: false,
        code: `import { BadRequestError, defineNamespace, Fqn } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing'; // hide
import { BaseScheduler, cronCall, Scheduler, scheduler, type SchedulerContext } from '@leyyo/scheduler';
import { schedulers } from '@leyyo/scheduler'; // hide
schedulers.attachMemory('main', { memory: { reason: 'an example' } }); // hide

const FQN = defineNamespace('velo.billing');

@Fqn(FQN)
@Scheduler({ onError: 'continue' })
class InvoiceScheduler extends BaseScheduler<{ sent: number }> {
  override async run(ctx: SchedulerContext): Promise<{ sent: number }> {
    out('cronCall', { job: cronCall.job, attempt: cronCall.attempt }); // the call fields of this run, for its log lines
    ctx.addError(new BadRequestError('The card was declined'), { ref: 'R-2' });
    return { sent: 2 };
  }
}

const infra = testTool.infra().plug(); // hide
await scheduler.trigger(InvoiceScheduler).finished;

out('scheduler_runs_total', infra.metrics.get('scheduler_runs_total')?.calls.map((call) => call.labels));
out('scheduler_run_errors_total', infra.metrics.get('scheduler_run_errors_total')?.calls.map((call) => call.labels));
out('drainBudgetMs', scheduler.drainBudgetMs);`,
      },
    ],
    nest: 'Settings, retries, metrics and the shutdown wait are code of your own around `@nestjs/schedule`; `enableShutdownHooks` stops the timers, not the runs.',
  },
  {
    id: 'own-provider',
    level: 'extend',
    principles: ['solid-o', 'solid-l'],
    label: 'A timing provider of your own',
    summary:
      "A timing library becomes a provider by extending `SchedulerProvider` (its area is `scheduler`, one per process) with `check(pattern, timezone)` (throws `DeveloperError` `leyyo.scheduler.invalid-pattern`), `addJob(job)` (a `SchedulerProviderJob`: `id`, `pattern`, `timezone`, `due(scheduledAt)`), `start()`, `stop()` and `native`, and optionally `lastDue(pattern, timezone, after, before)` for `misfirePolicy: 'run-once'`. Its setup is a `SchedulerSetup` (a subclass adds the library’s own method, as `CronerSetup.croner` does) made by a static `create(name?)`; the constructor passes `options.scheduler` to the base, which checks the numbers (`leyyo.scheduler.invalid-options`) and holds `store`, `extensions`, `maxConcurrency`, `shutdownWaitMs`, `closeTimeoutMs`, `openTimeoutMs`, `heartbeatMs` and `openRetry`. A provider only says that a job is due, with the time of the pattern, never of the call: the claim, the overlap check, the limits, the context and the record are the scheduler’s. `schedulerSuite(file, create)` of `@leyyo/scheduler-testing` is the behaviour every provider passes (whole seconds, nothing after `stop`, an invalid pattern, the options, `lastDue`); packages written outside Leyyo are named `leyyo-scheduler-<tech>`.",
    examples: [
      {
        id: 'scheduler-own-provider',
        title: 'A provider for a timing service of the platform',
        intro:
          'Velo’s hosting platform has a timer service of its own that calls the pods at planned times, and the team wanted no second clock in the pods. The provider takes descriptors only, and the platform calls `fire` with the planned time; here the code calls it.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, DeveloperError, Fqn, type ProviderFactory } from '@leyyo/core';
import { BaseScheduler, Scheduler, scheduler, SchedulerProvider, SchedulerSetup, type SchedulerProviderJob, type SchedulerSetupOptions } from '@leyyo/scheduler';
import { schedulers } from '@leyyo/scheduler'; // hide
schedulers.attachMemory('main', { memory: { reason: 'an example' } }); // hide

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
scheduler.mount({ jobs: [HourlyUsageScheduler] });
await scheduler.start();

timer.fire('velo.reports.HourlyUsageScheduler', new Date('2026-11-25T10:00:00Z'));
await new Promise((resolve) => setTimeout(resolve, 30)); // hide
const { items: [run] } = await scheduler.history(HourlyUsageScheduler);
out('run', { trigger: run?.trigger, scheduledAt: run?.scheduledAt, status: run?.status, result: run?.result });
await scheduler.drain(); // hide`,
      },
      {
        id: 'scheduler-provider-suite',
        title: 'The shared suite in the provider’s tests',
        intro: 'A Vitest file of the provider’s package.',
        kind: 'code',
        code: `import { schedulerSuite } from '@leyyo/scheduler-testing';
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
    level: 'extend',
    principles: ['solid-d'],
    label: 'A store and a plug of your own',
    summary:
      "A store on a database the record stores already reach needs none of this: the records store is such a store, a few calls on the system records of `@leyyo/record`. For anything else a store implements `SchedulerStore`: `name`, `isShared` (whether the pods share it; `at-least-once` needs it, and a store that leaves it out is taken as shared), `hasOverlapCheck` (whether its `claim` keeps a job that cannot overlap apart itself; a store that leaves it out does, and needs no lock store, while one that says `false` only inserts and leaves the overlap to the lock `scheduler:running:<job>` of `@leyyo/lock`, as the records store does), `open()`, `claim(record, options)` answering a `ClaimOutcome` (`claimed`, `taken`, or `overlap` with the record written `skipped`), atomic also across run ids for a job that cannot overlap, `update(record)` (an ended record never goes back to `running`), `findRun`, `listRuns(job, page)` (newest first, a `RunPage`), `findControl`, `setControl`, `purge(before)`, and optionally `claimChange(claim)` (a due timed change applied once) and `lastScheduled(job)` (for `misfirePolicy: 'run-once'`). The application attaches it with `schedulers.attach(name, store)`, as `main` for the scheduler to read it. `memorySchedulerStore()` is the store `schedulers.attachMemory()` makes: one process, lost on restart, at most `maxRunsPerJob` (100, `DEFAULT_MAX_RUNS_PER_JOB`) runs per job. `storedControlCodec.fromStored(parts)` turns the JSON parts of a control (times as ISO strings, `StoredControlParts`) back into a `JobControl` with dates, for a store that keeps the control as JSON. `schedulerStoreSuite(file, create)` of `@leyyo/scheduler-testing` is the behaviour every store passes. A plug package resolves what it is given with `plugs.resolve(ref, kind)`, where a `PlugKind` says how its pool finds an object by name (`find`) and how to recognise one (`is`); `plugs.isFactory(ref, kind)` tells a function to be called at every use (a connection per tenant) from an object. A name with nothing behind it is `leyyo.scheduler.plug-not-found`, an object or token of another kind `leyyo.scheduler.plug-wrong-kind`.",
    examples: [
      {
        id: 'scheduler-own-store',
        title: 'A store that shows its claims',
        intro:
          'Before writing a Redis store (for a team whose Redis keeps its data), the developer wrapped the memory store to see what the scheduler asks of a store: one time comes twice, the first claim wins, the second is taken.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Fqn } from '@leyyo/core';
import { BaseScheduler, memorySchedulerStore, Scheduler, scheduler, schedulers, type ClaimOutcome, type SchedulerStore } from '@leyyo/scheduler';
import { ManualSchedulerProvider } from '@leyyo/scheduler/testing'; // hide

const FQN = defineNamespace('velo.fleet');

const claims: ClaimOutcome[] = [];
const memory = memorySchedulerStore();
const counting: SchedulerStore = {
  ...memory,
  name: 'counting',
  open: () => memory.open(),
  claim: async (record, options) => {
    const outcome = await memory.claim(record, options);
    claims.push(outcome);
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

// src/main.ts, beside CronerProvider.create().attach()
schedulers.attach('main', counting);
const timing = ManualSchedulerProvider.create().attach(); // hide
scheduler.mount({ jobs: [RebalanceScheduler] }); // hide
await scheduler.start(); // hide

// 08:00, on two pods
timing.tick('velo.fleet.RebalanceScheduler', new Date('2026-11-25T08:00:00Z')); // hide
timing.tick('velo.fleet.RebalanceScheduler', new Date('2026-11-25T08:00:00Z')); // hide
await new Promise((resolve) => setTimeout(resolve, 30)); // hide

out('claims', claims);
await scheduler.drain(); // hide`,
      },
      {
        id: 'scheduler-store-suite',
        title: 'The shared suite in the store’s tests',
        intro: 'A new, opened and empty store for each test.',
        kind: 'code',
        code: `import { schedulerStoreSuite } from '@leyyo/scheduler-testing';
import { redisSchedulerStore } from '../src/redis-store.ts';

schedulerStoreSuite(1, async () => {
  const store = redisSchedulerStore(await freshDatabase());
  await store.open();
  return store;
});`,
        result:
          'The suite checks the first claim of an id winning, overlaps and stale heartbeats, every field of a record kept, newest-first pages, controls with their switches and timed changes, the purge, `lastScheduled` and `claimChange` when the store has them, three claims at once giving one, and a late heartbeat never reopening an ended run; a store with `hasOverlapCheck: false` skips the overlap tests.',
      },
    ],
    nest: 'No contract: each project writes its own lock and history table and the code that ties them to `@Cron`.',
  },
  {
    id: 'extensions',
    level: 'extend',
    label: 'An extension of your own',
    summary:
      'Whatever works with the scheduler from outside and lives as long as it does is a `SchedulerExtension`, given in `.scheduler({ extensions: [...] })`: `name` (for the logs), `open()` (called once when the scheduler opens, after the store, and waited for up to `openTimeoutMs`; one that fails within it fails the opening, one that takes longer is logged and the start goes on) and optionally `close()` (at the drain, after the runs are aborted and while they end, within `closeTimeoutMs`). An extension never opens twice at once, and a failed opening closes the extensions it opened, so the next call tries again. The broker commands and the HTTP endpoints are extensions; one of your own calls `scheduler.commands` for what it is asked, or `scheduler.runCommand(channel, data)` for data in the form of the command channels, which checks the signature, the target service and the data the same way on every path. A run triggered over HTTP takes the request’s `Correlation-Id`, so the click and the job’s last log line share one id; `scheduler.trigger(Job, { correlationId })` does the same for an extension of your own.',
    examples: [
      {
        id: 'scheduler-extension',
        title: 'Commands from the operations chat',
        intro:
          'At night the operations team lives in its chat, not in the panel. A `/pause` or `/run` message there now reaches the scheduler, with the author as the one who did it. The chat client is a stand-in (hidden); the extension turns its messages into commands.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Fqn } from '@leyyo/core';
import { BaseScheduler, Scheduler, scheduler, type SchedulerExtension } from '@leyyo/scheduler';
import { ManualSchedulerProvider } from '@leyyo/scheduler/testing'; // hide
import { schedulers } from '@leyyo/scheduler'; // hide
schedulers.attachMemory('main', { memory: { reason: 'an example' } }); // hide

const FQN = defineNamespace('velo.reports');

// hide-start
const chat = {
  handler: undefined as ((text: string, author: string) => Promise<void>) | undefined,
  listen(handler: (text: string, author: string) => Promise<void>): void { this.handler = handler; },
  stop(): void { this.handler = undefined; },
};
// hide-end
class ChatCommands implements SchedulerExtension {
  readonly name = 'chat-commands';

  open(): Promise<void> {
    chat.listen(async (text, author) => {
      const [verb, job] = text.split(' ');
      if (verb === '/pause' && job !== undefined) await scheduler.commands.pause(job, { reason: 'from the chat', by: author });
      if (verb === '/run' && job !== undefined) await scheduler.commands.trigger(job, { by: author });
    });
    out('opened', this.name);
    return Promise.resolve();
  }

  close(): Promise<void> {
    chat.stop();
    out('closed', this.name);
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

// src/main.ts: CronerProvider.create().scheduler({ extensions: [new ChatCommands()] }).attach();
ManualSchedulerProvider.create().scheduler({ extensions: [new ChatCommands()] }).attach(); // hide
scheduler.mount({ jobs: [DailyReportScheduler] }); // hide
await scheduler.start(); // hide

// emma writes in the chat
await chat.handler?.('/pause velo.reports.DailyReportScheduler', 'emma');
await chat.handler?.('/run velo.reports.DailyReportScheduler', 'emma');
await new Promise((resolve) => setTimeout(resolve, 30)); // hide

const state = await scheduler.commands.state('velo.reports.DailyReportScheduler');
out('state', { isPaused: state.isPaused, pausedBy: state.pause?.by, last: { trigger: state.last?.trigger, triggeredBy: state.last?.triggeredBy, status: state.last?.status } });
await scheduler.drain();`,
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
    does: '`false`; a run due while the previous one goes on (on any pod, with a store) is skipped (`overlap`); on the records store it needs a lock store',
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
    member: 'mount({ jobs?, container? }), start(), drain()',
    does: 'what `SchedulerHost` calls on ready and at shutdown (`mount` with the jobs of the container of its application); `jobs`, `isConfigured`, `drainBudgetMs`',
  },
];
