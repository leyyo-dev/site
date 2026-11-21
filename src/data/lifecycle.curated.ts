/**
 * The lifecycle page (`/platform/lifecycle/`): the stages of an application and the hooks of its
 * classes, in dependency order; a hook that fails or takes too long; tasks run with the
 * application's connections and nothing serving (`leyyo run`). Each example's code is shown as it
 * is written here and run as it is by `npm run examples:generate lifecycle`
 * (`commands/examples.cjs`); its outputs go into `lifecycle.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const LIFECYCLE_SECTIONS: readonly PiiSink[] = [
  {
    id: 'hooks',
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
    id: 'tasks',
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
];
