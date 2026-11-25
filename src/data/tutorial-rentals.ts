/**
 * The steps of the tutorial "A rental service" (`/tutorial-rentals/`, site-2), run for real by
 * `npm run cli:generate` (`commands/cli-examples.cjs`; `--guide` runs only the guides) after the
 * getting-started steps, in the project they made (`my-api`). Each step writes its files with a
 * heredoc in `prepare` and leaves the project as the next step needs it.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { CliExample } from './cli/types.ts';
import { ANSWER_PRINTER, waitFor } from './getting-started.ts';

/** A file written as the step writes it. */
const write = (file: string, content: string): string => `cat > ${file} <<'EOF'\n${content}EOF`;

/** Starts `npm run dev` in a process group of its own, once port 3000 is free. */
const START_DEV: readonly string[] = [
  'if curl -s -o /dev/null http://localhost:3000/hello; then echo "port 3000 answers already"; exit 1; fi',
  'set -m; nohup npm run dev > dev.log 2>&1 < /dev/null & echo $! > dev.pid',
  waitFor('POST /rentals'),
];

/**
 * Stops the dev server and waits until port 3000 is free. `leyyo gen --watch --run` starts the
 * server in a process group of its own and stops it when it is stopped itself; now and then the
 * server outlives it, so a server of this project that still listens on 3000 is stopped too.
 */
const STOP_DEV = [
  'kill -- -$(cat dev.pid) 2>/dev/null',
  'for i in $(seq 1 20); do curl -s -o /dev/null http://localhost:3000/hello || break; sleep 0.5; done',
  'here=$(pwd -P); for p in $(lsof -t -nP -iTCP:3000 -sTCP:LISTEN); do lsof -a -p $p -d cwd -Fn | grep -qx "n$here" && kill $p; done; sleep 1',
  'rm -f dev.pid answer.json',
].join('; ');

/** A curl as the page shows it, and as it runs: the answer without its time and correlation id. */
interface Call {
  readonly shown: string;
  readonly run: string;
}

const call = (path: string, body?: string): Call => {
  const url = path.includes('?')
    ? `"http://localhost:3000${path}"`
    : `http://localhost:3000${path}`;
  const data = body === undefined ? '' : ` -H "content-type: application/json" -d '${body}'`;
  return {
    shown: `curl -w "HTTP %{http_code}\\n" ${url}${data}`,
    run: `curl -s -o answer.json -w "HTTP %{http_code}\\n" ${url}${data} && node .answer.cjs`,
  };
};

/** A command shown as it runs. */
const plain = (command: string): Call => ({ shown: command, run: command });

const BIKE_17 = '{"id":"b-17","model":"Trail Blazer 29","kind":"e-bike"}';
const ADA_3H = '{"bikeId":"b-17","rider":"ada@velo.example","hours":3}';

// ---------------------------------------------------------------------------------------------
// The files of the steps, as the reader writes them.

const NAMESPACE = `import { defineNamespace } from '@leyyo/core';

/** Names the classes of this application: \`FQN.of('X')\` is \`velo.rentals.X\`. */
export const FQN = defineNamespace('velo.rentals');
`;

const DTOS_1 = `import type { Email, Integer, PlainText } from '@leyyo/rule-types';
import type { BikeKind } from './bike-kind.ts';

/** A bike of the fleet. */
export interface Bike {
  id: PlainText<{ min: 3; max: 20 }>;
  model: PlainText<{ max: 60 }>;
  kind: BikeKind;
}

/** What a caller sends to rent a bike. */
export interface NewRental {
  bikeId: PlainText<{ min: 3; max: 20 }>;
  rider: Email;
  hours: Integer<{ min: 1; max: 72 }>;
}

/** A rental, as it is kept and answered. */
export interface Rental extends NewRental {
  id: Integer;
  totalEur: Integer;
}
`;

const BIKE_SERVICE_MEMORY = `import { Fqn, Injectable } from '@leyyo/core';
import { FQN } from './namespace.ts';
import type { Bike } from './rentals.dto.ts';

/** The bikes of the fleet, in memory for now. */
@Injectable()
@Fqn(FQN.of('BikeService'))
export class BikeService {
  private readonly bikes = new Map<string, Bike>();

  async insert(bike: Bike): Promise<Bike> {
    this.bikes.set(bike.id, bike);
    return bike;
  }

  async find(id: string): Promise<Bike | undefined> {
    return this.bikes.get(id);
  }
}
`;

