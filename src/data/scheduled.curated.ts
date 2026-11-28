/**
 * The scheduled entry point page (`/scheduled-entry-point/`): `scheduledRounds` of `@leyyo/core`,
 * the one place a platform cron (a Cloudflare Workers `scheduled` handler, a Kubernetes CronJob,
 * Vercel Cron) hands its tick to. Each example's code is shown as it is written here and run as it
 * is by `npm run examples:generate scheduled` (`commands/examples.cjs`), each in a process of its
 * own (`isolate`), adapted from the test common-t1545 of leyyo/common-mono
 * (`workspaces/core/test/background-work.test.ts`); its outputs go into
 * `scheduled.generated.json`. The platform entries are shown as code (`kind: 'code'`): they need a
 * Worker or a cluster.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

const SOURCE =
  'common-mono workspaces/core/README.md "Scheduled entry point"; use case common-u1559';

export const SCHEDULED_SECTIONS: readonly PiiSink[] = [
  {
    id: 'why',
    level: 'build',
    label: 'Why: a tick where there are no timers',
    summary:
      'Work that runs on timers on Node.js (a scheduler’s jobs, delayed jobs, the loops and retries of `backgroundWork`) needs a tick where there are none: an edge runtime has no timers between calls, and a Kubernetes CronJob starts a process for one moment and ends it. Each platform has its own cron (a Workers `scheduled` handler, a CronJob, Vercel Cron), and each would need its own wiring in every package that plans work. `scheduledRounds` of `@leyyo/core` is the one place a platform cron hands its tick to: packages add their rounds at bootstrap, and the platform calls `run`. On Node.js a long-running pod needs none of it (below).',
    examples: [],
    nest: '`@nestjs/schedule` runs `@Cron()` on timers of the Node.js process; a platform cron calls an HTTP route of your own, or a script that starts the whole application.',
  },
  {
    id: 'add',
    level: 'build',
    label: '`scheduledRounds.add`: a round per package',
    summary:
      '`scheduledRounds.add(name, round)` adds a round, run at every tick, and returns a function that removes it. The name says whose round it is and is unique (`leyyo.scheduler`, `com.acme.reports`); a name added already, or the built-in round’s name (`leyyo.core.background-work`), is the developer error `leyyo.core.scheduled.repeated`. `scheduledRounds.names` lists the rounds in the order they were added, without the built-in one. A round is `(tick: ScheduledTick) => unknown`: it may be async, and it decides itself what a tick means for it (a round of the daily reports looks at `tick.cron`).',
    examples: [
      {
        id: 'scheduled-add',
        title: 'The rounds of the rentals service',
        intro:
          'The rentals service of Velo has two rounds: the reminders of rentals that end soon, and the daily report, which only acts on its own trigger. A round added for a test is removed again, and a package that adds the reminders a second time is stopped.',
        source: SOURCE,
        kind: 'run',
        logs: false,
        code: `import { scheduledRounds } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing'; // hide

// at bootstrap, in the packages and the application
scheduledRounds.add('velo.rentals.reminders', async (tick) => {
  // send the reminders of the rentals that end within the hour of tick.at
});
scheduledRounds.add('velo.rentals.daily-report', async (tick) => {
  if (tick.cron === '0 6 * * *') {
    // build and send the report of the day before
  }
});
const remove = scheduledRounds.add('velo.rentals.test-probe', () => undefined);
remove();
out('names', scheduledRounds.names);

// a second round of one name, and the built-in round's name
out('the same name again', testTool.codeOf(() => scheduledRounds.add('velo.rentals.reminders', () => undefined)));
out('the built-in name', testTool.codeOf(() => scheduledRounds.add('leyyo.core.background-work', () => undefined)));`,
      },
    ],
    nest: 'One `@Cron()` method per job, each on its own timer; nothing names them in one place.',
  },
  {
    id: 'run',
    level: 'build',
    label: '`run`: at, cron, deadline and waitUntil',
    summary:
      '`scheduledRounds.run({ at?, cron?, deadline?, waitUntil? })` runs a tick: every round at once, each in a `cron` context of its own (`asl.kind` is `cron`), opened with the `waitUntil` given, so what a round defers (`asl.defer`) goes to the platform. The round gets a `ScheduledTick`: `at`, the time the platform planned the tick for (now by default; a Worker passes `controller.scheduledTime`, which may be a little before the call), `cron`, the pattern of the trigger that fired when the platform gives it (a Worker with several cron triggers tells them apart by it), and `deadline`, when the platform ends the invocation when known, after which a round starts no more work. `run` resolves when every round ended and never rejects. A `run()` without options is a tick of now, without a pattern.',
    examples: [
      {
        id: 'scheduled-run',
        title: 'The five-minute trigger fires',
        intro:
          'The Worker’s trigger `*/5 * * * *` fires. The reminders round records the tick and the kind of its context and defers an audit line; the report round fails. A background-work loop is due by then.',
        source: SOURCE,
        kind: 'run',
        logs: false,
        code: `import { asl, backgroundWork, isolateBackgroundWorkHost, logger, scheduledRounds } from '@leyyo/core';
