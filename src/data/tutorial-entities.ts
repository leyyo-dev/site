/**
 * The steps of the tutorial "Bikes as entities" (`/tutorial-entities/`, site-2), run for real by
 * `npm run cli:generate` (`commands/cli-examples.cjs`; `--guide` runs only the guides) after the
 * security tutorial, in the project it left (`my-api`): the bikes leave the SQLite table for
 * `@leyyo/entity` on PostgreSQL, with a new entity, Brand; their data is copied by a task, their
 * routes come from one declaration, a bike stores its brand's ref, a delete goes to the trash,
 * every write leaves its event, which the rentals side hears on Kafka, and the tests run on the
 * memory store. The rentals stay in SQL.
 *
 * The record store sits in its own schema, `velo_fleet`, of the `ly-postgres` test container the events
 * tutorial uses; the first step drops it and the tutorial's Kafka topics and group (hidden), so
 * every run starts from nothing and writes the same revisions. The page shows `Foobar123!!`, the test password of `ly-postgres`, for the
 * password of PostgreSQL; the run takes the real one from the Env block of the test containers' README (or from
 * `SQL_POSTGRES_FLEET_PASSWORD` of the generator's environment), which wins over `.env`. Answers
 * carry the times of their writes, which the page masks.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { CliExample } from './cli/types.ts';
import {
  KAFKA_COMMITTED,
  kafka,
  QUEUE_PASSWORD,
  SERVERS_UP,
  startDevWith,
} from './tutorial-servers.ts';

/** A file written as the step writes it. */
const write = (file: string, content: string): string => `cat > ${file} <<'EOF'\n${content}EOF`;

/**
 * The password of the record store's PostgreSQL: from the generator's environment, else from the
 * Env block of the test containers' README. The page and `.env` show the same value, `Foobar123!!`.
 */
const POSTGRES_PASSWORD = `\${SQL_POSTGRES_FLEET_PASSWORD:-$(grep -m1 '^SQL_POSTGRES_PASSWORD=' "$HOME/projects/leyyo/docker-compose/test-containers/README.md" | cut -d= -f2-)}`;

/**
 * The passwords a command of the run gets, even if `.env` was edited: the record store's and the
 * queue's (a task starts every connection of the application).
 */
const WITH_PASSWORD = `export SQL_POSTGRES_FLEET_PASSWORD="${POSTGRES_PASSWORD}" QUEUE_PGBOSS_PASSWORD="${QUEUE_PASSWORD}"`;

/**
 * The lines of a task run the page shows: without the lines of the build (npm's script lines,
 * the files it wrote; the page says so) and without what changes on every run, the id of the
 * application's context and how long the task took.
 */
const STABLE = `grep -v -E '^(> |$)|manifest written|leyyo\\.cli\\.Cli  written' | sed -E -e 's/  app#[0-9]+·[0-9a-f]+$//' -e 's/durationMs=[0-9]+/durationMs=…/'`;

/** Starts `npm run dev` once port 8040 is free and the containers run (`tutorial-servers.ts`). */
const START_DEV = startDevWith('/bikes', [WITH_PASSWORD]);

/**
 * Stops the dev server, waits until it ended (it drains: the listeners commit and leave their
 * groups) and port 8040 is free; a server of this project that outlived it is stopped too.
 */
const STOP_DEV = [
  'kill -- -$(cat dev.pid) 2>/dev/null',
  'for i in $(seq 1 40); do kill -0 -$(cat dev.pid) 2>/dev/null || break; sleep 0.5; done',
  'for i in $(seq 1 20); do curl -s -o /dev/null http://localhost:8040/hello || break; sleep 0.5; done',
  'here=$(pwd -P); for p in $(lsof -t -nP -iTCP:8040 -sTCP:LISTEN); do lsof -a -p $p -d cwd -Fn | grep -qx "n$here" && kill $p; done; sleep 1',
  'rm -f dev.pid answer.json dev-fleet.log',
].join('; ');

/**
 * Prints `answer.json` like `.answer.cjs`, with the times of the writes (`createdAt`, `updatedAt`)
 * replaced by `…` wherever they are: they change on every run.
 */
const ENTITY_PRINTER = `const masked = new Set(['createdAt', 'updatedAt', 'at']);
const answer = JSON.parse(require('node:fs').readFileSync('answer.json', 'utf8'));
const walk = (value) => {
  if (Array.isArray(value)) return value.map(walk);
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => key !== 'time' && key !== 'correlation')
      .map(([key, v]) => [key, masked.has(key) ? '…' : walk(v)]),
  );
};
console.log(JSON.stringify(walk(answer), null, 2));
`;

/**
 * Writes the lines of `dev.log` that the page shows: those of the application's own classes and of
 * the entity's relay, without the time and the call they ran in.
 */
const LOG_PRINTER = `const lines = require('node:fs').readFileSync('dev.log', 'utf8').split('\\n');
const head = /^\\d\\d:\\d\\d:\\d\\d\\.\\d{3}\\s+(INFO|WARN|ERROR)\\s+(\\S+)\\s{2}/;
const shown = /^(velo\\.)/;
for (const line of lines) {
  const m = head.exec(line);
  if (m !== null && shown.test(m[2])) {
    console.log(line.replace(/^\\S+\\s+/, '').replace(/\\s{2}[a-z]+#\\d+·[0-9a-f]+$/, ''));
  }
}
`;

/** Writes the log lines the page shows into `dev-fleet.log`. */
const LOG_EXTRACT = 'node .fleetlog.cjs > dev-fleet.log';

/** Waits until `dev.log` has the text, at most 120 seconds (a group joins Kafka slowly). */
const logHas = (text: string): string =>
  `for i in $(seq 1 480); do grep -q "${text}" dev.log && break; sleep 0.25; done`;

/** The people of the tutorial, as `test/tokens.ts` knows them. */
type Person = 'ada' | 'desk';

/** A curl as the page shows it, and as it runs. */
interface Call {
  readonly shown: string;
  readonly run: string;
}

