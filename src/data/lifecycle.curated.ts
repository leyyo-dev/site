/**
 * The lifecycle page (`/lifecycle/`), in four parts: the stages (the table is in the page
 * itself); the hooks of a class in dependency order; a hook that fails or hangs, a start that
 * fails, the order of hooks of one stage, the shutdown on `SIGTERM` and tasks run with the
 * application's connections and nothing serving (`leyyo run`); an extension of the lifecycle. Each example's code is shown as it
 * is written here and run as it is by `npm run examples:generate lifecycle`
 * (`commands/examples.cjs`); its outputs go into `lifecycle.generated.json`. The page draws them
 * `natural` (`src/components/natural.ts`): each `out('label', expr);` is shown as `console.log(expr);`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const LIFECYCLE_SECTIONS: readonly PiiSink[] = [
  {
    id: 'hooks',
    principles: ['12f-9'],
    level: 'beginner',
    label: 'Stages and the hooks of a class',
    summary:
      'An application goes through fixed stages: the config is loaded, `@OnBootstrap` hooks open what the classes need (connections, caches), everything is locked, `@OnReady` hooks start the work, and at the stop `@OnDrain` hooks stop taking new work and let the running one end, then `@OnShutdown` hooks close what is open. Hooks run in the order of the dependencies: a repository opens after its database and closes before it, without a list kept by hand.',
    examples: [
      {
        id: 'lifecycle-hooks',
        title: 'A database, a repository on it and a consumer',
        intro:
          'Each hook writes into `journal` what it did; the classes are listed in no particular order, and nothing else orders them.',
        kind: 'run',
        logs: false,
        code: `import { Container, Inject, Injectable, Lifecycle, OnBootstrap, OnDrain, OnReady, OnShutdown, Registry } from '@leyyo/core';

const journal: string[] = [];

@Injectable()
class Database {
  @OnBootstrap() connect() {
    journal.push('Database: connected');
  }
  @OnShutdown() close() {
    journal.push('Database: closed');
  }
}

@Injectable()
class RentalRepo {
  @Inject(Database) accessor db!: Database;
  @OnBootstrap() warm() {
    journal.push('RentalRepo: cache warmed');
  }
  @OnShutdown() flush() {
    journal.push('RentalRepo: cache flushed');
  }
}

@Injectable()
class ReturnConsumer {
  @Inject(RentalRepo) accessor rentals!: RentalRepo;
  @OnReady() subscribe() {
    journal.push('ReturnConsumer: listening');
  }
  @OnDrain() pause() {
    journal.push('ReturnConsumer: takes nothing new');
  }
}

const lifecycle = new Lifecycle({
  container: new Container({ classes: [ReturnConsumer, RentalRepo, Database] }),
  registry: new Registry(),
});
await lifecycle.start();
out('journal', journal);

await lifecycle.stop();
out('journal', journal);`,
      },
    ],
    nest: '`onModuleInit`, `onApplicationBootstrap`, `beforeApplicationShutdown`, `onModuleDestroy`, in the order of the modules; a provider’s order inside a module follows its constructor parameters, and the shutdown hooks need `enableShutdownHooks()`.',
  },
  {
    id: 'failures',
    level: 'expert',
    label: 'A hook that fails or hangs',
    summary:
      'Every hook has a time limit (10 seconds by default, `timeoutMs` per hook), and the whole stop has one (`LIFECYCLE_STOP_TIMEOUT_MS`). A bootstrap hook that fails or hangs fails the start (a hook past its limit is a `LifecycleTimeoutError`), and what had opened is closed again, so a half-started service never serves. At the stop, a hook that fails is logged and the others still run: one broken close never keeps the rest open.',
    examples: [
      {
        id: 'lifecycle-failures',
        title: 'A search index that never answers',
        intro: 'The database had opened; it is closed again before the start fails.',
        kind: 'run',
        logs: false,
        code: `import { BaseError, Container, Injectable, Lifecycle, OnBootstrap, OnShutdown, Registry } from '@leyyo/core';

const journal: string[] = [];

@Injectable()
class Database {
  @OnBootstrap() connect() {
    journal.push('database connected');
  }
  @OnShutdown() close() {
    journal.push('database closed');
  }
}

@Injectable()
class SearchIndex {
  @OnBootstrap({ timeoutMs: 30 }) async connect() {
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
}

const lifecycle = new Lifecycle({
  container: new Container({ classes: [Database, SearchIndex] }),
  registry: new Registry(),
});

try {
  await lifecycle.start();
} catch (e) {
  out('error', (e as BaseError).name);
}
out('journal', journal);`,
      },
      {
        id: 'lifecycle-failures-stop',
        title: 'A cache that fails to close',
        intro: 'The failure is logged; the database still closes.',
        kind: 'run',
        logs: false,
        code: `import { Container, Injectable, Lifecycle, logger, OnBootstrap, OnShutdown, Registry, ServiceUnavailableError } from '@leyyo/core';

const journal: string[] = [];

@Injectable()
class Database {
  @OnBootstrap() connect() {
    journal.push('database connected');
  }
  @OnShutdown() close() {
    journal.push('database closed');
  }
}

@Injectable()
class PriceCache {
  @OnShutdown() close() {
    throw new ServiceUnavailableError('The cache did not answer');
  }
}

const lifecycle = new Lifecycle({
  container: new Container({ classes: [Database, PriceCache] }),
  registry: new Registry(),
});
await lifecycle.start();
const lines = logger.$testCapture(); // hide

await lifecycle.stop();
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
    level: 'expert',
    label: 'The stage at any moment, and a start that fails',
    summary:
      '`lifecycle.state` tells the stage at any moment, and every hook sees its own: `bootstrap`, `ready`, `draining`, `shutdown`. The start ends in `running`. Before the start it is `define`; after the stop, `shutdown`. A start that fails in any stage before `running` closes what it had opened, and only that: a class whose bootstrap hook never ran is not closed; the start throws the `LifecycleHookError` of the hook and the lifecycle ends in `failed`; a failed or stopped lifecycle never starts again, a new process does.',
    examples: [
      {
        id: 'stages-run',
        title: 'A start and a stop',
        intro: 'What a health endpoint or a test reads.',
        kind: 'run',
        logs: false,
        code: `import { Container, Injectable, Lifecycle, OnReady, Registry } from '@leyyo/core';

@Injectable()
class Shop {
  @OnReady() serve() {}
}

const lifecycle = new Lifecycle({ container: new Container({ classes: [Shop] }), registry: new Registry() });
out('state', lifecycle.state);

await lifecycle.start();
out('state', lifecycle.state);

await lifecycle.stop();
out('state', lifecycle.state);`,
      },
      {
        id: 'stages-run-failed',
        title: 'A start that fails in bootstrap',
        intro:
          'The payment provider does not answer, after the cache opened and before the search index could; only the cache is closed again.',
        kind: 'run',
        logs: false,
        code: `import { BaseError, Container, Inject, Injectable, Lifecycle, OnBootstrap, OnShutdown, Registry, ServiceUnavailableError } from '@leyyo/core';

const journal: string[] = [];

@Injectable()
class Cache {
  @OnBootstrap() open() {
    journal.push('cache opened');
  }
  @OnShutdown() close() {
    journal.push('cache closed');
  }
}

@Injectable()
class Payments {
  @Inject(Cache) accessor cache!: Cache;
  @OnBootstrap() connect() {
    throw new ServiceUnavailableError('The payment provider did not answer');
  }
}

@Injectable()
class Search {
  @Inject(Payments) accessor payments!: Payments;
  @OnBootstrap() open() {
    journal.push('search opened');
  }
  @OnShutdown() close() {
    journal.push('search closed');
  }
}

const lifecycle = new Lifecycle({ container: new Container({ classes: [Cache, Payments, Search] }), registry: new Registry() });

try {
  await lifecycle.start();
} catch (e) {
  out('error', (e as BaseError).name);
}
out('state', lifecycle.state);
out('journal', journal);`,
      },
    ],
    nest: '`app.init()` and `app.close()`; there is no state to read, and a failed start leaves what it had opened to the process exit.',
  },
  {
    id: 'order',
    level: 'expert',
    label: 'The order of the hooks of one stage',
    summary:
      'Inside a stage the hooks run in the order of the dependencies, and backwards at the stop. Where two classes do not depend on each other but one must run first (a class that adds routes to a server that listens in the same stage), the hook says so itself: `@OnReady({ before: [HttpServer] })` or `after: [...]`, without the other class knowing it. A class named there that is not in the container is ignored, so a package can name a class of another package it may run without.',
    examples: [
      {
        id: 'lifecycle-order',
        title: 'Admin routes, added before the server listens',
        intro: 'The server is listed first and nothing depends on anything.',
        kind: 'run',
        logs: false,
        code: `import { Container, Injectable, Lifecycle, OnReady, Registry } from '@leyyo/core';

const journal: string[] = [];

@Injectable()
class HttpServer {
  @OnReady() listen() {
    journal.push('HttpServer: listening');
  }
}
@Injectable()
class AdminRoutes {
  @OnReady({ before: [HttpServer] }) add() {
    journal.push('AdminRoutes: routes added');
  }
}

const lifecycle = new Lifecycle({
  container: new Container({ classes: [HttpServer, AdminRoutes] }),
  registry: new Registry(),
});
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
    level: 'expert',
    label: 'Tasks: the connections, and nothing serving',
    summary:
      'Some work needs the application’s config and connections but is not the application serving: creating indexes, replaying dead letters, a one-off migration. A package or the application defines it as a task; `leyyo run <task> [args]` starts the application for it: the bootstrap hooks open the connections, no server listens and no consumer takes messages, the task runs, and everything closes again. Packages bring their own (`entity.schema`, `core.schema`); `leyyo run` alone lists them with their descriptions (`tasks.list()`).',
    examples: [
      {
        id: 'lifecycle-tasks',
        title: 'Rebuilding the search index of one city',
        intro:
          'Started as `leyyo run velo.shop.reindex izmir`, which asks for the task through `LEYYO_TASK` (a test asks with `tasks.$testRequest`); the process exits when the task ends. The API never listens.',
        kind: 'run',
        logs: false,
        code: `import { Container, Injectable, Lifecycle, OnBootstrap, OnReady, OnShutdown, Registry, tasks } from '@leyyo/core';

const journal: string[] = [];

@Injectable()
class SearchIndex {
  @OnBootstrap() connect() {
    journal.push('SearchIndex: connected');
  }
  @OnShutdown() close() {
    journal.push('SearchIndex: closed');
  }
}

@Injectable()
class RentalApi {
  @OnReady() listen() {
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
const lifecycle = new Lifecycle({
  container: new Container({ classes: [SearchIndex, RentalApi] }),
  registry: new Registry(),
});
await lifecycle.start();
tasks.$testReset(); // hide
out('journal', journal);

out('tasks', tasks.list().map((t) => t.name));`,
      },
    ],
    nest: '`NestFactory.createApplicationContext(AppModule)` in a script of your own: every module starts, the hooks of the consumers too unless you leave them out by hand.',
  },
  {
    id: 'shutdown',
    principles: ['12f-9'],
    level: 'expert',
    label: 'Shutting down on SIGTERM, also in Kubernetes',
    summary:
      'Node.js ends a process at once on `SIGTERM` when nothing listens to it, so a consumer would never commit its offset and a running job would be cut. So `@leyyo/core` answers the signals itself (since 2.0.98, `shutdownSignals`, a `ShutdownSignals`): once the application runs and nothing else listens to `SIGTERM` or `SIGINT`, the first signal stops every running lifecycle (its drain and shutdown hooks, within `LIFECYCLE_STOP_TIMEOUT_MS`, 30 s) and exits with 0, or 1 when a hook failed; a second signal starts nothing new, and a run of `leyyo run` takes none. Nothing to install for that. A pod in Kubernetes wants more, and `@leyyo/app-infra` brings it: its `InfraHost` takes the two signals of `SHUTDOWN_SIGNALS` from its ready hook, before the core looks, and the core steps aside (as it does for a handler of the application registered before the start). Then a signal fails the readiness probe at once, the load balancer gets `INFRA_DRAIN_DELAY_MS` (5 s) to stop sending calls, then the lifecycle stops. `shutdown.isRunning` is `true` from then on. The process exits with 0, or with 1 when a hook failed or the stop took longer than `INFRA_FORCE_EXIT_AFTER_MS` (10 s, counted after the delay). A package whose drain takes long says so with `shutdown.need(owner, ms)`, and a need longer than the force exit is warned about at start with the value to set. Three limits must fit into each other: `LIFECYCLE_STOP_TIMEOUT_MS` (30 s) cuts the drain, `INFRA_FORCE_EXIT_AFTER_MS` ends the process, and Kubernetes’ `terminationGracePeriodSeconds` must be above the delay and the force exit together, or Kubernetes kills the pod first. Never install signal handlers of your own: one registered before the start takes the place of both. A known issue, measured with the Node.js provider of `@leyyo/server` (open as server-370 of leyyo/common-mono): a keep-alive connection whose request ends during the shutdown stays open until the server’s `drainTimeoutMs` (10 s), which equals the limit of the drain hook of `HttpServerHost`, so the request completes but the hook is reported as late and the process exits with 1 after about 10 s.',
    examples: [
      {
        id: 'lifecycle-shutdown',
        title: 'An export that needs longer than the pod is given',
        intro:
          'With `@leyyo/app-infra` installed; its drain delay is short here, and `run` is what its signal handler calls. The fix names the force exit; `LIFECYCLE_STOP_TIMEOUT_MS` (30 s) must be raised with it, or the drain is still cut at 30 s.',
        kind: 'run',
        logs: false,
        code: `import { config, envSource, logger } from '@leyyo/core';
import { shutdown } from '@leyyo/app-infra';

config.load({ sources: [envSource({ env: { INFRA_DRAIN_DELAY_MS: '50' } })] }); // a short delay for the page; the force exit stays 10 s
const lines = logger.$testCapture(); // hide

shutdown.need('velo.shop.ExportJob', 40_000); // what the job says it needs to finish
// hide-start
const warning = lines.find((l) => l.level === 'warn');
out('log (warn)', { message: warning?.message, owner: warning?.fields?.['owner'], fix: warning?.error?.params?.['fix'] ?? warning?.fields?.['fix'] });
// hide-end

const exitCode = await shutdown.run('SIGTERM', async () => {
  // readiness failed and the drain delay passed: the lifecycle stops here
  return [];
});
out('exitCode', exitCode);`,
      },
      {
        id: 'lifecycle-kubernetes',
        title: 'The limits of a service with a scheduler',
        intro: 'The scheduler waits up to 60 s for its running runs; the three limits follow it.',
        kind: 'code',
        source: 'app-mono/workspaces/infra/README.md',
        result:
          'a SIGTERM fails readiness, waits 5 s, then the drain has 65 s; Kubernetes waits 75 s before it kills the pod, so it never does',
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
    level: 'guru',
    label: 'An extension of the lifecycle',
    summary:
      'A package that gives classes a role of its own (listeners of local events, scheduled jobs) does not ask the application to wire them: it adds a lifecycle extension at import. Its `bootstrap` runs at the bootstrap stage before the instances are created (to load what they need from a remote source; a throw fails the start), its `attach(container)` runs after the bootstrap hooks and takes what it needs from the container, and the function it returns detaches everything after the drain hooks. An extension added again by its name replaces the first, so a module loaded twice adds it once.',
    examples: [
      {
        id: 'lifecycle-extensions',
        title: 'Nightly jobs, found by a decorator of the package',
        intro:
          '`@Nightly` only marks a class; the extension finds the marked ones in the container.',
        kind: 'run',
        logs: false,
        code: `import { Container, Injectable, Lifecycle, lifecycleExtensions, OnShutdown, Registry } from '@leyyo/core';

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

@Nightly()
@Injectable()
class StockReport {
  @OnShutdown() close() {
    journal.push('StockReport: closed');
  }
}
@Injectable()
class RentalApi {}

const lifecycle = new Lifecycle({ container: new Container({ classes: [StockReport, RentalApi] }), registry: new Registry() });
await lifecycle.start();
out('journal', journal);

await lifecycle.stop();
out('journal', journal);`,
      },
    ],
    nest: '`DiscoveryService` of `@nestjs/core` finds the providers with a metadata key in `onModuleInit` of a module of your own; removing what it set up is `onModuleDestroy`.',
  },
  {
    id: 'process',
    level: 'guru',
    label: 'The process: who it is, its environment, and the end of its setup',
    summary:
      'At import the core reads what the process is: `systemInfo` (`readSystemInfo(main)`: the package.json above the main script, skipping `node_modules`, so a test runner’s own is not taken, with its `name`, `serviceName` without the scope, `version`, `project`, and the versions of the core and Node.js, the host and the start time). Its `project` is the project group (`readProject(dir)`, the first that is given: `leyyo.project` of the package.json, the monorepo it is built in, `gateway` for `gateway-mono`, or `project` of `dist/leyyo.manifest.json`, since a running image has no monorepo). `deployEnvironment(env)` names the environment whose config file is read: `DEPLOY_ENV`, else `NODE_ENV`, a blank value counting as unset, `undefined` with neither. With neither, `deployEnv` of `CommonConfig` is `development`, which only a developer machine may leave so: in a Kubernetes pod (`KUBERNETES_SERVICE_HOST`, which Kubernetes sets in every pod) the start fails with the developer error `leyyo.core.environment.unset`, since a pod running as `development` without saying so would make the entity schema at start and loosen the development checks. With `DEPLOY_ENV` set the pod starts; every deployment sets it (in its env or its ConfigMap). The setup of the process ends when the lifecycle reaches `running` (`isSetupDone()`): before it a broken setup rule stops the start (`setupError` answers a `DeveloperError`), after it code loaded late (a lazy unit) fails only the work that loaded it (`setupError` answers a `LateSetupError` with the same key). A test that starts a second application in one process sets it back with `$testResetSetup()`.',
    examples: [
      {
        id: 'lifecycle-process',
        title: 'The project group of a service',
        intro:
          'A package.json in a folder of its own, as an application outside a monorepo has it.',
        kind: 'run',
        logs: false,
        code: `import { readProject } from '@leyyo/core';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'velo-'));
writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: '@velo/rental-service', leyyo: { project: 'rental' } }));

out('project', readProject(dir));`,
      },
      {
        id: 'lifecycle-process-env',
        title: 'The environment of a deploy',
        intro: 'A blank `DEPLOY_ENV` does not hide `NODE_ENV`.',
        kind: 'run',
        logs: false,
        code: `import { deployEnvironment } from '@leyyo/core';

out('environment', deployEnvironment({ DEPLOY_ENV: 'staging', NODE_ENV: 'production' }));
out('environment', deployEnvironment({ DEPLOY_ENV: ' ', NODE_ENV: 'production' }));`,
      },
      {
        id: 'lifecycle-process-pod',
        title: 'A pod deployed without DEPLOY_ENV',
        intro: '`KUBERNETES_SERVICE_HOST` is what Kubernetes sets in the pod.',
        kind: 'run',
        logs: false,
        code: `import { type DeveloperError } from '@leyyo/core';
import { testKit } from '@leyyo/test';

try {
  const pod = await testKit.app({ classes: [], config: { KUBERNETES_SERVICE_HOST: '10.0.0.1' } });
  await pod.stop(); // hide
} catch (e) {
  out('error', (e as DeveloperError).code);
}`,
      },
      {
        id: 'lifecycle-process-setup',
        title: 'A setup rule broken before and after the start',
        intro:
          'What a package throws when a rule of its setup is broken: before `running` it stops the start, after it only the work that loaded the code.',
        kind: 'run',
        logs: false,
        code: `import { $testResetSetup, isSetupDone, setupError } from '@leyyo/core';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test';

@Controller({ path: '/desk' })
class DeskController {}

$testResetSetup(); // hide
out('isSetupDone', isSetupDone());
out('error', setupError('velo.shop.bad-unit', 'A unit is broken').name);

const app = await testKit.app({ classes: [DeskController, HttpServerHost] });
out('isSetupDone', isSetupDone());
out('error', setupError('velo.shop.bad-unit', 'A unit is broken').name);
// hide-start
await app.stop();
$testResetSetup();
// hide-end`,
      },
    ],
    nest: 'Nest reads no package.json and has no notion of a project group or of the end of the setup; `NODE_ENV` is read by your own config module.',
  },
];
