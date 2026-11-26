/**
 * The steps of the tutorial "Security" (`/tutorial-security/`, site-2), run for real by
 * `npm run cli:generate` (`commands/cli-examples.cjs`; `--guide` runs only the guides) after the
 * events tutorial, in the project it left (`my-api`): a JWT on the rentals, permissions from a
 * provider, the rider taken from the token, riders who see only their own rentals, personal data in
 * the logs, a phone number encrypted at rest, and their tests. The tokens are signed with a secret
 * of `.env` (HS256) by a small module of the tests, so nothing needs an identity provider; the
 * tokens change on every run, so the page never shows one. The application runs on the containers
 * the events tutorial set up, Kafka in `my-kafka` and pg-boss on `my-postgres`, with the keys of
 * `.env` that tutorial wrote and the hidden helpers of `tutorial-servers.ts`; the tests keep the
 * memory drivers.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { CliExample } from './cli/types.ts';
import { ANSWER_PRINTER } from './getting-started.ts';
import { KAFKA_COMMITTED, startDev } from './tutorial-servers.ts';

/** A file written as the step writes it. */
const write = (file: string, content: string): string => `cat > ${file} <<'EOF'\n${content}EOF`;

/** Starts `npm run dev` once port 3000 is free and the containers run (`tutorial-servers.ts`). */
const START_DEV = startDev('/bikes');

/**
 * Stops the dev server, waits until it ended (it drains: the listener commits and leaves its
 * group) and port 3000 is free; a server of this project that outlived
 * `leyyo gen --watch --run` is stopped too (as in the rental tutorial).
 */
const STOP_DEV = [
  'kill -- -$(cat dev.pid) 2>/dev/null',
  'for i in $(seq 1 40); do kill -0 -$(cat dev.pid) 2>/dev/null || break; sleep 0.5; done',
  'for i in $(seq 1 20); do curl -s -o /dev/null http://localhost:3000/hello || break; sleep 0.5; done',
  'here=$(pwd -P); for p in $(lsof -t -nP -iTCP:3000 -sTCP:LISTEN); do lsof -a -p $p -d cwd -Fn | grep -qx "n$here" && kill $p; done; sleep 1',
  'rm -f dev.pid answer.json dev-security.log',
].join('; ');

/**
 * Writes the lines of `dev.log` that the page shows: those of the rentals controller and of the
 * input checks, without the time and the call they ran in (its number changes with the curls that
 * wait for the server).
 */
const LOG_PRINTER = `const lines = require('node:fs').readFileSync('dev.log', 'utf8').split('\\n');
const head = /^\\d\\d:\\d\\d:\\d\\d\\.\\d{3}\\s+(INFO|WARN|ERROR)\\s+(\\S+)\\s{2}/;
const shown = /^(velo\\.rentals\\.RentalsController|leyyo\\.core\\.Dto)$/;
for (const line of lines) {
  const m = head.exec(line);
  if (m !== null && shown.test(m[2])) {
    console.log(line.replace(/^\\S+\\s+/, '').replace(/\\s{2}[a-z]+#\\d+·[0-9a-f]+$/, ''));
  }
}
`;

/** Writes the log lines the page shows into `dev-security.log`. */
const LOG_EXTRACT = 'node .seclog.cjs > dev-security.log';

/** Waits until `dev.log` has the text, at most 20 seconds. */
const logHas = (text: string): string =>
  `for i in $(seq 1 80); do grep -q "${text}" dev.log && break; sleep 0.25; done`;

/** The people of the tutorial, as `test/tokens.ts` knows them. */
type Person = 'ada' | 'grace' | 'linus' | 'mia' | 'desk';

/** The shell variable of a person's token on the page: `$ADA`. */
const variableOf = (person: Person): string => person.toUpperCase();

/** A curl as the page shows it, and as it runs. */
interface Call {
  readonly shown: string;
  readonly run: string;
}

interface CallOptions {
  /** Sends the token of this person (`$ADA` on the page, a file of the run). */
  readonly as?: Person;
  /** Prints the `WWW-Authenticate` header after the status. */
  readonly isChallengeShown?: boolean;
  /** Run after the printer and not shown. */
  readonly after?: string;
}

const call = (path: string, body?: string, options: CallOptions = {}): Call => {
  const url = path.includes('?')
    ? `"http://localhost:3000${path}"`
    : `http://localhost:3000${path}`;
  const format =
    options.isChallengeShown === true
      ? '"HTTP %{http_code}  WWW-Authenticate: %header{www-authenticate}\\n"'
      : '"HTTP %{http_code}\\n"';
  const data = body === undefined ? '' : ` -H "content-type: application/json" -d '${body}'`;
  const shownAuth =
    options.as === undefined ? '' : ` -H "authorization: Bearer $${variableOf(options.as)}"`;
  const runAuth =
    options.as === undefined ? '' : ` -H "authorization: Bearer $(cat .${options.as}.token)"`;
  const curl = `curl -s -o answer.json -w ${format} ${url}${runAuth}${data} && node .answer.cjs`;
  return {
    shown: `curl -w ${format} ${url}${shownAuth}${data}`,
    run: [curl, options.after].filter((p) => p !== undefined).join('; '),
  };
};

/** A command shown as it runs. */
const plain = (command: string): Call => ({ shown: command, run: command });

/** Signs tokens: `ADA=$(...)` on the page, a file of the run (a token changes on every run). */
const tokens = (...people: readonly Person[]): Call => ({
  shown: people
    .map((p) => `${variableOf(p)}=$(node --env-file=.env test/tokens.ts ${p})`)
    .join('\n'),
  run: people.map((p) => `node --env-file=.env test/tokens.ts ${p} > .${p}.token`).join(' && '),
});

const INSTALL = (packages: string): string =>
  `npm install --no-audit --no-fund --loglevel=error ${packages} > /dev/null`;

// ---------------------------------------------------------------------------------------------
// The files of the steps, as the reader writes them.

const ENV_JWT =
  'printf "SECURITY_JWT_SECRET=a-dev-secret-of-velo-rentals-32-bytes-or-more\\nSECURITY_JWT_ISSUERS=https://id.velo.example\\nSECURITY_JWT_AUDIENCES=velo-rentals\\n" >> .env';