import type { ScheduledTick } from '@leyyo/core';

const lines = logger.$testCapture(); // hide

backgroundWork.use(isolateBackgroundWorkHost); // src/worker.ts, before the start
let looped = 0;
backgroundWork.every('velo.rentals.cache.refresh', 10, () => {
  looped += 1;
});

const ticks: ScheduledTick[] = [];
const kinds: (string | undefined)[] = [];
scheduledRounds.add('velo.rentals.reminders', (tick) => {
  ticks.push(tick);
  kinds.push(asl.kind);
  asl.defer(Promise.resolve('audit: reminders sent'));
});
const removeReport = scheduledRounds.add('velo.rentals.daily-report', () => {
  throw new Error('report store down');
});

// what the platform keeps alive (ctx.waitUntil)
const kept: Promise<unknown>[] = [];
const at = new Date(Date.now() + 60_000); // the time the platform planned the tick for
const report = await scheduledRounds.run({
  at,
  cron: '*/5 * * * *',
  deadline: new Date(at.getTime() + 30_000), // the platform ends the invocation then
  waitUntil: (work) => {
    kept.push(work);
  },
});
out('the tick a round got', ticks.map((t) => ({ isTheAtGiven: t.at === at, cron: t.cron, deadlineSecondsAfterAt: ((t.deadline?.getTime() ?? 0) - t.at.getTime()) / 1000 })));
out('the kind of its context', kinds);
out('works kept by the platform', kept.length);
out('the loop ran at the tick', looped);
const failed = lines.find((l) => l.message === 'scheduled round failed'); // hide
out('the failed round in the log', { level: failed?.level, logger: failed?.logger, message: failed?.message, name: failed?.fields?.['name'], isAtTheTick: failed?.fields?.['at'] === at.toISOString(), error: failed?.error?.message }); // the line, its at is the tick's
out('report', { isOk: report.isOk, rounds: report.rounds.map((r) => ({ name: r.name, isOk: r.isOk, error: r.error instanceof Error ? r.error.message : undefined })) });

// the report round removed; a tick of now, without a pattern
removeReport();
const plain = await scheduledRounds.run();
out('a plain tick', { cron: plain.tick.cron, rounds: plain.rounds.length });`,
      },
    ],
    nest: 'A platform cron calls a route of the application; what the route does, and what it waits for, is written by hand.',
  },
  {
    id: 'built-in',
    level: 'scale',
    label: 'The built-in round: the background work',
    summary:
      'Every tick also runs the built-in round `leyyo.core.background-work`, at once with the others and listed first in the report: it runs the due loops and retries of `backgroundWork` (`runDue(at)` with the tick’s `at`). On the isolate host this is how a loop runs while no call comes; on the Node.js host it finds nothing due, since the timers ran the work already. Its name cannot be added, and it is not listed in `names`; it is in every report. The work after the answer page (/work-after-the-answer/) has the hosts.',
    examples: [],
    nest: 'No counterpart: the timers of the process are the only tick.',
  },
  {
    id: 'report',
    level: 'scale',
    label: '`ScheduledReport` and a failing round',
    summary:
      '`run` resolves to a `ScheduledReport`: `tick` (the `ScheduledTick` the rounds got), `isOk` (every round ended without an error) and `rounds`, one `{ name, isOk, error?, durationMs }` per round, the built-in one first and then in the order they were added. A round that throws or rejects is logged at `error` (`scheduled round failed`, with its `name` and `at`) and reported, and the others go on: one broken package never holds back the reminders of another. A CronJob ends with exit code 1 when `isOk` is false, so the job shows as failed; a Worker logs it, and the platform shows the invocation as it ended. The example above shows the report and the log line of a failing round.',
    examples: [],
    nest: 'An exception in a `@Cron()` method is logged by the scheduler, and the other jobs run on their own timers; there is no report of a tick.',
  },
  {
    id: 'platforms',
    level: 'scale',
    principles: ['12f-12'],
    label: 'Wiring it: a Workers `scheduled` handler and a Kubernetes CronJob',
    summary:
      'A Worker’s cron triggers (`[triggers] crons` of `wrangler.toml`) call its `scheduled` handler; it starts the application as `fetch` does and hands the tick over with `controller.scheduledTime`, `controller.cron` and `ctx.waitUntil` (the first example of the edge runtimes page, /edge-runtimes/, runs both handlers). A Kubernetes CronJob runs an entry of its own in the application’s image: it loads the application’s classes and packages without listening, starts the lifecycle, runs one tick, stops, and exits with 1 when a round failed; `concurrencyPolicy: Forbid` keeps two ticks from overlapping. Both are shown as code: they need a Worker or a cluster.',
    examples: [
      {
        id: 'scheduled-worker',
        title: 'The `scheduled` handler of a Worker',
        intro:
          'The rentals Worker, with `crons = ["*/5 * * * *", "0 6 * * *"]` in `wrangler.toml`.',
        source: SOURCE,
        kind: 'code',
        result:
          'every five minutes the reminders run; at 06:00 UTC the report round sees `tick.cron === "0 6 * * *"` and sends the report; what a round defers outlives the invocation through `ctx.waitUntil`.',
        code: `// src/worker.ts