interface CallOptions {
  /** Sends the token of this person (`$ADA` on the page, a file of the run). */
  readonly as?: Person;
  /** The HTTP method, when it is not GET or POST. */
  readonly method?: 'POST' | 'PATCH' | 'DELETE' | 'PUT';
  /** Run before the curl and not shown: a wait for what the call reads, the start of the server. */
  readonly before?: string;
  /** Run after the printer and not shown. */
  readonly after?: string;
}

const call = (path: string, body?: string, options: CallOptions = {}): Call => {
  const url = /[?&]/.test(path) ? `"http://localhost:8040${path}"` : `http://localhost:8040${path}`;
  const method = options.method === undefined ? '' : ` -X ${options.method}`;
  const data = body === undefined ? '' : ` -H "content-type: application/json" -d '${body}'`;
  const shownAuth =
    options.as === undefined ? '' : ` -H "authorization: Bearer $${options.as.toUpperCase()}"`;
  const runAuth =
    options.as === undefined ? '' : ` -H "authorization: Bearer $(cat .${options.as}.token)"`;
  // A 204 has no body: the printer shows nothing then.
  const curl = `rm -f answer.json; curl -s -o answer.json -w "HTTP %{http_code}\\n"${method} ${url}${runAuth}${data} && { [ -s answer.json ] && node .entity.cjs || true; }`;
  return {
    shown: `curl -w "HTTP %{http_code}\\n"${method} ${url}${shownAuth}${data}`,
    run: [options.before, curl, options.after].filter((p) => p !== undefined).join('; '),
  };
};

/** A command shown as it runs. */
const plain = (command: string): Call => ({ shown: command, run: command });

/** Signs tokens: `ADA=$(...)` on the page, a file of the run (a token changes on every run). */
const tokens = (...people: readonly Person[]): Call => ({
  shown: people
    .map((p) => `${p.toUpperCase()}=$(node --env-file=.env test/tokens.ts ${p})`)
    .join('\n'),
  run: people.map((p) => `node --env-file=.env test/tokens.ts ${p} > .${p}.token`).join(' && '),
});

/** A command that needs the password of PostgreSQL: shown without it. */
const withPassword = (command: string): Call => ({
  shown: command,
  run: `set -o pipefail; ${WITH_PASSWORD}; ${command} 2>&1 | ${STABLE}`,
});

const INSTALL = (packages: string): string =>
  `npm install --no-audit --no-fund --loglevel=error ${packages} > /dev/null`;

/** psql in the container, over its socket, as the reader runs it. */
const psql = (sql: string): string =>
  `docker exec ly-postgres psql -q -U leyyo -d leyyo_test -c "${sql}"`;

/**
 * Starts the tutorial on a PostgreSQL and a Kafka without its state: the schema of the entity
 * store, the topics of the entities and the group of the listener of an earlier run are dropped.
 */
const RESET: readonly string[] = [
  `${psql('DROP SCHEMA IF EXISTS velo_fleet CASCADE')} 2>&1 | grep -v NOTICE || true`,
  `${kafka('kafka-consumer-groups', '--delete --group my-api.fleet-watch')} > /dev/null 2>&1 || true`,
  `${kafka('kafka-topics', "--delete --if-exists --topic '^velo\\.rentals\\.(bike|brand)\\..*'")} > /dev/null 2>&1 || true`,
];

// ---------------------------------------------------------------------------------------------
// The files of the steps, as the reader writes them.

/** The keys of \`.env\` this tutorial adds, as the reader writes them (shown on the page). */
export const ENV_FLEET = `DEPLOY_ENV=development
SQL_POSTGRES_FLEET_HOST=127.0.0.1
SQL_POSTGRES_FLEET_PORT=35432
SQL_POSTGRES_FLEET_DATABASE=leyyo_test
SQL_POSTGRES_FLEET_USER=leyyo
SQL_POSTGRES_FLEET_PASSWORD=Foobar123!!
`;

/**
 * Adds the keys to \`.env\`. The page shows them, not the file: it holds the master key of data
 * protection, which changes on every run.
 */
const ENV_POSTGRES = `cat >> .env <<'EOF'\n${ENV_FLEET}EOF`;
const BRAND_ENTITY = `import { Field, Infer } from '@leyyo/core';
import { Entity, Enum, Filterable, InLookup } from '@leyyo/entity';
import type { BaseRef } from '@leyyo/entity-types';
import type { PlainText } from '@leyyo/rule-types';
import { BrandCountryItems } from './brand-country.ts';
import { FQN } from './leyyo/namespace.ts';

/** A brand of bikes: \`velo.rentals.Brand\`. */
@Entity(FQN, { mode: 'current' })
@Infer()
export class Brand {
  /** Given by the desk: \`corvelli\`. */
  id!: PlainText<{ min: 2; max: 30 }>;
  /** What a lookup of a brand calls its name. */
  @InLookup('name')
  name!: PlainText<{ max: 60 }>;
  /** inRef: a bike that stores its brand stores the brand's country with it. */
  @Field('object')
  @Enum(BrandCountryItems, { inRef: true })
  @Filterable()
  country!: BaseRef;
}

/** What another record stores of a brand: its id and its country's. */
export interface BrandRef extends BaseRef {
  country: BaseRef;
}
`;

/** The countries of the brands: a literal of its own, with the FQN `velo.rentals.BrandCountry`. */
const BRAND_COUNTRY = `// leyyo-define:literal
const ITEMS = ['IT', 'NL', 'DK'] as const;
/** The countries the brands of the fleet come from (ISO 3166-1). */
export type BrandCountry = (typeof ITEMS)[number];
/** Every value of \`BrandCountry\`. */
export const BrandCountryItems: readonly [BrandCountry, ...BrandCountry[]] = ITEMS;
`;

