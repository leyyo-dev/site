/**
 * The delayed jobs page (`/delayed-jobs/`): `@leyyo/delayed` and the workspaces of
 * leyyo/delayed-mono (`@leyyo/delayed-records`, `@leyyo/delayed-entity`).
 * A job class and its run; scheduling, a new time, a cancel and a round by hand; the check before a
 * job runs; failed tries, parking and settings; the stores (memory, and the records store on any
 * record store), its collections, its clock and moving from the 0.x stores; jobs
 * tied to records, of this service or of another, and the jobs of a removed record cancelled at
 * once; the schema step `delayed`; `tick` where no process keeps running; an SMS or a mail at a
 * time; how it differs from the scheduler and the queues, and handing a job to a queue; the timed
 * moves of a state machine; a store of your own. The examples run in memory: the memory store of `@leyyo/delayed/testing` (no
 * Vitest since 0.1.1), and the memory record store for the records store and for jobs tied to
 * records. Time is moved by hand: a round runs
 * with `delayedJobs.runDue(at)` at a time hours ahead, and nothing waits. All examples run in one
 * process (`node commands/examples.cjs delayed-jobs`); each stops its test application, which
 * resets the process (`testResets`); their outputs go into `delayed-jobs.generated.json`, without
 * times.
 *
 * The page draws the examples `natural` (`src/components/natural.ts`): each `out('label', expr);`
 * is shown as `console.log(expr);`. Each example starts from a moment of a Velo developer told in
 * its intro and shows the code where it lives in the app, with its file name; the test
 * application and the memory stores are hidden (`// hide`), and the intro says what they stand
 * for. Edge cases and misuse errors are told in the summary.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

/** The time of a round, moved by hand: `later(3 * HOUR)`; the helper is hidden on the page. */
const clockOf = (): string => `const HOUR = 60 * 60 * 1000;
const later = (ms: number): Date => new Date(Date.now() + ms); // hide`;

/** The hooks are told after the work, without waiting; an example gives them a moment. */
const settleOf = (): string =>
  'const settle = (): Promise<unknown> => new Promise((resolve) => setTimeout(resolve, 20));';

/** The intro sentence of the examples that move time by hand. */
const ROUNDS =
  '`runDue(later(...))` runs one round of the runner as if that much time had passed; in the app the runner of every pod runs one every second. The jobs wait in the memory store here (hidden); `main.ts` attaches the records store.';

/**
 * The test application of most examples (hidden): the memory store (`delayedJobs.attachMemory()`),
 * where `main.ts` attaches the records store. `classes: []` keeps the runner's host out, so only
 * `runDue` runs rounds.
 */
const appOf = (
  settings = '',
): string => `// main.ts: DelayedRecords.create().configure({ store: 'main' }).attach()${
  settings === '' ? '' : `\n// settings: { "leyyo.delayed.DelayedSettings": ${settings} }`
}
// hide-start
const app = await testKit.app({
  classes: [],${settings === '' ? '' : `\n  settings: { 'leyyo.delayed.DelayedSettings': ${settings} },`}
  setup: () => {
    delayedJobs.attachMemory();
  },
});
// hide-end`;

/** The harness imports of most examples (hidden). */
const HARNESS = `import { testKit } from '@leyyo/test'; // hide`;

