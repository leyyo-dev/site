/**
 * The steps of the tutorial "Tests" (`/tutorial-testing/`), run for real by `npm run cli:generate`
 * (`commands/cli-examples.cjs`; `--guide` runs only the guides) after the production tutorial, in
 * the project it left (`my-api`): what the tutorials before left in `test/`, a service with its
 * database in memory, a controller with a mocked service and the settings of a test, the mail
 * worker grown from the stub `leyyo generate` wrote, the bikes seeded by a factory on the memory
 * store, and `npm run check` until it passes.
 *
 * No step needs a container or a running server: every test runs on the memory drivers of the
 * test kit. The page shows each Vitest run without its start time and duration.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { CliExample } from './cli/types.ts';

/** A file written as the step writes it. */
const write = (file: string, content: string): string => `cat > ${file} <<'EOF'\n${content}EOF`;

/** A command as the page shows it, and as it runs. */
interface Call {
  readonly shown: string;
  readonly run: string;
}

/** A command shown as it runs. */
const plain = (command: string): Call => ({ shown: command, run: command });

/** Vitest's start time and duration change on every run; the page leaves them out. */
const NO_TIMES = 'grep -v -E "Start at|Duration"';

/** One test file, its tests named (`--reporter=verbose`). */
const vitest = (file: string): Call => ({
  shown: `npx vitest run ${file} --reporter=verbose`,
  run: `set -o pipefail; npx vitest run ${file} --reporter=verbose 2>&1 | ${NO_TIMES}`,
});

// ---------------------------------------------------------------------------------------------
// The files of the steps, as the reader writes them.

const RENTAL_SERVICE_TEST = `import { strict as assert } from 'node:assert';
import { describe, test } from 'vitest';
import { SQL_SQLITE_CONFIG, SqlSqlite } from '@leyyo/sql-sqlite';
import '@leyyo/sql-migrate';
import { vitestKit } from '@leyyo/test/vitest';
import { RentalService } from '../src/rental.service.ts';
import type { Rental } from '../src/rentals.dto.ts';
import { attachSecurity, SECURITY_CONFIG } from './security.ts';

describe('RentalService', () => {
  // The service and what it needs, no controller: the database and the keys, both in memory.
  const app = vitestKit.useTestApp({
    config: { SQL_SQLITE_FILE: ':memory:', SQL_MIGRATE_ON_START: 'true', ...SECURITY_CONFIG },
    setup: () => {
      SqlSqlite.create().configure(SQL_SQLITE_CONFIG).attach();
      attachSecurity();
    },
  });
  const ada = 'ada@velo.example' as Rental['rider'];

  test('the phone is stored protected, and read back as it was given', async () => {
    const rentals = app().get(RentalService);
    const rental = { bikeId: 'b-17', rider: ada, hours: 3, totalEur: 30 };
    const saved = await rentals.insert({ ...rental, phone: '+90 555 010 0321' });
    assert.equal(saved.phone, '+90 555 010 0321');

    // What a backup or a curious query would see: not the number.
    const { rows } = await rentals.db.execute<{ phone: string }>('SELECT phone FROM rentals');
    assert.equal(rows.length, 1);
    assert.ok(!rows[0]?.phone.includes('0321'), 'the phone is stored as it was given');
    assert.deepEqual(await rentals.findByBike('b-17'), saved);
  });

  test('a rental without a phone answers none', async () => {
    const rentals = app().get(RentalService);
    const saved = await rentals.insert({ bikeId: 'b-30', rider: ada, hours: 1, totalEur: 10 });
    assert.equal('phone' in saved, false);
  });
});
`;