const BRAND_REPO = `import { Repo } from '@leyyo/entity';
import { Brand } from './brand.entity.ts';

/** The brands, in the collection \`brands\` of the record store \`main\`. */
export class BrandRepo extends Repo<Brand> {
  constructor() {
    super(Brand, { collection: 'brands', ids: 'given' });
  }
}

export const brandRepo = new BrandRepo();
`;

const BIKE_ENTITY = `import { Field, Infer } from '@leyyo/core';
import { Entity, Filterable, InLookup, Relation } from '@leyyo/entity';
import type { PlainText } from '@leyyo/rule-types';
import type { BikeKind } from './bike-kind.ts';
import { Brand, type BrandRef } from './brand.entity.ts';
import { FQN } from './leyyo/namespace.ts';

/** A bike of the fleet: \`velo.rentals.Bike\`. */
@Entity(FQN, { mode: 'current' })
@Infer()
export class Bike {
  /** Given, as the rentals know it: \`b-17\`. */
  id!: PlainText<{ min: 3; max: 20 }>;
  /** What a lookup of a bike calls its name. */
  @InLookup('name')
  model!: PlainText<{ max: 60 }>;

  @Filterable()
  kind!: BikeKind;
  /** Stored as the brand's ref: its id and its country's. */
  @Field('object | undefined')
  @Relation(() => Brand)
  @Filterable()
  brand?: BrandRef;
  /** In the workshop: not rented. Its before and after travel with \`record-updated\`. */
  isInRepair?: boolean;
}
`;

const BIKE_REPO = `import { Repo } from '@leyyo/entity';
import { Bike } from './bike.entity.ts';

/** The bikes, in the collection \`bikes\` of the record store \`main\`. */
export class BikeRepo extends Repo<Bike> {
  constructor() {
    super(Bike, { collection: 'bikes', ids: 'given' });
  }
}

export const bikeRepo = new BikeRepo();
`;

/** The steps of `src/main.ts` in this tutorial; each adds to the one before. */
type MainStep = 'store' | 'import' | 'routes' | 'events';
const MAIN_STEPS: readonly MainStep[] = ['store', 'import', 'routes', 'events'];

/** `src/main.ts` of the steps: the one of the security tutorial, with the entities. */
const main = (step: MainStep): string => {
  const at = (from: MainStep): boolean => MAIN_STEPS.indexOf(step) >= MAIN_STEPS.indexOf(from);
  const isImport = step === 'import';
  const isRoutes = at('routes');
  const isEvents = at('events');
  return [
    '// Starts the application: `npm run dev` while you work, `npm start` for the built one.',
    "import { lifecycle } from '@leyyo/core';",
    "import { BROKER_KAFKA_CONFIG, BrokerKafka } from '@leyyo/broker-kafka';",
    "import { caller } from '@leyyo/caller';",
    "import { entityContext } from '@leyyo/entity';",
    ...(isEvents ? ["import { EntityOutbox } from '@leyyo/entity/outbox';"] : []),
    "import { PostgresRecordStore } from '@leyyo/record-postgres';",
    "import { dataProtection } from '@leyyo/protect';",
    "import { QUEUE_PGBOSS_CONFIG, QueuePgboss } from '@leyyo/queue-pgboss';",
    "import { CronerProvider } from '@leyyo/scheduler-croner';",
    "import { httpSchedulerApi } from '@leyyo/scheduler-http';",
    "import { SQL_POSTGRES_CONFIG, SqlPostgres } from '@leyyo/sql-postgres';",
    "import { SQL_SQLITE_CONFIG, SqlSqlite } from '@leyyo/sql-sqlite';",
    "import '@leyyo/sql-migrate';",
    "import { SqlKeyStore } from './sql-key-store.ts';",
    "import { VeloSecurityProvider } from './velo-security.provider.ts';",
    "import './literals.ts';",
    "import { attach } from './leyyo/attach.ts';",
    "import './hello.controller.ts';",
    '// The repositories register themselves when their modules load.',
    "import './bike.repo.ts';",
    "import './brand.repo.ts';",
    ...(isRoutes
      ? ["import './bike.controller.ts';", "import './brand.controller.ts';"]
      : ["import './bikes.controller.ts';"]),
    ...(isImport ? ["import './import-bikes.task.ts';"] : []),
    "import './rentals.controller.ts';",
    "import './receipts.controller.ts';",
    "import './receipt.listener.ts';",
    "import './receipt-check.scheduler.ts';",
    "import './receipt-mail.worker.ts';",
    ...(isEvents ? ["import './fleet.listener.ts';"] : []),
    '',
    'SqlSqlite.create().configure(SQL_SQLITE_CONFIG).attach(); // SQL_SQLITE_FILE',
    '// The bikes and the brands: a PostgreSQL connection of their own, and the record store on it.',
    "SqlPostgres.create('fleet').configure(SQL_POSTGRES_CONFIG).attach(); // SQL_POSTGRES_FLEET_*",
    "PostgresRecordStore.create().database('fleet').schema('velo_fleet').attach();",
    '// Who writes a record: createdBy and updatedBy of every write.',
    'entityContext.use({ user: () => caller.userId, client: () => caller.clientId });',
    'BrokerKafka.create().configure(BROKER_KAFKA_CONFIG).attach(); // BROKER_KAFKA_*',
    ...(isEvents
      ? [
          '// Sends the events of the outbox to Kafka, from the start until the drain.',
          "EntityOutbox.create().configure({ broker: 'main' }).attach();",
        ]
      : []),
    'QueuePgboss.create()',
    '  .configure(QUEUE_PGBOSS_CONFIG) // QUEUE_PGBOSS_*',
    '  // pg-boss keeps the key of a job only on an exclusive queue.',
    "  .policies({ 'mails.send-receipt': 'exclusive' })",
    '  .attach();',
    'CronerProvider.create()',
    '  .scheduler({',
    "    // Open while you work; in production authorize checks the caller's token.",
    '    extensions: [httpSchedulerApi({ authorize: () => true })],',
    '  })',
    '  .attach();',
    '// The secret, the issuers and the audiences of the tokens come from SECURITY_JWT_*.',
    'VeloSecurityProvider.create().attach();',
    '// The keys of data protection, wrapped by PROTECT_MASTER_KEYS, in the database of the service.',
    "dataProtection.attach('main', new SqlKeyStore());",
    '',
    'attach.apply();',
    'await lifecycle.start();',
    '',
  ].join('\n');
};

