/**
 * The delayed jobs page (`/delayed-jobs/`): `@leyyo/delayed` and the workspaces of
 * leyyo/delayed-mono (`@leyyo/delayed-sql`, `@leyyo/delayed-document`, `@leyyo/delayed-entity`).
 * A job class and its run; scheduling, a new time, a cancel and a round by hand; the check before a
 * job runs; failed tries, parking and settings; the stores on SQL and document databases; jobs
 * tied to records, of this service or of another, and the jobs of a removed record cancelled at
 * once; the schema step `delayed`; `tick` where no process keeps running; an SMS or a mail at a
 * time; how it differs from the scheduler and the queues, and handing a job to a queue; the timed
 * moves of a state machine; a store of your own. The examples run in memory: the memory store of `@leyyo/delayed/testing` (no
 * Vitest since 0.1.1), SQLite in memory for the SQL store, `DocumentMemory` for the document store
 * and the memory entity store for jobs tied to records. Time is moved by hand: a round runs
 * with `delayedJobs.runDue(at)` at a time hours ahead, and nothing waits. All examples run in one
 * process (`node commands/examples.cjs delayed-jobs`); each stops its test application, which
 * resets the process (`testResets`); their outputs go into `delayed-jobs.generated.json`, without
 * times.
 *
 * The page draws the examples `natural` (`src/components/natural.ts`): each `out('label', expr);`
 * is shown as `console.log(expr);`, so an example reads as an application's code, one scenario
 * each; lines of the test harness end with `// hide`. Edge cases and misuse errors are told in
 * the summary.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

/** The time of a round, moved by hand: `later(3 * HOUR)`. */
const clockOf = (): string => `const HOUR = 60 * 60 * 1000;
const later = (ms: number): Date => new Date(Date.now() + ms); // the time a round runs at`;

/** The hooks are told after the work, without waiting; an example gives them a moment. */
const settleOf = (): string =>
  'const settle = (): Promise<unknown> => new Promise((resolve) => setTimeout(resolve, 20));';

/**
 * The test application of most examples: the memory store of `@leyyo/delayed/testing`, where
 * `main.ts` attaches the SQL store. `classes: []` keeps the runner's host out, so only `runDue`
 * runs rounds.
 */
const appOf = (settings = ''): string => `const app = await testKit.app({
  classes: [],${settings === '' ? '' : `\n  settings: { 'leyyo.delayed.DelayedSettings': ${settings} },`}
  setup: () => {
    delayedJobs.use(memoryDelayedStore()); // main.ts: delayedJobs.use(sqlDelayedStore('main'))
  },
});`;

