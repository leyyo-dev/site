/**
 * The isolated workers page (`/isolated-workers/`): a class marked `@Isolated()` of `@leyyo/core`
 * runs each call in a `worker_threads` worker of its own, so what the call imported is freed when
 * it ends. The examples are `kind: 'code'`: a worker needs a module file of its own, which
 * `commands/examples.cjs` does not write, so each result is the one the tests of leyyo/common-mono
 * check (`workspaces/core/test/isolated.test.ts`, common-t1515 to common-t1519, on the fixture
 * `test/fixtures/isolated/report.ts`).
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

const SOURCE = 'common-mono workspaces/core/README.md "Isolated workers"; use case common-u1522';

export const ISOLATED_SECTIONS: readonly PiiSink[] = [
  {
    id: 'why',
    level: 'scale',
    label: 'Why: a module on the main thread is never unloaded',
    summary:
      'A module imported on the main thread stays in memory until the process ends: JavaScript cannot unload it, and a lazy unit (the lazy loading page) only moves the import from the start to the first use. A report that pulls in a large spreadsheet library once a month keeps it in memory on every pod for the rest of the month. A class marked `@Isolated()` runs its methods in a `worker_threads` worker of their own instead: each call starts a worker, which imports the class’s module, runs the one call and is terminated, so nothing the call imported stays on the main thread. The method is written like any service method: injection, config, logging and errors work as on the main thread, and so do publishing an event and adding a job, which go out on the main thread’s open connections (the relay, below).',
    examples: [
      {
        id: 'isolated-why',
        title: 'The monthly report, freed after each run',
        intro:
          'Finance builds the rentals report once a month. Imported on the main thread, its spreadsheet library stayed in every pod until the next deploy; isolated, it lives only as long as the call.',
        source: SOURCE,
        kind: 'code',
        result:
          'the worker imports `monthly-report.ts` and its spreadsheet library, builds the report and is terminated; the main thread never loaded either, so its memory stays at its usual size.',
        code: `// src/reports/monthly-report.ts: no other module imports it with a value import
import { Fqn, inject, Isolated } from '@leyyo/core';
import { buildWorkbook } from './workbook.ts'; // pulls in a large spreadsheet library

@Isolated()
@Fqn(FQN)
export class MonthlyReport {
  private readonly _reports = inject(ReportRepository); // the worker's own container

  async build(period: ReportPeriod): Promise<ReportSummary> {
    return buildWorkbook(await this._reports.rentalsOf(period));
  }
}`,
      },
    ],
    nest: 'Nest has no isolated calls: a `worker_threads` worker or a pool (piscina) started by hand has no DI container, no config, no logger of the application and none of the caller’s context.',
  },
  {
    id: 'when',
    level: 'scale',
    label: 'When to use it, and when not',
    summary:
      'For rare calls with heavy imports: a monthly report with a spreadsheet library, an export, a migration, a code generator that imports `typescript`. Not for frequent or small calls: every call starts a worker and imports the core and the module again, about 70 ms for a trivial call (cost, below), and an instance keeps no state between calls, since each call has a worker and a container of its own. A job that only runs on a schedule and is heavy has two answers. An isolated job (`@Lazy() @Isolated() @Scheduler`, the scheduled jobs page) runs each run in a worker of its own inside the application’s pod, so its imports never reach the main thread and it shares the pod’s limits; it suits a job that runs a few times a day. A Kubernetes CronJob (`@leyyo/scheduler-k8s` and its one-job mode) gives the job a pod of its own with its own memory and CPU limits, for a job heavy enough to need them. A class only needed late but often is a lazy unit, loaded once and kept.',
    examples: [
      {
        id: 'isolated-when',
        title: 'Three heavy pieces of the rentals service, three answers',
        intro: 'The rentals team listed what made its pods heavy and chose one tool for each.',
        source: SOURCE,
        kind: 'code',
        result:
          'the monthly report runs isolated (rare, heavy, freed after each run); the price rules, read on every request but only after the first booking, are a lazy unit; the nightly report, heavy but small enough for the pod, is an isolated job; the ledger export, which needs more memory than a pod of the service has, is a CronJob of `@leyyo/scheduler-k8s` with its own limits.',
        code: `// rare and heavy, called from a request: isolated
@Isolated()
@Fqn(FQN)
export class MonthlyReport { /* ... */ }

// needed late but on most requests after it: a lazy unit, loaded once
defineUnit(FQN.of('PricingUnit'), { entries: { 'velo.shop.PriceRules': () => import('./price-rules.ts') } });

// scheduled and heavy, a few times a day: an isolated job, a worker per run
@Fqn(FQN)
@Lazy()
@Isolated()
@Scheduler({ pattern: '0 3 * * *' })
export class NightlyReport extends BaseScheduler { /* ... */ }

