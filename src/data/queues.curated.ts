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
    level: 'build',
    label: 'A connection, jobs and workers',
    summary:
      'A job queue holds work for later and gives each job to one worker of all the pods of a service: send a welcome mail, build a monthly report, resize a photo. The request answers at once, the work is done in the background, at the pace the workers can take, and a pod that dies leaves its job to another. A connection is set up once in `main.ts` with its driver, `QueuePgboss.configure(QUEUE_PGBOSS_CONFIG).attach()` (pg-boss on the PostgreSQL the service has is the default); `QueueHost` checks its config at the start, opens it when a pull worker uses it (or `eager: true`, else on its first add, when the library loads: `bullmq`, `pgboss` and `sqs` are at the drivers’ `/sdk`; so a process that never adds a job never loads BullMQ, pg-boss or the AWS SDK), starts the workers, and stops them before it closes. `add(queue, { data })` adds a job and answers its id; `process({ queue, handler, concurrency })` runs them, each in a context with the correlation id of the call that added it, so the log lines of the request and of the job share one id, and with a tracer each try runs in a span `process <queue>` on the trace of the call that added it (below); `findJob` tells where a job is. Queues are named `<domain>.<command>`. Why a queue and not a broker topic, when both move work to the background: a job is a command for exactly one worker, with a state you can ask about, a delay, a priority and a key against double clicks; an event on a broker is news that any number of services read, each in its own group. “Send this receipt” is a job; “a rental was created” is an event. What every pod must hear at once goes through pub/sub.',
    examples: [
      {
        id: 'queues-connect',
        title: 'End the rental now, mail the receipt in the background',
        intro:
          'Riders complained that the “end rental” button spun for eight seconds on busy evenings: the request waited for the mail server. Now it adds a job and answers; a worker sends the receipt. The memory queue stands for BullMQ here, which keeps progress and job states (pg-boss keeps no progress, SQS and QStash neither: `hasProgress`, `hasJobState`); the rest runs on each.',
        kind: 'run',
        code: `import { logger } from '@leyyo/core';
import { QueueHost, queues } from '@leyyo/queue';
import { QueueMemory } from '@leyyo/queue/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

// src/main.ts: QueuePgboss.configure(QUEUE_PGBOSS_CONFIG).attach();
const app = await testKit.app({ classes: [QueueHost], setup: () => { QueueMemory.configure({}).attach(); } }); // hide
const log = logger.named('velo.mails');

// src/mails/receipt.worker.ts
await queues.get().process({
  queue: 'mails.send-receipt',
  concurrency: 2, // two receipts at a time per pod
  handler: async (job) => {
    const { rentalId } = job.data as { rentalId: string; to: string };
    await job.progress(50); // the PDF is ready, the mail is next
    log.info('receipt sent', { rentalId, attempt: job.attempt });
  },
});

// src/rentals/rental.controller.ts: answers at once
const jobId = await queues.get().add('mails.send-receipt', { data: { rentalId: 'r-1001', to: 'ada@example.com' } });
await (queues.get() as QueueMemory).drain(); // hide

// later, when support asks “did the receipt go out?”
const job = await queues.get().findJob('mails.send-receipt', jobId);
out('job', { state: job?.state, attempts: job?.attempts, progress: job?.progress });
await app.stop(); // hide
for (const line of app.logs) if (line.logger.startsWith('velo.')) out(\`log line (\${line.level})\`, { ...line, time: undefined }); // hide`,
      },
    ],
    nest: '`@nestjs/bullmq` with `@Processor` classes and `Queue.add(...)`, on Redis only; retries, time limits and the correlation id written by hand.',
  },
  {
    id: 'workers',
    principles: ['inversion-of-control'],
    level: 'build',
    label: 'Workers and dispatchers',
    summary:
      "The declarative side: a `@Worker` class runs jobs with its `@OnJob` methods, through the handler pipeline of the core (`@Input`, middleware, limits), with the job in the handler context (`ctx.get(QUEUE_JOB)`: id, try, headers, progress); a `@Dispatcher` class adds jobs with its `@Enqueue` methods, whose data is checked before it is added, by `@Input` or, without it, against the method’s input recorded in `types.json` by `leyyo extract`, as a worker checks it: data that does not fit is a `ValidationError`, so a malformed job is never queued and the bug shows where it was made. The body of an `@Enqueue` method is only `return enqueued(report, options)`: `@Dispatcher` replaces it with the code that checks and adds, and the placeholder keeps TypeScript content (it fails with a developer error if the class lacks `@Dispatcher`). A job whose data fails `@Input` in a worker fails at once, without retries, since no retry can fix it.\n\n**Headers as the request.** The headers of a job, names in lower case, are the request of its caller (`CALL_REQUEST` of `@leyyo/core`, from `@leyyo/queue` 2.0.59), as the headers of a broker message are, so middleware that reads the request reads what the dispatcher sent (`reports.monthly(report, { headers: { 'idempotency-key': key } })`): `@Idempotent` of `@leyyo/caller-idempotency` takes its key from them, so a job delivered twice runs once (/cookies-sessions-limits/#idempotency-messages).\n\n**Authenticating a job.** `@Authenticate` of `@leyyo/security` reads its token from the job’s headers too (the `authorization` header, as on a call), so a worker under it is checked like any other handler, with the token the job carries, when the job runs, not when it was added. Three things hold: a job with no token is refused and the worker never runs; a job whose token has expired is refused the same way, also when the token was good on the day the job was added; a job with a valid token runs as its subject, `caller.userId` being the token’s `sub`. The credential sources are on /iam/#jwt. What it means for who may enqueue: under `@Authenticate` write access to the queue is not enough, the sender needs a token the worker’s provider accepts, one that still lives when the job runs. A job is as trusted as the token in it, never more because it came from the queue, and a worker without `@Authenticate` trusts everyone who can write to the queue, as before.\n\n**Start, stop and the interface form.** Workers start at bootstrap and stop at shutdown; in a task of `leyyo run` the connections open but no worker starts, so a one-off task never steals jobs from the service. The interface form is the suggested one: no class and no decorator to keep in step with the type, the TypeScript type is the contract that `leyyo extract` records, and an interface in the service's types package is the very type a front end imports, so both sides check one shape. Under the example the TypeScript and the JavaScript it becomes stand side by side: the interface leaves no trace at run time, and `types.json` keeps its shape.\n\n**In an isolated worker.** A class run in an isolated worker (`@Isolated()`) opens no queue connection: its dispatchers add their jobs through the main thread’s open connection of the same name (`isolated.relay`, relay name `leyyo.queue.add`), and the job ids come back to the worker. Its calls on jobs go the same way, each under a relay name of its own: `listFailed`, `retryFailed`, `removeFailed`, `findJob` and `cancel` are made by the main thread, which checks them as its own and answers the page, the `JobInfo` or whether the job was removed (/queues/#retries). A connection taken by hand needs nothing attached there: `queues.get('mails')` in a worker is a stand-in for the main thread’s connection of that name, which opens nothing and relays these calls; `native`, `connect`, `ping` and `process` on it are `leyyo.queue.relayed-connection`, since a client and a queue worker exist only on the main thread (the isolated workers page, /isolated-workers/#relay).",
    examples: [
      {
        id: 'queues-workers',
        title: 'Monthly reports for every shop, built in the background',
        intro:
          'Shop owners click “monthly report” and get a mail when it is ready; building one takes minutes. The dispatcher adds the job, the worker builds it. `reports` is the dispatcher the running service holds.',
        kind: 'run',
        compiled: 'reports',
        code: `import { Field, Input, Output, logger, type HandlerContext } from '@leyyo/core';
import { Dispatcher, Enqueue, OnJob, QUEUE_JOB, QueueHost, Worker, enqueued, queues, type DispatchOptions } from '@leyyo/queue';
import { QueueMemory } from '@leyyo/queue/testing'; // hide
import { Max, Min } from '@leyyo/rule-validator';
import { testKit } from '@leyyo/test'; // hide

const log = logger.named('velo.reports');

// src/reports/build-report.dto.ts
class BuildReportDto {
  @Field('string')
  shop!: string;

  @Field('leyyo.core.Integer')
  @Min(1)
  @Max(12)
  month!: number;
}

// src/reports/report.worker.ts
@Worker()
class ReportWorker {
  @OnJob('reports.build-monthly', { concurrency: 2 }) // reports are heavy: two at a time per pod
  @Input(BuildReportDto)
  @Output('undefined')
  async build(report: BuildReportDto, ctx: HandlerContext): Promise<void> {
    log.info('report built', { shop: report.shop, month: report.month, attempt: ctx.get(QUEUE_JOB).attempt });
  }
}

// src/reports/report.dispatcher.ts
@Dispatcher()
class ReportDispatcher {
  @Enqueue('reports.build-monthly')
  @Input(BuildReportDto)
  monthly(report: BuildReportDto, options?: DispatchOptions): Promise<string> {
    return enqueued(report, options); // the body is replaced by @Dispatcher
  }
}
// compiled-end

const app = await testKit.app({ classes: [QueueHost, ReportWorker, ReportDispatcher], setup: () => { QueueMemory.configure({}).attach(); } }); // hide
const reports = app.get(ReportDispatcher); // hide
// src/reports/report.controller.ts
await reports.monthly({ shop: 'kadikoy', month: 11 });
await (queues.get() as QueueMemory).drain(); // hide
await app.stop(); // hide
for (const line of app.logs) if (line.logger.startsWith('velo.')) out(\`log line (\${line.level})\`, { ...line, time: undefined }); // hide`,
      },
      {
        id: 'queues-workers-interface',
        title: 'The same job as an interface, and a month 13 that is never queued',
        intro:
          'No `@Input`, no `@Output`: `leyyo extract` records the parameter and the return type of each method, so the dispatcher checks a job before it is queued and the worker when it runs it, against the interface. A shop owner typed 13 into the month field of an old form; the job is refused before it reaches the queue, and the answer says why.',
        kind: 'run',
        compiled: 'reports',
        code: `import { defineNamespace, Fqn, type ValidationError, logger, type HandlerContext } from '@leyyo/core';
import { Dispatcher, Enqueue, OnJob, QUEUE_JOB, QueueHost, Worker, enqueued, queues, type DispatchOptions } from '@leyyo/queue';
import { QueueMemory } from '@leyyo/queue/testing'; // hide
import type { Integer, PlainText } from '@leyyo/rule-types';
import { testKit } from '@leyyo/test'; // hide

const FQN = defineNamespace('velo.reports');
const log = logger.named('velo.reports');

// in @velo/reports-types
export interface BuildReport {
  shop: PlainText;
  month: Integer<{ min: 1; max: 12 }>;
}

@Fqn(FQN)
@Worker()
export class ReportWorker {
  @OnJob('reports.build-monthly', { concurrency: 2 })
  async build(report: BuildReport, ctx: HandlerContext): Promise<void> {
    log.info('report built', { shop: report.shop, month: report.month, attempt: ctx.get(QUEUE_JOB).attempt });
  }
}

@Fqn(FQN)
@Dispatcher()
export class ReportDispatcher {
  @Enqueue('reports.build-monthly')
  monthly(report: BuildReport, options?: DispatchOptions): Promise<string> {
    return enqueued(report, options); // the body is replaced by @Dispatcher
  }
}
// compiled-end

const app = await testKit.app({ classes: [QueueHost, ReportWorker, ReportDispatcher], setup: () => { QueueMemory.configure({}).attach(); } }); // hide
const reports = app.get(ReportDispatcher); // hide
await reports.monthly({ shop: 'kadikoy', month: 11 });
try {
  await reports.monthly({ shop: 'kadikoy', month: 13 }); // the old form
} catch (e) {
  out('refused', (e as ValidationError).items.map((item) => \`\${String(item.params['path'])}: \${item.message}\`));
}
await (queues.get() as QueueMemory).drain(); // hide
await app.stop(); // hide
for (const line of app.logs) if (line.logger.startsWith('velo.')) out(\`log line (\${line.level})\`, { ...line, time: undefined }); // hide`,
      },
    ],
    nest: '`@Processor` and `@Process` of `@nestjs/bullmq`; a job’s data is checked by hand, if at all.',
  },
  {
    id: 'lazy-workers',
    level: 'scale',
    principles: ['single-source'],
    label: 'A worker loaded on its first job',
    summary:
      'A class of `@Worker` is imported at start, since its decorators must run for it to be known. A worker that runs a rare job with a heavy class (a monthly report, an export) need not be in memory on every pod until that job comes. `workers.lazy(entry, { queues, connection?, concurrency? })` declares it by the FQN of its class, found through a unit of `@leyyo/core` (`defineUnit`): its queues start at start like any worker’s, pulled (the connection opens at bootstrap, and the worker is held back like any other while listeners are off; `workers.held()` names its FQN) or pushed (`workers.deliver(...)` takes its jobs), and the file is imported on the first job, once (concurrent jobs share the load, logged at `info` as `lazy worker loaded`).\n\n**The one declaration.** The declaration is the only one: the class has `@Worker()` and an `@OnJob(queue)` method per declared queue, both without options; one `concurrency` (1 by default) holds for every queue of the declaration, so queues that need another go into another class, and retries stay per job (`retries` of `add`). Options on the class are `leyyo.queue.lazy-declared-twice`, queues that differ from the declared ones `lazy-queues-mismatch`; a malformed FQN, an empty `queues`, a `concurrency` that is no positive integer, a second declaration and a call after the start are refused at once; an FQN that no unit lists, or a queue another worker runs on the same connection, stops the start (`leyyo.queue.lazy-without-unit`, `duplicate-queue`).\n\n**A failed load.** A failed load fails that try of the job, never the worker: a pulled job is tried again (its `retries`), each try loading again, and then stays `failed` like any failure; a pushed job is answered as a failed try (`isOk: false`, `isFinal: false`), so the platform delivers it again. It rests on `lazyHost` of `@leyyo/core`, as `listeners.lazy` and `scheduler.lazy` do; a unit loads whole, so a worker meant to load alone has a unit of its own.\n\n**Lazy by a decorator.** A worker can instead keep its declaration on the class and be marked `@Lazy()` of `@leyyo/core`: no `workers.lazy` call and no unit. `leyyo extract` writes its record (kind `worker`: the options of `@Worker` and one `{ member, args }` per `@OnJob` method, its arguments as written, from literal values only) into `src/leyyo/gen/lazy.ts`, which `main.ts` imports first. The record holds the `@OnJob` methods of the class and of the classes of the package it extends: one with `@OnJob` replaces the base’s handler on the same member, an override without it keeps the base’s, and a base class of another package is reported by `leyyo extract` and the class left out.\n\n**From start to the first job.** At start the queues of its methods start from the record on the connection of its `@Worker`, importing nothing, and each queue keeps the concurrency of its own `@OnJob` (1 without one), as on an eager worker; the one `concurrency` of `workers.lazy` does not apply. The class loads on its first job (`lazy worker loaded`). A record that differs from the loaded class (`leyyo extract` was not run) is the developer warning `leyyo.core.lazy.stale.record`, and the worker keeps the recorded queues and concurrency until the next start; a job of a recorded queue that the class no longer runs fails its try with `leyyo.queue.lazy-queues-mismatch`, is retried and then stays `failed`, never done unrun. With `LEYYO_LAZY=off` (tests) or a class imported early, the worker is mounted as an eager one. A class with a record that `workers.lazy` declares too stops the start (`leyyo.queue.duplicate-worker`), as does a record without a queue (`leyyo.queue.no-queues`) or a recorded concurrency that is no positive integer (`leyyo.queue.invalid-options`).\n\n**Lazy and isolated.** A `@Lazy()` worker marked `@Isolated()` of `@leyyo/core` too is never loaded on the main thread: every job runs in a `worker_threads` worker of its own that ends after the job, so a rare heavy job frees what it imported (/isolated-workers/#why). The main thread takes the job from the connection, with the queues and the concurrency of the record, as for any lazy worker; the worker thread loads the class and runs the `@OnJob` method of the job’s queue in the context the connection opened (correlation id, headers as the request), with `ctx.get(QUEUE_JOB)` as on the main thread. The job’s `signal` (its timeout, the stop of its worker) aborts the worker thread’s (`isolated.signal`); the timeout ends the thread after its grace, while a stop only tells it, and the job may end its work within the stop’s wait; `job.progress(percent)` goes to the main thread, which saves it, and an error is revived as its class and fails the try, which is retried as any. What the job adds, publishes or asks of a queue goes out on the main thread’s connections (/isolated-workers/#relay). A job costs a worker start, about 70 ms plus the imports of the class, so keep it for rare work.',
    examples: [
      {
        id: 'queues-lazy-worker',
        title: 'The monthly report worker, loaded on the first report',
        intro:
          "The monthly report of a shop pulls in a spreadsheet library, and every pod loaded it at every deploy for a job that comes a few times a month. The worker is now declared by its FQN: the queue starts at start, and the file is imported on the first job. The entry stands for `() => import('./shop-report.worker.ts')`; its module is written inline so the page runs in one file.",
        source: 'queue-mono workspaces/base/README.md "Lazy workers"; use case queue-u239',
        kind: 'run',
        code: `import { defineUnit, Fqn, Input, Output, logger } from '@leyyo/core';
import { config, Container, Lifecycle, Registry, testResets } from '@leyyo/core'; // hide
import { OnJob, QueueHost, Worker, queues, workers } from '@leyyo/queue';
import { QueueMemory } from '@leyyo/queue/testing'; // hide
import { testTool } from '@leyyo/core/testing'; // hide

const log = logger.named('velo.reports');

// src/reports/reports.unit.ts: imported at start; it names the file without importing it
defineUnit('velo.reports.ShopReportsUnit', {
  entries: {
    'velo.reports.ShopReportWorker': async () => {
      // src/reports/shop-report.worker.ts, imported only on the first job
      @Fqn('velo.reports.ShopReportWorker')
      @Worker() // no options: workers.lazy is the only declaration
      class ShopReportWorker {
        @OnJob('reports.build-report')
        @Input('string')
        @Output('undefined')
        async build(shop: string): Promise<void> {
          log.info('report built', { shop });
        }
      }
      return { ShopReportWorker };
    },
  },
});

// the only declaration of the worker: its queues and how many jobs at once
workers.lazy('velo.reports.ShopReportWorker', { queues: ['reports.build-report'], concurrency: 2 });

// hide-start
const lines = logger.$testCapture();
config.load({ sources: [testTool.source()] });
QueueMemory.configure({}).attach();
const container = new Container({ classes: (cls) => cls === QueueHost || cls.name === 'ShopReportWorker' });
const lifecycle = new Lifecycle({ container, registry: new Registry() });
await lifecycle.start();
// hide-end
// the service is running: the queue started, nothing of the report loaded yet
await queues.get().add('reports.build-report', { data: 'kadikoy' });
await queues.get().add('reports.build-report', { data: 'besiktas' });
await (queues.get() as QueueMemory).drain(); // hide
await lifecycle.stop(); // hide
await testResets.$testRun(); // hide
for (const line of lines) if (!['leyyo.core.Lifecycle', 'leyyo.core.ProviderPool'].includes(line.logger)) out(\`log line (\${line.level})\`, { ...line, time: undefined, fields: { ...line.fields, loadMs: undefined } }); // hide`,
      },
      {
        id: 'queues-lazy-record',
        title: 'The report worker keeps its decorators',
        intro:
          'The report worker had its queues in `workers.lazy` and its methods on the class. Marked `@Lazy()`, it keeps both on the class; `leyyo extract` records them, and the queues still start without importing the file.',
        source:
          'queue-mono workspaces/base/README.md "A worker marked `@Lazy()`"; use case queue-u244',
        kind: 'code',
        result:
          'at start `reports.build-report` starts with a concurrency of 2 and `reports.send-report` with 1, from the record, and nothing is imported; the first job of either loads the file (`lazy worker loaded`).',
        code: `// src/reports/report.worker.ts: never imported at start (other code uses import type only)
import { Fqn, Input, Lazy } from '@leyyo/core';
import { OnJob, Worker } from '@leyyo/queue';

@Fqn('velo.reports.ReportWorker')
@Lazy()
@Worker({ connection: 'reports' })
export class ReportWorker {
  @OnJob('reports.build-report', { concurrency: 2 })
  @Input(BuildReportDto)
  async build(data: BuildReportDto): Promise<void> { /* ... */ }

  @OnJob('reports.send-report')
  @Input(SendReportDto)
  async send(data: SendReportDto): Promise<void> { /* ... */ }
}

// its record in src/leyyo/gen/lazy.ts (kind 'worker'), written by leyyo extract
// data: {
//   options: { connection: 'reports' },
//   methods: [
//     { member: 'build', args: ['reports.build-report', { concurrency: 2 }] },
//     { member: 'send', args: ['reports.send-report'] },
//   ],
// }`,
      },
    ],
    nest: 'A `@Processor` of `@nestjs/bullmq` lives in a module imported at start; nothing starts a worker for a processor whose module is not loaded.',
  },
  {
    id: 'push',
    level: 'scale',
    label: 'Jobs pushed by a platform',
    summary:
      "Where a platform hands the jobs over instead of being polled (an edge queue consumer, a function a queue triggers, a hosted queue’s webhook), the workers run in `push` mode: no worker of the driver starts, and the platform’s messages go to `workers.deliver(queue, jobs)` (`{ connection }` too), which runs each through the `@OnJob` method of its queue and answers a `JobOutcome` per job, in order. `workers.useMode('push')` is called before the start, so `QueueHost` mounts the workers this way (`workers.mode` reads it, `pull` by default; a mode that is not one of the literals is `leyyo.queue.invalid-options`). A job handed over is a `WireReceived`: `id`, `value` (the JSON body as text), `headers`, `attempt` (the platform’s count, from 1) and `retries`. A `JobOutcome` is `isOk`, a failed try (`isOk: false`, `isFinal: false`, with its `error`: the platform tries it again) or `isFinal` (it failed for good: a `ValidationError`, data that does not pass, or its last try; the platform must not try again). Both are stable public contracts. The platform keeps the retries; nothing is tried again in the process. `concurrency` holds in the process, the other jobs of a batch waiting for a slot. A try that timed out is answered once its handler ended, so the platform never gives the job to another worker while it still runs here. A stopped, paused or closed worker, and the pool after a shutdown, answer every job as a failed try with `QueueWorkerStoppedError`, so the platform delivers it again. A queue without a pushed worker is `leyyo.queue.no-push-worker`; `deliver` on a pulling worker is `leyyo.queue.not-push`. A pushed worker takes no `groupConcurrency` or `rateLimit`: the platform sets those. Without `QueueHost`, `queue.process({ queue, mode: 'push', handler })` answers a `Processor` whose `deliver(jobs)` does the same. The message brokers page has the same for messages (`listeners.deliver`).",
    examples: [
      {
        id: 'queues-push',
        title: 'Welcome mails, handed over by the platform',
        intro:
          'The mail service of Velo runs where a queue consumer of the platform hands it the jobs. Its worker runs pushed: three jobs come in one batch, one of them with an address the worker refuses, one on its first try of a flaky mailer.',
        source: 'queue-mono workspaces/base/README.md "Jobs pushed by a platform"',
        kind: 'run',
        logs: false,
        code: `import { Input, Output, ValidationError } from '@leyyo/core';
import { config, Container, Lifecycle, Registry, testResets } from '@leyyo/core'; // hide
import { OnJob, QueueHost, Worker, workers } from '@leyyo/queue';
import type { WireReceived } from '@leyyo/queue';
import { QueueMemory } from '@leyyo/queue/testing'; // hide
import { testTool } from '@leyyo/core/testing'; // hide

const sent: string[] = [];

@Worker()
class WelcomeWorker {
  @OnJob('emails.send-welcome')
  @Input('string')
  @Output('undefined')
  async send(to: string): Promise<void> {
    if (!to.includes('@')) throw new ValidationError({ field: 'to' }); // never better on a next try
    if (to.startsWith('flaky')) throw new Error('mailer timed out');
    sent.push(to);
  }
}

// src/worker.ts, before the start
workers.useMode('push');
// hide-start
config.load({ sources: [testTool.source()] });
QueueMemory.configure({}).attach();
const container = new Container({ classes: (cls) => cls === QueueHost || cls === WelcomeWorker });
const lifecycle = new Lifecycle({ container, registry: new Registry() });
await lifecycle.start();
// hide-end
// the platform's batch, as the host builds it
const job = (id: string, data: unknown, attempt = 1): WireReceived => ({ id, value: JSON.stringify(data), headers: {}, attempt, retries: 3 });
const outcomes = await workers.deliver('emails.send-welcome', [
  job('j-1', 'ada@example.com'),
  job('j-2', 'flaky@example.com'),
  job('j-3', 'not an address'),
]);
out('outcomes', outcomes.map((o) => (o.isOk ? 'ok' : o.isFinal ? \`final: \${o.error.name}\` : \`try again: \${o.error.message}\`)));
out('sent', sent);
out('a queue without a pushed worker', await testTool.rejectionCodeOf(() => workers.deliver('emails.send-receipt', [])));
await lifecycle.stop(); // hide
workers.useMode('pull'); // hide
await testResets.$testRun(); // hide`,
      },
    ],
    nest: 'A NestJS queue (BullMQ) is polled by its worker; a job a platform pushes is a route of your own that calls the processor by hand.',
  },
  {
    id: 'scheduling',
    level: 'build',
    label: 'Delays, priorities and keys',
    summary:
      '`delayMs` runs a job no sooner than that (a reminder in an hour), up to the longest wait the driver keeps (`maxDelayMs`: 15 minutes on SQS; BullMQ and pg-boss have no limit). A longer one is refused when the job is added (`leyyo.queue.delay-too-long`), never shortened, since a job that runs earlier than asked is a bug nobody sees; a wait of days, a time of day or a job tied to records belongs to the delayed jobs of `@leyyo/delayed`, as the queue has no `runAt`. `priority` (0 to `MAX_PRIORITY`, higher first) lets an urgent job pass the others; `key` adds a job once until that job is finished, and an add of the same key answers its id again, so a double click or a retried request does not queue the work twice. A driver says what its system cannot do (`hasPriority`, `hasProgress`, `hasJobState`, `hasUniqueKey`), and a call it cannot keep is refused instead of ignored. Why refuse and not ignore: a priority that is silently dropped looks fine on a laptop and lets the brake repair wait behind a hundred routine checks in production.',
    examples: [
      {
        id: 'queues-scheduling',
        title: 'Brakes first, the reminder later',
        intro:
          'A rider reported bad brakes on b-17 while the mechanics’ queue was full of routine checks. Now a safety report jumps the queue, and the “check again tomorrow” reminder waits for its time. The jobs are added before the worker starts, so their order shows.',
        kind: 'run',
        logs: false,
        code: `import { QueueHost, queues } from '@leyyo/queue';
import { QueueMemory } from '@leyyo/queue/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [QueueHost], setup: () => { QueueMemory.configure({}).attach(); } }); // hide
// src/fleet/inspection.service.ts
await queues.get().add('fleet.inspect-bike', { data: { bikeId: 'b-21', reason: 'routine' } });
await queues.get().add('fleet.inspect-bike', { data: { bikeId: 'b-17', reason: 'brakes reported' }, priority: 10 }); // safety first
await queues.get().add('fleet.inspect-bike', { data: { bikeId: 'b-30', reason: 'reminder' }, delayMs: 150 }); // tomorrow, here 150 ms
await queues.get().add('fleet.inspect-bike', { data: { bikeId: 'b-44', reason: 'flat tyre' } });

// src/fleet/inspection.worker.ts
const inspected: string[] = [];
await queues.get().process({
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
        title: 'A double click queues one inspection',
        intro:
          'The mechanic’s tablet lags, so “inspect” gets tapped twice. With a key, the second add answers the id of the first job, while that one is unfinished.',
        kind: 'run',
        logs: false,
        code: `import { QueueHost, queues } from '@leyyo/queue';
import { QueueMemory } from '@leyyo/queue/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [QueueHost], setup: () => { QueueMemory.configure({}).attach(); } }); // hide
// src/fleet/inspection.controller.ts
function requestInspection(bikeId: string): Promise<string> {
  return queues.get().add('fleet.inspect-bike', { data: { bikeId, reason: 'flat tyre' }, key: \`inspect-\${bikeId}\` });
}

const jobId = await requestInspection('b-44');
const jobIdOfSecondTap = await requestInspection('b-44');
out('jobId', jobId);
out('jobIdOfSecondTap', jobIdOfSecondTap);
await app.stop(); // hide`,
      },
    ],
    nest: 'Options of BullMQ’s `add` (`delay`, `priority`, `jobId`), Redis only.',
  },
  {
    id: 'retries',
    principles: ['retry-backoff', 'graceful-degradation'],
    level: 'scale',
    label: 'Retries, and jobs that failed for good',
    summary:
      'A rejection is a failed try: the job is tried again (`retries`, 3), after `retryDelayMs` (1 s), doubled before each further try with `isBackoff`; a job may give its own. A `ValidationError` fails it at once. After its last try a job stays `failed` in the queue, where `findJob` shows it (`state: failed`, `attempts`), and is never dropped: a person decides what happens to it. The log says when a job was given up: the last failed try is the error line `a job failed and is not tried again` with `isFinal: true`, the tries before it `a job failed`. The states are `JobState`: `waiting`, `delayed`, `active`, `completed`, `failed`, listed in that order by `JobStateItems` for a filter or a dashboard. `listFailed` lists the failed jobs with the name of the last error in `reason` (the memory queue keeps no list of them: its `hasFailedJobs` is false). The name is the one the HTTP answers give, through `contractNames` of the core: the error’s FQN (`leyyo.queue.QueueTimeoutError`, `velo.mails.MailboxRejectedError`), the class name for a class without one (`Error`; an error class of the application without an FQN also logs the warning `leyyo.core.fqn.missing`, so give it one), and for an error revived from another service the name it came with. Never its message or stack, which no driver keeps and which may hold personal data. Why the FQN: two `TimeoutError`s of two packages stay two errors on the failed list, and a dashboard can filter on a name that never changes with a rename of the class. Then `retryFailed` runs them again with all their tries once the cause is fixed, and `removeFailed` deletes them (pg-boss and BullMQ; SQS keeps them in `<name>--failed`). Delivery is at least once on every driver: a job whose pod died (or stalled, or ran past the system’s own limit) is run again, so a handler must be safe to run twice. Nothing remembers by itself which jobs ran; a worker method with `@Idempotent()` of `@leyyo/caller-idempotency` does, for jobs that carry a key (the `idempotency-key` header, or a field of the format `leyyo.caller.IdempotencyKey`): the redelivery of a job that ended gets its first result and the handler is not called again, while a job that failed with a 5xx, or whose pod died half-way, runs again (/cookies-sessions-limits/#idempotency-messages). The failed list is read and worked from an isolated worker too: there `listFailed`, `retryFailed`, `removeFailed`, `findJob` and `cancel` are made on the main thread’s connection of the same name and answered to the worker (`failedAt` as an ISO text, as the API gives it), so a heavy digest of the failed jobs never needs a connection of its own (/isolated-workers/#relay). In a test, `drain()` of `QueueMemory` waits for the retries: it answers once no job runs and none waits for its next try, so the test waits for no clock (a job whose queue has no worker, or that waits for its own `delayMs`, is not waited for).',
    examples: [
      {
        id: 'queues-retries',
        title: 'The mail provider throttles, the receipt still goes out',
        intro:
          'On the first warm Saturday the mail provider throttled Velo for a minute, and receipts sent then were simply lost. Now a refused send is tried again, and the third try gets through. Two retries and waits of 5 ms here (`QUEUE_PGBOSS_RETRIES=2`, `QUEUE_PGBOSS_RETRY_DELAY_MS`); `mailer.send` stands for the provider’s client, busy twice.',
        kind: 'run',
        code: `import { logger } from '@leyyo/core';
import { QueueHost, queues } from '@leyyo/queue';
import { QueueMemory } from '@leyyo/queue/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [QueueHost], setup: () => { QueueMemory.configure({ retries: 2, retryDelayMs: 5 }).attach(); } }); // hide
const mailer = { send: async (attempt: number): Promise<void> => { if (attempt < 3) throw new Error('421 try again later'); } }; // hide
const log = logger.named('velo.mails');

// src/mails/receipt.worker.ts
await queues.get().process({
  queue: 'mails.send-receipt',
  handler: async (job) => {
    await mailer.send(job.attempt); // throws while throttled; the queue tries again
    log.info('receipt sent', { to: (job.data as { to: string }).to, attempt: job.attempt }); // the logger masks the address
  },
});

await queues.get().add('mails.send-receipt', { data: { to: 'ada@example.com' } });
await (queues.get() as QueueMemory).drain(); // hide
await app.stop(); // hide
for (const line of app.logs) if (line.logger.startsWith('velo.')) out(\`log line (\${line.level})\`, { ...line, time: undefined }); // hide`,
      },
      {
        id: 'queues-failed',
        title: 'The receipts that failed while the mail domain was misconfigured',
        intro:
          'A DNS change broke the mail domain for an hour, and forty receipts failed every try. Once it was fixed, support looked at them and sent them again. On pg-boss or BullMQ, where `hasFailedJobs` is true.',
        kind: 'code',
        code: `// src/mails/failed-receipts.task.ts
const page = await queues.get().listFailed('mails.send-receipt', { limit: 50, offset: 0 });
// { items: [{ id, attempts, reason: 'velo.mails.MailboxRejectedError', failedAt }], pagination: { limit, offset, total } }

await queues.get().retryFailed('mails.send-receipt', page.items.map((i) => i.id)); // all their tries again
await queues.get().removeFailed('mails.send-receipt', ['job-77']); // a rider who deleted the account: gone for good`,
      },
      {
        id: 'queues-failed-isolated',
        title: 'The Monday digest of failed receipts, built in a worker',
        intro:
          'Support wanted the failed receipts of the week as a spreadsheet every Monday, and the spreadsheet library is heavy, so the digest is an `@Isolated()` class. It used to get the failed jobs handed in by its caller, since a worker has no queue connection. Now it asks the queue itself: the main thread’s connection `mails` answers, and the receipts that failed only because the provider throttled are tried again from there.',
        source:
          'queue-mono workspaces/base/README.md "Dispatchers in an isolated worker"; tests queue-t261, queue-t262, queue-t264',
        kind: 'code',
        result:
          'the page is the one the main thread’s connection `mails` reads, in the context of the digest’s call (its correlation id), with `failedAt` as an ISO text; a `limit` above 100 is corrected to 100 there, never refused. The throttled receipts are `waiting` again with all their tries, the others stay `failed`. A refusal of the main thread (an empty id is `leyyo.queue.invalid-options`) rejects the call in the worker with its class and the frame `at <isolated main thread> (relay leyyo.queue.retry-failed)`; a connection name the main thread never attached is `leyyo.queue.not-found`.',
        code: `// src/support/failed-receipts.digest.ts, run in a worker
import { Fqn, Isolated } from '@leyyo/core';
import { queues } from '@leyyo/queue';

@Isolated()
@Fqn('velo.support.FailedReceiptsDigest')
export class FailedReceiptsDigest {
  async build(): Promise<DigestSummary> {
    const mails = queues.get('mails'); // a stand-in for the main thread's connection: nothing opens here
    const page = await mails.listFailed('mails.send-receipt', { limit: 100 });

    // the provider throttled them; it is quiet on a Monday morning, so they go again
    const throttled = page.items.filter((i) => i.reason === 'velo.mails.MailboxThrottledError');
    await mails.retryFailed('mails.send-receipt', throttled.map((i) => i.id));

    return this._toSpreadsheet(page.items); // the heavy library, loaded only in this worker
  }
}`,
      },
    ],
    nest: 'Retries of BullMQ (`attempts`, `backoff`); failed jobs read through its own API or a board of its own.',
  },
  {
    id: 'timeouts',
    principles: ['timeouts'],
    level: 'scale',
    label: 'A job that takes too long',
    summary:
      'One try may run `jobTimeoutMs` (15 minutes). When it passes, the try’s `job.signal` is aborted with `HandlerTimeoutError`, and the worker keeps the job (its lock, its visibility) up to `jobGraceMs` for the handler to end; then the try fails and the job is tried again. A handler that has not ended keeps its slot of the worker’s `concurrency` until it does, so a pod never runs more jobs than its concurrency, and every driver keeps such a job hidden until the handler ended, so it never runs twice at once while the worker runs. A stop or close of the worker aborts the running tries’ signals with `QueueWorkerStoppedError` and waits at most `jobGraceMs`: a handler that ends by then keeps its result, one that does not fails its try and the job is tried again, so a handler that ignores its signal may run next to that try. A pause aborts nothing. Why a signal and not a kill: JavaScript cannot cancel a running promise, so the handler is asked to stop and must listen, passing `job.signal` to every call; and it stays idempotent, since a try that ignored its signal may still land. `callTimeoutMs` (2 minutes) bounds every call of the connection itself.\n\n**A job past its deadline.** `deadline` of `add` is the time after which a job is not run anymore, a `Date` or epoch milliseconds, given per job (`queue.add(QUEUE, { data, deadline: Date.now() + 300_000 })`: a one-time code nobody can use after five minutes). It travels in the job’s `Deadline` header and is never taken from the deadline of the call that adds the job: a job added by a request is meant to outlive it. A worker reads it at every try, on every driver and for a pushed job: a job taken after it is not run and fails for good with `QueueJobExpiredError` (410, the `reason` in `listFailed`) whatever tries are left, logged and counted in `queue_jobs_expired_total`, never as a try. A job ends `failed` and is not dropped, because a job needs a final state someone can read. A job taken in time runs with the time left as the deadline of its call (`callDeadline.remainingMs`, `callDeadline.signal`), so the calls it makes send it on; its own `signal` still ends at `jobTimeoutMs` only. A job added with `tx` keeps its deadline through the outbox.',
    examples: [
      {
        id: 'queues-timeouts',
        title: 'The yearly report that hung all night',
        intro:
          'The yearly report of Kadıköy hung on a stuck database query and held a worker slot until a person noticed in the morning. Now its try is stopped after its time, one second here (the least `jobTimeoutMs` takes), and the second try builds it. `buildReport` stands for the query, given the signal.',
        kind: 'run',
        code: `import { logger } from '@leyyo/core';
import { QueueHost, queues } from '@leyyo/queue';
import { QueueMemory } from '@leyyo/queue/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

// hide-start
const app = await testKit.app({
  classes: [QueueHost],
  setup: () => { QueueMemory.configure({ jobTimeoutMs: 1000, jobGraceMs: 0, retries: 1, retryDelayMs: 5 }).attach(); },
});
const buildReport = (attempt: number, signal: AbortSignal): Promise<void> =>
  attempt > 1
    ? Promise.resolve()
    : new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
// hide-end
const log = logger.named('velo.reports');

// src/reports/yearly-report.worker.ts
await queues.get().process({
  queue: 'reports.build-yearly',
  handler: async (job) => {
    await buildReport(job.attempt, job.signal); // the signal cancels the query when the time is up
    log.info('report built', { shop: (job.data as { shop: string }).shop, attempt: job.attempt });
  },
});

await queues.get().add('reports.build-yearly', { data: { shop: 'kadikoy' } });
await (queues.get() as QueueMemory).drain(); // hide
await app.stop(); // hide
for (const line of app.logs) if (line.logger.startsWith('velo.')) out(\`log line (\${line.level})\`, { ...line, time: undefined }); // hide`,
      },
    ],
    nest: 'A timeout of the job in BullMQ, if set; the handler is not told and goes on.',
  },
  {
    id: 'lease',
    principles: ['timeouts'],
    level: 'scale',
    label: 'Leases and fencing: a job another worker took',
    summary:
      'While a job runs, its worker holds a lease on it: BullMQ a lock in Redis, renewed every half of `lockDurationMs` (30 s); SQS the visibility of the message, kept hidden 30 s at a time and renewed every 10 s; pg-boss the active state of the job, kept by its heartbeat (`QUEUE_PGBOSS_HEARTBEAT_SECONDS`, 30 by default since `@leyyo/queue-pgboss` 2.0.55: the job of a killed pod is taken again once no beat came for 30 seconds, at pg-boss’s next maintenance round; `0` turns it off and waits for the expiry, about 16 minutes 45 seconds, the default up to 2.0.54). A lease lasts only as long as it is renewed, and a renewal can fail while the handler goes on: Redis unreachable for this pod only, an event loop blocked for half a minute, a network that drops the extension. The server then gives the job to another worker, and two handlers would run it at once, the late one writing over the work of the other. Fencing stops the late one. When a driver can no longer keep the lease, it aborts the lease of that job (`leaseLost` of the job it hands the base); the base aborts the handler’s `job.signal` with the reason (`QueueUnavailableError`, `op: lease`, or the driver’s own), stops waiting for it like at its timeout, and fails the try, so the job goes on with the worker that has it now. BullMQ is fenced when it reports `lockRenewalFailed`, and also when no renewal came within `lockDurationMs` less a quarter of the renewal time (26.25 s of 30 s), so a renewal that hangs is caught before the lock runs out. SQS is fenced when no extension worked for the visibility less one beat. pg-boss aborts the job’s signal when its heartbeat finds the claim gone (expired, failed, taken elsewhere), and Leyyo fails or cancels a job with its id and its try (`retryCount`), so a late worker can never settle a try that is no longer its own: that pair is the fencing token. Fencing ends what the process controls: a handler that ignores its signal, or a write already sent, still lands. So a handler passes `job.signal` to every call it makes, and a write that must not land twice carries its own guard (an idempotency key, a version checked in the update).',
    examples: [
      {
        id: 'queues-lease',
        title: 'The report one pod lost while Redis was out of reach',
        intro:
          'One pod lost its way to Redis for forty seconds while it built Kadıköy’s monthly report. BullMQ gave the job to another pod, and before fencing the first pod later wrote its half-built report over the finished one. Now the first try is stopped as soon as its lock cannot be renewed, and only the second try writes. A memory queue whose first try of every job loses its lease after 50 ms (hidden) stands for the failed renewal.',
        kind: 'run',
        logs: false,
        code: `import { QueueHost, QueueSetup, QueueUnavailableError, queues, type QueueSettings, type WireProcessOptions, type WireProcessor } from '@leyyo/queue'; // hide
import { QueueMemory, type QueueMemoryOptions } from '@leyyo/queue/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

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
// src/reports/report.worker.ts
await queues.get().process({
  queue: 'reports.build-monthly',
  handler: async (job) => {
    await buildReport(job.attempt, job.signal); // a lost lease aborts the signal, so the late try stops here
  },
});

const jobId = await queues.get().add('reports.build-monthly', { data: { shop: 'kadikoy', month: 11 } });
await (queues.get() as QueueMemory).drain(); // hide

const job = await queues.get().findJob('reports.build-monthly', jobId);
out('job', { state: job?.state, attempts: job?.attempts });
await app.stop(); // hide`,
      },
    ],
    nest: 'BullMQ’s lock renewal, with nothing that tells the handler when a renewal fails: the stalled job runs again on another worker while the first one goes on.',
  },
  {
    id: 'features',
    level: 'scale',
    label: 'Throttles, debounces, groups, rate limits and flows',
    summary:
      'What the systems do beyond the core, under one name each, where the driver has it: `throttleMs` with a `key` adds a job once per window; `debounceMs` with a `key` collects the adds of a burst into one job, run once the adds stop (reindex a product once its edits end); `group` and `groupConcurrency` keep at most that many jobs of one group running over every worker (one shop’s imports at a time); `rateLimit: { max, durationMs }` on a worker bounds how many jobs start in a window over every worker (a mail provider’s limit); `addFlow` adds jobs that wait for others, in any queues. The debounce is one on every driver, not the libraries’ own: the job runs once, `debounceMs` after the last add, with the last data, and an add while it runs starts a new job, so a change made during a run is never lost (pg-boss’s `sendDebounced` puts jobs into clock slots and neither replaces the data nor moves the wait). A driver that lacks one says so (`hasKeyWindows`, `hasDebounce`, `hasGroups`, `hasRateLimit`, `hasFlows`) and refuses it, so a feature never silently does nothing: pg-boss has throttles, debounces, groups and flows, BullMQ throttles, debounces, rate limits and flows; the memory queue has none of them and refuses a debounce with `The memory driver has no debounce of a key`, a flow with `The memory driver has no flows`.',
    examples: [
      {
        id: 'queues-features',
        title: 'Four problems of a growing fleet, one line each',
        intro:
          'A mechanic edits a bike ten times in a minute and search reindexed it ten times; two imports of one shop’s prices ran at once and mixed them up; the mail provider allows ten mails a second; the monthly report needs its sales and fleet parts first. On pg-boss or BullMQ; each line works where the driver says it can.',
        kind: 'code',
        code: `// src/fleet/bike.service.ts
// reindex a bike once its edits stop for 5 seconds (hasDebounce)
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
    ],
    nest: 'Whatever BullMQ has (Pro for groups), through its own API.',
  },
  {
    id: 'checks',
    principles: ['fail-fast'],
    level: 'scale',
    label: 'Queue names and data versions',
    summary:
      'Queues are `<domain>.<command>` in kebab-case: a command, since a job is work someone asked for (`mails.send-receipt`), unlike the event topics of a broker (`rentals.rental-created`), which say what happened. A queue never carries a version: a breaking change of the data raises `dataVersion`, carried in the `data-version` header, and a worker reads both while dispatchers move, since jobs added before a deploy still wait in the queue after it. A received job without the header is version 1; one whose version is no positive integer fails for good, logged, and never reaches the handler. The mistakes are developer errors before anything is added: a queue of another form (`A queue is <domain>.<command> in kebab-case`, for example `mails.sendReceipt`), a data version that is no positive integer (`A data version is a positive integer`), a header the connection writes itself (`RESERVED_HEADERS`: `correlation-id`, `data-version`, `content-type`; `The connection writes this header`), a priority above `MAX_PRIORITY` (1000; `priority is an integer from 0 to 1000`), a `key`, a `group` or a flow’s `ref` longer than `MAX_KEY_LENGTH` (255 characters; `A key is from 1 to 255 characters`), a flow of more than `MAX_FLOW_JOBS` (100) jobs.',
    examples: [
      {
        id: 'queues-checks',
        title: 'Receipts with a PDF link, while old jobs still wait',
        intro:
          'Riders wanted their receipt as a PDF. The new rental service adds version 2 jobs with a `pdfUrl`; jobs added before the deploy, version 1, still wait in the queue. The worker sends both.',
        kind: 'run',
        code: `import { logger } from '@leyyo/core';
import { QueueHost, queues } from '@leyyo/queue';
import { QueueMemory } from '@leyyo/queue/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [QueueHost], setup: () => { QueueMemory.configure({}).attach(); } }); // hide
const log = logger.named('velo.mails');

// added before the deploy: version 1
await queues.get().add('mails.send-receipt', { data: { rentalId: 'r-1' } });
// added after it
await queues.get().add('mails.send-receipt', { data: { rentalId: 'r-2', pdfUrl: '/receipts/r-2.pdf' }, dataVersion: 2 });

// src/mails/receipt.worker.ts
await queues.get().process({
  queue: 'mails.send-receipt',
  handler: async (job) => {
    const receipt = job.data as { rentalId: string; pdfUrl?: string };
    const attachment = job.dataVersion >= 2 ? receipt.pdfUrl : 'none (an older job)';
    log.info('receipt sent', { rentalId: receipt.rentalId, attachment });
  },
});
await (queues.get() as QueueMemory).drain(); // hide
await app.stop(); // hide
for (const line of app.logs) if (line.logger.startsWith('velo.')) out(\`log line (\${line.level})\`, { ...line, time: undefined }); // hide`,
      },
    ],
    nest: 'Queue names by convention; versions in the payload; nothing checks either.',
  },
  {
    id: 'errors',
    principles: ['graceful-degradation'],
    level: 'scale',
    label: 'The errors of a connection, and one it can run without',
    summary:
      "Every driver maps its library’s errors to the same classes, so the code that catches them never knows which system is behind: a server that cannot be reached or a broken connection is `QueueUnavailableError` (503) and marks the connection down; a throttled call or a limit `QueueQuotaError` (429); a call past `callTimeoutMs` `QueueTimeoutError` (504); refused credentials `QueueAuthenticationError`; a job the system refused `QueueJobRejectedError`, one that cannot be read `QueueJobInvalidError`. A route that lets one through answers with its status. `.optional()` lets the service start without the queue: its adds fail at once until it is back, and its workers start once it is. They come back through the restore of the connection (`ConnectionSpec.restore` of the core, on the providers page): the core runs it each time the connection is back, and again with backoff (1 s doubling up to 30 s) while one of them fails to start, whatever the error, so a failed start no longer drops a worker for good. Until all are back the health check is `DOWN`, with the waiting classes in `waiting` and `connection: 'restoring'`; only a developer error (a mistake of the setup, which no retry heals) drops a worker and is logged as `error`.\n\n**Jobs added in the transaction of a record (outbox).** An `add` after a record was saved is two writes on two connections: with the queue down, the record is saved and its job is lost (503). With `tx` the job is written into an outbox of `@leyyo/outbox`, in the caller’s transaction, so the job is committed or rolled back with the record; the outbox’s relay adds it to the queue once the transaction committed and the queue is reachable. The setup attaches the outbox once (`OutboxSql.create().configure({ sql: 'main' }).attach()` of `@leyyo/outbox-sql`), and the add takes the transaction: `queue.add('emails.send-welcome', { data }, { tx })`; `addMany` and the methods of a dispatcher take `{ tx }` too, `addFlow` does not. `@leyyo/outbox` is a peer dependency of `@leyyo/queue`, so a service that adds jobs in a transaction installs it.\n\n**Which outbox.** The jobs go into the outbox `main`; `.outbox('billing')` of the queue’s setup names another one (the queue keeps no outbox table of its own), and a name never attached fails the caller with `leyyo.outbox.unknown`. Without an attached `main` the jobs are kept in memory and added after the commit, which the outbox allows only in `development` and `test` (the memory outbox of the outbox page).\n\n**What stays the same.** Without `tx` nothing changes: the job goes to the queue at once. A job is checked as any add (its queue name, its input), so a wrong job fails the caller’s call and its transaction, not the relay later. `add` answers the job’s id in the outbox, not in the queue; that id travels as the job’s `event-id` header: delivery is at least once, and the worker drops a second copy itself. Jobs with the same `key` reach the queue in the order they were written, the job keeps the correlation id of the call that added it, and a `delayMs` counts from the relay’s add. An isolated worker adds no job in a transaction (`leyyo.queue.outbox-isolated`). The relay, its retries, parked jobs, metrics and health check are the outbox’s: `OutboxHost` runs them and `OutboxSettings` tunes them, as the outbox page describes.\n\n**Second copies of a relayed job.** The relay may add a job twice: the delete of its outbox row failed, and another pod sent it again after the lease. Before a job with an `event-id` header runs, the connection claims its event, and once the handler succeeded it marks the event finished for `eventWindowMs` (24 hours by default, `QUEUE_{DRIVER}_EVENT_WINDOW_MS`, `0` turns it off). A job whose event a job of its queue finished within the window is answered as done without running its handler, logged at `info` and counted in `queue_jobs_duplicate_total`, never as a try; a copy taken while another job of the event runs is dropped too. Only a success finishes an event: a failed try leaves it to its own retry. A job without the header is never dropped, and past the window a copy runs again. A claim that fails (the server does not answer) fails the try, which is tried again. BullMQ keeps the events as Redis keys with a time to live, pg-boss in the table `leyyo_event` of its schema; SQS, QStash and the memory driver keep them in the memory of the process, where a copy is dropped only when the same pod takes it.",
    examples: [
      {
        id: 'queues-errors',
        title: 'The report button while the queue database restarts',
        intro:
          'The PostgreSQL that holds the jobs restarted for a minor upgrade. A shop owner clicked “monthly report” and got a blank error page. Now the click is logged and answered with 503, which the shop app shows as “try again in a minute”. The connection is closed by hand here (hidden) to stand for the restart.',
        kind: 'run',
        code: `import { logger } from '@leyyo/core';
import { QueueHost, QueueUnavailableError, queues } from '@leyyo/queue';
import { QueueMemory } from '@leyyo/queue/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [QueueHost], setup: () => { QueueMemory.configure({}).attach(); } }); // hide
await queues.get().add('reports.warm-up', { data: {} }); // hide
await queues.get().close(); // hide
const log = logger.named('velo.reports');

// src/reports/report.controller.ts
async function requestReport(shop: string): Promise<string> {
  try {
    return await queues.get().add('reports.build-monthly', { data: { shop, month: 11 } });
  } catch (e) {
    if (e instanceof QueueUnavailableError) log.warn('report not queued: the queue is down', { shop });
    throw e; // a ServiceUnavailableError: the route answers 503
  }
}

try {
  await requestReport('kadikoy');
} catch (e) {
  out('message', (e as QueueUnavailableError).message); // what the 503 answer says
}
await app.stop(); // hide
for (const line of app.logs) if (!['leyyo.core.Lifecycle', 'leyyo.core.ProviderPool'].includes(line.logger)) out(\`log line (\${line.level})\`, { ...line, time: undefined }); // hide`,
      },
      {
        id: 'queues-outbox',
        title: 'A welcome mail that is queued only if the customer was saved',
        intro:
          'Velo saved a customer and then added the welcome mail’s job; when the insert of a second customer with the same email failed, the mail had already been queued. Now the job is added in the customer’s transaction. The first sign-up commits and its job reaches the worker; the second rolls back and leaves no job. SQLite in memory stands for the database and the memory queue for the server; `mails` is what the worker got.',
        kind: 'run',
        logs: false,
        code: `// src/customers/customer.service.ts
import { OutboxHost, outboxes } from '@leyyo/outbox';
import { OutboxSql } from '@leyyo/outbox-sql';
import { QueueHost, queues } from '@leyyo/queue';
import { QueueMemory } from '@leyyo/queue/testing'; // hide
import { SqlHost, sqls } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test'; // hide

// hide-start
const mails: unknown[] = [];
const app = await testKit.app({
  classes: [SqlHost, QueueHost, OutboxHost],
  config: { OUTBOX_SCHEMA_ON_START: 'true' }, // hide
  setup: () => {
    SqlSqlite.create().configure({ file: ':memory:' }).attach();
    QueueMemory.configure({}).attach();
    OutboxSql.create().configure({ sql: 'main' }).attach();
  },
});
const db = sqls.get();
await outboxes.applySchema();
await db.execute('CREATE TABLE customers (email TEXT PRIMARY KEY, name TEXT NOT NULL)');
await queues.get().process({ queue: 'emails.send-welcome', handler: async (job) => { mails.push({ ...(job.data as object), hasEventId: job.headers?.['event-id'] !== undefined }); } });
// hide-end
// src/main.ts: the outbox main, on the SQL connection main
// OutboxSql.create().configure({ sql: 'main' }).attach();

const signUp = (email: string, name: string) =>
  db.transaction(async (tx) => {
    const jobId = await queues.get().add('emails.send-welcome', { data: { email, name } }, { tx });
    await tx.execute('INSERT INTO customers (email, name) VALUES (?, ?)', [email, name]);
    return jobId;
  });

out('typeof (await signUp(...))', typeof (await signUp('ayse@velo.test', 'Ayşe'))); // the id in the outbox
try {
  await signUp('ayse@velo.test', 'Ayse again'); // the same email: the insert fails, the job rolls back
} catch (e) {
  out('(e as Error).name', (e as Error).name);
}
out('await outboxes.get().stats()', await outboxes.get().stats()); // one job waits, not two

await outboxes.get().runOnce(); // hide
await new Promise((resolve) => setTimeout(resolve, 50)); // hide
// a moment later, once the relay added it to the queue
out('mails', mails);
await app.stop(); // hide`,
      },
      {
        id: 'queues-optional',
        title: 'A report queue the service can run without',
        intro:
          'Reports run on a PostgreSQL of their own. When it is down, renting bikes must still work; only the report button waits.',
        kind: 'code',
        code: `// src/main.ts
import { QUEUE_PGBOSS_CONFIG, QueuePgboss } from '@leyyo/queue-pgboss';

QueuePgboss.create('reports').configure(QUEUE_PGBOSS_CONFIG).optional().attach();
// down at the start: logged once, probed in the background; its adds fail at once with
// QueueUnavailableError until it is back; its workers start once it is back, tried again with
// backoff while one fails, and the health check is DOWN (connection: 'restoring') until all are`,
      },
    ],
    nest: 'The errors of BullMQ and ioredis, mapped by hand.',
  },
  {
    id: 'drivers',
    principles: ['12f-3'],
    level: 'scale',
    label: 'The drivers',
    summary:
      'pg-boss in PostgreSQL is the default. Why: the jobs live beside the records, in the database the service backs up already, and a job can be added in the same transaction as the record it is about. BullMQ in Redis needs a Redis that keeps its data (AOF), never the cache Redis, which loses everything when it restarts. Amazon SQS through the AWS SDK, with the credentials of `@leyyo/cloud-aws`. Upstash QStash over its HTTP API, pushing the jobs to a route of the service (below). BullMQ and pg-boss fall back to `CACHE_IOREDIS_*` and `SQL_POSTGRES_*` (secrets excepted) and, when the connection opens, share a connection the service attached already with the same parameters. `eager` is no parameter (it says when a connection opens, not to what), so a root that opens at the start (`CACHE_IOREDIS_EAGER`, `SQL_POSTGRES_EAGER`) is shared too. The PostgreSQL connection that pg-boss opens is one of `@leyyo/sql-postgres` and follows the transport policy as such: off loopback it needs verified TLS, and an exception stated on the queue (`insecure: { reason }` in its options, `QUEUE_PGBOSS_INSECURE_REASON`) goes with it to that connection, so it is stated once, for the server it is about (/providers/#transport-exceptions). Each setup takes the library’s own options in `.native(...)`: `QueuePgbossSetup` the options of pg-boss without its database ones (the connection comes from the config), `QueueBullmqSetup` the ioredis options of BullMQ’s own connection, `QueueAwsSetup` the options of the SQS client, whose `region` and `endpoint` give way to those of the config. BullMQ runs the same on one Redis server, Sentinel and a Redis Cluster, so moving to a cluster needs no change in code: the driver gives BullMQ every queue name hash-tagged (`orders.send` is `{orders.send}`, its keys `bull:{orders.send}:wait`, ...), so the keys of a queue share one slot, as BullMQ’s Lua scripts need, and the queues spread over the shards; errors, logs, metrics, hooks and jobs keep the plain name, and a queue name with `{` or `}` is refused (`leyyo.queue.invalid-queue`). Jobs added before the tags (under `bull:orders.send:*`) are not read any more. On a cluster the queue shares a `CacheIoredis` set up with `.cluster()` (same `url` and `prefix`); a connection the queue opens itself is a single server, and a proxy (`.proxy()`) fails at open with `leyyo.queue.bullmq.proxy`, since BullMQ needs `MULTI` and scripts over several keys. `QUEUE_BULLMQ_COMMAND_TIMEOUT_MS` (2000 by default) limits the commands of the queue’s connection, while a worker’s own connection, on a cluster a copy (`duplicate()`) of the shared one, keeps no command or socket timeout: its blocking read waits up to the next delayed job, so a delayed job runs when it is due, not after a cut read.',
    examples: [
      {
        id: 'queues-drivers',
        title: 'The setup line, per system',
        intro:
          'Velo keeps most jobs in its PostgreSQL, mails on a Redis with AOF, and the exports for the city council on SQS in the council’s account. The workers and dispatchers never change; only `main.ts` does.',
        kind: 'code',
        code: `// src/main.ts
import { QUEUE_PGBOSS_CONFIG, QueuePgboss } from '@leyyo/queue-pgboss';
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
    level: 'scale',
    label: 'Upstash QStash: jobs pushed to the service',
    summary:
      '`@leyyo/queue-qstash` (0.1.0) runs the jobs of a service on Upstash QStash, for a service with no server of its own to keep a queue (serverless, edge). It speaks QStash’s HTTP API without an SDK and is pushed instead of polled: `add` publishes a job (`POST /v2/publish/...`) to `{deliveryUrl}/leyyo/queue/qstash/{queue}` with `Upstash-Retries`, `Upstash-Retry-Delay` (doubled with `isBackoff`), `Upstash-Delay` (whole seconds, rounded up) and the job’s headers (`Upstash-Forward-Leyyo-H-*`, back as `Leyyo-H-*`). The first worker adds the route `POST /leyyo/queue/qstash/:queue` to the HTTP server of `@leyyo/server`, under its context path. Since anyone on the internet can call that route, every delivery is checked first with the `qstash` scheme of `@leyyo/webhook-signature` (0.1.5): `Upstash-Signature` is a JWT signed with the current or the next signing key, whose `sub` must be that address and whose `body` the SHA-256 of the body; one that fails is answered 401, logged as a warning and never runs. The answer tells QStash what to do: 200 when the job succeeded, 500 to try it again (QStash waits as told), 489 with `Upstash-NonRetryable-Error: true` when it failed for good (a `ValidationError`, or its last try), 503 when no worker of the queue runs in the process. The worker’s `concurrency` is kept in the process: a delivery past it waits for a free slot, and several workers of a queue (two pods, or two in one process) share the deliveries. The connection asks QStash for its queues as it opens, so a wrong token fails at the start; without a token, a current signing key or a delivery address it is the developer error `leyyo.queue.qstash.missing-options`. `QueueQstash.create(name?)` answers a `QueueQstashSetup`, whose `.configure(...)` takes `QUEUE_QSTASH_CONFIG` (the FQN of `QueueQstashConfig`, which reads `QUEUE_QSTASH_*` when the connection opens) or a `QueueQstashOptions` object; the connection fields are sealed, and the tuning options are those of every driver. The limits: no priorities, no progress, no job states (`findJob` is refused, since a delivered message cannot be read back), no unique keys (QStash’s deduplication holds for 10 minutes only), no throttles, debounces, groups, rate limits, flows or list of failed jobs (QStash keeps those in its dead letter queue); delivery is at least once. QStash’s own queues (`/v2/enqueue`) are not used: their parallelism is set by the publisher, which does not know the worker’s `concurrency`. Behind a gateway that changes the path, `deliveryUrl` is the public address, while the route stays under the server’s own context path.',
    examples: [
      {
        id: 'queues-qstash',
        title: 'Receipts from a service that runs on an edge platform',
        intro:
          'The rider-facing API of Velo moved to an edge platform with no long-running process to poll a queue. QStash keeps the jobs and calls the service back when one is due. The worker is the one of any driver; the example needs a QStash account and a public address.',
        kind: 'code',
        code: `// src/main.ts
import { QUEUE_QSTASH_CONFIG, QueueQstash } from '@leyyo/queue-qstash';

QueueQstash.create().configure(QUEUE_QSTASH_CONFIG).attach();
// QUEUE_QSTASH_TOKEN, QUEUE_QSTASH_CURRENT_SIGNING_KEY, QUEUE_QSTASH_NEXT_SIGNING_KEY
// QUEUE_QSTASH_DELIVERY_URL=https://api.velo.example/rentals-api

// src/mails/receipt.worker.ts: QStash pushes each job to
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

// src/rentals/rental.service.ts: a receipt a minute after the ride (Upstash-Delay: 60s)
await queues.get().add('mails.send-receipt', { data: { rentalId: 'r-1001', to: 'ada@example.com' }, delayMs: 60_000 });

await queues.get().add('mails.send-receipt', { data: receipt, priority: 10 });
// DeveloperError leyyo.queue.no-priority: QStash takes jobs in the order they come`,
      },
    ],
    nest: 'The `@upstash/qstash` SDK, its `Receiver` called by hand in a controller that checks the signature and runs the job.',
  },
  {
    id: 'connection-scope',
    level: 'scale',
    label: 'Connection scope: one client for the process',
    summary:
      "`connectionScope` of the options (`QueueConnectionScope`, a literal whose values `QueueConnectionScopeItems` lists: `process` and `request`) says how long the client lives. `process`, the default, opens it once (at bootstrap when the connection is eager or a worker takes jobs from it, else on its first add) and shares it with every call until shutdown, so `native` is one object for the process. `request` is for runtimes that forbid reusing a socket across requests (Cloudflare Workers): one client per request, so `native` belongs to the request that reads it and is never kept in a field or across requests. `queue.connectionScope` tells the scope, once the config is loaded for a connection that reads its config. It is given in code only (`.configure({ connectionScope })`): no driver config reads it, since it follows the runtime, not the deployment. Every driver runs `process` only today (`QueueAws`, `QueueBullmq`, `QueuePgboss`, `QueueQstash` and `QueueMemory`); `request` on one is the developer error `leyyo.queue.unsupported-scope`, never ignored: at `.attach()` for options in code, or at start when a driver turns the values of its config into options that ask for it. A driver that runs per request adds `request` to its `connectionScopes`. The scope does not change when it opens. A connection of the `request` scope never opens at start, also on a driver that opens at start by default: `eager: true` in its options, or `QUEUE_{DRIVER}_EAGER` in its driver’s config, is the developer error `leyyo.queue.eager-request`, at `.attach()` for options in code or at start for a config, and `QUEUE_EAGER=true` fails the start with it too while such connection is attached. A worker that takes its jobs from the connection (pull, the default) is refused on a connection of the `request` scope: the start fails with the developer error `leyyo.queue.request-inbound`, for a held or a lazy worker too, since a worker holds its consumer open for the life of the process while a client of that scope closes with its request. Pushed workers (`workers.useMode('push')`, the section on jobs pushed by a platform) take nothing from the connection and are allowed, and so is a class without a worker method, so a connection of the `request` scope adds jobs, and runs them only when a platform pushes them. A direct `queue.process(...)` in pull mode (the default) on such a connection throws the same developer error, `leyyo.queue.request-inbound`, for the same reason; a worker with `mode: \'push\'` (its jobs handed in with `Processor.deliver(...)`) is allowed.",
    examples: [
      {
        id: 'queues-connection-scope',
        title: 'The mail queue with one client per request, refused',
        intro:
          'The mail queue is tried with one client per request, as a Worker would need. No driver runs that way yet, so the attach refuses it, before any other check of the scope (`eager-request`, `request-inbound`) is asked.',
        source: 'queue-mono workspaces/base/README.md "Connection scope"',
        kind: 'run',
        logs: false,
        code: `import { QueueConnectionScopeItems, QueueHost, queues } from '@leyyo/queue';
import { QueueMemory } from '@leyyo/queue/testing'; // hide
import { testKit } from '@leyyo/test'; // hide
import { testTool } from '@leyyo/core/testing'; // hide

out('scopes', QueueConnectionScopeItems);
const app = await testKit.app({ classes: [QueueHost], setup: () => { QueueMemory.configure({}).attach(); } }); // hide
out('connectionScope', queues.get().connectionScope); // process: one client for the process

// one client per request: no driver runs it today
out('request', testTool.codeOf(() => QueueMemory.create('edge').configure({ connectionScope: 'request' }).attach()));
await app.stop(); // hide`,
      },
    ],
    nest: 'A BullMQ queue made by its module lives as long as the module; a per-request client is written by hand.',
  },
  {
    id: 'operations',
    principles: ['12f-11'],
    level: 'scale',
    label: 'Health, metrics and hooks',
    summary:
      "`QueueHost` gives every connection a non-critical health check, `queue-<name>` (`UP` with `connection: 'idle'` before it opens, held workers as `held`: `QUEUE_LISTENERS=off` keeps a web pod from taking jobs until `workers.start(...)`), and `queueMetrics` counts the jobs added, run and failed and their durations, labelled by the queue, never by a job’s data. A hook (`queues.hook(...)`) is told when a connection opens and closes, with how it was configured; a secret field goes out as an HMAC digest. The workers and dispatchers report their endpoints like the readers and writers of a broker. With a tracer plugged into the core (`@leyyo/app-otel`), `add` writes `traceparent` from the active span, and every try of a job runs in a span `process <queue>` (a `CONSUMER` span), a child of the trace the job carries (a job without one starts its own), whatever the connection’s baggage trust; the worker method’s span (`INTERNAL`) is its child, the lines written after the handler (its failure) carry the trace ids, and the span ends with `messaging.system` (the driver), `messaging.destination.name` (the queue), `messaging.message.id` (the job id), `ctx.kind` and `ctx.correlationId`, and with the error of a try that failed. Without a tracer nothing is started.",
    examples: [
      {
        id: 'queues-operations',
        title: 'A log line when a queue connection opens and closes',
        intro:
          'Operations asked for one line in the log when each connection opens and closes, with the options it runs with, so “were the workers running at all last night?” has an answer. A hook on the area, attached in `main.ts` before the start.',
        kind: 'run',
        code: `import { logger } from '@leyyo/core';
import { QueueHost, queues } from '@leyyo/queue';
import { QueueMemory } from '@leyyo/queue/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const log = logger.named('velo.ops');

// src/main.ts
queues.hook({
  opened: (e) => log.info('queue opened', { name: e.name, tech: e.tech, options: e.fields }),
  closed: (e) => log.info('queue closed', { name: e.name }),
});
const app = await testKit.app({ classes: [QueueHost], setup: () => { QueueMemory.configure({ retries: 5 }).attach(); } }); // hide
// the memory driver opens at the start; one of a server with no workers would open here, at its first add
await queues.get().add('reports.build-monthly', { data: { shop: 'velo-istanbul', month: 11 } });
await app.stop(); // hide
for (const line of app.logs) if (line.logger.startsWith('velo.')) out(\`log line (\${line.level})\`, { ...line, time: undefined }); // hide`,
      },
    ],
    nest: 'A board of BullMQ beside the service; metrics through a library of your choice.',
  },
  {
    id: 'own-driver',
    principles: ['solid-o', 'solid-l'],
    level: 'extend',
    label: 'A driver of your own',
    summary:
      'A queue system the platform has no driver for gets one by extending `QueueBase`, with a setup of `QueueSetup`: the driver opens and closes its client, adds jobs on the wire (`WireJob`: queue, payload, headers, delay, priority, key), starts a processor (`WireProcessor`) that hands it the jobs it receives (`WireReceived`) and tells it the outcome, reads a job’s state, and maps its library’s errors (`errorClassOf`); it says what it can do (`hasPriority`, `hasDebounce`, `hasFlows`, ...). The base gives it the rest: the name and header checks, the correlation id, data versions and baggage, retries and their waits, job timeouts and their grace, `callTimeoutMs`, workers and dispatchers, metrics, health and hooks. `queueSuite` of `@leyyo/queue-testing` is the shared suite every driver passes. A driver says in `static defaultEager` whether its connections open at the start when neither their `eager` nor the area’s key decides: `false` on `QueueBase`, `true` on `QueueMemory`, which opens nothing real.',
    examples: [
      {
        id: 'queues-own-driver',
        title: 'The shape of a driver',
        intro:
          'A partner’s logistics platform has a job system of its own, Acme, and Velo’s battery swaps must run on it. What the driver writes; `QueueMemory` is a complete one to read.',
        kind: 'code',
        code: `// src/queue-acme.ts
import { QueueBase, type QueueSetup, QueueUnavailableError, type QueueErrorClass, type WireJob, type WireProcessOptions, type WireProcessor } from '@leyyo/queue';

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

// test/acme.test.ts: the tests every driver passes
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
    takes:
      'once: the service starts without it; its workers start once it is back, tried again until all are',
  },
  {
    method: '.hook(hook)',
    takes: 'any number: a hook of this connection only, told when it opens and closes',
  },
  {
    method: '.attach()',
    takes:
      'adds the connection to the pool; it opens at bootstrap with a pull worker or `eager` (the memory driver by default), else on its first add',
  },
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