export const DELAYED_JOBS_SECTIONS: readonly PiiSink[] = [
  {
    id: 'job',
    level: 'build',
    principles: ['convention-over-configuration'],
    label: 'A job that runs once, later',
    summary:
      "Some work belongs to a moment that is hours or days away: remind a customer of an unpaid invoice in three days, release a reserved bike at 18:00, send a mail tomorrow at nine. Why not `setTimeout`: the timer lives in one process, so a deploy or a restart forgets it, and with five pods each one keeps its own. Why not a queue’s delay: SQS delays at most 15 minutes, BullMQ keeps its delayed jobs in a Redis that must then be kept like a database, and no queue knows the records a job is about. So a delayed job of `@leyyo/delayed` waits in the store `main`, which the application attaches once, `DelayedRecords.create().configure({ store: 'main' }).attach()` of `@leyyo/delayed-records` (a name attached before is `leyyo.delayed.name-taken`): it survives restarts, one pod claims it when it is due, and when it ran it is removed. The job is a class with `@DelayedJob(options?)` that extends `BaseDelayedJob<D>` and writes `run(ctx)`, where `D` is its data. `@DelayedJob` takes no FQN; a job is known by its class’s FQN, so the class carries `@Fqn(FQN)` of its namespace: the store keeps that name, never a function, so the pod that runs the job finds the class even when another pod scheduled it (two classes with one FQN are `leyyo.delayed.duplicate-job`, and a class without `@DelayedJob` is refused when it is scheduled, `leyyo.delayed.not-a-job`). The options are `maxAttempts` (the tries before the job is parked, at least 1, else `leyyo.delayed.invalid-job`) and `description`, for people only. A job class is injectable like a service, and its `run` is a handler in an `event` context: `messaging.system` is `delayed`, `destination` the job and `messageId` the job’s id. `run` gets a `DelayedJobContext`: `job` (the FQN), `jobId`, `key`, `attempt` (1 for the first try), `runAt`, `data` (as JSON gives it back: a `Date` comes back as text) and `signal`.",
    examples: [
      {
        id: 'delayed-first',
        title: 'A payment reminder three hours after a declined card',
        intro: `A rider’s card was declined at the end of a ride, and product wants a friendly reminder three hours later. The first version used \`setTimeout\`, and a deploy that afternoon quietly forgot every reminder. Now the reminder waits in the database. ${ROUNDS}`,
        kind: 'run',
        logs: false,
        code: `// src/billing/invoice-reminder.job.ts
import { defineNamespace, Fqn } from '@leyyo/core';
import { BaseDelayedJob, DelayedJob, delayedJobs, type DelayedJobContext } from '@leyyo/delayed';
${HARNESS}

const FQN = defineNamespace('velo.billing');
${clockOf()}

interface ReminderData {
  invoiceId: string;
  customer: string;
}

@Fqn(FQN) // the name the store keeps, so any pod finds this class
@DelayedJob({ maxAttempts: 5, description: 'Reminds a customer of an unpaid invoice' })
class InvoiceReminderJob extends BaseDelayedJob<ReminderData> {
  override async run(ctx: DelayedJobContext<ReminderData>): Promise<void> {
    // the mail goes out here
    out('reminding', { job: ctx.job, attempt: ctx.attempt, data: ctx.data });
  }
}

${appOf()}
// src/billing/payment.listener.ts: the card was declined
const { outcome } = await delayedJobs.schedule(InvoiceReminderJob, {
  delayMs: 3 * HOUR,
  data: { invoiceId: 'inv-1042', customer: 'Aiko Tanaka' },
});
out('outcome', outcome);

const inOneHour = await delayedJobs.runDue(later(HOUR)); // nothing due yet
out('inOneHour', inOneHour);

const inThreeHours = await delayedJobs.runDue(later(3 * HOUR + 1000));
out('inThreeHours', inThreeHours);
await app.stop(); // hide`,
      },
    ],
    nest: 'Nothing built in for a time hours away: `@nestjs/schedule`’s `setTimeout` / `SchedulerRegistry.addTimeout` keeps the timer in the process, so a restart or a deploy loses it and every pod runs its own; a Bull or BullMQ job with `delay` survives, in a Redis kept for it.',
  },
  {
    id: 'schedule',
    level: 'build',
    principles: ['fail-fast'],
    label: 'Scheduling, a new time, a cancel',
    summary:
      "`delayedJobs.schedule(Job, input)` takes exactly one of `runAt` and `delayMs` (`DelayedTime`; both or none is `leyyo.delayed.invalid-time`, as is a `delayMs` that is not a whole number of 0 or more), the `data`, and optionally a `key` and `onExists` (`ScheduleInput`). `runAt` is ISO 8601 with a zone, `Z` or an offset, and is kept in UTC; a time without a zone would be another moment on every pod, so it is `InvalidRunAtError` (400). A caller with \"tomorrow at noon\" in a user’s zone gives the user’s offset. `delayMs` is turned into `runAt` when scheduled. The answer is a `ScheduledJob`: `id`, `runAt` and `outcome` (`AddOutcome`: `added`, `kept`, `replaced`). A key makes the job one of its kind (one reminder per invoice): its id is made from the job and the key, the same on every pod, so two pods that schedule the same reminder at the same moment still make one job; a second `schedule` with the key keeps the waiting job (`onExists: 'keep'`, the default) or replaces its time and data (`'replace'`; `ExistsPolicy`); an empty key is `leyyo.delayed.invalid-key`. `reschedule(id, when)` gives a waiting job another time (an unknown id is `DelayedJobNotFoundError`, 404). `cancel(id)` removes a job that has not started and answers a `JobChangeOutcome`: `done`, `running` or `missing`. `find(id)` gives the stored job, or `undefined` once it ran.",
    examples: [
      {
        id: 'delayed-schedule',
        title: 'A return reminder at noon in Istanbul, for a rental extended twice',
        intro: `A rider in Istanbul should hear at noon, their noon, that the bike is due back. Then they extend the rental twice: the first extension changes nothing yet, the second swaps the bike, and support moves the reminder once more from the desk in Amsterdam. Every time is kept in UTC. ${ROUNDS}`,
        kind: 'run',
        logs: false,
        code: `// src/rentals/return-reminder.service.ts
import { defineNamespace, Fqn } from '@leyyo/core';
import { BaseDelayedJob, DelayedJob, delayedJobs } from '@leyyo/delayed';
${HARNESS}

const FQN = defineNamespace('velo.rentals');

@Fqn(FQN)
@DelayedJob()
class ReturnReminderJob extends BaseDelayedJob<{ rentalId: string; bike: string }> {
  override async run(): Promise<void> {}
}

${appOf()}
const data = { rentalId: 'r-77', bike: 'b-17' };

// Noon in Istanbul; the key keeps it one reminder per rental, on every pod
const reminder = await delayedJobs.schedule(ReturnReminderJob, { runAt: '2026-11-26T12:00:00+03:00', data, key: 'rental:r-77' });
out('reminder.runAt', reminder.runAt);

// First extension: a reminder is already waiting, so it stays as it is
const kept = await delayedJobs.schedule(ReturnReminderJob, { runAt: '2026-11-27T09:00:00Z', data, key: 'rental:r-77' });
out('kept.outcome', kept.outcome);

// Second extension, with another bike: replace the time and the data
const replaced = await delayedJobs.schedule(ReturnReminderJob, {
  runAt: '2026-11-27T09:00:00Z',
  data: { ...data, bike: 'b-21' },
  key: 'rental:r-77',
  onExists: 'replace',
});
out('replaced.outcome', replaced.outcome);

// Support in Amsterdam moves it to 10:00 their time
await delayedJobs.reschedule(reminder.id, { runAt: '2026-11-28T10:00:00+01:00' });
const stored = await delayedJobs.find(reminder.id);
out('stored', { runAt: stored?.runAt, data: stored?.data });
await app.stop(); // hide`,
      },
      {
        id: 'delayed-schedule-zone',
        title: 'A pick-up time from the admin panel, without a zone',
        intro:
          'The date picker of the admin panel sent `2026-11-26T12:00:00`, no zone. Noon where: on the pods, which run in UTC, or in Istanbul, where the bike is? Rather than guess, the call is refused, and a route answers it with 400.',
        kind: 'run',
        logs: false,
        code: `// src/admin/pickup.controller.ts
import { defineNamespace, Fqn } from '@leyyo/core';
import { BaseDelayedJob, DelayedJob, delayedJobs, InvalidRunAtError } from '@leyyo/delayed';
${HARNESS}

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
  // a 400 for the admin panel
  if (e instanceof InvalidRunAtError) out('error', e.message);
}
await app.stop(); // hide`,
      },
    ],
    nest: 'A timer by hand: `schedulerRegistry.addTimeout(name, setTimeout(...))` and `deleteTimeout(name)`, per pod and lost on restart; BullMQ `queue.add(name, data, { delay, jobId })` with `jobId` for one job per key and `job.remove()` to cancel; a new time is a remove and an add.',
  },
  {
    id: 'running',
    level: 'build',
    label: 'A job that started',
    summary:
      "A job started when a pod claimed it: from then on until its claim ends, it is never replaced, moved or cancelled; it finishes. `cancel` answers `running` (a cancel never stops a run), `reschedule` throws `DelayedJobRunningError` (409), and `schedule` with its key answers `kept` even with `onExists: 'replace'`. Why so strict: the claim read the job from the store, and the pod runs what it read; a change written after that would never reach the run, so it is refused instead of silently lost. A job that must react to a later change asks for it in its check before it runs (next section), not by being cancelled while it runs. A try runs at most `jobTimeoutMs` (15 minutes, as a job of `@leyyo/queue`; `0` for no limit; since `@leyyo/delayed` 0.1.33), its `findSkipReason` included: past it the job’s `ctx.signal` and its outgoing calls are aborted with `HandlerTimeoutError`, and the try fails and is tried again like any other failure. `@Timeout(ms)` on `run` or on the class gives one job another limit, shorter or longer. Outgoing calls also end when the claim is lost, never because the runner stops, so a deploy cuts no request in flight. Before, a try had no time limit: a job that takes longer than 15 minutes now needs `@Timeout` or a larger `jobTimeoutMs`.",
    examples: [
      {
        id: 'delayed-running',
        title: 'A job that tries to push itself an hour later',
        intro: `A hold-release job was written to push itself an hour later on busy days. It never worked, and that is on purpose: once a pod claimed the job, nobody changes it, the job itself included. ${ROUNDS}`,
        kind: 'run',
        logs: false,
        code: `// src/rentals/hold-release.job.ts
import { defineNamespace, Fqn } from '@leyyo/core';
import { BaseDelayedJob, DelayedJob, delayedJobs, type DelayedJobContext } from '@leyyo/delayed';
${HARNESS}

const FQN = defineNamespace('velo.rentals');
${clockOf()}

@Fqn(FQN)
@DelayedJob()
class HoldReleaseJob extends BaseDelayedJob<{ bike: string }> {
  override async run(ctx: DelayedJobContext<{ bike: string }>): Promise<void> {
    // a cancel never stops a run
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

// the run still ended as it would
const round = await delayedJobs.runDue(later(2 * HOUR));
out('round', round);
await app.stop(); // hide`,
      },
    ],
    nest: 'A BullMQ job that is active cannot be removed either (`job.remove()` fails on a locked job); a `setTimeout` that fired is simply running code.',
  },
  {
    id: 'skip',
    level: 'scale',
    principles: ['fail-fast'],
    label: 'Checked right before it runs',
    summary:
      'Between scheduling and the job’s time the world moves on: the invoice was paid, the rental ended, the record is gone. Cancelling the job from every place that pays or ends a rental would need each of them to know the job; instead the job asks once, at the last moment. `findSkipReason(ctx)` of `BaseDelayedJob` is asked right before `run`, after the job was claimed, so nothing can change the job between the answer and the run: a text is the reason and skips the job for good (it is removed, `run` never runs), `undefined` runs it. The base skips nothing. The round counts the job as `skipped`, and the hook hears it with the reason: `delayedJobs.hook({ finished })` gets a `DelayedJobFinished` for every try that ends (`ran`, `skipped`, `failed`, `parked`, `cancelled`: `DelayedJobOutcome`), with `job`, `jobId`, `key`, `outcome`, `reason`, `attempt`, `runAt`, `at` and the `error` of a failed try. The hooks are told after the work and without waiting, and only the application attaches them (`DelayedJobHook`, or a hook transport of `@leyyo/core`). A check that throws fails the try like a failed run. Jobs tied to records of `@leyyo/entity` get the check written for them (see below).',
    examples: [
      {
        id: 'delayed-skip',
        title: 'No reminder for an invoice paid in the meantime',
        intro: `A rider paid an hour after the reminder was scheduled and still got "You have an unpaid invoice". They wrote to support, a little annoyed. Now the job asks right before it runs, and the hook tells the dashboard why it did not. ${ROUNDS}`,
        kind: 'run',
        logs: false,
        code: `// src/billing/due-reminder.job.ts
import { defineNamespace, Fqn } from '@leyyo/core';
import { BaseDelayedJob, DelayedJob, delayedJobs, type DelayedJobContext } from '@leyyo/delayed';
${HARNESS}

const FQN = defineNamespace('velo.billing');
${clockOf()}
${settleOf()} // hide

const paid = new Set<string>(); // the invoices table, in memory for this page

@Fqn(FQN)
@DelayedJob()
class DueReminderJob extends BaseDelayedJob<{ invoiceId: string }> {
  // Asked after the claim, right before run: the answer is as fresh as it gets
  override async findSkipReason(ctx: DelayedJobContext<{ invoiceId: string }>): Promise<string | undefined> {
    return paid.has(ctx.data.invoiceId) ? 'invoice-paid' : undefined;
  }
  override async run(ctx: DelayedJobContext<{ invoiceId: string }>): Promise<void> {
    out('reminding', ctx.data.invoiceId);
  }
}

${appOf()}
// main.ts: what the jobs dashboard shows
delayedJobs.hook({
  finished: (e) => {
    if (e.outcome === 'skipped') out('skipped', { key: e.key, reason: e.reason, attempt: e.attempt });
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
    level: 'scale',
    principles: ['fail-fast'],
    label: 'Retries, parking, at least once',
    summary:
      'A try fails when `run` or the check throws. A failure that no later try mends parks the job at once, on that try: an error whose status is a 4xx but 408, 409 and 429, the caller’s own (a wrong message, a validation error, a record that is not there), as the handler pipeline gives its status; trying a letter without an address ten times only fills the log. A 408 (a timeout), a 429 (too many requests), a 5xx and an error without a status are tried again, and so is a 409 since 0.1.3: a run whose write lost a race (`RevisionConflictError`, `DocumentChangedError`, a `ConflictError`) reads again on its next try, where the change it lost to may make its check skip the job or its work go through. Any other failure is tried again after a wait that doubles from `retryMs` (a second) up to 5 minutes, with a little jitter so the pods do not retry together; `ctx.attempt` counts the tries and the stored job keeps the error of the last one (`lastError`: its class name and message, `DelayedJobError`).\n\n**Parked jobs.** After `maxAttempts` (the job’s own option, else the setting, 10) the job is parked: it stays in the store with `parkedAt`, is never due again and is logged as an error, waiting for a developer (`a delayed job failed its last try and was parked`, with `job`, `jobId`, `attempt` and the `error`; each failed try also leaves the `handler failed` line of the job, as every handler does). `reschedule` lets a parked job wait again with its tries back at 0; `cancel` removes it. A job of a class this process does not know (an older or a newer deploy) is parked at once, never claimed again and again, with the error line `a delayed job of an unknown class was parked` and the `lastError` `No @DelayedJob class is known as velo.billing.RetiredReminderJob in this process`. A class that is a job but does not write `run` fails every try with `HalfWrittenJob does not write run(ctx)` (a `DeveloperError`) and is parked after its last one.\n\n**At least once.** "Runs once across pods" means one pod at a time, not exactly once: delivery is at least once. A pod holds a claim for `leaseMs` and holds it again every third of it while the job runs; a pod that dies holds its jobs until their claims end, and another pod then runs them again. Every claim carries a token of its own (`claimedBy`: the pod and the claim), and right before `run` the pod holds its claim again, which only that token can do and only before the claim ended: a job whose claim ran out and was taken by another pod (or another round) is left to it, and a pod whose claim was taken writes nothing about the try.\n\n**A try that ended its process.** A claim counts its try before the job runs (`attempt` goes up with the claim, before any job of the round starts), so a try that ended its process (a crash, an out-of-memory kill) is spent too: a claim that finds the tries spent parks the job with `DelayedJobLostError` (500, kept as its `lastError`) instead of running it again and again. So `run` uses `ctx.jobId`, the same on every try, as the idempotency key of its work (the mail provider’s idempotency header, a unique key on the row it writes), and long work checks `ctx.signal`, aborted when the pod loses the claim or stops.\n\n**Listing the parked jobs.** `delayedJobs.listParked({ limit, offset })` lists the parked jobs for a developer, the latest parked first (then by id), in the shape of every list: `{ items, pagination: { limit, offset, total } }` (`ParkedJobs`). `limit` is 1 to 100, 20 when left out, and `offset` 0 or more; a value outside is corrected, never refused, and `pagination` says what was used.',
    examples: [
      {
        id: 'delayed-parked',
        title: 'The mail provider was down all night',
        intro: `The receipt mails failed through the night: two tries, then the job was parked for a person instead of hammering a provider that was down. In the morning the provider is back, and a developer gives the parked job a new time. \`ctx.jobId\` goes to the provider as the idempotency key, so a mail that did get out during the night is not sent twice. ${ROUNDS}`,
        kind: 'run',
        logs: false,
        code: `// src/billing/receipt-mail.job.ts
import { BadGatewayError, defineNamespace, Fqn } from '@leyyo/core';
import { BaseDelayedJob, DelayedJob, delayedJobs, type DelayedJobContext } from '@leyyo/delayed';
${HARNESS}

const FQN = defineNamespace('velo.billing');
${clockOf()}

const mailProvider = { isUp: false }; // hide

@Fqn(FQN)
@DelayedJob({ maxAttempts: 2 })
class ReceiptMailJob extends BaseDelayedJob<{ invoiceId: string }> {
  override async run(ctx: DelayedJobContext<{ invoiceId: string }>): Promise<void> {
    if (!mailProvider.isUp) throw new BadGatewayError('The mail provider did not answer');
    // the same jobId on every try: the provider sends one mail per key
    out('sending', { invoiceId: ctx.data.invoiceId, attempt: ctx.attempt, idempotencyKey: ctx.jobId });
  }
}

${appOf()}
const { id } = await delayedJobs.schedule(ReceiptMailJob, { delayMs: HOUR, data: { invoiceId: 'inv-1042' }, key: 'receipt:inv-1042' });

// The night: two tries, then parked
out('firstTry', await delayedJobs.runDue(later(2 * HOUR)));
out('secondTry', await delayedJobs.runDue(later(3 * HOUR)));
const parked = await delayedJobs.find(id);
out('parked', { attempt: parked?.attempt, lastError: parked?.lastError });

// The morning: the provider is back, the job waits again with its tries at 0
mailProvider.isUp = true; // hide
await delayedJobs.reschedule(id, { delayMs: 10 * HOUR });
await delayedJobs.runDue(later(11 * HOUR));
await app.stop(); // hide`,
      },
      {
        id: 'delayed-lost',
        title: 'The invoice PDF that killed its pod',
        intro: `The month-end statement of a big fleet partner is a PDF of thousands of rides, and building it ran the pod out of memory. The pod died in the middle of the try, so nothing was written about how it ended; the job was claimed again when its claim ran out, killed the next pod, and so on through the night. A claim now counts its try before the job runs, so the three tries are spent by the three kills, and the next claim parks the job instead of running it a fourth time. The three killed pods are claims made by hand here (hidden). ${ROUNDS}`,
        kind: 'run',
        logs: false,
        code: `// src/billing/partner-statement.job.ts
import { defineNamespace, Fqn } from '@leyyo/core';
import { BaseDelayedJob, DelayedJob, delayedJobs, type DelayedJobContext } from '@leyyo/delayed';
import { memoryDelayedStore } from '@leyyo/delayed/testing'; // hide
${HARNESS}

const FQN = defineNamespace('velo.billing');
${clockOf()}

@Fqn(FQN)
@DelayedJob({ maxAttempts: 3 })
class PartnerStatementJob extends BaseDelayedJob<{ partnerId: string; month: string }> {
  override async run(ctx: DelayedJobContext<{ partnerId: string; month: string }>): Promise<void> {
    out('building', ctx.data); // never reached: each try ended its process
  }
}

// main.ts: DelayedRecords.create().configure({ store: 'main' }).attach()
// hide-start
const store = memoryDelayedStore();
const app = await testKit.app({ classes: [], setup: () => { delayedJobs.attach('main', store); } });
// hide-end
const { id } = await delayedJobs.schedule(PartnerStatementJob, { delayMs: 0, data: { partnerId: 'p-7', month: '2026-11' } });

// hide-start
for (const pod of [1, 2, 3]) await store.claimDue({ now: later(pod * HOUR), limit: 1, owner: \`pod-\${pod}\`, until: later(pod * HOUR + 60_000) });
// hide-end
// The night: three pods claimed it and were killed while it ran
const round = await delayedJobs.runDue(later(4 * HOUR));
out('round', round);
const parked = await delayedJobs.find(id);
out('parked', { attempt: parked?.attempt, lastError: parked?.lastError?.name }); // its message names the job's id
await app.stop(); // hide`,
      },
      {
        id: 'delayed-final',
        title: 'Dunning letters: a missing address, a busy printer',
        intro: `Four letters go to the print service at once. Two invoices have no postal address (422): another try will not find one, so those are parked at once although five tries are allowed. The busy printer (429) and the letter whose invoice another pod changed at the same moment (409) wait for another try. ${ROUNDS}`,
        kind: 'run',
        logs: false,
        code: `// src/billing/dunning-letter.job.ts
import { ConflictError, defineNamespace, Fqn, TooManyRequestsError, UnprocessableContentError } from '@leyyo/core';
import { BaseDelayedJob, DelayedJob, delayedJobs, type DelayedJobContext } from '@leyyo/delayed';
${HARNESS}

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
    // what the print service answers for the others today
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

// src/admin/parked-jobs.controller.ts: what a developer looks at
const parked = await delayedJobs.listParked({ limit: 20 });
out('pagination', parked.pagination);
const byKey = parked.items.map((job) => ({ key: job.key, attempt: job.attempt, lastError: job.lastError })).sort((a, b) => String(a.key).localeCompare(String(b.key))); // both parked in the same millisecond: by invoice
out('parked', byKey);
await app.stop(); // hide`,
      },
    ],
    nest: "BullMQ’s `attempts` and `backoff: { type: 'exponential' }` on the job, `UnrecoverableError` to fail a job at once, and its failed set (`queue.getFailed(start, end)`) for what is left; `@nestjs/schedule` timeouts are not retried at all.",
  },
  {
    id: 'settings',
    level: 'scale',
    principles: ['12f-3'],
    label: 'The runner, its settings and metrics',
    summary:
      'Where does a job run? In whichever pod claims it: every pod runs a runner, started by `DelayedHost` when the application is ready and stopped when it drains: the drain waits at most 5 seconds for the running jobs, after their signals were aborted. Without a store and without a job class it starts nothing; a job class without a store runs on a memory `main` (the stores section below). Each round runs at most `batchSize` due jobs (`runAt` passed, not claimed, not parked), the oldest first, at most `concurrency` of them at a time; it claims only as many as it has free workers and claims again as they free up, so a claimed job starts at once and never waits in line while its claim runs out (a round used to claim the whole batch, and past a few seconds a job the claims of the last ones ran out and another pod took them too); after a full batch the next round starts at once, else after `intervalMs`. Five pods share the due jobs this way: a pod claims a job before it runs it, so one pod runs it. The precision is the interval, a second by default; below a second, use a queue. `delayedJobs.runDue(at?)` runs one round by hand and answers a `DueRound`, the count by outcome: in tests, with `at` hours ahead. A platform that keeps no process running calls `tick` instead (next section). The settings are `DelayedSettings`, `{ "leyyo.delayed.DelayedSettings": { ... } }`, changeable while it runs: `isTimed` (`true`: the runner keeps a timer of its own; read when it starts), `intervalMs` (1000), `batchSize` (100), `concurrency` (10), `leaseMs` (60000), `maxAttempts` (10), `retryMs` (1000). `delayedMetrics` counts `delayed_jobs_total` by `job` and `outcome` and measures `delayed_jobs_lag_seconds` by `job` (now minus `runAt` when a try starts), once a metrics package is plugged into the core.',
    examples: [
      {
        id: 'delayed-batch',
        title: 'A smaller batch while the database is migrated',
        intro: `Ops lowered the batch size to two while the database was being migrated, without a deploy: the settings change while the service runs. Three battery rechecks were due; a round took two, and the next round the third. ${ROUNDS}`,
        kind: 'run',
        logs: false,
        code: `// src/fleet/battery-recheck.job.ts
import { defineNamespace, Fqn } from '@leyyo/core';
import { BaseDelayedJob, DelayedJob, delayedJobs, type DelayedJobContext } from '@leyyo/delayed';
${HARNESS}

const FQN = defineNamespace('velo.fleet');
${clockOf()}

const checked: string[] = []; // the bikes the job looked at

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
// the oldest first
out('checked', checked);
await app.stop(); // hide`,
      },
      {
        id: 'delayed-main',
        title: 'Where it goes in main.ts',
        intro: 'The store is attached once; the host joins the lifecycle on its own, in every pod.',
        kind: 'code',
        code: `// main.ts
import { delayedJobs } from '@leyyo/delayed';
import { DelayedRecords } from '@leyyo/delayed-records';

DelayedRecords.create().configure({ store: 'main' }).attach(); // the record store the repositories already use
delayedJobs.hook({ finished: (e) => audit.write(e) }); // every try: ran, skipped (with its reason), failed, parked, cancelled

// settings: changeable while it runs
{ "leyyo.delayed.DelayedSettings": { "batchSize": 50, "concurrency": 4, "leaseMs": 120000 } }`,
      },
    ],
    nest: 'A BullMQ worker’s `concurrency` and `limiter`, its `stalledInterval` and lock duration; `@nestjs/schedule` has no settings for timeouts.',
  },
  {
    id: 'tick',
    level: 'scale',
    principles: ['12f-9'],
    label: 'Without a long-running process',
    summary:
      'A function or an edge isolate keeps no process between calls, so a timer of the runner would die with the call. There, set `isTimed` of `DelayedSettings` to `false`: the runner still opens its store (and makes its schema, below) when the application starts, but keeps no timer. The platform’s scheduled trigger (a Workers `scheduled` handler, the entry of a Kubernetes CronJob) calls only `scheduledRounds.run({ at, cron, deadline, waitUntil })` of `@leyyo/core` (the scheduled entry point page), which runs the rounds of every package: `DelayedHost` adds the round `leyyo.delayed` at bootstrap and removes it at shutdown, and the round runs `delayedJobs.tick({ deadline })`. It acts only with `isTimed: false`, and only from the start of the runner until its drain; with `true`, the default, the runner’s own timer runs the rounds and the round does nothing. The claims use the time the round runs, not the planned time of the tick, so a job that came due between the two runs now. `tick` runs rounds, as the timer would, until one finds less than a batch (`batchSize`) or `deadline` has passed, and answers what they did, summed into one `DueRound`. A deadline that has passed keeps a round from claiming and starting jobs, and a job that started finishes and counts: give a deadline that leaves a round’s time before the trigger’s own limit (25 seconds of a 30-second function, say). The jobs that come due after it, and those left by a deadline, wait for the next trigger, so the trigger’s period is the precision, often a minute; below that, use a queue. `at` is the time the rounds claim at, now by default; a test gives it hours ahead, as with `runDue`. A test calls `tick` itself, as below; `runDue` stays the single round of a test.',
    examples: [
      {
        id: 'delayed-tick',
        title: 'Hold expiries on a platform that keeps no process',
        intro: `Velo’s partner kiosks run on functions, which live only while a call runs. A round takes two jobs. The first cron call runs rounds until one finds less than two; the second, whose deadline has passed, runs none and leaves them to the third. The jobs wait in the memory store here (hidden).`,
        kind: 'run',
        logs: false,
        code: `// src/kiosk/hold-expiry.job.ts
import { defineNamespace, Fqn } from '@leyyo/core';
import { BaseDelayedJob, DelayedJob, delayedJobs } from '@leyyo/delayed';
${HARNESS}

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
const lateTrigger = await delayedJobs.tick({ at: later(2 * HOUR), deadline: new Date(0) }); // its time is already up
out('lateTrigger', lateTrigger);
const nextTrigger = await delayedJobs.tick({ at: later(2 * HOUR) });
out('nextTrigger', nextTrigger);
await app.stop(); // hide`,
      },
      {
        id: 'delayed-function',
        title: 'The cron entry of a Worker',
        intro:
          'The settings turn the timer off; the Worker’s cron trigger calls `scheduled`, which starts the application on its first call and hands the tick to `scheduledRounds.run`, where the round of `@leyyo/delayed` runs the due jobs.',
        source: 'delayed-mono workspaces/base/README.md "A platform cron"',
        kind: 'code',
        code: `// settings
{ "leyyo.delayed.DelayedSettings": { "isTimed": false } }

// src/worker.ts: wrangler.toml's [triggers] crons = ["* * * * *"], 30 seconds to run
import { config, lifecycle, scheduledRounds } from '@leyyo/core';

export default {
  async scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext) {
    if (!config.isLoaded) {
      config.load({ env });
    }
    await lifecycle.startOnce(); // every call waits for the one start
    await scheduledRounds.run({
      at: new Date(controller.scheduledTime),
      cron: controller.cron,
      deadline: new Date(Date.now() + 25_000), // leave a round's time before the limit
      waitUntil: ctx.waitUntil.bind(ctx),
    });
  },
};`,
        result:
          'Each tick runs rounds of due jobs for at most about 25 seconds, next to the rounds of the other packages, and returns; a job comes due at most a minute before a tick runs it.',
      },
    ],
    nest: 'Nothing for functions: `@nestjs/schedule` needs a running process, and a BullMQ worker a long-lived connection to Redis; the platform’s cron calls a handler written by hand.',
  },
  {
    id: 'stores',
    level: 'scale',
    principles: ['solid-d'],
    label: 'The stores: memory or records',
    summary:
      "The jobs wait in the store `main` (`delayedJobs.getStore()`; `findStore()` answers `undefined` where none is attached), and two stores come with the packages. The memory store, `delayedJobs.attachMemory()`, keeps the jobs of one process and loses them on restart, so it is for tests only: without an attached `main` one is made when the jobs first need it, in `development` and `test` with the developer warning `leyyo.delayed.memory`, elsewhere refused (`leyyo.delayed.memory-refused`) unless a reason is given (`delayedJobs.attachMemory('main', { memory: { reason } })` or `DELAYED_MEMORY_REASON`). The store of an application is `DelayedRecords.create().configure({ store: 'main' }).attach()` of `@leyyo/delayed-records`, which hands its store to `delayedJobs.attach(name, store)`, what the setups call and what attaches a store of your own: it keeps the jobs as system records of `@leyyo/record` on the record store the repositories already use, so delayed jobs run on every database the record stores run on (PostgreSQL, MySQL, SQL Server, Oracle, MongoDB, Couchbase, Cosmos DB, Firestore, DynamoDB) without a driver of their own. It replaced `@leyyo/delayed-sql` and `@leyyo/delayed-document` on 2026-12-02, which are gone; moving from them is a section below. There is no Redis store, on purpose: a lost job is a job that never runs, and a lost tie is a job that runs although its record is gone, so the jobs live in a database that keeps its data. Pods that run rounds at once never take the same job: the due jobs are claimed with `claimDue` of the record layer, `FOR UPDATE SKIP LOCKED` on PostgreSQL and MySQL, `READPAST` on SQL Server, else a loop by revision, and a job whose pod died is taken again when its claim ends. The claim writes the runner’s token and the end of the claim; the try is counted by a second write, at the revision the claim returned, before any job of the round runs, so a pod that dies between the two writes leaves the try uncounted but never ran the job either. Every other change (a new time, a cancel, a retry, a park, the removal after a run) is a write or a remove at the revision read; a change that lost a race reads again, five times in all, then fails with the `ConflictError` of the last one. Why the claim is not a lock of `@leyyo/lock`: claiming a job, counting its try, holding it and writing how it ended are writes of the job’s own record, fenced by the claim’s token. A lock would be a second record per job, so a claim would need two writes that can part (a lock without its job, a job claimed without a lock), and its fence would guard nothing the token does not guard already.",
    examples: [
      {
        id: 'delayed-records-jobs',
        title: 'The DBA asks what this new table is',
        intro:
          'One record per waiting job in `leyyo_delayed_jobs`, in the database the service already has; a record goes when its job ran. PostgreSQL in the app, the memory record store here (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/billing/late-fee.job.ts
import { defineNamespace, Fqn } from '@leyyo/core';
import { BaseDelayedJob, DelayedJob, delayedJobs } from '@leyyo/delayed';
import { DelayedRecords } from '@leyyo/delayed-records';
import type { RecordsDelayedStore } from '@leyyo/delayed-records';
import { RecordStoreHost } from '@leyyo/record'; // hide
import { MemoryRecordStore } from '@leyyo/record/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const FQN = defineNamespace('velo.billing');
${clockOf()}

@Fqn(FQN)
@DelayedJob()
class LateFeeJob extends BaseDelayedJob<{ invoiceId: string; feeEur: number }> {
  override async run(): Promise<void> {}
}

// main.ts: PostgresRecordStore.create().database('main').attach(); the record store of the repositories
const store = DelayedRecords.create().configure({ store: 'main' }).attach() as RecordsDelayedStore; // main.ts
// hide-start
const app = await testKit.app({
  classes: [RecordStoreHost],
  setup: () => {
    MemoryRecordStore.create('main').attach();
  },
});
await store.applySchema();
// hide-end
await delayedJobs.schedule(LateFeeJob, { delayMs: HOUR, data: { invoiceId: 'inv-1042', feeEur: 5 }, key: 'fee:inv-1042' });
await delayedJobs.schedule(LateFeeJob, { delayMs: 3 * HOUR, data: { invoiceId: 'inv-1043', feeEur: 5 }, key: 'fee:inv-1043' });

// what the DBA selects from leyyo_delayed_jobs
const rows = async () =>
  (await store.jobs.collection.find({ isConsistent: true }))
    .map((r) => r.value)
    .sort((a, b) => String(a['key']).localeCompare(String(b['key'])))
    .map((job) => ({ job: job['job'], key: job['key'], data: job['data'], state: job['state'], attempt: job['attempt'] }));
out('before', await rows());

await delayedJobs.runDue(later(2 * HOUR)); // two hours later, the first fee was charged
out('after', await rows());
await app.stop(); // hide`,
      },
    ],
    nest: 'BullMQ keeps delayed jobs in Redis only, which must then be kept like a database; `@nestjs/schedule` keeps nothing.',
  },
  {
    id: 'store-records',
    level: 'scale',
    principles: ['solid-d', 'fail-fast'],
    label: 'The records store: what to attach',
    summary:
      "`DelayedRecords.create().configure({ store, clockRefreshMs, shouldCreateCollections }).attach()` (`DelayedRecordsOptions`) takes the record store by its name, never a driver, and attaches the store `main` of `delayedJobs` itself, answering it: the application attaches the record store as it does for its repositories (`PostgresRecordStore.create().database('main').attach()`, a MongoDB or a Couchbase one alike), and the jobs follow. The service installs `@leyyo/delayed-records` next to `@leyyo/delayed`, `@leyyo/entity` and `@leyyo/record`, and `main.ts` calls `DelayedRecords.create().configure({ store: 'main' }).attach()` once. The store’s `name`, in the logs, is `records:{store}`. `open()`, which the runner calls when the application starts, finds the record store and checks that it has a clock and `claimDue`, as every record store but ClickHouse has: a record store that is not attached stops the start with `leyyo.record.store.not-found`, one without the clock or the claim with `leyyo.record.store.no-capability`. These are the developer errors of `@leyyo/entity`; the store has none of its own. `jobs` and `refs` of the store (`RecordsDelayedStore`) are its two collections (`RecordCollection`), for a script that reads them. Why on the record layer rather than SQL and document code of its own, as before: one claim, one clock and one write order on every database, the same ones the scheduler, the webhooks and the locks use, and one package to keep instead of two with eight SQL dialects and a CAS loop between them. The package is experimental (2.0.0): no stability promise yet.",
    examples: [
      {
        id: 'delayed-records-not-found',
        title: 'A store named after the wrong database stops the start',
        intro:
          'The dunning service attaches its record store as `main`, and a developer wrote the store of the delayed jobs for `dunning`, the name of the database. The opening stops at once with a key that says what is missing, instead of a first reminder that fails three days later.',
        kind: 'run',
        logs: false,
        code: `// src/main.ts
import type { DeveloperError } from '@leyyo/core';
import { config, envSource } from '@leyyo/core'; // hide
import { delayedJobs } from '@leyyo/delayed'; // hide
import { DelayedRecords } from '@leyyo/delayed-records';
import { recordStores } from '@leyyo/record'; // hide
import { MemoryRecordStore } from '@leyyo/record/testing'; // hide

if (!config.isLoaded) config.load({ sources: [envSource({ env: {} })] }); // hide
await MemoryRecordStore.create('main').attach().connect(); // hide
try {
  await DelayedRecords.create().configure({ store: 'dunning' }).attach().open(); // what the runner does when the application starts
} catch (e) {
  out('error', (e as DeveloperError).code);
}
delayedJobs.$testReset(); // hide
recordStores.$testReset(); // hide`,
      },
    ],
    nest: 'A jobs table and its locking per database the service may run on, each written by hand; or a Redis kept for BullMQ.',
  },
  {
    id: 'store-tables',
    level: 'scale',
    principles: ['single-source'],
    label: 'Collections and their fields',
    summary:
      'Two collections in the namespace `delayed` of the record layer, named with the prefix `RECORD_TABLE_PREFIX` of `@leyyo/record` (`leyyo_` by default): tables on a SQL database, collections on a document one. `leyyo_delayed_jobs` keeps a job under its id: the `DelayedJobRecord` in JSON with its times as ISO strings, plus the fields the queries read. `state` is `waiting` or `parked`; `dueAt` is its `runAt` in milliseconds and is there only while the job waits, so a parked job is never claimed and the claim needs no other condition; `parkedMs` is there only while it is parked; `claimUntil` is the end of its claim in milliseconds, and `claimedBy` the claim’s token. Its indexes are `due` (dueAt) for the claims and `parked` (state, parkedMs, id) for `listParked`. `leyyo_delayed_job_refs` keeps the references of the records a job is tied to (the jobs of a removed record, below): one record `{ ref, jobId }` per pair, under a SHA-256 of the two, with the indexes `ref` (ref, jobId) and `job` (jobId). Why a collection of their own and not a list field of the job: the record layer indexes no list field on every database. The references are written after the job and removed after it, not in one write with it: a reference left behind by a pod that died finds a job that is gone, so its cancel finds nothing, and a missing one leaves the job to be skipped at its time, which a tied job does anyway. The tenant of a job rides in its `data` (the tenant of a job, below), so no field is added for it. `listParked` and the jobs of a reference read the record store’s collection on these indexes, a page at a time, since the record layer’s `find` takes no offset and gives no count. `leyyo run core.schema` makes the two tables in the deploy, and a start in development or test makes them itself (the schema, below); in staging and production a collection whose table or one of whose indexes is missing stops the start with `leyyo.record.missing-collection` (the system records of the entity page). The tables of the old stores were unprefixed (`delayed_jobs`, `delayed_job_refs`), so the new ones never meet them.',
    examples: [],
    nest: 'A table designed per project, with its own columns for the state, the lock and the next try.',
  },
  {
    id: 'schema',
    level: 'scale',
    principles: ['12f-12', '12f-10'],
    label: 'The schema: one deploy step',
    summary:
      'The two collections of the records store and their indexes are the schema step `delayed` of `@leyyo/core` (`schemaSteps`), next to the steps of the other packages that keep data (`entity`, ...). The record layer adds a step of its own for the same two collections, `records.delayed.main` (the namespace and the record store), as it does for every record collection (the system records of the entity page); `leyyo run core.schema` runs both, and the second finds everything made.\n\n**Two ways to make it.** It is made in one of two ways, as the record stores’ schema is. At the start: before the runner opens its store it makes them, when `schemaSteps.isOnStart` says so: `DELAYED_SCHEMA_ON_START` (`DelayedSchemaConfig`) for delayed jobs alone, else `SCHEMA_ON_START` of the core for every package, else on when `DEPLOY_ENV` is `development` or `test` and off in `staging` and `production`, so a developer never makes them by hand. As a deploy step: in staging and production a Kubernetes Job or an init container runs `leyyo run core.schema` (`--dry-run` prints the plan, `--step records.delayed.main` only this step) before the new version starts, with a database user allowed to change the schema. Why not at start in production: the application’s own database user should not be allowed to change the schema, and ten pods starting at once would all try to make the same tables.\n\n**The check when a version starts.** The step must have run before the new version starts: `open` of the records store starts its two collections, and the record layer checks there that each table and its indexes exist, so a version started without them stops its start with `leyyo.record.missing-collection`, naming the table and the missing indexes (the system records of the entity page), instead of starting and meeting the database’s own error at its first schedule. Couchbase, Cosmos DB, DynamoDB and Firestore have no such check yet: there the first schedule still meets the missing collection. Where pods do make them together, the store holds: on PostgreSQL the second `CREATE TABLE IF NOT EXISTS` may fail on the catalog while the first runs, so a failed creation runs again, three times in all, and finds what the other pod made. The dry run prints `delayed --dry-run: nothing changed` and the lines of the plan; the run prints `delayed: ensured` once the collections and their indexes exist.\n\n**The start setting.** A small service that makes its collections at start everywhere sets `DELAYED_SCHEMA_ON_START=true`. `true` makes it at start anywhere. `false` keeps a start from making it anywhere, in development too: neither the runner’s step nor `open` of the records store makes the two collections (the store hands the key to the record layer), so a developer who tries the deploy step on a laptop sets it, runs `leyyo run core.schema`, and a start before the step stops with `leyyo.record.missing-collection`. A run of `leyyo run` never makes it at start. Making it again leaves what exists, on any number of pods.\n\n**The schema of a store.** A store has it as `planSchema()` (one line per collection with its indexes) and `applySchema()` (`ensure()` of the record layer); `delayedJobs.planSchema()` and `delayedJobs.applySchema()` call those of the attached store, and a store without a schema of its own (the memory store) has neither, so nothing is made and no config is read. `DelayedRecords.create().configure({ shouldCreateCollections: true }).attach()` still makes it whenever the store opens, before that check, whatever the environment: for a test or a small service only.',
    examples: [
      {
        id: 'delayed-schema-step',
        title: 'The deploy step, before the new version starts',
        intro:
          'What `leyyo run core.schema --step records.delayed.main` runs in the deploy Job: the plan, which `--dry-run` prints for review, then the step, which a second deploy can run again without harm. The same plan makes tables on PostgreSQL and collections on MongoDB; the memory record store here (hidden).',
        kind: 'run',
        logs: false,
        code: `// what leyyo run core.schema --step records.delayed.main does
import { schemaSteps } from '@leyyo/core';
import { delayedJobs } from '@leyyo/delayed';
import { DelayedRecords } from '@leyyo/delayed-records';
import { RecordStoreHost } from '@leyyo/record'; // hide
import { MemoryRecordStore } from '@leyyo/record/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

// hide-start
const app = await testKit.app({
  classes: [RecordStoreHost],
  config: { DEPLOY_ENV: 'production', DI_RECORDS_MISSING_REASON: 'an example without a build' },
  setup: () => {
    MemoryRecordStore.create('main').attach();
    DelayedRecords.create().configure({ store: 'main' }).attach();
  },
});
// hide-end

const step = schemaSteps.list().find((s) => s.name === 'records.delayed.main');
out('plan', await step?.plan());

await step?.apply();
await step?.apply(); // a second deploy changes nothing
await app.stop(); // hide`,
      },
    ],
    nest: 'TypeORM’s `synchronize` or its migrations, run by hand or at start; BullMQ needs no schema, its Redis keys are made as it writes.',
  },
  {
    id: 'store-clock',
    level: 'scale',
    principles: ['timeouts'],
    label: 'The store’s clock',
    summary:
      'A delayed job is all about time, and the pods’ clocks differ. So the records store gives one clock, and `delayedJobs` takes its times from it. `now()` of the store is `now()` of the record layer, the database’s own time, the same clock the scheduler, the webhooks and the locks use; `DelayedStore.now?()` is in the contract since `@leyyo/delayed` 0.1.12. From it come the time of a round and of its claims, the end of a claim, the `runAt` of a `delayMs` in `schedule` and `reschedule`, and the time that tells whether a job is running when it is cancelled or moved. A pod whose clock runs behind does not leave a due job waiting; one that runs ahead neither runs a job early nor takes a claim that still holds; and a `delayMs` counts from the database’s time, whichever pod scheduled it. The store reads that clock at most every `clockRefreshMs` (10 s; `0` reads it every time) and uses the offset between. A `runAt` is a moment the caller names and is kept as given, and a time handed to `runDue(at)` is used as it is. A store without `now` (the memory store, a store of your own written before 0.1.12) keeps the process clock, and its pods’ clocks must be kept in sync (NTP).',
    examples: [
      {
        id: 'delayed-clock',
        title: 'A pod whose clock is ten minutes behind',
        intro:
          'The kiosk service runs on one pod, and its node came back from maintenance with its clock ten minutes behind: holds ended ten minutes late, while riders stood at bikes that should have been free. Now the round asks the database what time it is. The memory record store stands for PostgreSQL here, with a clock ten minutes ahead of this process (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/kiosk/hold-release.job.ts
import { defineNamespace, Fqn } from '@leyyo/core';
import { BaseDelayedJob, DelayedJob, delayedJobs, type DelayedJobContext } from '@leyyo/delayed';
import { DelayedRecords } from '@leyyo/delayed-records';
import { RecordStoreHost } from '@leyyo/record'; // hide
import { MemoryRecordStore } from '@leyyo/record/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const FQN = defineNamespace('velo.kiosk');
const MINUTE = 60 * 1000;

@Fqn(FQN)
@DelayedJob()
class HoldReleaseJob extends BaseDelayedJob<{ bike: string }> {
  override async run(ctx: DelayedJobContext<{ bike: string }>): Promise<void> {
    out('released', ctx.data.bike);
  }
}

// hide-start
const store = DelayedRecords.create().configure({ store: 'main', clockRefreshMs: 0 }).attach();
const app = await testKit.app({
  classes: [RecordStoreHost],
  setup: () => {
    MemoryRecordStore.create('main').clock(() => Date.now() + 10 * MINUTE).attach();
  },
});
await store.applySchema();
// hide-end
// The hold ends in five minutes by this pod's clock; by the database's it ended five minutes ago
const inFiveMinutes = new Date(Date.now() + 5 * MINUTE).toISOString();
await delayedJobs.schedule(HoldReleaseJob, { runAt: inFiveMinutes, data: { bike: 'b-17' } });
// A wait counts from the database's time
const hold = await delayedJobs.schedule(HoldReleaseJob, { delayMs: 30 * MINUTE, data: { bike: 'b-21' } });
out('minutesAheadOfThisPod', Math.round((Date.parse(hold.runAt) - Date.now()) / MINUTE));

const round = await delayedJobs.runDue(); // the runner's round, at the store's time
out('round', round);
await app.stop(); // hide`,
      },
    ],
    nest: 'Each BullMQ worker compares times with the clock of its Redis; a jobs table written by hand compares with whichever pod runs the query.',
  },
  {
    id: 'store-moving',
    level: 'scale',
    principles: ['fail-fast'],
    label: 'Moving from 0.x',
    summary:
      "`@leyyo/delayed-sql` and `@leyyo/delayed-document` are gone, and their jobs are not carried over by themselves: the records store never reads, renames or drops the old tables (`delayed_jobs` and `delayed_job_refs` of the SQL store, the collection `delayed_jobs` of the document store). Without a copy the old jobs simply never run, and nothing fails, so nothing warns either: a reminder scheduled last week for next month is lost in silence unless it is moved. A service with no waiting or parked jobs needs no step. A service that has them moves them once, in four steps. Stop the runners of the old version (scale the service to zero, or deploy with `isTimed: false` of `DelayedSettings` and no tick), so no claim is in flight. Make the new collections (`leyyo run core.schema`). Copy the jobs with a script: every old row becomes a `DelayedJobRecord` without its claim (`claimedBy`, `claimedUntil`) and is added with `store.add(record, 'keep', now)`, which keeps its id, so a keyed job keeps its identity and a second run of the script adds nothing twice. Start the new version, and drop the old tables by hand once the copy is checked. A document of the old document store is already a `DelayedJobRecord`, with `availableAt` to drop besides the claim. On MySQL, SQL Server, Oracle and TiDB the old times are milliseconds since the epoch, and the JSON columns of SQLite, SQL Server and Spanner are text to parse.",
    examples: [
      {
        id: 'delayed-moving',
        title: 'The copy script, run once between the two versions',
        intro:
          'Velo’s billing service had some thousand reminders waiting in `delayed_jobs` on PostgreSQL the day it moved. The script reads the old rows with the driver the service has and adds each job to the new store under its old id.',
        source: 'delayed-mono workspaces/records/README.md "Moving from 0.x"',
        kind: 'code',
        code: `// scripts/move-delayed-jobs.ts: the runners of the old version are stopped, core.schema has run
import { DelayedRecords } from '@leyyo/delayed-records';

const store = DelayedRecords.create().configure({ store: 'main' }).attach();
await store.open();
const now = await store.now();
// sql.query: the driver the service has, giving rows as objects
for (const row of await sql.query('SELECT * FROM delayed_jobs')) {
  const refs = await sql.query('SELECT ref FROM delayed_job_refs WHERE job_id = $1', [row.id]);
  await store.add(
    {
      id: row.id,
      job: row.job,
      ...(row.job_key === null ? {} : { key: row.job_key }),
      ...(refs.length === 0 ? {} : { refs: refs.map((r) => r.ref) }),
      data: row.data,
      runAt: new Date(row.run_at).toISOString(),
      createdAt: new Date(row.created_at).toISOString(),
      attempt: row.attempt,
      ...(row.parked_at === null ? {} : { parkedAt: new Date(row.parked_at).toISOString() }),
      ...(row.last_error === null ? {} : { lastError: row.last_error }),
    },
    'keep', // the id is kept: a second run adds nothing twice
    now,
  );
}`,
        result:
          'Every waiting and parked job is in `leyyo_delayed_jobs` under its old id, with its tries and its last error; the old tables are untouched and are dropped by hand once the copy is checked.',
      },
    ],
    nest: 'BullMQ jobs move between Redis instances with a script of your own too; nothing carries them over.',
  },
  {
    id: 'records',
    level: 'scale',
    principles: ['single-source'],
    label: 'Jobs tied to records',
    summary:
      'A reminder about an invoice should not go out when the invoice is gone, in the trash or paid. `@leyyo/delayed-entity` writes that check for jobs about records of `@leyyo/entity`: a job extends `EntityDelayedJob<D>` instead of `BaseDelayedJob`, and its data (`TiedJobData`) names its records in `records`, each made by `recordTies.of(Entity, id, options?)` (`RecordTie`): the entity’s FQN, the id, and what the job expects (`TieOptions`, `TieExpectation`): `isolation` (the isolation values of an isolated entity), `revision` (any later write skips the job) or a `field` (a dotted path) with the `values` it may have (one without the other is `leyyo.delayed.entity.invalid-tie`). Right before the job runs, its `findSkipReason` reads each record from its store, past the cache (`Repo.stateIn`, `Repo.readIn`), since a cached copy may be the one from before the change, and skips the job for good with a `RecordSkipReason`: `record-removed` (removed for good), `record-trashed` (in the trash), `record-changed` (written since the `revision`), `record-moved-on` (the field left its `values`). `skipWhen` (`SkipWhen`) says when: `any` (the default) at the first record that is not as expected, `all` only when none is (`records-gone`). A job without records runs. The skip is final, and so is the trash: `@leyyo/entity` restores no record, and its purge removes a trashed one for good minutes later (`trashRetentionMs`, 5 minutes by default). A job with checks of its own overrides `findSkipReason` and calls `super.findSkipReason(ctx)` first. `recordTies.of` takes the entity by its class or by its FQN. Why the job is not an entity with relations, as first designed: the check gives the same results with no reverse index, no worker and no store of its own, works on any store of `@leyyo/delayed`, and also sees a record that is live but moved on, which relations cannot; the cost is that a job of a deleted record waits until its time and is skipped then (or is cancelled at once, next section). A record of another service is read through the entity’s remote, registered once with `lookupSources.remote(entity, remote)` of `@leyyo/entity` (the `@Remote` of the service that owns it, as relations read it): as its live ref, so a `field` is a field of the ref, there is no `revision` to expect (`leyyo.delayed.entity.invalid-tie`), and a record removed or in the trash is `record-removed`, since a remote does not tell them apart. A remote that cannot be reached fails the try, which is tried again; a 4xx answer (a refused token) parks the job at once. An entity with neither a repository nor a remote in this service is `leyyo.delayed.entity.no-source` when tied, and fails the try when the job runs.',
    examples: [
      {
        id: 'delayed-records',
        title: 'Reminders and statements about invoices that moved on',
        intro: `Every invoice gets a payment reminder three days after it is sent, and some customers get a statement of two invoices. By the time they are due, one invoice was paid, one is in the trash, one was removed and one was corrected. Only the reminders and statements that still make sense go out; the hook tells the dashboard why the others did not. The invoices are on the memory record store here (hidden). ${ROUNDS}`,
        kind: 'run',
        logs: false,
        code: `// src/invoicing/payment-reminder.job.ts
import { defineNamespace, Field, Fqn } from '@leyyo/core';
import { DelayedJob, delayedJobs, type DelayedJobContext } from '@leyyo/delayed';
import { EntityDelayedJob, recordTies, type TiedJobData } from '@leyyo/delayed-entity';
import { Entity, Repo } from '@leyyo/entity';
import { MemoryRecordStore } from '@leyyo/record/testing'; // hide
${HARNESS}

const FQN = defineNamespace('velo.invoicing');
${clockOf()}
${settleOf()} // hide

@Entity(FQN)
class Invoice {
  @Field('string')
  id!: string;

  @Field('string')
  status!: string;

  @Field('leyyo.core.Integer')
  totalEur!: number;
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

@Fqn(FQN)
@DelayedJob()
class StatementJob extends EntityDelayedJob<TiedJobData> {
  override async run(): Promise<void> {}
}

const outcomes = new Map<string, string>(); // what the jobs dashboard shows
// hide-start
const app = await testKit.app({
  setup: () => {
    MemoryRecordStore.create().attach();
    delayedJobs.attachMemory('main', { memory: { reason: 'an example of the site' } });
    delayedJobs.hook({ finished: (e) => { outcomes.set(String(e.key), e.reason ?? e.outcome); } });
  },
});
// hide-end
const invoices = new InvoiceRepo();

// A reminder per invoice, each expecting something else of its invoice
const isSent = { field: 'status', values: ['sent'] }; // skip once it is paid
for (const [id, expected] of [['inv-1', isSent], ['inv-2', isSent], ['inv-3', {}], ['inv-4', {}], ['inv-5', { revision: 1 }]] as const) {
  await invoices.insert({ id, status: 'sent', totalEur: 40 });
  const records = [recordTies.of(Invoice, id, expected)];
  await delayedJobs.schedule(PaymentReminderJob, { delayMs: 3 * 24 * HOUR, data: { records }, key: id });
}

// A statement of two invoices goes out while any one of them is left
for (const ids of [['inv-1', 'inv-4'], ['inv-3', 'inv-4']]) {
  const records = ids.map((id) => recordTies.of(Invoice, id));
  await delayedJobs.schedule(StatementJob, { delayMs: 3 * 24 * HOUR, data: { records, skipWhen: 'all' }, key: \`statement:\${ids.join('+')}\` });
}

await invoices.update('inv-2', { status: 'paid' });
await invoices.trash('inv-3');
await invoices.remove('inv-4');
await invoices.update('inv-5', { totalEur: 35 }); // corrected: the reminder had the old total

await delayedJobs.runDue(later(4 * 24 * HOUR));
await settle(); // hide
out('outcomes', Object.fromEntries([...outcomes].sort()));
await app.stop(); // hide`,
      },
      {
        id: 'delayed-remote',
        title: 'A call-back about a customer of the CRM service',
        intro:
          'Billing schedules a call-back to a customer about an invoice, but the customers belong to the CRM service. By the time the call is due, the CRM closed one account and removed another; billing reads them through the CRM’s remote and calls only the active one. The remote is a fake in the same process here (hidden); the CRM entity is named by its FQN, as the CRM’s types package gives it.',
        kind: 'run',
        logs: false,
        code: `// src/billing/call-back.job.ts
import { defineNamespace, Fqn } from '@leyyo/core';
import { DelayedJob, delayedJobs } from '@leyyo/delayed';
import { EntityDelayedJob, recordTies, type TiedJobData } from '@leyyo/delayed-entity';
import { lookupSources } from '@leyyo/entity';
${HARNESS}

const FQN = defineNamespace('velo.billing');
const CUSTOMER = 'velo.crm.Customer'; // the CRM's entity, as its types package names it
${clockOf()}
${settleOf()} // hide

@Fqn(FQN)
@DelayedJob()
class CallBackJob extends EntityDelayedJob<TiedJobData> {
  override async run(): Promise<void> {}
}

const outcomes = new Map<string, string>(); // what the jobs dashboard shows
// hide-start
const app = await testKit.app({
  classes: [],
  setup: () => {
    delayedJobs.attachMemory();
    delayedJobs.hook({ finished: (e) => { outcomes.set(String(e.key), e.reason ?? e.outcome); } });
  },
});
const customers = new Map([
  ['c-1', { id: 'c-1', status: 'active' }],
  ['c-2', { id: 'c-2', status: 'active' }],
  ['c-3', { id: 'c-3', status: 'active' }],
]);
// hide-end
// main.ts: lookupSources.remote(CUSTOMER, container.get(CustomerRemote)), its @Remote of the CRM
lookupSources.remote(CUSTOMER, {
  lookupsOf: async ({ ids }) => ({ items: ids.filter((id) => customers.has(id)).map((id) => ({ id, name: id })) }),
  refsOf: async ({ ids }) => ({ items: ids.flatMap((id) => customers.get(id) ?? []) }),
});

const isActive = { field: 'status', values: ['active'] }; // a field of the CRM's ref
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
    level: 'scale',
    principles: ['single-source'],
    label: 'The jobs of a removed record, cancelled at once',
    summary:
      "A job tied to a record that was removed waits until its time and is skipped then (`record-removed`). That is enough for what the jobs do; what it costs is room: a reminder a month away keeps its row for a month. `RecordRemovedCanceller` of `@leyyo/delayed-entity` cancels such jobs as soon as the record is removed for good. A trashed record keeps its jobs until the purge removes it (`trashRetentionMs` of `@leyyo/entity`, 5 minutes by default), which cancels them like any other remove; one due before that is skipped at its time (`record-trashed`). It is optional and changes no outcome a job would have; a job that already started finishes. It hears `{entity}.record-removed` of every entity this service keeps or reads (`lookupSources`), also of those added after it started: `start()` (in `@OnReady`) needs the topics from the hub of `@leyyo/core` in mode `shared`, so one pod of the service takes each event, and `stop()` (in `@OnDrain`) drops them; `topics` lists them. A repository of `@leyyo/entity` writes `{entity}.record-removed` only when something reads it: from `start` to `stop` the canceller declares itself the reader of every followed entity that has a repository in this service, also of a repository made after `start`, so nothing is to be set for it; a canceller that is only handed to the relay and never started declares nothing, and no event is written for it. A record another service writes (tied through its `@Remote`) is out of its reach: that service declares the reader where it is set up (`entities.hook({ lifecycle: { events: ['record-removed'] } }, { models: [Invoice] })`), else its removes leave no event and the jobs wait for their time. Without a broker the outbox relay hands it the events: `EntityOutbox.create().configure({ handlers: [canceller] }).attach()` of `@leyyo/entity/outbox` (the relay is the one of `@leyyo/outbox`, started by its `OutboxHost`), as it is an `OutboxHandler`. A store that fails rejects its `handle`, so the event comes again. It finds the jobs by the references each job keeps: `refsOf(data)` of `BaseDelayedJob` gives them when the job is scheduled (none in the base; it is called on the prototype, so it reads only the data), the store keeps them with the job (`refs` of `DelayedJobRecord`), and `findByRef(ref)` of the store gives the ids of the jobs of a reference: the collection `leyyo_delayed_job_refs` of the records store, a scan in the memory store. `EntityDelayedJob` gives the references of its `records`, made by `recordTies.refOf(record)`: `{entity}|{isolation}|{id}`, the isolation values sorted by name, the same for a tie and for an event of the record: `velo.contracts.Contract||c-1` without isolation, `velo.contracts.Contract|region=eu,tenant=velo-tr|c-9` with it. `delayedJobs.cancelByRef(ref)` cancels the waiting jobs of a reference and answers how many it cancelled; a job of your own that writes `refsOf` with `recordTies.refOf` is cancelled the same way. A store without `findByRef` (one of your own that leaves it out) cancels nothing, and its jobs are skipped at their time.",
    examples: [
      {
        id: 'delayed-removed',
        title: 'A contract removed, its reminders gone the same minute',
        intro:
          'Long-term leases have a renewal reminder a month ahead and a deposit return two weeks ahead. When a lease is removed for good, its jobs go at once instead of sitting in the table for a month; a lease in the trash keeps them until the purge removes it, minutes later. The relay hands the events of the writes to the canceller here, as it does in a service without a broker; the stores are in memory (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/contracts/contract-jobs.ts
import { defineNamespace, Field, Fqn } from '@leyyo/core';
import { BaseDelayedJob, DelayedJob, delayedJobs } from '@leyyo/delayed';
import { EntityDelayedJob, RecordRemovedCanceller, recordTies, type TiedJobData } from '@leyyo/delayed-entity';
import { Entity, Repo } from '@leyyo/entity';
import { EntityOutbox } from '@leyyo/entity/outbox';
import { drainOutbox } from '@leyyo/entity/testing'; // hide
import { MemoryRecordStore } from '@leyyo/record/testing'; // hide
${HARNESS}

const FQN = defineNamespace('velo.contracts');
const CONTRACT = FQN.of('Contract');
${clockOf()}

@Entity(FQN)
class Contract {
  @Field('string')
  id!: string;

  @Field('string')
  holder!: string;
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

// A job of our own, not tied by records: refsOf says which contract it is about
@Fqn(FQN)
@DelayedJob()
class DepositReturnJob extends BaseDelayedJob<{ contractId: string }> {
  override refsOf(data: { contractId: string }): readonly string[] {
    return [recordTies.refOf({ entity: CONTRACT, id: data.contractId })];
  }
  override async run(): Promise<void> {}
}

// hide-start
const app = await testKit.app({
  setup: () => {
    MemoryRecordStore.create().attach();
    delayedJobs.attachMemory('main', { memory: { reason: 'an example of the site' } });
  },
});
// hide-end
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

const canceller = new RecordRemovedCanceller();
await canceller.start(); // @OnReady: from here on the removes of the contracts leave their event
const outbox = EntityOutbox.create().configure({ handlers: [canceller] }).attach();
await drainOutbox(outbox); // hide
await contracts.remove('c-1');
await contracts.trash('c-2');
await drainOutbox(outbox); // hide

const waiting = async () => {
  const left: string[] = [];
  for (const [key, id] of jobs) if ((await delayedJobs.find(id)) !== undefined) left.push(key);
  return left;
};
out('waiting', await waiting());

// By hand, e.g. from an admin action
const cancelled = await delayedJobs.cancelByRef(recordTies.refOf({ entity: CONTRACT, id: 'c-3' }));
out('cancelled', cancelled);
await app.stop(); // hide`,
      },
    ],
    nest: 'A listener on the delete that finds the BullMQ jobs of the record (by a `jobId` convention, or a scan of the delayed set) and removes each, written per project.',
  },
  {
    id: 'tenant',
    level: 'scale',
    principles: ['fail-fast'],
    label: 'The tenant of a job',
    summary:
      'A job runs in a round of the runner, where no call carries the tenant, so before 2026-12-02 a job ran as no tenant, or as the tenant of whatever call ran the round, unless its package put the tenant into its data itself. `delayedJobs.useIsolation(isolation)` (`DelayedIsolation`: `capture()` reads the isolation values of the active call, `runIn(values, work)` runs work in them; the same shape as `FlowIsolation` of the flow engine) makes `schedule` keep the isolation values of its call with the job and run the job’s check and its work in them, wherever and whenever a round runs it. In an application it is `entityJobIsolation` of `@leyyo/delayed-entity`, which reads them from `entityContext` (the isolation names of the repositories of the process), at startup in every pod that runs jobs. Only the isolation values are kept, never the caller’s identity: a job runs later, when the user’s rights may be gone, so it never acts as that user. `ctx.isolation` gives a job its values, and `find` and `listParked` give them as `isolation`. They ride in the data the store keeps (`{ leyyoIsolated: { isolation, data } }`), so every store keeps them with no schema change, and a job without values is stored as before. A key is one per tenant: the id of a keyed job includes the isolation values, so a tenant never keeps, replaces or cancels another tenant’s job by its key; a keyed job of a tenant scheduled before the release keeps its old id, so a schedule after it adds a second one. A job with values claimed by a pod that never called `useIsolation` is parked with a `DeveloperError` and logged, never run as no tenant; `reschedule` lets it wait again once that pod is fixed. The timeouts of the state machines and the ties to records put the tenant into their own data already and keep doing so.',
    examples: [
      {
        id: 'delayed-tenant',
        title: 'Two shops, one rental number, each reminder in its own shop',
        intro: `Velo runs a shop per country on one service, and both the Turkish and the German shop have a rental \`r-1\`. Each schedules its return reminder with the key of the rental, and a round runs them later with no call and no tenant. Each job runs in the shop that scheduled it. Here a small store of the tenant stands for \`entityContext\` (hidden), and \`main.ts\` attaches \`entityJobIsolation\`. ${ROUNDS}`,
        kind: 'run',
        logs: false,
        code: `// src/rentals/return-reminder.job.ts
import { AsyncLocalStorage } from 'node:async_hooks'; // hide
import { defineNamespace, Fqn } from '@leyyo/core';
import { BaseDelayedJob, DelayedJob, delayedJobs, type DelayedIsolation, type DelayedJobContext } from '@leyyo/delayed';
${HARNESS}

const FQN = defineNamespace('velo.rentals');
${clockOf()}
// hide-start
const tenants = new AsyncLocalStorage<Readonly<Record<string, string>>>();
const inShop = <T>(tenant: string, work: () => Promise<T>): Promise<T> => tenants.run({ tenant }, work);
const entityJobIsolation: DelayedIsolation = {
  capture: () => tenants.getStore(),
  runIn: (values, work) => tenants.run(values, work),
};
// hide-end

@Fqn(FQN)
@DelayedJob()
class ShopReturnReminderJob extends BaseDelayedJob<{ rentalId: string }> {
  override async run(ctx: DelayedJobContext<{ rentalId: string }>): Promise<void> {
    // the repositories read and write in the shop of the job
    out('reminding', { rentalId: ctx.data.rentalId, isolation: ctx.isolation });
  }
}

${appOf()}
// main.ts, in every pod that runs jobs
delayedJobs.useIsolation(entityJobIsolation); // of @leyyo/delayed-entity

// src/rentals/rental.service.ts, in a call of each shop
await inShop('velo-tr', () => delayedJobs.schedule(ShopReturnReminderJob, { delayMs: HOUR, data: { rentalId: 'r-1' }, key: 'rental:r-1' }));
const de = await inShop('velo-de', () => delayedJobs.schedule(ShopReturnReminderJob, { delayMs: HOUR, data: { rentalId: 'r-1' }, key: 'rental:r-1' }));
out('velo-de', de.outcome); // a job of its own, not the Turkish shop's

await delayedJobs.runDue(later(HOUR + 1000)); // a round, with no call and no tenant
await app.stop(); // hide`,
      },
    ],
    nest: 'A tenant id in the job’s data, and every job sets it up again by hand before it touches a repository.',
  },
  {
    id: 'messages',
    level: 'scale',
    principles: ['inversion-of-control'],
    label: 'An SMS or a mail at a time',
    summary:
      'An SMS or a mail that should go at a time (a reminder tomorrow at nine, a message about a rental that must not go once the rental is cancelled) is a delayed job written for you. `smsSchedule.send(connection, message, options)` of `@leyyo/sms/delayed` and `emailSchedule.send(connection, message, options)` of `@leyyo/email/delayed` schedule a job (`SmsSendJob`, `EmailSendJob`) that sends the message at its time through the connection of that name, with whatever driver the connection has then: the provider may change between scheduling and sending, and a provider that cannot schedule a message itself needs nothing of its own. The options (`SmsScheduleOptions`, `EmailScheduleOptions`) are those of `delayedJobs.schedule`, a `DelayedTime` (`runAt` with a zone, or `delayMs`), `key` and `onExists`, plus the `records` the message is about (`recordTies.of(...)`) and `skipWhen`; the answer is the `ScheduledJob`, whose `id` cancels or moves it with `delayedJobs`. With records the message is not sent once they are gone, in the trash or moved on, and `@leyyo/delayed-entity` is loaded only then. The job keeps the connection’s name and the message (`SmsSendData`, `EmailSendData`); a mail’s attachments are kept with it, text as it is and bytes in base64 (`StoredAttachment`), so large files make large jobs. An SMS takes its time from the options, never from `sendAt`, which asks the provider to schedule (`leyyo.sms.delayed.send-at`); an unknown connection is `leyyo.sms.not-found` or `leyyo.email.not-found`; both reject the promise of `send`. The message itself is checked when it is sent: a wrong one (the 400 of `SmsInvalidError` and `EmailInvalidError`, the 422 of a rejected message or number) parks the job at once, and an unavailable provider, a quota or a timeout is tried again. Delivery is at least once: a pod that dies right after the send sends it again. `@leyyo/delayed` and `@leyyo/delayed-entity` are optional peers of `@leyyo/sms` and `@leyyo/email`; every pod that runs delayed jobs imports the entry, so the job class is known there (a job of a class the pod does not know is parked).',
    examples: [
      {
        id: 'delayed-messages',
        title: 'The day a rental ends: an SMS and a mail at nine',
        intro:
          'Riders asked for a heads-up on the morning their rental ends. Both messages go tomorrow at nine, Istanbul time, and neither goes once the rental has ended early. The SMS and e-mail pages run the same calls on their memory connections.',
        kind: 'code',
        code: `// src/rentals/rental-end-notice.service.ts
import { delayedJobs } from '@leyyo/delayed';
import { recordTies } from '@leyyo/delayed-entity';
import { emailSchedule } from '@leyyo/email/delayed'; // in every pod that runs delayed jobs
import { smsSchedule } from '@leyyo/sms/delayed';

// Not once the rental is no longer active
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
    level: 'scale',
    label: 'Testing a job',
    summary:
      'A test schedules the job and runs a round at a time it chooses, `runDue(at)` with `at` hours ahead: nothing waits, and nothing runs unless the test asks for a round. `delayedJobs.attachMemory()` attaches the memory store, or a test leaves it out: without an attached `main` a test makes the memory one by itself. It keeps one process’s jobs and loses them on restart; it is for tests only. `memoryDelayedStore()` of `@leyyo/delayed/testing` makes one without attaching it, as the shared suite takes it. `delayedJobs.$testReset()` forgets the store, the hooks and the known jobs (the resets of `testResets` call it, so `app.stop()` of a test application and `testKit.reset()` do too). The testing entry holds only the memory store and loads no Vitest, so a script and an application’s test kit take it too, as the examples of this page do; the shared suite of the stores, which loads Vitest, is `@leyyo/delayed-testing`. Where a test should run the claim and the clock of production, give `delayedJobs` the records store on `MemoryRecordStore` of `@leyyo/record/testing`, with `shouldCreateCollections: true`: `.clock(fn)` of the memory record store moves the store’s clock by hand, and `recordStores.$testReset()` forgets the record stores between tests. The records store passes the shared suite on the memory record store and, in its own tests, on PostgreSQL, MySQL, MongoDB and Couchbase; SQL Server, Oracle, Cosmos DB, Firestore and DynamoDB are not run yet. A check (`findSkipReason`) is tested by its outcome, which the round counts and the hook hears with its reason.',
    examples: [
      {
        id: 'delayed-test',
        title: 'A test that does not wait three hours',
        intro:
          'The reminder of the first section, tested: the round runs three hours ahead, so the test passes in milliseconds.',
        kind: 'code',
        code: `// test/invoice-reminder.job.test.ts
import { afterEach, beforeEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { delayedJobs } from '@leyyo/delayed';
import { InvoiceReminderJob } from '../src/invoice-reminder.job.ts';

const HOUR = 3_600_000;
const later = (ms: number): Date => new Date(Date.now() + ms);

beforeEach(() => delayedJobs.attachMemory());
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
      {
        id: 'delayed-records-test',
        title: 'The records store in a test, on the memory record store',
        intro:
          'Velo’s billing tests check that two rounds at once never send one reminder twice, and the team wanted the claim of production in that test, not a map in memory.',
        kind: 'code',
        code: `// test/setup.ts
import { afterEach, beforeAll, beforeEach } from 'vitest';
import { config } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';
import { delayedJobs } from '@leyyo/delayed';
import { DelayedRecords } from '@leyyo/delayed-records';
import { recordStores } from '@leyyo/record';
import { MemoryRecordStore } from '@leyyo/record/testing';

beforeAll(() => {
  // the table prefix is read from the config; a test without an application loads it
  if (!config.isLoaded) config.load({ sources: [testTool.source({})] });
});
beforeEach(async () => {
  recordStores.$testReset();
  await MemoryRecordStore.create('main').attach().connect();
  DelayedRecords.create().configure({ store: 'main', shouldCreateCollections: true }).attach();
});
afterEach(() => delayedJobs.$testReset());`,
        result:
          'Every test runs on an empty record store `main`, with the claims, the revisions and the store’s clock the service has in production; `runDue(at)` still moves the time by hand.',
      },
    ],
    nest: 'Jest fake timers (`jest.advanceTimersByTime`) for `@nestjs/schedule` timeouts; BullMQ delayed jobs need a Redis in the test, or a mocked queue.',
  },
  {
    id: 'which',
    level: 'scale',
    principles: ['separation-of-concerns'],
    label: 'Delayed, scheduled or queued',
    summary:
      'Three packages run work later, each for another kind of "later". The scheduler (`@leyyo/scheduler`) runs jobs declared in code on a pattern ("every night at 02:00"), one run per time across pods, with a history of runs; it does not know records and a run is not about one of them. A queue (`@leyyo/queue`) runs work now, or after a short wait (a retry backoff, a debounce, `delayMs` of a few minutes), by workers that take messages from a broker; SQS delays at most 15 minutes and BullMQ keeps its delayed jobs in a Redis that must be kept for it. A delayed job runs once at a time hours or days away, waits in the application’s own database, can be found, moved and cancelled by its key, and can be tied to records so that it is skipped when they are gone or moved on. Why not the outbox of `@leyyo/entity` for it: the relay keeps the order of a record’s events, so an item due in three days would hold back every later event of its record, and every round of the relay would scan the waiting items. Work that repeats for one record ("every Monday for this customer") is a delayed job that schedules the next one; work that repeats for everyone stays on the scheduler. A delayed job whose work should run on the workers of a queue (their concurrency, their retries, another service) hands it to the queue from its `run`: it adds the queue job through a `@Dispatcher` of `@leyyo/queue`, with the delayed job’s id as the queue job’s `key` (`AddInput.key`). Nothing else is needed, and the delayed job is done once the queue job is added. A try that runs twice then finds the queue job of the first one, as long as that one has not finished: a queue key holds only while its job waits, is delayed, runs or waits for its next try, so a queue job that already completed is added again, and its worker is idempotent as every worker is.',
    examples: [
      {
        id: 'delayed-queue',
        title: 'The time from a delayed job, the sending from the mail workers',
        intro:
          'The mail service already has workers with their own concurrency and retries on the `mails` queue. The reminder only keeps the time; at that time it hands the mail to those workers.',
        kind: 'code',
        code: `// src/billing/invoice-reminder.job.ts
const FQN = defineNamespace('velo.billing');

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
    // the delayed job's id as the queue key: a second try finds the queue job of the first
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
    level: 'extend',
    principles: ['separation-of-concerns'],
    label: 'Timed moves of a state machine',
    summary:
      "A state machine of `@leyyo/flow-fsm` says which moves a status may make, and some moves belong to a time: a bike reserved and not picked up within two hours is free again. The machine declares it as data, `timeouts: { reserved: { after: 'PT2H', to: 'available', trigger: 'velo.rental.reservation-lapsed' } }`, and `@leyyo/flow-entity` runs it on the records of an entity with the parts of this page, so nothing is written by hand: when a record enters a state with a timeout, the bound machine schedules its job `leyyo.flow.entity.FlowTimeoutJob`, an `EntityDelayedJob`, one per record and state, keyed `flow-timeout:{machine}:{id}:{state}`, followed on an isolated entity by the record’s isolation values sorted by name (`flow-timeout:{machine}:{id}:{state}@tenant=velo`, since `@leyyo/flow-entity` 0.1.11, so two tenants holding the same id have a job each; entering the state again replaces its waiting job) and tied to the record with `recordTies.of(Entity, id, { field, values: [state] })`. The job of a state the record left is not cancelled: it skips with `record-moved-on` when due. It is scheduled before the move is written, so a move whose write fails keeps the job of the state the record is still in, and the job of the state it never reached skips the same way. A job whose record is still in its state makes the move on the revision it read, with its event and trigger in the outbox of the write. When another write lands between that read and the move, the move fails with `RevisionConflictError` (409), which `@leyyo/delayed` tries again since 0.1.3: the next try reads the record again and skips with `record-moved-on` when its state changed, or makes the move on the new revision when it did not. The application attaches a store as for any job, and every process that runs delayed jobs binds the machines. The declaration, the rules of `after`, the moves and the skips are on the state machines page (see its sections on timeouts and on timeouts on a record).",
    examples: [
      {
        id: 'delayed-timed-move',
        title: 'A reservation nobody picked up',
        intro: `A rider reserved a bike at the station and never came. Two hours later the bike is available again, and nobody wrote a job for it: the machine declares the timeout and its bound entity schedules the job. The bikes are on the memory record store here (hidden). ${ROUNDS}`,
        kind: 'run',
        logs: false,
        code: `// src/lending/lending.machine.ts
import { defineLiteral, defineNamespace, Field } from '@leyyo/core';
import { delayedJobs } from '@leyyo/delayed';
import { Entity, Repo } from '@leyyo/entity';
import { RecordStoreHost } from '@leyyo/record';
import { MemoryRecordStore } from '@leyyo/record/testing'; // hide
import { entityMachines } from '@leyyo/flow-entity';
import { stateMachines } from '@leyyo/flow-fsm';
${HARNESS}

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
  @Field('string')
  id!: string;

  @Field(FQN.of('LendState'))
  state!: LendState;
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
  timeouts: { reserved: { after: 'PT2H', to: 'available' } }, // a reservation lasts two hours
});
const bikes = entityMachines.bind(lending, { entity: LentBike, field: 'state' });

// hide-start
const app = await testKit.app({
  classes: [RecordStoreHost],
  setup: () => {
    MemoryRecordStore.create().attach();
    delayedJobs.attachMemory();
    delayedJobs.hook({ finished: (e) => { out('job', { job: e.job, key: e.key, outcome: e.outcome }); } });
  },
});
// hide-end
const repo = new LentBikeRepo();

await bikes.create({ id: 'b-17' });
await bikes.move('b-17', { to: 'reserved' }); // schedules the timeout's job

const inOneHour = await delayedJobs.runDue(later(HOUR));
out('inOneHour', inOneHour);
const inThreeHours = await delayedJobs.runDue(later(3 * HOUR));
out('inThreeHours', inThreeHours);
await settle(); // hide

const bike = await repo.get('b-17');
out('bike.state', bike.state);
await app.stop(); // hide`,
      },
    ],
    nest: 'A BullMQ delayed job added next to the status change and a check in its processor; XState’s `after` delays live in a running interpreter, so they are lost with the process.',
  },
  {
    id: 'own-store',
    level: 'extend',
    principles: ['solid-d'],
    label: 'A store of your own',
    summary:
      'A store is a `DelayedStore`: `name` (for logs), `open()` (resolves what it is plugged into, once), `add(record, policy, now)` (answers `AddOutcome`; a running job is always kept), `find`, `cancel` and `reschedule` (answer `JobChangeOutcome`; a parked job waits again with its tries at 0), `claimDue(options)` (`ClaimDueOptions`: `now`, `limit`, `owner`, `until`; the due jobs, not parked, not running, the oldest first, with the `attempt` of each raised before it is given, so a try counts before it runs; `owner` is the token of the claim), `extend(id, owner, until, now)` (only while that token holds the claim and it has not ended at `now`, else `false`), `retry` and `park` (with a `FailedTry`: the tries and the `lastError`; both free the claim), `remove` (only while the owner holds the claim) and `listParked(page)` (a `PageRequest` of `limit` and `offset`, already corrected by `delayedJobs`; it answers a `ParkedPage`: the parked jobs of the page, the latest parked first and then by id, and the `total` of all parked jobs). Four members are optional: `planSchema()` and `applySchema()`, the store’s part of the schema step `delayed` (it makes what is missing, leaves what exists, and may run again and on several pods), `findByRef(ref)`, the ids of the jobs whose `refs` hold the reference (a job that ran, was cancelled, or was replaced by one without the reference is no longer found), and `now()`, the store’s clock (since 0.1.12): a store that has it gives `delayedJobs` the time of its rounds, its claims, a `delayMs` and the check of a running job, so write it when the database has a clock of its own. A store without them has no schema step, cancels nothing by reference and runs on the clocks of the pods. A job is a `DelayedJobRecord`: `id`, `job`, `key`, `refs`, `data`, `runAt`, `createdAt`, `attempt`, `claimedBy`, `claimedUntil`, `parkedAt`, `lastError`, times as ISO 8601 in UTC. A job is running while its claim holds (`claimedUntil` after now); a claim that passed holds nothing. Every method that changes a job is atomic for it, across pods: that is the whole of "runs once across pods", so a store that cannot do it cannot be a store. `delayedStoreSuite(name, create)` of `@leyyo/delayed-testing` (it loads Vitest) holds the tests every store passes, the memory store and the records store among them: `create` gives an empty, opened store for each test.',
    examples: [
      {
        id: 'delayed-store',
        title: 'Two pods, one job, and a job of a class that is gone',
        intro:
          'What a store must get right, called by hand on the records store with the times given: only one pod gets the job, a running job is not cancelled, a pod that lost its claim cannot extend it, and a job of a class the last deploy removed is parked at once instead of being claimed again and again.',
        kind: 'run',
        logs: false,
        code: `// what the runner asks of a store
import { delayedJobs, type DelayedJobRecord } from '@leyyo/delayed';
import { DelayedRecords } from '@leyyo/delayed-records';
import { RecordStoreHost } from '@leyyo/record'; // hide
import { MemoryRecordStore } from '@leyyo/record/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const at = (time: string) => new Date(\`2026-11-26T\${time}Z\`);
const record: DelayedJobRecord = {
  id: 'j-1',
  job: 'velo.billing.RetiredReminderJob', // a class removed in the last deploy
  data: { invoiceId: 'inv-1042' },
  runAt: at('09:00:00').toISOString(),
  createdAt: at('06:00:00').toISOString(),
  attempt: 0,
};
const store = DelayedRecords.create().configure({ store: 'main', shouldCreateCollections: true }).attach();
// hide-start
const app = await testKit.app({
  classes: [RecordStoreHost],
  setup: () => {
    MemoryRecordStore.create('main').attach();
  },
});
// hide-end
await store.open();
out('add', await store.add(record, 'keep', at('06:00:00')));

const claim = (owner: string) => store.claimDue({ now: at('09:00:05'), limit: 10, owner, until: at('09:01:05') });
const claimedByPodA = await claim('pod-a');
out('claimedByPodA', claimedByPodA.map((job) => job.id));
const claimedByPodB = await claim('pod-b');
out('claimedByPodB', claimedByPodB.map((job) => job.id));

out('cancel', await store.cancel('j-1', at('09:00:30')));
out('extendedByPodB', await store.extend('j-1', 'pod-b', at('09:02:00'), at('09:00:40')));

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
        code: `// test/cassandra-store.test.ts
import { delayedStoreSuite } from '@leyyo/delayed-testing';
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

/** The exported names of the packages and the delayed entries of sms and email, for the table of the page. */
export const DELAYED_JOBS_MEMBERS: readonly { name: string; does: string }[] = [
  {
    name: 'delayedJobs',
    does: '`attach`, `attachMemory`, `getStore`, `findStore`, `hook`, `schedule`, `reschedule`, `cancel`, `cancelByRef`, `find`, `listParked`, `runDue`, `tick`, `start`, `stop`, `planSchema`, `applySchema`, `isConfigured`; its type is `DelayedJobs`',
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
  { name: 'JobChangeOutcome', does: '`done`, `running`, `missing` (`JobChangeOutcomeItems`)' },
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
    name: 'DelayedJobLostError',
    does: '`500`: kept as the `lastError` of a job parked because its tries ended without a result (the process stopped)',
  },
  {
    name: 'DelayedStore',
    does: 'the contract of a store: `open`, `add`, `find`, `cancel`, `reschedule`, `claimDue`, `extend`, `retry`, `park`, `remove`, `listParked`, and optional `planSchema`, `applySchema`, `findByRef`, `now`',
  },
  { name: 'DelayedJobRecord', does: 'a job as a store keeps it, with the `refs` of its records' },
  { name: 'DelayedJobError', does: 'the kept error of a failed try: `name`, `message`' },
  { name: 'ClaimDueOptions', does: 'what `claimDue` takes: `now`, `limit`, `owner`, `until`' },
  { name: 'FailedTry', does: 'what `retry` and `park` take: `attempt`, `lastError`' },
  { name: 'PageRequest', does: 'what `listParked` of a store takes: `limit`, `offset`' },
  { name: 'ParkedPage', does: 'what `listParked` of a store answers: `items`, `total`' },
  {
    name: 'memoryDelayedStore',
    does: '`@leyyo/delayed/testing`: makes a memory store without attaching it (`delayedJobs.attachMemory()` attaches one); for tests only; loads no Vitest',
  },
  {
    name: 'delayedStoreSuite',
    does: '`@leyyo/delayed-testing`: the tests every store passes; loads Vitest',
  },
  {
    name: 'DelayedRecords',
    does: '`@leyyo/delayed-records`: the setup of the store on the system records of a record store: `DelayedRecords.create(name?).configure(options).attach()`, with `DelayedRecordsOptions` (`store`, `clockRefreshMs`, `shouldCreateCollections`); `attach()` hands the store (a `RecordsDelayedStore`: `jobs`, `refs`, `now`, `planSchema`, `applySchema`, `findByRef`) to `delayedJobs.attach` and answers it',
  },
  {
    name: 'DELAYED_RECORDS_NAMESPACE',
    does: '`@leyyo/delayed-records`: `delayed`, the namespace of its collections in the record layer',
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