const RENTAL_SERVICE_MEMORY = `import { Fqn, Injectable } from '@leyyo/core';
import { FQN } from './namespace.ts';
import type { Rental } from './rentals.dto.ts';

/** The rentals, in memory for now. */
@Injectable()
@Fqn(FQN.of('RentalService'))
export class RentalService {
  private readonly rentals: Rental[] = [];

  async insert(rental: Omit<Rental, 'id'>): Promise<Rental> {
    const stored = { ...rental, id: this.rentals.length + 1 };
    this.rentals.push(stored);
    return stored;
  }

  async findByBike(bikeId: string): Promise<Rental | undefined> {
    return this.rentals.find((r) => r.bikeId === bikeId);
  }
}
`;

const BIKES_CONTROLLER_1 = `import { Fqn, Inject } from '@leyyo/core';
import { Post } from '@leyyo/common-http';
import { Public } from '@leyyo/security';
import { Controller } from '@leyyo/server';
import { BikeService } from './bike.service.ts';
import { FQN } from './namespace.ts';
import type { Bike } from './rentals.dto.ts';

/** The fleet: \`POST /bikes\`. */
@Controller({ path: '/bikes' })
@Fqn(FQN.of('BikesController'))
@Public()
export class BikesController {
  @Inject(BikeService) accessor bikes!: BikeService;

  /** Adds a bike to the fleet. */
  @Post()
  add(input: Bike): Promise<Bike> {
    return this.bikes.insert(input);
  }
}
`;

const RENTALS_CONTROLLER_1 = `import { Fqn, Inject, NotFoundError } from '@leyyo/core';
import { Post } from '@leyyo/common-http';
import { Public } from '@leyyo/security';
import { Controller } from '@leyyo/server';
import { BikeService } from './bike.service.ts';
import { FQN } from './namespace.ts';
import { RentalService } from './rental.service.ts';
import type { NewRental, Rental } from './rentals.dto.ts';

/** Rents bikes: \`POST /rentals\`. */
@Controller({ path: '/rentals' })
@Fqn(FQN.of('RentalsController'))
@Public()
export class RentalsController {
  @Inject(BikeService) accessor bikes!: BikeService;
  @Inject(RentalService) accessor rentals!: RentalService;

  /** Rents a bike of the fleet. */
  @Post()
  async rent(input: NewRental): Promise<Rental> {
    if ((await this.bikes.find(input.bikeId)) === undefined) {
      throw new NotFoundError({ entity: 'bike', id: input.bikeId });
    }
    return this.rentals.insert({ ...input, totalEur: input.hours * 9 });
  }
}
`;

const MAIN_1 = `// Starts the application: \`npm run dev\` while you work, \`npm start\` for the built one.
import { lifecycle } from '@leyyo/core';
import { NodeHttpProvider } from '@leyyo/server-node';
import './literals.ts';
import './hello.controller.ts';
import './bikes.controller.ts';
import './rentals.controller.ts';

NodeHttpProvider.create()
  .http({ port: Number(process.env['PORT'] ?? 3000) })
  .attach();

await lifecycle.start();
`;

const BIKE_TAKEN_ERROR = `import { ConflictError, ErrorDef } from '@leyyo/core';
import { FQN } from '../namespace.ts';

/** A bike that is out on a rental already; params \`{ bikeId, rentalId }\`. */
@ErrorDef({
  message: 'Bike {{bikeId}} is out on rental {{rentalId}}',
  fqn: FQN.of('BikeTakenError'),
})
export class BikeTakenError extends ConflictError {
  constructor(bikeId: string, rentalId: number) {
    super({ bikeId, rentalId });
  }

  /** The \`bikeId\` param. */
  get bikeId(): string {
    return this.params['bikeId'] as string;
  }

  /** The \`rentalId\` param. */
  get rentalId(): number {
    return this.params['rentalId'] as number;
  }
}
`;