// scheduled and heavier than the pod: a CronJob of its own (@leyyo/scheduler-k8s)
@Scheduler({ pattern: '0 2 * * *' })
export class LedgerExport extends BaseScheduler { /* ... */ }`,
      },
    ],
    nest: 'No such choice to make: a heavy provider is imported at start with its module, or loaded later by `LazyModuleLoader` and kept.',
  },
  {
    id: 'call',
    level: 'build',
    label: 'Mark the class, call it by its entry',
    summary:
      "Mark the class `@Isolated()` and give it an FQN; it needs no `@Injectable`, since the worker finds it by its FQN in the module and creates it in its own container, and what it injects comes from that container. Where it is called, take the class with `import type`, so the main thread never loads it, and make its entry: `isolated.entry<T>(fqn, new URL('./x.ts', import.meta.url))` gives an `IsolatedEntry<T>` (`fqn`, `url`, `run(method, args, options?)`), typed from `T`: the method is one of `T` (`IsolatedMethod<T>`), the arguments its parameters (`IsolatedArgs`), the result its awaited return value (`IsolatedResult`). The URL is absolute, beside the caller, because the worker imports the module by itself; a `.ts` URL whose file is missing is read as the `.js` beside it, so one URL serves the sources and the build, and a URL that is not absolute is `leyyo.core.isolated.invalid-url`, thrown by `isolated.entry` at once. `isolated.run({ fqn, url }, method, args, options?)` is the same call without the types. In the worker `isolated.isWorker` is `true` and `isolated.signal` is the abort signal of the call; on the main thread they are `false` and `undefined`. The module of the URL must export the class: after the worker found the class of the FQN it checks that the module exports it, and a module that only imports it (a class moved to another file, a stale record) is `leyyo.core.isolated.wrong-module`, so the worker never runs a class the caller did not name. `isolated.running` counts the workers alive, and `isolated.terminateAll()` terminates them. The stop ends them on its own: `lifecycle.stop()` calls `isolated.terminateAll()` after the drain hooks and before the shutdown hooks, waiting at most its share of the stop (the lifecycle’s `hookTimeoutMs` and half of the time left), so a call the drain did not wait for never outlives the application or runs on after the shutdown hooks closed what it uses; its caller rejects with `IsolatedWorkerError`. An area that runs isolated classes (the scheduler) ends its own calls in its drain first, through their signals. A lazy class of an area marked `@Lazy() @Isolated()` is run from its record (`url` and `isolated: true`, written by `leyyo extract`): the area starts it from the record and runs each use in a worker through `isolated.entry(record.fqn, record.url)`, so the main thread never imports it and the worker’s import gives no `leyyo.core.lazy.loaded.at.start`; an isolated record without `url` is refused when it registers (`leyyo.core.lazy.isolated-without-url`), not on a run a month later. The scheduler does it for its jobs. A class marked `@Isolated()` that is defined on the main thread anyway (a value import) keeps its imports in memory there, which the developer warning `leyyo.core.isolated.loaded.in.main` names.",
    examples: [
      {
        id: 'isolated-call',
        title: 'The report controller calls the report',
        intro:
          'The controller only knows the type of the report and its URL; the call is typed from the class all the same, so a wrong method name or argument is a compile error.',
        source: SOURCE,
        kind: 'code',
        result:
          '`summary` is a `ReportSummary`, rebuilt as its class on the main thread; `isolated.running` is 1 while the call runs and 0 once the worker answered and was terminated.',
        code: `// src/reports/report.controller.ts
import { isolated } from '@leyyo/core';
import type { MonthlyReport } from './monthly-report.ts'; // a type only: the main thread never loads it

const monthlyReport = isolated.entry<MonthlyReport>(
  'velo.shop.MonthlyReport',
  new URL('./monthly-report.ts', import.meta.url),
);

// in a handler: typed from MonthlyReport, its method name, arguments and result
const summary = await monthlyReport.run('build', [period], { timeoutMs: 60_000 });

// the same call without the types
await isolated.run({ fqn: 'velo.shop.MonthlyReport', url: monthlyReport.url }, 'build', [period]);`,
      },
    ],
    nest: 'A worker started by hand takes a file path and posts messages; the method, its arguments and its result are untyped strings and clones.',
  },
  {
    id: 'options',
    level: 'build',
    principles: ['timeouts'],
    label: 'The options of a call',
    summary:
      'A call takes `IsolatedRunOptions` (the table below). A signal aborted already rejects the call at once, with no worker started. At an abort the call rejects with `IsolatedAbortedError`, at the deadline with `IsolatedTimeoutError`; the worker is told (its `isolated.signal` aborts, with the same error as its reason) and terminated after `abortGraceMs`. The worker aborts its own signal at the deadline too, and an answer that comes after it is a timeout. After the answer the worker stops its lifecycle and writes its last log lines, then is terminated; one that takes longer than `stopTimeoutMs` is terminated anyway, and a worker that answered no longer keeps the process alive. Without `execArgv` the worker inherits the Node.js options of the process, Node’s default for a worker: its loaders (`--import tsx`, `--conditions`) and its process-wide options (`--expose-gc`) alike, so `@Isolated()` works in a service started with `--expose-gc` (from `@leyyo/core` 2.0.142). A given `execArgv` replaces the inherited options, it is not added to them, and it must hold only options Node allows in a worker: a process-wide one (`--expose-gc`, `--title`) fails the call with Node’s `ERR_WORKER_INVALID_EXEC_ARGV`.',
    examples: [
      {
        id: 'isolated-options',
        title: 'A report that waits too long',
        intro:
          'The report waits for the template server, which hangs today. The call gives it 300 ms; the method hears the abort on its signal and the call ends.',
        source: SOURCE,
        kind: 'code',
        result:
          "the call rejects with `IsolatedTimeoutError` after 300 ms; in the worker `isolated.signal` aborts with the same error as its reason, so the method logs `aborted` with `reason: 'IsolatedTimeoutError'`, and the worker is terminated after `abortGraceMs`. With `signal` instead, `controller.abort()` rejects the call with `IsolatedAbortedError`.",
        code: `// src/reports/monthly-report.ts, in the worker