const DISCOUNT_TEST = `import { strict as assert } from 'node:assert';
import { describe, test } from 'vitest';
import { ConfigLoadError, NotFoundError } from '@leyyo/core';
import { BrokerMemory } from '@leyyo/broker/testing';
import { MemoryEntityStore } from '@leyyo/entity/testing';
import { testKit } from '@leyyo/test';
import { vitestKit } from '@leyyo/test/vitest';
import { BikeController } from '../src/bike.controller.ts';
import '../src/brand.repo.ts';
import '../src/literals.ts';
import { RentalService } from '../src/rental.service.ts';
import { RentalsController } from '../src/rentals.controller.ts';
import { as, attachSecurity, SECURITY_CONFIG, tokenOfTest } from './security.ts';

const CONFIG = { RENTALS_HOURLY_EUR: '10', ...SECURITY_CONFIG };

describe('the weekend discount', () => {
  // The rentals table is a stand-in: no SQLite, only the two answers the controller needs.
  const rentals = vitestKit.mockOf(RentalService, {
    findByBike: () => Promise.resolve(undefined),
    insert: (rental) => Promise.resolve({ id: 7, ...rental }),
  });
  const app = vitestKit.useTestApp({
    config: CONFIG,
    // Loaded as the settings file would be, and checked the same way.
    settings: { 'velo.rentals.RentalSettings': { discountPercent: 25 } },
    overrides: [{ key: RentalService, provider: { useValue: rentals } }],
    setup: () => {
      MemoryEntityStore.create().attach();
      BrokerMemory.create().configure({}).attach();
      attachSecurity();
    },
  });

  test('two hours cost 15 EUR instead of 20', async () => {
    const bike = { id: 'b-17', model: 'Trail Blazer 29', kind: 'e-bike' };
    testKit.assertSuccess(await app().call(BikeController, 'create', bike, await as('desk')));
    const input = { bikeId: 'b-17', hours: 2, phone: '+90 555 010 0321' };
    const result = await app().call(RentalsController, 'rent', input, await as('ada'));
    testKit.assertSuccess(result);
    assert.equal(rentals.insert.mock.calls[0]?.[0].totalEur, 15);
  });

  test('the log line of the rental masks the rider', () => {
    const line = app().logs.find((l) => l.message === 'bike rented');
    assert.deepEqual(line?.fields, {
      rental: {
        id: 7,
        bikeId: 'b-17',
        hours: 2,
        phone: '************0321',
        rider: 'a***@velo.example',
        totalEur: 15,
      },
      by: '[Redacted]',
    });
  });

  test('a bike the fleet does not have is a 404, by its class', async () => {
    const reply = await app().inject({
      method: 'POST',
      path: '/rentals',
      headers: { authorization: \`Bearer \${await tokenOfTest('ada')}\` },
      body: { bikeId: 'b-99', hours: 1 },
    });
    assert.equal(reply.status, 404);
    testKit.assertFailure(reply, NotFoundError, { entity: 'bike', id: 'b-99' });
  });
});

describe('a discount the settings refuse', () => {
  test('stops the start, as it would in production', async () => {
    const settings = { 'velo.rentals.RentalSettings': { discountPercent: 'half' } };
    await assert.rejects(testKit.app({ config: CONFIG, settings }), ConfigLoadError);
  });
});
`;

const WORKER_TEST = `import { describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { ServiceUnavailableError, stereotypes } from '@leyyo/core';
import { queues } from '@leyyo/queue';
import { QueueMemory } from '@leyyo/queue/testing';
import type { Email } from '@leyyo/rule-types';
import { vitestKit } from '@leyyo/test/vitest';
import { MailService } from '../src/mail.service.ts';
import { ReceiptMailDispatcher } from '../src/receipt-mail.dispatcher.ts';
import { ReceiptMailWorker } from '../src/receipt-mail.worker.ts';

describe('ReceiptMailWorker', () => {
  // The mail server is a mock; the queue is the memory queue: one retry, no wait.
  const mails = vitestKit.mockOf(MailService);
  const app = vitestKit.useTestApp({
    overrides: [{ key: MailService, provider: { useValue: mails } }],
    setup: () => {
      QueueMemory.create().configure({ retries: 1, retryDelayMs: 1 }).attach();
    },
  });
  const queue = (): QueueMemory => queues.get() as QueueMemory;
  const ada = 'ada@velo.example' as Email;
  const busy = new ServiceUnavailableError({ service: 'mail', reason: 'greylisted' });

  test('[myapi-t9] is a worker', () => {
    assert.equal(stereotypes.of(ReceiptMailWorker)?.kind, 'worker');
  });

  test('[myapi-t10] a greylisted mail goes out on its second try', async () => {
    mails.send.mockRejectedValueOnce(busy);
    const mail = { rentalId: 1, to: ada, totalEur: 30 };
    const id = await app().get(ReceiptMailDispatcher).sendReceipt(mail);
    await queue().drain(); // the job ran, its retry included

    assert.deepEqual(mails.send.mock.calls, [
      [ada, 'Your Velo receipt 1: 30 EUR (try 1)'],
      [ada, 'Your Velo receipt 1: 30 EUR (try 2)'],
    ]);
    assert.equal(queue().native.get(id)?.state, 'completed');
  });

  test('[myapi-t11] a mail server that never takes it fails the job after its retry', async () => {
    mails.send.mockRejectedValue(busy);
    const mail = { rentalId: 2, to: ada, totalEur: 10 };
    const id = await app().get(ReceiptMailDispatcher).sendReceipt(mail);
    await queue().drain();

    const job = queue().native.get(id);
    assert.deepEqual([job?.state, job?.attempts], ['failed', 2]);
  });
});
`;