import { config, lifecycle, scheduledRounds } from '@leyyo/core';

export default {
  async scheduled(controller: ScheduledController, env: Record<string, string>, ctx: ExecutionContext): Promise<void> {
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
      },
      {
        id: 'scheduled-cronjob',
        title: 'A Kubernetes CronJob with an entry of its own',
        intro:
          'The same rounds in a cluster: the job’s container runs `dist/tick.js` of the application’s image every five minutes.',
        source: SOURCE,
        kind: 'code',
        result:
          'each run starts the application without a server, runs one tick, stops it and exits with 0, or 1 when a round failed, so the job shows as failed; with `concurrencyPolicy: Forbid` a slow tick is never overlapped by the next.',
        code: `// src/tick.ts
import { lifecycle, processHost, scheduledRounds } from '@leyyo/core';
import './app.ts'; // the application's classes and packages, no server listening

await lifecycle.start();
const report = await scheduledRounds.run({ cron: process.env['TICK_CRON'] });
await lifecycle.stop();
processHost.exit(report.isOk ? 0 : 1);

// k8s/tick.yaml
// apiVersion: batch/v1
// kind: CronJob
// metadata: { name: rentals-tick }
// spec:
//   schedule: '*/5 * * * *'
//   concurrencyPolicy: Forbid
//   jobTemplate:
//     spec:
//       template:
//         spec:
//           restartPolicy: Never
//           containers:
//             - name: tick
//               image: registry.example.com/rentals:1.4.0
//               command: ['node', 'dist/tick.js']
//               env: [{ name: TICK_CRON, value: '*/5 * * * *' }]`,
      },
    ],
    nest: 'A CronJob runs a script of your own that bootstraps the Nest application context; a Worker is a code base of its own.',
  },
  {
    id: 'node-pods',
    level: 'build',
    label: 'Long-running Node.js pods need nothing',
    summary:
      'On Node.js a long-running pod needs no tick for the core: its loops and retries run on timers, and the built-in round finds nothing due. An application that runs only as pods writes no `scheduled` handler and no CronJob for it, and changes nothing. A CronJob with `scheduledRounds.run` is for the rounds the application or a package adds and wants run in a process of their own, or for a deployment without long-running pods.',
    examples: [],
    nest: 'The same: `@nestjs/schedule` runs in the pod.',
  },
  {
    id: 'package-rounds',
    level: 'scale',
    label: 'The rounds of the packages',
    summary:
      'The core gives the entry point and its built-in round; the packages add their rounds at bootstrap and remove them at shutdown, so one `scheduled` handler or one CronJob drives every package the application imports. Four are built. `leyyo.scheduler` (`@leyyo/scheduler`) runs `scheduler.runTick(at, cron)`: the jobs due in the tick’s minute; a minute that a timer of the process already ran is not run twice (the same run id, the same claim). `leyyo.delayed` (`@leyyo/delayed`) runs `delayedJobs.tick({ deadline })` and `leyyo.webhook` (`@leyyo/webhook`) runs `webhooks.tick({ deadline })`, both only with `isTimed: false` in their settings (`DelayedSettings`, `WebhookSettings`) and only from the start of the runner or sender until its drain. `leyyo.entity.loops` (`@leyyo/entity`) runs `entityLoops.tick(deadline)`: the outbox relay and the trash purge of the loops that run no loop of their own (the entity page). `isTimed` belongs to those two packages, not to the core: `true`, the default, keeps the runner’s own timer in the process and the round then does nothing; `false` is for a platform without a long-running process, where only the round runs them.',
    examples: [],
    nest: 'No counterpart.',
  },
];