async waitForTemplates(): Promise<void> {
  const signal = isolated.signal; // aborted by the caller or at the deadline
  await new Promise<void>((resolve) => {
    signal?.addEventListener('abort', () => {
      log.info('aborted', { reason: (signal.reason as Error).name });
      resolve();
    });
  });
}

// src/reports/report.controller.ts
try {
  await monthlyReport.run('waitForTemplates', [], { timeoutMs: 300 });
} catch (e) {
  if (e instanceof IsolatedTimeoutError) { /* the report took too long */ }
}`,
      },
    ],
    nest: 'A worker started by hand is stopped with `worker.terminate()`; telling its code first, and the deadline of the request, are written by hand.',
  },
  {
    id: 'notices',
    level: 'build',
    label: 'Progress while a call runs: `isolated.notify`',
    summary:
      'A long call has nothing to answer until it ends, so its progress goes separately. `isolated.notify(value)` in the worker sends `value` to the caller’s `onNotice` while the call runs (the items done, a stage); on the main thread it does nothing. The value crosses as a structured clone, a DTO rebuilt as its class, as arguments and results do. Notices arrive in the order sent, before the answer of the call; those sent after the call settled (its answer, an abort, the deadline) are dropped, so a caller never sees progress of a call it already closed. An `onNotice` that throws is logged (`a notice of an isolated call failed`) and never fails the call. An isolated scheduled job uses it: `ctx.setProgress` and `ctx.addError` in the worker reach the run on the main thread as notices.',
    examples: [
      {
        id: 'isolated-notices',
        title: 'The report tells how far it got',
        intro:
          'Finance watches the monthly report in the back office; it takes minutes, and a spinner alone made people start it twice. The worker sends its progress after every row, and the main thread logs it for the page to show.',
        source:
          'common-mono workspaces/core/README.md "Isolated workers"; use cases common-u1534, common-u1535',
        kind: 'code',
        result:
          'the main thread logs `report progress` with `{ current: 1, total: 3 }`, then 2 and 3, in order, before `build` answers; a notice sent after the call settled is dropped.',
        code: `// src/reports/monthly-report.ts, in the worker
async build(period: ReportPeriod): Promise<ReportSummary> {
  const rows = await this._reports.rentalsOf(period);
  for (const [index, row] of rows.entries()) {
    await this._write(row);
    isolated.notify({ current: index + 1, total: rows.length });
  }
  return this._summaryOf(rows);
}