const IMPORT_TASK = `import { logger, tasks } from '@leyyo/core';
import { sqls } from '@leyyo/sql';
import type { BikeKind } from './bike-kind.ts';
import { bikeRepo } from './bike.repo.ts';

const log = logger.named('velo.rentals.ImportBikes');

/**
 * Copies the bikes of the SQLite table \`bikes\` into the entity, with their ids, so the rentals
 * keep pointing at them. Run once: \`leyyo run fleet.import-bikes --build\`; a bike that is there
 * already is left as it is, so a second run copies nothing.
 */
tasks.define({
  name: 'fleet.import-bikes',
  description: 'Copies the bikes of the SQLite table into the Bike entity',
  run: async () => {
    const { rows } = await sqls
      .get()
      .execute<{ id: string; model: string; kind: BikeKind }>(
        'SELECT id, model, kind FROM bikes ORDER BY id',
      );
    let copied = 0;
    for (const row of rows) {
      if (!(await bikeRepo.exists(row.id))) {
        await bikeRepo.insert({ id: row.id, model: row.model, kind: row.kind });
        copied++;
      }
    }
    log.info('bikes copied', { found: rows.length, copied });
  },
});
`;

const MIGRATION_DROP_BIKES = `-- The bikes live in the entity now; the rentals keep their ids. SQLite cannot drop a foreign key,
-- and checks them inside the transaction a migration runs in: so rentals is made again without the
-- one on bikes, and receipts, which refers to rentals, with it. Then bikes goes.
CREATE TABLE rentals_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  bike_id TEXT NOT NULL,
  rider TEXT NOT NULL,
  hours INTEGER NOT NULL,
  total_eur INTEGER NOT NULL,
  phone TEXT
);
INSERT INTO rentals_new (id, bike_id, rider, hours, total_eur, phone)
  SELECT id, bike_id, rider, hours, total_eur, phone FROM rentals;

CREATE TABLE receipts_new (
  rental_id INTEGER PRIMARY KEY REFERENCES rentals_new (id),
  rider TEXT NOT NULL,
  total_eur INTEGER NOT NULL,
  address TEXT NOT NULL DEFAULT '',
  correlation_id TEXT NOT NULL,
  data_version INTEGER NOT NULL,
  attempt INTEGER NOT NULL
);
INSERT INTO receipts_new (rental_id, rider, total_eur, address, correlation_id, data_version, attempt)
  SELECT rental_id, rider, total_eur, address, correlation_id, data_version, attempt FROM receipts;

DROP TABLE receipts;
DROP TABLE rentals;
DROP TABLE bikes;
ALTER TABLE rentals_new RENAME TO rentals;
ALTER TABLE receipts_new RENAME TO receipts;
`;

/** `src/bike.api.ts`: the standard routes of the bikes. */
const BIKE_API = `import { Fqn } from '@leyyo/core';
import { HttpApi } from '@leyyo/common-http';
import { EntityApi } from '@leyyo/entity-http';
import { Bike } from './bike.entity.ts';
import { FQN } from './leyyo/namespace.ts';

/** The standard routes of the bikes, for the server and its clients alike: \`/bikes\`. */
@HttpApi('/bikes')
@Fqn(FQN)
export class BikeApi extends EntityApi(Bike, { except: ['clone', 'raw', 'report'] }) {}
`;

const BRAND_API = `import { Fqn } from '@leyyo/core';
import { HttpApi } from '@leyyo/common-http';
import { EntityApi } from '@leyyo/entity-http';
import { Brand } from './brand.entity.ts';
import { FQN } from './leyyo/namespace.ts';

/** The standard routes of the brands: \`/brands\`. */
@HttpApi('/brands')
@Fqn(FQN)
export class BrandApi extends EntityApi(Brand, { except: ['clone', 'raw', 'report'] }) {}
`;

/** The controller of an entity: the desk manages it, everyone reads it. */
const entityController = (
  name: 'Bike' | 'Brand',
  resource: string,
): string => `import { Fqn } from '@leyyo/core';
import type { HttpList } from '@leyyo/common-http';
import type { EntityDocument } from '@leyyo/entity';
import {
  EntityController,
  type FilterInput,
  type IdInput,
  type PageInput,
  type ViewInput,
} from '@leyyo/entity-http';
import { Authenticate, HasPermission, LoadPermissions, Public, Resource } from '@leyyo/security';
import { Controller } from '@leyyo/server';
import { ${name}Api } from './${resource}.api.ts';
import { ${name} } from './${resource}.entity.ts';
import { FQN } from './leyyo/namespace.ts';

/** Serves \`${name}Api\` from its repository: the desk (\`${resource}:manage\`) writes, everyone reads. */
@Controller()
@Fqn(FQN)
@Resource('${resource}')
@Authenticate()
@LoadPermissions()
@HasPermission('manage')
export class ${name}Controller extends EntityController(${name}Api, ${name}) {
  @Public()
  override list(input: PageInput & ViewInput): Promise<HttpList<EntityDocument>> {
    return super.list(input);
  }

  @Public()
  override filter(input: FilterInput): Promise<HttpList<EntityDocument>> {
    return super.filter(input);
  }

  @Public()
  override one(input: IdInput & ViewInput): Promise<EntityDocument> {
    return super.one(input);
  }
}
`;

/**
 * Changes a file of the tutorials before by its text: each pair replaces its first text with the
 * second. Fails when a text is not there, so a change of those tutorials is seen here.
 */
const swap = (file: string, lookups: readonly (readonly [string, string])[]): string =>
  `node -e '${`const fs = require("node:fs");