export const DELAYED_JOBS_SECTIONS: readonly PiiSink[] = [
  {
    id: 'job',
    level: 'beginner',
    principles: ['convention-over-configuration'],
    label: 'A job that runs once, later',
    summary:
      'Some work belongs to a moment that is hours or days away: remind a customer of an unpaid invoice in three days, release a reserved bike at 18:00, send a mail tomorrow at nine. A delayed job of `@leyyo/delayed` is that work: a class with `@DelayedJob(options?)` that extends `BaseDelayedJob<D>` and writes `run(ctx)`, where `D` is its data. `@DelayedJob` takes no FQN; a job is known by its class’s FQN, so the class carries `@Fqn(FQN)` of its namespace (two classes with one FQN are `leyyo.delayed.duplicate-job`). The options are `maxAttempts` (the tries before the job is parked, at least 1, else `leyyo.delayed.invalid-job`) and `description`, for people only. A job class is injectable like a service, and its `run` is a handler in an `event` context: `messaging.system` is `delayed`, `destination` the job and `messageId` the job’s id. `run` gets a `DelayedJobContext`: `job` (the FQN), `jobId`, `key`, `attempt` (1 for the first try), `runAt`, `data` (as JSON gives it back) and `signal`. A job waits in a store the application attaches once, `delayedJobs.use(store)` (a second store is `leyyo.delayed.store-set`), so it survives restarts and runs once across pods; when it ran it is removed.',
    examples: [
      {
        id: 'delayed-first',
        title: 'A reminder in three hours',
        intro:
          'The round an hour later finds nothing due; the one after three hours runs the job, which is then removed. The store is the memory one of `@leyyo/delayed/testing`, where `main.ts` attaches the SQL store; `later(ms)` is the time a round runs at, moved by hand.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Fqn } from '@leyyo/core';
import { BaseDelayedJob, DelayedJob, delayedJobs, type DelayedJobContext } from '@leyyo/delayed';
import { memoryDelayedStore } from '@leyyo/delayed/testing';
import { testKit } from '@leyyo/test';

const FQN = defineNamespace('velo.billing');
${clockOf()}

interface ReminderData {
  invoiceId: string;
  customer: string;
}

@Fqn(FQN)
@DelayedJob({ maxAttempts: 5, description: 'Reminds a customer of an unpaid invoice' })
class InvoiceReminderJob extends BaseDelayedJob<ReminderData> {
  override async run(ctx: DelayedJobContext<ReminderData>): Promise<void> {
    out('reminding', { job: ctx.job, attempt: ctx.attempt, data: ctx.data });
  }
}

${appOf()}
const { outcome } = await delayedJobs.schedule(InvoiceReminderJob, {
  delayMs: 3 * HOUR,
  data: { invoiceId: 'inv-1042', customer: 'Aiko Tanaka' },
});
out('outcome', outcome);

const inOneHour = await delayedJobs.runDue(later(HOUR));
out('inOneHour', inOneHour);

const inThreeHours = await delayedJobs.runDue(later(3 * HOUR + 1000));
out('inThreeHours', inThreeHours);
await app.stop(); // hide`,
      },
      {
        id: 'delayed-not-a-job',
        title: 'A job class without @DelayedJob',
        intro: 'The class is refused when it is scheduled.',
        kind: 'run',
        logs: false,
        code: `import { DeveloperError } from '@leyyo/core';
import { BaseDelayedJob, delayedJobs } from '@leyyo/delayed';
import { memoryDelayedStore } from '@leyyo/delayed/testing';
import { testKit } from '@leyyo/test';

${clockOf()}

class PlainReminder extends BaseDelayedJob<{ invoiceId: string }> {}

${appOf()}
try {
  await delayedJobs.schedule(PlainReminder, { delayMs: HOUR, data: { invoiceId: 'inv-1042' } });
} catch (e) {
  out('error', (e as DeveloperError).code);
}
await app.stop(); // hide`,
      },
    ],
    nest: 'Nothing built in for a time hours away: `@nestjs/schedule`’s `setTimeout` / `SchedulerRegistry.addTimeout` keeps the timer in the process, so a restart or a deploy loses it and every pod runs its own; a Bull or BullMQ job with `delay` survives, in a Redis kept for it.',
  },
  {
    id: 'schedule',
    level: 'beginner',
    principles: ['fail-fast'],
    label: 'Scheduling, a new time, a cancel',
    summary:
      "`delayedJobs.schedule(Job, input)` takes exactly one of `runAt` and `delayMs` (`DelayedTime`; both or none is `leyyo.delayed.invalid-time`, as is a `delayMs` that is not a whole number of 0 or more), the `data`, and optionally a `key` and `onExists` (`ScheduleInput`). `runAt` is ISO 8601 with a zone, `Z` or an offset, and is kept in UTC; a time without a zone would be another moment on every pod, so it is `InvalidRunAtError` (400). A caller with \"tomorrow at noon\" in a user’s zone gives the user’s offset. `delayMs` is turned into `runAt` when scheduled. The answer is a `ScheduledJob`: `id`, `runAt` and `outcome` (`AddOutcome`: `added`, `kept`, `replaced`). A key makes the job one of its kind (one reminder per invoice): its id is made from the job and the key, the same on every pod, and a second `schedule` with the key keeps the waiting job (`onExists: 'keep'`, the default) or replaces its time and data (`'replace'`; `ExistsPolicy`); an empty key is `leyyo.delayed.invalid-key`. `reschedule(id, when)` gives a waiting job another time (an unknown id is `DelayedJobNotFoundError`, 404). `cancel(id)` removes a job that has not started and answers a `ChangeOutcome`: `done`, `running` or `missing`. `find(id)` gives the stored job, or `undefined` once it ran.",
    examples: [
      {
        id: 'delayed-schedule',
        title: 'A return reminder at noon in Istanbul',
        intro: 'The time is kept in UTC; a new time given in another zone is kept in UTC as well.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Fqn } from '@leyyo/core';
import { BaseDelayedJob, DelayedJob, delayedJobs } from '@leyyo/delayed';
import { memoryDelayedStore } from '@leyyo/delayed/testing';
import { testKit } from '@leyyo/test';

const FQN = defineNamespace('velo.rentals');

@Fqn(FQN)
@DelayedJob()
class ReturnReminderJob extends BaseDelayedJob<{ rentalId: string; bike: string }> {
  override async run(): Promise<void> {}
}

${appOf()}
const reminder = await delayedJobs.schedule(ReturnReminderJob, {
  runAt: '2026-11-26T12:00:00+03:00',
  data: { rentalId: 'r-77', bike: 'b-17' },
  key: 'rental:r-77',
});
out('reminder', reminder);

await delayedJobs.reschedule(reminder.id, { runAt: '2026-11-28T10:00:00+01:00' });
const stored = await delayedJobs.find(reminder.id);
out('runAt', stored?.runAt);
await app.stop(); // hide`,
      },
      {
        id: 'delayed-schedule-key',
        title: 'One reminder per rental',
        intro:
          'The rental is extended twice: the first time the waiting reminder is kept, the second time it is replaced, with the new bike.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Fqn } from '@leyyo/core';
import { BaseDelayedJob, DelayedJob, delayedJobs } from '@leyyo/delayed';
import { memoryDelayedStore } from '@leyyo/delayed/testing';
import { testKit } from '@leyyo/test';

const FQN = defineNamespace('velo.returns');

@Fqn(FQN)
@DelayedJob()
class ReturnReminderJob extends BaseDelayedJob<{ rentalId: string; bike: string }> {
  override async run(): Promise<void> {}
}

${appOf()}
const data = { rentalId: 'r-77', bike: 'b-17' };
await delayedJobs.schedule(ReturnReminderJob, { runAt: '2026-11-26T12:00:00+03:00', data, key: 'rental:r-77' });

const kept = await delayedJobs.schedule(ReturnReminderJob, { runAt: '2026-11-27T09:00:00Z', data, key: 'rental:r-77' });
out('kept', { outcome: kept.outcome, runAt: kept.runAt });

const replaced = await delayedJobs.schedule(ReturnReminderJob, {
  runAt: '2026-11-27T09:00:00Z',
  data: { ...data, bike: 'b-21' },
  key: 'rental:r-77',
  onExists: 'replace',
});
out('replaced', { outcome: replaced.outcome, runAt: replaced.runAt });
out('data', (await delayedJobs.find(replaced.id))?.data);
await app.stop(); // hide`,
      },
      {
        id: 'delayed-schedule-zone',
        title: 'A time without a zone',
        intro:
          '`12:00` would be another moment on every pod, so it is refused; a route answers it with 400.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Fqn } from '@leyyo/core';
import { BaseDelayedJob, DelayedJob, delayedJobs, InvalidRunAtError } from '@leyyo/delayed';
import { memoryDelayedStore } from '@leyyo/delayed/testing';
import { testKit } from '@leyyo/test';

const FQN = defineNamespace('velo.pickups');

@Fqn(FQN)
@DelayedJob()
class PickupReminderJob extends BaseDelayedJob<{ rentalId: string }> {
  override async run(): Promise<void> {}
}

${appOf()}
try {
  await delayedJobs.schedule(PickupReminderJob, { runAt: '2026-11-26T12:00:00', data: { rentalId: 'r-77' } });
} catch (e) {
  if (e instanceof InvalidRunAtError) {
    out('error', e.message);
  }
}
await app.stop(); // hide`,
      },
    ],
    nest: 'A timer by hand: `schedulerRegistry.addTimeout(name, setTimeout(...))` and `deleteTimeout(name)`, per pod and lost on restart; BullMQ `queue.add(name, data, { delay, jobId })` with `jobId` for one job per key and `job.remove()` to cancel; a new time is a remove and an add.',
  },
  {
    id: 'running',
    level: 'beginner',
    label: 'A job that started',
    summary:
      "A job started when a pod claimed it: from then on until its claim ends, it is never replaced, moved or cancelled; it finishes. `cancel` answers `running` (a cancel never stops a run), `reschedule` throws `DelayedJobRunningError` (409), and `schedule` with its key answers `kept` even with `onExists: 'replace'`. A job that must react to a later change asks for it in its check before it runs (next section), not by being cancelled while it runs.",
    examples: [
      {
        id: 'delayed-running',
        title: 'Changing a job from inside its run',
        intro:
          'The run asks for each change of its own job; every one is refused, and the run ends as it would.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Fqn } from '@leyyo/core';
import { BaseDelayedJob, DelayedJob, delayedJobs, type DelayedJobContext } from '@leyyo/delayed';
import { memoryDelayedStore } from '@leyyo/delayed/testing';
import { testKit } from '@leyyo/test';

const FQN = defineNamespace('velo.rentals');
${clockOf()}

@Fqn(FQN)
@DelayedJob()
class HoldReleaseJob extends BaseDelayedJob<{ bike: string }> {
  override async run(ctx: DelayedJobContext<{ bike: string }>): Promise<void> {
    out('cancel', await delayedJobs.cancel(ctx.jobId));

    try {
      await delayedJobs.reschedule(ctx.jobId, { delayMs: HOUR });
    } catch (e) {
      out('reschedule', (e as Error).name);
    }

    const again = await delayedJobs.schedule(HoldReleaseJob, { delayMs: HOUR, data: ctx.data, key: String(ctx.key), onExists: 'replace' });
    out('schedule', again.outcome);
  }
}

${appOf()}
await delayedJobs.schedule(HoldReleaseJob, { delayMs: HOUR, data: { bike: 'b-17' }, key: 'hold:b-17' });

const round = await delayedJobs.runDue(later(2 * HOUR));
out('round', round);
await app.stop(); // hide`,
      },
    ],
    nest: 'A BullMQ job that is active cannot be removed either (`job.remove()` fails on a locked job); a `setTimeout` that fired is simply running code.',
  },
  {
    id: 'skip',
    level: 'expert',
    principles: ['fail-fast'],
    label: 'Checked right before it runs',
    summary:
      'Between scheduling and the job’s time the world moves on: the invoice was paid, the rental ended, the record is gone. `findSkipReason(ctx)` of `BaseDelayedJob` is asked right before `run`, after the job was claimed: a text is the reason and skips the job for good (it is removed, `run` never runs), `undefined` runs it. The base skips nothing. The round counts the job as `skipped`, and the hook hears it with the reason: `delayedJobs.hook({ finished })` gets a `DelayedJobFinished` for every try that ends (`ran`, `skipped`, `failed`, `parked`, `cancelled`: `DelayedJobOutcome`), with `job`, `jobId`, `key`, `outcome`, `reason`, `attempt`, `runAt`, `at` and the `error` of a failed try. The hooks are told after the work and without waiting, and only the application attaches them (`DelayedJobHook`, or a hook transport of `@leyyo/core`). A check that throws fails the try like a failed run. Jobs tied to records of `@leyyo/entity` get the check written for them (see below).',
    examples: [
      {
        id: 'delayed-skip',
        title: 'No reminder for a paid invoice',
        intro:
          'Two reminders are due; one invoice was paid in between. The hook logs the skip with its reason.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Fqn } from '@leyyo/core';
import { BaseDelayedJob, DelayedJob, delayedJobs, type DelayedJobContext } from '@leyyo/delayed';
import { memoryDelayedStore } from '@leyyo/delayed/testing';
import { testKit } from '@leyyo/test';

const FQN = defineNamespace('velo.billing');
${clockOf()}
${settleOf()} // hide

const paid = new Set<string>();

@Fqn(FQN)
@DelayedJob()
class DueReminderJob extends BaseDelayedJob<{ invoiceId: string }> {
  override async findSkipReason(ctx: DelayedJobContext<{ invoiceId: string }>): Promise<string | undefined> {
    return paid.has(ctx.data.invoiceId) ? 'invoice-paid' : undefined;
  }
  override async run(ctx: DelayedJobContext<{ invoiceId: string }>): Promise<void> {
    out('reminding', ctx.data.invoiceId);
  }
}

${appOf()}
delayedJobs.hook({
  finished: (e) => {
    if (e.outcome === 'skipped') {
      out('skipped', { key: e.key, reason: e.reason, attempt: e.attempt });
    }
  },
});

await delayedJobs.schedule(DueReminderJob, { delayMs: 3 * HOUR, data: { invoiceId: 'inv-1042' }, key: 'inv-1042' });
await delayedJobs.schedule(DueReminderJob, { delayMs: 3 * HOUR, data: { invoiceId: 'inv-1043' }, key: 'inv-1043' });
paid.add('inv-1043'); // paid an hour later

const round = await delayedJobs.runDue(later(4 * HOUR));
out('round', round);
await settle(); // hide
await app.stop(); // hide`,
      },
    ],
    nest: 'A check written at the top of the handler, which returns early; nothing records that the job was skipped or why, unless the handler logs it.',
  },
  {
    id: 'retries',
    level: 'expert',
    principles: ['fail-fast'],
    label: 'Retries, parking, at least once',
    summary:
      'A try fails when `run` or the check throws. A failure that no later try mends parks the job at once, on that try: an error whose status is a 4xx but 408, 409 and 429, the caller’s own (a wrong message, a validation error, a record that is not there), as the handler pipeline gives its status. A 408 (a timeout), a 429 (too many requests), a 5xx and an error without a status are tried again, and so is a 409 since 0.1.3: a run whose write lost a race (`RevisionConflictError`, `DocumentChangedError`, a `ConflictError`) reads again on its next try, where the change it lost to may make its check skip the job or its work go through. Any other failure is tried again after a wait that doubles from `retryMs` (a second) up to 5 minutes, with a little jitter so the pods do not retry together; `ctx.attempt` counts the tries and the stored job keeps the error of the last one (`lastError`: its class name and message, `DelayedJobError`). After `maxAttempts` (the job’s own option, else the setting, 10) the job is parked: it stays in the store with `parkedAt`, is never due again and is logged as an error, waiting for a developer (`a delayed job failed its last try and was parked`, with `job`, `jobId`, `attempt` and the `error`; each failed try also leaves the `handler failed` line of the job, as every handler does). `reschedule` lets a parked job wait again with its tries back at 0; `cancel` removes it. A job of a class this process does not know (an older or a newer deploy) is parked at once, never claimed again and again, with the error line `a delayed job of an unknown class was parked` and the `lastError` `No @DelayedJob class is known as velo.billing.RetiredReminderJob in this process`. A class that is a job but does not write `run` fails every try with `HalfWrittenJob does not write run(ctx)` (a `DeveloperError`) and is parked after its last one. Delivery is at least once: a pod holds a claim for `leaseMs` and holds it again every third of it while the job runs; a pod that dies holds its jobs until their claims end, and another pod then runs them again. So `run` uses `ctx.jobId`, the same on every try, as the idempotency key of its work, and long work checks `ctx.signal`, aborted when the pod loses the claim or stops. `delayedJobs.listParked({ limit, offset })` lists the parked jobs for a developer, the latest parked first (then by id), in the shape of every list: `{ items, pagination: { limit, offset, total } }` (`ParkedJobs`). `limit` is 1 to 100, 20 when left out, and `offset` 0 or more; a value outside is corrected, never refused, and `pagination` says what was used.',
    examples: [
      {
        id: 'delayed-parked',
        title: 'A mail provider that is down',
        intro: 'Both tries fail and the job is parked; the second round counts it as `parked`.',
        kind: 'run',
        logs: false,
        code: `import { BadGatewayError, defineNamespace, Fqn } from '@leyyo/core';
import { BaseDelayedJob, DelayedJob, delayedJobs } from '@leyyo/delayed';
import { memoryDelayedStore } from '@leyyo/delayed/testing';
import { testKit } from '@leyyo/test';

const FQN = defineNamespace('velo.billing');
${clockOf()}

@Fqn(FQN)
@DelayedJob({ maxAttempts: 2 })
class ReceiptMailJob extends BaseDelayedJob<{ invoiceId: string }> {
  override async run(): Promise<void> {
    throw new BadGatewayError('The mail provider did not answer');
  }
}

${appOf()}
const { id } = await delayedJobs.schedule(ReceiptMailJob, { delayMs: HOUR, data: { invoiceId: 'inv-1042' }, key: 'receipt:inv-1042' });

const firstTry = await delayedJobs.runDue(later(2 * HOUR));
out('firstTry', firstTry);
const secondTry = await delayedJobs.runDue(later(3 * HOUR));
out('secondTry', secondTry);

const job = await delayedJobs.find(id);
out('job', { attempt: job?.attempt, lastError: job?.lastError });
await app.stop(); // hide`,
      },
      {
        id: 'delayed-parked-reschedule',
        title: 'The provider is back',
        intro:
          'The parked job gets a new time and its tries back; `ctx.jobId` is the idempotency key of the mail, the same on every try.',
        kind: 'run',
        logs: false,
        code: `import { BadGatewayError, defineNamespace, Fqn } from '@leyyo/core';
import { BaseDelayedJob, DelayedJob, delayedJobs, type DelayedJobContext } from '@leyyo/delayed';
import { memoryDelayedStore } from '@leyyo/delayed/testing';
import { testKit } from '@leyyo/test';

const FQN = defineNamespace('velo.receipts');
${clockOf()}

const mailProvider = { isUp: false };

@Fqn(FQN)
@DelayedJob({ maxAttempts: 2 })
class ReceiptMailJob extends BaseDelayedJob<{ invoiceId: string }> {
  override async run(ctx: DelayedJobContext<{ invoiceId: string }>): Promise<void> {
    if (!mailProvider.isUp) throw new BadGatewayError('The mail provider did not answer');
    out('sending', { invoiceId: ctx.data.invoiceId, attempt: ctx.attempt, idempotencyKey: ctx.jobId });
  }
}

${appOf()}
const { id } = await delayedJobs.schedule(ReceiptMailJob, { delayMs: HOUR, data: { invoiceId: 'inv-1042' }, key: 'receipt:inv-1042' });
await delayedJobs.runDue(later(2 * HOUR)); // hide
await delayedJobs.runDue(later(3 * HOUR)); // hide

mailProvider.isUp = true;
await delayedJobs.reschedule(id, { delayMs: 10 * HOUR });
out('attempt', (await delayedJobs.find(id))?.attempt);

await delayedJobs.runDue(later(11 * HOUR));
await app.stop(); // hide`,
      },
      {
        id: 'delayed-final',
        title: 'A letter without an address, a printer that is busy',
        intro:
          'Four letters fail on their first try: the two without an address (422) are parked at once although five tries are allowed; the busy printer (429) and the letter whose invoice another pod changed at the same moment (409) wait for another try.',
        kind: 'run',
        logs: false,
        code: `import { ConflictError, defineNamespace, Fqn, TooManyRequestsError, UnprocessableContentError } from '@leyyo/core';
import { BaseDelayedJob, DelayedJob, delayedJobs, type DelayedJobContext } from '@leyyo/delayed';
import { memoryDelayedStore } from '@leyyo/delayed/testing';
import { testKit } from '@leyyo/test';

const FQN = defineNamespace('velo.billing');
${clockOf()}

interface LetterData {
  invoiceId: string;
  address: string;
}

@Fqn(FQN)
@DelayedJob({ maxAttempts: 5 })
class DunningLetterJob extends BaseDelayedJob<LetterData> {
  override async run(ctx: DelayedJobContext<LetterData>): Promise<void> {
    if (ctx.data.address === '') throw new UnprocessableContentError('The invoice has no postal address');
    if (ctx.data.invoiceId === 'inv-1045') throw new ConflictError('The invoice was changed by another write');
    throw new TooManyRequestsError('The print service is busy');
  }
}

${appOf()}
const letters: LetterData[] = [
  { invoiceId: 'inv-1042', address: '' },
  { invoiceId: 'inv-1043', address: 'Moda Cd. 12, Istanbul' },
  { invoiceId: 'inv-1044', address: '' },
  { invoiceId: 'inv-1045', address: 'Bağdat Cd. 5, Istanbul' },
];
for (const data of letters) {
  await delayedJobs.schedule(DunningLetterJob, { delayMs: HOUR, data, key: \`dunning:\${data.invoiceId}\` });
}

const round = await delayedJobs.runDue(later(2 * HOUR));
out('round', round);

const parked = await delayedJobs.listParked({ limit: 20 });
out('pagination', parked.pagination);
out('parked', parked.items.map((job) => ({ key: job.key, attempt: job.attempt, lastError: job.lastError })));
await app.stop(); // hide`,
      },
    ],
    nest: "BullMQ’s `attempts` and `backoff: { type: 'exponential' }` on the job, `UnrecoverableError` to fail a job at once, and its failed set (`queue.getFailed(start, end)`) for what is left; `@nestjs/schedule` timeouts are not retried at all.",
  },
  {
    id: 'settings',
    level: 'expert',
    principles: ['12f-3'],
    label: 'The runner, its settings and metrics',
    summary:
      'Every pod runs a runner, started by `DelayedHost` when the application is ready and stopped when it drains: the drain waits at most 5 seconds for the running jobs, after their signals were aborted. Without a store and without a job class it starts nothing; a job class without a store stops the start (`leyyo.delayed.no-store`). Each round claims the due jobs (`runAt` passed, not claimed, not parked), the oldest first, at most `batchSize`, and runs at most `concurrency` of them at a time; after a full batch the next round starts at once, else after `intervalMs`. The precision is the interval, a second by default; below a second, use a queue. `delayedJobs.runDue(at?)` runs one round by hand and answers a `DueRound`, the count by outcome: in tests, with `at` hours ahead. A platform that keeps no process running calls `tick` instead (next section). The settings are `DelayedSettings`, `{ "leyyo.delayed.DelayedSettings": { ... } }`, changeable while it runs: `isTimed` (`true`: the runner keeps a timer of its own; read when it starts), `intervalMs` (1000), `batchSize` (100), `concurrency` (10), `leaseMs` (60000), `maxAttempts` (10), `retryMs` (1000). `delayedMetrics` counts `delayed_jobs_total` by `job` and `outcome` and measures `delayed_jobs_lag_seconds` by `job` (now minus `runAt` when a try starts), once a metrics package is plugged into the core.',
    examples: [
      {
        id: 'delayed-batch',
        title: 'A batch of two',
        intro:
          'Three jobs are due and a round takes two; the settings come from the settings file, here from the test application.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Fqn } from '@leyyo/core';
import { BaseDelayedJob, DelayedJob, delayedJobs, type DelayedJobContext } from '@leyyo/delayed';
import { memoryDelayedStore } from '@leyyo/delayed/testing';
import { testKit } from '@leyyo/test';

const FQN = defineNamespace('velo.fleet');
${clockOf()}

const checked: string[] = [];

@Fqn(FQN)
@DelayedJob()
class BatteryRecheckJob extends BaseDelayedJob<{ bike: string }> {
  override async run(ctx: DelayedJobContext<{ bike: string }>): Promise<void> {
    checked.push(ctx.data.bike);
  }
}

${appOf('{ batchSize: 2 }')}
await delayedJobs.schedule(BatteryRecheckJob, { delayMs: HOUR, data: { bike: 'b-17' } });
await delayedJobs.schedule(BatteryRecheckJob, { delayMs: 2 * HOUR, data: { bike: 'b-21' } });
await delayedJobs.schedule(BatteryRecheckJob, { delayMs: 3 * HOUR, data: { bike: 'b-30' } });

const firstRound = await delayedJobs.runDue(later(4 * HOUR));
out('firstRound', firstRound);
const secondRound = await delayedJobs.runDue(later(4 * HOUR));
out('secondRound', secondRound);
out('checked', checked);
await app.stop(); // hide`,
      },
      {
        id: 'delayed-main',
        title: 'main.ts and the settings file',
        intro: 'The store is attached once; the host joins the lifecycle on its own.',
        kind: 'code',
        code: `// main.ts
import { delayedJobs } from '@leyyo/delayed';
import { sqlDelayedStore } from '@leyyo/delayed-sql';

delayedJobs.use(sqlDelayedStore('main'));
delayedJobs.hook({ finished: (e) => audit.write(e) }); // every try: ran, skipped (with its reason), failed, parked, cancelled

// settings: changeable while it runs
{ "leyyo.delayed.DelayedSettings": { "batchSize": 50, "concurrency": 4, "leaseMs": 120000 } }`,
      },
    ],
    nest: 'A BullMQ worker’s `concurrency` and `limiter`, its `stalledInterval` and lock duration; `@nestjs/schedule` has no settings for timeouts.',
  },
  {
    id: 'tick',
    level: 'expert',
    principles: ['12f-9'],
    label: 'Without a long-running process',
    summary:
      'A function or an edge isolate keeps no process between calls, so a timer of the runner would die with the call. There, set `isTimed` of `DelayedSettings` to `false`: the runner still opens its store (and makes its schema, below) when the application starts, but keeps no timer; the platform’s scheduled trigger (a cron of the platform) calls `delayedJobs.tick({ at?, deadline? })` instead. `tick` runs rounds, as the timer would, until one finds less than a batch (`batchSize`) or `deadline` has passed, and answers what they did, summed into one `DueRound`. The deadline is checked between rounds, so a round that started finishes: give a deadline that leaves a round’s time before the trigger’s own limit (25 seconds of a 30-second function, say). The jobs that come due after it, and those left by a deadline, wait for the next trigger, so the trigger’s period is the precision, often a minute; below that, use a queue. `at` is the time the rounds claim at, now by default; a test gives it hours ahead, as with `runDue`. The scheduled entry point of `@leyyo/core`, once it exists, will call `tick` for the application. `runDue` stays the single round of a test.',
    examples: [
      {
        id: 'delayed-tick',
        title: 'Two triggers of a platform cron',
        intro:
          'A round takes two jobs. The first trigger runs rounds until one finds less than two; the second, whose deadline has passed, runs one round and leaves the rest to the third.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Fqn } from '@leyyo/core';
import { BaseDelayedJob, DelayedJob, delayedJobs } from '@leyyo/delayed';
import { memoryDelayedStore } from '@leyyo/delayed/testing';
import { testKit } from '@leyyo/test';

const FQN = defineNamespace('velo.fleet');
${clockOf()}

@Fqn(FQN)
@DelayedJob()
class HoldExpiryJob extends BaseDelayedJob<{ bike: string }> {
  override async run(): Promise<void> {}
}

${appOf('{ isTimed: false, batchSize: 2 }')}
for (const bike of ['b-17', 'b-21', 'b-30', 'b-34', 'b-40']) {
  await delayedJobs.schedule(HoldExpiryJob, { delayMs: HOUR, data: { bike } });
}
const firstTrigger = await delayedJobs.tick({ at: later(2 * HOUR) });
out('firstTrigger', firstTrigger);

for (const bike of ['b-41', 'b-42', 'b-43']) {
  await delayedJobs.schedule(HoldExpiryJob, { delayMs: HOUR, data: { bike } });
}
const lateTrigger = await delayedJobs.tick({ at: later(2 * HOUR), deadline: new Date(0) });
out('lateTrigger', lateTrigger);
const nextTrigger = await delayedJobs.tick({ at: later(2 * HOUR) });
out('nextTrigger', nextTrigger);
await app.stop(); // hide`,
      },
      {
        id: 'delayed-function',
        title: 'The scheduled trigger of a function',
        intro:
          'The settings turn the timer off; the platform’s cron calls the export every minute.',
        kind: 'code',
        code: `// settings
{ "leyyo.delayed.DelayedSettings": { "isTimed": false } }

// the entry the platform's cron calls, every minute, with 30 seconds to run
export const scheduled = async (): Promise<void> => {
  await delayedJobs.tick({ deadline: new Date(Date.now() + 25_000) });
};`,
        result:
          'Each call runs rounds of due jobs for at most about 25 seconds and returns; a job comes due at most a minute before a call runs it.',
      },
    ],
    nest: 'Nothing for functions: `@nestjs/schedule` needs a running process, and a BullMQ worker a long-lived connection to Redis; the platform’s cron calls a handler written by hand.',
  },
  {
    id: 'stores',
    level: 'expert',
    principles: ['solid-d'],
    label: 'The stores: SQL and document databases',
    summary:
      'The application attaches the connection it already has and names it, as with the scheduler: a name, a DI token or the object itself (`SqlRef`, `DocumentRef`). `@leyyo/delayed-sql`’s `sqlDelayedStore(ref, { shouldCreateTables })` keeps the jobs in the table `delayed_jobs` of a connection, and the references of their records in `delayed_job_refs` (see the jobs of a removed record below), of `@leyyo/sql` (`SqlDelayedStoreOptions`): PostgreSQL, CockroachDB and YugabyteDB (`TIMESTAMPTZ`, claimed in one statement with `FOR UPDATE SKIP LOCKED`, so pods that claim at once take different jobs), SQLite (ISO 8601 text, one statement), MySQL, TiDB, SQL Server and Oracle 23ai (epoch milliseconds, the same moment whatever the zone of the server or the session) and Spanner (`TIMESTAMP`, JSON kept as text, no partial index). The last five claim in three steps: the due ids, a conditional mark of them, and the rows this round marked; pods that claim at once may pick the same ids, and each row still goes to one pod, the others get fewer. A new job is a plain `INSERT` and a key used again is the database’s duplicate key (`SqlDuplicateError`), then kept or replaced; Spanner, which answers a failing statement slowly and has its client try it again, uses `INSERT OR IGNORE` instead. Another database stops the start (`leyyo.delayed.sql.unsupported-database`). `shouldCreateTables: true` creates both tables and the index on `run_at` whenever the store opens; without it the schema step makes them (next section), and a store that opens without them stops the start (`leyyo.delayed.sql.missing-table`); a store on a connection name with nothing behind it stops it with `leyyo.delayed.sql.not-found`. `@leyyo/delayed-document`’s `documentDelayedStore(ref, { collection, shouldCreateCollections })` keeps one document per job in `delayed_jobs` of any store of `@leyyo/document` (Couchbase, MongoDB, Cosmos DB, DynamoDB, Firestore, ...) (`DocumentDelayedStoreOptions`): a document is the job plus `availableAt`, its `runAt` while it waits and the end of its claim while it runs, so one condition and one index (`ix_delayed_jobs_available`) find the due jobs, and a second one on the list field `refs` (`ix_delayed_jobs_refs`) the jobs of a record; `shouldCreateCollections: true` makes the collection and both indexes whenever the store opens, else the schema step does; every change reads the job and writes it guarded by its CAS, and a write that lost a race reads again, up to 5 times (`DocumentChangedError` after that). The parked jobs of `listParked` are one select with `LIMIT` and `OFFSET` (`OFFSET ... FETCH NEXT` on SQL Server and Oracle) and a count on SQL, a `find` on `parkedAt` and a `count`, read consistently, on a document store. The shared suite of the stores passed on the nine SQL databases (Spanner on its emulator) and on the memory store of `@leyyo/document`, MongoDB, Couchbase and the local images of Firestore, DynamoDB and Cosmos DB. Both work on the pods’ clocks: keep them in sync (NTP). There is no Redis store: a lost job is a job that never runs.',
    examples: [
      {
        id: 'delayed-sql',
        title: 'On SQLite in memory',
        intro: 'The same jobs in the table `delayed_jobs`; a row goes when its job ran.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Fqn } from '@leyyo/core';
import { BaseDelayedJob, DelayedJob, delayedJobs } from '@leyyo/delayed';
import { sqlDelayedStore } from '@leyyo/delayed-sql';
import { SqlHost, sqls } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test';

const FQN = defineNamespace('velo.billing');
${clockOf()}

@Fqn(FQN)
@DelayedJob()
class LateFeeJob extends BaseDelayedJob<{ invoiceId: string; feeEur: number }> {
  override async run(): Promise<void> {}
}

const app = await testKit.app({
  classes: [SqlHost],
  setup: () => {
    SqlSqlite.create().configure({ file: ':memory:' }).attach(); // main.ts: SqlPostgres
    delayedJobs.use(sqlDelayedStore('main', { shouldCreateTables: true }));
  },
});
await delayedJobs.schedule(LateFeeJob, { delayMs: HOUR, data: { invoiceId: 'inv-1042', feeEur: 5 }, key: 'fee:inv-1042' });
await delayedJobs.schedule(LateFeeJob, { delayMs: 3 * HOUR, data: { invoiceId: 'inv-1043', feeEur: 5 }, key: 'fee:inv-1043' });

const query = 'SELECT job, job_key, data, attempt, claimed_by, parked_at FROM delayed_jobs ORDER BY job_key';
const before = await sqls.get().execute(query);
out('before', before.rows);

await delayedJobs.runDue(later(2 * HOUR));
const after = await sqls.get().execute(query);
out('after', after.rows);
await app.stop(); // hide`,
      },
      {
        id: 'delayed-document',
        title: 'On a document store',
        intro:
          'One document per job; the memory store of `@leyyo/document/testing` stands in for MongoDB.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Fqn } from '@leyyo/core';
import { BaseDelayedJob, DelayedJob, delayedJobs } from '@leyyo/delayed';
import { documentDelayedStore } from '@leyyo/delayed-document';
import { DocumentHost, documents } from '@leyyo/document';
import { DocumentMemory } from '@leyyo/document/testing';
import { testKit } from '@leyyo/test';

const FQN = defineNamespace('velo.billing');
${clockOf()}

@Fqn(FQN)
@DelayedJob()
class DunningMailJob extends BaseDelayedJob<{ invoiceId: string }> {
  override async run(): Promise<void> {}
}

const app = await testKit.app({
  classes: [DocumentHost],
  setup: () => {
    DocumentMemory.configure({}).attach(); // main.ts: DocumentMongodb.configure(DOCUMENT_MONGODB_CONFIG).attach()
    delayedJobs.use(documentDelayedStore('main', { shouldCreateCollections: true }));
  },
});
const { id } = await delayedJobs.schedule(DunningMailJob, { delayMs: HOUR, data: { invoiceId: 'inv-1042' }, key: 'dunning:inv-1042' });

const stored = await documents.get().collection('delayed_jobs').get(id);
const { job, key, data, attempt } = stored?.value as { job: string; key: string; data: unknown; attempt: number };
out('document', { job, key, data, attempt });

const round = await delayedJobs.runDue(later(2 * HOUR));
out('round', round);
await app.stop(); // hide`,
      },
    ],
    nest: 'BullMQ keeps delayed jobs in Redis only, which must then be kept like a database; `@nestjs/schedule` keeps nothing.',
  },
  {
    id: 'schema',
    level: 'expert',
    principles: ['12f-12', '12f-10'],
    label: 'The schema: one deploy step',
    summary:
      'The table or collection of the store and its indexes are the schema step `delayed` of `@leyyo/core` (`schemaSteps`), next to the steps of the other packages that keep data (`entity`, ...). It is made in one of two ways, as the entity stores’ schema is. At the start: before the runner opens its store it makes them, when `schemaSteps.isOnStart` says so: `DELAYED_SCHEMA_ON_START` (`DelayedSchemaConfig`) for delayed jobs alone, else `SCHEMA_ON_START` of the core for every package, else on when `DEPLOY_ENV` is `development` or `test` and off in `staging` and `production`, so a developer never makes them by hand. As a deploy step: in staging and production a Kubernetes Job or an init container runs `leyyo run core.schema` (`--dry-run` prints the plan, `--step delayed` only this step) before the new version starts, with a database user allowed to change the schema, since pods would race to make it and the application’s user should not change it. `true` makes it at start anywhere, `false` never; a run of `leyyo run` never makes it at start. Making it again leaves what exists, on any number of pods. A store has it as `planSchema()` (one line per table or collection with its index) and `applySchema()`; `delayedJobs.planSchema()` and `delayedJobs.applySchema()` call those of the attached store, and a store without a schema of its own (the memory store) has neither, so nothing is made and no config is read. `shouldCreateTables` / `shouldCreateCollections` still make it whenever the store opens, whatever the environment: for a test or a small service only.',
    examples: [
      {
        id: 'delayed-schema',
        title: 'A developer machine',
        intro:
          'The SQL store on SQLite in memory, without `shouldCreateTables`; the runner’s host starts with the application (without its timer). In development the start makes the tables.',
        kind: 'run',
        logs: false,
        code: `import { DelayedHost, delayedJobs } from '@leyyo/delayed';
import { sqlDelayedStore } from '@leyyo/delayed-sql';
import { SqlHost, sqls } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [SqlHost, DelayedHost],
  config: { DEPLOY_ENV: 'development' },
  settings: { 'leyyo.delayed.DelayedSettings': { isTimed: false } },
  setup: () => {
    SqlSqlite.create().configure({ file: ':memory:' }).attach();
    delayedJobs.use(sqlDelayedStore('main'));
  },
});

const { rows } = await sqls.get().execute("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name");
out('tables', rows.map((row) => row['name']));
await app.stop(); // hide`,
      },
      {
        id: 'delayed-schema-production',
        title: 'Production, before the deploy step',
        intro: 'The same start in production stops on the missing table; the deploy step makes it.',
        kind: 'run',
        logs: false,
        code: `import { DeveloperError } from '@leyyo/core';
import { DelayedHost, delayedJobs } from '@leyyo/delayed';
import { sqlDelayedStore } from '@leyyo/delayed-sql';
import { SqlHost } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test';

try {
  await testKit.app({
    classes: [SqlHost, DelayedHost],
    config: { DEPLOY_ENV: 'production' },
    settings: { 'leyyo.delayed.DelayedSettings': { isTimed: false } },
    setup: () => {
      SqlSqlite.create().configure({ file: ':memory:' }).attach();
      delayedJobs.use(sqlDelayedStore('main'));
    },
  });
} catch (e) {
  out('error', (e as DeveloperError).code);
}`,
      },
      {
        id: 'delayed-schema-step',
        title: 'The deploy step delayed',
        intro:
          'What `leyyo run core.schema --step delayed` runs: the plan (`--dry-run` prints it), then the step, which can run again.',
        kind: 'run',
        logs: false,
        code: `import { schemaSteps } from '@leyyo/core';
import { delayedJobs } from '@leyyo/delayed';
import { sqlDelayedStore } from '@leyyo/delayed-sql';
import { SqlHost, sqls } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [SqlHost],
  config: { DEPLOY_ENV: 'production' },
  setup: () => {
    SqlSqlite.create().configure({ file: ':memory:' }).attach();
    delayedJobs.use(sqlDelayedStore('main'));
  },
});

const step = schemaSteps.list().find((s) => s.name === 'delayed');
out('plan', await step?.plan());

await step?.apply();
await step?.apply(); // a second deploy changes nothing
const { rows } = await sqls.get().execute("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name");
out('tables', rows.map((row) => row['name']));
await app.stop(); // hide`,
      },
      {
        id: 'delayed-schema-deploy',
        title: 'The deploy step and the values',
        intro: 'One step for every package that keeps data; the pods never touch the schema.',
        kind: 'code',
        code: `# a developer machine: nothing to set, the start makes the tables
DEPLOY_ENV=development

# production: the Job (or init container) of the deploy, with a user allowed to change the schema
leyyo run core.schema --dry-run              # the plans of every step: delayed, entity, ...
leyyo run core.schema                        # or only this one: --step delayed

# a small service that makes its tables at start everywhere
DEPLOY_ENV=production
DELAYED_SCHEMA_ON_START=true`,
        result:
          'The dry run prints `delayed --dry-run: nothing changed` and the statements of the step; the run prints `delayed: ensured` once the tables and the index exist.',
      },
    ],
    nest: 'TypeORM’s `synchronize` or its migrations, run by hand or at start; BullMQ needs no schema, its Redis keys are made as it writes.',
  },
  {
    id: 'records',
    level: 'expert',
    principles: ['single-source'],
    label: 'Jobs tied to records',
    summary:
      'A reminder about an invoice should not go out when the invoice is gone, in the trash or paid. `@leyyo/delayed-entity` writes that check for jobs about records of `@leyyo/entity`: a job extends `EntityDelayedJob<D>` instead of `BaseDelayedJob`, and its data (`TiedJobData`) names its records in `records`, each made by `recordTies.of(Entity, id, options?)` (`RecordTie`): the entity’s FQN, the id, and what the job expects (`TieOptions`, `TieExpectation`): `isolation` (the isolation values of an isolated entity), `revision` (any later write skips the job) or a `field` (a dotted path) with the `values` it may have (one without the other is `leyyo.delayed.entity.invalid-tie`). Right before the job runs, its `findSkipReason` reads each record from its store, past the cache (`Repo.stateIn`, `Repo.readIn`), and skips the job for good with a `RecordSkipReason`: `record-removed` (removed for good), `record-trashed` (in the trash), `record-changed` (written since the `revision`), `record-moved-on` (the field left its `values`). `skipWhen` (`SkipWhen`) says when: `any` (the default) at the first record that is not as expected, `all` only when none is (`records-gone`). A job without records runs. The skip is final: a record recovered after the job’s time does not bring the job back; one recovered before it lets the job run. A job with checks of its own overrides `findSkipReason` and calls `super.findSkipReason(ctx)` first. `recordTies.of` takes the entity by its class or by its FQN. A record of another service is read through the entity’s remote, registered once with `pairSources.remote(entity, remote)` of `@leyyo/entity` (the `@Remote` of the service that owns it, as relations read it): as its live portion, so a `field` is a field of the portion, there is no `revision` to expect (`leyyo.delayed.entity.invalid-tie`), and a record removed or in the trash is `record-removed`, since a remote does not tell them apart. A remote that cannot be reached fails the try, which is tried again; a 4xx answer (a refused token) parks the job at once. An entity with neither a repository nor a remote in this service is `leyyo.delayed.entity.no-source` when tied, and fails the try when the job runs. The jobs are not entities themselves, and work on every store.',
    examples: [
      {
        id: 'delayed-records',
        title: 'Five invoices, five reminders',
        intro:
          'Each invoice changes in another way before its reminder is due; the hook keeps the outcome of each, and only the reminder about an unchanged invoice runs.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field, Fqn } from '@leyyo/core';
import { DelayedJob, delayedJobs, type DelayedJobContext } from '@leyyo/delayed';
import { EntityDelayedJob, recordTies, type TiedJobData } from '@leyyo/delayed-entity';
import { memoryDelayedStore } from '@leyyo/delayed/testing';
import { Entity, Repo } from '@leyyo/entity';
import { MemoryEntityStore } from '@leyyo/entity/testing';
import { testKit } from '@leyyo/test';

const FQN = defineNamespace('velo.invoicing');
${clockOf()}
${settleOf()} // hide

@Entity(FQN)
class Invoice {
  @Field('string') id!: string;
  @Field('string') status!: string;
  @Field('leyyo.core.Integer') totalEur!: number;
}
class InvoiceRepo extends Repo<Invoice> {
  constructor() {
    super(Invoice, { collection: 'invoices', ids: 'given' });
  }
}

@Fqn(FQN)
@DelayedJob()
class PaymentReminderJob extends EntityDelayedJob<TiedJobData> {
  override async run(ctx: DelayedJobContext<TiedJobData>): Promise<void> {
    out('reminding', ctx.key);
  }
}

const outcomes = new Map<string, string>();
const app = await testKit.app({
  setup: () => {
    MemoryEntityStore.create().attach();
    delayedJobs.use(memoryDelayedStore()); // main.ts: delayedJobs.use(sqlDelayedStore('main'))
    delayedJobs.hook({ finished: (e) => { outcomes.set(String(e.key), e.reason ?? e.outcome); } });
  },
});
const invoices = new InvoiceRepo();

const isSent = { field: 'status', values: ['sent'] };
for (const [id, expected] of [['inv-1', isSent], ['inv-2', isSent], ['inv-3', {}], ['inv-4', {}], ['inv-5', { revision: 1 }]] as const) {
  await invoices.insert({ id, status: 'sent', totalEur: 40 });
  const records = [recordTies.of(Invoice, id, expected)];
  await delayedJobs.schedule(PaymentReminderJob, { delayMs: 3 * 24 * HOUR, data: { records }, key: id });
}

await invoices.update('inv-2', { status: 'paid' });
await invoices.trash('inv-3');
await invoices.remove('inv-4');
await invoices.update('inv-5', { totalEur: 35 });

await delayedJobs.runDue(later(4 * 24 * HOUR));
await settle(); // hide
out('outcomes', Object.fromEntries([...outcomes].sort()));
await app.stop(); // hide`,
      },
      {
        id: 'delayed-skip-when',
        title: 'Any or all of its records',
        intro:
          'A statement about two invoices of one customer: with `all` it still runs while one of them is open, and is skipped once both are gone.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field, Fqn } from '@leyyo/core';
import { DelayedJob, delayedJobs } from '@leyyo/delayed';
import { EntityDelayedJob, recordTies, type TiedJobData } from '@leyyo/delayed-entity';
import { memoryDelayedStore } from '@leyyo/delayed/testing';
import { Entity, Repo } from '@leyyo/entity';
import { MemoryEntityStore } from '@leyyo/entity/testing';
import { testKit } from '@leyyo/test';

const FQN = defineNamespace('velo.accounts');
${clockOf()}
${settleOf()} // hide

@Entity(FQN)
class OpenInvoice {
  @Field('string') id!: string;
}
class OpenInvoiceRepo extends Repo<OpenInvoice> {
  constructor() {
    super(OpenInvoice, { collection: 'open_invoices', ids: 'given' });
  }
}

@Fqn(FQN)
@DelayedJob()
class StatementJob extends EntityDelayedJob<TiedJobData> {
  override async run(): Promise<void> {}
}

const outcomes = new Map<string, string>();
const app = await testKit.app({
  setup: () => {
    MemoryEntityStore.create().attach();
    delayedJobs.use(memoryDelayedStore()); // main.ts: delayedJobs.use(sqlDelayedStore('main'))
    delayedJobs.hook({ finished: (e) => { outcomes.set(String(e.key), e.reason ?? e.outcome); } });
  },
});
const invoices = new OpenInvoiceRepo();
for (const id of ['inv-7', 'inv-8', 'inv-9', 'inv-10']) await invoices.insert({ id });

const statement = (key: string, ids: string[], skipWhen: 'any' | 'all') =>
  delayedJobs.schedule(StatementJob, {
    delayMs: HOUR,
    data: { records: ids.map((id) => recordTies.of(OpenInvoice, id)), skipWhen },
    key,
  });
await statement('any: one paid', ['inv-7', 'inv-8'], 'any');
await statement('all: one paid', ['inv-7', 'inv-8'], 'all');
await statement('all: both paid', ['inv-9', 'inv-10'], 'all');
for (const id of ['inv-7', 'inv-9', 'inv-10']) await invoices.remove(id); // paid

await delayedJobs.runDue(later(2 * HOUR));
await settle(); // hide
out('outcomes', Object.fromEntries([...outcomes].sort()));
await app.stop(); // hide`,
      },
      {
        id: 'delayed-remote',
        title: 'A customer of the CRM service',
        intro:
          'The billing service calls a customer back about an invoice; the customer is kept by the CRM service and read through its remote, here a fake one in the process (hidden). The CRM entity is named by its FQN, as another service’s types give it.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Fqn } from '@leyyo/core';
import { DelayedJob, delayedJobs } from '@leyyo/delayed';
import { EntityDelayedJob, recordTies, type TiedJobData } from '@leyyo/delayed-entity';
import { memoryDelayedStore } from '@leyyo/delayed/testing';
import { pairSources } from '@leyyo/entity';
import { testKit } from '@leyyo/test';

const FQN = defineNamespace('velo.billing');
const CUSTOMER = 'velo.crm.Customer'; // the CRM's entity, as its types package names it
${clockOf()}
${settleOf()} // hide

@Fqn(FQN)
@DelayedJob()
class CallBackJob extends EntityDelayedJob<TiedJobData> {
  override async run(): Promise<void> {}
}

const outcomes = new Map<string, string>();
const app = await testKit.app({
  classes: [],
  setup: () => {
    delayedJobs.use(memoryDelayedStore());
    delayedJobs.hook({ finished: (e) => { outcomes.set(String(e.key), e.reason ?? e.outcome); } });
  },
});
// hide-start
const customers = new Map([
  ['c-1', { id: 'c-1', status: 'active' }],
  ['c-2', { id: 'c-2', status: 'active' }],
  ['c-3', { id: 'c-3', status: 'active' }],
]);
// hide-end
// main.ts: pairSources.remote(CUSTOMER, container.get(CustomerRemote)), its @Remote of the CRM
pairSources.remote(CUSTOMER, {
  pairsOf: async ({ ids }) => ({ items: ids.filter((id) => customers.has(id)).map((id) => ({ id, name: id })) }),
  portionsOf: async ({ ids }) => ({ items: ids.flatMap((id) => customers.get(id) ?? []) }),
});

const isActive = { field: 'status', values: ['active'] };
for (const id of ['c-1', 'c-2', 'c-3']) {
  await delayedJobs.schedule(CallBackJob, { delayMs: HOUR, data: { records: [recordTies.of(CUSTOMER, id, isActive)] }, key: id });
}
customers.set('c-2', { id: 'c-2', status: 'closed' }); // hide
customers.delete('c-3'); // hide

// in the meantime the CRM closed c-2 and removed c-3
await delayedJobs.runDue(later(2 * HOUR));
await settle(); // hide
out('outcomes', Object.fromEntries([...outcomes].sort()));
await app.stop(); // hide`,
      },
    ],
    nest: 'A check written in each handler (`findOne`, then compare), or BullMQ jobs removed by hand from every place that deletes or changes the record; a missed place sends the reminder anyway. A record of another service is one more HTTP call written by hand.',
  },
  {
    id: 'removed',
    level: 'expert',
    principles: ['single-source'],
    label: 'The jobs of a removed record, cancelled at once',
    summary:
      'A job tied to a record that was removed waits until its time and is skipped then (`record-removed`). That is enough for what the jobs do; what it costs is room: a reminder a month away keeps its row for a month. `RecordRemovedCanceller` of `@leyyo/delayed-entity` cancels such jobs as soon as the record is removed for good. A record in the trash keeps its jobs, since a recover before their time lets them run, and the check still skips them if it is in the trash when they are due. It is optional and changes no outcome a job would have; a job that already started finishes. It hears `{entity}.record-removed` of every entity this service keeps or reads (`pairSources`), also of those added after it started: `start()` (in `@OnReady`) needs the topics from the hub of `@leyyo/core` in mode `shared`, so one pod of the service takes each event, and `stop()` (in `@OnDrain`) drops them; `topics` lists them. Without a broker the outbox relay hands it the events: `new OutboxRelay({ handlers: [canceller] })`, as it is an `OutboxHandler`. A store that fails rejects its `handle`, so the event comes again. It finds the jobs by the references each job keeps: `refsOf(data)` of `BaseDelayedJob` gives them when the job is scheduled (none in the base; it is called on the prototype, so it reads only the data), the store keeps them with the job (`refs` of `DelayedJobRecord`), and `findByRef(ref)` of the store gives the ids of the jobs of a reference: the table `delayed_job_refs` on SQL, the indexed list field `refs` in a document store, a scan in the memory store. `EntityDelayedJob` gives the references of its `records`, made by `recordTies.refOf(record)`: `{entity}|{isolation}|{id}`, the isolation values sorted by name, the same for a tie and for an event of the record: `velo.contracts.Contract||c-1` without isolation, `velo.contracts.Contract|region=eu,tenant=velo-tr|c-9` with it. `delayedJobs.cancelByRef(ref)` cancels the waiting jobs of a reference and answers how many it cancelled; a job of your own that writes `refsOf` with `recordTies.refOf` is cancelled the same way. A store without `findByRef` (an older or your own) cancels nothing, and its jobs are skipped at their time.',
    examples: [
      {
        id: 'delayed-removed',
        title: 'Three contracts, one removed, one in the trash',
        intro:
          'The relay hands the events of the writes to the canceller, as it would without a broker. The jobs of the removed contract are gone at once; those of the trashed one wait. A job of its own, tied by `refsOf`, goes the same way, and `cancelByRef` cancels by hand.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field, Fqn } from '@leyyo/core';
import { BaseDelayedJob, DelayedJob, delayedJobs } from '@leyyo/delayed';
import { EntityDelayedJob, RecordRemovedCanceller, recordTies, type TiedJobData } from '@leyyo/delayed-entity';
import { memoryDelayedStore } from '@leyyo/delayed/testing';
import { Entity, OutboxRelay, Repo } from '@leyyo/entity';
import { drainOutbox, MemoryEntityStore } from '@leyyo/entity/testing';
import { testKit } from '@leyyo/test';

const FQN = defineNamespace('velo.contracts');
const CONTRACT = FQN.of('Contract');
${clockOf()}

@Entity(FQN)
class Contract {
  @Field('string') id!: string;
  @Field('string') holder!: string;
}
class ContractRepo extends Repo<Contract> {
  constructor() {
    super(Contract, { collection: 'contracts', ids: 'given' });
  }
}

@Fqn(FQN)
@DelayedJob()
class RenewalReminderJob extends EntityDelayedJob<TiedJobData> {
  override async run(): Promise<void> {}
}

@Fqn(FQN)
@DelayedJob()
class DepositReturnJob extends BaseDelayedJob<{ contractId: string }> {
  override refsOf(data: { contractId: string }): readonly string[] {
    return [recordTies.refOf({ entity: CONTRACT, id: data.contractId })];
  }
  override async run(): Promise<void> {}
}

const app = await testKit.app({
  setup: () => {
    MemoryEntityStore.create().attach();
    delayedJobs.use(memoryDelayedStore()); // main.ts: delayedJobs.use(sqlDelayedStore('main'))
  },
});
const contracts = new ContractRepo();
const jobs = new Map<string, string>();
for (const id of ['c-1', 'c-2', 'c-3']) {
  await contracts.insert({ id, holder: 'Aiko Tanaka' });
  const renewal = await delayedJobs.schedule(RenewalReminderJob, { delayMs: 30 * 24 * HOUR, data: { records: [recordTies.of(Contract, id)] }, key: \`renewal:\${id}\` });
  jobs.set(\`renewal:\${id}\`, renewal.id);
}
const deposit = await delayedJobs.schedule(DepositReturnJob, { delayMs: 14 * 24 * HOUR, data: { contractId: 'c-1' }, key: 'deposit:c-1' });
jobs.set('deposit:c-1', deposit.id);
out('refs', (await delayedJobs.find(jobs.get('renewal:c-1')!))?.refs);

const relay = new OutboxRelay({ handlers: [new RecordRemovedCanceller()] }); // main.ts: canceller.start() in @OnReady, with a broker
await drainOutbox(relay); // hide
await contracts.remove('c-1');
await contracts.trash('c-2');
await drainOutbox(relay); // hide

const waiting = async () => {
  const left: string[] = [];
  for (const [key, id] of jobs) if ((await delayedJobs.find(id)) !== undefined) left.push(key);
  return left;
};
out('waiting', await waiting());

const cancelled = await delayedJobs.cancelByRef(recordTies.refOf({ entity: CONTRACT, id: 'c-3' }));
out('cancelled', cancelled);
await app.stop(); // hide`,
      },
    ],
    nest: 'A listener on the delete that finds the BullMQ jobs of the record (by a `jobId` convention, or a scan of the delayed set) and removes each, written per project.',
  },
  {
    id: 'messages',
    level: 'expert',
    principles: ['inversion-of-control'],
    label: 'An SMS or a mail at a time',
    summary:
      'An SMS or a mail that should go at a time (a reminder tomorrow at nine, a message about a rental that must not go once the rental is cancelled) is a delayed job written for you. `smsSchedule.send(connection, message, options)` of `@leyyo/sms/delayed` and `emailSchedule.send(connection, message, options)` of `@leyyo/email/delayed` schedule a job (`SmsSendJob`, `EmailSendJob`) that sends the message at its time through the connection of that name, with whatever driver the connection has then: the provider may change between scheduling and sending, and a provider that cannot schedule a message itself needs nothing of its own. The options (`SmsScheduleOptions`, `EmailScheduleOptions`) are those of `delayedJobs.schedule`, a `DelayedTime` (`runAt` with a zone, or `delayMs`), `key` and `onExists`, plus the `records` the message is about (`recordTies.of(...)`) and `skipWhen`; the answer is the `ScheduledJob`, whose `id` cancels or moves it with `delayedJobs`. With records the message is not sent once they are gone, in the trash or moved on, and `@leyyo/delayed-entity` is loaded only then. The job keeps the connection’s name and the message (`SmsSendData`, `EmailSendData`); a mail’s attachments are kept with it, text as it is and bytes in base64 (`StoredAttachment`), so large files make large jobs. An SMS takes its time from the options, never from `sendAt`, which asks the provider to schedule (`leyyo.sms.delayed.send-at`); an unknown connection is `leyyo.sms.not-found` or `leyyo.email.not-found`; both reject the promise of `send`. The message itself is checked when it is sent: a wrong one (the 400 of `SmsInvalidError` and `EmailInvalidError`, the 422 of a rejected message or number) parks the job at once, and an unavailable provider, a quota or a timeout is tried again. Delivery is at least once: a pod that dies right after the send sends it again. `@leyyo/delayed` and `@leyyo/delayed-entity` are optional peers of `@leyyo/sms` and `@leyyo/email`; every pod that runs delayed jobs imports the entry, so the job class is known there (a job of a class the pod does not know is parked).',
    examples: [
      {
        id: 'delayed-messages',
        title: 'A rental reminder by SMS and by mail',
        intro:
          'Both go tomorrow at nine, Istanbul time, and neither goes once the rental has ended. The SMS and e-mail pages run the same calls on their memory connections.',
        kind: 'code',
        code: `import { delayedJobs } from '@leyyo/delayed';
import { recordTies } from '@leyyo/delayed-entity';
import { emailSchedule } from '@leyyo/email/delayed'; // in every pod that runs delayed jobs
import { smsSchedule } from '@leyyo/sms/delayed';

const records = [recordTies.of(Rental, rental.id, { field: 'status', values: ['active'] })];
const when = { runAt: '2026-11-27T09:00:00+03:00', records };

const sms = await smsSchedule.send('main', { to: rental.phone, text: 'Your rental ends today at 18:00' }, { ...when, key: \`rental-end-sms:\${rental.id}\` });
await emailSchedule.send(
  'main',
  {
    to: rental.email,
    subject: 'Your rental ends today',
    text: 'The return slip is attached.',
    attachments: [{ filename: 'return-slip.pdf', content: slipPdf, contentType: 'application/pdf' }],
  },
  { ...when, key: \`rental-end-mail:\${rental.id}\` },
);

await delayedJobs.reschedule(sms.id, { runAt: '2026-11-27T10:00:00+03:00' }); // or cancel(sms.id)`,
        result:
          'Two delayed jobs, `leyyo.sms.SmsSendJob` and `leyyo.email.EmailSendJob`, wait until 06:00 and 07:00 UTC; at its time each sends through the connection `main`, unless the rental is no longer `active` (`record-moved-on`). A number or an address the connection refuses parks its job on the first try.',
      },
    ],
    nest: 'A BullMQ delayed job per message and a processor that calls the provider’s SDK, written per project; a provider’s own schedule (Twilio’s `SendAt`) knows nothing of the record and is cancelled by hand.',
  },
  {
    id: 'testing',
    level: 'expert',
    label: 'Testing a job',
    summary:
      'A test schedules the job and runs a round at a time it chooses, `runDue(at)` with `at` hours ahead: nothing waits, and nothing runs unless the test asks for a round. `memoryDelayedStore()` of `@leyyo/delayed/testing` is a store of one process for tests: each call gives a new, empty store, and it loses its jobs on restart, so an application never runs on it. `delayedJobs.$testReset()` forgets the store, the hooks and the known jobs (the resets of `testResets` call it, so `app.stop()` of a test application and `testKit.reset()` do too). The testing entry holds only the memory store and loads no Vitest, so a script and an application’s test kit take it too, as the examples of this page do; the shared suite of the stores, which loads Vitest, is `@leyyo/delayed/testing/suite`. A check (`findSkipReason`) is tested by its outcome, which the round counts and the hook hears with its reason.',
    examples: [
      {
        id: 'delayed-test',
        title: 'invoice-reminder.job.test.ts',
        intro: 'With `node:assert`; the round runs three hours ahead.',
        kind: 'code',
        code: `import { afterEach, beforeEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { delayedJobs } from '@leyyo/delayed';
import { memoryDelayedStore } from '@leyyo/delayed/testing';
import { InvoiceReminderJob } from '../src/invoice-reminder.job.ts';

const HOUR = 3_600_000;
const later = (ms: number): Date => new Date(Date.now() + ms);

beforeEach(() => delayedJobs.use(memoryDelayedStore()));
afterEach(() => delayedJobs.$testReset());

describe('invoice reminder', () => {
  test('[billing-t12] runs three hours later, not before', async () => {
    const { id } = await delayedJobs.schedule(InvoiceReminderJob, {
      delayMs: 3 * HOUR,
      data: { invoiceId: 'inv-1042', customer: 'Aiko Tanaka' },
    });
    assert.equal((await delayedJobs.runDue(later(HOUR))).ran, 0);
    assert.equal((await delayedJobs.runDue(later(3 * HOUR + 1000))).ran, 1);
    assert.equal(await delayedJobs.find(id), undefined);
  });
});`,
        result:
          'The test passes without waiting three hours: each round claims the jobs due at the time it is given. The store is empty again for the next test.',
      },
    ],
    nest: 'Jest fake timers (`jest.advanceTimersByTime`) for `@nestjs/schedule` timeouts; BullMQ delayed jobs need a Redis in the test, or a mocked queue.',
  },
  {
    id: 'which',
    level: 'expert',
    principles: ['separation-of-concerns'],
    label: 'Delayed, scheduled or queued',
    summary:
      'Three packages run work later, each for another kind of "later". The scheduler (`@leyyo/scheduler`) runs jobs declared in code on a pattern ("every night at 02:00"), one run per time across pods, with a history of runs; it does not know records and a run is not about one of them. A queue (`@leyyo/queue`) runs work now, or after a short wait (a retry backoff, a debounce, `delayMs` of a few minutes), by workers that take messages from a broker; SQS delays at most 15 minutes and BullMQ keeps its delayed jobs in a Redis that must be kept for it. A delayed job runs once at a time hours or days away, waits in the application’s own database, can be found, moved and cancelled by its key, and can be tied to records so that it is skipped when they are gone or moved on. Work that repeats for one record ("every Monday for this customer") is a delayed job that schedules the next one; work that repeats for everyone stays on the scheduler. A delayed job whose work should run on the workers of a queue (their concurrency, their retries, another service) hands it to the queue from its `run`: it adds the queue job through a `@Dispatcher` of `@leyyo/queue`, with the delayed job’s id as the queue job’s `key` (`AddInput.key`). Nothing else is needed, and the delayed job is done once the queue job is added. A try that runs twice then finds the queue job of the first one, as long as that one has not finished: a queue key holds only while its job waits, is delayed, runs or waits for its next try, so a queue job that already completed is added again, and its worker is idempotent as every worker is.',
    examples: [
      {
        id: 'delayed-queue',
        title: 'A reminder sent by the workers of the mail queue',
        intro: 'The delayed job keeps the time; the queue’s workers send the mail.',
        kind: 'code',
        code: `const FQN = defineNamespace('velo.billing');

@Dispatcher({ queue: 'mails' })
export class MailDispatcher {
  @Enqueue('mails.send-reminder')
  @Input(ReminderMailDto)
  reminder(data: ReminderMailDto, options?: DispatchOptions): Promise<string> {
    return enqueued(data, options); // replaced by @Dispatcher
  }
}

@Fqn(FQN)
@DelayedJob()
export class InvoiceReminderJob extends BaseDelayedJob<{ invoiceId: string }> {
  private readonly _mails = inject(MailDispatcher);

  override async run(ctx: DelayedJobContext<{ invoiceId: string }>): Promise<void> {
    await this._mails.reminder({ invoiceId: ctx.data.invoiceId }, { key: ctx.jobId });
  }
}`,
        result:
          'At the job’s time `run` adds `mails.send-reminder` with the key of the delayed job and ends; a worker of the `mails` connection sends the mail, with the retries of the queue. A second try of the same delayed job gets the id of the queue job that is still waiting.',
      },
    ],
    nest: '`@nestjs/schedule` covers patterns (`@Cron`), intervals and timeouts in the process; `@nestjs/bullmq` covers queues and delayed jobs in Redis; records are left to the application.',
  },
  {
    id: 'timed-moves',
    level: 'guru',
    principles: ['separation-of-concerns'],
    label: 'Timed moves of a state machine',
    summary:
      "A state machine of `@leyyo/flow-fsm` says which moves a status may make, and some moves belong to a time: a bike reserved and not picked up within two hours is free again. The machine declares it as data, `timeouts: { reserved: { after: 'PT2H', to: 'available', trigger: 'velo.rental.reservation-lapsed' } }`, and `@leyyo/flow-entity` runs it on the records of an entity with the parts of this page, so nothing is written by hand: when a record enters a state with a timeout, the bound machine schedules its job `leyyo.flow.entity.FlowTimeoutJob`, an `EntityDelayedJob`, one per record and state, keyed `flow-timeout:{machine}:{id}:{state}`, followed on an isolated entity by the record’s isolation values sorted by name (`flow-timeout:{machine}:{id}:{state}@tenant=velo`, since `@leyyo/flow-entity` 0.1.11, so two tenants holding the same id have a job each; entering the state again replaces its waiting job) and tied to the record with `recordTies.of(Entity, id, { field, values: [state] })`. The job of a state the record left is not cancelled: it skips with `record-moved-on` when due. It is scheduled before the move is written, so a move whose write fails keeps the job of the state the record is still in, and the job of the state it never reached skips the same way. A job whose record is still in its state makes the move on the revision it read, with its event and trigger in the outbox of the write. When another write lands between that read and the move, the move fails with `RevisionConflictError` (409), which `@leyyo/delayed` tries again since 0.1.3: the next try reads the record again and skips with `record-moved-on` when its state changed, or makes the move on the new revision when it did not. The application attaches a store as for any job, and every process that runs delayed jobs binds the machines. The declaration, the rules of `after`, the moves and the skips are on the state machines page (see its sections on timeouts and on timeouts on a record).",
    examples: [
      {
        id: 'delayed-timed-move',
        title: 'A reservation that lapses',
        intro:
          'The job the bound machine scheduled, as the runner sees it: not due after one hour, run after three.',
        kind: 'run',
        logs: false,
        code: `import { defineLiteral, defineNamespace, Field } from '@leyyo/core';
import { delayedJobs } from '@leyyo/delayed';
import { memoryDelayedStore } from '@leyyo/delayed/testing';
import { Entity, EntityStoreHost, Repo } from '@leyyo/entity';
import { MemoryEntityStore } from '@leyyo/entity/testing';
import { entityMachines } from '@leyyo/flow-entity';
import { stateMachines } from '@leyyo/flow-fsm';
import { testKit } from '@leyyo/test';

const FQN = defineNamespace('velo.lending');
${clockOf()}
${settleOf()} // hide

// leyyo-define:literal
const ITEMS = ['available', 'reserved', 'rented'] as const;
type LendState = (typeof ITEMS)[number];
const LendStateItems: readonly [LendState, ...LendState[]] = ITEMS;
defineLiteral([...LendStateItems], FQN.of('LendState'));

@Entity(FQN)
class LentBike {
  @Field('string') id!: string;
  @Field(FQN.of('LendState')) state!: LendState;
}
class LentBikeRepo extends Repo<LentBike> {
  constructor() {
    super(LentBike, { collection: 'lent_bikes', ids: 'given' });
  }
}

const lending = stateMachines.define<LendState, LentBike>()({
  name: FQN.of('LendState'),
  states: LendStateItems,
  initial: 'available',
  transitions: { available: { reserved: true }, reserved: { rented: true, available: true }, rented: { available: true } },
  timeouts: { reserved: { after: 'PT2H', to: 'available' } },
});
const bikes = entityMachines.bind(lending, { entity: LentBike, field: 'state' });

const app = await testKit.app({
  classes: [EntityStoreHost],
  setup: () => {
    MemoryEntityStore.create().attach();
    delayedJobs.use(memoryDelayedStore()); // main.ts: delayedJobs.use(sqlDelayedStore('main'))
    delayedJobs.hook({ finished: (e) => { out('job', { job: e.job, key: e.key, outcome: e.outcome }); } });
  },
});

const repo = new LentBikeRepo();

await bikes.create({ id: 'b-17' });
await bikes.move('b-17', { to: 'reserved' });

const inOneHour = await delayedJobs.runDue(later(HOUR));
out('inOneHour', inOneHour);
const inThreeHours = await delayedJobs.runDue(later(3 * HOUR));
out('inThreeHours', inThreeHours);
await settle(); // hide

const bike = await repo.get('b-17');
out('state', bike.state);
await app.stop(); // hide`,
      },
    ],
    nest: 'A BullMQ delayed job added next to the status change and a check in its processor; XState’s `after` delays live in a running interpreter, so they are lost with the process.',
  },
  {
    id: 'own-store',
    level: 'guru',
    principles: ['solid-d'],
    label: 'A store of your own',
    summary:
      'A store is a `DelayedStore`: `name` (for logs), `open()` (resolves what it is plugged into, once), `add(record, policy, now)` (answers `AddOutcome`; a running job is always kept), `find`, `cancel` and `reschedule` (answer `ChangeOutcome`; a parked job waits again with its tries at 0), `claimDue(options)` (`ClaimDueOptions`: `now`, `limit`, `owner`, `until`; the due jobs, not parked, not running, the oldest first), `extend` (`false` when the owner lost the claim), `retry` and `park` (with a `FailedTry`: the tries and the `lastError`; both free the claim), `remove` (only while the owner holds the claim) and `listParked(page)` (a `PageRequest` of `limit` and `offset`, already corrected by `delayedJobs`; it answers a `ParkedPage`: the parked jobs of the page, the latest parked first and then by id, and the `total` of all parked jobs). Three members are optional: `planSchema()` and `applySchema()`, the store’s part of the schema step `delayed` (it makes what is missing, leaves what exists, and may run again and on several pods), and `findByRef(ref)`, the ids of the jobs whose `refs` hold the reference (a job that ran, was cancelled, or was replaced by one without the reference is no longer found). A store without them has no schema step and cancels nothing by reference. A job is a `DelayedJobRecord`: `id`, `job`, `key`, `refs`, `data`, `runAt`, `createdAt`, `attempt`, `claimedBy`, `claimedUntil`, `parkedAt`, `lastError`, times as ISO 8601 in UTC. A job is running while its claim holds (`claimedUntil` after now); a claim that passed holds nothing. Every method that changes a job is atomic for it, across pods. `delayedStoreSuite(name, create)` of `@leyyo/delayed/testing/suite` (it loads Vitest) holds the tests every store passes, the memory store, the SQL store and the document store among them: `create` gives an empty, opened store for each test.',
    examples: [
      {
        id: 'delayed-store',
        title: 'Two pods, one job, and a job of a class that is gone',
        intro:
          'The methods of the SQL store, called with the times given: only one pod gets the job, a running job is not cancelled, and a job of a class this process does not know is parked at once.',
        kind: 'run',
        logs: false,
        code: `import { delayedJobs, type DelayedJobRecord } from '@leyyo/delayed';
import { sqlDelayedStore } from '@leyyo/delayed-sql';
import { SqlHost } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test';

const at = (time: string) => new Date(\`2026-11-26T\${time}Z\`);
const record: DelayedJobRecord = {
  id: 'j-1',
  job: 'velo.billing.RetiredReminderJob', // a class removed in the last deploy
  data: { invoiceId: 'inv-1042' },
  runAt: at('09:00:00').toISOString(),
  createdAt: at('06:00:00').toISOString(),
  attempt: 0,
};
const store = sqlDelayedStore('main', { shouldCreateTables: true });
const app = await testKit.app({
  classes: [SqlHost],
  setup: () => {
    SqlSqlite.create().configure({ file: ':memory:' }).attach();
    delayedJobs.use(store);
  },
});
await store.open();
out('add', await store.add(record, 'keep', at('06:00:00')));

const claim = (owner: string) => store.claimDue({ now: at('09:00:05'), limit: 10, owner, until: at('09:01:05') });
const claimedByPodA = await claim('pod-a');
out('claimedByPodA', claimedByPodA.map((job) => job.id));
const claimedByPodB = await claim('pod-b');
out('claimedByPodB', claimedByPodB.map((job) => job.id));

out('cancel', await store.cancel('j-1', at('09:00:30')));
out('extendedByPodB', await store.extend('j-1', 'pod-b', at('09:02:00')));

await store.retry('j-1', 'pod-a', at('09:00:07'), { attempt: 1, lastError: { name: 'BadGatewayError', message: 'The mail provider did not answer' } });
const afterRetry = await store.find('j-1');
out('afterRetry', afterRetry);

const round = await delayedJobs.runDue(at('09:10:00'));
out('round', round);
const parked = await store.find('j-1');
out('parked', { attempt: parked?.attempt, lastError: parked?.lastError });
await app.stop(); // hide`,
      },
      {
        id: 'delayed-suite',
        title: 'The shared tests of a store',
        intro:
          'A store of your own runs the suite every store passes, with an empty, opened store for each test.',
        kind: 'code',
        code: `// cassandra-store.test.ts
import { delayedStoreSuite } from '@leyyo/delayed/testing/suite';
import { cassandraDelayedStore } from '../src/index.ts';

delayedStoreSuite('cassandra', async () => {
  const store = cassandraDelayedStore(await openedKeyspace());
  await store.open();
  return store;
});`,
      },
    ],
    nest: 'BullMQ’s Redis layout is its own; a store of another kind means another library.',
  },
];

/** The exported names of the four packages and the delayed entries of sms and email, for the table of the page. */
export const DELAYED_JOBS_MEMBERS: readonly { name: string; does: string }[] = [
  {
    name: 'delayedJobs',
    does: '`use`, `hook`, `schedule`, `reschedule`, `cancel`, `cancelByRef`, `find`, `listParked`, `runDue`, `tick`, `start`, `stop`, `planSchema`, `applySchema`, `isConfigured`; its type is `DelayedJobs`',
  },
  {
    name: 'DelayedJob',
    does: 'the class decorator of a job: `@DelayedJob({ maxAttempts, description })`',
  },
  {
    name: 'BaseDelayedJob',
    does: 'the base of every job: `run(ctx)`, `findSkipReason(ctx)` and `refsOf(data)` (the references of its records; none by default)',
  },
  {
    name: 'DelayedJobContext',
    does: 'what `run` and `findSkipReason` get: `job`, `jobId`, `key`, `attempt`, `runAt`, `data`, `signal`',
  },
  { name: 'DelayedJobOptions', does: 'the options of `@DelayedJob`: `maxAttempts`, `description`' },
  {
    name: 'DelayedJobClass',
    does: 'a class of `@DelayedJob` with data `D`, as `schedule` takes it',
  },
  {
    name: 'ScheduleInput',
    does: 'what `schedule` takes: a `DelayedTime`, `data`, `key`, `onExists`',
  },
  { name: 'DelayedTime', does: '`{ runAt }` (ISO 8601 with a zone) or `{ delayMs }`' },
  { name: 'ScheduledJob', does: 'what `schedule` answers: `id`, `outcome`, `runAt`' },
  { name: 'DueRound', does: 'what `runDue` answers: the count by `DelayedJobOutcome`' },
  {
    name: 'ParkedJobs',
    does: 'what `listParked` answers: `items` and `pagination` (`limit`, `offset`, `total`)',
  },
  { name: 'AddOutcome', does: '`added`, `kept`, `replaced` (`AddOutcomeItems`)' },
  { name: 'ChangeOutcome', does: '`done`, `running`, `missing` (`ChangeOutcomeItems`)' },
  { name: 'ExistsPolicy', does: '`keep`, `replace` (`ExistsPolicyItems`)' },
  {
    name: 'DelayedJobOutcome',
    does: '`ran`, `skipped`, `failed`, `parked`, `cancelled` (`DelayedJobOutcomeItems`)',
  },
  { name: 'DelayedJobHook', does: 'the hook of `delayedJobs.hook`: `finished(event)`' },
  {
    name: 'DelayedJobFinished',
    does: 'a try that ended: `job`, `jobId`, `key`, `outcome`, `reason`, `attempt`, `runAt`, `at`, `error`',
  },
  {
    name: 'DelayedHost',
    does: 'starts the runner when the application is ready, stops it when it drains',
  },
  {
    name: 'DelayedSettings',
    does: '`isTimed`, `intervalMs`, `batchSize`, `concurrency`, `leaseMs`, `maxAttempts`, `retryMs`',
  },
  {
    name: 'DelayedSchemaConfig',
    does: '`DELAYED_SCHEMA_ON_START`: whether the start makes the schema of the store; unset, `SCHEMA_ON_START` of the core decides',
  },
  {
    name: 'delayedMetrics',
    does: '`delayed_jobs_total` and `delayed_jobs_lag_seconds`; its type is `DelayedMetrics`',
  },
  { name: 'DelayedJobNotFoundError', does: '`404`: `reschedule` of an id that is not there' },
  { name: 'DelayedJobRunningError', does: '`409`: `reschedule` of a job that started' },
  { name: 'InvalidRunAtError', does: '`400`: a `runAt` that is not ISO 8601 with a zone' },
  {
    name: 'DelayedStore',
    does: 'the contract of a store: `open`, `add`, `find`, `cancel`, `reschedule`, `claimDue`, `extend`, `retry`, `park`, `remove`, `listParked`, and optional `planSchema`, `applySchema`, `findByRef`',
  },
  { name: 'DelayedJobRecord', does: 'a job as a store keeps it, with the `refs` of its records' },
  { name: 'DelayedJobError', does: 'the kept error of a failed try: `name`, `message`' },
  { name: 'ClaimDueOptions', does: 'what `claimDue` takes: `now`, `limit`, `owner`, `until`' },
  { name: 'FailedTry', does: 'what `retry` and `park` take: `attempt`, `lastError`' },
  { name: 'PageRequest', does: 'what `listParked` of a store takes: `limit`, `offset`' },
  { name: 'ParkedPage', does: 'what `listParked` of a store answers: `items`, `total`' },
  {
    name: 'memoryDelayedStore',
    does: '`@leyyo/delayed/testing`: a store of one process, for tests and scripts; loads no Vitest',
  },
  {
    name: 'delayedStoreSuite',
    does: '`@leyyo/delayed/testing/suite`: the tests every store passes; loads Vitest',
  },
  {
    name: 'sqlDelayedStore',
    does: '`@leyyo/delayed-sql`: the store on a connection (`SqlRef`), with `SqlDelayedStoreOptions` (`shouldCreateTables`)',
  },
  {
    name: 'documentDelayedStore',
    does: '`@leyyo/delayed-document`: the store on a document store (`DocumentRef`), with `DocumentDelayedStoreOptions` (`collection`, `shouldCreateCollections`)',
  },
  {
    name: 'EntityDelayedJob',
    does: '`@leyyo/delayed-entity`: the base of a job tied to records; its `findSkipReason` checks them',
  },
  {
    name: 'recordTies',
    does: '`of(entity, id, options)`, the entity by its class or its FQN, `check(data)` and `refOf(record)` (`{entity}|{isolation}|{id}`); its type is `RecordTies`',
  },
  {
    name: 'RecordRemovedCanceller',
    does: '`@leyyo/delayed-entity`: cancels the waiting jobs of a record removed for good, from `{entity}.record-removed`: `start`, `stop`, `topics`, `handle` (an `OutboxHandler`)',
  },
  {
    name: 'RecordTie',
    does: 'a tie as the job keeps it: `entity`, `id`, `isolation`, `revision`, `field`, `values`',
  },
  { name: 'TieOptions', does: 'what `recordTies.of` takes: `isolation` and a `TieExpectation`' },
  { name: 'TieExpectation', does: '`revision`, or a `field` with its `values`' },
  { name: 'TiedJobData', does: 'the data of a tied job: `records`, `skipWhen`' },
  { name: 'SkipWhen', does: '`any`, `all` (`SkipWhenItems`)' },
  {
    name: 'RecordSkipReason',
    does: '`record-removed`, `record-trashed`, `record-changed`, `record-moved-on`, `records-gone` (`RecordSkipReasonItems`)',
  },
  {
    name: 'smsSchedule',
    does: '`@leyyo/sms/delayed`: `send(connection, message, options)` with `SmsScheduleOptions`; its type is `SmsSchedule`',
  },
  {
    name: 'SmsSendJob',
    does: '`@leyyo/sms/delayed`: the job that sends a scheduled SMS, `leyyo.sms.SmsSendJob`, with `SmsSendData`',
  },
  {
    name: 'emailSchedule',
    does: '`@leyyo/email/delayed`: `send(connection, message, options)` with `EmailScheduleOptions`; its type is `EmailSchedule`',
  },
  {
    name: 'EmailSendJob',
    does: '`@leyyo/email/delayed`: the job that sends a scheduled mail, `leyyo.email.EmailSendJob`, with `EmailSendData` and its `StoredAttachment`s',
  },
];