// src/reports/report.controller.ts, on the main thread
await monthlyReport.run('build', [period], {
  onNotice: (value) => log.info('report progress', { value }),
});`,
      },
    ],
    nest: 'A worker started by hand posts progress messages of its own shape; the caller sorts them from the answer by hand.',
  },
  {
    id: 'relay',
    level: 'scale',
    label: 'Publishing from a worker: `isolated.relay`',
    summary:
      "A worker opens no connection of its own: a broker, a queue or an MQTT connection would cost it a handshake per call and a second set of clients next to the main thread’s. Work that must go out on the main thread’s open connections goes there through the relay, a request and answer channel from the worker to the main thread, and the messaging areas use it for their producers, so a class in a worker publishes as it would on the main thread.\n\n**The relayed calls.** Relayed: `publish`, `publishMany`, `ensureTopics` and `replay` of `@leyyo/broker`; `add`, `addMany` and `addFlow` of `@leyyo/queue` and its calls on jobs, `listFailed`, `retryFailed`, `removeFailed`, `findJob` and `cancel`; `publish` and `ping` of `@leyyo/pubsub`; `publish` and `clearRetained` of `@leyyo/mqtt`; and the decorated `@Publish`, `@Enqueue`, `@Emit` and `@PublishTopic`. Each goes to the main thread’s connection of the same name (`main` when none is named), under a relay name of its area (`leyyo.broker.publish`, `leyyo.queue.add`, `leyyo.queue.list-failed`, `leyyo.queue.retry-failed`, `leyyo.queue.remove-failed`, `leyyo.queue.find-job`, `leyyo.queue.cancel`, `leyyo.pubsub.publish`, `leyyo.pubsub.ping`, `leyyo.mqtt.publish`, `leyyo.mqtt.clear-retained`), which the host of each area registers at bootstrap and removes at shutdown. So a worker does more than send: a report built in a worker reads the failed jobs of a queue, tries them again or takes a retired bike’s retained state off the MQTT server, and the checks are the main thread’s (a page out of range is corrected there, a wrong id, queue name or topic is refused there, a driver that keeps no failed jobs refuses there). In a worker these hosts do nothing: no connection opens, no listener, worker or subscriber is mounted, and an embedded MQTT broker never listens there.\n\n**Context, order and aborts.** The relay runs the work in the context of the worker’s call (its kind, correlation id, trace, propagated fields and caller), so the headers the main thread writes carry them; the main thread makes the headers, counts the metrics and checks the topic policies, as for its own publishes. JSON data crosses as the JSON that would be sent. The worker waits for the answer (the job ids of an add, or the error of the main thread, revived as its class with the frame `at <isolated main thread> (relay <name>)`); a refused header, a topic outside the policy or a connection that is down fails the worker’s call as it would on the main thread. The calls of a worker start on the main thread in the order the worker made them. An abort of the worker’s call rejects the relayed calls still waiting at once, and a worker that ends aborts the main thread’s handlers still running for it; a publish the main thread already began is not stopped and may still go out.\n\n**A connection taken by hand.** `queues.get('mails')`, `mqtts.get('devices')`, `pubsubs.get('events')` and `brokers.get('events')` need nothing attached in the worker: there each answers a stand-in for the main thread’s connection of that name, which opens nothing and relays the calls above, and a connection the worker attached itself relays them the same way. A name the main thread has not attached fails the call with the area’s own error (`leyyo.queue.not-found`, `leyyo.pubsub.not-found`, `leyyo.broker.not-found`).\n\n**What stays outside.** What only an open connection does is a developer error in a worker, so nothing passes silently: `native`, `connect`, `ping` and `process` of a queue are `leyyo.queue.relayed-connection`; every member of an MQTT connection but `publish` and `clearRetained` (`subscribe`, `ping`, `drain`) is `leyyo.mqtt.isolated-not-relayed`; `subscribe` and `iterate` of pub/sub are `leyyo.pubsub.subscribe-in-worker` and its `native` is `leyyo.pubsub.worker-connection`; `connect`, `subscribe` and `native` of a broker are `leyyo.broker.worker-call`. A worker answers one call and ends, so a listener, a queue worker or a subscription belongs to the main thread; a heavy handler runs in a worker the other way round, as a `@Lazy() @Isolated()` worker or subscriber of its area (/queues/#lazy-workers, /mqtt/#lazy-subscribers). There is no nested relay.\n\n**A relay of your own.** Other work uses the same channel: `isolated.relay.register(name, handler)` on the main thread (it answers the function that removes it; the same handler again is counted, another under a taken name is `leyyo.core.isolated.relay.taken`), `isolated.relay.has(name)`, and `isolated.relay.call(name, payload, { signal })` in a worker (`leyyo.core.isolated.relay.not-a-worker` on the main thread). The handler (`IsolatedRelayHandler`) takes the payload and an `AbortSignal`, aborted with `IsolatedAbortedError` when the worker’s call is aborted or the worker ends; the payload and the answer cross as structured clones, a DTO rebuilt as its class (`leyyo.core.isolated.relay.not-cloneable` otherwise), and a name without a handler is `leyyo.core.isolated.relay.unknown`. A relayed call costs tens of microseconds, measured by the bench of each area (`npm run bench`, `bench/relay.bench.ts`; the memory driver, the worker’s start taken off; Apple M3 Max, Node.js 26.12.1, 2026-12-16): a broker publish takes about 34 µs awaited one by one and about 30 µs each when many go at once, against about 1.6 µs on the main thread; a queue add 43 and 22 against 3.6; a pub/sub publish 27 and 30 against 1.5; an MQTT publish 27 and 25 against 1.3.",
    examples: [
      {
        id: 'isolated-relay',
        title: 'The report announces itself when it is built',
        intro:
          'Once the monthly report is built, billing and the back office must hear of it. The report runs in a worker, which has no broker; its producer publishes on the main thread’s broker, in the context of the report’s call. An audit entry goes through a relay handler of the service’s own.',
        source:
          'common-mono workspaces/core/README.md "Publishing from a worker: `isolated.relay`"; use cases common-u1541, broker-u355',
        kind: 'code',
        result:
          '`reports.report-built` is published once by the main thread’s broker `main`, with the correlation id and the trace of the report’s call in its headers; `isolated.relay.call` answers what `audit.write` returned. A publish the main thread refuses (a topic outside the policy, a broker that is down) rejects `built(...)` in the worker with its class and the frame `at <isolated main thread> (relay leyyo.broker.publish)`.',
        code: `// src/reports/monthly-report.ts, run in a worker