const BIKES_TEST = `import { strict as assert } from 'node:assert';
import { describe, test } from 'vitest';
import { ForbiddenError } from '@leyyo/core';
import { BrokerMemory } from '@leyyo/broker/testing';
import { MemoryEntityStore } from '@leyyo/entity/testing';
import { defineFactory, testKit } from '@leyyo/test';
import { vitestKit } from '@leyyo/test/vitest';
import { BikeKindItems, type BikeKind } from '../src/bike-kind.ts';
import { BikeController } from '../src/bike.controller.ts';
import '../src/bike.repo.ts'; // registers the repository, as src/main.ts does
import '../src/brand.repo.ts';
import '../src/literals.ts';
import { as, attachSecurity, SECURITY_CONFIG } from './security.ts';

interface NewBike {
  id: string;
  model: string;
  kind: BikeKind;
}

describe('the bikes of the fleet', () => {
  const app = vitestKit.useTestApp({
    config: SECURITY_CONFIG,
    setup: () => {
      MemoryEntityStore.create().attach();
      BrokerMemory.create().configure({}).attach();
      attachSecurity();
    },
  });

  // Valid bikes with made-up values; create() adds them as the desk, through the route.
  const bikes = defineFactory<NewBike>({
    build: ({ index, sequence }) => ({
      id: \`b-\${100 + sequence}\`,
      model: \`Commuter \${sequence}\`,
      kind: BikeKindItems[index % BikeKindItems.length] ?? 'city',
    }),
    persist: async (records) => {
      const desk = await as('desk');
      for (const bike of records) {
        testKit.assertSuccess(await app().call(BikeController, 'create', bike, desk));
      }
    },
  });

  test('a page of the fleet says where it is, and anyone may read it', async () => {
    await bikes.count(12).create();
    const query = { limit: 5, offset: 10, fields: 'model' };
    const page = await app().call(BikeController, 'list', query);
    assert.deepEqual(page.ok && page.body, {
      items: [
        { id: 'b-111', model: 'Commuter 11' },
        { id: 'b-112', model: 'Commuter 12' },
      ],
      pagination: { limit: 5, offset: 10, total: 12 },
    });
  });

  test('a limit above the maximum is corrected, never refused', async () => {
    const page = await app().call(BikeController, 'list', { limit: 1000, offset: 0 });
    testKit.assertSuccess(page);
    assert.deepEqual(page.ok && (page.body as { pagination: unknown }).pagination, {
      limit: 100,
      offset: 0,
      total: 12,
    });
  });

  test('a rider may not add a bike', async () => {
    const result = await app().call(BikeController, 'create', bikes.make(), await as('ada'));
    testKit.assertFailure(result, ForbiddenError);
  });
});
`;

// ---------------------------------------------------------------------------------------------
// The steps.

interface Step {
  readonly example: Omit<CliExample, 'commands'>;
  readonly calls: readonly Call[];
}

const STEPS: readonly Step[] = [
  {
    example: {
      id: 'tt-start',
      title: 'What is there',
      intro: '',
      cwd: 'my-api',
      files: ['test/receipt-mail.worker.test.ts'],
    },
    calls: [
      plain('ls test'),
      { shown: 'npm test', run: `set -o pipefail; npm test 2>&1 | ${NO_TIMES}` },
    ],
  },
  {
    example: {
      id: 'tt-service',
      title: 'A service and its table',
      intro: '',
      cwd: 'my-api',
      prepare: [write('test/rental.service.test.ts', RENTAL_SERVICE_TEST)],
      files: ['test/rental.service.test.ts'],
    },
    calls: [vitest('test/rental.service.test.ts')],
  },
  {
    example: {
      id: 'tt-controller',
      title: 'A controller with a stand-in',
      intro: '',
      cwd: 'my-api',
      prepare: [write('test/discount.test.ts', DISCOUNT_TEST)],
      files: ['test/discount.test.ts'],
    },
    calls: [vitest('test/discount.test.ts')],
  },
  {
    example: {
      id: 'tt-worker',
      title: 'A job and its retry',
      intro: '',
      cwd: 'my-api',
      prepare: [write('test/receipt-mail.worker.test.ts', WORKER_TEST)],
      files: ['test/receipt-mail.worker.test.ts'],
    },
    calls: [vitest('test/receipt-mail.worker.test.ts')],
  },
  {
    example: {
      id: 'tt-bikes',
      title: 'Twelve bikes for a page',
      intro: '',
      cwd: 'my-api',
      prepare: [write('test/bikes.test.ts', BIKES_TEST)],
      files: ['test/bikes.test.ts'],
    },
    calls: [vitest('test/bikes.test.ts')],
  },
  {
    example: {
      id: 'tt-green',
      title: 'Everything passes',
      intro: '',
      cwd: 'my-api',
    },
    calls: [
      // npm run fix names every file it looked at, with the time it took; the page keeps the
      // files it changed, without their times.
      {
        shown: 'npm run fix',
        run: "set -o pipefail; npm run fix 2>&1 | grep -v '(unchanged)' | sed -E 's/ [0-9]+ms$//'",
      },
      { shown: 'npm run check', run: `set -o pipefail; npm run check 2>&1 | ${NO_TIMES}` },
    ],
  },
];

export const TUTORIAL_EXAMPLES: readonly CliExample[] = STEPS.map((s) => ({
  ...s.example,
  commands: s.calls.map((c) => c.run),
}));

/** The commands of each step as the page shows them, by step id, in the order they ran. */
export const TUTORIAL_SHOWN: Readonly<Record<string, readonly string[]>> = Object.fromEntries(
  STEPS.map((s) => [s.example.id, s.calls.map((c) => c.shown)]),
);

/** The packages each step installs, as the reader types it: none, the test kit is there. */
export const TUTORIAL_INSTALLS: Readonly<Record<string, string>> = {};
