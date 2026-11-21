/**
 * The testing page (`/platform/testing/`): the test kit of leyyo/test-mono (an application for a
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
    label: 'An application for a test',
    summary:
      '`testKit.app` builds and starts the application as production would, with the config given to the test (the only source: no environment variable leaks in) and the providers it replaces. `call(Controller, method, input)` runs an endpoint through the whole pipeline, middleware and input and output included, without a server; `inject` sends a request to the in-memory HTTP server. A call never throws: its result is checked, and `testKit.assertFailure` checks a failure by its class and params, the way a client tells errors apart. `stop()` puts every state of every package back.',
    examples: [
      {
        id: 'testing-app',
        title: 'A rental that does not exist, with the repository replaced',
        intro: 'Each `out` is what an assertion of the test would read.',
        kind: 'run',
        logs: false,
        code: `import { Config, config, Field, Inject, Injectable, Input, NotFoundError, Output } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test';
import { Public } from '@leyyo/security';

@Config('velo.shop.Rentals', { prefix: 'RENTALS' })
class RentalsConfig {
  @Field("'EUR' | 'TRY'") currency: 'EUR' | 'TRY' = 'EUR';
}

@Injectable()
class RentalRepo {
  find(_id: string): { id: string; hours: number } | undefined {
    throw new NotFoundError('the real database is not there in a test');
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
out('call, found', { ok: found.ok, body: found.ok ? found.body : undefined });
const missing = await app.call(RentalsController, 'get', { id: 'r-9' });
testKit.assertFailure(missing, NotFoundError, { entity: 'rental' });
out('call, missing', { status: testKit.errorOf(missing)?.params['$status'], params: testKit.errorOf(missing)?.params });
const http = await app.inject({ method: 'GET', path: '/rentals/r-9' });
testKit.assertFailure(http, NotFoundError);
out('inject, missing', { status: http.status });
await app.stop();`,
      },
    ],
    nest: '`Test.createTestingModule({ providers }).overrideProvider(...).compile()`, then `app.init()`; a handler is called as a method, without its guards and pipes, or through supertest and a real port.',
  },
  {
    id: 'factories',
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

const saved: Rental[] = [];
const rentals = defineFactory<Rental, 'paid'>({
  build: ({ index, sequence }) => ({ id: \`r-\${sequence}\`, hours: 1 + index, status: 'open' }),
  states: { paid: (r) => ({ ...r, status: 'paid', paidAt: '2026-11-21T10:00:00Z' }) },
  persist: async (records) => {
    saved.push(...records);
  },
});

out('make()', rentals.make());
out('count(2).state(paid)', rentals.count(2).state('paid').make());
out('an override', rentals.make((r, { index }) => ({ hours: r.hours * 10 + index })));
await rentals.count(3).create({ status: 'paid' });
out('saved through persist', saved.map((r) => \`\${r.id} \${r.status}\`));`,
      },
    ],
    nest: 'Nothing built in: fixtures written by hand, or a factory library of your own.',
  },
  {
    id: 'velo',
    label: 'Velo: one made-up world for every sample',
    summary:
      'Velo is a made-up bicycle shop chain: cities, branches, people, brands, models, colours, reviews, test cards, and seeded factories over them, so tests, samples and these pages draw the same data from one place. Every company, brand, person, street, phone number and IBAN is made up; only the cities are real, chosen for what they test (scripts, time zones, letters). The FQNs of its types are fixed, so a sample and a test name the same `velo.catalog.Bike`.',
    examples: [
      {
        id: 'testing-velo',
        title: 'A paid order, a person and a name in ASCII',
        intro: 'The factories give the same records on every run.',
        kind: 'run',
        logs: false,
        code: `import { veloCities, veloFactories, veloPeople, veloText } from '@leyyo/test-velo';

out('a paid order', veloFactories.orders.state('paid').make());
const defne = veloPeople.find((p) => p.id === 'defne-yildirim');
out('a person', defne);
out('the cities', { count: veloCities.length, some: veloCities.slice(0, 4).map((c) => c.name) });
out('ascii', ['Yıldırım', 'Weißenborn', 'Øvrebø'].map((n) => veloText.ascii(n)));`,
      },
    ],
    nest: 'Each test makes up its own names and values; the docs, the samples and the tests do not share them.',
  },
];