@Isolated()
@Fqn(FQN)
export class MonthlyReport {
  private readonly _events = inject(ReportProducer); // a @Producer of @leyyo/broker

  async build(period: ReportPeriod): Promise<ReportSummary> {
    const summary = await this._summarize(period);
    await this._events.built({ month: period.month }); // published on the main thread's broker
    await isolated.relay.call('velo.shop.audit', { action: 'report-built', month: period.month }, { signal: isolated.signal });
    return summary;
  }
}

// src/main.ts, on the main thread at start: a relay handler of the service's own
const remove = isolated.relay.register('velo.shop.audit', async (payload, signal) => {
  return audit.write(payload as AuditEntry, { signal }); // in the context of the worker's call
});`,
      },
    ],
    nest: 'A worker started by hand opens its own client to the broker, or posts its messages to the main thread in a shape of its own; the context of the call is lost on the way.',
  },
  {
    id: 'crosses',
    level: 'scale',
    label: 'What crosses into the worker and back',
    summary:
      'The worker runs the call in a context rebuilt from the caller’s: its kind (`cron`, `http`, ...; `app` outside a call) and correlation id; the context fields marked `propagate` (the language, the tenant, ...) and the trace context, through the codecs of an outgoing call (`baggage`, `traceparent`); the caller (its scheme, claims, token, permissions, roles and groups), since the worker is the same service; and the deadline, as an absolute time. An abort is a message to the worker; it never shares memory with the main thread. Arguments and results cross as structured clones: a DTO crosses as its FQN and its fields and is rebuilt as its class on the other side (`cast`, which builds its DTO fields too); DTOs inside an array or a plain object arrive as plain data. Where the class of a DTO is not loaded it arrives as plain data, with the developer warning `leyyo.core.isolated.dto.unknown` (import the DTO’s module there, or pass plain data); an instance of a class that is no DTO arrives as a plain object, and a value that cannot be cloned (a function) fails the call. An error crosses as leyyo’s error envelope (the FQN of its class, its message, its masked params, the key of a developer error, its status) and is revived on the main thread as its class, with the stack of the worker and a last frame `at <isolated worker> (<fqn>.<method>)`; an error that is no leyyo error crosses by its name and message only. The other way, an error of a relayed call (a publish the main thread refused) comes back to the worker as its class with a last frame `at <isolated main thread> (relay <name>)`.',
    examples: [
      {
        id: 'isolated-crosses',
        title: 'A cron call, a tenant and a permission, carried into the worker',
        intro:
          'The report runs from a nightly job for one tenant. In the worker it sees the same kind, correlation id, tenant and permissions as its caller, and its result comes back as its DTO; a report that is missing comes back as the `NotFoundError` it threw.',
        source: SOURCE,
        kind: 'code',
        result:
          "`summary instanceof Summary` is `true`, with `isPeriod: true` (the argument was rebuilt as `Period`), `isWorker: true`, `kind: 'cron'`, the caller’s correlation id, `tenantId: 't-1'` and `permissions: ['reports.read']`. `fail('not-found')` rejects with a `NotFoundError` whose params hold `entity: 'report'` and status 404, its stack ending in `at <isolated worker> (velo.reports.Report.fail)`; a `DeveloperError` keeps its key and params.",
        code: `// src/reports/report.ts, in the worker
summarize(period: Period): Summary {
  return Object.assign(new Summary(), {
    month: period.month,
    isPeriod: period instanceof Period,
    isWorker: isolated.isWorker,
    kind: asl.kind ?? '',
    correlationId: asl.correlationId,
    tenantId: tenantCtx.tenantId ?? '',
    permissions: [...(asl.find(PERMISSIONS) ?? [])],
  });
}
fail(kind: string): never {
  throw new NotFoundError({ entity: 'report', id: '7' });
}

// src/reports/nightly.scheduler.ts: inside a cron call of tenant t-1
const summary = await asl.run('cron', async () => {
  tenantCtx.set('tenantId', 't-1');
  asl.set(PERMISSIONS, ['reports.read']);
  return report.run('summarize', [Object.assign(new Period(), { month: '2026-11' })]);
});