const TOKENS = `// Access tokens for the people of Velo, signed as the identity provider would sign them. The tests
// import tokenOf; on a developer machine \`node --env-file=.env test/tokens.ts ada\` prints one.
import { jose } from '@leyyo/security-jwt';

/** The people of the tutorial, as the identity provider knows them. */
export const PEOPLE = {
  ada: { sub: 'r-1001', email: 'ada@velo.example' },
  grace: { sub: 'r-1002', email: 'grace@velo.example' },
  linus: { sub: 'r-1003', email: 'linus@velo.example' },
  mia: { sub: 'r-1004', email: 'mia@velo.example' },
  desk: { sub: 's-0001', email: 'desk@velo.example' },
} as const;

export type Person = keyof typeof PEOPLE;

/** What a token is signed with: the values of \`SECURITY_JWT_*\`. */
export interface TokenKeys {
  secret: string;
  issuer: string;
  audience: string;
}

/** An access token of the person, valid for an hour. */
export function tokenOf(person: Person, keys: TokenKeys): Promise<string> {
  return new jose.SignJWT({ ...PEOPLE[person], azp: 'velo-app' })
    .setProtectedHeader({ alg: 'HS256', typ: 'at+jwt' })
    .setIssuer(keys.issuer)
    .setAudience(keys.audience)
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(new TextEncoder().encode(keys.secret));
}

if (import.meta.main) {
  const person = process.argv[2] ?? '';
  if (!(person in PEOPLE)) {
    console.error(\`usage: test/tokens.ts \${Object.keys(PEOPLE).join('|')}\`);
    process.exit(1);
  }
  const env = (key: string): string => process.env[key]?.split(';')[0] ?? '';
  const keys = {
    secret: env('SECURITY_JWT_SECRET'),
    issuer: env('SECURITY_JWT_ISSUERS'),
    audience: env('SECURITY_JWT_AUDIENCES'),
  };
  console.log(await tokenOf(person as Person, keys));
}
`;

/** `src/main.ts` of the steps; each adds its lines to the one before. */
const main = (step: 'jwt' | 'permissions' | 'protect'): string => {
  const isOwn = step !== 'jwt';
  const isProtect = step === 'protect';
  return [
    '// Starts the application: `npm run dev` while you work, `npm start` for the built one.',
    "import { lifecycle } from '@leyyo/core';",
    "import { BROKER_KAFKA_CONFIG, BrokerKafka } from '@leyyo/broker-kafka';",
    ...(isProtect ? ["import { dataProtection } from '@leyyo/protect';"] : []),
    "import { QUEUE_PGBOSS_CONFIG, QueuePgboss } from '@leyyo/queue-pgboss';",
    "import { CronerProvider } from '@leyyo/scheduler-croner';",
    "import { httpSchedulerApi } from '@leyyo/scheduler-http';",
    ...(isOwn ? [] : ["import { JwtSecurityProvider } from '@leyyo/security-jwt';"]),
    "import { NodeHttpProvider } from '@leyyo/server-node';",
    "import { SQL_SQLITE_CONFIG, SqlSqlite } from '@leyyo/sql-sqlite';",
    "import '@leyyo/sql-migrate';",
    ...(isProtect ? ["import { SqlKeyStore } from './sql-key-store.ts';"] : []),
    ...(isOwn ? ["import { VeloSecurityProvider } from './velo-security.provider.ts';"] : []),
    "import './literals.ts';",
    "import './hello.controller.ts';",
    "import './bikes.controller.ts';",
    "import './rentals.controller.ts';",
    "import './receipts.controller.ts';",
    "import './receipt.listener.ts';",
    "import './receipt-check.scheduler.ts';",
    "import './receipt-mail.worker.ts';",
    '',
    'NodeHttpProvider.create()',
    "  .http({ port: Number(process.env['PORT'] ?? 3000) })",
    '  .attach();',
    'SqlSqlite.create().configure(SQL_SQLITE_CONFIG).attach(); // SQL_SQLITE_FILE',
    'BrokerKafka.create().configure(BROKER_KAFKA_CONFIG).attach(); // BROKER_KAFKA_*',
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
    isOwn ? 'VeloSecurityProvider.create().attach();' : 'JwtSecurityProvider.create().attach();',
    ...(isProtect
      ? [
          '// The keys of data protection, wrapped by PROTECT_MASTER_KEYS, in the database of the service.',
          'dataProtection.configure({ store: new SqlKeyStore() });',
        ]
      : []),
    '',
    'await lifecycle.start();',
    '',
  ].join('\n');
};

const VELO_SECURITY_PROVIDER = `import { caller } from '@leyyo/caller';
import { Fqn } from '@leyyo/core';
import type { CallerGrants } from '@leyyo/security';
import { JwtSecurityProvider, JwtSecuritySetup } from '@leyyo/security-jwt';
import { FQN } from './namespace.ts';

/**
 * What Velo's IAM grants each person, by the \`sub\` of their token. Stands for the IAM service:
 * permissions never come from the token, so a grant taken back counts from the next call on.
 */
const GRANTS: Readonly<Record<string, CallerGrants>> = {
  'r-1001': { permissions: ['rental:create'] }, // Ada
  'r-1002': { permissions: ['rental:create'] }, // Grace
  'r-1003': { permissions: ['rental:create'] }, // Linus
  'r-1004': { permissions: [] }, // Mia: signed up, her ID not checked yet, so no rentals
  's-0001': { permissions: ['bike:add', 'rental:see-all', 'receipt:see'] }, // the shop's desk
};

/** The security of Velo: the JWT scheme, and the grants of IAM for \`@LoadPermissions\`. */
@Fqn(FQN)
export class VeloSecurityProvider extends JwtSecurityProvider {
  static override create(name?: string): JwtSecuritySetup<VeloSecurityProvider> {
    return new JwtSecuritySetup(name, (o, n) => new VeloSecurityProvider(n, o, 'velo'));
  }

  override loadPermissions(): CallerGrants {
    return GRANTS[caller.userId ?? ''] ?? {};
  }
}
`;

