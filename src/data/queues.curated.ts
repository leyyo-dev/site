/**
 * The job queue page (`/queues/`), in four parts: a connection, jobs and workers, workers
 * and dispatchers, delays, priorities and keys; retries and failed jobs, a job that takes too long,
 * what a driver can do (throttles, debounces, groups, rate limits, flows), names and versions, the
 * errors and an optional connection, the drivers, health and hooks; a driver of your own. The
 * examples run on `QueueMemory` of `@leyyo/queue/testing` (nothing to install). Each example's
 * code is run as it is by `npm run examples:generate queues`
 * (`commands/examples.cjs`); its outputs go into `queues.generated.json`.
 *
 * The page draws the examples `natural` (`src/components/natural.ts`): each `out('label', expr);`
 * is shown as `console.log(expr);`, so an example reads as an application's code, one scenario
 * each; lines of the test harness end with `// hide`. Edge cases and misuse errors are told in
 * the summary.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const QUEUES_SECTIONS: readonly PiiSink[] = [
  {
    id: 'connect',
    principles: ['12f-4', '12f-8'],
    level: 'beginner',
    label: 'A connection, jobs and workers',
    summary:
      'A job queue holds work for later and gives each job to one worker of all the pods of a service: send a welcome mail, build a monthly report, resize a photo. The request answers at once, the work is done in the background, at the pace the workers can take, and a pod that dies leaves its job to another. A connection is set up once in `main.ts` with its driver, `QueuePgboss.configure(QUEUE_PGBOSS_CONFIG).attach()` (pg-boss on the PostgreSQL the service has is the default); `QueueHost` opens it, starts the workers, and stops them before it closes. `add(queue, { data })` adds a job and answers its id; `process({ queue, handler, concurrency })` runs them, each in a context with the correlation id of the call that added it; `findJob` tells where a job is. Queues are named `<domain>.<command>`.',
    examples: [
      {
        id: 'queues-connect',
        title: 'Receipts mailed in the background',
        intro:
          'The memory queue of `@leyyo/queue/testing` stands for BullMQ here, which keeps progress and job states; pg-boss keeps no progress, SQS and QStash neither (`hasProgress`, `hasJobState`), and the rest of the code runs on each.',
        kind: 'run',
        logs: false,
        code: `import { QueueHost, queues } from '@leyyo/queue';
import { QueueMemory } from '@leyyo/queue/testing';
import { testKit } from '@leyyo/test';

// main.ts: QueuePgboss.configure(QUEUE_PGBOSS_CONFIG).attach();
const app = await testKit.app({ classes: [QueueHost], setup: () => { QueueMemory.configure({}).attach(); } });
const queue = queues.get();

await queue.process({
  queue: 'mails.send-receipt',
  concurrency: 2,
  handler: async (job) => {
    const { rentalId } = job.data as { rentalId: string; to: string };
    await job.progress(50);
    out('sending', { rentalId, attempt: job.attempt });
  },
});

const jobId = await queue.add('mails.send-receipt', { data: { rentalId: 'r-1001', to: 'ada@example.com' } });
await (queue as QueueMemory).drain(); // hide

const job = await queue.findJob('mails.send-receipt', jobId);
out('job', { state: job?.state, attempts: job?.attempts, progress: job?.progress });
await app.stop(); // hide`,
      },
    ],
    nest: '`@nestjs/bullmq` with `@Processor` classes and `Queue.add(...)`, on Redis only; retries, time limits and the correlation id written by hand.',
  },
  {
    id: 'workers',
    principles: ['inversion-of-control'],
    level: 'beginner',
    label: 'Workers and dispatchers',
    summary:
      "The declarative side: a `@Worker` class runs jobs with its `@OnJob` methods, through the handler pipeline of the core (`@Input`, middleware, limits), with the job in the handler context (`ctx.get(QUEUE_JOB)`: id, try, headers, progress); a `@Dispatcher` class adds jobs with its `@Enqueue` methods, whose data is checked before it is added, by `@Input` or, without it, against the method’s input recorded in `types.json` by `leyyo gen`, as a worker checks it: data that does not fit is a `ValidationError`, so a malformed job is never queued. A job whose data fails `@Input` in a worker fails at once, without retries. Workers start at bootstrap and stop at shutdown; in a task of `leyyo run` the connections open but no worker starts. The interface form is the suggested one: no class and no decorator to keep in step with the type, the TypeScript type is the contract that `leyyo gen` records, and an interface in the service's types package is the very type a front end imports, so both sides check one shape. Under the example the TypeScript and the JavaScript it becomes stand side by side: the interface leaves no trace at run time, and `types.json` keeps its shape.",
    examples: [
      {
        id: 'queues-workers',
        title: 'A dispatcher of reports and its worker',
        intro:
          'Both are classes of the application; `app` stands for the running service, with the queue in memory.',
        kind: 'run',
        logs: false,
        compiled: 'reports',
        code: `import { Field, Input, Output, type HandlerContext } from '@leyyo/core';
import { Dispatcher, Enqueue, OnJob, QUEUE_JOB, QueueHost, Worker, enqueued, queues, type DispatchOptions } from '@leyyo/queue';
import { QueueMemory } from '@leyyo/queue/testing'; // hide
import { Max, Min } from '@leyyo/rule-validator';
import { testKit } from '@leyyo/test'; // hide

class BuildReportDto {
  @Field('string') shop!: string;
  @Field('leyyo.core.Integer') @Min(1) @Max(12) month!: number;
}

@Worker()
class ReportWorker {
  @OnJob('reports.build-monthly', { concurrency: 2 })
  @Input(BuildReportDto)
  @Output('undefined')
  async build(report: BuildReportDto, ctx: HandlerContext): Promise<void> {
    out('building', { shop: report.shop, month: report.month, attempt: ctx.get(QUEUE_JOB).attempt });
  }
}

@Dispatcher()
class ReportDispatcher {
  @Enqueue('reports.build-monthly')
  @Input(BuildReportDto)
  monthly(report: BuildReportDto, options?: DispatchOptions): Promise<string> {
    return enqueued(report, options); // replaced by @Dispatcher
  }
}
// compiled-end

const app = await testKit.app({ classes: [QueueHost, ReportWorker, ReportDispatcher], setup: () => { QueueMemory.configure({}).attach(); } }); // hide

await app.get(ReportDispatcher).monthly({ shop: 'kadikoy', month: 11 });
await (queues.get() as QueueMemory).drain(); // hide
await app.stop(); // hide`,
      },
      {
        id: 'queues-workers-interface',
        title: 'The same job as an interface (suggested)',
        intro:
          'No `@Input`, no `@Output`: `leyyo gen` records the parameter and the return type of each method, so the dispatcher checks a job before it is queued and the worker when it runs it, against the interface.',
        kind: 'run',
        logs: false,
        compiled: 'reports',
        code: `import { defineNamespace, Fqn, ValidationError, type HandlerContext } from '@leyyo/core';
import { Dispatcher, Enqueue, OnJob, QUEUE_JOB, QueueHost, Worker, enqueued, queues, type DispatchOptions } from '@leyyo/queue';
import { QueueMemory } from '@leyyo/queue/testing'; // hide
import type { Integer, PlainText } from '@leyyo/rule-types';
import { testKit } from '@leyyo/test'; // hide

const FQN = defineNamespace('velo.reports');

export interface BuildReport {
  shop: PlainText;
  month: Integer<{ min: 1; max: 12 }>;
}

@Fqn(FQN)
@Worker()
export class ReportWorker {
  @OnJob('reports.build-monthly', { concurrency: 2 })
  async build(report: BuildReport, ctx: HandlerContext): Promise<void> {
    out('building', { shop: report.shop, month: report.month, attempt: ctx.get(QUEUE_JOB).attempt });
  }
}

@Fqn(FQN)
@Dispatcher()
export class ReportDispatcher {
  @Enqueue('reports.build-monthly')
  monthly(report: BuildReport, options?: DispatchOptions): Promise<string> {
    return enqueued(report, options); // replaced by @Dispatcher
  }
}
// compiled-end

const app = await testKit.app({ classes: [QueueHost, ReportWorker, ReportDispatcher], setup: () => { QueueMemory.configure({}).attach(); } }); // hide

await app.get(ReportDispatcher).monthly({ shop: 'kadikoy', month: 11 });
try {
  await app.get(ReportDispatcher).monthly({ shop: 'kadikoy', month: 13 });
} catch (e) {
  out('refused', (e as ValidationError).items.map((item) => \`\${String(item.params['path'])}: \${item.message}\`));
}
await (queues.get() as QueueMemory).drain(); // hide
await app.stop(); // hide`,
      },
      {
        id: 'queues-workers-refused',
        title: 'The month 13',
        intro: 'The dispatcher checks the data before it is added; nothing is queued for it.',
        kind: 'run',
        logs: false,
        code: `import { Field, Input } from '@leyyo/core';
import { Dispatcher, Enqueue, QueueHost, enqueued, type DispatchOptions } from '@leyyo/queue';
import { QueueMemory } from '@leyyo/queue/testing';
import { Max, Min } from '@leyyo/rule-validator';
import { testKit } from '@leyyo/test';

class BuildReportDto {
  @Field('string') shop!: string;
  @Field('leyyo.core.Integer') @Min(1) @Max(12) month!: number;
}

@Dispatcher()
class ReportDispatcher {
  @Enqueue('reports.build-monthly')
  @Input(BuildReportDto)
  monthly(report: BuildReportDto, options?: DispatchOptions): Promise<string> {
    return enqueued(report, options);
  }
}

const app = await testKit.app({ classes: [QueueHost, ReportDispatcher], setup: () => { QueueMemory.configure({}).attach(); } });

try {
  await app.get(ReportDispatcher).monthly({ shop: 'moda', month: 13 });
} catch (e) {
  out('error', (e as Error).name);
}
await app.stop(); // hide`,
      },
    ],
    nest: '`@Processor` and `@Process` of `@nestjs/bullmq`; a job’s data is checked by hand, if at all.',
  },
  {
    id: 'scheduling',
    level: 'beginner',
    label: 'Delays, priorities and keys',
    summary:
      '`delayMs` runs a job no sooner than that (a reminder in an hour); `priority` (0 to `MAX_PRIORITY`, higher first) lets an urgent job pass the others; `key` adds a job once until that job is finished, and an add of the same key answers its id again, so a double click or a retried request does not queue the work twice. A driver says what its system cannot do (`hasPriority`, `hasProgress`, `hasJobState`, `hasUniqueKey`), and a call it cannot keep is refused instead of ignored.',
    examples: [
      {
        id: 'queues-scheduling',
        title: 'An urgent repair and a later reminder',
        intro:
          'The inspections are queued before the worker starts, so their order shows: the urgent one first, the delayed one last.',
        kind: 'run',
        logs: false,
        code: `import { QueueHost, queues } from '@leyyo/queue';
import { QueueMemory } from '@leyyo/queue/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [QueueHost], setup: () => { QueueMemory.configure({}).attach(); } });
const queue = queues.get();

await queue.add('fleet.inspect-bike', { data: { bikeId: 'b-21', reason: 'routine' } });
await queue.add('fleet.inspect-bike', { data: { bikeId: 'b-17', reason: 'brakes reported' }, priority: 10 });
await queue.add('fleet.inspect-bike', { data: { bikeId: 'b-30', reason: 'reminder' }, delayMs: 150 });
await queue.add('fleet.inspect-bike', { data: { bikeId: 'b-44', reason: 'flat tyre' } });

const inspected: string[] = [];
await queue.process({
  queue: 'fleet.inspect-bike',
  handler: async (job) => {
    inspected.push((job.data as { bikeId: string }).bikeId);
  },
});
for (let i = 0; i < 400 && inspected.length < 4; i++) await new Promise((resolve) => setTimeout(resolve, 5)); // hide

out('inspected', inspected);
await app.stop(); // hide`,
      },
      {
        id: 'queues-scheduling-key',
        title: 'A double click',
        intro:
          'The same key while the first job is unfinished: the second add answers the id of the first.',
        kind: 'run',
        logs: false,
        code: `import { QueueHost, queues } from '@leyyo/queue';
import { QueueMemory } from '@leyyo/queue/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [QueueHost], setup: () => { QueueMemory.configure({}).attach(); } });
const queue = queues.get();

const inspection = { data: { bikeId: 'b-44', reason: 'flat tyre' }, key: 'inspect-b-44' };
const jobId = await queue.add('fleet.inspect-bike', inspection);
const jobIdOfSecondClick = await queue.add('fleet.inspect-bike', inspection);

out('jobId', jobId);
out('jobIdOfSecondClick', jobIdOfSecondClick);
await app.stop(); // hide`,
      },
    ],
    nest: 'Options of BullMQ’s `add` (`delay`, `priority`, `jobId`), Redis only.',
  },
  {
    id: 'retries',
    principles: ['retry-backoff', 'graceful-degradation'],
    level: 'expert',
    label: 'Retries, and jobs that failed for good',
    summary:
      'A rejection is a failed try: the job is tried again (`retries`, 3), after `retryDelayMs` (1 s), doubled before each further try with `isBackoff`; a job may give its own. A `ValidationError` fails it at once. After its last try a job stays `failed` in the queue (`JobState`: `waiting`, `delayed`, `active`, `completed`, `failed`, listed in that order by `JobStateItems` for a filter or a dashboard), where `listFailed` lists them with the name of the last error (the memory queue keeps no list of them: its `hasFailedJobs` is false), `retryFailed` runs them again with all their tries once the cause is fixed, and `removeFailed` deletes them (pg-boss and BullMQ; SQS keeps them in `<name>--failed`). Delivery is at least once on every driver: a job whose pod died is run again, so a handler is safe to run twice. In a test, `drain()` of `QueueMemory` waits for the retries: it answers once no job runs and none waits for its next try, so the test waits for no clock (a job whose queue has no worker, or that waits for its own `delayMs`, is not waited for).',
    examples: [
      {
        id: 'queues-retries',
        title: 'A mail server that answers on the third try',
        intro: 'Two retries and waits of 5 ms here (`QUEUE_PGBOSS_RETRIES`, ...).',
        kind: 'run',
        logs: false,
        code: `import { QueueHost, queues } from '@leyyo/queue';
import { QueueMemory } from '@leyyo/queue/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [QueueHost], setup: () => { QueueMemory.configure({ retries: 2, retryDelayMs: 5 }).attach(); } });
const queue = queues.get();

await queue.process({
  queue: 'mails.send-receipt',
  handler: async (job) => {
    if (job.attempt < 3) throw new Error('mail server is busy');
    out('sent', { to: (job.data as { to: string }).to, attempt: job.attempt });
  },
});

await queue.add('mails.send-receipt', { data: { to: 'ada@example.com' } });
await (queue as QueueMemory).drain(); // hide
await app.stop(); // hide`,
      },
      {
        id: 'queues-retries-failed',
        title: 'A mailbox that does not exist',
        intro: 'Every try fails; after the last one the job stays `failed`.',
        kind: 'run',
        logs: false,
        code: `import { QueueHost, queues } from '@leyyo/queue';
import { QueueMemory } from '@leyyo/queue/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [QueueHost], setup: () => { QueueMemory.configure({ retries: 2, retryDelayMs: 5 }).attach(); } });
const queue = queues.get();

await queue.process({
  queue: 'mails.send-receipt',
  handler: async () => {
    throw new Error('mailbox does not exist');
  },
});

const jobId = await queue.add('mails.send-receipt', { data: { to: 'nobody@invalid' } });
await (queue as QueueMemory).drain(); // hide

const job = await queue.findJob('mails.send-receipt', jobId);
out('job', { state: job?.state, attempts: job?.attempts });
await app.stop(); // hide`,
      },
      {
        id: 'queues-failed',
        title: 'Failed jobs, after the cause is fixed',
        intro: 'On pg-boss or BullMQ, where `hasFailedJobs` is true.',
        kind: 'code',
        code: `const page = await queue.listFailed('mails.send-receipt', { limit: 20, offset: 0 });
// { items: [{ id, attempts, reason: 'velo.mails.MailboxRejectedError', failedAt }], pagination: { limit, offset, total } }
await queue.retryFailed('mails.send-receipt', page.items.map((i) => i.id)); // all their tries again
await queue.removeFailed('mails.send-receipt', ['job-77']); // gone for good`,
      },
    ],
    nest: 'Retries of BullMQ (`attempts`, `backoff`); failed jobs read through its own API or a board of its own.',
  },
  {
    id: 'timeouts',
    principles: ['timeouts'],
    level: 'expert',
    label: 'A job that takes too long',
    summary:
      'One try may run `jobTimeoutMs` (15 minutes). When it passes, the try’s `job.signal` is aborted with `HandlerTimeoutError`, and the worker keeps the job (its lock, its visibility) up to `jobGraceMs` for the handler to end; then the try fails and the job is tried again. A handler that has not ended keeps its slot of the worker’s `concurrency` until it does, so a pod never runs more jobs than its concurrency, and every driver keeps such a job hidden until the handler ended, so it never runs twice at once while the worker runs. A stop or close of the worker aborts the running tries’ signals with `QueueWorkerStoppedError` and waits at most `jobGraceMs`: a handler that ends by then keeps its result, one that does not fails its try and the job is tried again, so a handler that ignores its signal may run next to that try. A pause aborts nothing. A handler honours its signal and stays idempotent. `callTimeoutMs` (2 minutes) bounds every call of the connection itself.',
    examples: [
      {
        id: 'queues-timeouts',
        title: 'A report that hangs on its first try',
        intro:
          '`jobTimeoutMs` is one second here (its least). `buildReport` stands for a call given the signal: the first try hangs until the signal aborts it.',
        kind: 'run',
        logs: false,
        code: `import { QueueHost, queues } from '@leyyo/queue';
import { QueueMemory } from '@leyyo/queue/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [QueueHost],
  setup: () => { QueueMemory.configure({ jobTimeoutMs: 1000, jobGraceMs: 0, retries: 1, retryDelayMs: 5 }).attach(); },
});

// hide-start
const buildReport = (attempt: number, signal: AbortSignal): Promise<void> =>
  attempt > 1
    ? Promise.resolve()
    : new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
// hide-end
await queues.get().process({
  queue: 'reports.build-yearly',
  handler: async (job) => {
    await buildReport(job.attempt, job.signal);
    out('built', { shop: (job.data as { shop: string }).shop, attempt: job.attempt });
  },
});

await queues.get().add('reports.build-yearly', { data: { shop: 'kadikoy' } });
await (queues.get() as QueueMemory).drain(); // hide
await app.stop(); // hide`,
      },
    ],
    nest: 'A timeout of the job in BullMQ, if set; the handler is not told and goes on.',
  },
  {
    id: 'lease',
    principles: ['timeouts'],
    level: 'expert',
    label: 'Leases and fencing: a job another worker took',
    summary:
      'While a job runs, its worker holds a lease on it: BullMQ a lock in Redis, renewed every half of `lockDurationMs` (30 s); SQS the visibility of the message, kept hidden 30 s at a time and renewed every 10 s; pg-boss the active state of the job, kept by its heartbeat. A lease lasts only as long as it is renewed, and a renewal can fail while the handler goes on: Redis unreachable for this pod only, an event loop blocked for half a minute, a network that drops the extension. The server then gives the job to another worker, and two handlers would run it at once, the late one writing over the work of the other. Fencing stops the late one. When a driver can no longer keep the lease, it aborts the lease of that job (`leaseLost` of the job it hands the base); the base aborts the handler’s `job.signal` with the reason (`QueueUnavailableError`, `op: lease`, or the driver’s own), stops waiting for it like at its timeout, and fails the try, so the job goes on with the worker that has it now. BullMQ is fenced when it reports `lockRenewalFailed`, and also when no renewal came within `lockDurationMs` less a quarter of the renewal time (26.25 s of 30 s), so a renewal that hangs is caught before the lock runs out. SQS is fenced when no extension worked for the visibility less one beat. pg-boss aborts the job’s signal when its heartbeat finds the claim gone (expired, failed, taken elsewhere), and Leyyo fails or cancels a job with its id and its try (`retryCount`), so a late worker can never settle a try that is no longer its own: that pair is the fencing token. Fencing ends what the process controls: a handler that ignores its signal, or a write already sent, still lands. So a handler passes `job.signal` to every call it makes, and a write that must not land twice carries its own guard (an idempotency key, a version checked in the update).',
    examples: [
      {
        id: 'queues-lease',
        title: 'A lock that could not be renewed',
        intro:
          'A memory queue whose first try of every job loses its lease after 50 ms (hidden) stands for a driver whose renewal failed; `buildReport` hangs on that try and honours its signal.',
        kind: 'run',
        logs: false,
        code: `import { QueueHost, QueueSetup, QueueUnavailableError, queues, type QueueSettings, type WireProcessOptions, type WireProcessor } from '@leyyo/queue';
import { QueueMemory, type QueueMemoryOptions } from '@leyyo/queue/testing';
import { testKit } from '@leyyo/test';

// hide-start
class LeaseLosingQueue extends QueueMemory {
  constructor(name: string, settings: QueueSettings<QueueMemoryOptions, QueueMemoryOptions>) {
    super(name, settings);
  }
  protected override work(options: WireProcessOptions): Promise<WireProcessor> {
    return super.work({
      ...options,
      onJob: (received) => {
        if (received.attempt > 1) return options.onJob(received);
        const lease = new AbortController();
        setTimeout(() => lease.abort(new QueueUnavailableError({ queue: 'main', op: 'lease' })), 50);
        return options.onJob({ ...received, leaseLost: lease.signal });
      },
    });
  }
}
const app = await testKit.app({
  classes: [QueueHost],
  setup: () => void new QueueSetup<LeaseLosingQueue, QueueMemoryOptions>(undefined, (settings, n) => new LeaseLosingQueue(n, settings), undefined).configure({ retries: 1, retryDelayMs: 5 }).attach(),
});
const buildReport = (attempt: number, signal: AbortSignal): Promise<void> =>
  attempt > 1
    ? Promise.resolve()
    : new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
// hide-end
const queue = queues.get();

await queue.process({
  queue: 'reports.build-monthly',
  handler: async (job) => {
    await buildReport(job.attempt, job.signal);
  },
});

const jobId = await queue.add('reports.build-monthly', { data: { shop: 'kadikoy', month: 11 } });
await (queue as QueueMemory).drain(); // hide

const job = await queue.findJob('reports.build-monthly', jobId);
out('job', { state: job?.state, attempts: job?.attempts });
await app.stop(); // hide`,
      },
    ],
    nest: 'BullMQ’s lock renewal, with nothing that tells the handler when a renewal fails: the stalled job runs again on another worker while the first one goes on.',
  },
  {
    id: 'features',
    level: 'expert',
    label: 'Throttles, debounces, groups, rate limits and flows',
    summary:
      'What the systems do beyond the core, under one name each, where the driver has it: `throttleMs` with a `key` adds a job once per window; `debounceMs` with a `key` collects the adds of a burst into one job, run once the adds stop (reindex a product once its edits end); `group` and `groupConcurrency` keep at most that many jobs of one group running over every worker (one shop’s imports at a time); `rateLimit: { max, durationMs }` on a worker bounds how many jobs start in a window over every worker (a mail provider’s limit); `addFlow` adds jobs that wait for others, in any queues. A driver that lacks one says so (`hasKeyWindows`, `hasDebounce`, `hasGroups`, `hasRateLimit`, `hasFlows`) and refuses it: pg-boss has throttles, debounces, groups and flows, BullMQ throttles, debounces, rate limits and flows; the memory queue has none of them and refuses a debounce with `The memory driver has no debounce of a key`, a flow with `The memory driver has no flows`.',
    examples: [
      {
        id: 'queues-features',
        title: 'A debounce, a group, a rate limit and a flow',
        intro: 'On pg-boss or BullMQ; each line works where the driver says it can.',
        kind: 'code',
        code: `// reindex a bike once its edits stop for 5 seconds (hasDebounce)
await queue.add('search.reindex-bike', { data: { id: 'b-17' }, key: 'bike-b-17', debounceMs: 5_000 });

// one import per shop at a time, over every pod (hasGroups: pg-boss)
await queue.add('imports.load-prices', { data: { file }, group: 'shop-kadikoy' });
await queue.process({ queue: 'imports.load-prices', groupConcurrency: 1, handler });

// at most 10 mails a second, over every pod (hasRateLimit: BullMQ)
await queue.process({ queue: 'mails.send-receipt', rateLimit: { max: 10, durationMs: 1_000 }, handler });

// the monthly report waits for its two parts (hasFlows)
const ids = await queue.addFlow([
  { queue: 'reports.build', ref: 'report', data: { month: 11 }, dependsOn: ['sales', 'fleet'] },
  { queue: 'reports.fetch', ref: 'sales', data: { month: 11, part: 'sales' } },
  { queue: 'reports.fetch', ref: 'fleet', data: { month: 11, part: 'fleet' } },
]);`,
      },
      {
        id: 'queues-features-refused',
        title: 'A debounce on the memory queue',
        intro: 'The memory queue has no debounces: the add is refused, not ignored.',
        kind: 'run',
        logs: false,
        code: `import { QueueHost, queues } from '@leyyo/queue';
import { QueueMemory } from '@leyyo/queue/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [QueueHost], setup: () => { QueueMemory.configure({}).attach(); } });

try {
  await queues.get().add('search.reindex-bike', { data: { bikeId: 'b-17' }, key: 'bike-b-17', debounceMs: 5000 });
} catch (e) {
  out('error', (e as Error).message);
}
await app.stop(); // hide`,
      },
    ],
    nest: 'Whatever BullMQ has (Pro for groups), through its own API.',
  },
  {
    id: 'checks',
    principles: ['fail-fast'],
    level: 'expert',
    label: 'Queue names and data versions',
    summary:
      'Queues are `<domain>.<command>` in kebab-case: a command, since a job is work someone asked for (`mails.send-receipt`), unlike the event topics of a broker (`rentals.rental-created`). A breaking change of the data raises `dataVersion`, carried in the `data-version` header, and a worker reads both while dispatchers move; a received job whose version is no positive integer fails for good, logged, and never reaches the handler. The mistakes are developer errors before anything is added: a queue of another form (`A queue is <domain>.<command> in kebab-case`), a data version that is no positive integer (`A data version is a positive integer`), a header the connection writes itself (`RESERVED_HEADERS`: `correlation-id`, `data-version`, `content-type`; `The connection writes this header`), a priority above `MAX_PRIORITY` (1000; `priority is an integer from 0 to 1000`), a `key`, a `group` or a flow’s `ref` longer than `MAX_KEY_LENGTH` (255 characters; `A key is from 1 to 255 characters`), a flow of more than `MAX_FLOW_JOBS` (100) jobs.',
    examples: [
      {
        id: 'queues-checks',
        title: 'A queue in camel case',
        intro: 'Refused before anything is queued.',
        kind: 'run',
        logs: false,
        code: `import { QueueHost, queues } from '@leyyo/queue';
import { QueueMemory } from '@leyyo/queue/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [QueueHost], setup: () => { QueueMemory.configure({}).attach(); } });

try {
  await queues.get().add('mails.sendReceipt', { data: { to: 'ada@example.com' } });
} catch (e) {
  out('error', (e as Error).message);
}
await app.stop(); // hide`,
      },
    ],
    nest: 'Queue names by convention; versions in the payload; nothing checks either.',
  },
  {
    id: 'errors',
    principles: ['graceful-degradation'],
    level: 'expert',
    label: 'The errors of a connection, and one it can run without',
    summary:
      'Every driver maps its library’s errors to the same classes: a server that cannot be reached or a broken connection is `QueueUnavailableError` (503) and marks the connection down; a throttled call or a limit `QueueQuotaError` (429); a call past `callTimeoutMs` `QueueTimeoutError` (504); refused credentials `QueueAuthenticationError`; a job the system refused `QueueJobRejectedError`, one that cannot be read `QueueJobInvalidError`. `.optional()` lets the service start without the queue: its adds fail at once until it is back, and its workers start once it is.',
    examples: [
      {
        id: 'queues-errors',
        title: 'A connection that went away',
        intro: 'The connection is closed by hand (hidden) to stand for a lost one.',
        kind: 'run',
        logs: false,
        code: `import { QueueHost, QueueUnavailableError, queues } from '@leyyo/queue';
import { QueueMemory } from '@leyyo/queue/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [QueueHost], setup: () => { QueueMemory.configure({}).attach(); } });
await queues.get().close(); // hide

try {
  await queues.get().add('mails.send-receipt', { data: { to: 'ada@example.com' } });
} catch (e) {
  if (e instanceof QueueUnavailableError) {
    out('unavailable', e.message);
  }
}
await app.stop(); // hide`,
      },
      {
        id: 'queues-optional',
        title: 'A queue the service can run without',
        intro: 'Where it is defined, in `main.ts`.',
        kind: 'code',
        code: `import { QUEUE_PGBOSS_CONFIG, QueuePgboss } from '@leyyo/queue-pgboss';

QueuePgboss.create('reports').configure(QUEUE_PGBOSS_CONFIG).optional().attach();
// down at the start: logged once, probed in the background; its adds fail at once with
// QueueUnavailableError until it is back; its workers start once it is back`,
      },
    ],
    nest: 'The errors of BullMQ and ioredis, mapped by hand.',
  },
  {
    id: 'drivers',
    principles: ['12f-3'],
    level: 'expert',
    label: 'The drivers',
    summary:
      'pg-boss in PostgreSQL is the default: the jobs live beside the records, in the database the service backs up already, and a job can be added in the same transaction as the record it is about. BullMQ in Redis needs a Redis that keeps its data (AOF), never the cache Redis, which loses everything when it restarts. Amazon SQS through the AWS SDK, with the credentials of `@leyyo/cloud-aws`. Upstash QStash over its HTTP API, pushing the jobs to a route of the service (below). BullMQ and pg-boss fall back to `CACHE_IOREDIS_*` and `SQL_POSTGRES_*` (secrets excepted) and share a connection the service attached already with the same parameters. Each setup takes the library’s own options in `.native(...)`: `QueuePgbossSetup` the options of pg-boss without its database ones (the connection comes from the config), `QueueBullmqSetup` the ioredis options of BullMQ’s own connection, `QueueAwsSetup` the options of the SQS client, whose `region` and `endpoint` give way to those of the config.',
    examples: [
      {
        id: 'queues-drivers',
        title: 'The setup line, per system',
        intro: 'In `main.ts`; the workers and dispatchers do not change.',
        kind: 'code',
        code: `import { QUEUE_PGBOSS_CONFIG, QueuePgboss } from '@leyyo/queue-pgboss';
import { QUEUE_BULLMQ_CONFIG, QueueBullmq } from '@leyyo/queue-bullmq';
import { QUEUE_AWS_CONFIG, QueueAws } from '@leyyo/queue-aws';
import { QUEUE_QSTASH_CONFIG, QueueQstash } from '@leyyo/queue-qstash';

QueuePgboss.configure(QUEUE_PGBOSS_CONFIG).attach(); // falls back to SQL_POSTGRES_*, shares its pool
QueueBullmq.create('mails').configure(QUEUE_BULLMQ_CONFIG).attach(); // QUEUE_BULLMQ_MAILS_URL: a Redis with AOF, not the cache
QueueAws.create('exports').configure(QUEUE_AWS_CONFIG).attach(); // SQS; QUEUE_AWS_EXPORTS_REGION, the pod's role
QueueQstash.create('edge').configure(QUEUE_QSTASH_CONFIG).attach(); // QStash; QUEUE_QSTASH_EDGE_TOKEN, _DELIVERY_URL, ...

@Dispatcher({ queue: 'mails' }) // a dispatcher of another connection than main
class MailDispatcher { /* ... */ }`,
      },
    ],
    nest: '`@nestjs/bullmq` only: Redis, and a module per queue.',
  },
  {
    id: 'qstash',
    principles: ['12f-4'],
    level: 'expert',
    label: 'Upstash QStash: jobs pushed to the service',
    summary:
      '`@leyyo/queue-qstash` (0.1.0) runs the jobs of a service on Upstash QStash, for a service with no server of its own to keep a queue (serverless, edge). It speaks QStash’s HTTP API without an SDK and is pushed instead of polled: `add` publishes a job (`POST /v2/publish/...`) to `{deliveryUrl}/leyyo/queue/qstash/{queue}` with `Upstash-Retries`, `Upstash-Retry-Delay` (doubled with `isBackoff`), `Upstash-Delay` (whole seconds, rounded up) and the job’s headers (`Upstash-Forward-Leyyo-H-*`, back as `Leyyo-H-*`). The first worker adds the route `POST /leyyo/queue/qstash/:queue` to the HTTP server of `@leyyo/server`, under its context path. Every delivery is checked first with the `qstash` scheme of `@leyyo/webhook-signature` (0.1.5): `Upstash-Signature` is a JWT signed with the current or the next signing key, whose `sub` must be that address and whose `body` the SHA-256 of the body; one that fails is answered 401, logged as a warning and never runs. The answer tells QStash what to do: 200 when the job succeeded, 500 to try it again (QStash waits as told), 489 with `Upstash-NonRetryable-Error: true` when it failed for good (a `ValidationError`, or its last try), 503 when no worker of the queue runs in the process. The worker’s `concurrency` is kept in the process: a delivery past it waits for a free slot, and several workers of a queue (two pods, or two in one process) share the deliveries. The connection asks QStash for its queues as it opens, so a wrong token fails at the start; without a token, a current signing key or a delivery address it is the developer error `leyyo.queue.qstash.missing-options`. `QueueQstash.create(name?)` answers a `QueueQstashSetup`, whose `.configure(...)` takes `QUEUE_QSTASH_CONFIG` (the FQN of `QueueQstashConfig`, which reads `QUEUE_QSTASH_*` when the connection opens) or a `QueueQstashOptions` object; the connection fields are sealed, and the tuning options are those of every driver. The limits: no priorities, no progress, no job states (`findJob` is refused, since a delivered message cannot be read back), no unique keys (QStash’s deduplication holds for 10 minutes only), no throttles, debounces, groups, rate limits, flows or list of failed jobs (QStash keeps those in its dead letter queue); delivery is at least once. QStash’s own queues (`/v2/enqueue`) are not used: their parallelism is set by the publisher, which does not know the worker’s `concurrency`. Behind a gateway that changes the path, `deliveryUrl` is the public address, while the route stays under the server’s own context path.',
    examples: [
      {
        id: 'queues-qstash',
        title: 'Receipts on QStash',
        intro:
          'In `main.ts` and the classes of the service; the worker is the one of any driver. QStash calls the service back, so the example needs its account and a public address.',
        kind: 'code',
        code: `// main.ts