try {
  await report.run('fail', ['not-found']);
} catch (e) {
  if (e instanceof NotFoundError) { /* the class the worker threw */ }
}`,
      },
    ],
    nest: 'Through `workerData` and `postMessage`: plain clones; the context of the request, the class of a DTO and the class of an error are lost at the boundary unless rebuilt by hand.',
  },
  {
    id: 'config',
    level: 'scale',
    principles: ['12f-3'],
    label: 'Config in the worker',
    summary:
      'The worker reads the config the main thread hands over, memory to memory, never the environment or the config files on its own: the value of every key as the sources give it on the main thread (the removed secrets included) and the layers of a config package. The worker’s environment is the main thread’s without the keys of `@Secret` fields, the keys removed after the load (`@ClearEnv`) and the keys of a `leyyo run` task, so a secret never goes back into `process.env` and a worker never runs the task again. A change on the main thread reaches the workers alive: their sections are rebuilt and the `@OnConfigChange` listeners of the changed fields run in the worker. The worker’s config is read-only: `config.useSources`, `config.load` with sources or an environment and a staged change throw `leyyo.core.config.read-only`, so the change is made on the main thread; presets given in the worker are ignored, since the values have them already.',
    examples: [
      {
        id: 'isolated-config',
        title: 'The report title and its API key',
        intro:
          'The report reads its title and the API key of the template server from `ReportConfig`; the key is a `@Secret`. While a call waits, an operator renames the report on the main thread.',
        source: SOURCE,
        kind: 'code',
        result:
          'in the worker `config.get(ReportConfig).title` is `Monthly` and the API key is there, while `process.env.REPORT_API_KEY` is `undefined`; the change to `Weekly` on the main thread reaches the waiting worker and its `@OnConfigChange` listener hears it; `config.useSources()` in the worker throws `leyyo.core.config.read-only`.',
        code: `// src/reports/report.config.ts
@Config(FQN.of('ReportConfig'), { prefix: 'REPORT' })
export class ReportConfig {
  @Field('leyyo.core.PlainText')
  @ConfigKey()
  title = 'Untitled';

  @Field('leyyo.core.PlainText')
  @Secret()
  apiKey!: string;
}

// src/reports/report.ts, in the worker
@OnConfigChange(ReportConfig, 'title')
titleChanged(next: unknown): void {
  this._heard = String(next);
}`,
      },
    ],
    nest: '`ConfigService` lives in the main thread; a worker gets values through `workerData` or the environment, secrets included, and never hears a change.',
  },
  {
    id: 'logs',
    level: 'scale',
    principles: ['12f-11'],
    label: 'Logs and metrics through the main thread',
    summary:
      'A log line is built and masked in the worker and written on the main thread, by the writer of the process: one writer, the same format, the call’s correlation and trace ids. A metric measured in the worker is measured in the metrics of the main thread, under its name, so the process has one `/metrics`. The worker’s lifecycle logs its start and stop at `debug`, never prints the config again and never clears `.TODO.md`; it starts no hub and takes no shutdown signals, since the main thread ends it. What is masked on the main thread is masked in the worker: a context field marked `pii` crosses whole with the context of the call, so the code reads it as it is, and stays `[Redacted]` in the worker’s lines, as the topic of an MQTT message does in an isolated subscriber (/mqtt/#lazy-subscribers).',
    examples: [
      {
        id: 'isolated-logs',
        title: 'A line and a counter from the worker',
        intro:
          'The report logs what it summarizes and counts its runs. Both reach the same log stream and the same `/metrics` as the rest of the service.',
        source: SOURCE,
        kind: 'code',
        result:
          'the line `summarizing` is written on the main thread with the logger `velo.reports.Report` and the correlation id of the call; `report_runs_total{method="summarize"}` goes up by one in the metrics of the main thread.',
        code: `// src/reports/report.ts, in the worker
const log = logger.named('velo.reports.Report');
const runs = metricFactory.createCounter({
  name: 'report_runs_total',
  help: 'Runs of the report',
  labelNames: ['method'],
});

summarize(period: Period): Summary {
  runs.inc({ method: 'summarize' });
  log.info('summarizing', { month: period.month });
  // ...
}`,
      },
    ],
    nest: 'A worker has its own console and its own prom-client registry; its lines and metrics reach the service only through messages written by hand.',
  },
  {
    id: 'cost',
    level: 'scale',
    label: 'What a call costs',
    summary:
      'Measured on the built core (Node 26, Apple silicon): a trivial call takes about 70 ms, of which starting the worker is about 8 ms, importing the core about 55 ms and the worker’s lifecycle start and stop the rest; a call whose module imports `typescript` about 180 ms. Under `tsx` (tests) a call takes about 200 ms. Every call pays it: there is no pool, each call has a worker of its own, so no state leaks from one call to the next, and the main thread’s heap and module cache are after the call what they were before it. The resident memory (RSS) of the process, what a pod is charged for, comes back too, but not at once. Measured on Linux in Docker (`node:26` on glibc and `node:26-alpine` on musl, under a 512 MB and a 1 GB limit, 10 processes per row), the process held 26–42 MB more after a first admin call in a worker and 27–49 MB more after five (medians), was still there a second later, and fell back to where it started or below it 10 to 30 s after the last call, once the process was idle; the cgroup’s `memory.current` fell with it. On macOS it took about 60 s. What gives it back is V8’s memory reducer, which waits for an idle process, so with a `worker_threads` worker written by hand and with Piscina it comes back the same way (the page Lazy loading, measured against NestJS, has the levels at 60 s), and no child process is needed to free the memory. A pod that is never idle may keep it longer, and several calls at once were not measured: the pod’s limit has to cover the peak of the calls that run together. `resourceLimits` caps the memory of the worker’s isolate; it still counts toward the limits of the pod. A relayed publish adds little: a broker publish from a worker takes about 30 µs awaited one by one and about 13 µs each when many go at once, against about 4 µs on the main thread (memory broker, Node 26, Apple silicon).',
    examples: [
      {
        id: 'isolated-cost',
        title: 'Worth it once a month, not on every request',
        intro:
          'The report runs a few times a month and takes minutes: 70 ms more per call is nothing beside the memory it frees. A price lookup on every request would pay 70 ms each time.',
        source: SOURCE,
        kind: 'code',
        result:
          'the report pays about 70 ms plus its own import per call and frees it all after; a per-request call would add about 70 ms to every request, so it stays on the main thread.',
        code: `// a few times a month: isolated