const EN_JSON = `{
  "velo.rentals.BikeKind": {
    "city": "City",
    "cargo": "Cargo",
    "e-bike": "E bike"
  },
  "velo.rentals.error": {
    "BikeTakenError": "Bike {{bikeId}} is out on rental {{rentalId}}"
  }
}
`;

const RENTALS_CONTROLLER_2 = `import { Fqn, Inject, NotFoundError } from '@leyyo/core';
import { Post } from '@leyyo/common-http';
import { Public } from '@leyyo/security';
import { Controller } from '@leyyo/server';
import { BikeService } from './bike.service.ts';
import { BikeTakenError } from './errors/bike-taken.error.ts';
import { FQN } from './namespace.ts';
import { RentalService } from './rental.service.ts';
import type { NewRental, Rental } from './rentals.dto.ts';

/** Rents bikes: \`POST /rentals\`. */
@Controller({ path: '/rentals' })
@Fqn(FQN.of('RentalsController'))
@Public()
export class RentalsController {
  @Inject(BikeService) accessor bikes!: BikeService;
  @Inject(RentalService) accessor rentals!: RentalService;

  /** Rents a bike of the fleet, unless it is out already. */
  @Post()
  async rent(input: NewRental): Promise<Rental> {
    if ((await this.bikes.find(input.bikeId)) === undefined) {
      throw new NotFoundError({ entity: 'bike', id: input.bikeId });
    }
    const current = await this.rentals.findByBike(input.bikeId);
    if (current !== undefined) {
      throw new BikeTakenError(input.bikeId, current.id);
    }
    return this.rentals.insert({ ...input, totalEur: input.hours * 9 });
  }
}
`;

const RENTALS_CONTROLLER_3 = `import { Fqn, Inject, InjectConfig, NotFoundError } from '@leyyo/core';
import { Post } from '@leyyo/common-http';
import { Public } from '@leyyo/security';
import { Controller } from '@leyyo/server';
import { BikeService } from './bike.service.ts';
import { RentalsConfig } from './config/rentals.config.ts';
import { BikeTakenError } from './errors/bike-taken.error.ts';
import { FQN } from './namespace.ts';
import { RentalService } from './rental.service.ts';
import type { NewRental, Rental } from './rentals.dto.ts';

/** Rents bikes: \`POST /rentals\`. */
@Controller({ path: '/rentals' })
@Fqn(FQN.of('RentalsController'))
@Public()
export class RentalsController {
  @Inject(BikeService) accessor bikes!: BikeService;
  @Inject(RentalService) accessor rentals!: RentalService;
  @InjectConfig(RentalsConfig) accessor config!: RentalsConfig;

  /** Rents a bike of the fleet, unless it is out already. */
  @Post()
  async rent(input: NewRental): Promise<Rental> {
    if ((await this.bikes.find(input.bikeId)) === undefined) {
      throw new NotFoundError({ entity: 'bike', id: input.bikeId });
    }
    const current = await this.rentals.findByBike(input.bikeId);
    if (current !== undefined) {
      throw new BikeTakenError(input.bikeId, current.id);
    }
    return this.rentals.insert({ ...input, totalEur: input.hours * this.config.hourlyEur });
  }
}
`;

const MIGRATION = `CREATE TABLE bikes (
  id TEXT PRIMARY KEY,
  model TEXT NOT NULL,
  kind TEXT NOT NULL
);

CREATE TABLE rentals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  bike_id TEXT NOT NULL REFERENCES bikes (id),
  rider TEXT NOT NULL,
  hours INTEGER NOT NULL,
  total_eur INTEGER NOT NULL
);
`;

const BIKE_SERVICE_SQL = `import { Fqn, Injectable } from '@leyyo/core';
import { InjectSql, type SqlBase } from '@leyyo/sql';
import { FQN } from './namespace.ts';
import type { Bike } from './rentals.dto.ts';

/** The bikes of the fleet, in the table \`bikes\`. */
@Injectable()
@Fqn(FQN.of('BikeService'))
export class BikeService {
  @InjectSql() accessor db!: SqlBase;

  async insert(bike: Bike): Promise<Bike> {
    await this.db.execute('INSERT INTO bikes (id, model, kind) VALUES (?, ?, ?)', [
      bike.id,
      bike.model,
      bike.kind,
    ]);
    return bike;
  }

  async find(id: string): Promise<Bike | undefined> {
    const { rows } = await this.db.execute<Bike>('SELECT * FROM bikes WHERE id = ?', [id]);
    return rows[0];
  }

  /** A page of the bikes, by id, and how many there are in all. */
  async list(limit: number, offset: number): Promise<{ items: Bike[]; total: number }> {
    const page = await this.db.execute<Bike>('SELECT * FROM bikes ORDER BY id LIMIT ? OFFSET ?', [
      limit,
      offset,
    ]);
    const count = await this.db.execute<{ total: number }>('SELECT COUNT(*) AS total FROM bikes');
    return { items: page.rows, total: count.rows[0]?.total ?? 0 };
  }
}
`;

