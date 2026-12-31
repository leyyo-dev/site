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
      "`testKit.app` builds and starts the application as production would, with the config given to the test (the only source: no environment variable leaks in) and the providers it replaces. `call(Controller, method, input)` runs an endpoint through the whole pipeline, middleware and input and output included, without a server; `inject` sends a request to the in-memory HTTP server and answers an `HttpReply` (`status`, `headers` as the server writes them, `body`, the error object of a failure too), where `call` answers `ok` and `body`, and `status` only on a failure; an object `body` of `inject` goes as `application/json` and is read as strictly as over the network, so `\"100\"` is no number. A call never throws: its result is checked, and `testKit.assertFailure` checks a failure by its class and params, the way a client tells errors apart. It reads the outcome through `testKit.errorOf`: the error of a failed call result, of an HTTP reply of 400 or more (revived from its body by its name, else the `HttpError` of its status, so an empty 500 fails too), of a fetch `Response` by its status (since 2.0.25 of `@leyyo/test`; before, a 500 `Response` passed as a success), or a thrown value; `assertSuccess` is the opposite. The environment comes from the config of the test, else from the process (Vitest sets `NODE_ENV=test`); an application that states none runs with the security of production (a route without security closed, the metrics behind their token) and its start logs a warning, so a script or an example gives `config: { DEPLOY_ENV: 'development' }` to run as a developer machine. `stop()` puts every state of every package back. The application serves only what its `classes` list: the hosts of the server, WebSocket, gRPC, GraphQL, the scheduler, the brokers and the API documents take their controllers, resolvers, jobs and listeners from the application’s container, so a class the test file only imports is not served; list it among `classes` (a test that relied on an imported controller being served now gets 404 or no handler).\n\n**A strict container.** A test that lists its classes (`testTool.lifecycle([OrderService])`, `new Container({ classes })`) reads an `@Inject` accessor only when it is used, so a forgotten dependency shows at that read, and code that catches errors around it can hide it. With `strict: true` (core 2.0.293) the start checks every `@Inject` accessor and every `inject()` read that `leyyo extract` recorded, and a dependency the test did not give fails the start with `leyyo.core.di.no-provider`, naming the missing class and the class that needs it, as `Test.createTestingModule` of NestJS does. It is off by default.\n\n**A stand-in for the application’s provider.** The application attaches its providers itself, often in a bootstrap hook (a JWT security provider, a mail client), so a test cannot attach another of the area: the second is refused (`leyyo.core.provider.already-defined`). A provider whose `isStandIn()` answers `true`, attached in the `setup` of a test application, takes the place of the application’s own, whose later `.attach()` attaches nothing and returns the stand-in, as `overrideProvider` and `overrideGuard` of NestJS replace one (core 2.0.294, `@leyyo/security` 2.0.54). `TestSecurityProvider.create().test({ identity: { roles: ['manager'] }, isStandIn: true }).attach()` gives the routes a role without a token. Outside a test `isStandIn()` is `false`, and nothing changes.\n\n**A token in one line.** `jwtTesting.token({ roles: ['manager'] })` of `@leyyo/security-jwt/testing` (2.0.27) makes a token the attached JWT provider accepts: signed with `SECURITY_JWT_SECRET`, with the first issuer and audience and the first accepted `typ`, `sub` `test-user` unless the claims name one, valid for five minutes. It runs only in `test`, `development` and on a developer machine, needs an attached JWT provider, and refuses one that checks the key set of an identity provider, whose tokens a test cannot sign; test its roles with the stand-in instead.\n\n**The Vitest config in two lines.** `export default leyyoVitest.config()` of `@leyyo/test/vitest-config` (2.0.46) is the whole Vitest config of a Leyyo application: it runs the standard (TC39) decorators through esbuild with the class names kept, takes `test/**/*.test.ts` on Node and loads the `@Lazy()` classes before the start; options given to `config({ test, plugins })` are merged over these. `leyyo new` writes it (`@leyyo/cli` 2.0.170).",
    examples: [
      {
        id: 'testing-app',
        title: 'Prove a missing rental is a 404, without a database',
        intro:
          'Before the rider app shows “rental not found”, the team wants a test that pins down what `/rentals/r-9` answers. The test starts the rentals service with a stand-in repository holding one rental, calls the endpoint through the whole pipeline, and checks the failure by its class, the way the rider app tells errors apart; then it sends the same request over the in-memory HTTP server.',
        kind: 'run',
        logs: false,
        code: `// src/leyyo/namespace.ts
import { Config, config, defineNamespace, Field, Inject, Injectable, Input, NotFoundError, Output } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test';
import { Public } from '@leyyo/security';

const FQN = defineNamespace('velo.shop');

// src/config/rentals.config.ts
@Config(FQN, { prefix: 'RENTALS' })
class RentalsConfig {
  @Field("'EUR' | 'TRY'")
  currency: 'EUR' | 'TRY' = 'EUR';
}

// src/rentals/rental.repo.ts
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

// src/rentals/rental.dto.ts
class RentalIdDto {
  @Field('leyyo.core.PlainText')
  id!: string;
}
class RentalView {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  total!: string;
}

// src/rentals/rentals.controller.ts
@Controller({ path: '/rentals' })
@Public()
class RentalsController {
  @Inject(RentalRepo)
  accessor repo!: RentalRepo;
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

// test/rentals/get-rental.test.ts
// The service as production starts it, with the test's config and one stored rental
const app = await testKit.app({
  classes: [RentalsController, RentalRepo, HttpServerHost],
  config: { RENTALS_CURRENCY: 'TRY' },
  overrides: [{ key: RentalRepo, provider: { useValue: { find: (id: string) => (id === 'r-1042' ? { id, hours: 3 } : undefined) } } }],
});

const found = await app.call(RentalsController, 'get', { id: 'r-1042' });
if (found.ok) out('found.body', found.body);

// A call never throws: the failure is checked by its class, as the rider app reads it
const missing = await app.call(RentalsController, 'get', { id: 'r-9' });
testKit.assertFailure(missing, NotFoundError, { entity: 'rental' });
out('params', testKit.errorOf(missing)?.params);

// The same over HTTP, without a port
const reply = await app.inject({ method: 'GET', path: '/rentals/r-9' });
testKit.assertFailure(reply, NotFoundError);
out('reply.status', reply.status);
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
        title: 'Rentals for the invoice tests, without typing each one',
        intro:
          'The monthly invoice tests need open rentals and paid ones, and nobody wants to type ids and hours for each. A factory builds valid ones: `index` is the place in the call, `sequence` counts across the calls, and a state turns an open rental into a paid one.',
        kind: 'run',
        logs: false,
        code: `// test/factories/rental.factory.ts
import { defineFactory } from '@leyyo/test';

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

// test/invoices/monthly-invoice.test.ts
const open = rentals.make(); // a rider still out on a bike
out('open', open);

const paid = rentals.count(2).state('paid').make(); // two rentals already settled
out('paid', paid);`,
      },
      {
        id: 'testing-factories-create',
        title: 'Seed the table a report test reads',
        intro:
          'The weekly report reads rentals from the database, so its test saves a few first. `create()` builds them and hands them to `persist` in one call; an override is an object, or a function of the built record. An array stands for the table here.',
        kind: 'run',
        logs: false,
        code: `// test/factories/rental.factory.ts
import { defineFactory } from '@leyyo/test';

interface Rental {
  id: string;
  hours: number;
  status: 'open' | 'paid';
}

const table: Rental[] = []; // the rentals table of the test database
const rentals = defineFactory<Rental>({
  build: ({ index, sequence }) => ({ id: \`r-\${sequence}\`, hours: 1 + index, status: 'open' }),
  persist: async (records) => {
    table.push(...records);
  },
});

// test/reports/weekly-report.test.ts
const long = rentals.make((rental) => ({ hours: rental.hours * 10 })); // a day trip
out('long', long);

await rentals.count(2).create({ status: 'paid' }); // saved in one call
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
        title: 'Check the late fee in Izmir, and that the card never reached the log',
        intro:
          'A rider in Izmir brought a bike back forty minutes late. The fee comes from settings and the tenant from the call context; the service logs every fee it charges, and the line once carried a card number. The test sets the settings and the tenant, then reads what the call left in the log.',
        kind: 'run',
        logs: false,
        code: `// src/leyyo/namespace.ts
import { defineAslRules, defineNamespace, Field, Input, logger, Output, Settings, settings } from '@leyyo/core';
import { Post } from '@leyyo/common-http';
import { Public } from '@leyyo/security';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test';

const FQN = defineNamespace('velo.shop');

// src/fees/fee.settings.ts
@Settings(FQN)
class FeeSettings {
  @Field('leyyo.core.Integer')
  lateFeeEur = 5;
}

// src/fees/fee.context.ts
const shopCtx = defineAslRules<{ tenantId: string }>(FQN.of('FeeCtx'), { tenantId: 'leyyo.core.PlainText' });

// src/fees/fee.dto.ts
class LateDto {
  @Field('leyyo.core.Integer')
  minutes!: number;
}
class FeeView {
  @Field('leyyo.core.Integer')
  fee!: number;
}

// src/fees/fee.controller.ts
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

// test/fees/late-fee.test.ts
const app = await testKit.app({
  classes: [FeeController, HttpServerHost],
  config: { LOG_PII_KEYS: 'card' }, // as the deploy sets it
  settings: { 'velo.shop.FeeSettings': { lateFeeEur: 7 } }, // loaded like the settings server
});

// The tenant, as the middleware would have set it
const result = await app.call(FeeController, 'charge', { minutes: 40 }, { values: [[shopCtx.tokens.tenantId, 'izmir']] });
if (result.ok) out('result.body', result.body);

const line = app.logs.find((l) => l.logger === 'velo.shop.FeeService');
out('line?.fields', line?.fields); // the card never reached the line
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
        title: 'Test the payment client against a provider that says no',
        intro:
          'Velo’s payment client once forgot its authorization header, and a mock of the client could not have noticed. Its test runs a real server on a free port that plays the provider: it accepts the first charge and declines the second, as the provider would, and keeps every request it got.',
        kind: 'run',
        logs: false,
        code: `// test/payments/payment-client.test.ts
import type { BaseError } from '@leyyo/core';
import { HttpClient } from '@leyyo/http';
import { FetchProvider } from '@leyyo/http-fetch';
import { testKit } from '@leyyo/test';

FetchProvider.create().client({ timeoutMs: 2000 }).attach(); // the provider the service uses

// The provider, as far as the client can tell
let charges = 0;
const provider = await testKit.httpServer((request) => {
  if (request.path !== '/v1/charges') return { status: 404 };
  charges++;
  if (charges === 1) return { status: 201, body: { id: 'ch_1', status: 'paid' } };
  return { status: 402, body: { name: 'CardDeclinedError', message: 'Card declined', params: {} } };
});

// The client as src/payments/payments.client.ts builds it, pointed at the fake
const payments = new HttpClient({ baseUrl: provider.url, basicAuth: { user: 'sk_test', password: '' } });

const charge = await payments.post('/v1/charges', { amount: 2700, currency: 'eur' });
out('charge.body', charge.body);

try {
  await payments.post('/v1/charges', { amount: 2700, currency: 'eur' });
} catch (e) {
  out('declined', (e as BaseError).name);
}

// What really went over the wire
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
        title: 'Keep the price cache from leaking into the next test',
        intro:
          'A test that warmed the shop’s price cache made the next one pass for the wrong reason. The application registers its own state the way the packages do, so `app.stop()` clears it with the rest.',
        kind: 'run',
        logs: false,
        code: `// src/pricing/price.cache.ts
import { testResets } from '@leyyo/core';
import { testKit } from '@leyyo/test';

const priceCache = new Map<string, number>();
testResets.register('velo.shop.priceCache', () => priceCache.clear());

// test/pricing/bike-price.test.ts
const app = await testKit.app({ classes: [] });
priceCache.set('b-17', 9); // what the test warmed
out('during the test', priceCache.size);

await app.stop(); // every reset, the shop's included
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
      "Tests run on Vitest, but the kit is not tied to it: `testKit` and its assertions throw the `AssertionError` of `node:assert`, so they work under any runner. `@leyyo/test/vitest` adds what Vitest makes easy: `useTestApp` starts the application before the file (or before every test with `per: 'test'`) and stops it after, `mockOf(Class)` makes every method a `vi.fn()`. `vitestConditions.of(mode, sourceCondition)` gives the resolve conditions of a monorepo’s `vitest.shared.ts`: in `--mode dist` the conditions Node has, so the packages load from their built `dist/`; otherwise the repository’s source condition first. It leaves out `module`, which Node never reads, and adds Node’s `module-sync` (test 2.0.43), so a test resolves a package as Node does and loads one copy of it, not the CommonJS file beside the ES module the packages in `node_modules` got (“GraphQLNonNull from another module or realm”). The tests of the platform start with their id (`[orders-t12]`: the project and a number that never changes; a `describe` carries none), use `test` and `node:assert`, never `it` or `expect`, and assert errors by their class.",
    examples: [
      {
        id: 'testing-vitest',
        title: 'A missing order is a 404, in a test file of the platform',
        intro:
          'The shop’s order tests start the application once per file and replace the repository with a mock. The test carries its id, and the failure is asserted by its class.',
        kind: 'code',
        source: 'test-mono/workspaces/base/README.md',
        result:
          'orders › [orders-t12] a missing order is a 404 › passed; the application started once for the file and stopped after it, every state reset',
        code: `// test/orders/get-order.test.ts
import { describe, test } from 'vitest';
import { NotFoundError } from '@leyyo/core';
import { testKit } from '@leyyo/test';
import { vitestKit } from '@leyyo/test/vitest';
import { OrderController, OrderRepo } from '../../src/orders';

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
    id: 'real-runs',
    level: 'scale',
    label: 'The last run against a real server',
    summary:
      'A suite that needs a real server runs only when its keys are set (`describe.skipIf(...)`), so a green check proves nothing about the server. Since 2.0.41 of `@leyyo/test` the gated suite says once, first in its `describe`, what it runs against: `vitestKit.useRealRun({ package, target, kind })`. A run with `LEYYO_REAL_RUNS=1` (or `true`) writes its line to `docs/real-runs.json` at the repository root: the date, `pass` or `fail`, and the number of tests that ran; the site builds the “Last real run” of every package from it. Without the switch nothing is written, so the daily `npm run check` of a machine whose server keys are always set, and a CI, leave the tracked file alone; switch it on for the run meant to be the record, the whole suite, not one test picked with `-t`. A skipped suite writes nothing. There is one line per package, target, kind and day: the suites and files of one package add up to one line, a second run of the day replaces it, and lines of earlier days are never changed. `kind` is `account` (a cloud service or a paid plan), `server` (a real server the team runs), `container` (an image of the Docker catalog) or `emulator`; an unknown kind or an empty package or target is `leyyo.test.real-run-invalid` when the file is collected, also with the switch off. `result` is `pass` only when every test that ran and every hook of the suite passed; a failed `beforeAll` is `fail` with `tests: 0`. The file is written through a temp file and a rename behind a lock folder, so test files that end at the same time lose no line. Another runner calls `realRuns.record(run, { file, name, tests, failed })` of `@leyyo/test` itself.',
    examples: [
      {
        id: 'testing-real-run',
        title: 'Record the run of the Couchbase driver against the real server',
        intro:
          'The Couchbase suite of the document driver is skipped wherever its keys are missing. It names the package, the server and its kind once; a run with the switch on records the line the site shows.',
        kind: 'code',
        source: 'test-mono/workspaces/base/README.md, docs/use-cases.md (test-u178)',
        result:
          '`LEYYO_REAL_RUNS=1 npm test` writes `{ "package": "@leyyo/document-couchbase", "target": "Couchbase Server 8.0.3 (couchbase/server:8.0.3)", "kind": "container", "date": "2026-12-23", "result": "pass", "tests": 39 }` into the `runs` of `docs/real-runs.json`; `npm test` without the switch leaves the file alone.',
        code: `// test/couchbase.test.ts
import { describe } from 'vitest';
import { testTool } from '@leyyo/core/testing';
import { vitestKit } from '@leyyo/test/vitest';

const url = testTool.envOf('DOCUMENT_COUCHBASE')['url'];

describe.skipIf(url === undefined)('Couchbase server', () => {
  vitestKit.useRealRun({
    package: '@leyyo/document-couchbase',
    target: 'Couchbase Server 8.0.3 (couchbase/server:8.0.3)',
    kind: 'container',
  });
  // ... the tests
});`,
      },
    ],
    nest: 'Nothing records it; a team keeps such a list in a wiki, if at all.',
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
        title: 'A paid order and a branch manager, the same on every run',
        intro:
          'The order export test needs an order and someone to sign it off. Instead of making up names, it takes them from Velo, the made-up shop of these pages: the factories give the same records on every run.',
        kind: 'run',
        logs: false,
        code: `// test/orders/order-export.test.ts
import { veloFactories, veloPeople } from '@leyyo/test-velo';

const order = veloFactories.orders.state('paid').make();
out('order', order);

const manager = veloPeople.find((person) => person.id === 'defne-yildirim'); // the Istanbul manager
out('manager', manager);`,
      },
      {
        id: 'testing-velo-cities',
        title: 'Logins from names beyond ASCII',
        intro:
          'Staff logins are made from names, and Velo has staff in cities whose names and people do not fit in ASCII. The cities are real, chosen for their scripts; `veloText.ascii` gives a name for a login or a slug.',
        kind: 'run',
        logs: false,
        code: `// test/staff/staff-login.test.ts
import { veloCities, veloText } from '@leyyo/test-velo';

out('cities', veloCities.length);
out('first', veloCities[0]?.name);
out('login', veloText.ascii('Weißenborn')); // a login, a slug`,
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
      'A package that adds a driver, a provider or a data source proves it behaves like its siblings by running the shared suite of its area in its own tests: `dataSourceContractSuite` (the pool, the setup, optional connections, health checks, hooks, metrics of a data source, and with `lazy` a connection that opens on its first use), the suite of each area from its `-testing` package (`httpClientSuite` of `@leyyo/http-testing`, `serverSuite` of `@leyyo/server-testing`, `sqlSuite` of `@leyyo/sql-testing`, `cacheSuite` of `@leyyo/cache-testing`, `idempotencyStoreSuite` and `sessionStoreSuite` of `@leyyo/caller-testing/suite` for a store of idempotent answers and a session store, ...), and `guardSuite` (one copy of the package per process). The suites import Vitest, so each monorepo puts them in a package of its own, `@leyyo/<area>-testing` (for the upload protocol `@leyyo/file-testing`, which tests `@leyyo/file-chunked`), installed as a dev dependency next to Vitest, its peer: an application installed for production (`npm ci --omit=dev`) gets no Vitest and nothing of the suites (see /footprint/). No published package of the platform declares Vitest but the test kit, `@leyyo/test`, and these `-testing` packages; the `./testing/suite` entries of the areas are gone. The `/testing` entry of an area stays and keeps only its memory drivers, fakes and helpers, which load without Vitest (columnar, sql, i18n and websocket have no such entry, only the `-testing` package), so a script or an example takes `BrokerMemory` and `CacheMemory` side by side. `leyyo doctor` counts a `-testing` package as stable, like a `-types` one. The suite numbers its own tests under the file number it is given, so they read like the package’s own.',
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
        code: `// test/contract.test.ts
import { dataSourceContractSuite, guardSuite } from '@leyyo/test/vitest';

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
        title: 'Keep the test suite out of production installs',
        intro:
          'A cache driver of your own runs `cacheSuite`. The suite comes from `@leyyo/cache-testing`, next to Vitest in `devDependencies`, so an application that installs the driver for production never gets either; `@leyyo/cache/testing` (`CacheMemory`) needs neither.',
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
    id: 'memory-hub',
    level: 'build',
    principles: ['inversion-of-control'],
    label: 'The central application in memory: MemoryHub',
    summary:
      "A service of Leyyo takes its settings from a central application over a hook transport (`hub.use(transport)` of `@leyyo/core`). `MemoryHub` of `@leyyo/common-testing` (2.0.0, a dev dependency, never of production code) is that application in memory, so a test runs the whole conversation without a server:\n\n```ts\n// test/config-change.test.ts\nconst central = MemoryHub.create();\ncentral.answer('config.values', () => ({ version: 3, config: { 'shop.orders': { pageSize: 30 } } }));\nhub.use(central.transport());\nawait hub.start();\n\nawait central.publish('config.values-changed', { version: 4, config: { 'shop.orders': { pageSize: 50 } } });\ncentral.sent; // what the service told: [{ channel: 'config.declared', data, service }, ...]\n```\n\n- The same transport serves every hook of the platform: `audit.hook(central.transport())`, `brokers.hook(...)`, `sourceHooks.hook(...)`, and the holds, erasures and revocations of the central application.\n- `transport(service?)` is a new instance (a pod) of a service; several pods in one test are several transports, since `hub` is one per process. `publish` reaches every `broadcast` listener and one `shared` listener per service, and answers how many got it.\n- `hold()` and `release('reversed')` let messages come late, or in the opposite order; `isDown = true` makes the hub unreachable.\n- What crosses is copied through JSON, as over a real transport: a `Date` arrives as a text, `undefined` not at all. A request nobody answers fails at once (`leyyo.common.testing.not-answered`), where a real transport waits until its time limit.\n- It signs nothing: publish what `hubSigning.sign(channel, data, keys)` makes. Connections, permissions and message sizes still need a test against a real server.",
    examples: [],
    nest: 'No counterpart: a test of a service that takes its settings from elsewhere mocks the client of that service by hand.',
  },
  {
    id: 'package-state',
    level: 'extend',
    label: 'A package of your own: one copy, its assets, a record put aside',
    summary:
      "A package registers itself once, in its entry point: `packageGuard.register(name, import.meta.url)`, on `packageGuard`, the one `PackageGuard` of the process. A second copy of the package (two versions in `node_modules`) fails at its import with `leyyo.core.package.duplicate` (its message names the folder of the second copy, its params both folders as `first` and `second`), since two copies have their own classes and `instanceof` would fail silently between them; `has(name)` asks, `packageOf(file)` names the package a source file belongs to (how developer errors and `attachGuard` find the caller), and `buildsOn` in the options ties a driver to the package it extends (`chainOf`). The URL also gives the package its `assets` folder: `packageAssets`, the one `PackageAssets`, reads a kind of files (`read('texts')`) in layers, the packages in the order they registered and the application last (its `assets` next to the main script, or `useAppDir(dir)`), so the application’s files win; `watch(kind, listener)` hears a change, also a Kubernetes ConfigMap swapped. Every file is read through `packageAssets.source`, an `AssetSource`: `nodeAssetSource` (the folders on the disk, `fs.watch` for changes) by default, or `new BundledAssetSource(files)` given with `packageAssets.useSource(...)` on a runtime without a disk, a map from keys (`@velo/greetings/texts/en.json`, `app/...`, `config/...`, `node_modules/<package>/...`) to the files of the bundle, which never changes and so watches nothing. That is why `AssetFolder.dir` and `AssetFile.path` are locations of the source rather than paths: on Node.js they are still the absolute paths, on an edge runtime keys of the bundle, so read them with `packageAssets.source.readText(location)` or `readBytes`, never with `fs`, and the package runs on both. A folder is located when it is first read, so a source set after the package registered finds it too. `fileSource` of the config reads `config/` through the same source (its `source` option takes another one), and so do the type records and the viewers of the API documents (see /edge-runtimes/). A test imports a package again after `packageGuard.$testReset(name)` and `packageAssets.$testReset(name)`. `CORE_VERSION` is the version of `@leyyo/core` the process runs on. A process-wide record that a test must put aside and bring back gets `$testStage(key)` and `$testUnstage(key)`, kept in a store of its own from `createTestStage()`: one store per instance, never shared, so keys of two instances never collide. After a test that ran an application to `running`, `$testResetSetup()` makes the next one a start again (see the lifecycle).",
    examples: [
      {
        id: 'testing-package-state',
        title: 'Catch two copies of a package before instanceof lies',
        intro:
          'Velo’s greetings package ended up twice in `node_modules`, two versions side by side, and an `instanceof` check failed without a word. Its entry point now registers it, and a second copy fails at its import. A folder of the test stands for the package (hidden).',
        kind: 'run',
        logs: false,
        code: `import { type DeveloperError, packageGuard } from '@leyyo/core';
import { mkdtempSync } from 'node:fs'; // hide
import { tmpdir } from 'node:os'; // hide
import { join } from 'node:path'; // hide
import { pathToFileURL } from 'node:url';

const packageDir = join(mkdtempSync(join(tmpdir(), 'velo-')), 'greetings'); // hide

// packages/greetings/src/index.ts
const entry = pathToFileURL(join(packageDir, 'dist', 'index.js')).href; // import.meta.url in the package
packageGuard.register('@velo/greetings', entry);

// test/greetings/one-copy.test.ts
try {
  packageGuard.register('@velo/greetings', entry); // the second copy
} catch (e) {
  out('e.code', (e as DeveloperError).code);
}

out('has', packageGuard.has('@velo/greetings'));
out('packageOf', packageGuard.packageOf(join(packageDir, 'dist', 'texts.js'))); // which package a file is from
packageGuard.$testReset('@velo/greetings'); // hide`,
      },
      {
        id: 'testing-package-assets',
        title: 'Let the application’s own texts win over the package’s',
        intro:
          'The greetings package ships `assets/texts/en.json` with a plain “Hello”; Velo wants “Welcome to Velo” without forking it. The application puts a file of its own in its assets, and it wins. Folders of the test stand for both (hidden).',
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
// packages/greetings/src/index.ts
packageGuard.register('@velo/greetings', entry);

// src/main.ts
packageAssets.useAppDir(appAssets); // in production: the assets next to the main script

// src/greetings/greeting.texts.ts
// The layers in order: the package first, the application last, so its file wins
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
        title: 'Put a rate aside for one test, and bring it back',
        intro:
          'A test of an invoice in a currency with no rate needs the EUR rate gone for a moment, and back for the next test. The rate book of the billing package keeps its staged records in a store of its own.',
        kind: 'run',
        logs: false,
        code: `// src/billing/rate-book.ts
import { createTestStage } from '@leyyo/core';

class RateBook {
  private readonly _rates = new Map<string, number>([['EUR', 1]]);
  private readonly _staged = createTestStage<string, number>(); // this instance's own store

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

// test/billing/missing-rate.test.ts
const rates = new RateBook();
rates.$testStage('EUR');
out('during', rates.find('EUR') ?? 'none'); // the invoice sees no rate

rates.$testUnstage('EUR');
out('after', rates.find('EUR')); // back for the next test`,
      },
    ],
    nest: 'Two copies of a library load side by side unnoticed; the assets of a package are read by its own code from its own folder, and a test that needs a fresh module uses `jest.resetModules()`.',
  },
];