const BIKES_CONTROLLER = `import { Fqn, Inject } from '@leyyo/core';
import { Get, HttpList, PageQuery, Post } from '@leyyo/common-http';
import { Authenticate, HasPermission, LoadPermissions, Public, Resource } from '@leyyo/security';
import { Controller } from '@leyyo/server';
import { BikeService } from './bike.service.ts';
import { FQN } from './namespace.ts';
import type { Bike } from './rentals.dto.ts';

/** The fleet: \`POST /bikes\` for the desk, \`GET /bikes?limit=&offset=\` for everyone. */
@Controller({ path: '/bikes' })
@Fqn(FQN)
@Resource('bike')
@Authenticate()
@LoadPermissions()
export class BikesController {
  @Inject(BikeService) accessor bikes!: BikeService;

  /** Adds a bike to the fleet. */
  @Post()
  @HasPermission('add')
  add(input: Bike): Promise<Bike> {
    return this.bikes.insert(input);
  }

  /** A page of the fleet. */
  @Get()
  @Public()
  async list(input: PageQuery): Promise<HttpList<Bike>> {
    const { items, total } = await this.bikes.list(input.limit, input.offset);
    return HttpList.of(items, { limit: input.limit, offset: input.offset, total });
  }
}
`;

const RECEIPTS_CONTROLLER = `import { Fqn, Inject } from '@leyyo/core';
import { Get, HttpList, PageQuery } from '@leyyo/common-http';
import { Authenticate, HasPermission, LoadPermissions, Resource } from '@leyyo/security';
import { Controller } from '@leyyo/server';
import { FQN } from './namespace.ts';
import { ReceiptService } from './receipt.service.ts';
import type { Receipt } from './receipts.dto.ts';

/** The receipts, for the desk: \`GET /receipts?limit=&offset=\`. */
@Controller({ path: '/receipts' })
@Fqn(FQN)
@Resource('receipt')
@Authenticate()
@LoadPermissions()
export class ReceiptsController {
  @Inject(ReceiptService) accessor receipts!: ReceiptService;

  /** A page of the receipts. */
  @Get()
  @HasPermission('see')
  async list(input: PageQuery): Promise<HttpList<Receipt>> {
    const { items, total } = await this.receipts.list(input.limit, input.offset);
    return HttpList.of(items, { limit: input.limit, offset: input.offset, total });
  }
}
`;

type ControllerStep = 'jwt' | 'permissions' | 'claims' | 'records' | 'pii';
const CONTROLLER_STEPS: readonly ControllerStep[] = [
  'jwt',
  'permissions',
  'claims',
  'records',
  'pii',
];