const RENTAL_SERVICE_SQL = `import { Fqn, Injectable } from '@leyyo/core';
import { InjectSql, type SqlBase } from '@leyyo/sql';
import { FQN } from './namespace.ts';
import type { Rental } from './rentals.dto.ts';

const COLUMNS = 'id, bike_id AS bikeId, rider, hours, total_eur AS totalEur';

/** The rentals, in the table \`rentals\`. */
@Injectable()
@Fqn(FQN.of('RentalService'))
export class RentalService {
  @InjectSql() accessor db!: SqlBase;

  async insert(rental: Omit<Rental, 'id'>): Promise<Rental> {
    const { rows } = await this.db.execute<Rental>(
      \`INSERT INTO rentals (bike_id, rider, hours, total_eur) VALUES (?, ?, ?, ?) RETURNING \${COLUMNS}\`,
      [rental.bikeId, rental.rider, rental.hours, rental.totalEur],
    );
    return rows[0]!;
  }

  async findByBike(bikeId: string): Promise<Rental | undefined> {
    const { rows } = await this.db.execute<Rental>(
      \`SELECT \${COLUMNS} FROM rentals WHERE bike_id = ?\`,
      [bikeId],
    );
    return rows[0];
  }
}
`;

const BIKES_CONTROLLER_4 = `import { Fqn, Inject } from '@leyyo/core';
import { Get, HttpList, PageQuery, Post } from '@leyyo/common-http';
import { Public } from '@leyyo/security';
import { Controller } from '@leyyo/server';
import { BikeService } from './bike.service.ts';
import { FQN } from './namespace.ts';
import type { Bike } from './rentals.dto.ts';

/** The fleet: \`POST /bikes\`, \`GET /bikes?limit=&offset=\`. */
@Controller({ path: '/bikes' })
@Fqn(FQN.of('BikesController'))
@Public()
export class BikesController {
  @Inject(BikeService) accessor bikes!: BikeService;

  /** Adds a bike to the fleet. */
  @Post()
  add(input: Bike): Promise<Bike> {
    return this.bikes.insert(input);
  }

  /** A page of the fleet. */
  @Get()
  async list(input: PageQuery): Promise<HttpList<Bike>> {
    const { items, total } = await this.bikes.list(input.limit, input.offset);
    return HttpList.of(items, { limit: input.limit, offset: input.offset, total });
  }
}
`;

const MAIN_4 = `// Starts the application: \`npm run dev\` while you work, \`npm start\` for the built one.
import { lifecycle } from '@leyyo/core';
import { NodeHttpProvider } from '@leyyo/server-node';
import { SQL_SQLITE_CONFIG, SqlSqlite } from '@leyyo/sql-sqlite';
import '@leyyo/sql-migrate';
import './literals.ts';
import './hello.controller.ts';
import './bikes.controller.ts';
import './rentals.controller.ts';

NodeHttpProvider.create()
  .http({ port: Number(process.env['PORT'] ?? 3000) })
  .attach();
SqlSqlite.create().configure(SQL_SQLITE_CONFIG).attach(); // SQL_SQLITE_FILE

await lifecycle.start();
`;

