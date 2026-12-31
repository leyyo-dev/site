/**
 * The lifecycle page (`/lifecycle/`), in four parts: the stages (the table is in the page
 * itself); the hooks of a class in dependency order; a hook that fails or hangs, a start that
 * fails, the order of hooks of one stage, the shutdown on `SIGTERM` and tasks run with the
 * application's connections and nothing serving (`leyyo run`); an extension of the lifecycle. Each example's code is shown as it
 * is written here and run as it is by `npm run examples:generate lifecycle`
 * (`commands/examples.cjs`); its outputs go into `lifecycle.generated.json`. The page draws them
 * `natural` (`src/components/natural.ts`): each `out('label', expr);` is shown as `console.log(expr);`.
 * Each example starts from a moment of a Velo developer told in its intro and shows the code where
 * it lives in the app, with its file name; the `Lifecycle` each one builds stands for what the
 * application's start does, and the harness lines are hidden (`// hide`).
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const LIFECYCLE_SECTIONS: readonly PiiSink[] = [
  {
    id: 'hooks',
    principles: ['12f-9'],
    level: 'build',
    label: 'Stages and the hooks of a class',
    summary:
      'An application goes through fixed stages: the config is loaded, `@OnBootstrap` hooks open what the classes need (connections, caches), everything is locked, `@OnReady` hooks start the work, `@OnVerify` hooks check what the start registered once every ready hook (and the loads they deferred) ended, `@OnServe` hooks open the ports once every check of the start passed, and at the stop `@OnDrain` hooks stop taking new work and let the running one end, then `@OnShutdown` hooks close what is open. Hooks run in the order of the dependencies: a repository opens after its database and closes before it, without a list kept by hand. Draining is a stage of its own because a rolling deploy in Kubernetes needs exactly that moment: no new work, the running work finishes. `leyyo g service Order --hooks bootstrap,ready,verify,serve,drain,shutdown` writes `src/order.service.ts`, an `@Injectable()` class with the hook methods it names.',
    examples: [
      {
        id: 'lifecycle-hooks',
        title: 'A database, a repository on it, and a consumer of returned bikes',
        intro:
          'At every deploy the returns consumer still wrote to the database after it had closed, and a few returns were lost. The hooks now follow the dependencies: the consumer listens last and stops first. The classes are listed in no particular order; each hook writes into `journal` what it did.',
        kind: 'run',
        logs: false,
        code: `// src/db/database.ts, src/rentals/rental.repo.ts, src/returns/return.consumer.ts
import { Container, Inject, Injectable, Lifecycle, OnBootstrap, OnDrain, OnReady, OnShutdown, Registry } from '@leyyo/core';

const journal: string[] = [];

@Injectable()
class Database {
  @OnBootstrap()
  connect() {
    journal.push('Database: connected');
  }

  @OnShutdown()
  close() {
    journal.push('Database: closed');
  }
}

@Injectable()
class RentalRepo {
  @Inject(Database)
  accessor db!: Database; // so it opens after the database and closes before it

  @OnBootstrap()
  warm() {
    journal.push('RentalRepo: cache warmed');
  }

  @OnShutdown()
  flush() {
    journal.push('RentalRepo: cache flushed');
  }
}

@Injectable()
class ReturnConsumer {
  @Inject(RentalRepo)
  accessor rentals!: RentalRepo;

  @OnReady()
  subscribe() {
    journal.push('ReturnConsumer: listening');
  }

  @OnDrain()
  pause() {
    journal.push('ReturnConsumer: takes nothing new');
  }
}

// hide-start
const lifecycle = new Lifecycle({
  container: new Container({ classes: [ReturnConsumer, RentalRepo, Database] }),
  registry: new Registry(),
});
// hide-end
await lifecycle.start(); // the start of the service
out('journal', journal);

await lifecycle.stop(); // SIGTERM, at the next deploy
out('journal', journal);`,
      },
    ],
    nest: '`onModuleInit`, `onApplicationBootstrap`, `beforeApplicationShutdown`, `onModuleDestroy`, in the order of the modules; a provider’s order inside a module follows its constructor parameters, and the shutdown hooks need `enableShutdownHooks()`.',
  },
  {
    id: 'failures',
    level: 'scale',
    label: 'A hook that fails or hangs',
    summary:
      'Every hook has a time limit (10 seconds by default, `timeoutMs` per hook), and the whole stop has one (`LIFECYCLE_STOP_TIMEOUT_MS`). A bootstrap hook that fails or hangs fails the start (a hook past its limit is a `LifecycleTimeoutError`), and what had opened is closed again, so a half-started service never serves. At the stop, a hook that fails is logged and the others still run: one broken close never keeps the rest open. The steps of a stop share its time: a hook without a `timeoutMs` of its own takes at most a hook’s time and half of what is left while other steps follow, so one hung hook ends with its share (`LifecycleTimeoutError`) and the hooks after it still run; a hook’s own `timeoutMs` holds within what is left. A hook that hangs is named in the log, so the class to look at is known.',
    examples: [
      {
        id: 'lifecycle-failures',
        title: 'A search index that never answers at start',
        intro:
          'After a network change the search cluster stopped answering, and the pods hung at start for minutes before Kubernetes gave up. Now the hook has 30 ms here (10 s by default), the start fails, and the database that had opened is closed again.',
        kind: 'run',
        logs: false,
        code: `// src/search/search-index.ts
import { type BaseError, Container, Injectable, Lifecycle, OnBootstrap, OnShutdown, Registry } from '@leyyo/core';

const journal: string[] = [];

@Injectable()
class Database {
  @OnBootstrap()
  connect() {
    journal.push('database connected');
  }

  @OnShutdown()
  close() {
    journal.push('database closed');
  }
}

@Injectable()
class SearchIndex {
  @OnBootstrap({ timeoutMs: 30 })
  async connect() {
    await new Promise((resolve) => setTimeout(resolve, 500)); // the cluster, not answering
  }
}

// hide-start
const lifecycle = new Lifecycle({
  container: new Container({ classes: [Database, SearchIndex] }),
  registry: new Registry(),
});
// hide-end
try {
  await lifecycle.start();
} catch (e) {
  out('(e as BaseError).name', (e as BaseError).name);
}
out('journal', journal);`,
      },
      {
        id: 'lifecycle-failures-stop',
        title: 'A price cache that fails to close',
        intro:
          'The price cache sometimes throws as it closes. That used to stop the shutdown right there, and the database connections stayed open until the pod was killed. Now the failure is logged, and the database still closes.',
        kind: 'run',
        logs: false,
        code: `// src/prices/price-cache.ts
import { Container, Injectable, Lifecycle, logger, OnBootstrap, OnShutdown, Registry, ServiceUnavailableError } from '@leyyo/core';

const journal: string[] = [];

@Injectable()
class Database {
  @OnBootstrap()
  connect() {
    journal.push('database connected');
  }

  @OnShutdown()
  close() {
    journal.push('database closed');
  }
}

@Injectable()
class PriceCache {
  @OnShutdown()
  close() {
    throw new ServiceUnavailableError('The cache did not answer');
  }
}

// hide-start
const lifecycle = new Lifecycle({
  container: new Container({ classes: [Database, PriceCache] }),
  registry: new Registry(),
});
await lifecycle.start();
const lines = logger.$testCapture();
// hide-end
await lifecycle.stop(); // SIGTERM
out('journal', journal);
// hide-start
const failed = lines.find((l) => l.level === 'error');
out('log (error)', { message: failed?.message, error: failed?.error?.name });
// hide-end`,
      },
    ],
    nest: 'No time limit of a hook: a hook that never resolves keeps the start or the stop waiting; a hook that throws at the stop ends the shutdown there.',
  },
  {
    id: 'failed-start',
    principles: ['fail-fast'],
    level: 'scale',
    label: 'The stage at any moment, and a start that fails',
    summary:
      "`lifecycle.state` tells the stage at any moment, and every hook sees its own: `bootstrap`, `ready`, `draining`, `shutdown`. Before the start it is `define`; a start that goes well ends in `running`, and after the stop it is `shutdown`. A start that fails in any stage before `running` (a verify hook that throws or times out included: `LifecycleHookError` with `stage: 'verify'`) closes what it had opened, and only that: a class whose bootstrap hook never ran is not closed; the start throws the `LifecycleHookError` of the hook and the lifecycle ends in `failed`. A serve hook that throws or times out stops the start the same way (`stage: 'serve'`): a port a serve hook before it opened is closed by its `@OnDrain` / `@OnShutdown`. A start whose config fails (`ConfigLoadError`) also runs the checks of the classes that need no config (the catalog’s entries, the constraints of the decorators, the unions of DTOs, the rules of the type records); when they find problems too, the start fails once with a `StartCheckError` (“The start found 3 problems”) whose items are the `ConfigLoadError` and each problem, so one run names them all. Every `@Inject` accessor without a provider is named there too (core 2.0.287): those of the eager classes, the controllers and the policies, all of them and not only the first; a key that a bootstrap hook would provide is listed as well, since those hooks never ran. The checks that need instances (the routes of a server) show once the config is fixed. A failed or stopped lifecycle never starts again; a new process does (in Kubernetes, the pod is restarted).\n\n**A build without `leyyo extract`.** An application without the type records of `leyyo extract` (`types.json`) fails its start outside `development` and `test` (core 2.0.292), since it would otherwise start and fail at the first call of an `inject()` cycle, an `@Infer` class or a handler without `@Input`; on a developer machine it is the warning `leyyo.core.di.records.missing`. `DI_RECORDS_MISSING_REASON='no inject() cycles'` lets such a start go on, logged once with the reason; a test runner’s process (`NODE_ENV=test`) needs none. A bundle for an edge runtime has the records from `leyyo-build assets`.",
    examples: [
      {
        id: 'stages-run-failed',
        title: 'The payment provider is down at start',
        intro:
          'The cache had opened and the payment provider did not answer; the search index, which needs the payments, never got to open. Only the cache is closed again, and the state says what a health endpoint would see.',
        kind: 'run',
        logs: false,
        code: `// src/payments/payments.ts
import { type BaseError, Container, Inject, Injectable, Lifecycle, OnBootstrap, OnShutdown, Registry, ServiceUnavailableError } from '@leyyo/core';

const journal: string[] = [];

@Injectable()
class Cache {
  @OnBootstrap()
  open() {
    journal.push('cache opened');
  }

  @OnShutdown()
  close() {
    journal.push('cache closed');
  }
}

@Injectable()
class Payments {
  @Inject(Cache)
  accessor cache!: Cache;

  @OnBootstrap()
  connect() {
    throw new ServiceUnavailableError('The payment provider did not answer');
  }
}

@Injectable()
class Search {
  @Inject(Payments)
  accessor payments!: Payments;

  @OnBootstrap()
  open() {
    journal.push('search opened'); // never runs
  }

  @OnShutdown()
  close() {
    journal.push('search closed'); // so never runs either
  }
}

const lifecycle = new Lifecycle({ container: new Container({ classes: [Cache, Payments, Search] }), registry: new Registry() }); // hide
out('lifecycle.state', lifecycle.state); // before the start

try {
  await lifecycle.start();
} catch (e) {
  out('(e as BaseError).name', (e as BaseError).name);
}
out('lifecycle.state', lifecycle.state);
out('journal', journal);`,
      },
    ],
    nest: '`app.init()` and `app.close()`; there is no state to read, and a failed start leaves what it had opened to the process exit.',
  },
  {
    id: 'order',
    level: 'scale',
    label: 'The order of the hooks of one stage',
    summary:
      'Inside a stage the hooks run in the order of the dependencies, and backwards at the stop. Where two classes do not depend on each other but one must run first (a class that adds routes to a server that mounts them in the same stage), the hook says so itself: `@OnReady({ before: [HttpServer] })` or `after: [...]`, without the other class knowing it. A class named there that is not in the container is ignored, so a package can name a class of another package it may run without. A check that must see everything the start registered (a relation that names a source another class’s ready hook adds, or a unit that hook loads with `lifecycle.defer`) is an `@OnVerify()` hook instead of a ready hook: every `@OnReady` hook, and the loads they deferred, end before the first verify hook starts, whatever the order of the classes, and the verify hooks run among themselves in dependency order (`after` and `before` order them only against other verify hooks). `verify` is a stage of the hooks (`HookCall.stage`), not a state of the lifecycle: it runs in `ready`, before the hub starts and the application counts as `running`. A verify hook checks; it opens and registers nothing, and a unit loaded while the application runs runs its verify hooks right after its own ready hooks.\n\n**Opening ports last.** `@OnServe()` marks a method that starts serving: a server opens its port there. It runs once every check of the start passed (the `@OnVerify` hooks, the hub’s start, the checks of the registry, the unions of DTOs and the type records), right before the application counts as `running`, so a start that fails never opens a port, not even for a moment. The servers of Leyyo mount their routes in `@OnReady` (the checks see them) and listen in `@OnServe`. The serve hooks run among themselves in dependency order (`after` and `before` order them only against other serve hooks; `HookCall.stage` is `serve`), and a unit loaded while the application runs runs its serve hooks right after its verify hooks.',
    examples: [
      {
        id: 'lifecycle-order',
        title: 'Admin routes, added before the server listens',
        intro:
          'The admin routes were added after the server had started listening, and the first requests of a deploy got a 404. The routes class says it runs first; the server is listed first and knows nothing of it.',
        kind: 'run',
        logs: false,
        code: `// src/admin/admin.routes.ts
import { Container, Injectable, Lifecycle, OnReady, Registry } from '@leyyo/core';

const journal: string[] = [];

@Injectable()
class HttpServer {
  @OnReady()
  listen() {
    journal.push('HttpServer: listening');
  }
}
@Injectable()
class AdminRoutes {
  @OnReady({ before: [HttpServer] })
  add() {
    journal.push('AdminRoutes: routes added');
  }
}

// hide-start
const lifecycle = new Lifecycle({
  container: new Container({ classes: [HttpServer, AdminRoutes] }),
  registry: new Registry(),
});
// hide-end
await lifecycle.start();
await lifecycle.stop(); // hide
out('journal', journal);`,
      },
    ],
    nest: 'The order of the modules decides; inside one, the order the providers were listed in.',
  },
  {
    id: 'tasks',
    principles: ['12f-12'],
    level: 'scale',
    label: 'Tasks: the connections, and nothing serving',
    summary:
      'Some work needs the application’s config and connections but is not the application serving: creating indexes, replaying dead letters, a one-off migration. A package or the application defines it as a task; `leyyo run <task> [args]` starts the application for it: the bootstrap hooks open the connections, no server listens and no consumer takes messages, the task runs, and everything closes again. Packages bring their own (`entity.schema`, `core.schema`); `leyyo run` alone lists them with their descriptions (`tasks.list()`). A task runs at the lock stage, before `ready`, which is why no server listens and no consumer takes a message: the task and the serving application never share a process. For the same reason a task runs neither ready nor `@OnVerify` hooks.',
    examples: [
      {
        id: 'lifecycle-tasks',
        title: 'Rebuilding the search index of Izmir after a bad import',
        intro:
          'A supplier file put every Izmir bike in the wrong district, and the search index had to be rebuilt. A script of its own would have read the config and opened the index again by hand; a task gets both from the application. Started as `leyyo run velo.shop.reindex izmir`, which asks for the task through `LEYYO_TASK`; the process exits when the task ends, and the API never listens.',
        kind: 'run',
        logs: false,
        code: `// src/search/reindex.task.ts
import { Container, Injectable, Lifecycle, OnBootstrap, OnReady, OnShutdown, Registry, tasks } from '@leyyo/core';

const journal: string[] = [];

@Injectable()
class SearchIndex {
  @OnBootstrap()
  connect() {
    journal.push('SearchIndex: connected');
  }

  @OnShutdown()
  close() {
    journal.push('SearchIndex: closed');
  }
}

@Injectable()
class RentalApi {
  @OnReady()
  listen() {
    journal.push('RentalApi: listening'); // never in a task run
  }
}

tasks.define({
  name: 'velo.shop.reindex',
  description: 'Rebuilds the search index of the bikes of a city.',
  async run(args) {
    journal.push(\`task: reindexed the bikes of \${args[0] ?? 'every city'}\`);
  },
});

tasks.$testRequest('velo.shop.reindex', ['izmir']); // hide
// hide-start
const lifecycle = new Lifecycle({
  container: new Container({ classes: [SearchIndex, RentalApi] }),
  registry: new Registry(),
});
await lifecycle.start();
tasks.$testReset();
// hide-end
out('journal', journal);

out('tasks.list().map((t) => t.name)', tasks.list().map((t) => t.name)); // what leyyo run alone lists`,
      },
    ],
    nest: '`NestFactory.createApplicationContext(AppModule)` in a script of your own: every module starts, the hooks of the consumers too unless you leave them out by hand.',
  },
  {
    id: 'shutdown',
    principles: ['12f-9'],
    level: 'scale',
    label: 'Shutting down on SIGTERM, also in Kubernetes',
    summary:
      'Node.js ends a process at once on `SIGTERM` when nothing listens to it, so a consumer would never commit its offset and a running job would be cut. So `@leyyo/core` answers the signals itself (since 2.0.98, `shutdownSignals`, a `ShutdownSignals`): once the application runs and nothing else listens to `SIGTERM` or `SIGINT`, the first signal stops every running lifecycle (its drain and shutdown hooks, within `LIFECYCLE_STOP_TIMEOUT_MS`, 30 s) and exits with 0, or 1 when a hook failed; a second signal starts nothing new, and a run of `leyyo run` takes none. Nothing to install for that.\n\n**In Kubernetes.** A pod in Kubernetes wants more, and `@leyyo/app-infra` brings it: its `InfraHost` takes the two signals of `SHUTDOWN_SIGNALS` from its ready hook, before the core looks, and the core steps aside (as it does for a handler of the application registered before the start). Then a signal fails the readiness probe at once, the load balancer gets `INFRA_DRAIN_DELAY_MS` (5 s) to stop sending calls, then the lifecycle stops. `shutdown.isRunning` is `true` from then on. The process exits with 0, or with 1 when a hook failed or the stop took longer than `INFRA_FORCE_EXIT_AFTER_MS` (10 s, counted after the delay). A package whose drain takes long says so with `shutdown.need(owner, ms)`, and a need longer than the force exit is warned about at start with the value to set.\n\n**The deadline of a stop.** `InfraHost` stops the lifecycle with `lifecycle.stop({ deadlineMs })`, the force exit less a margin (a tenth of it, at most 500 ms: 9.5 s with the defaults), and the shorter of it and `LIFECYCLE_STOP_TIMEOUT_MS` holds, so the steps of the stop (the hub, each drain and shutdown hook, the deferred work, the last log flush) share the time the process really has: a hung `@OnDrain` ends with its share, and the `@OnShutdown` hooks after it still close their resources before the force exit cuts the process. Whoever owns the process’s time passes it the same way. Three limits must fit into each other: `LIFECYCLE_STOP_TIMEOUT_MS` (30 s) cuts the drain, `INFRA_FORCE_EXIT_AFTER_MS` ends the process, and Kubernetes’ `terminationGracePeriodSeconds` must be above the delay and the force exit together, or Kubernetes kills the pod first. Never install signal handlers of your own: one registered before the start takes the place of both.\n\n**The order of a stop.** The order of a stop is the start backwards: the drain hooks first, so no new work comes in while the running work ends; then the isolated workers end, and the stop waits for the work still pending that was deferred after an answer (`asl.defer`, `backgroundWork.defer`: an audit write of the last call, and what the packages defer so a stop does not cut it, such as a round of the delayed runner or the webhook sender, a heartbeat write of the scheduler or a sweep), before the shutdown hooks close the stores that work writes to, within its share of the stop (at most a hook’s time and half of what is left), logging what is still pending in one warning (`deferred work still pending at stop`; the work after the answer page, /work-after-the-answer/); then the shutdown hooks close the connections, each in reverse dependency order, so a consumer finishes before the database it writes to closes. A keep-alive connection whose request ends during the shutdown is closed as soon as its answer is sent (`@leyyo/server` 2.0.39), so the drain ends with the last request and the process exits 0.\n\n**The process host.** Neither the core nor `@leyyo/app-infra` touches `process` itself: the signals, the exit, the errors nothing caught (`handleUncaught`) and the uptime go through `processHost` of the core, a `ProcessHost` with five members: `onSignal(signal, listener)` (returns the function that stops listening), `hasSignalListener(signal)` (how the core sees that the application or app-infra already listens, and steps aside), `exit(code)`, `onFatal(listener)` (uncaught exceptions and unhandled rejections) and `uptimeSeconds()`. `nodeProcessHost` is the default and does what `process` did before; `processHost.use(isolateProcessHost)` on an edge runtime gives no signals, an exit that does nothing (the platform ends the isolate), the global `error` and `unhandledrejection` events and the age of the isolate. `InfraHost`, its force exit and the uptime of `/infra/info` run on it (app-infra 2.0.21), so on an isolate app-infra takes no signal and never exits the runtime. Why a port and not `process` directly: the core’s public API must not tie an application to Node.js; the edge runtimes are on the edge runtimes page (/edge-runtimes/).',
    examples: [
      {
        id: 'lifecycle-shutdown',
        title: 'The export job that was cut at every deploy',
        intro:
          'Finance’s CSV export runs for up to 40 seconds, and every deploy cut it in half. The job now says what it needs, and the start warns with the values to set. The fix names the force exit; `LIFECYCLE_STOP_TIMEOUT_MS` (30 s) must be raised with it, or the drain is still cut at 30 s. `@leyyo/app-infra` is installed; its drain delay is short here, and `run` is what its signal handler calls.',
        kind: 'run',
        logs: false,
        code: `// src/exports/export.job.ts
import { config, envSource, logger } from '@leyyo/core';
import { shutdown } from '@leyyo/app-infra';

config.load({ sources: [envSource({ env: { INFRA_DRAIN_DELAY_MS: '50' } })] }); // hide
const lines = logger.$testCapture(); // hide

shutdown.need('velo.shop.ExportJob', 40_000); // what the job says it needs to finish
// hide-start
const warning = lines.find((l) => l.level === 'warn');
out('log (warn)', { message: warning?.message, owner: warning?.fields?.['owner'], fix: warning?.error?.params?.['fix'] ?? warning?.fields?.['fix'] });
// hide-end

// a deploy sends SIGTERM
const exitCode = await shutdown.run('SIGTERM', async () => {
  // readiness failed and the drain delay passed: the lifecycle stops here
  return [];
});
out('exitCode', exitCode);`,
      },
      {
        id: 'lifecycle-kubernetes',
        title: 'The three limits of a service with a scheduler',
        intro:
          'The fleet service’s scheduler waits up to 60 s for its running jobs. The three limits are set from that number, each a little above the one inside it.',
        kind: 'code',
        source: 'app-mono/workspaces/infra/README.md',
        result:
          'a SIGTERM fails readiness, waits 5 s, then the stop has 64.5 s (the force exit less its margin of half a second, the shorter of the two limits); Kubernetes waits 75 s before it kills the pod, so it never does',
        code: `# the environment of the deploy
DEPLOY_ENV=production
INFRA_DRAIN_DELAY_MS=5000
INFRA_FORCE_EXIT_AFTER_MS=65000
LIFECYCLE_STOP_TIMEOUT_MS=65000

# the pod spec
spec:
  terminationGracePeriodSeconds: 75   # above 5 s + 65 s`,
      },
    ],
    nest: '`app.enableShutdownHooks()` listens to the signals; failing readiness first, a delay for the load balancer and a forced exit are code of your own (or Terminus with `gracefulShutdownTimeoutMs`).',
  },
  {
    id: 'extensions',
    level: 'extend',
    label: 'An extension of the lifecycle',
    summary:
      'A package that gives classes a role of its own (listeners of local events, scheduled jobs) does not ask the application to wire them: it adds a lifecycle extension at import. Its `bootstrap` runs at the bootstrap stage before the instances are created (to load what they need from a remote source; a throw fails the start), its `attach(container)` runs after the bootstrap hooks and takes what it needs from the container, and the function it returns detaches everything after the drain hooks. An extension added again by its name replaces the first, so a module loaded twice adds it once. An extension with `isFirst: true` runs its `bootstrap` before those of the others, whatever the import order: it loads values the others may read, as the remote config of `@leyyo/app-config` does (`@leyyo/core` 2.0.332). The others keep the order they were first added in.',
    examples: [
      {
        id: 'lifecycle-extensions',
        title: 'A jobs package that schedules what it finds',
        intro:
          'The jobs package should not ask every application to list its nightly jobs in `main.ts`. `@Nightly` only marks a class; the package adds an extension at import, and the extension finds the marked classes in the container and schedules them.',
        kind: 'run',
        logs: false,
        code: `// a jobs package: src/nightly.ts
import { Container, Injectable, Lifecycle, lifecycleExtensions, OnShutdown, Registry } from '@leyyo/core';

const journal: string[] = [];
const marked = new Set<new () => object>();
const Nightly = () => (value: new () => object, _context: ClassDecoratorContext) => {
  marked.add(value);
};

lifecycleExtensions.add({
  name: 'velo.shop.NightlyJobs',
  async bootstrap() {
    journal.push('extension: bootstrap, before the instances');
  },
  attach(container) {
    const jobs = [...marked].filter((cls) => container.has(cls)).map((cls) => cls.name);
    journal.push(\`extension: scheduled \${jobs.join(', ')}\`);
    return () => journal.push('extension: unscheduled');
  },
});

// the application: src/stock/stock-report.job.ts
@Nightly()
@Injectable()
class StockReport {
  @OnShutdown()
  close() {
    journal.push('StockReport: closed');
  }
}
@Injectable()
class RentalApi {}

const lifecycle = new Lifecycle({ container: new Container({ classes: [StockReport, RentalApi] }), registry: new Registry() }); // hide
await lifecycle.start(); // the start of the application
out('journal', journal);

await lifecycle.stop(); // the stop, at the next deploy
out('journal', journal);`,
      },
    ],
    nest: '`DiscoveryService` of `@nestjs/core` finds the providers with a metadata key in `onModuleInit` of a module of your own; removing what it set up is `onModuleDestroy`.',
  },
  {
    id: 'process',
    level: 'extend',
    label: 'The process: who it is, its environment, and the end of its setup',
    summary:
      'The core knows what the process is from `systemInfo` (`readSystemInfo(main)`: the package.json above the main script, skipping `node_modules`, so a test runner’s own is not taken, with its `name`, `serviceName` without the scope, `version`, `project`, and the versions of the core and Node.js, the host and the start time). It is read on its first use, not when the core loads (`runtimeInfo.read()`; `systemInfo` is a view of it), since an edge isolate has no clock and no I/O while a module loads. `nodeVersion`, `pid` and `hostname` are `undefined` where the runtime has no process (`platform` and `arch` are then `unknown`), and `instance` always names the running instance: the host name, which is the pod’s name in Kubernetes, else an id made once per isolate, `isolate-<8 hex>`. Hub messages, events and leases name the pod with `instance`, and so does the `hostname` field of `/infra/info`.\n\n**Name, version and project.** A bundle has no package.json, so the application gives its name and version itself: `runtimeInfo.use({ name: \'@velo/rentals\', version: \'1.4.0\' })`, before it starts. Its `project` is the project group (`readProject(dir)`, the first that is given: `leyyo.project` of the package.json, the monorepo it is built in, `gateway` for `gateway-mono`, or `project` of `dist/leyyo.summary.json`, which the build writes beside the manifest, since a running image has no monorepo); a package.json of `@velo/rental-service` with `"leyyo": { "project": "rental" }` gives `rental`.\n\n**The environment.** `deployEnvironment(env)` names the environment whose config file is read: `DEPLOY_ENV`, else `NODE_ENV`, a blank value counting as unset, `undefined` with neither: `{ DEPLOY_ENV: "staging", NODE_ENV: "production" }` is `staging`, and with a blank `DEPLOY_ENV` it is `production`. With neither, `deployEnv` of `CommonConfig` is `development`, but `deployEnv` only labels (the logs, metrics and traces) and picks the config file. Every decision reads `deployment.environment` instead: the stated environment, and `production` while neither key is set. That covers the security checks, the hub’s key gate and its commands, the schema at start, the seeds of the migrations and the host-key check of SSH, so a process that forgot the key never opens what production keeps closed. Outside Kubernetes such a process starts with the warning `DEPLOY_ENV is not set: the security checks act as in production`; `npm run dev` of `leyyo new` states `DEPLOY_ENV=development`. In a Kubernetes pod (`KUBERNETES_SERVICE_HOST`, which Kubernetes sets in every pod) the start fails with the developer error `leyyo.core.environment.unset`: a pod states its environment. With `DEPLOY_ENV` set the pod starts; every deployment sets it (in its env or its ConfigMap).\n\n**The end of the setup.** The setup of the process ends when the lifecycle reaches `running` (`isSetupDone()`): before it a broken setup rule stops the start (`setupError` answers a `DeveloperError`), after it code loaded late (a lazy unit) fails only the work that loaded it (`setupError` answers a `LateSetupError` with the same key), so a mistake in code loaded while serving never takes the whole service down. A test that starts a second application in one process sets it back with `$testResetSetup()`.',
    examples: [
      {
        id: 'lifecycle-process-pod',
        title: 'A deployment that forgot DEPLOY_ENV',
        intro:
          'A new staging deployment had no `DEPLOY_ENV`. On a laptop that only warns, and every decision acts as in production; in a pod it stops the start, since a deployment states its environment. Kubernetes sets `KUBERNETES_SERVICE_HOST` in every pod; that is how the core knows.',
        kind: 'run',
        logs: false,
        code: `// src/main.ts, started in a pod with no DEPLOY_ENV
import { type DeveloperError } from '@leyyo/core';
import { testKit } from '@leyyo/test'; // hide

try {
  const pod = await testKit.app({ classes: [], config: { KUBERNETES_SERVICE_HOST: '10.0.0.1' } }); // hide
  await pod.stop(); // hide
} catch (e) {
  out('(e as DeveloperError).code', (e as DeveloperError).code);
}`,
      },
      {
        id: 'lifecycle-process-setup',
        title: 'A setup rule broken before and after the start',
        intro:
          'A package checks a rule of its setup (a unit wired wrong) with `setupError`. Before `running` the error stops the start; once the service serves, the same mistake in code loaded late fails only the work that loaded it.',
        kind: 'run',
        logs: false,
        code: `// a package: what it throws for a broken rule of its setup
import { $testResetSetup, isSetupDone, setupError } from '@leyyo/core';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test'; // hide

@Controller({ path: '/desk' })
class DeskController {}

$testResetSetup(); // hide
out('isSetupDone()', isSetupDone());
out("setupError('velo.shop.bad-unit', 'A unit is broken').name", setupError('velo.shop.bad-unit', 'A unit is broken').name);

const app = await testKit.app({ classes: [DeskController, HttpServerHost] }); // hide
// the service is running now
out('isSetupDone()', isSetupDone());
out("setupError('velo.shop.bad-unit', 'A unit is broken').name", setupError('velo.shop.bad-unit', 'A unit is broken').name);
// hide-start
await app.stop();
$testResetSetup();
// hide-end`,
      },
    ],
    nest: 'Nest reads no package.json and has no notion of a project group or of the end of the setup; `NODE_ENV` is read by your own config module.',
  },
];