await monthlyReport.run('build', [period], { timeoutMs: 600_000, resourceLimits: { maxOldGenerationSizeMb: 512 } });

// on every request: never isolated
const price = prices.of(bike); // a service of the main thread, or a lazy unit`,
      },
    ],
    nest: 'A pool (piscina) keeps its workers and what they imported; a worker per call is written by hand.',
  },
  {
    id: 'testing',
    level: 'build',
    label: 'Testing',
    summary:
      "A worker does not go through Vitest’s transform, so tests give it the options that load the TypeScript sources: `execArgv: ['--conditions=@leyyo/source', '--import', 'tsx']`. `testResets.$testRun()` (`isolated.$testReset()`) terminates the workers alive and removes the handlers of `isolated.relay`. A test of a relayed publish starts the area’s host on the main thread (`new BrokerHost().connect()`), so its side of the relay is registered. Tests that call an isolated class directly, on the main thread, set `LEYYO_LAZY=off`, which silences `leyyo.core.isolated.loaded.in.main`.",
    examples: [
      {
        id: 'isolated-testing',
        title: 'The report test runs it in a worker',
        intro:
          'The test calls the report the way the controller does, in a worker of its own, with the options that let the worker read the TypeScript sources.',
        source: SOURCE,
        kind: 'code',
        result:
          'the call runs in a worker under `tsx` (about 200 ms); `afterEach` terminates any worker still alive.',
        code: `// test/report.test.ts
import { afterEach, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { isolated, testResets, type IsolatedRunOptions } from '@leyyo/core';
import type { Report } from '../src/reports/report.ts';

const OPTIONS: IsolatedRunOptions = {
  execArgv: ['--conditions=@leyyo/source', '--import', 'tsx'],
};
const report = isolated.entry<Report>('velo.reports.Report', new URL('../src/reports/report.ts', import.meta.url));

afterEach(async () => {
  await testResets.$testRun(); // terminates the workers alive
});

test('[velo-t12] summarizes a month in a worker', async () => {
  const summary = await report.run('summarize', [period], OPTIONS);
  assert.equal(summary.isWorker, true);
});`,
      },
    ],
    nest: 'A worker under Jest or Vitest needs its own loader for TypeScript, set up by hand.',
  },
  {
    id: 'errors',
    level: 'build',
    principles: ['fail-fast'],
    label: 'Errors and keys',
    summary:
      'Three errors of the call itself (the first table below) carry `target` (the FQN) and `method` in their params; an error the method throws reaches the caller as its own class. The developer errors and warnings (the second table) are thrown or logged where the mistake is: a developer error thrown in the worker reaches the caller as a `DeveloperError` with its key, `leyyo.core.isolated.wrong-module` among them (a module that does not export the class it names). `leyyo.core.lazy.isolated-without-url` is thrown when an isolated lazy record registers without its `url`, so a generated module of an older `leyyo extract` is caught at start; run `leyyo extract` again. `leyyo.core.isolated.loaded.in.main` is not logged while `LEYYO_LAZY` is `off`; its fix is to take the class only with `import type` where it is called and run it with `isolated.entry`.',
    examples: [
      {
        id: 'isolated-errors',
        title: 'A class that forgot its decorator',
        intro:
          'A new export class was called through `isolated.entry` but never marked `@Isolated()`. The call refuses it instead of running it on the main thread by surprise.',
        source: SOURCE,
        kind: 'code',
        result:
          'the call rejects with a `DeveloperError` `leyyo.core.isolated.not-isolated`; an FQN the module does not define is `leyyo.core.isolated.unknown-target`, and `isolated.entry` with a relative URL throws `leyyo.core.isolated.invalid-url` at once.',
        code: `// src/exports/export.ts: no @Isolated()
@Fqn('velo.exports.Export')
export class Export {
  run(): string { return 'ran'; }
}

// src/exports/export.controller.ts
const exporter = isolated.entry<Export>('velo.exports.Export', new URL('./export.ts', import.meta.url));
await exporter.run('run', []); // DeveloperError leyyo.core.isolated.not-isolated

isolated.entry<Export>('velo.exports.Export', new URL('./export.ts')); // throws leyyo.core.isolated.invalid-url`,
      },
    ],
    nest: 'A worker that fails emits `error` with whatever it threw, cloned; its class is lost.',
  },
];