const RENTALS_TEST = `import { strict as assert } from 'node:assert';
import { describe, test } from 'vitest';
import { ValidationError } from '@leyyo/core';
import { SQL_SQLITE_CONFIG, SqlSqlite } from '@leyyo/sql-sqlite';
import '@leyyo/sql-migrate';
import { testKit } from '@leyyo/test';
import { vitestKit } from '@leyyo/test/vitest';
import { BikesController } from '../src/bikes.controller.ts';
import { BikeTakenError } from '../src/errors/bike-taken.error.ts';
import '../src/literals.ts';
import { RentalsController } from '../src/rentals.controller.ts';

describe('rentals', () => {
  // The application with a database in memory, migrated at its start, and its own price.
  const app = vitestKit.useTestApp({
    config: { SQL_SQLITE_FILE: ':memory:', SQL_MIGRATE_ON_START: 'true', RENTALS_HOURLY_EUR: '10' },
    setup: () => {
      SqlSqlite.create().configure(SQL_SQLITE_CONFIG).attach();
    },
  });

  test('a free bike is rented at the hourly price', async () => {
    const bike = { id: 'b-17', model: 'Trail Blazer 29', kind: 'e-bike' };
    testKit.assertSuccess(await app().call(BikesController, 'add', bike));
    const result = await app().call(RentalsController, 'rent', {
      bikeId: 'b-17',
      rider: 'ada@velo.example',
      hours: 3,
    });
    testKit.assertSuccess(result);
    assert.deepEqual(result.ok && result.body, {
      id: 1,
      bikeId: 'b-17',
      rider: 'ada@velo.example',
      hours: 3,
      totalEur: 30,
    });
  });

  test('a bike that is out cannot be rented again', async () => {
    const result = await app().call(RentalsController, 'rent', {
      bikeId: 'b-17',
      rider: 'grace@velo.example',
      hours: 1,
    });
    testKit.assertFailure(result, BikeTakenError, { bikeId: 'b-17', rentalId: 1 });
  });

  test('a rental of 100 hours is refused before the handler runs', async () => {
    const result = await app().call(RentalsController, 'rent', {
      bikeId: 'b-17',
      rider: 'ada@velo.example',
      hours: 100,
    });
    testKit.assertFailure(result, ValidationError);
  });
});
`;

const RENTALS_API = `import { Fqn, NotFoundError } from '@leyyo/core';
import { contract, Get, HttpApi, Post, Throws } from '@leyyo/common-http';
import type { PlainText } from '@leyyo/rule-types';
import { BikeTakenError } from './errors/bike-taken.error.ts';
import { FQN } from './namespace.ts';
import type { NewRental, Rental } from './rentals.dto.ts';

/** A bike named in the path: \`GET /rentals/:bikeId\`. */
export interface BikeRef {
  bikeId: PlainText<{ min: 3; max: 20 }>;
}

/** The HTTP API of the rentals, for the server and its clients alike: \`/rentals\`. */
@HttpApi('/rentals')
@Fqn(FQN.of('RentalsApi'))
export class RentalsApi {
  /** Rents a bike of the fleet, unless it is out already. */
  @Post()
  @Throws(NotFoundError, BikeTakenError)
  rent(input: NewRental): Promise<Rental> {
    return contract(input);
  }

  /** The rental a bike is out on. */
  @Get('/:bikeId')
  @Throws(NotFoundError)
  current(input: BikeRef): Promise<Rental> {
    return contract(input);
  }
}
`;

const RENTALS_CONTROLLER_6 = `import { Fqn, Inject, InjectConfig, NotFoundError } from '@leyyo/core';
import { Public } from '@leyyo/security';
import { Controller } from '@leyyo/server';
import { BikeService } from './bike.service.ts';
import { RentalsConfig } from './config/rentals.config.ts';
import { BikeTakenError } from './errors/bike-taken.error.ts';
import { FQN } from './namespace.ts';
import { RentalService } from './rental.service.ts';
import { RentalsApi, type BikeRef } from './rentals.api.ts';
import type { NewRental, Rental } from './rentals.dto.ts';

/** Serves \`RentalsApi\`: the route, its input, output and errors come from the contract. */
@Controller()
@Fqn(FQN.of('RentalsController'))
@Public()
export class RentalsController extends RentalsApi {
  @Inject(BikeService) accessor bikes!: BikeService;
  @Inject(RentalService) accessor rentals!: RentalService;
  @InjectConfig(RentalsConfig) accessor config!: RentalsConfig;

  override async rent(input: NewRental): Promise<Rental> {
    if ((await this.bikes.find(input.bikeId)) === undefined) {
      throw new NotFoundError({ entity: 'bike', id: input.bikeId });
    }
    const current = await this.rentals.findByBike(input.bikeId);
    if (current !== undefined) {
      throw new BikeTakenError(input.bikeId, current.id);
    }
    return this.rentals.insert({ ...input, totalEur: input.hours * this.config.hourlyEur });
  }

  override async current(input: BikeRef): Promise<Rental> {
    const rental = await this.rentals.findByBike(input.bikeId);
    if (rental === undefined) {
      throw new NotFoundError({ entity: 'rental', id: input.bikeId });
    }
    return rental;
  }
}
`;