import { QUEUE_QSTASH_CONFIG, QueueQstash } from '@leyyo/queue-qstash';

QueueQstash.create().configure(QUEUE_QSTASH_CONFIG).attach();
// QUEUE_QSTASH_TOKEN, QUEUE_QSTASH_CURRENT_SIGNING_KEY, QUEUE_QSTASH_NEXT_SIGNING_KEY
// QUEUE_QSTASH_DELIVERY_URL=https://api.velo.example/rentals-api

// receipt.worker.ts: QStash pushes each job to
// POST https://api.velo.example/rentals-api/leyyo/queue/qstash/mails.send-receipt
@Worker()
class ReceiptWorker {
  @OnJob('mails.send-receipt', { concurrency: 4 })
  @Input(SendReceiptDto)
  @Output('undefined')
  async send(receipt: SendReceiptDto): Promise<void> {
    await this.mailer.send(receipt.to, 'receipt', receipt);
  }
}

// rental.service.ts: a receipt a minute after the ride (Upstash-Delay: 60s)
await queues.get().add('mails.send-receipt', { data: { rentalId: 'r-1001', to: 'ada@example.com' }, delayMs: 60_000 });

await queues.get().add('mails.send-receipt', { data: receipt, priority: 10 });
// DeveloperError leyyo.queue.no-priority: QStash takes jobs in the order they come`,
      },
    ],
    nest: 'The `@upstash/qstash` SDK, its `Receiver` called by hand in a controller that checks the signature and runs the job.',
  },
  {
    id: 'operations',
    principles: ['12f-11'],
    level: 'expert',
    label: 'Health, metrics and hooks',
    summary:
      '`QueueHost` gives every connection a non-critical health check, `queue-<name>`, and `queueMetrics` counts the jobs added, run and failed and their durations, labelled by the queue, never by a job’s data. A hook (`queues.hook(...)`) is told when a connection opens and closes, with how it was configured; a secret field goes out as an HMAC digest. The workers and dispatchers report their endpoints like the readers and writers of a broker.',
    examples: [
      {
        id: 'queues-operations',
        title: 'A hook that logs the connections',
        intro: 'A hook on the area, attached before the start, as `main.ts` does.',
        kind: 'run',
        logs: false,
        code: `import { QueueHost, queues } from '@leyyo/queue';
import { QueueMemory } from '@leyyo/queue/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [QueueHost],
  setup: () => {
    queues.hook({
      opened: (e) => {
        out('opened', { area: e.area, tech: e.tech, name: e.name, fields: e.fields });
      },
      closed: (e) => {
        out('closed', e.name);
      },
    });
    QueueMemory.configure({ retries: 5 }).attach();
  },
});
await app.stop();`,
      },
    ],
    nest: 'A board of BullMQ beside the service; metrics through a library of your choice.',
  },
  {
    id: 'own-driver',
    principles: ['solid-o', 'solid-l'],
    level: 'guru',
    label: 'A driver of your own',
    summary:
      'A queue system the platform has no driver for gets one by extending `QueueBase`, with a setup of `QueueSetup`: the driver opens and closes its client, adds jobs on the wire (`WireJob`: queue, payload, headers, delay, priority, key), starts a processor (`WireProcessor`) that hands it the jobs it receives (`WireReceived`) and tells it the outcome, reads a job’s state, and maps its library’s errors (`errorClassOf`); it says what it can do (`hasPriority`, `hasDebounce`, `hasFlows`, ...). The base gives it the rest: the name and header checks, the correlation id, data versions and baggage, retries and their waits, job timeouts and their grace, `callTimeoutMs`, workers and dispatchers, metrics, health and hooks. `queueSuite` of `@leyyo/queue/testing/suite` is the shared suite every driver passes.',
    examples: [
      {
        id: 'queues-own-driver',
        title: 'The shape of a driver',
        intro: 'What a driver writes; `QueueMemory` is a complete one to read.',
        kind: 'code',
        code: `import { QueueBase, QueueSetup, QueueUnavailableError, type QueueErrorClass, type WireJob, type WireProcessOptions, type WireProcessor } from '@leyyo/queue';

export class QueueAcme extends QueueBase<AcmeClient, QueueAcmeOptions> {
  static create(name?: string): QueueSetup<QueueAcme, QueueAcmeOptions> { /* the setup */ }
  override readonly hasDebounce = true;
  protected async open(): Promise<AcmeClient> { /* the client, from this.options() */ }
  protected async shut(client: AcmeClient): Promise<void> { /* close it */ }
  protected async enqueue(client: AcmeClient, jobs: readonly WireJob[]): Promise<string[]> { /* the ids */ }
  protected async startProcessor(client: AcmeClient, options: WireProcessOptions): Promise<WireProcessor> {
    // take jobs of options.queue, call options.onJob(received) and settle each by its outcome
  }
  protected errorClassOf(e: unknown): QueueErrorClass | undefined {
    return isConnectionLost(e) ? QueueUnavailableError : undefined;
  }
}

// test/acme.test.ts
queueSuite(3, () => QueueAcme.create().configure({ url: process.env.QUEUE_ACME_URL! }));`,
      },
    ],
    nest: 'A queue of your own beside BullMQ, with nothing in common with it.',
  },
];

