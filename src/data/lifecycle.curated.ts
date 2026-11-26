/**
 * The lifecycle page (`/lifecycle/`), in four parts: the stages (the table is in the page
 * itself); the hooks of a class in dependency order; a hook that fails or hangs, a start that
 * fails, the order of hooks of one stage, the shutdown on `SIGTERM` and tasks run with the
 * application's connections and nothing serving (`leyyo run`); an extension of the lifecycle. Each example's code is shown as it
 * is written here and run as it is by `npm run examples:generate lifecycle`
 * (`commands/examples.cjs`); its outputs go into `lifecycle.generated.json`.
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
        intro: 'Each hook writes down what it did; nothing else orders them.',
        kind: 'run',
        logs: false,
        code: `import { Container, Inject, Injectable, Lifecycle, OnBootstrap, OnDrain, OnReady, OnShutdown, Registry } from '@leyyo/core';

const steps: string[] = [];

@Injectable()
class Database {
  @OnBootstrap() connect() {
    steps.push('Database: connected');
  }
  @OnShutdown() close() {
    steps.push('Database: closed');
  }
}

@Injectable()
class RentalRepo {
  @Inject(Database) accessor db!: Database;
  @OnBootstrap() warm() {
    steps.push('RentalRepo: cache warmed');
  }
  @OnShutdown() flush() {
    steps.push('RentalRepo: cache flushed');
  }
}

@Injectable()
class ReturnConsumer {
  @Inject(RentalRepo) accessor rentals!: RentalRepo;
  @OnReady() subscribe() {
    steps.push('ReturnConsumer: listening');
  }
  @OnDrain() pause() {
    steps.push('ReturnConsumer: takes nothing new');
  }
}

const lifecycle = new Lifecycle({
  container: new Container({ classes: [ReturnConsumer, RentalRepo, Database] }),
  registry: new Registry(),
});
await lifecycle.start();
steps.push('--- running ---');
await lifecycle.stop();
out('what happened', steps);`,
      },
    ],
    nest: '`onModuleInit`, `onApplicationBootstrap`, `beforeApplicationShutdown`, `onModuleDestroy`, in the order of the modules; a provider’s order inside a module follows its constructor parameters, and the shutdown hooks need `enableShutdownHooks()`.',
  },
  {
    id: 'failures',
    level: 'expert',
    label: 'A hook that fails or hangs',
    summary:
      'Every hook has a time limit (10 seconds by default, `timeoutMs` per hook), and the whole stop has one (`LIFECYCLE_STOP_TIMEOUT_MS`). A bootstrap hook that fails or hangs fails the start, and what had opened is closed again, so a half-started service never serves. At the stop, a hook that fails is logged and the others still run: one broken close never keeps the rest open.',
    examples: [
      {
        id: 'lifecycle-failures',
        title: 'A search index that never answers, a cache that fails to close',
        intro: 'Two applications: one that can not start, one that stops with a failing hook.',
        kind: 'run',
        logs: false,
        code: `import { Container, Injectable, Lifecycle, logger, OnBootstrap, OnShutdown, Registry, ServiceUnavailableError } from '@leyyo/core';

const steps: string[] = [];

@Injectable()
class Database {
  @OnBootstrap() connect() {
    steps.push('Database: connected');
  }
  @OnShutdown() close() {
    steps.push('Database: closed');
  }
}

@Injectable()
class SearchIndex {
  @OnBootstrap({ timeoutMs: 30 }) async connect() {
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
}

const first = new Lifecycle({
  container: new Container({ classes: [Database, SearchIndex] }),
  registry: new Registry(),
});
const failed = await first.start().then(
  () => 'started',
  (e: unknown) => (e as { name: string }).name,
);
out('a start that hangs', { result: failed, steps: [...steps] });

steps.length = 0;
@Injectable()
class PriceCache {
  @OnShutdown() close() {
    throw new ServiceUnavailableError('The cache did not answer');
  }
}
const second = new Lifecycle({
  container: new Container({ classes: [Database, PriceCache] }),
  registry: new Registry(),
});
await second.start();
const lines = logger.$testCapture();
await second.stop();
out('a stop with a failing hook', {
  steps,
  logged: lines.filter((l) => l.level === 'error').map((l) => ({ message: l.message, error: l.error?.name })),
});`,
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
      '`lifecycle.state` tells the stage at any moment, and every hook sees its own: `bootstrap`, `ready`, `draining`, `shutdown`. The start ends in `running`. A start that fails in any stage before `running` closes what it had opened, and only that: a class whose bootstrap hook never ran is not closed; the lifecycle ends in `failed`; a failed or stopped lifecycle never starts again, a new process does.',
    examples: [
      {
        id: 'stages-run',
        title: 'A start and a stop, and a start that fails',
        intro:
          'In the second application the payment provider does not answer at bootstrap, after the cache opened and before the search index could.',
        kind: 'run',
        logs: false,
        code: `import { Container, Inject, Injectable, Lifecycle, OnBootstrap, OnDrain, OnReady, OnShutdown, Registry, ServiceUnavailableError } from '@leyyo/core';

const seen: string[] = [];
let lifecycle: Lifecycle;

@Injectable()
class Shop {
  @OnBootstrap() open() {
    seen.push(\`@OnBootstrap sees \${lifecycle.state}\`);
  }
  @OnReady() serve() {
    seen.push(\`@OnReady sees \${lifecycle.state}\`);
  }
  @OnDrain() finish() {
    seen.push(\`@OnDrain sees \${lifecycle.state}\`);
  }
  @OnShutdown() close() {
    seen.push(\`@OnShutdown sees \${lifecycle.state}\`);
  }
}

lifecycle = new Lifecycle({ container: new Container({ classes: [Shop] }), registry: new Registry() });
seen.push(\`before the start: \${lifecycle.state}\`);
await lifecycle.start();
seen.push(\`after the start: \${lifecycle.state}\`);
await lifecycle.stop();
seen.push(\`after the stop: \${lifecycle.state}\`);
out('one application', seen);

@Injectable()
class Cache {
  @OnBootstrap() open() {
    seen.push('Cache: opened');
  }
  @OnShutdown() close() {
    seen.push('Cache: closed again');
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
    seen.push('Search: opened');
  }
  @OnShutdown() close() {
    seen.push('Search: closed again');
  }
}
seen.length = 0;
const second = new Lifecycle({ container: new Container({ classes: [Cache, Payments, Search] }), registry: new Registry() });
const failed = await second.start().then(
  () => 'started',
  (e: unknown) => (e as { name: string }).name,
);
out('a start that fails in bootstrap', { error: failed, state: second.state, steps: seen });`,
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

const steps: string[] = [];

@Injectable()
class HttpServer {
  @OnReady() listen() {
    steps.push('HttpServer: listening');
  }
}
@Injectable()
class AdminRoutes {
  @OnReady({ before: [HttpServer] }) add() {
    steps.push('AdminRoutes: routes added');
  }
}

const lifecycle = new Lifecycle({
  container: new Container({ classes: [HttpServer, AdminRoutes] }),
  registry: new Registry(),
});
await lifecycle.start();
await lifecycle.stop();
out('the ready stage', steps);`,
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
      'Some work needs the application’s config and connections but is not the application serving: creating indexes, replaying dead letters, a one-off migration. A package or the application defines it as a task; `leyyo run <task> [args]` starts the application for it: the bootstrap hooks open the connections, no server listens and no consumer takes messages, the task runs, and everything closes again. Packages bring their own (`entity.schema`); `leyyo run` alone lists them.',
    examples: [
      {
        id: 'lifecycle-tasks',
        title: 'Rebuilding the search index of one city',
        intro:
          '`$testRequest` is what a test calls; `leyyo run velo.shop.reindex izmir` gives the same request through `LEYYO_TASK`, and its process exits when the task ends.',
        kind: 'run',
        logs: false,
        code: `import { Container, Injectable, Lifecycle, OnBootstrap, OnReady, OnShutdown, Registry, tasks } from '@leyyo/core';

const steps: string[] = [];

@Injectable()
class SearchIndex {
  @OnBootstrap() connect() {
    steps.push('SearchIndex: connected');
  }
  @OnShutdown() close() {
    steps.push('SearchIndex: closed');
  }
}

@Injectable()
class RentalApi {
  @OnReady() listen() {
    steps.push('RentalApi: listening'); // never in a task run
  }
}

tasks.define({
  name: 'velo.shop.reindex',
  description: 'Rebuilds the search index of the bikes of a city.',
  async run(args) {
    steps.push(\`task: reindexed the bikes of \${args[0] ?? 'every city'}\`);
  },
});

tasks.$testRequest('velo.shop.reindex', ['izmir']);
const lifecycle = new Lifecycle({
  container: new Container({ classes: [SearchIndex, RentalApi] }),
  registry: new Registry(),
});
await lifecycle.start();
tasks.$testReset();
out('the run', steps);
out('leyyo run lists', tasks.list().map((t) => ({ name: t.name, description: t.description })));`,
      },
    ],
    nest: '`NestFactory.createApplicationContext(AppModule)` in a script of your own: every module starts, the hooks of the consumers too unless you leave them out by hand.',
  },
  {
    id: 'shutdown',
    principles: ['12f-9'],
    level: 'expert',
    label: 'Shutting down on SIGTERM, in Kubernetes',
    summary:
      'With `@leyyo/app-infra`, a `SIGTERM` (Kubernetes replacing a pod) or `SIGINT` (the two of `SHUTDOWN_SIGNALS`, on which `InfraHost` listens once the service is ready) starts the shutdown: the readiness probe fails at once, the load balancer gets `INFRA_DRAIN_DELAY_MS` (5 s) to stop sending calls, then the lifecycle stops. The process exits with 0, or with 1 when a hook failed or the stop took longer than `INFRA_FORCE_EXIT_AFTER_MS` (10 s, counted after the delay). A package whose drain takes long says so with `shutdown.need(owner, ms)`, and a need longer than the force exit is warned about at start with the value to set. Three limits must fit into each other: `LIFECYCLE_STOP_TIMEOUT_MS` (30 s) cuts the drain, `INFRA_FORCE_EXIT_AFTER_MS` ends the process, and Kubernetes’ `terminationGracePeriodSeconds` must be above the delay and the force exit together, or Kubernetes kills the pod first. Never install signal handlers of your own.',
    examples: [
      {
        id: 'lifecycle-shutdown',
        title: 'An export that needs longer than the pod is given',
        intro:
          'The drain delay is short here; `run` is what the signal handler of `@leyyo/app-infra` calls. The fix names the force exit; `LIFECYCLE_STOP_TIMEOUT_MS` (30 s) must be raised with it, or the drain is still cut at 30 s.',
        kind: 'run',
        logs: false,
        code: `import { config, envSource, logger } from '@leyyo/core';
import { shutdown } from '@leyyo/app-infra';

config.load({ sources: [envSource({ env: { INFRA_DRAIN_DELAY_MS: '50' } })] }); // a short delay for the page; the force exit stays 10 s
const lines = logger.$testCapture();

shutdown.need('velo.shop.ExportJob', 40_000); // what the job says it needs to finish
out(
  'warned at start',
  lines.filter((l) => l.level === 'warn').map((l) => ({ message: l.message, owner: l.fields?.['owner'], fix: l.error?.params?.['fix'] ?? l.fields?.['fix'] })),
);

const steps: string[] = [];
const started = Date.now();
const code = await shutdown.run('SIGTERM', async () => {
  steps.push(\`the lifecycle stops after the drain delay: \${Date.now() - started >= 50 ? 'yes' : 'no'}\`);
  return [];
});
out('the shutdown', { isRunning: shutdown.isRunning, steps, exitCode: code });`,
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

const steps: string[] = [];
const marked = new Set<new () => object>();
const Nightly = () => (value: new () => object, _context: ClassDecoratorContext) => {
  marked.add(value);
};

lifecycleExtensions.add({
  name: 'velo.shop.NightlyJobs',
  async bootstrap() {
    steps.push('extension: bootstrap, before the instances');
  },
  attach(container) {
    const jobs = [...marked].filter((cls) => container.has(cls)).map((cls) => cls.name);
    steps.push(\`extension: scheduled \${jobs.join(', ')}\`);
    return () => steps.push('extension: unscheduled');
  },
});

@Nightly()
@Injectable()
class StockReport {
  @OnShutdown() close() {
    steps.push('StockReport: closed');
  }
}
@Injectable()
class RentalApi {}

const lifecycle = new Lifecycle({ container: new Container({ classes: [StockReport, RentalApi] }), registry: new Registry() });
await lifecycle.start();
steps.push('--- running ---');
await lifecycle.stop();
out('what happened', steps);`,
      },
    ],
    nest: '`DiscoveryService` of `@nestjs/core` finds the providers with a metadata key in `onModuleInit` of a module of your own; removing what it set up is `onModuleDestroy`.',
  },
  {
    id: 'process',
    level: 'guru',
    label: 'The process: who it is, its environment, and the end of its setup',
    summary:
      'At import the core reads what the process is: `systemInfo` (`readSystemInfo(main)`: the package.json above the main script, skipping `node_modules`, so a test runner’s own is not taken, with its `name`, `serviceName` without the scope, `version`, `project`, and the versions of the core and Node.js, the host and the start time). Its `project` is the project group (`readProject(dir)`, the first that is given: `leyyo.project` of the package.json, the monorepo it is built in, `gateway` for `gateway-mono`, or `project` of `dist/leyyo.manifest.json`, since a running image has no monorepo). `deployEnvironment(env)` names the environment whose config file is read: `DEPLOY_ENV`, else `NODE_ENV`, a blank value counting as unset. With neither, `deployEnv` of `CommonConfig` is `development`, which only a developer machine may leave so: in a Kubernetes pod (`KUBERNETES_SERVICE_HOST`, which Kubernetes sets in every pod) the start fails with the developer error `leyyo.core.environment.unset`, since a pod running as `development` without saying so would make the entity schema at start and loosen the development checks. Every deployment sets `DEPLOY_ENV` (in its env or its ConfigMap). The setup of the process ends when the lifecycle reaches `running` (`isSetupDone()`): before it a broken setup rule stops the start (`setupError` answers a `DeveloperError`), after it code loaded late (a lazy unit) fails only the work that loaded it (`setupError` answers a `LateSetupError` with the same key). A test that starts a second application in one process sets it back with `$testResetSetup()`.',
    examples: [
      {
        id: 'lifecycle-process',
        title: 'The project of a package, the environment, the setup before and after',
        intro:
          'A package.json in a folder of its own, as an application outside a monorepo has it.',
        kind: 'run',
        logs: false,
        code: `import { $testResetSetup, deployEnvironment, type DeveloperError, isSetupDone, readProject, setupError } from '@leyyo/core';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'velo-'));
writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: '@velo/rental-service', leyyo: { project: 'rental' } }));
out('the project group', readProject(dir));

out('the environment', {
  'DEPLOY_ENV=staging, NODE_ENV=production': deployEnvironment({ DEPLOY_ENV: 'staging', NODE_ENV: 'production' }),
  'DEPLOY_ENV= (blank), NODE_ENV=production': deployEnvironment({ DEPLOY_ENV: ' ', NODE_ENV: 'production' }),
  'neither': deployEnvironment({}) ?? null,
});

const startInPod = async (env: Record<string, string>) => {
  try {
    const pod = await testKit.app({ classes: [], config: { KUBERNETES_SERVICE_HOST: '10.0.0.1', ...env } });
    await pod.stop();
    return 'started';
  } catch (e) {
    return (e as DeveloperError).code;
  }
};
out('a start in a pod', { neither: await startInPod({}), 'DEPLOY_ENV=production': await startInPod({ DEPLOY_ENV: 'production' }) });

@Controller({ path: '/desk' })
class DeskController {}

$testResetSetup();
const before = { isSetupDone: isSetupDone(), error: setupError('velo.shop.bad-unit', 'A unit is broken').name };
const app = await testKit.app({ classes: [DeskController, HttpServerHost] });
const after = { isSetupDone: isSetupDone(), error: setupError('velo.shop.bad-unit', 'A unit is broken').name };
await app.stop();
$testResetSetup();
out('the setup', { before, after });`,
      },
    ],
    nest: 'Nest reads no package.json and has no notion of a project group or of the end of the setup; `NODE_ENV` is read by your own config module.',
  },
];