/** `src/rentals.controller.ts` of the steps; each adds to the one before. */
const rentalsController = (step: ControllerStep): string => {
  const at = (from: ControllerStep): boolean =>
    CONTROLLER_STEPS.indexOf(step) >= CONTROLLER_STEPS.indexOf(from);
  const isPermissions = at('permissions');
  const isClaims = at('claims');
  const isRecords = at('records');
  const isPii = at('pii');
  const core = [
    ...(isClaims ? ['AUTH_CLAIMS', 'callScope'] : []),
    'Fqn',
    'Inject',
    'InjectConfig',
    ...(isPii ? ['InjectLogger'] : []),
    'NotFoundError',
    ...(isRecords ? ['permissionCheck'] : []),
    ...(isPii ? ['type Logger'] : []),
  ];
  const security = isPermissions
    ? [
        'Authenticate',
        ...(isClaims ? ['claimTexts'] : []),
        'HasPermission',
        'LoadPermissions',
        ...(isClaims ? ['RequireClaim'] : []),
        'Resource',
      ]
    : ['Authenticate'];
  const list = (names: readonly string[], from: string): string =>
    names.length > 4
      ? `import {\n${names.map((n) => `  ${n},`).join('\n')}\n} from '${from}';`
      : `import { ${names.join(', ')} } from '${from}';`;
  return `${isPii ? "import { caller } from '@leyyo/caller';\n" : ''}${list(core, '@leyyo/core')}
${isRecords ? "import { HttpList, type PageQuery } from '@leyyo/common-http';\n" : ''}${isClaims ? "import type { Email } from '@leyyo/rule-types';\n" : ''}${list(security, '@leyyo/security')}
import { Controller } from '@leyyo/server';
import { BikeService } from './bike.service.ts';
import { RentalsConfig } from './config/rentals.config.ts';
import { BikeTakenError } from './errors/bike-taken.error.ts';
import { FQN } from './namespace.ts';
import { RentalProducer } from './rental.producer.ts';
import { RentalService } from './rental.service.ts';
import { RentalsApi, type BikeRef } from './rentals.api.ts';
import type { NewRental, Rental } from './rentals.dto.ts';

/** Serves \`RentalsApi\`: the route, its input, output and errors come from the contract. */
@Controller()
@Fqn(FQN)
${isPermissions ? "@Resource('rental')\n" : ''}@Authenticate()
${isPermissions ? '@LoadPermissions()\n' : ''}export class RentalsController extends RentalsApi {
  @Inject(BikeService) accessor bikes!: BikeService;
  @Inject(RentalService) accessor rentals!: RentalService;
  @Inject(RentalProducer) accessor events!: RentalProducer;
  @InjectConfig(RentalsConfig) accessor config!: RentalsConfig;
${isPii ? '  @InjectLogger() accessor log!: Logger;\n' : ''}
${isPermissions ? "  @HasPermission('create')\n" : ''}${isClaims ? "  @RequireClaim('email')\n" : ''}  override async rent(input: NewRental): Promise<Rental> {
    if ((await this.bikes.find(input.bikeId)) === undefined) {
      throw new NotFoundError({ entity: 'bike', id: input.bikeId });
    }
    const current = await this.rentals.findByBike(input.bikeId);
    if (current !== undefined) {
      throw new BikeTakenError(input.bikeId, current.id);
    }
    const rental = await this.rentals.insert({
      ...input,
${isClaims ? '      rider: this.rider(),\n' : ''}      totalEur: input.hours * this.config.hourlyEur,
    });
${isPii ? "    this.log.info('bike rented', { rental, by: caller.userId });\n" : ''}    // The bike id is the key: the events of one bike keep their order.
    await this.events.bikeRented(
      {
        rentalId: rental.id,
        bikeId: rental.bikeId,
        rider: rental.rider,
        hours: rental.hours,
        totalEur: rental.totalEur,
      },
      { key: rental.bikeId },
    );
    return rental;
  }
${
  isRecords
    ? `
  @RequireClaim('email')
  override async list(input: PageQuery): Promise<HttpList<Rental>> {
    const rider = this.mayAll() ? undefined : this.rider();
    const { items, total } = await this.rentals.list(rider, input.limit, input.offset);
    return HttpList.of(items, { limit: input.limit, offset: input.offset, total });
  }
`
    : ''
}
${isRecords ? "  @RequireClaim('email')\n" : ''}  override async current(input: BikeRef): Promise<Rental> {
    const rental = await this.rentals.findByBike(input.bikeId);
${
  isRecords
    ? `    // Another rider's rental is not found: a 403 would tell that the bike is out.
    if (rental === undefined || (!this.mayAll() && rental.rider !== this.rider())) {`
    : '    if (rental === undefined) {'
}
      throw new NotFoundError({ entity: 'rental', id: input.bikeId });
    }
    return rental;
  }
${
  isRecords
    ? `
  /** Whether the caller sees every rental: \`rental:see-all\` (or \`glo:see-all\`) of IAM. */
  private mayAll(): boolean {
    return permissionCheck.has('see-all', 'rental');
  }
`
    : ''
}${
    isClaims
      ? `
  /** The rider of the call: the \`email\` claim of the token, which \`@RequireClaim\` asks for. */
  private rider(): Email {
    return claimTexts.of(callScope()?.find(AUTH_CLAIMS)?.['email'])[0] as Email;
  }
`
      : ''
  }}
`;
};

/** `src/rentals.dto.ts` of the steps. */
const rentalsDto = (step: 'claims' | 'pii' | 'protect'): string => {
  const isPii = step !== 'claims';
  const isProtect = step === 'protect';
  return `import type { Email, Integer, ${isPii ? 'leyyo, ' : ''}PlainText } from '@leyyo/rule-types';
import type { BikeKind } from './bike-kind.ts';

/** A bike of the fleet. */
export interface Bike {
  id: PlainText<{ min: 3; max: 20 }>;
  model: PlainText<{ max: 60 }>;
  kind: BikeKind;
}

/** What a rider sends to rent a bike; who rents it comes from the token. */
export interface NewRental {
  bikeId: PlainText<{ min: 3; max: 20 }>;
  hours: Integer<{ min: 1; max: 72 }>;${
    isProtect
      ? `
  /** Where the shop calls when the bike is late: personal data, the last digits in logs. */
  phone?: PlainText<{ min: 6; max: 20 }> & leyyo.Pii<{ mask: 'partial' }>;`
      : ''
  }
}

/** A rental, as it is kept and answered. */
export interface Rental extends NewRental {
  id: Integer;
  /** The e-mail address of the rider, from the token: personal data. */
  rider: Email${isPii ? ' & leyyo.Pii' : ''};
  totalEur: Integer;
}
`;
};

const RENTALS_API = `import { Fqn, NotFoundError } from '@leyyo/core';
import { contract, Get, HttpApi, HttpList, PageQuery, Post, Throws } from '@leyyo/common-http';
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
@Fqn(FQN)
export class RentalsApi {
  /** Rents a bike of the fleet, unless it is out already. */
  @Post()
  @Throws(NotFoundError, BikeTakenError)
  rent(input: NewRental): Promise<Rental> {
    return contract(input);
  }

  /** A page of the rentals the caller may see, by id. */
  @Get()
  list(input: PageQuery): Promise<HttpList<Rental>> {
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

/** The list of `src/rental.service.ts`, the same in both of its versions. */
const RENTAL_LIST = (row: string, read: string): string => `
  /**
   * A page of the rentals, by id, and how many there are in all: those of one rider, or every
   * rental without one. The rider is a condition of the query, so the total counts only theirs.
   */
  async list(
    rider: string | undefined,
    limit: number,
    offset: number,
  ): Promise<{ items: Rental[]; total: number }> {
    const where = rider === undefined ? '' : 'WHERE rider = ?';
    const params = rider === undefined ? [] : [rider];
    const page = await this.db.execute<${row}>(
      \`SELECT \${COLUMNS} FROM rentals \${where} ORDER BY id LIMIT ? OFFSET ?\`,
      [...params, limit, offset],
    );
    const count = await this.db.execute<{ total: number }>(
      \`SELECT COUNT(*) AS total FROM rentals \${where}\`,
      params,
    );
    return { items: ${read}, total: count.rows[0]?.total ?? 0 };
  }
`;

const RENTAL_SERVICE_LIST = `import { Fqn, Injectable } from '@leyyo/core';
import { InjectSql, type SqlBase } from '@leyyo/sql';
import { FQN } from './namespace.ts';
import type { Rental } from './rentals.dto.ts';

const COLUMNS = 'id, bike_id AS bikeId, rider, hours, total_eur AS totalEur';

/** The rentals, in the table \`rentals\`. */
@Injectable()
@Fqn(FQN)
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
${RENTAL_LIST('Rental', 'page.rows')}}
`;

const RENTAL_SERVICE_PROTECT = `import { Fqn, Injectable } from '@leyyo/core';
import { dataProtection } from '@leyyo/protect';
import { InjectSql, type SqlBase } from '@leyyo/sql';
import { FQN } from './namespace.ts';
import type { Rental } from './rentals.dto.ts';

const COLUMNS = 'id, bike_id AS bikeId, rider, hours, total_eur AS totalEur, phone';

/** A row of \`rentals\`: the phone as it is stored, protected, or null. */
type RentalRow = Omit<Rental, 'phone'> & { phone: string | null };

/** The rentals, in the table \`rentals\`; the phone of the rider is stored protected. */
@Injectable()
@Fqn(FQN)
export class RentalService {
  @InjectSql() accessor db!: SqlBase;
  /** Only a protector of this purpose reads a stored phone. */
  private readonly phones = dataProtection.forPurpose('velo.rentals.rider-phone');

  async insert(rental: Omit<Rental, 'id'>): Promise<Rental> {
    const phone = rental.phone === undefined ? null : this.phones.protect(rental.phone);
    const { rows } = await this.db.execute<RentalRow>(
      \`INSERT INTO rentals (bike_id, rider, hours, total_eur, phone) VALUES (?, ?, ?, ?, ?) RETURNING \${COLUMNS}\`,
      [rental.bikeId, rental.rider, rental.hours, rental.totalEur, phone],
    );
    return this.read(rows[0]!);
  }

  async findByBike(bikeId: string): Promise<Rental | undefined> {
    const { rows } = await this.db.execute<RentalRow>(
      \`SELECT \${COLUMNS} FROM rentals WHERE bike_id = ?\`,
      [bikeId],
    );
    return rows[0] === undefined ? undefined : this.read(rows[0]);
  }
${RENTAL_LIST('RentalRow', 'page.rows.map((r) => this.read(r))')}
  /** A rental as the service answers it: the phone read back, left out when there is none. */
  private read({ phone, ...rental }: RentalRow): Rental {
    return phone === null ? rental : { ...rental, phone: this.phones.unprotect(phone) };
  }
}
`;

const MIGRATION_PHONE = `ALTER TABLE rentals ADD COLUMN phone TEXT;

CREATE TABLE protection_keys (
  id INTEGER PRIMARY KEY,
  stored TEXT NOT NULL
);
`;

const SQL_KEY_STORE = `import { Fqn, Injectable, OnBootstrap } from '@leyyo/core';
import {
  ProtectionHost,
  type ProtectionKeyChanges,
  type ProtectionKeyStore,
  type StoredProtectionKey,
} from '@leyyo/protect';
import { sqls } from '@leyyo/sql';
import { SqlMigrateHost } from '@leyyo/sql-migrate';
import { FQN } from './namespace.ts';

/**
 * The key ring of data protection in the table \`protection_keys\`: each key as JSON, wrapped by a
 * master key of \`PROTECT_MASTER_KEYS\`, so the database never holds a key in clear.
 */
@Fqn(FQN)
export class SqlKeyStore implements ProtectionKeyStore {
  async list(): Promise<readonly StoredProtectionKey[]> {
    const { rows } = await sqls
      .get()
      .execute<{ stored: string }>('SELECT stored FROM protection_keys ORDER BY id');
    return rows.map((r) => JSON.parse(r.stored) as StoredProtectionKey);
  }

  async insert(key: StoredProtectionKey): Promise<boolean> {
    const { rows } = await sqls
      .get()
      .execute(
        'INSERT INTO protection_keys (id, stored) VALUES (?, ?) ON CONFLICT (id) DO NOTHING RETURNING id',
        [key.id, JSON.stringify(key)],
      );
    return rows.length === 1;
  }

  async update(id: number, changes: ProtectionKeyChanges): Promise<void> {
    const key = (await this.list()).find((k) => k.id === id);
    if (key !== undefined) {
      await sqls
        .get()
        .execute('UPDATE protection_keys SET stored = ? WHERE id = ?', [
          JSON.stringify({ ...key, ...changes }),
          id,
        ]);
    }
  }
}

/** Orders the start: the migrations make \`protection_keys\` before the key ring is loaded from it. */
@Injectable()
@Fqn(FQN)
export class SqlKeyStoreHost {
  /** Nothing to do; its place in the order is what counts. */
  @OnBootstrap({ after: [SqlMigrateHost], before: [ProtectionHost] })
  order(): Promise<void> {
    return Promise.resolve();
  }
}
`;

const RENTALS_REMOTE = `import { AUTH_TOKEN, callScope, config } from '@leyyo/core';
import { Remote } from '@leyyo/http';
import { RentalsRemoteConfig } from './config/rentals-remote.config.ts';
import { RentalsApi } from './rentals.api.ts';

/** Calls \`RentalsApi\` of the rentals service, with the token of the call it runs in. */
@Remote({
  baseUrl: () => config.get(RentalsRemoteConfig).baseUrl,
  timeoutMs: 5000,
  tokenProvider: () => callScope()?.find(AUTH_TOKEN),
})
export class RentalsRemote extends RentalsApi {}
`;

const SECURITY_HELPERS = `// What the tests share for security: the keys they sign and verify with, the setup of src/main.ts
// with the key ring in memory, and the options of a call made as one of the people.
import { dataProtection } from '@leyyo/protect';
import { MemoryKeyStore } from '@leyyo/protect/testing';
import type { TestCallOptions } from '@leyyo/test';
import { VeloSecurityProvider } from '../src/velo-security.provider.ts';
import { tokenOf, type Person } from './tokens.ts';

const KEYS = {
  secret: 'a-test-secret-of-velo-rentals-32-bytes-or-more',
  issuer: 'https://id.velo.test',
  audience: 'velo-rentals',
};

/** The config of the security of the tests: the JWT keys, and a master key of data protection. */
export const SECURITY_CONFIG = {
  SECURITY_JWT_SECRET: KEYS.secret,
  SECURITY_JWT_ISSUERS: KEYS.issuer,
  SECURITY_JWT_AUDIENCES: KEYS.audience,
  PROTECT_MASTER_KEYS: Buffer.alloc(32, 7).toString('base64'),
};

/** Attaches the security of Velo and data protection, as src/main.ts does, with keys in memory. */
export function attachSecurity(): void {
  VeloSecurityProvider.create().attach();
  dataProtection.configure({ store: new MemoryKeyStore() });
}

/** The person's token, signed with the keys of the tests. */
export function tokenOfTest(person: Person): Promise<string> {
  return tokenOf(person, KEYS);
}

/** Options of \`app().call\` that call as the person: their token in \`Authorization: Bearer\`. */
export async function as(person: Person): Promise<TestCallOptions> {
  return { as: await tokenOfTest(person) };
}
`;

const SECURITY_TEST = `import { strict as assert } from 'node:assert';
import { describe, test } from 'vitest';
import { ForbiddenError, NotFoundError, UnauthorizedError } from '@leyyo/core';
import { BrokerMemory } from '@leyyo/broker/testing';
import { SQL_SQLITE_CONFIG, SqlSqlite } from '@leyyo/sql-sqlite';
import '@leyyo/sql-migrate';
import { testKit } from '@leyyo/test';
import { vitestKit } from '@leyyo/test/vitest';
import { BikesController } from '../src/bikes.controller.ts';
import '../src/literals.ts';
import { RentalsController } from '../src/rentals.controller.ts';
import type { Rental } from '../src/rentals.dto.ts';
import { as, attachSecurity, SECURITY_CONFIG } from './security.ts';

describe('security', () => {
  const app = vitestKit.useTestApp({
    config: {
      SQL_SQLITE_FILE: ':memory:',
      SQL_MIGRATE_ON_START: 'true',
      RENTALS_HOURLY_EUR: '10',
      ...SECURITY_CONFIG,
    },
    setup: () => {
      SqlSqlite.create().configure(SQL_SQLITE_CONFIG).attach();
      BrokerMemory.create().configure({}).attach();
      attachSecurity();
    },
  });

  test('the desk adds bikes; a caller without a token can not', async () => {
    const bike = { id: 'b-17', model: 'Trail Blazer 29', kind: 'e-bike' };
    testKit.assertFailure(await app().call(BikesController, 'add', bike), UnauthorizedError);
    testKit.assertSuccess(await app().call(BikesController, 'add', bike, await as('desk')));
    const other = { id: 'b-30', model: 'Cargo King', kind: 'cargo' };
    testKit.assertSuccess(await app().call(BikesController, 'add', other, await as('desk')));
  });

  test('a rider rents as the rider of the token, the phone read back', async () => {
    const input = { bikeId: 'b-17', hours: 3, phone: '+90 555 010 0321' };
    const result = await app().call(RentalsController, 'rent', input, await as('ada'));
    testKit.assertSuccess(result);
    assert.deepEqual(result.ok && result.body, {
      id: 1,
      bikeId: 'b-17',
      rider: 'ada@velo.example',
      hours: 3,
      phone: '+90 555 010 0321',
      totalEur: 30,
    });
  });

  test('a rider without rental:create is refused', async () => {
    const input = { bikeId: 'b-30', hours: 1 };
    const result = await app().call(RentalsController, 'rent', input, await as('mia'));
    testKit.assertFailure(result, ForbiddenError);
  });

  test("a rider sees only their own rentals; the desk sees every rider's", async () => {
    await app().call(RentalsController, 'rent', { bikeId: 'b-30', hours: 1 }, await as('grace'));
    const riders = async (person: 'ada' | 'desk'): Promise<string[]> => {
      const page = { limit: 20, offset: 0 };
      const result = await app().call(RentalsController, 'list', page, await as(person));
      assert.ok(result.ok);
      return (result.body as { items: Rental[] }).items.map((r) => r.rider);
    };
    assert.deepEqual(await riders('ada'), ['ada@velo.example']);
    assert.deepEqual(await riders('desk'), ['ada@velo.example', 'grace@velo.example']);
    const other = { bikeId: 'b-30' };
    const result = await app().call(RentalsController, 'current', other, await as('ada'));
    testKit.assertFailure(result, NotFoundError);
  });
});
`;

const RENTALS_TEST = `import { strict as assert } from 'node:assert';
import { describe, test } from 'vitest';
import { ValidationError } from '@leyyo/core';
import { BrokerMemory } from '@leyyo/broker/testing';
import { SQL_SQLITE_CONFIG, SqlSqlite } from '@leyyo/sql-sqlite';
import '@leyyo/sql-migrate';
import { testKit } from '@leyyo/test';
import { vitestKit } from '@leyyo/test/vitest';
import { BikesController } from '../src/bikes.controller.ts';
import { BikeTakenError } from '../src/errors/bike-taken.error.ts';
import '../src/literals.ts';
import { RentalsController } from '../src/rentals.controller.ts';
import { as, attachSecurity, SECURITY_CONFIG } from './security.ts';

describe('rentals', () => {
  // The application with a database in memory, migrated at its start, and its own price.
  const app = vitestKit.useTestApp({
    config: {
      SQL_SQLITE_FILE: ':memory:',
      SQL_MIGRATE_ON_START: 'true',
      RENTALS_HOURLY_EUR: '10',
      ...SECURITY_CONFIG,
    },
    setup: () => {
      SqlSqlite.create().configure(SQL_SQLITE_CONFIG).attach();
      BrokerMemory.create().configure({}).attach();
      attachSecurity();
    },
  });

  test('a free bike is rented at the hourly price', async () => {
    const bike = { id: 'b-17', model: 'Trail Blazer 29', kind: 'e-bike' };
    testKit.assertSuccess(await app().call(BikesController, 'add', bike, await as('desk')));
    const input = { bikeId: 'b-17', hours: 3 };
    const result = await app().call(RentalsController, 'rent', input, await as('ada'));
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
    const input = { bikeId: 'b-17', hours: 1 };
    const result = await app().call(RentalsController, 'rent', input, await as('grace'));
    testKit.assertFailure(result, BikeTakenError, { bikeId: 'b-17', rentalId: 1 });
  });

  test('a rental of 100 hours is refused before the handler runs', async () => {
    const input = { bikeId: 'b-17', hours: 100 };
    const result = await app().call(RentalsController, 'rent', input, await as('ada'));
    testKit.assertFailure(result, ValidationError);
  });
});
`;

const CLIENT_TEST = `import { strict as assert } from 'node:assert';
import { describe, test } from 'vitest';
import { AUTH_TOKEN, NotFoundError, ValidationError } from '@leyyo/core';
import { BrokerMemory } from '@leyyo/broker/testing';
import { SQL_SQLITE_CONFIG, SqlSqlite } from '@leyyo/sql-sqlite';
import '@leyyo/sql-migrate';
import { vitestKit } from '@leyyo/test/vitest';
import { BikesController } from '../src/bikes.controller.ts';
import { BikeTakenError } from '../src/errors/bike-taken.error.ts';
import '../src/literals.ts';
import '../src/rentals.controller.ts';
import { RentalsRemote } from '../src/rentals.remote.ts';
import { as, attachSecurity, SECURITY_CONFIG, tokenOfTest } from './security.ts';

describe('rentals, called through the contract', () => {
  // remote: true sends the calls of RentalsRemote to the in-memory server of this application.
  const app = vitestKit.useTestApp({
    config: {
      SQL_SQLITE_FILE: ':memory:',
      SQL_MIGRATE_ON_START: 'true',
      RENTALS_REMOTE_BASE_URL: 'http://rentals.velo.test',
      ...SECURITY_CONFIG,
    },
    setup: () => {
      SqlSqlite.create().configure(SQL_SQLITE_CONFIG).attach();
      BrokerMemory.create().configure({}).attach();
      attachSecurity();
    },
    remote: true,
  });

  test('the answer and the errors come back as their types', async () => {
    const bike = { id: 'b-17', model: 'Trail Blazer 29', kind: 'e-bike' };
    await app().call(BikesController, 'add', bike, await as('desk'));
    const rentals = app().get(RentalsRemote);
    // app().run calls no route, so it has no request for \`as\`: the remote sends AUTH_TOKEN of
    // the context it runs in, which the JWT scheme sets on a served call. Ada's, then Grace's.
    const asAda = { values: [[AUTH_TOKEN, await tokenOfTest('ada')]] as const };
    const asGrace = { values: [[AUTH_TOKEN, await tokenOfTest('grace')]] as const };

    const input = { bikeId: 'b-17', hours: 2 };
    const rental = await app().run(() => rentals.rent(input), asAda);
    assert.deepEqual(rental, {
      id: 1,
      bikeId: 'b-17',
      rider: 'ada@velo.example',
      hours: 2,
      totalEur: 18,
    });
    // GET /rentals/b-17: the bike id travels in the path.
    assert.deepEqual(await app().run(() => rentals.current({ bikeId: 'b-17' }), asAda), rental);

    await assert.rejects(
      app().run(() => rentals.rent({ bikeId: 'b-17', hours: 1 }), asGrace),
      (e) => e instanceof BikeTakenError && e.rentalId === rental.id,
    );
    await assert.rejects(
      app().run(() => rentals.rent({ bikeId: 'b-99', hours: 1 }), asGrace),
      NotFoundError,
    );
    // Grace does not see Ada's rental.
    await assert.rejects(
      app().run(() => rentals.current({ bikeId: 'b-17' }), asGrace),
      NotFoundError,
    );
    await assert.rejects(
      app().run(() => rentals.rent({ bikeId: 'b', hours: 100 }), asGrace),
      (e) => e instanceof ValidationError && e.items.length === 2,
    );
  });
});
`;

/**
 * Gives `test/events.test.ts` of the events tutorial the security of this one: the keys in its
 * config, the provider in its setup and a person on each call. Fails when a line it changes is
 * not there, so a change of that tutorial is seen here.
 */
const SECURE_EVENTS_TEST = `const fs = require('node:fs');
const file = 'test/events.test.ts';
let text = fs.readFileSync(file, 'utf8');
const swaps = [
  ["import { RentalsController } from '../src/rentals.controller.ts';\\n", "import { RentalsController } from '../src/rentals.controller.ts';\\nimport { as, attachSecurity, SECURITY_CONFIG } from './security.ts';\\n"],
  ["RENTALS_HOURLY_EUR: '10' },", "RENTALS_HOURLY_EUR: '10', ...SECURITY_CONFIG },"],
  ['      ManualSchedulerProvider.create().attach();\\n', '      ManualSchedulerProvider.create().attach();\\n      attachSecurity();\\n'],
  ["app().call(BikesController, 'add', bike)", "app().call(BikesController, 'add', bike, await as('desk'))"],
  ["{ bikeId: 'b-17', rider: 'ada@velo.example', hours: 3 }", "{ bikeId: 'b-17', hours: 3 }"],
  ['{ correlationId: ADA_CALL }', "{ ...(await as('ada')), correlationId: ADA_CALL }"],
  ["{ bikeId: 'b-30', rider: 'linus@velo.example', hours: 1 }", "{ bikeId: 'b-30', hours: 1 }"],
  ["app().call(RentalsController, 'rent', rental);", "app().call(RentalsController, 'rent', rental, await as('linus'));"],
  ["{ limit: 20, offset: 0 });", "{ limit: 20, offset: 0 }, await as('desk'));"],
];
for (const [from, to] of swaps) {
  if (!text.includes(from)) throw new Error(\`\${file}: not found: \${from}\`);
  text = text.split(from).join(to);
}
fs.writeFileSync(file, text);
`;

/** A master key of data protection for `.env`: 32 random bytes (shown on the page, not output). */
export const MASTER_KEY = 'printf "PROTECT_MASTER_KEYS=%s\\n" "$(openssl rand -base64 32)" >> .env';

const NPM_TEST = plain('npm test 2>&1 | grep -v -E "Start at|Duration"');

/** Shows the claims of a token without its times, which change on every run. */
const CLAIMS: Call = {
  shown: `node -p "JSON.parse(Buffer.from(process.argv[1].split('.')[1], 'base64url'))" "$ADA"`,
  run: `node -p "JSON.parse(Buffer.from(process.argv[1].split('.')[1], 'base64url'))" "$(cat .ada.token)" | sed -E 's/(iat|exp): [0-9]+/\\1: …/'`,
};

/** The stored rental with its phone; the payload changes on every run, so its end is cut. */
const STORED: Call = {
  shown: 'sqlite3 rentals.db "SELECT id, rider, phone FROM rentals WHERE id = 9"',
  run: `sqlite3 rentals.db "SELECT id, rider, phone FROM rentals WHERE id = 9" | sed -E 's/\\|([A-Za-z0-9_-]{6})[A-Za-z0-9_-]{30,}$/|\\1…/'`,
};

// ---------------------------------------------------------------------------------------------
// The steps.

interface Step {
  readonly example: Omit<CliExample, 'commands'>;
  readonly calls: readonly Call[];
}

const STEPS: readonly Step[] = [
  {
    example: {
      id: 'ts-jwt',
      title: 'Sign in with a token',
      intro: '',
      cwd: 'my-api',
      prepare: [
        INSTALL('@leyyo/security-jwt @leyyo/caller'),
        write('.answer.cjs', ANSWER_PRINTER),
        write('.seclog.cjs', LOG_PRINTER),
        ENV_JWT,
        write('test/tokens.ts', TOKENS),
        write('src/rentals.controller.ts', rentalsController('jwt')),
        write('src/main.ts', main('jwt')),
        ...START_DEV,
      ],
      files: ['.env', 'test/tokens.ts', 'src/rentals.controller.ts', 'src/main.ts'],
      cleanup: [KAFKA_COMMITTED, STOP_DEV],
    },
    calls: [
      call('/bikes', '{"id":"b-61","model":"Urban Swift","kind":"city"}'),
      call('/rentals', '{"bikeId":"b-61","rider":"ada@velo.example","hours":2}', {
        isChallengeShown: true,
      }),
      tokens('ada'),
      CLAIMS,
      call('/rentals', '{"bikeId":"b-61","rider":"ada@velo.example","hours":2}', { as: 'ada' }),
    ],
  },
  {
    example: {
      id: 'ts-permissions',
      title: 'Permissions',
      intro: '',
      cwd: 'my-api',
      prepare: [
        write('src/velo-security.provider.ts', VELO_SECURITY_PROVIDER),
        write('src/bikes.controller.ts', BIKES_CONTROLLER),
        write('src/receipts.controller.ts', RECEIPTS_CONTROLLER),
        write('src/rentals.controller.ts', rentalsController('permissions')),
        write('src/main.ts', main('permissions')),
        ...START_DEV,
      ],
      files: [
        'src/velo-security.provider.ts',
        'src/rentals.controller.ts',
        'src/bikes.controller.ts',
        'src/receipts.controller.ts',
        'src/main.ts',
      ],
      cleanup: [KAFKA_COMMITTED, STOP_DEV],
    },
    calls: [
      tokens('desk', 'mia'),
      call('/bikes', '{"id":"b-62","model":"Urban Swift","kind":"city"}'),
      call('/bikes', '{"id":"b-62","model":"Urban Swift","kind":"city"}', { as: 'desk' }),
      call('/rentals', '{"bikeId":"b-62","rider":"mia@velo.example","hours":1}', { as: 'mia' }),
      call('/receipts?limit=1', undefined, { as: 'ada' }),
      call('/receipts?limit=1', undefined, { as: 'desk' }),
      call('/bikes?limit=1&offset=5'),
    ],
  },
  {
    example: {
      id: 'ts-claims',
      title: 'The rider comes from the token',
      intro: '',
      cwd: 'my-api',
      prepare: [
        write('src/rentals.dto.ts', rentalsDto('claims')),
        write('src/rentals.controller.ts', rentalsController('claims')),
        ...START_DEV,
      ],
      files: ['src/rentals.dto.ts', 'src/rentals.controller.ts', 'dev-security.log'],
      cleanup: [KAFKA_COMMITTED, STOP_DEV],
    },
    calls: [
      tokens('grace'),
      call('/rentals', '{"bikeId":"b-62","rider":"ada@velo.example","hours":3}', {
        as: 'grace',
        after: `${logHas('undeclared input fields')}; ${LOG_EXTRACT}`,
      }),
    ],
  },
  {
    example: {
      id: 'ts-records',
      title: 'Riders see their own rentals',
      intro: '',
      cwd: 'my-api',
      prepare: [
        write('src/rentals.api.ts', RENTALS_API),
        write('src/rental.service.ts', RENTAL_SERVICE_LIST),
        write('src/rentals.controller.ts', rentalsController('records')),
        ...START_DEV,
      ],
      files: ['src/rentals.api.ts', 'src/rental.service.ts', 'src/rentals.controller.ts'],
      cleanup: [KAFKA_COMMITTED, STOP_DEV],
    },
    calls: [
      call('/rentals', undefined, { as: 'ada' }),
      call('/rentals?limit=2&offset=5', undefined, { as: 'desk' }),
      call('/rentals/b-62', undefined, { as: 'ada' }),
      call('/rentals/b-62', undefined, { as: 'desk' }),
    ],
  },
  {
    example: {
      id: 'ts-pii',
      title: 'Personal data in the logs',
      intro: '',
      cwd: 'my-api',
      prepare: [
        write('src/rentals.dto.ts', rentalsDto('pii')),
        write('src/rentals.controller.ts', rentalsController('pii')),
        ...START_DEV,
      ],
      files: ['src/rentals.dto.ts', 'src/rentals.controller.ts', 'dev-security.log'],
      cleanup: [KAFKA_COMMITTED, STOP_DEV],
    },
    calls: [
      call('/bikes', '{"id":"b-63","model":"Trail Blazer 27","kind":"e-bike"}', { as: 'desk' }),
      call('/rentals', '{"bikeId":"b-63","hours":1}', {
        as: 'ada',
        after: `${logHas('bike rented')}; ${LOG_EXTRACT}`,
      }),
    ],
  },
  {
    example: {
      id: 'ts-protect',
      title: 'The phone, encrypted at rest',
      intro: '',
      cwd: 'my-api',
      prepare: [
        INSTALL('@leyyo/protect'),
        write('src/assets/migrations/sqlite/main/V004__rental_phone.sql', MIGRATION_PHONE),
        write('src/sql-key-store.ts', SQL_KEY_STORE),
        write('src/rentals.dto.ts', rentalsDto('protect')),
        write('src/rental.service.ts', RENTAL_SERVICE_PROTECT),
        write('src/main.ts', main('protect')),
        MASTER_KEY,
        ...START_DEV,
      ],
      files: [
        'src/assets/migrations/sqlite/main/V004__rental_phone.sql',
        'src/sql-key-store.ts',
        'src/rentals.dto.ts',
        'src/rental.service.ts',
        'src/main.ts',
        'dev-security.log',
      ],
      cleanup: [KAFKA_COMMITTED, STOP_DEV],
    },
    calls: [
      call('/bikes', '{"id":"b-64","model":"Cargo King","kind":"cargo"}', { as: 'desk' }),
      call('/rentals', '{"bikeId":"b-64","hours":2,"phone":"+90 555 010 0321"}', {
        as: 'ada',
        after: `${logHas('bike rented.*b-64')}; ${LOG_EXTRACT}`,
      }),
      STORED,
      call('/rentals/b-64', undefined, { as: 'ada' }),
    ],
  },
  {
    example: {
      id: 'ts-test',
      title: 'Test them',
      intro: '',
      cwd: 'my-api',
      prepare: [
        write('src/rentals.remote.ts', RENTALS_REMOTE),
        write('test/security.ts', SECURITY_HELPERS),
        write('test/security.test.ts', SECURITY_TEST),
        write('test/rentals.test.ts', RENTALS_TEST),
        write('test/rentals-client.test.ts', CLIENT_TEST),
        write('.secure-events-test.cjs', SECURE_EVENTS_TEST),
        'node .secure-events-test.cjs && rm .secure-events-test.cjs',
      ],
      files: [
        'test/security.ts',
        'test/security.test.ts',
        'src/rentals.remote.ts',
        'test/rentals-client.test.ts',
      ],
      cleanup: [
        'rm -f .answer.cjs .seclog.cjs answer.json .ada.token .grace.token .mia.token .desk.token',
      ],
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
  'ts-jwt': 'npm install @leyyo/security-jwt @leyyo/caller',
  'ts-protect': 'npm install @leyyo/protect',
};