/** The setup of a connection, the same for every driver. */
export const QUEUES_SETUP: readonly { method: string; takes: string }[] = [
  {
    method: '.configure(value)',
    takes: 'required, once: the options, or the config (FQN, class or arrow), read at the start',
  },
  { method: '.native(options)', takes: 'once: the library’s own options' },
  {
    method: '.optional()',
    takes: 'once: the service starts without it; its workers start once it is back',
  },
  {
    method: '.hook(hook)',
    takes: 'any number: a hook of this connection only, told when it opens and closes',
  },
  { method: '.attach()', takes: 'adds the connection to the pool; it opens at bootstrap' },
];

/** The options every driver has, with their defaults. */
export const QUEUES_OPTIONS: readonly { option: string; does: string }[] = [
  {
    option: 'retries, retryDelayMs, isBackoff',
    does: '3, 1000, and whether the wait doubles; a job may give its own',
  },
  { option: 'jobTimeoutMs', does: '900000 (15 minutes); one try, its signal aborted after it' },
  {
    option: 'jobGraceMs',
    does: '5 % of the timeout, at least 1000; how long the job is kept for the handler to end',
  },
  { option: 'callTimeoutMs', does: '120000, `0` for none; one call of the connection' },
  { option: 'maxQueues', does: '1000; the queues and clients the connection keeps' },
  {
    option: 'isBaggageTrusted',
    does: 'whether workers take the `propagate` context fields from `baggage`',
  },
];

