/**
 * The lifecycle stages page (`/platform/lifecycle-stages/`): the states an application goes
 * through, read from inside its hooks, and the way a failing start ends. The diagram and the table
 * of the page are written in the page itself; this file holds its runnable example, run as it is
 * by `npm run examples:generate stages` (`commands/examples.cjs`); its outputs go into
 * `stages.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const STAGES_SECTIONS: readonly PiiSink[] = [
  {
    id: 'run',
    label: 'The stages, seen from the hooks',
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
];