let text = fs.readFileSync(${JSON.stringify(file)}, "utf8");
for (const [from, to] of ${JSON.stringify(lookups)}) {
  if (!text.includes(from)) throw new Error(${JSON.stringify(file)} + ": not found: " + from);
  text = text.split(from).join(to);
}
fs.writeFileSync(${JSON.stringify(file)}, text);`.replaceAll("'", "'\\''")}'`;

/** The rentals read a bike from the entity now. */
const RENTALS_CONTROLLER_REPO = swap('src/rentals.controller.ts', [
  [
    "import { BikeService } from './bike.service.ts';\n",
    "import { bikeRepo } from './bike.repo.ts';\n",
  ],
  ['  @Inject(BikeService)\n  accessor bikes!: BikeService;\n\n', ''],
  [
    '    if ((await this.bikes.find(input.bikeId)) === undefined) {\n',
    '    if ((await bikeRepo.find(input.bikeId)) === undefined) {\n',
  ],
]);

/** A bike in the workshop is not rented. */
const RENTALS_CONTROLLER_REPAIR = swap('src/rentals.controller.ts', [
  [
    "import { BikeTakenError } from './errors/bike-taken.error.ts';\n",
    "import { BikeInRepairError } from './errors/bike-in-repair.error.ts';\nimport { BikeTakenError } from './errors/bike-taken.error.ts';\n",
  ],
  [
    "    if ((await bikeRepo.find(input.bikeId)) === undefined) {\n      throw new NotFoundError({ entity: 'bike', id: input.bikeId });\n    }\n",
    "    const bike = await bikeRepo.find(input.bikeId);\n    if (bike === undefined) {\n      throw new NotFoundError({ entity: 'bike', id: input.bikeId });\n    }\n    if (bike.isInRepair === true) {\n      throw new BikeInRepairError(input.bikeId);\n    }\n",
  ],
]);

/** The contract names the new error of \`rent\`, so its clients know it. */
const RENTALS_API_REPAIR = swap('src/rentals.api.ts', [
  [
    "import { BikeTakenError } from './errors/bike-taken.error.ts';\n",
    "import { BikeInRepairError } from './errors/bike-in-repair.error.ts';\nimport { BikeTakenError } from './errors/bike-taken.error.ts';\n",
  ],
  [
    '@Throws(NotFoundError, BikeTakenError)',
    '@Throws(NotFoundError, BikeTakenError, BikeInRepairError)',
  ],
]);

/** The desk manages the bikes and the brands now, instead of only adding bikes. */
const GRANTS_SWAP = swap('src/velo-security.provider.ts', [
  [
    "'s-0001': { permissions: ['bike:add', 'rental:see-all', 'receipt:see'] }, // the shop's desk",
    "// the shop's desk\n  's-0001': { permissions: ['bike:manage', 'brand:manage', 'rental:see-all', 'receipt:see'] },",
  ],
]);

/** The countries get their FQN where the bike kinds get theirs. */
const LITERALS_SWAP = swap('src/literals.ts', [
  [
    "import { BikeKindItems } from './bike-kind.ts';\n",
    "import { BikeKindItems } from './bike-kind.ts';\nimport { BrandCountryItems } from './brand-country.ts';\n",
  ],
  [
    "defineLiteral(BikeKindItems, FQN.of('BikeKind'));\n",
    "defineLiteral(BikeKindItems, FQN.of('BikeKind'));\ndefineLiteral(BrandCountryItems, FQN.of('BrandCountry'));\n",
  ],
]);

/**
 * The old SQL service and controller of the bikes take the type of the entity until the routes
 * step removes them: `velo.rentals.Bike` names one type, and `leyyo extract` refuses two.
 */
const BIKE_IMPORTS_TO_ENTITY = ['src/bike.service.ts', 'src/bikes.controller.ts']
  .map((file) =>
    swap(file, [
      [
        "import type { Bike } from './rentals.dto.ts';",
        "import type { Bike } from './bike.entity.ts';",
      ],
    ]),
  )
  .join(' && ');

/** `src/rentals.dto.ts` without `Bike`: the entity is the bike now. */
const RENTALS_DTO = `import type { Email, Integer, leyyo, PlainText } from '@leyyo/rule-types';

/** What a rider sends to rent a bike; who rents it comes from the token. */
export interface NewRental {
  bikeId: PlainText<{ min: 3; max: 20 }>;
  hours: Integer<{ min: 1; max: 72 }>;
  /** Where the shop calls when the bike is late: personal data, the last digits in logs. */
  phone?: PlainText<{ min: 6; max: 20 }> & leyyo.Pii<{ mask: 'partial' }>;
}

/** A rental, as it is kept and answered. */
export interface Rental extends NewRental {
  id: Integer;
  /** The e-mail address of the rider, from the token: personal data. */
  rider: Email & leyyo.Pii;
  totalEur: Integer;
}
`;

const BIKE_UPDATED = `import type { Integer, leyyo, PlainText } from '@leyyo/rule-types';

/** A change of a yes-or-no field: its value before the write and after it. */
export interface FlagChange {
  before?: boolean;
  after?: boolean;
}

/** The fields of a bike that a write changed, as far as the rentals read them; the others are kept as they come. */
export interface BikeHistory extends leyyo.AllowExtraProperties {
  isInRepair?: FlagChange;
}

/**
 * What \`velo.rentals.bike.record-updated\` carries, as far as the rentals read it; the other
 * fields of the event (who wrote, when) are kept as they come.
 */
export interface BikeUpdated extends leyyo.AllowExtraProperties {
  /** The bike's id. */
  id: PlainText;
  /** The bike's revision after the write. */
  revision: Integer;
  /** The stored fields the write changed. */
  fields?: PlainText[];
  /** The fields that changed, before and after. */
  values?: BikeHistory;
}
`;

