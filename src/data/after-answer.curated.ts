/**
 * The work after the answer page (`/work-after-the-answer/`): `asl.defer` and `backgroundWork` of
 * `@leyyo/core`, which keep work going after a call answered (an audit write, a warning loaded
 * lazily) and run the loops and retries between calls, on Node.js with timers and on an edge
 * runtime with the platform's `waitUntil` and `backgroundWork.runDue()`. Each example's code is
 * shown as it is written here and run as it is by `npm run examples:generate after-answer`
 * (`commands/examples.cjs`), each in a process of its own (`isolate`: the host a page sets stays
 * set in its process), adapted from the tests common-t1542 to common-t1544, common-t1553 and
 * common-t1554 of leyyo/common-mono (`workspaces/core/test/background-work.test.ts`,
 * `lifecycle.test.ts`); its outputs go into `after-answer.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

const SOURCE =
  'common-mono workspaces/core/README.md "Work after the answer"; use case common-u1558';

export const AFTER_ANSWER_SECTIONS: readonly PiiSink[] = [
  {
    id: 'why',
    level: 'build',
    principles: ['12f-9'],
    label: 'Why: an isolate is cut off after the answer',
    summary:
      'Some work need not hold up an answer: an audit write, a warning the core loads lazily, a notice to another service. Some work runs between calls: a refresh loop, the next try of a connection that failed. On Node.js both are timers and promises nobody waits for, and the event loop runs them as long as the process lives. On an edge runtime (a Cloudflare Worker, Vercel Edge) an isolate runs only while it answers: once the answer is sent, the platform may freeze or drop it, so a promise nobody waits for is cut off and a `setInterval` never fires again. Such work goes through `backgroundWork` of `@leyyo/core`, whose host knows how to keep it going where the application runs. On Node.js nothing changes: the default host is timers and the event loop, as before. The core’s own loops and retries run on it too: the refresh of the hub endpoints, the hub’s retries, the tries of a connection that is down, the watch of the asset files, the report of dropped log lines, and the warnings it loads lazily (the warning of a deprecated use, the deprecating an API page). So do the packages’ own: the broadcast of an ACL write of `@leyyo/security-entity` (`recordParents.forget()`, which tells every pod to drop its kept parents) is deferred work, so the write does not wait for it, an edge call hands it to its `waitUntil`, and the application’s stop waits for it.',
    examples: [],
    nest: 'Nothing of the kind: a promise left running or an `@Interval` of `@nestjs/schedule`, both bound to a Node.js process.',
  },
  {
    id: 'defer',
    level: 'build',
    label: '`asl.defer`: work that outlives the answer',
    summary:
      'Inside a call, `asl.defer(promise)` keeps work going after the answer, and the answer does not wait for it. When the call’s context was opened with a `waitUntil` (`RunOptions.waitUntil` of `asl.run`, which an edge entry passes as `ctx.waitUntil.bind(ctx)`), the work goes to it, so the platform keeps the isolate alive until it ends; forks of the context (`asl.fork`) inherit it, a context opened inside it (`asl.run`) keeps it unless it gives its own, and `asl.waitUntil` reads it. Without one (Node.js), the work goes to the host, where the event loop runs it as it is. A failure is logged at `error` (`deferred work failed`), never thrown and never an unhandled rejection: the platform gets work that never rejects. A `waitUntil` that refuses the work (it throws: the call has ended) leaves it to the host, and that is logged too (`the waitUntil of the call refused deferred work`). `asl.defer(work)` is `backgroundWork.defer(work)`.',
    examples: [
      {
        id: 'after-answer-defer',
        title: 'The audit line of a rental, after its answer',
        intro:
          'The rentals service of Velo writes an audit line for every rental it starts; the rider should not wait for it. The call is opened the way an edge entry opens it, with the platform’s `waitUntil`, here a function that keeps what it is given. A fork for the event of the call defers too, and one audit write fails.',
        source: SOURCE,
        kind: 'run',
        code: `import { asl, backgroundWork } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing'; // hide

// what the platform keeps alive after the answer (ctx.waitUntil on a Worker)
const kept: Promise<unknown>[] = [];
const waitUntil = (work: Promise<unknown>): void => {
  kept.push(work);
};

// src/rentals/rental.service.ts: the call of POST /rentals
await asl.run('http', async () => {
  out('asl.waitUntil is the platform’s', asl.waitUntil === waitUntil);
  asl.defer(Promise.resolve('audit: rental r-17 started'));
  await asl.fork('event', async () => {
    // the fork inherits the waitUntil: this audit write fails
    backgroundWork.defer(Promise.reject(new Error('audit store refused the line')));
  });
}, { waitUntil });

out('works kept by the platform', kept.length);
// the platform awaits them; none of them rejects
out('settled', (await Promise.allSettled(kept)).map((s) => s.status));

// on Node.js the call has no waitUntil: the event loop runs the work
asl.run('http', () => {
  out('a waitUntil on Node.js', asl.waitUntil !== undefined);
  asl.defer(Promise.resolve());
});
out('works kept after the Node.js call', kept.length);
await testTool.settle(10); // hide`,
      },
    ],
    nest: 'A promise left running in a controller: Node.js runs it, an error in it is an unhandled rejection, and nothing waits for it at shutdown.',
  },
  {
    id: 'background-work',
    level: 'scale',
    label: '`backgroundWork`: defer, loops and retries',
    summary:
      '`backgroundWork` has six members. `defer(promise)` keeps a promise going after the answer: the call’s `waitUntil`, else the host. `every(name, intervalMs, run)` runs `run` every `intervalMs` until the returned `StopWork` is called. `retryLater(name, delayMs, run)` runs `run` once after `delayMs` (the next try of what failed), unless the returned `StopWork` is called before. `runDue(at?)` runs the loops and retries due at `at` (now by default) and resolves when they ended; only an isolate host has any (below). `use(host)` and `host` set and read the host, `nodeBackgroundWorkHost` by default. `pending` and `settle()` count the deferred work and wait for it (the pending work section). The `name` says what the work does, for the log (`leyyo.core.EndpointMemory.refresh`, `leyyo.core.Connections.try`; `com.acme.rates.refresh` in an application). A loop whose last run has not ended when the next is due skips that turn: two runs of one loop never overlap. A `StopWork` called twice does nothing; call the ones of a class in its shutdown hook. The packages put their own loops and retries on it too (the rounds of the delayed runner and the webhook sender, the wake of `timerDelayer` of `@leyyo/flow`, the sweeps of `@leyyo/bucket-fs` and `@leyyo/file-chunked`, the polls of the HTTP hook transport), so they run wherever its host runs them, on an isolate at the next tick.',
    examples: [
      {
        id: 'after-answer-loop',
        title: 'The price refresh that takes longer than its interval',
        intro:
          'The pricing service refreshes its rates from the partner every 50 ms here (every minute in production), and the partner is slow: one refresh holds while the next turns come. A retry of the feed is planned, then cancelled; another one fails.',
        source: SOURCE,
        kind: 'run',
        code: `import { backgroundWork, nodeBackgroundWorkHost } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing'; // hide

out('the host on Node.js', backgroundWork.host === nodeBackgroundWorkHost);

// src/pricing/rates.ts: a loop whose run returns a promise
let runs = 0;
let release: (() => void) | undefined;
const stop = backgroundWork.every('velo.pricing.rates.refresh', 50, () => {
  runs += 1;
  return new Promise<void>((resolve) => {
    release = resolve; // the partner answers when we say so
  });
});
await testTool.settle(300);
// six turns came; the first run still holds, so five were skipped
out('runs while the first one holds', runs);
release?.();
await testTool.until(() => runs === 2);
stop(); // at the shutdown hook
stop(); // a second call does nothing
release?.();
await testTool.settle(200);
out('runs after stop', runs);

// a retry planned, then cancelled before it is due
let tried = 0;
const cancel = backgroundWork.retryLater('velo.pricing.feed.try', 50, () => {
  tried += 1;
});
cancel();
// a retry that fails: logged with its name, nothing thrown
backgroundWork.retryLater('velo.pricing.feed.try', 50, () => {
  throw new Error('partner feed down');
});
await testTool.settle(150);
out('the cancelled retry ran', tried);`,
      },
    ],
    nest: '`@Interval()` of `@nestjs/schedule` runs on a timer and does not skip a turn while the last run goes on; a retry is a `setTimeout` of your own.',
  },
  {
    id: 'hosts',
    level: 'scale',
    label: 'The two hosts and `backgroundWork.use`',
    summary:
      'A `BackgroundWorkHost` decides how the work runs. `nodeBackgroundWorkHost`, the default, runs `every` and `retryLater` on timers that never keep the process alive (`unref`), on Node.js, Bun and Deno; a `defer` outside a call is run by the event loop; `runDue` does nothing. `isolateBackgroundWorkHost` has no timers: each loop and retry waits until `runDue(at)` finds it due, and runs then; a `defer` outside a call runs as long as the isolate does. On an isolate a retry runs once; a loop missed while the isolate slept runs once, then keeps its interval from that run. `backgroundWork.use(isolateBackgroundWorkHost)` is called in the edge entry before the application starts; a loop or retry planned before stays on the host it was given to. The work a host is given never rejects.',
    examples: [
      {
        id: 'after-answer-isolate',
        title: 'A loop and a retry on a Worker, run when they are due',
        intro:
          'On the Worker of the pricing service there are no timers. A loop every second, a stopped loop and a retry after three seconds are planned; `runDue` is called with the times the calls came at, as a Worker calls it at each request and at each cron tick.',
        source: SOURCE,
        kind: 'run',
        code: `import { backgroundWork, isolateBackgroundWorkHost, nodeBackgroundWorkHost } from '@leyyo/core';

// src/worker.ts, before the start
backgroundWork.use(isolateBackgroundWorkHost);

const now = Date.now();
const seen: string[] = [];
backgroundWork.every('velo.pricing.rates.refresh', 1000, () => {
  seen.push('loop');
});
const stop = backgroundWork.every('velo.pricing.stopped', 1000, () => {
  seen.push('stopped');
});
stop();
backgroundWork.retryLater('velo.pricing.feed.try', 3000, async () => {
  seen.push('retry');
});

await backgroundWork.runDue(new Date(now + 500));
out('at 0.5 s', [...seen]);
// the isolate slept: the loop missed three turns and runs once, the retry is due
await backgroundWork.runDue(new Date(now + 3500));
out('at 3.5 s', [...seen]);
// the loop is due again a second after its run; the retry never again
await backgroundWork.runDue(new Date(now + 4000));
out('at 4.0 s', [...seen]);
await backgroundWork.runDue(new Date(now + 4600));
out('at 4.6 s', [...seen]);

// the Node.js host runs nothing at runDue: its timers do
backgroundWork.use(nodeBackgroundWorkHost);
await backgroundWork.runDue(new Date(now + 100_000));
out('runDue on the Node.js host', [...seen]);`,
      },
    ],
    nest: 'No host to swap: the timers of Node.js are the only way, so the same code cannot run on an isolate.',
  },
  {
    id: 'worker-entry',
    level: 'scale',
    label: 'A Worker entry: `RunOptions.waitUntil` and `runDue`',
    summary:
      'On an edge runtime the entry sets the isolate host before the application starts, opens each call with the platform’s `waitUntil` (`asl.run(kind, fn, { waitUntil: ctx.waitUntil.bind(ctx) })`), and hands `backgroundWork.runDue()` to `ctx.waitUntil` at each call, so the loops and retries due by then run after the answer. The due work also runs at a platform cron: the built-in round of the scheduled entry point (/scheduled-entry-point/) calls `runDue(at)`. The rest of a Worker entry (the bundled files, the process, the config from the first request) is on the edge runtimes page (/edge-runtimes/), whose first example runs this entry.',
    examples: [
      {
        id: 'after-answer-worker',
        title: 'The entry of the pricing Worker',
        intro:
          'The four lines that make the work after the answer run on a Worker: the host, the due work at each call, and the `waitUntil` of the call.',
        source: SOURCE,
        kind: 'code',
        result:
          'each call’s `asl.defer` goes to `ctx.waitUntil`, so the platform keeps the isolate until the audit is written; the loops and retries due by the time of a call run after its answer.',
        code: `// src/worker.ts
import { asl, backgroundWork, config, isolateBackgroundWorkHost, lifecycle } from '@leyyo/core';

backgroundWork.use(isolateBackgroundWorkHost);

export default {
  async fetch(request: Request, env: Record<string, string>, ctx: ExecutionContext): Promise<Response> {
    if (!config.isLoaded) {
      config.load({ env });
    }
    await lifecycle.startOnce(); // every call waits for the one start
    ctx.waitUntil(backgroundWork.runDue());
    return asl.run('http', () => handle(request), { waitUntil: ctx.waitUntil.bind(ctx) });
  },
};`,
      },
    ],
    nest: 'Nest runs on Node.js; a Worker is a code base of its own, with `ctx.waitUntil` called by hand.',
  },
  {
    id: 'failures',
    level: 'scale',
    label: 'Failures: logged with their name, the work goes on',
    summary:
      'Every failure is logged at `error` by `leyyo.core.BackgroundWork`, with the work’s `name` and its error, and the work goes on: `deferred work failed` (a promise of `defer` or `asl.defer` rejected), `background loop failed` (a run of `every` threw or rejected), `planned retry failed` (a run of `retryLater` threw or rejected), and `the waitUntil of the call refused deferred work` (the call’s `waitUntil` threw; the host took the work). A loop keeps its turns after a failure; a retry that fails plans nothing by itself: its owner decides whether to plan the next one. The example of the loops above shows a retry that failed, as its log line.',
    examples: [],
    nest: 'An error in a promise nobody waits for is an unhandled rejection, which ends the process on Node.js unless a handler catches it.',
  },
  {
    id: 'pending',
    level: 'scale',
    label: 'Pending work, `settle` and the stop',
    summary:
      '`backgroundWork.pending` counts the works handed to `defer` (`asl.defer`) that have not settled yet, wherever they run: on the host or in a call’s `waitUntil`. The loops and retries of `every` and `retryLater` are not counted. The gauge `background_work_pending` follows it, through `metricFactory`, once a metrics package is plugged in (`@leyyo/app-infra` shows it on `/infra/metrics`). `backgroundWork.settle()` resolves once none is pending, also the work deferred while it waits; at once when none is, and it never rejects. `backgroundWork.settleWithin(limitMs)` waits for the same at most `limitMs` and answers whether the deferred work settled; the function providers and the queue triggers of the function platforms wait with it before they answer. `lifecycle.stop()` waits for it, so an audit write deferred by the last call is not cut by the shutdown hooks that close its connection: the stop runs the drain hooks, ends the isolated workers, then waits for the pending work before the shutdown hooks. It waits only while some work is pending, at most its share of the stop: a hook’s time (`hookTimeoutMs`, 10 s by default) and half of what is left of the stop’s time (`LIFECYCLE_STOP_TIMEOUT_MS`, or `deadlineMs` of `lifecycle.stop`); what is still pending then is logged in one line (`deferred work still pending at stop`, with `pending` and `timeoutMs`) and the stop goes on. The packages defer only the work a stop must not cut, so it ends before the stores it writes to close: the takeover of dead runs, a heartbeat write and the close of a run that ignored its signal (`@leyyo/scheduler`), a round of the delayed runner and of the webhook sender, a wake of `timerDelayer` (`@leyyo/flow`), the sweeps of `@leyyo/bucket-fs`, `@leyyo/caller-session` and `@leyyo/file-chunked`, a watched-error report of `@leyyo/app-hub`, a planned index write of `@leyyo/vector-faiss`, among others. A wait that is idle, or that the stop closes anyway, runs on `backgroundWork` without being deferred, so the stop never waits for it: the next poll of the HTTP hook transport, the retries to listen of `@leyyo/queue-pgboss` and `@leyyo/pubsub-postgres`, the preloads of lazy jobs. A lease heartbeat that lives inside one call stays a plain timer: the heartbeat of a scheduler run, the claim renew of a delayed job and of a migration lease, the message leases of `@leyyo/broker-aws`, `@leyyo/broker-nats` and `@leyyo/queue-aws`. It must keep beating while the call runs, also on an edge isolate, where a loop of `backgroundWork.every` runs only at the next tick and the lease would end under the work; the call that owns it, and so the stop, waits for it.',
    examples: [
      {
        id: 'after-answer-pending',
        title: 'Three audit writes, counted until they settle',
        intro:
          'An audit write on the host, one in a call’s `waitUntil` that fails, and one deferred while `settle` already waits. The recording metrics of the test kit stand for the metrics package.',
        source: SOURCE,
        kind: 'run',
        logs: false,
        code: `import { asl, backgroundWork } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';

const infra = testTool.infra(); // the metrics a metrics package would get

let releaseFirst: (() => void) | undefined;
backgroundWork.defer(new Promise<void>((resolve) => {
  releaseFirst = resolve;
}));
let failSecond: ((e: unknown) => void) | undefined;
asl.run('http', () => {
  asl.defer(new Promise<void>((_resolve, reject) => {
    failSecond = reject;
  }));
}, { waitUntil: () => undefined });
out('pending', backgroundWork.pending);

let isSettled = false;
const settling = backgroundWork.settle().then(() => {
  isSettled = true;
});
releaseFirst?.();
await testTool.until(() => backgroundWork.pending === 1);
// work deferred while settle waits is waited for too
let releaseThird: (() => void) | undefined;
backgroundWork.defer(new Promise<void>((resolve) => {
  releaseThird = resolve;
}));
failSecond?.(new Error('audit store down'));
await testTool.until(() => backgroundWork.pending === 1);
out('settled with one left', isSettled);
releaseThird?.();
await settling;
out('pending at the end', backgroundWork.pending);
const gauge = infra.metrics.get('background_work_pending');
out('background_work_pending', { kind: gauge?.kind, calls: gauge?.calls.map((c) => \`\${c.op} \${String(c.value)}\`) });`,
      },
      {
        id: 'after-answer-stop',
        title: 'The deploy that cut the last audit write',
        intro:
          'At every deploy the audit line of the last rental was lost: the shutdown hook closed the store before the write ended. Now the stop waits for it. A second pod has a write that never ends, and a hook time of 50 ms.',
        source: SOURCE,
        kind: 'run',
        logs: false,
        code: `import { backgroundWork, Container, Injectable, Lifecycle, logger, OnShutdown, Registry } from '@leyyo/core';

const journal: string[] = [];

// src/audit/audit.store.ts
@Injectable()
class AuditStore {
  @OnShutdown()
  close(): void {
    journal.push(\`store closed, pending \${String(backgroundWork.pending)}\`);
  }
}

const first = new Lifecycle({ container: new Container({ classes: [AuditStore] }), registry: new Registry(), hookTimeoutMs: 100 });
await first.start();
// the last call deferred its audit write; it ends 20 ms later
let release: (() => void) | undefined;
backgroundWork.defer(new Promise<void>((resolve) => {
  release = resolve;
}).then(() => {
  journal.push('audit written');
}));
setTimeout(() => release?.(), 20);
await first.stop(); // SIGTERM
out('first pod', [...journal]);

journal.length = 0;
const lines = logger.$testCapture(); // hide
const second = new Lifecycle({ container: new Container({ classes: [AuditStore] }), registry: new Registry(), hookTimeoutMs: 50 });
await second.start();
backgroundWork.defer(new Promise<void>(() => undefined)); // never ends
const alive = setInterval(() => undefined, 1000); // hide
await second.stop();
clearInterval(alive); // hide
out('second pod', [...journal]);
const warning = lines.find((l) => l.message === 'deferred work still pending at stop'); // hide
out('the warning of the stop', { level: warning?.level, logger: warning?.logger, message: warning?.message, fields: warning?.fields });`,
      },
    ],
    nest: '`enableShutdownHooks()` runs the shutdown hooks, but nothing knows of a promise a controller left running: it is cut when the connection it writes to closes.',
  },
  {
    id: 'lifecycle-defer',
    level: 'scale',
    label: 'Not `lifecycle.defer`',
    summary:
      '`lifecycle.defer(load)` is another thing: a load that belongs to the start (a unit loaded by a ready hook), which the start waits for and fails with; the `@OnVerify` hooks run after it (the lifecycle page, /lifecycle/). `asl.defer` and `backgroundWork.defer` are the opposite: nothing waits for them but the platform and the stop, and their failure is a log line, never a failed call or start.',
    examples: [],
    nest: 'No counterpart for either: an async provider holds up the start, and a promise left running holds up nothing.',
  },
  {
    id: 'nestjs',
    level: 'build',
    label: 'Coming from NestJS',
    summary:
      'NestJS runs on Node.js, where a promise left running and a timer of `@nestjs/schedule` work as long as the process lives; there is no `waitUntil`, no host to swap and no count of what is still running at shutdown. Moving such code to leyyo: a promise a controller leaves running becomes `asl.defer(promise)`; an `@Interval()` becomes `backgroundWork.every(name, intervalMs, run)`, stopped in a shutdown hook; a `setTimeout` that tries again becomes `backgroundWork.retryLater(name, delayMs, run)`. On Node.js they behave as before; on an edge runtime the entry sets the isolate host, and the same code keeps working.',
    examples: [],
    nest: 'A promise left running, `@Interval()` and `setTimeout`, all bound to a Node.js process.',
  },
];