const CLIENT_TEST = `import { strict as assert } from 'node:assert';
import { describe, test } from 'vitest';
import { NotFoundError, ValidationError } from '@leyyo/core';
import type { Email } from '@leyyo/rule-types';
import { SQL_SQLITE_CONFIG, SqlSqlite } from '@leyyo/sql-sqlite';
import '@leyyo/sql-migrate';
import { vitestKit } from '@leyyo/test/vitest';
import { BikesController } from '../src/bikes.controller.ts';
import { BikeTakenError } from '../src/errors/bike-taken.error.ts';
import '../src/literals.ts';
import '../src/rentals.controller.ts';
import { RentalsRemote } from '../src/rentals.remote.ts';

// An Email is a format: code that writes one by hand says so.
const ada = 'ada@velo.example' as Email;
const grace = 'grace@velo.example' as Email;

describe('rentals, called through the contract', () => {
  // remote: true sends the calls of RentalsRemote to the in-memory server of this application.
  const app = vitestKit.useTestApp({
    config: {
      SQL_SQLITE_FILE: ':memory:',
      SQL_MIGRATE_ON_START: 'true',
      RENTALS_REMOTE_BASE_URL: 'http://rentals.velo.test',
    },
    setup: () => {
      SqlSqlite.create().configure(SQL_SQLITE_CONFIG).attach();
    },
    remote: true,
  });

  test('the answer and the errors come back as their types', async () => {
    await app().call(BikesController, 'add', {
      id: 'b-17',
      model: 'Trail Blazer 29',
      kind: 'e-bike',
    });
    const rentals = app().get(RentalsRemote);

    const rental = await rentals.rent({ bikeId: 'b-17', rider: ada, hours: 2 });
    assert.deepEqual(rental, { id: 1, bikeId: 'b-17', rider: ada, hours: 2, totalEur: 18 });
    // GET /rentals/b-17: the bike id travels in the path.
    assert.deepEqual(await rentals.current({ bikeId: 'b-17' }), rental);

    await assert.rejects(
      rentals.rent({ bikeId: 'b-17', rider: grace, hours: 1 }),
      (e) => e instanceof BikeTakenError && e.rentalId === rental.id,
    );
    await assert.rejects(rentals.rent({ bikeId: 'b-99', rider: grace, hours: 1 }), NotFoundError);
    await assert.rejects(rentals.current({ bikeId: 'b-99' }), NotFoundError);
    await assert.rejects(
      rentals.rent({ bikeId: 'b-17', rider: 'grace' as Email, hours: 100 }),
      (e) => e instanceof ValidationError && e.items.length === 2,
    );
  });
});
`;

const NPM_TEST = plain('npm test 2>&1 | grep -v -E "Start at|Duration"');

// ---------------------------------------------------------------------------------------------
// The steps.

interface Step {
  readonly example: Omit<CliExample, 'commands'>;
  readonly calls: readonly Call[];
}