/** The options of a call (`IsolatedRunOptions`). */
export const ISOLATED_OPTIONS: readonly { option: string; fallback: string; meaning: string }[] = [
  {
    option: '`signal`',
    fallback: 'none',
    meaning:
      'aborts the call: the worker’s `isolated.signal` aborts, then the worker is terminated after `abortGraceMs`',
  },
  {
    option: '`stopSignal`',
    fallback: 'none',
    meaning:
      'tells the worker that the caller stops: its `isolated.signal` aborts, but the call goes on to its answer; the queue, broker, Pub/Sub and MQTT workers of an `@Isolated()` handler pass their stop so, and its timeout still ends it',
  },
  {
    option: '`timeoutMs`',
    fallback: 'none',
    meaning: 'the time the call has, a deadline from now',
  },
  {
    option: '`deadline`',
    fallback: 'none',
    meaning: 'when the call must end, UTC epoch milliseconds; wins over `timeoutMs`',
  },
  {
    option: '`abortGraceMs`',
    fallback: '1000',
    meaning:
      'how long the worker may take to end after an abort or the deadline before it is terminated',
  },
  {
    option: '`stopTimeoutMs`',
    fallback: '10000',
    meaning:
      'how long the worker may take to stop (its shutdown hooks, its last log lines) after it answered',
  },
  {
    option: '`execArgv`',
    fallback: 'inherited',
    meaning:
      'the Node.js options of the worker; without it the worker inherits those of the process (`tsx`, `--conditions`, `--expose-gc`), given it replaces them and holds only options allowed in a worker',
  },
  {
    option: '`onNotice`',
    fallback: 'none',
    meaning:
      'takes what the worker sends with `isolated.notify` while the call runs, on the main thread',
  },
  {
    option: '`resourceLimits`',
    fallback: 'none',
    meaning:
      'the memory limits of the worker’s isolate (`maxOldGenerationSizeMb`, ...); a worker over them ends in an error',
  },
];

/** The errors of a call. */
export const ISOLATED_ERRORS: readonly { error: string; when: string }[] = [
  { error: '`IsolatedAbortedError`', when: 'the caller’s `signal` aborted the call' },
  {
    error: '`IsolatedTimeoutError`',
    when: 'the call did not end by its deadline (`timeoutMs`, `deadline`)',
  },
  {
    error: '`IsolatedWorkerError`',
    when: 'the worker ended without an answer: a module that does not load, a crash, memory over `resourceLimits`, an exit; with `exitCode` when it exited',
  },
];

/** The developer errors and warnings of isolated workers. */
export const ISOLATED_KEYS: readonly { key: string; kind: string; when: string }[] = [
  {
    key: 'leyyo.core.isolated.not-isolated',
    kind: 'developer error',
    when: 'the class is not marked `@Isolated()`; only a class marked so runs in a worker',
  },
  {
    key: 'leyyo.core.isolated.unknown-target',
    kind: 'developer error',
    when: 'the module of the URL defines no class of the FQN',
  },
  {
    key: 'leyyo.core.isolated.unknown-method',
    kind: 'developer error',
    when: 'the class has no method of the name',
  },
  {
    key: 'leyyo.core.isolated.wrong-module',
    kind: 'developer error',
    when: 'the class of the FQN was found, but the module of the URL does not export it',
  },
  {
    key: 'leyyo.core.lazy.isolated-without-url',
    kind: 'developer error',
    when: 'an isolated lazy record (`isolated: true`) has no `url`; run `leyyo extract` again',
  },
  {
    key: 'leyyo.core.isolated.invalid-url',
    kind: 'developer error',
    when: 'the URL of the module is not absolute',
  },
  {
    key: 'leyyo.core.isolated.not-a-worker',
    kind: 'developer error',
    when: 'the worker script was started outside `isolated.run`',
  },
  {
    key: 'leyyo.core.isolated.relay.taken',
    kind: 'developer error',
    when: 'another handler of the relay name is registered on the main thread',
  },
  {
    key: 'leyyo.core.isolated.relay.unknown',
    kind: 'developer error',
    when: 'a worker called a relay name the main thread has no handler of',
  },
  {
    key: 'leyyo.core.isolated.relay.not-a-worker',
    kind: 'developer error',
    when: '`isolated.relay.call` on the main thread',
  },
  {
    key: 'leyyo.core.isolated.relay.not-cloneable',
    kind: 'developer error',
    when: 'the payload or the answer of a relayed call cannot cross as a structured clone',
  },
  {
    key: 'leyyo.core.config.read-only',
    kind: 'developer error',
    when: 'code in a worker changed its config',
  },
  {
    key: 'leyyo.core.isolated.loaded.in.main',
    kind: 'developer warning',
    when: 'a class marked `@Isolated()` is defined on the main thread, so its imports stay in memory',
  },
  {
    key: 'leyyo.core.isolated.dto.unknown',
    kind: 'developer warning',
    when: 'a DTO arrived where its class is not loaded; it arrives as plain data',
  },
];