const FLEET_LISTENER = `import { Fqn, Inject, InjectLogger, Input, type Logger } from '@leyyo/core';
import { Listener, OnEvent } from '@leyyo/broker';
import { entities } from '@leyyo/entity';
import { Public } from '@leyyo/security';
import { Bike } from './bike.entity.ts';
import type { BikeUpdated } from './bike-updated.dto.ts';
import { FQN } from './leyyo/namespace.ts';
import { RentalService } from './rental.service.ts';

// A write of a bike leaves record-updated, with the values that changed, because this reads it.
entities.hook({ lifecycle: { events: ['record-updated'], hasValues: true } }, { models: [Bike] });

/** Hears the writes of the bikes; reads in the group \`<service>.fleet-watch\`. */
@Listener({ purpose: 'fleet-watch' })
@Fqn(FQN)
@Public()
export class FleetListener {
  @Inject(RentalService)
  accessor rentals!: RentalService;

  @InjectLogger()
  accessor log!: Logger;

  /** A bike went to the workshop: if a rider has it out, the desk calls them. */
  @OnEvent('velo.rentals.bike.record-updated')
  @Input('velo.rentals.BikeUpdated')
  async bikeUpdated(data: BikeUpdated): Promise<void> {
    if (data.values?.isInRepair?.after !== true) {
      return;
    }
    const rental = await this.rentals.findByBike(data.id);
    if (rental !== undefined) {
      this.log.warn('bike sent to repair while out on a rental', {
        bikeId: data.id,
        rentalId: rental.id,
      });
    }
  }
}
`;

/**
 * Starts the listener's group on a Kafka without its state: the topic it reads is made with the
 * driver's 3 partitions and the group starts at its beginning, so the listener hears every event
 * however late it joins (as in the events tutorial).
 */
const FLEET_TOPIC: readonly string[] = [
  `${kafka('kafka-topics', '--create --if-not-exists --topic velo.rentals.bike.record-updated --partitions 3 --replication-factor 1')} > /dev/null`,
  `${kafka('kafka-consumer-groups', '--reset-offsets --to-earliest --group my-api.fleet-watch --topic velo.rentals.bike.record-updated --execute')} > /dev/null`,
];

/** Prints the events of a topic the relay sent, without what changes on every run. */
const EVENT_PRINTER = `const lines = require('node:fs').readFileSync(0, 'utf8').split('\\n').filter((l) => l.startsWith('{'));
for (const line of lines) {
  const event = JSON.parse(line);
  if (event.at !== undefined) event.at = '…';
  console.log(JSON.stringify(event));
}
`;

/** The last event of b-21 on its topic, as Kafka keeps it. */
const LAST_EVENT: Call = {
  shown: `${kafka('kafka-console-consumer', '--topic velo.rentals.bike.record-updated --from-beginning --timeout-ms 5000')} | grep '"b-21"' | tail -1`,
  run: `${kafka('kafka-console-consumer', '--topic velo.rentals.bike.record-updated --from-beginning --timeout-ms 5000')} 2>/dev/null | grep '"b-21"' | tail -1 | node .event.cjs`,
};

const FLEET_TEST = `import { strict as assert } from 'node:assert';
import { describe, test } from 'vitest';
import { brokers } from '@leyyo/broker';
import { BrokerMemory } from '@leyyo/broker/testing';
import { InvalidFilterError, RevisionConflictError } from '@leyyo/entity';
import { EntityOutbox } from '@leyyo/entity/outbox';
import { drainOutbox } from '@leyyo/entity/testing';
import { MemoryRecordStore } from '@leyyo/record/testing';
import { SQL_SQLITE_CONFIG, SqlSqlite } from '@leyyo/sql-sqlite';
import '@leyyo/sql-migrate';
import { testKit } from '@leyyo/test';
import { vitestKit } from '@leyyo/test/vitest';
import { BikeController } from '../src/bike.controller.ts';
import { BrandController } from '../src/brand.controller.ts';
import '../src/brand.repo.ts'; // registers the repository, as src/main.ts does
import { BikeInRepairError } from '../src/errors/bike-in-repair.error.ts';
import '../src/fleet.listener.ts';
import '../src/literals.ts';
import { RentalsController } from '../src/rentals.controller.ts';
import { as, attachSecurity, SECURITY_CONFIG } from './security.ts';

describe('the fleet as entities', () => {
  // The entities on the memory store, the events on the memory broker: no container.
  let outbox: ReturnType<EntityOutbox['attach']>;
  const app = vitestKit.useTestApp({
    config: {
      SQL_SQLITE_FILE: ':memory:',
      SQL_MIGRATE_ON_START: 'true',
      RENTALS_HOURLY_EUR: '10',
      ...SECURITY_CONFIG,
    },
    setup: () => {
      SqlSqlite.create().configure(SQL_SQLITE_CONFIG).attach();
      MemoryRecordStore.create().attach();
      BrokerMemory.create().configure({}).attach();
      outbox = EntityOutbox.create().configure({ broker: 'main' }).attach();
      attachSecurity();
    },
  });
  const bus = (): BrokerMemory => brokers.get() as BrokerMemory;
  /** Sends what the writes left in the outbox; the listeners handle it before it answers. */
  const relay = (): Promise<void> =>
    drainOutbox(outbox, () => bus().drain());

  test('a bike keeps its brand as a ref, and a list filters on its country', async () => {
    const desk = await as('desk');
    const brand = { id: 'corvelli', name: 'Corvelli', country: { id: 'IT' } };
    testKit.assertSuccess(await app().call(BrandController, 'create', brand, desk));
    const bike = { id: 'b-70', model: 'Corvelli Strada', kind: 'city', brand: { id: 'corvelli' } };
    testKit.assertSuccess(await app().call(BikeController, 'create', bike, desk));
    const other = { id: 'b-71', model: 'Cargo King', kind: 'cargo' };
    testKit.assertSuccess(await app().call(BikeController, 'create', other, desk));

    const where = [{ name: 'brand.country.id', op: 'eq' as const, values: ['IT'] }];
    const page = { limit: 20, offset: 0, fields: 'brand', where };
    const result = await app().call(BikeController, 'filter', page);
    assert.deepEqual(result.ok && result.body, {
      items: [
        {
          id: 'b-70',
          brand: { id: 'corvelli', name: 'Corvelli', country: { id: 'IT', name: 'IT' } },
        },
      ],
      pagination: { limit: 20, offset: 0, total: 1 },
    });
    const wrong = { limit: 20, offset: 0, where: [{ name: 'id', op: 'includes' as const }] };
    testKit.assertFailure(await app().call(BikeController, 'filter', wrong), InvalidFilterError);
  });

  test('a stale revision is refused', async () => {
    const desk = await as('desk');
    const patch = { id: 'b-71', revision: 1, model: 'Cargo King II' };
    testKit.assertSuccess(await app().call(BikeController, 'patch', patch, desk));
    const stale = { id: 'b-71', revision: 1, model: 'Cargo Queen' };
    testKit.assertFailure(
      await app().call(BikeController, 'patch', stale, desk),
      RevisionConflictError,
    );
  });

  test('a bike sent to repair while out is logged, and is not rented again', async () => {
    const rental = { bikeId: 'b-70', hours: 2 };
    testKit.assertSuccess(await app().call(RentalsController, 'rent', rental, await as('ada')));
    const repair = { id: 'b-70', revision: 1, isInRepair: true };
    testKit.assertSuccess(await app().call(BikeController, 'patch', repair, await as('desk')));
    await relay();

    const warned = app().logs.find(
      (l) => l.message === 'bike sent to repair while out on a rental',
    );
    assert.deepEqual(warned?.fields, { bikeId: 'b-70', rentalId: 1 });
    const again = { bikeId: 'b-70', hours: 1 };
    const refused = await app().call(RentalsController, 'rent', again, await as('grace'));
    testKit.assertFailure(refused, BikeInRepairError);
  });
});
`;