/** What a connection does. */
export const QUEUES_MEMBERS: readonly { member: string; does: string }[] = [
  {
    member: 'queues.get(name?)',
    does: 'the connection of the name (`QUEUE_DEFAULT_NAME`, `main`, without one)',
  },
  {
    member:
      'add(queue, { data, delayMs, priority, key, throttleMs, debounceMs, group, retries, ... })',
    does: 'adds a job; answers its id',
  },
  { member: 'addFlow(jobs)', does: 'jobs that wait for others; their ids by `ref`' },
  {
    member: 'process({ queue, handler, concurrency, groupConcurrency, rateLimit })',
    does: 'runs the jobs of a queue; answers a processor to `stop()`',
  },
  { member: 'findJob(queue, id)', does: '`{ state, attempts, progress }`, where `hasJobState`' },
  {
    member: 'listFailed, retryFailed, removeFailed',
    does: 'the jobs that failed for good, where `hasFailedJobs`',
  },
  { member: 'ping()', does: 'the health check' },
  { member: 'native', does: 'the library’s client' },
];

/** The variables of `@leyyo/queue-qstash`, besides the options every driver has. */
export const QUEUES_QSTASH_ENV: readonly { name: string; does: string }[] = [
  { name: 'QUEUE_QSTASH_TOKEN', does: 'the token of the account (`QSTASH_TOKEN`); secret' },
  {
    name: 'QUEUE_QSTASH_CURRENT_SIGNING_KEY',
    does: 'the current signing key (`sig_...`), which checks every delivery; secret',
  },
  {
    name: 'QUEUE_QSTASH_NEXT_SIGNING_KEY',
    does: 'the next signing key, also taken during a rotation; secret, optional',
  },
  {
    name: 'QUEUE_QSTASH_DELIVERY_URL',
    does: 'the public address of the service as QStash reaches it, its context path included',
  },
  {
    name: 'QUEUE_QSTASH_BASE_URL',
    does: 'the address of the API; `https://qstash.upstash.io` when missing (a region, the local server)',
  },
];