const STEPS: readonly Step[] = [
  {
    example: {
      id: 'tr-namespace',
      title: 'A namespace and a literal',
      intro: '',
      cwd: 'my-api',
      prepare: [write('src/namespace.ts', NAMESPACE), write('.answer.cjs', ANSWER_PRINTER)],
      files: ['src/namespace.ts', 'src/bike-kind.ts', 'src/literals.ts'],
    },
    calls: [plain('npx leyyo g literal BikeKind --values city,cargo,e-bike')],
  },
  {
    example: {
      id: 'tr-dtos',
      title: 'The DTOs and their routes',
      intro: '',
      cwd: 'my-api',
      prepare: [
        'npm install --no-audit --no-fund --loglevel=error @leyyo/rule-types > /dev/null',
        write('src/rentals.dto.ts', DTOS_1),
        write('src/bike.service.ts', BIKE_SERVICE_MEMORY),
        write('src/rental.service.ts', RENTAL_SERVICE_MEMORY),
        write('src/bikes.controller.ts', BIKES_CONTROLLER_1),
        write('src/rentals.controller.ts', RENTALS_CONTROLLER_1),
        write('src/main.ts', MAIN_1),
        ...START_DEV,
      ],
      files: [
        'src/rentals.dto.ts',
        'src/bike.service.ts',
        'src/rental.service.ts',
        'src/bikes.controller.ts',
        'src/rentals.controller.ts',
        'src/main.ts',
      ],
      cleanup: [STOP_DEV],
    },
    calls: [
      call('/bikes', BIKE_17),
      call('/rentals', ADA_3H),
      call('/bikes', '{"id":"b","model":"Cargo King","kind":"scooter"}'),
      call('/rentals', '{"bikeId":"b-17","rider":"ada","hours":100}'),
      call('/rentals', '{"bikeId":"b-99","rider":"ada@velo.example","hours":1}'),
    ],
  },
  {
    example: {
      id: 'tr-error-generate',
      title: 'Generate the error',
      intro: '',
      cwd: 'my-api',
    },
    calls: [
      plain('npx leyyo g error BikeTaken --parent conflict --params bikeId,rentalId:integer'),
    ],
  },
  {
    example: {
      id: 'tr-error',
      title: 'Throw it',
      intro: '',
      cwd: 'my-api',
      prepare: [
        write('src/errors/bike-taken.error.ts', BIKE_TAKEN_ERROR),
        write('src/assets/i18n/en.json', EN_JSON),
        write('src/rentals.controller.ts', RENTALS_CONTROLLER_2),
        ...START_DEV,
      ],
      files: [
        'src/errors/bike-taken.error.ts',
        'src/assets/i18n/en.json',
        'src/rentals.controller.ts',
      ],
      cleanup: [STOP_DEV],
    },
    calls: [
      call('/bikes', BIKE_17),
      call('/rentals', ADA_3H),
      call('/rentals', '{"bikeId":"b-17","rider":"grace@velo.example","hours":2}'),
    ],
  },
  {
    example: {
      id: 'tr-config-generate',
      title: 'Generate the config section',
      intro: '',
      cwd: 'my-api',
      files: ['src/config/rentals.config.ts'],
    },
    calls: [plain('npx leyyo g config Rentals --fields hourlyEur:integer=9')],
  },
  {
    example: {
      id: 'tr-config',
      title: 'Read it where it is used',
      intro: '',
      cwd: 'my-api',
      prepare: [write('src/rentals.controller.ts', RENTALS_CONTROLLER_3), ...START_DEV],
      files: ['src/rentals.controller.ts'],
      cleanup: [STOP_DEV],
    },
    calls: [call('/bikes', BIKE_17), call('/rentals', ADA_3H)],
  },
  {
    example: {
      id: 'tr-config-env',
      title: 'Another price from .env',
      intro: '',
      cwd: 'my-api',
      prepare: ['printf "RENTALS_HOURLY_EUR=12\\n" > .env', ...START_DEV],
      files: ['.env'],
      cleanup: [STOP_DEV],
    },
    calls: [call('/bikes', BIKE_17), call('/rentals', ADA_3H)],
  },
  {
    example: {
      id: 'tr-config-bad',
      title: 'A price that is no number',
      intro: '',
      cwd: 'my-api',
      prepare: [
        'printf "RENTALS_HOURLY_EUR=cheap\\n" > .env',
        'set -m; nohup npm run dev > dev.log 2>&1 < /dev/null & echo $! > dev.pid',
        'for i in $(seq 1 120); do grep -q "the command ended" dev.log && break; sleep 0.5; done',
        // The log of the start as the terminal shows it, without the lines of Node.js itself (its
        // internal frame and its version) that come before and after the error.
        `{ grep "leyyo.cli.Gen" dev.log | head -1; sed -n '/^ConfigLoadError/,/^}/p' dev.log; grep "the command ended" dev.log; } > dev-failed.log`,
      ],
      files: ['dev-failed.log'],
      cleanup: [STOP_DEV, 'printf "RENTALS_HOURLY_EUR=12\\n" > .env; rm -f dev-failed.log'],
    },
    calls: [],
  },
  {
    example: {
      id: 'tr-sqlite',
      title: 'Keep them in SQLite',
      intro: '',
      cwd: 'my-api',
      prepare: [
        'npm install --no-audit --no-fund --loglevel=error @leyyo/sql @leyyo/sql-sqlite @leyyo/sql-migrate > /dev/null',
        'mkdir -p src/assets/migrations/sqlite/main',
        write('src/assets/migrations/sqlite/main/V001__bikes_and_rentals.sql', MIGRATION),
        write('src/bike.service.ts', BIKE_SERVICE_SQL),
        write('src/rental.service.ts', RENTAL_SERVICE_SQL),
        write('src/bikes.controller.ts', BIKES_CONTROLLER_4),
        write('src/main.ts', MAIN_4),
        'printf "SQL_SQLITE_FILE=rentals.db\\nSQL_MIGRATE_ON_START=true\\n" >> .env',
        'printf "*.db\\n" >> .gitignore',
        ...START_DEV,
      ],
      files: [
        'src/assets/migrations/sqlite/main/V001__bikes_and_rentals.sql',
        'src/bike.service.ts',
        'src/rental.service.ts',
        'src/bikes.controller.ts',
        'src/main.ts',
        '.env',
      ],
      cleanup: [STOP_DEV],
    },
    calls: [
      plain(
        `for bike in '${BIKE_17}' '{"id":"b-21","model":"City Glide","kind":"city"}' '{"id":"b-30","model":"Cargo King","kind":"cargo"}' '{"id":"b-42","model":"Trail Blazer 27","kind":"e-bike"}'; do curl -s -o /dev/null -w "HTTP %{http_code}\\n" http://localhost:3000/bikes -H "content-type: application/json" -d "$bike"; done`,
      ),
      call('/bikes?limit=2&offset=1'),
      call('/bikes?limit=500&offset=-3'),
      call('/rentals', '{"bikeId":"b-21","rider":"ada@velo.example","hours":2}'),
      call('/bikes', '{"id":"b-21","model":"City Glide","kind":"city"}'),
    ],
  },
  {
    example: {
      id: 'tr-test',
      title: 'Test it',
      intro: '',
      cwd: 'my-api',
      prepare: [write('test/rentals.test.ts', RENTALS_TEST)],
      files: ['test/rentals.test.ts'],
    },
    calls: [NPM_TEST],
  },
  {
    example: {
      id: 'tr-contract',
      title: 'The route as a contract',
      intro: '',
      cwd: 'my-api',
      prepare: [
        'npm install --no-audit --no-fund --loglevel=error @leyyo/http > /dev/null',
        write('src/rentals.api.ts', RENTALS_API),
        write('src/rentals.controller.ts', RENTALS_CONTROLLER_6),
      ],
      files: [
        'src/rentals.api.ts',
        'src/rentals.controller.ts',
        'src/rentals.remote.ts',
        'src/config/rentals-remote.config.ts',
      ],
    },
    calls: [plain('npx leyyo g remote Rentals')],
  },
  {
    example: {
      id: 'tr-client',
      title: 'Call it through the remote',
      intro: '',
      cwd: 'my-api',
      prepare: [write('test/rentals-client.test.ts', CLIENT_TEST)],
      files: ['test/rentals-client.test.ts'],
    },
    calls: [NPM_TEST],
  },
  {
    example: {
      id: 'tr-doctor',
      title: 'Check the project',
      intro: '',
      cwd: 'my-api',
      mayFail: true,
      cleanup: ['rm -f .answer.cjs answer.json'],
    },
    calls: [plain('npx leyyo doctor')],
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

/** The packages each step installs, as the reader types it. */
export const TUTORIAL_INSTALLS: Readonly<Record<string, string>> = {
  'tr-dtos': 'npm install @leyyo/rule-types',
  'tr-sqlite': 'npm install @leyyo/sql @leyyo/sql-sqlite @leyyo/sql-migrate',
  'tr-contract': 'npm install @leyyo/http',
};