/**
 * Moves the tests of the tutorials before from the bikes controller of SQL to the entity's: its
 * \`create\` instead of \`add\`, and the memory store in their setup. Fails when a text it changes is
 * not there, so a change of those tutorials is seen here.
 */
const ENTITY_TESTS = `const fs = require('node:fs');
const files = ['test/rentals.test.ts', 'test/rentals-client.test.ts', 'test/security.test.ts', 'test/events.test.ts'];
for (const file of files) {
  let text = fs.readFileSync(file, 'utf8');
  const swaps = [
    ["import { BikesController } from '../src/bikes.controller.ts';\\n", "import { BikeController } from '../src/bike.controller.ts';\\nimport '../src/brand.repo.ts'; // the brand of a bike needs its repository\\n"],
    ["import { SQL_SQLITE_CONFIG, SqlSqlite } from '@leyyo/sql-sqlite';\\n", "import { MemoryRecordStore } from '@leyyo/record/testing';\\nimport { SQL_SQLITE_CONFIG, SqlSqlite } from '@leyyo/sql-sqlite';\\n"],
    ["      SqlSqlite.create().configure(SQL_SQLITE_CONFIG).attach();\\n", "      SqlSqlite.create().configure(SQL_SQLITE_CONFIG).attach();\\n      MemoryRecordStore.create().attach();\\n"],
    ["app().call(BikesController, 'add', ", "app().call(BikeController, 'create', "],
  ];
  for (const [from, to] of swaps) {
    if (!text.includes(from)) throw new Error(\`\${file}: not found: \${from}\`);
    text = text.split(from).join(to);
  }
  fs.writeFileSync(file, text);
}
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
      id: 'tb-store',
      title: 'The entities and their store',
      intro: '',
      cwd: 'my-api',
      prepare: [
        SERVERS_UP,
        ...RESET,
        INSTALL(
          '@leyyo/entity @leyyo/entity-types @leyyo/record @leyyo/record-sql @leyyo/record-postgres @leyyo/entity-http',
        ),
        write('.entity.cjs', ENTITY_PRINTER),
        write('.fleetlog.cjs', LOG_PRINTER),
        ENV_POSTGRES,
        write('src/brand-country.ts', BRAND_COUNTRY),
        LITERALS_SWAP,
        write('src/brand.entity.ts', BRAND_ENTITY),
        write('src/brand.repo.ts', BRAND_REPO),
        write('src/bike.entity.ts', BIKE_ENTITY),
        write('src/bike.repo.ts', BIKE_REPO),
        // One FQN per type: the entity is velo.rentals.Bike now, so the DTO of that name goes.
        write('src/rentals.dto.ts', RENTALS_DTO),
        BIKE_IMPORTS_TO_ENTITY,
        write('src/main.ts', main('store')),
      ],
      files: [
        'src/brand-country.ts',
        'src/literals.ts',
        'src/brand.entity.ts',
        'src/brand.repo.ts',
        'src/bike.entity.ts',
        'src/bike.repo.ts',
        'src/rentals.dto.ts',
        'src/main.ts',
      ],
    },
    calls: [
      plain(psql('CREATE SCHEMA velo_fleet')),
      withPassword('leyyo run entity.schema --dry-run --build'),
      withPassword('leyyo run entity.schema'),
      plain(psql('\\\\dt velo_fleet.*')),
    ],
  },
  {
    example: {
      id: 'tb-import',
      title: 'Copy the bikes',
      intro: '',
      cwd: 'my-api',
      prepare: [
        write('src/import-bikes.task.ts', IMPORT_TASK),
        write('src/main.ts', main('import')),
      ],
      files: ['src/import-bikes.task.ts'],
    },
    calls: [
      plain('sqlite3 rentals.db "SELECT id, model, kind FROM bikes ORDER BY id"'),
      withPassword('leyyo run fleet.import-bikes --build'),
      withPassword('leyyo run fleet.import-bikes'),
      plain(
        psql(
          "SELECT key, value->>'model' AS model, value->>'_revision' AS revision FROM velo_fleet.bikes ORDER BY key",
        ),
      ),
    ],
  },
  {
    example: {
      id: 'tb-routes',
      title: 'The standard routes',
      intro: '',
      cwd: 'my-api',
      prepare: [
        write('src/assets/migrations/sqlite/main/V005__drop_bikes.sql', MIGRATION_DROP_BIKES),
        'rm src/bikes.controller.ts src/bike.service.ts src/import-bikes.task.ts',
        RENTALS_CONTROLLER_REPO,
        GRANTS_SWAP,
        write('src/bike.api.ts', BIKE_API),
        write('src/bike.controller.ts', entityController('Bike', 'bike')),
        write('src/brand.api.ts', BRAND_API),
        write('src/brand.controller.ts', entityController('Brand', 'brand')),
        write('src/main.ts', main('routes')),
        ...START_DEV,
      ],
      files: [
        'src/assets/migrations/sqlite/main/V005__drop_bikes.sql',
        'src/bike.api.ts',
        'src/bike.controller.ts',
        'src/brand.api.ts',
        'src/velo-security.provider.ts',
        'src/rentals.controller.ts',
        'src/main.ts',
      ],
      cleanup: [KAFKA_COMMITTED, STOP_DEV],
    },
    calls: [
      call('/bikes?limit=2&offset=3&fields=model,kind'),
      tokens('desk'),
      call('/bikes', '{"id":"b-70","model":"Corvelli Strada","kind":"city"}', { as: 'desk' }),
      call('/bikes/b-70?revision=1', '{"model":"Corvelli Strada 2"}', {
        as: 'desk',
        method: 'PATCH',
      }),
      call('/bikes/b-70?revision=1', '{"kind":"e-bike"}', { as: 'desk', method: 'PATCH' }),
    ],
  },
  {
    example: {
      id: 'tb-refs',
      title: 'Refs and lookups',
      intro: '',
      cwd: 'my-api',
      prepare: [...START_DEV],
      cleanup: [KAFKA_COMMITTED, STOP_DEV],
    },
    calls: [
      call('/brands', '{"id":"corvelli","name":"Corvelli","country":{"id":"IT"}}', { as: 'desk' }),
      call('/brands', '{"id":"nordvind","name":"Nordvind","country":{"id":"DK"}}', { as: 'desk' }),
      call('/bikes/b-70?revision=2', '{"brand":{"id":"corvelli"}}', {
        as: 'desk',
        method: 'PATCH',
      }),
      call('/bikes/b-17?revision=1', '{"brand":{"id":"nordvind"}}', {
        as: 'desk',
        method: 'PATCH',
      }),
      call('/bikes/b-21?revision=1', '{"brand":{"id":"corvelli"}}', {
        as: 'desk',
        method: 'PATCH',
      }),
      plain(
        psql(
          "SELECT key, value->'brand' AS brand FROM velo_fleet.bikes WHERE value ? 'brand' ORDER BY key",
        ),
      ),
      call(
        '/bikes/filter?fields=model,brand',
        '{"where":[{"name":"brand.country.id","op":"eq","values":["IT"]}]}',
      ),
      call('/bikes/filter', '{"where":[{"name":"id","op":"includes","values":["b-1"]}]}'),
    ],
  },
  {
    example: {
      id: 'tb-trash',
      title: 'The trash',
      intro: '',
      cwd: 'my-api',
      prepare: [...START_DEV],
      cleanup: [KAFKA_COMMITTED, STOP_DEV],
    },
    calls: [
      call('/bikes/b-70', undefined, { as: 'desk', method: 'DELETE' }),
      call('/bikes/b-70'),
      plain(
        psql(
          "SELECT key, value->>'_trashId' IS NOT NULL AS trashed FROM velo_fleet.bikes WHERE key = 'b-70'",
        ),
      ),
    ],
  },
  {
    example: {
      id: 'tb-events',
      title: 'An event for whoever reads it',
      intro: '',
      cwd: 'my-api',
      prepare: [
        ...FLEET_TOPIC,
        write('.event.cjs', EVENT_PRINTER),
        write('src/bike-updated.dto.ts', BIKE_UPDATED),
        write('src/fleet.listener.ts', FLEET_LISTENER),
        RENTALS_CONTROLLER_REPAIR,
        RENTALS_API_REPAIR,
        write('src/main.ts', main('events')),
      ],
      files: [
        'src/errors/bike-in-repair.error.ts',
        'src/rentals.api.ts',
        'src/rentals.controller.ts',
        'src/bike-updated.dto.ts',
        'src/fleet.listener.ts',
        'src/main.ts',
        'dev-fleet.log',
      ],
      cleanup: [KAFKA_COMMITTED, STOP_DEV],
    },
    calls: [
      plain('npx leyyo g error BikeInRepair --parent conflict --params bikeId'),
      call('/bikes/b-21?revision=2', '{"isInRepair":true}', {
        as: 'desk',
        method: 'PATCH',
        before: START_DEV.join('; '),
        after: `${logHas('bike sent to repair')}; ${LOG_EXTRACT}`,
      }),
      plain(psql('SELECT count(*) AS waiting FROM velo_fleet.outbox')),
      LAST_EVENT,
      call('/bikes/b-17?revision=2', '{"isInRepair":true}', { as: 'desk', method: 'PATCH' }),
      tokens('ada'),
      call('/rentals', '{"bikeId":"b-17","hours":1}', { as: 'ada' }),
    ],
  },
  {
    example: {
      id: 'tb-test',
      title: 'Test them',
      intro: '',
      cwd: 'my-api',
      prepare: [
        write('test/fleet.test.ts', FLEET_TEST),
        write('.entity-tests.cjs', ENTITY_TESTS),
        'node .entity-tests.cjs && rm .entity-tests.cjs',
      ],
      files: ['test/fleet.test.ts', 'test/rentals.test.ts'],
      cleanup: ['rm -f .entity.cjs .fleetlog.cjs .event.cjs answer.json .ada.token .desk.token'],
    },
    calls: [NPM_TEST],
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
  'tb-store':
    'npm install @leyyo/entity @leyyo/entity-types @leyyo/record @leyyo/record-sql @leyyo/record-postgres @leyyo/entity-http',
};
