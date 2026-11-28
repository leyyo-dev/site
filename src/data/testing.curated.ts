/**
 * The testing page (`/test-kit/`), in four parts: the test kit of leyyo/test-mono (an application for a
 * test, a provider replaced, endpoints called through the whole pipeline with or without HTTP,
 * failures checked by their class), model factories, and the Velo dictionary every sample draws
 * from. Each example's code is shown as it is written here and run as it is by
 * `npm run examples:generate testing` (`commands/examples.cjs`); its outputs go into
 * `testing.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const TESTING_SECTIONS: readonly PiiSink[] = [
  {
    id: 'app',
    principles: ['12f-10'],
    level: 'build',
    label: 'An application for a test',
    summary:
      "`testKit.app` builds and starts the application as production would, with the config given to the test (the only source: no environment variable leaks in) and the providers it replaces. `call(Controller, method, input)` runs an endpoint through the whole pipeline, middleware and input and output included, without a server; `inject` sends a request to the in-memory HTTP server. A call never throws: its result is checked, and `testKit.assertFailure` checks a failure by its class and params, the way a client tells errors apart. It reads the outcome through `testKit.errorOf`: the error of a failed call result, of an HTTP reply of 400 or more (revived from its body by its name, else the `HttpError` of its status, so an empty 500 fails too), of a fetch `Response` by its status (since 2.0.25 of `@leyyo/test`; before, a 500 `Response` passed as a success), or a thrown value; `assertSuccess` is the opposite. The environment comes from the config of the test, else from the process (Vitest sets `NODE_ENV=test`); an application that states none runs with the security of production (a route without security closed, the metrics behind their token) and its start logs a warning, so a script or an example gives `config: { DEPLOY_ENV: 'development' }` to run as a developer machine. `stop()` puts every state of every package back. The application serves only what its `classes` list: the hosts of the server, WebSocket, gRPC, GraphQL, the scheduler, the brokers and the API documents take their controllers, resolvers, jobs and listeners from the application’s container, so a class the test file only imports is not served; list it among `classes` (a test that relied on an imported controller being served now gets 404 or no handler).",
    examples: [
      {
        id: 'testing-app',
        title: 'A rental that does not exist, with the repository replaced',
        intro:
          'The repository is replaced by two stored rentals; the test calls the endpoint and asserts the failure by its class.',
        kind: 'run',
        logs: false,
        code: `import { Config, config, defineNamespace, Field, Inject, Injectable, Input, NotFoundError, Output } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test';
import { Public } from '@leyyo/security';

const FQN = defineNamespace('velo.shop');

@Config(FQN, { prefix: 'RENTALS' })
class RentalsConfig {
  @Field("'EUR' | 'TRY'") currency: 'EUR' | 'TRY' = 'EUR';
}

interface Rental {
  id: string;
  hours: number;
}

@Injectable()
class RentalRepo {
  find(_id: string): Rental | undefined {
    return undefined; // the database query of the service
  }
}

class RentalIdDto {
  @Field('leyyo.core.PlainText') id!: string;
}
class RentalView {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') total!: string;
}

@Controller({ path: '/rentals' })
@Public()
class RentalsController {
  @Inject(RentalRepo) accessor repo!: RentalRepo;
  @Get('/:id')
  @Input(RentalIdDto)
  @Output(RentalView)
  get(input: RentalIdDto): RentalView {
    const rental = this.repo.find(input.id);
    if (rental === undefined) {
      throw new NotFoundError({ entity: 'rental', id: input.id });
    }
    return Object.assign(new RentalView(), {
      id: rental.id,
      total: \`\${rental.hours * 9} \${config.get(RentalsConfig).currency}\`,
    });
  }
}

const stored = new Map([['r-1042', { id: 'r-1042', hours: 3 }]]);
const app = await testKit.app({
  classes: [RentalsController, RentalRepo, HttpServerHost],
  config: { RENTALS_CURRENCY: 'TRY' },
  overrides: [{ key: RentalRepo, provider: { useValue: { find: (id: string) => stored.get(id) } } }],
});

const found = await app.call(RentalsController, 'get', { id: 'r-1042' });
if (found.ok) out('rental', found.body);

const missing = await app.call(RentalsController, 'get', { id: 'r-9' });
testKit.assertFailure(missing, NotFoundError, { entity: 'rental' });
out('params', testKit.errorOf(missing)?.params);

const reply = await app.inject({ method: 'GET', path: '/rentals/r-9' });
testKit.assertFailure(reply, NotFoundError);
out('status', reply.status);
await app.stop(); // hide`,
      },
    ],
    nest: '`Test.createTestingModule({ providers }).overrideProvider(...).compile()`, then `app.init()`; a handler is called as a method, without its guards and pipes, or through supertest and a real port.',
  },
  {
    id: 'factories',
    level: 'build',
    label: 'Model factories',
    summary:
      'A factory builds valid records with fake values: one, or `count(n)`, with states (`paid`, `trashed`) applied in order and overrides that win last, an object or a function of the built record. `create()` saves them through `persist` in one call. The sequence starts at 1 again with the resets of a test, so a run gives the same records every time.',
    examples: [
      {
        id: 'testing-factories',
        title: 'Rentals, open and paid',
        intro: '`index` is the place in the call, `sequence` counts across the calls.',
        kind: 'run',
        logs: false,
        code: `import { defineFactory } from '@leyyo/test';

interface Rental {
  id: string;
  hours: number;
  status: 'open' | 'paid';
  paidAt?: string;
}

const rentals = defineFactory<Rental, 'paid'>({
  build: ({ index, sequence }) => ({ id: \`r-\${sequence}\`, hours: 1 + index, status: 'open' }),
  states: { paid: (rental) => ({ ...rental, status: 'paid', paidAt: '2026-11-21T10:00:00Z' }) },
});

const open = rentals.make();
out('open', open);

const paid = rentals.count(2).state('paid').make();
out('paid', paid);`,
      },
      {
        id: 'testing-factories-create',
        title: 'Rentals saved for a test',
        intro:
          '`create()` builds them and hands them to `persist` in one call; an override is an object, or a function of the built record.',
        kind: 'run',
        logs: false,
        code: `import { defineFactory } from '@leyyo/test';

interface Rental {
  id: string;
  hours: number;
  status: 'open' | 'paid';
}

const table: Rental[] = [];
const rentals = defineFactory<Rental>({
  build: ({ index, sequence }) => ({ id: \`r-\${sequence}\`, hours: 1 + index, status: 'open' }),
  persist: async (records) => {
    table.push(...records);
  },
});

const long = rentals.make((rental) => ({ hours: rental.hours * 10 }));
out('long', long);

await rentals.count(2).create({ status: 'paid' });
out('table', table);`,
      },
    ],
    nest: 'Nothing built in: fixtures written by hand, or a factory library of your own.',
  },
  {
    id: 'calls',
    level: 'scale',
    label: 'Settings, context values and the logs of a call',
    summary:
      'A test sets what the call depends on and reads what it left behind. `settings` of `testKit.app` are loaded like a settings server, so a value the section’s rules refuse stops the start, as it would in production. `call(..., { values })` runs the call with context fields set (a tenant, a user), as the middleware would have set them. The lines the application wrote are in `app.logs`, masked as the writers get them, so a test checks that a warning was logged, or that a password never was.',
    examples: [
      {
        id: 'testing-calls',
        title: 'A late fee that depends on settings and the tenant',
        intro:
          'The fee comes from settings, the tenant from the context; the service logs every fee it charges, with a card number that must never be written.',
        kind: 'run',
        logs: false,
        code: `import { defineAslRules, defineNamespace, Field, Input, logger, Output, Settings, settings } from '@leyyo/core';
import { Post } from '@leyyo/common-http';
import { Public } from '@leyyo/security';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test';

const FQN = defineNamespace('velo.shop');

@Settings(FQN)
class FeeSettings {
  @Field('leyyo.core.Integer') lateFeeEur = 5;
}
const shopCtx = defineAslRules<{ tenantId: string }>(FQN.of('FeeCtx'), { tenantId: 'leyyo.core.PlainText' });

class LateDto {
  @Field('leyyo.core.Integer') minutes!: number;
}
class FeeView {
  @Field('leyyo.core.Integer') fee!: number;
}
@Controller({ path: '/fees' })
@Public()
class FeeController {
  @Post('/late')
  @Input(LateDto)
  @Output(FeeView)
  charge(input: LateDto): FeeView {
    const fee = input.minutes > 15 ? settings.get(FeeSettings).lateFeeEur : 0;
    logger.named('velo.shop.FeeService').info('late fee', { tenant: shopCtx.tenantId, fee, card: '4111 1111 1111 1111' });
    return { fee };
  }
}

const app = await testKit.app({
  classes: [FeeController, HttpServerHost],
  config: { LOG_PII_KEYS: 'card' }, // as the deploy sets it
  settings: { 'velo.shop.FeeSettings': { lateFeeEur: 7 } },
});

const result = await app.call(FeeController, 'charge', { minutes: 40 }, { values: [[shopCtx.tokens.tenantId, 'izmir']] });
if (result.ok) out('charged', result.body);

const line = app.logs.find((l) => l.logger === 'velo.shop.FeeService');
out('logged', line?.fields);
await app.stop(); // hide`,
      },
    ],
    nest: 'Settings and context are code of your own in each test; the logs go to the console unless the logger is replaced with a spy.',
  },
  {
    id: 'fake-server',
    level: 'scale',
    label: 'A fake server for a client under test',
    summary:
      'A client of a third party (a payment provider, an LLM) is tested against a real HTTP server on `127.0.0.1` and a free port, `testKit.httpServer(handler)`: every request is kept in `server.requests` (method, path, query, headers, the body parsed), and the handler answers as the third party would, including its failures. The client goes through its real provider and its real network code, so a header it forgot or a body it encodes wrongly is caught, which a mock of the client would hide.',
    examples: [
      {
        id: 'testing-fake-server',
        title: 'The payment provider, played by a fake server',
        intro:
          'The client under test sends two charges; the fake accepts the first and declines the second, as the provider would.',
        kind: 'run',
        logs: false,
        code: `import { BaseError } from '@leyyo/core';
import { HttpClient } from '@leyyo/http';
import { FetchProvider } from '@leyyo/http-fetch';
import { testKit } from '@leyyo/test';

FetchProvider.create().client({ timeoutMs: 2000 }).attach(); // the provider the service uses

let charges = 0;
const provider = await testKit.httpServer((request) => {
  if (request.path !== '/v1/charges') return { status: 404 };
  charges++;
  if (charges === 1) return { status: 201, body: { id: 'ch_1', status: 'paid' } };
  return { status: 402, body: { name: 'CardDeclinedError', message: 'Card declined', params: {} } };
});

const payments = new HttpClient({ baseUrl: provider.url, shouldSendCorrelationId: false, basicAuth: { user: 'sk_test', password: '' } });

const charge = await payments.post('/v1/charges', { amount: 2700, currency: 'eur' });
out('charge', charge.body);

try {
  await payments.post('/v1/charges', { amount: 2700, currency: 'eur' });
} catch (e) {
  out('declined', (e as BaseError).name);
}

const [first] = provider.requests;
out('body', first?.body);
out('authorization', first?.headers['authorization']);
await provider.close(); // hide`,
      },
    ],
    nest: 'nock or msw intercept the requests inside the process; a real server on a port is a library of your own.',
  },
  {
    id: 'resets',
    level: 'scale',
    label: 'Every state back, after every test',
    summary:
      'A test never leaves a state for the next one: `app.stop()` (and `testKit.reset()`) runs every reset registered in `testResets`, the last registered first, so a package resets before the packages it builds on. Each package registers the resets of its own process-wide states (a pool, a cache, a registry) when it loads; a state missing there leaks into the next test, so the fix is in the package, never in the test. A failing reset does not stop the others; their failures come together at the end.',
    examples: [
      {
        id: 'testing-resets',
        title: 'A module-level cache of the shop, reset with the rest',
        intro: 'The application registers its own state the way the packages do.',
        kind: 'run',
        logs: false,
        code: `import { testResets } from '@leyyo/core';
import { testKit } from '@leyyo/test';

// prices.cache.ts of the application
const priceCache = new Map<string, number>();
testResets.register('velo.shop.priceCache', () => priceCache.clear());

const app = await testKit.app({ classes: [] });
priceCache.set('b-17', 9);
out('during the test', priceCache.size);

await app.stop();
out('after stop()', priceCache.size);
out('resets', testResets.names.length);`,
      },
    ],
    nest: '`afterEach` with the cleanups of each test written by hand; a state a library keeps is its own business.',
  },
  {
    id: 'vitest',
    level: 'scale',
    label: 'A test file, as the platform writes them',
    summary:
      "Tests run on Vitest, but the kit is not tied to it: `testKit` and its assertions throw the `AssertionError` of `node:assert`, so they work under any runner. `@leyyo/test/vitest` adds what Vitest makes easy: `useTestApp` starts the application before the file (or before every test with `per: 'test'`) and stops it after, `mockOf(Class)` makes every method a `vi.fn()`. The tests of the platform start with their id (`[orders-t12]`: the project and a number that never changes; a `describe` carries none), use `test` and `node:assert`, never `it` or `expect`, and assert errors by their class.",
    examples: [
      {
        id: 'testing-vitest',
        title: 'orders.test.ts',
        intro: 'The application once per file; the repository a mock.',
        kind: 'code',
        source: 'test-mono/workspaces/base/README.md',
        result:
          'orders › [orders-t12] a missing order is a 404 › passed; the application started once for the file and stopped after it, every state reset',
        code: `import { describe, test } from 'vitest';
import { NotFoundError } from '@leyyo/core';
import { testKit } from '@leyyo/test';
import { vitestKit } from '@leyyo/test/vitest';

describe('orders', () => {
  const repo = vitestKit.mockOf(OrderRepo);
  const app = vitestKit.useTestApp({
    config: { ORDERS_CURRENCY: 'TRY' },
    overrides: [{ key: OrderRepo, provider: { useValue: repo } }],
  });

  test('[orders-t12] a missing order is a 404', async () => {
    repo.find.mockReturnValue(undefined);
    const result = await app().call(OrderController, 'get', { id: 'x' });
    testKit.assertFailure(result, NotFoundError, { entity: 'order' });
    testKit.assertFailure(await app().inject({ method: 'GET', path: '/orders/x' }), NotFoundError);
  });
});`,
      },
    ],
    nest: '`Test.createTestingModule` in a `beforeEach` per file, Jest by default; `close()` of the module, and the rest of the cleanup by hand.',
  },
  {
    id: 'velo',
    level: 'scale',
    label: 'Velo: one made-up world for every sample',
    summary:
      'Velo is a made-up bicycle shop chain: cities, branches, people, brands, models, colours, reviews, test cards, and seeded factories over them, so tests, samples and these pages draw the same data from one place. Every company, brand, person, street, phone number and IBAN is made up; only the cities are real, chosen for what they test (scripts, time zones, letters). The FQNs of its types are fixed, so a sample and a test name the same `velo.catalog.Bike`. `veloText.ascii` turns a name into lowercase ASCII for a login or a slug (`Yıldırım` → `yildirim`, `Øvrebø` → `ovrebo`).',
    examples: [
      {
        id: 'testing-velo',
        title: 'A paid order and a branch manager',
        intro: 'The factories give the same records on every run.',
        kind: 'run',
        logs: false,
        code: `import { veloFactories, veloPeople } from '@leyyo/test-velo';

const order = veloFactories.orders.state('paid').make();
out('order', order);

const manager = veloPeople.find((person) => person.id === 'defne-yildirim');
out('manager', manager);`,
      },
      {
        id: 'testing-velo-cities',
        title: 'Cities and names in ASCII',
        intro:
          'The cities are real, chosen for their scripts; `veloText.ascii` gives a name for a login or a slug.',
        kind: 'run',
        logs: false,
        code: `import { veloCities, veloText } from '@leyyo/test-velo';

out('cities', veloCities.length);
out('first', veloCities[0]?.name);
out('login', veloText.ascii('Weißenborn'));`,
      },
    ],
    nest: 'Each test makes up its own names and values; the docs, the samples and the tests do not share them.',
  },
  {
    id: 'shared-suites',
    principles: ['solid-l'],
    level: 'extend',
    label: 'The shared suites of a package',
    summary:
      'A package that adds a driver, a provider or a data source proves it behaves like its siblings by running the shared suite of its area in its own tests: `dataSourceContractSuite` (the pool, the setup, optional connections, health checks, hooks, metrics of a data source, and with `lazy` a connection that opens on its first use), the suite of each area from its `-testing` package (`httpClientSuite` of `@leyyo/http-testing`, `serverSuite` of `@leyyo/server-testing`, `sqlSuite` of `@leyyo/sql-testing`, `cacheSuite` of `@leyyo/cache-testing`, ...), and `guardSuite` (one copy of the package per process). The suites import Vitest, so each monorepo puts them in a package of its own, `@leyyo/<area>-testing` (for the upload protocol `@leyyo/file-testing`, which tests `@leyyo/file-chunked`), installed as a dev dependency next to Vitest, its peer: an application installed for production (`npm ci --omit=dev`) gets no Vitest and nothing of the suites (see /footprint/). No published package of the platform declares Vitest but the test kit, `@leyyo/test`, and these `-testing` packages; the `./testing/suite` entries of the areas are gone. The `/testing` entry of an area stays and keeps only its memory drivers, fakes and helpers, which load without Vitest (columnar, sql, i18n and websocket have no such entry, only the `-testing` package), so a script or an example takes `BrokerMemory` and `CacheMemory` side by side. `leyyo doctor` counts a `-testing` package as stable, like a `-types` one. The suite numbers its own tests under the file number it is given, so they read like the package’s own.',
    examples: [
      {
        id: 'testing-shared-suites',
        title: 'A graph database driver, tested like every other',
        intro:
          'Ten sections of the data source contract (it needs `@leyyo/core` 2.0.111 or later), and the guard. The suite resets the pool, `connections`, `sourceHooks` and `config` itself; `reset` forgets only what the area keeps of its own.',
        kind: 'code',
        source: 'test-mono/workspaces/base/README.md',
        result:
          '[test-t12] to [test-t41] and [test-t135] to [test-t137]: the pool, the setup, the host, who attaches, optional connections, closed connections, health checks, hooks and metrics; [test-t150] to [test-t152]: a connection that opens on its first use (idle at bootstrap, one open for two first calls, a server down at the start that does not stop it); all against the fake driver; then one copy of @leyyo/graphdb-neo4j per process',
        code: `import { dataSourceContractSuite, guardSuite } from '@leyyo/test/vitest';

dataSourceContractSuite(9, {
  area: 'graphdb',
  tech: 'fake',
  pool: graphs,
  setup: (name) => FakeDatabase.create(name).configure({ url: 'fake://' }),
  bare: (name) => FakeDatabase.create(name),
  host: () => new GraphHost(),
  operate: (db) => db.execute('RETURN 1'),
  unavailable: GraphUnavailableError,
  failOpen: (db, isFailing) => {
    db.failOpen = isFailing ? fakeLibraryError('unavailable', 'refused') : undefined;
  },
  inject: (name) => InjectGraph(name),
  infra: true,
  lazy: {
    setup: (name) => FakeDatabase.create(name).configure({ url: 'fake://', eager: false }),
    native: (db) => db.native,
    hold: (db) => {
      let release = (): void => undefined;
      db.openGate = new Promise((resolve) => {
        release = resolve;
      });
      return () => release();
    },
  },
  reset: () => {
    graphdbMetrics.$testReset();
  },
});

guardSuite(2, '@leyyo/graphdb-neo4j', () => import('@leyyo/graphdb-neo4j'));`,
      },
      {
        id: 'testing-suite-package',
        title: 'The suite of an area, a dev dependency',
        intro:
          'A cache driver of your own runs `cacheSuite`. The suite comes from `@leyyo/cache-testing`, next to Vitest in `devDependencies`; `@leyyo/cache/testing` (`CacheMemory`) needs neither.',
        kind: 'code',
        code: `// package.json
{
  "peerDependencies": { "@leyyo/cache": "^2.0.0", "@leyyo/core": "^2.0.0" },
  "devDependencies": { "@leyyo/cache-testing": "^2.0.0", "@leyyo/test": "^2.0.0", "vitest": "^5.0.0" }
}

// test/acme.test.ts
import { cacheSuite } from '@leyyo/cache-testing';`,
        result:
          'npm ci --omit=dev of an application that uses the driver installs neither the suite nor Vitest.',
      },
    ],
    nest: 'Nothing shared: each adapter of a library is tested by its own tests, if at all.',
  },
  {
    id: 'package-state',
    level: 'extend',
    label: 'A package of your own: one copy, its assets, a record put aside',
    summary:
      "A package registers itself once, in its entry point: `packageGuard.register(name, import.meta.url)`, on `packageGuard`, the one `PackageGuard` of the process. A second copy of the package (two versions in `node_modules`) fails at its import with `leyyo.core.package.duplicate`, since two copies have their own classes and `instanceof` would fail silently between them; `has(name)` asks, `packageOf(file)` names the package a source file belongs to (how developer errors and `attachGuard` find the caller), and `buildsOn` in the options ties a driver to the package it extends (`chainOf`). The URL also gives the package its `assets` folder: `packageAssets`, the one `PackageAssets`, reads a kind of files (`read('texts')`) in layers, the packages in the order they registered and the application last (its `assets` next to the main script, or `useAppDir(dir)`), so the application’s files win; `watch(kind, listener)` hears a change, also a Kubernetes ConfigMap swapped. Every file is read through `packageAssets.source`, an `AssetSource`: `nodeAssetSource` (the folders on the disk, `fs.watch` for changes) by default, or `new BundledAssetSource(files)` given with `packageAssets.useSource(...)` on a runtime without a disk, a map from keys (`@velo/greetings/texts/en.json`, `app/...`, `config/...`, `node_modules/<package>/...`) to the files of the bundle, which never changes and so watches nothing. That is why `AssetFolder.dir` and `AssetFile.path` are locations of the source rather than paths: on Node.js they are still the absolute paths, on an edge runtime keys of the bundle, so read them with `packageAssets.source.readText(location)` or `readBytes`, never with `fs`, and the package runs on both. A folder is located when it is first read, so a source set after the package registered finds it too. `fileSource` of the config reads `config/` through the same source (its `source` option takes another one), and so do the type records and the viewers of the API documents (see /edge-runtimes/). A test imports a package again after `packageGuard.$testReset(name)` and `packageAssets.$testReset(name)`. `CORE_VERSION` is the version of `@leyyo/core` the process runs on. A process-wide record that a test must put aside and bring back gets `$testStage(key)` and `$testUnstage(key)`, kept in a store of its own from `createTestStage()`: one store per instance, never shared, so keys of two instances never collide. After a test that ran an application to `running`, `$testResetSetup()` makes the next one a start again (see the lifecycle).",
    examples: [
      {
        id: 'testing-package-state',
        title: 'A greetings package, registered once',
        intro:
          'The entry point of the package registers it; a second copy (two versions in `node_modules`) fails at its import. A folder of the test stands for the package.',
        kind: 'run',
        logs: false,
        code: `import { DeveloperError, packageGuard } from '@leyyo/core';
import { mkdtempSync } from 'node:fs'; // hide
import { tmpdir } from 'node:os'; // hide
import { join } from 'node:path'; // hide
import { pathToFileURL } from 'node:url';

const packageDir = join(mkdtempSync(join(tmpdir(), 'velo-')), 'greetings'); // hide

// index.ts of the package
const entry = pathToFileURL(join(packageDir, 'dist', 'index.js')).href;
packageGuard.register('@velo/greetings', entry);

try {
  packageGuard.register('@velo/greetings', entry); // the second copy
} catch (e) {
  out('error', (e as DeveloperError).code);
}

out('has', packageGuard.has('@velo/greetings'));
out('package', packageGuard.packageOf(join(packageDir, 'dist', 'texts.js')));
packageGuard.$testReset('@velo/greetings'); // hide`,
      },
      {
        id: 'testing-package-assets',
        title: 'Its texts, overridden by the application',
        intro:
          'The package ships `assets/texts/en.json`; the application has a file of its own. Folders of the test stand for both.',
        kind: 'run',
        logs: false,
        code: `import { packageAssets, packageGuard } from '@leyyo/core';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'; // hide
import { tmpdir } from 'node:os'; // hide
import { join } from 'node:path'; // hide
import { pathToFileURL } from 'node:url'; // hide

// hide-start
const root = mkdtempSync(join(tmpdir(), 'velo-'));
const write = (dir: string, value: object) => {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'en.json'), JSON.stringify(value));
};
write(join(root, 'greetings', 'dist', 'assets', 'texts'), { hello: 'Hello', bye: 'Goodbye' });
write(join(root, 'app', 'assets', 'texts'), { hello: 'Welcome to Velo' });
const entry = pathToFileURL(join(root, 'greetings', 'dist', 'index.js')).href;
const appAssets = join(root, 'app', 'assets');
const appDir = packageAssets.appDir;
// hide-end
packageGuard.register('@velo/greetings', entry); // index.ts of the package
packageAssets.useAppDir(appAssets); // main.ts of the application

const texts = packageAssets.read('texts').map((file) => ({ origin: file.origin, value: file.value }));
out('texts', texts);
// hide-start
packageAssets.useAppDir(appDir);
packageGuard.$testReset('@velo/greetings');
packageAssets.$testReset('@velo/greetings');
// hide-end`,
      },
      {
        id: 'testing-test-stage',
        title: 'A rate put aside for one test',
        intro: 'A registry of the package keeps its staged records in a store of its own.',
        kind: 'run',
        logs: false,
        code: `import { createTestStage } from '@leyyo/core';

class RateBook {
  private readonly _rates = new Map<string, number>([['EUR', 1]]);
  private readonly _staged = createTestStage<string, number>();

  find(code: string): number | undefined {
    return this._rates.get(code);
  }
  $testStage(code: string): void {
    const rate = this._rates.get(code);
    if (rate !== undefined) this._staged.stage(code, rate);
    this._rates.delete(code);
  }
  $testUnstage(code: string): void {
    const rate = this._staged.unstage(code);
    if (rate !== undefined) this._rates.set(code, rate);
  }
}

const rates = new RateBook();
rates.$testStage('EUR');
out('during', rates.find('EUR') ?? 'none');

rates.$testUnstage('EUR');
out('after', rates.find('EUR'));`,
      },
    ],
    nest: 'Two copies of a library load side by side unnoticed; the assets of a package are read by its own code from its own folder, and a test that needs a fresh module uses `jest.resetModules()`.',
  },
];
