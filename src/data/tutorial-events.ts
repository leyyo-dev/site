/**
 * The steps of the tutorial "Events and jobs" (`/tutorial-events/`, site-2), run for real by
 * `npm run cli:generate` (`commands/cli-examples.cjs`; `--guide` runs only the guides) after the
 * rental tutorial, in the project it left (`my-api`): an event on a broker and its listener,
 * retries and dead letters, a nightly job, a job queue, and their tests. The application runs on
 * the containers of the Docker catalog (`~/projects/manage/docker/README.md`): Kafka in `my-kafka`
 * (`@leyyo/broker-kafka`) and pg-boss on `my-postgres` (`@leyyo/queue-pgboss`); the scheduler times its
 * jobs with croner in the process and keeps its runs in memory. The tests keep the memory drivers
 * of `@leyyo/broker/testing` and `@leyyo/queue/testing`.
 *
 * Kafka and Redis keep their state between runs, so the first step resets what the tutorial uses
 * (hidden): its topics and its group, and the schema of its queue. The page shows `<secret>` for the
 * password of PostgreSQL; the run takes the real one from the catalog's Env block (or from
 * `QUEUE_PGBOSS_PASSWORD` of the generator's environment), which wins over `.env`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { CliExample } from './cli/types.ts';
import { ANSWER_PRINTER } from './getting-started.ts';

/** A file written as the step writes it. */
const write = (file: string, content: string): string => `cat > ${file} <<'EOF'\n${content}EOF`;

/**
 * The password of the queue's PostgreSQL: from the generator's environment, else from the Env block
 * of the Docker catalog. The page and `.env` show `<secret>` instead; Node.js keeps a variable of
 * the environment over the one of `--env-file`.
 */
const QUEUE_PASSWORD = `\${QUEUE_PGBOSS_PASSWORD:-$(grep -m1 '^QUEUE_PGBOSS_PASSWORD=' "$HOME/projects/manage/docker/README.md" | cut -d= -f2-)}`;

/**
 * Starts a container of the catalog that is stopped and waits until it answers (hidden); one that
 * runs is left as it is. Other projects share the containers and may stop one between two steps.
 * A container started here is written to `$LEYYO_SITE_STARTED`, and the generator stops it when
 * its run ends (dck.1.1 of the leyyo rules).
 */
const SERVERS_UP = [
  'for c in my-kafka my-postgres; do if [ "$(docker inspect -f "{{.State.Running}}" $c)" != true ]; then docker start $c > /dev/null && echo $c >> "$LEYYO_SITE_STARTED"; fi; done',
  'for i in $(seq 1 60); do docker exec my-postgres pg_isready -q && break; sleep 1; done',
  'for i in $(seq 1 60); do docker exec my-kafka /opt/kafka/bin/kafka-topics.sh --bootstrap-server localhost:9094 --list > /dev/null 2>&1 && break; sleep 1; done',
].join('; ');

/** Starts `npm run dev` in a process group of its own, once port 3000 is free. */
const START_DEV: readonly string[] = [
  SERVERS_UP,
  'if curl -s -o /dev/null http://localhost:3000/hello; then echo "port 3000 answers already"; exit 1; fi',
  `export QUEUE_PGBOSS_PASSWORD="${QUEUE_PASSWORD}"; set -m; nohup npm run dev > dev.log 2>&1 < /dev/null & echo $! > dev.pid`,
  // As `waitFor` of the getting-started steps, for up to 180 seconds: pg-boss makes its schema on
  // the first start, and a busy machine may take long.
  `for i in $(seq 1 360); do s=$(curl -s -o /dev/null -w "%{http_code}" http://localhost:3000/receipts); [ "$s" != "000" ] && [ "$s" != "404" ] && break; sleep 0.5; done`,
];

/** The tools of Kafka in `my-kafka`, on its port for the host. */
const kafka = (tool: string, args: string): string =>
  `docker exec my-kafka /opt/kafka/bin/${tool}.sh --bootstrap-server localhost:9094 ${args}`;

/**
 * Starts the tutorial on a Kafka without its state (hidden): the group and the topics of an earlier
 * run are deleted, the topic is made again with the driver's 3 partitions, and the group gets its
 * offsets at the start, so the listener reads every event however late it joins the group.
 */
const RESET_KAFKA: readonly string[] = [
  `${kafka('kafka-consumer-groups', '--delete --group my-api.receipts')} > /dev/null 2>&1 || true`,
  `for t in rentals.bike-rented rentals.bike-rented.dlq; do ${kafka('kafka-topics', '--delete --if-exists --topic "^$t$"')}; done`,
  `for i in $(seq 1 60); do ${kafka('kafka-topics', '--list')} | grep -q -x -E 'rentals\\.bike-rented(\\.dlq)?' || break; sleep 1; done`,
  `${kafka('kafka-topics', '--create --topic rentals.bike-rented --partitions 3 --replication-factor 1')} > /dev/null`,
  `${kafka('kafka-consumer-groups', '--reset-offsets --to-earliest --group my-api.receipts --topic rentals.bike-rented --execute')} > /dev/null`,
];

/**
 * Waits until the group committed every event it read, at most 60 seconds (hidden). `npm run dev`
 * ends on the signal without a drain, so the consumer commits only every 5 seconds on its own; a
 * reader is slower than that, the run is not, and an event read again would take the failure the
 * billing service keeps for its first call.
 */
const KAFKA_COMMITTED = `for i in $(seq 1 60); do ${kafka('kafka-consumer-groups', '--describe --group my-api.receipts')} 2>/dev/null | awk '$1 == "my-api.receipts" && $6 != "0" { lag = 1 } $1 == "my-api.receipts" { seen = 1 } END { exit (lag || !seen) }' && break; sleep 1; done`;

/**
 * Drops the schema of the tutorial's pg-boss in `my-postgres` (hidden): its queues and jobs. pg-boss
 * makes it again when the application starts. psql runs in the container, over its socket.
 */
const RESET_QUEUE =
  'docker exec my-postgres psql -q -U yelmer -d leyyo_test -c "DROP SCHEMA IF EXISTS velo_jobs CASCADE" 2>&1 | grep -v NOTICE || true';

/**
 * Stops the dev server and waits until port 3000 is free; a server of this project that outlived
 * `leyyo gen --watch --run` is stopped too (as in the rental tutorial).
 */
const STOP_DEV = [
  'kill -- -$(cat dev.pid) 2>/dev/null',
  'for i in $(seq 1 20); do curl -s -o /dev/null http://localhost:3000/hello || break; sleep 0.5; done',
  'here=$(pwd -P); for p in $(lsof -t -nP -iTCP:3000 -sTCP:LISTEN); do lsof -a -p $p -d cwd -Fn | grep -qx "n$here" && kill $p; done; sleep 1',
  'rm -f dev.pid answer.json dev-events.log',
].join('; ');

/**
 * Prints `answer.json` like `.answer.cjs`, with the values of the keys named in its arguments
 * replaced by `…` wherever they are: ids, times and the pod of a run change on every run.
 */
const MASKED_PRINTER = `const masked = new Set(process.argv.slice(2));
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
 * Writes the lines of `dev.log` that the page shows: those of the application's own classes and
 * of the broker's and the queue's bases, each with the head of its error; without the time, the
 * number and the id of the call they ran in (they change with the curls that wait for the server;
 * its kind stays, `event` or `http`), the stack and the developer warnings.
 */
const LOG_PRINTER = `const lines = require('node:fs').readFileSync('dev.log', 'utf8').split('\\n');
const head = /^\\d\\d:\\d\\d:\\d\\d\\.\\d{3}\\s+(INFO|WARN|ERROR)\\s+(\\S+)\\s{2}/;
const shown = /^(velo\\.|leyyo\\.broker\\.BrokerBase$|leyyo\\.queue\\.QueueBase$)/;
let isShown = false;
for (const line of lines) {
  const m = head.exec(line);
  if (m !== null) {
    isShown = shown.test(m[2]);
    if (isShown) console.log(line.replace(/^\\S+\\s+/, '').replace(/\\s{2}([a-z]+)#\\d+·[0-9a-f]+$/, '  $1').replace(/jobId=[0-9a-f-]{36}/, 'jobId=…'));
  } else if (isShown && /^ {2}\\S/.test(line)) {
    console.log(line);
  }
}
`;

/** A curl as the page shows it, and as it runs. */
interface Call {
  readonly shown: string;
  readonly run: string;
}

interface CallOptions {
  /** A `correlation-id` header, so the answers and the logs carry a known id. */
  readonly correlationId?: string;
  /** Keys of the answer whose values change on every run. */
  readonly masked?: readonly string[];
  /** Run before the curl and not shown: a wait for what the call reads. */
  readonly before?: string;
  /** Run after the printer and not shown. */
  readonly after?: string;
}

const call = (path: string, body?: string, options: CallOptions = {}): Call => {
  const url = path.includes('?')
    ? `"http://localhost:3000${path}"`
    : `http://localhost:3000${path}`;
  const header =
    options.correlationId === undefined ? '' : ` -H "correlation-id: ${options.correlationId}"`;
  const data = body === undefined ? '' : ` -H "content-type: application/json" -d '${body}'`;
  const printer =
    options.masked === undefined
      ? 'node .answer.cjs'
      : `node .masked.cjs ${options.masked.join(' ')}`;
  const curl = `curl -s -o answer.json -w "HTTP %{http_code}\\n" ${url}${header}${data} && ${printer}`;
  return {
    shown: `curl -w "HTTP %{http_code}\\n" ${url}${header}${data}`,
    run: [options.before, curl, options.after].filter((p) => p !== undefined).join('; '),
  };
};

/** A command shown as it runs. */
const plain = (command: string): Call => ({ shown: command, run: command });

/**
 * Waits until `dev.log` has the text, at most 120 seconds: after a restart Kafka waits for the
 * session of the member the stopped server left behind (45 seconds) before the group reads again.
 */
const logHas = (text: string): string =>
  `for i in $(seq 1 480); do grep -q "${text}" dev.log && break; sleep 0.25; done`;

/** Waits until `GET /receipts` lists the rental, at most 120 seconds (see `logHas`). */
const receiptOf = (rentalId: number): string =>
  `for i in $(seq 1 480); do curl -s http://localhost:3000/receipts | grep -q '"rentalId":${rentalId},' && break; sleep 0.25; done`;

/** Writes the log lines the page shows into `dev-events.log`. */
const LOG_EXTRACT = 'node .log.cjs > dev-events.log';

const ADA = '6f1c2a90-0d3e-4b7a-9c55-2e8f7a41b3d0';
const GRACE = '0b7e4d12-5a8f-4c3e-8d21-9f6a0c3b5e77';
const PANEL = '3c9d5e61-7f2a-4b8c-a1d0-5e6f7a8b9c0d';
const GRACE_2 = 'a4f8c2d6-1b3e-4f5a-8c7d-9e0f1a2b3c4d';

/** The values of a scheduler run that change on every run. */
const RUN_MASKED = [
  'runId',
  'scheduledAt',
  'startedAt',
  'finishedAt',
  'durationMs',
  'heartbeatAt',
  'pod',
];

// ---------------------------------------------------------------------------------------------
// The files of the steps, as the reader writes them.

const BIKE_RENTED = `import type { Email, Integer, PlainText } from '@leyyo/rule-types';

/** What \`rentals.bike-rented\` carries: a bike went out on a rental. */
export interface BikeRented {
  rentalId: Integer;
  bikeId: PlainText<{ min: 3; max: 20 }>;
  rider: Email;
  hours: Integer<{ min: 1; max: 72 }>;
  totalEur: Integer;
}
`;

const RECEIPTS_DTO_1 = `import type { Email, Integer, PlainText } from '@leyyo/rule-types';

/** A receipt of a rental, written when its event was handled. */
export interface Receipt {
  rentalId: Integer;
  rider: Email;
  totalEur: Integer;
  /** The correlation id of the request that rented the bike, carried by the event. */
  correlationId: PlainText;
  /** The version of the event's data. */
  dataVersion: Integer;
  /** The try of the listener that wrote it, 1 for the first. */
  attempt: Integer;
}
`;

const MIGRATION_RECEIPTS = `CREATE TABLE receipts (
  rental_id INTEGER PRIMARY KEY REFERENCES rentals (id),
  rider TEXT NOT NULL,
  total_eur INTEGER NOT NULL,
  correlation_id TEXT NOT NULL,
  data_version INTEGER NOT NULL,
  attempt INTEGER NOT NULL
);
`;

const RECEIPT_SERVICE_1 = `import { Fqn, Injectable } from '@leyyo/core';
import { InjectSql, type SqlBase } from '@leyyo/sql';
import { FQN } from './namespace.ts';
import type { Receipt } from './receipts.dto.ts';

const COLUMNS =
  'rental_id AS rentalId, rider, total_eur AS totalEur, correlation_id AS correlationId, data_version AS dataVersion, attempt';

/** The receipts, in the table \`receipts\`. */
@Injectable()
@Fqn(FQN)
export class ReceiptService {
  @InjectSql() accessor db!: SqlBase;

  /** Writes a receipt once: an event that comes again leaves the first one as it is. */
  async insert(receipt: Receipt): Promise<void> {
    await this.db.execute(
      'INSERT INTO receipts (rental_id, rider, total_eur, correlation_id, data_version, attempt) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (rental_id) DO NOTHING',
      [
        receipt.rentalId,
        receipt.rider,
        receipt.totalEur,
        receipt.correlationId,
        receipt.dataVersion,
        receipt.attempt,
      ],
    );
  }

  /** A page of the receipts, by rental, and how many there are in all. */
  async list(limit: number, offset: number): Promise<{ items: Receipt[]; total: number }> {
    const page = await this.db.execute<Receipt>(
      \`SELECT \${COLUMNS} FROM receipts ORDER BY rental_id LIMIT ? OFFSET ?\`,
      [limit, offset],
    );
    const count = await this.db.execute<{ total: number }>(
      'SELECT COUNT(*) AS total FROM receipts',
    );
    return { items: page.rows, total: count.rows[0]?.total ?? 0 };
  }
}
`;

const RECEIPTS_CONTROLLER = `import { Fqn, Inject } from '@leyyo/core';
import { Get, HttpList, PageQuery } from '@leyyo/common-http';
import { Public } from '@leyyo/security';
import { Controller } from '@leyyo/server';
import { FQN } from './namespace.ts';
import { ReceiptService } from './receipt.service.ts';
import type { Receipt } from './receipts.dto.ts';

/** The receipts: \`GET /receipts?limit=&offset=\`. */
@Controller({ path: '/receipts' })
@Fqn(FQN)
@Public()
export class ReceiptsController {
  @Inject(ReceiptService) accessor receipts!: ReceiptService;

  /** A page of the receipts. */
  @Get()
  async list(input: PageQuery): Promise<HttpList<Receipt>> {
    const { items, total } = await this.receipts.list(input.limit, input.offset);
    return HttpList.of(items, { limit: input.limit, offset: input.offset, total });
  }
}
`;

const RECEIPT_LISTENER_1 = `import { Fqn, Inject, Input, messaging, type HandlerContext } from '@leyyo/core';
import { EVENT_MESSAGE, Listener, OnEvent } from '@leyyo/broker';
import { Public } from '@leyyo/security';
import type { BikeRented } from './bike-rented.dto.ts';
import { FQN } from './namespace.ts';
import { ReceiptService } from './receipt.service.ts';

/** Writes the receipt of every rental; reads in the group \`<service>.receipts\`. */
@Listener({ purpose: 'receipts' })
@Fqn(FQN)
@Public()
export class ReceiptListener {
  @Inject(ReceiptService) accessor receipts!: ReceiptService;

  /** A bike was rented: its receipt. */
  @OnEvent('rentals.bike-rented')
  @Input('velo.rentals.BikeRented')
  async bikeRented(data: BikeRented, ctx: HandlerContext): Promise<void> {
    const message = ctx.get(EVENT_MESSAGE);
    await this.receipts.insert({
      rentalId: data.rentalId,
      rider: data.rider,
      totalEur: data.totalEur,
      correlationId: message.headers['correlation-id'] ?? '',
      dataVersion: message.dataVersion,
      attempt: messaging.attempt ?? 1,
    });
  }
}
`;

const RENTALS_CONTROLLER_7 = `import { Fqn, Inject, InjectConfig, NotFoundError } from '@leyyo/core';
import { Public } from '@leyyo/security';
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
@Public()
export class RentalsController extends RentalsApi {
  @Inject(BikeService) accessor bikes!: BikeService;
  @Inject(RentalService) accessor rentals!: RentalService;
  @Inject(RentalProducer) accessor events!: RentalProducer;
  @InjectConfig(RentalsConfig) accessor config!: RentalsConfig;

  override async rent(input: NewRental): Promise<Rental> {
    if ((await this.bikes.find(input.bikeId)) === undefined) {
      throw new NotFoundError({ entity: 'bike', id: input.bikeId });
    }
    const current = await this.rentals.findByBike(input.bikeId);
    if (current !== undefined) {
      throw new BikeTakenError(input.bikeId, current.id);
    }
    const rental = await this.rentals.insert({
      ...input,
      totalEur: input.hours * this.config.hourlyEur,
    });
    // The bike id is the key: the events of one bike keep their order.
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

  override async current(input: BikeRef): Promise<Rental> {
    const rental = await this.rentals.findByBike(input.bikeId);
    if (rental === undefined) {
      throw new NotFoundError({ entity: 'rental', id: input.bikeId });
    }
    return rental;
  }
}
`;

/** `src/main.ts` of the steps; each adds its lines to the one before. */
const main = (step: 'events' | 'job' | 'queue'): string => {
  const isJob = step === 'job' || step === 'queue';
  const isQueue = step === 'queue';
  return [
    '// Starts the application: `npm run dev` while you work, `npm start` for the built one.',
    "import { lifecycle } from '@leyyo/core';",
    "import { BROKER_KAFKA_CONFIG, BrokerKafka } from '@leyyo/broker-kafka';",
    ...(isQueue ? ["import { QUEUE_PGBOSS_CONFIG, QueuePgboss } from '@leyyo/queue-pgboss';"] : []),
    ...(isJob
      ? [
          "import { CronerProvider } from '@leyyo/scheduler-croner';",
          "import { httpSchedulerApi } from '@leyyo/scheduler-http';",
        ]
      : []),
    "import { NodeHttpProvider } from '@leyyo/server-node';",
    "import { SQL_SQLITE_CONFIG, SqlSqlite } from '@leyyo/sql-sqlite';",
    "import '@leyyo/sql-migrate';",
    "import './literals.ts';",
    "import './hello.controller.ts';",
    "import './bikes.controller.ts';",
    "import './rentals.controller.ts';",
    "import './receipts.controller.ts';",
    "import './receipt.listener.ts';",
    ...(isJob ? ["import './receipt-check.scheduler.ts';"] : []),
    ...(isQueue ? ["import './receipt-mail.worker.ts';"] : []),
    '',
    'NodeHttpProvider.create()',
    "  .http({ port: Number(process.env['PORT'] ?? 3000) })",
    '  .attach();',
    'SqlSqlite.create().configure(SQL_SQLITE_CONFIG).attach(); // SQL_SQLITE_FILE',
    'BrokerKafka.create().configure(BROKER_KAFKA_CONFIG).attach(); // BROKER_KAFKA_*',
    ...(isQueue
      ? ['QueuePgboss.create().configure(QUEUE_PGBOSS_CONFIG).attach(); // QUEUE_PGBOSS_*']
      : []),
    ...(isJob
      ? [
          'CronerProvider.create()',
          '  .scheduler({',
          "    // Open while you work; in production authorize checks the caller's token.",
          '    extensions: [httpSchedulerApi({ authorize: () => true })],',
          '  })',
          '  .attach();',
        ]
      : []),
    '',
    'await lifecycle.start();',
    '',
  ].join('\n');
};

/** The keys of `.env` each step adds, as the reader writes them. */
const ENV_KAFKA = 'BROKER_KAFKA_BROKERS=localhost:9094\n';
const ENV_RETRIES = 'BROKER_KAFKA_RETRIES=2\nBROKER_KAFKA_RETRY_DELAY_MS=200\nLOG_FORMAT=text\n';
const ENV_QUEUE =
  'QUEUE_PGBOSS_HOST=127.0.0.1\nQUEUE_PGBOSS_PORT=5432\nQUEUE_PGBOSS_DATABASE=leyyo_test\nQUEUE_PGBOSS_USER=yelmer\nQUEUE_PGBOSS_PASSWORD=<secret>\nQUEUE_PGBOSS_SCHEMA=velo_jobs\nQUEUE_PGBOSS_RETRIES=2\nQUEUE_PGBOSS_RETRY_DELAY_MS=1000\n';
const appendEnv = (lines: string): string => `cat >> .env <<'EOF'\n${lines}EOF`;

const BILLING_SERVICE = `import { Fqn, Injectable, NotFoundError, ServiceUnavailableError } from '@leyyo/core';
import { FQN } from './namespace.ts';

/**
 * The billing addresses of the riders. Stands for Velo's billing service, which is slow to wake:
 * the first call after a start fails, as a remote that times out would.
 */
@Injectable()
@Fqn(FQN)
export class BillingService {
  private isAwake = false;
  private readonly addresses = new Map([
    ['ada@velo.example', 'Moda Cd. 12, Istanbul'],
    ['grace@velo.example', 'Bahariye Cd. 3, Istanbul'],
  ]);

  addressOf(rider: string): Promise<string> {
    if (!this.isAwake) {
      this.isAwake = true;
      return Promise.reject(new ServiceUnavailableError({ service: 'billing' }));
    }
    const address = this.addresses.get(rider);
    if (address === undefined) {
      return Promise.reject(new NotFoundError({ entity: 'billing-address', id: rider }));
    }
    return Promise.resolve(address);
  }
}
`;

const MIGRATION_ADDRESS = `ALTER TABLE receipts ADD COLUMN address TEXT NOT NULL DEFAULT '';
`;

const RECEIPT_FIELDS_2 = `export interface Receipt {
  rentalId: Integer;
  rider: Email;
  totalEur: Integer;
  /** The billing address of the rider; empty on the receipts written before it was asked. */
  address: PlainText | '';
  /** The correlation id of the request that rented the bike, carried by the event. */
  correlationId: PlainText;
  /** The version of the event's data. */
  dataVersion: Integer;
  /** The try of the listener that wrote it, 1 for the first. */
  attempt: Integer;
}
`;

const RECEIPTS_DTO_2 = `import type { Email, Integer, PlainText } from '@leyyo/rule-types';

/** A receipt of a rental, written when its event was handled. */
${RECEIPT_FIELDS_2}`;

const RECEIPTS_DTO_3 = `${RECEIPTS_DTO_2}
/** The mail of a receipt, as it waits in the queue \`mails.send-receipt\`. */
export interface ReceiptMail {
  rentalId: Integer;
  to: Email;
  totalEur: Integer;
}
`;

/** `src/receipt.service.ts` with the address, and with the check of the nightly job. */
const receiptService = (
  withCheck: boolean,
): string => `import { Fqn, Injectable } from '@leyyo/core';
import { InjectSql, type SqlBase } from '@leyyo/sql';
import { FQN } from './namespace.ts';
import type { Receipt } from './receipts.dto.ts';

const COLUMNS =
  'rental_id AS rentalId, rider, total_eur AS totalEur, address, correlation_id AS correlationId, data_version AS dataVersion, attempt';

/** The receipts, in the table \`receipts\`. */
@Injectable()
@Fqn(FQN)
export class ReceiptService {
  @InjectSql() accessor db!: SqlBase;

  /** Writes a receipt once: an event that comes again leaves the first one as it is. */
  async insert(receipt: Receipt): Promise<void> {
    await this.db.execute(
      'INSERT INTO receipts (rental_id, rider, total_eur, address, correlation_id, data_version, attempt) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (rental_id) DO NOTHING',
      [
        receipt.rentalId,
        receipt.rider,
        receipt.totalEur,
        receipt.address,
        receipt.correlationId,
        receipt.dataVersion,
        receipt.attempt,
      ],
    );
  }

  /** A page of the receipts, by rental, and how many there are in all. */
  async list(limit: number, offset: number): Promise<{ items: Receipt[]; total: number }> {
    const page = await this.db.execute<Receipt>(
      \`SELECT \${COLUMNS} FROM receipts ORDER BY rental_id LIMIT ? OFFSET ?\`,
      [limit, offset],
    );
    const count = await this.db.execute<{ total: number }>(
      'SELECT COUNT(*) AS total FROM receipts',
    );
    return { items: page.rows, total: count.rows[0]?.total ?? 0 };
  }
${
  withCheck
    ? `
  /** How many rentals there are, and the ids of those without a receipt. */
  async check(): Promise<{ rentals: number; missing: number[] }> {
    const count = await this.db.execute<{ total: number }>('SELECT COUNT(*) AS total FROM rentals');
    const { rows } = await this.db.execute<{ id: number }>(
      'SELECT r.id FROM rentals r LEFT JOIN receipts c ON c.rental_id = r.id WHERE c.rental_id IS NULL ORDER BY r.id',
    );
    return { rentals: count.rows[0]?.total ?? 0, missing: rows.map((r) => r.id) };
  }
`
    : ''
}}
`;

/** `src/receipt.listener.ts` with the billing address, and with the mail of the receipt. */
const receiptListener = (
  withMail: boolean,
): string => `import { Fqn, Inject, Input, messaging, type HandlerContext } from '@leyyo/core';
import { EVENT_MESSAGE, Listener, OnEvent } from '@leyyo/broker';
import { Public } from '@leyyo/security';
import type { BikeRented } from './bike-rented.dto.ts';
import { BillingService } from './billing.service.ts';
import { FQN } from './namespace.ts';
${withMail ? "import { ReceiptMailDispatcher } from './receipt-mail.dispatcher.ts';\n" : ''}import { ReceiptService } from './receipt.service.ts';

/** Writes the receipt of every rental; reads in the group \`<service>.receipts\`. */
@Listener({ purpose: 'receipts' })
@Fqn(FQN)
@Public()
export class ReceiptListener {
  @Inject(BillingService) accessor billing!: BillingService;
  @Inject(ReceiptService) accessor receipts!: ReceiptService;
${withMail ? '  @Inject(ReceiptMailDispatcher) accessor mails!: ReceiptMailDispatcher;\n' : ''}
  /** A bike was rented: its receipt${withMail ? ', and its mail' : ''}. */
  @OnEvent('rentals.bike-rented')
  @Input('velo.rentals.BikeRented')
  async bikeRented(data: BikeRented, ctx: HandlerContext): Promise<void> {
    const message = ctx.get(EVENT_MESSAGE);
    const address = await this.billing.addressOf(data.rider);
    await this.receipts.insert({
      rentalId: data.rentalId,
      rider: data.rider,
      totalEur: data.totalEur,
      address,
      correlationId: message.headers['correlation-id'] ?? '',
      dataVersion: message.dataVersion,
      attempt: messaging.attempt ?? 1,
    });${
      withMail
        ? `
    await this.mails.sendReceipt({
      rentalId: data.rentalId,
      to: data.rider,
      totalEur: data.totalEur,
    });`
        : ''
    }
  }
}
`;

const RECEIPT_CHECK_SCHEDULER = `import { Fqn, Inject } from '@leyyo/core';
import { BaseScheduler, Scheduler, type SchedulerContext } from '@leyyo/scheduler';
import { Public } from '@leyyo/security';
import { FQN } from './namespace.ts';
import { ReceiptService } from './receipt.service.ts';

/** Every night at 2, Istanbul time: the rentals that have no receipt. */
@Scheduler({
  pattern: '0 2 * * *',
  timezone: 'Europe/Istanbul',
  description: 'Finds the rentals without a receipt',
})
@Fqn(FQN)
@Public()
export class ReceiptCheckScheduler extends BaseScheduler<{ rentals: number; missing: number[] }> {
  @Inject(ReceiptService) accessor receipts!: ReceiptService;

  override async run(ctx: SchedulerContext): Promise<{ rentals: number; missing: number[] }> {
    const { rentals, missing } = await this.receipts.check();
    ctx.setProgress({ current: rentals, total: rentals });
    return { rentals, missing };
  }
}
`;

const MAIL_SERVICE = `import { Fqn, InjectLogger, Injectable, ServiceUnavailableError, type Logger } from '@leyyo/core';
import { FQN } from './namespace.ts';

/**
 * Sends mails. Stands for Velo's mail server, which greylists, as many servers do: it refuses the
 * first delivery to an address it has not seen yet and takes it when it comes again.
 */
@Injectable()
@Fqn(FQN)
export class MailService {
  @InjectLogger() accessor log!: Logger;
  private readonly seen = new Set<string>();

  send(to: string, subject: string): Promise<void> {
    if (!this.seen.has(to)) {
      this.seen.add(to);
      return Promise.reject(new ServiceUnavailableError({ service: 'mail', reason: 'greylisted' }));
    }
    this.log.info('mail sent', { subject });
    return Promise.resolve();
  }
}
`;

const RECEIPT_MAIL_DISPATCHER = `import { Fqn } from '@leyyo/core';
import { Dispatcher, Enqueue, enqueued, type DispatchOptions } from '@leyyo/queue';
import { FQN } from './namespace.ts';
import type { ReceiptMail } from './receipts.dto.ts';

/** Queues the mails of the receipts: \`mails.send-receipt\`. */
@Dispatcher()
@Fqn(FQN)
export class ReceiptMailDispatcher {
  /** Adds a job to \`mails.send-receipt\`; answers its id. */
  @Enqueue('mails.send-receipt')
  sendReceipt(data: ReceiptMail, options?: DispatchOptions): Promise<string> {
    return enqueued(data, options); // replaced by @Dispatcher
  }
}
`;

const RECEIPT_MAIL_WORKER = `import { Fqn, Inject, type HandlerContext } from '@leyyo/core';
import { OnJob, QUEUE_JOB, Worker } from '@leyyo/queue';
import { Public } from '@leyyo/security';
import { MailService } from './mail.service.ts';
import { FQN } from './namespace.ts';
import type { ReceiptMail } from './receipts.dto.ts';

/** Mails the receipts, two at a time per pod. */
@Worker()
@Fqn(FQN)
@Public()
export class ReceiptMailWorker {
  @Inject(MailService) accessor mails!: MailService;

  /** Runs the jobs of \`mails.send-receipt\`. */
  @OnJob('mails.send-receipt', { concurrency: 2 })
  async sendReceipt(data: ReceiptMail, ctx: HandlerContext): Promise<void> {
    const job = ctx.get(QUEUE_JOB);
    await this.mails.send(
      data.to,
      \`Your Velo receipt \${data.rentalId}: \${data.totalEur} EUR (try \${job.attempt})\`,
    );
  }
}
`;

const EVENTS_TEST = `import { strict as assert } from 'node:assert';
import { describe, test } from 'vitest';
import { ValidationError } from '@leyyo/core';
import { brokers } from '@leyyo/broker';
import { BrokerMemory } from '@leyyo/broker/testing';
import { queues } from '@leyyo/queue';
import { QueueMemory } from '@leyyo/queue/testing';
import type { Email } from '@leyyo/rule-types';
import { ManualSchedulerProvider, schedulerTesting } from '@leyyo/scheduler/testing';
import { SQL_SQLITE_CONFIG, SqlSqlite } from '@leyyo/sql-sqlite';
import '@leyyo/sql-migrate';
import { testKit } from '@leyyo/test';
import { vitestKit } from '@leyyo/test/vitest';
import { BikesController } from '../src/bikes.controller.ts';
import '../src/literals.ts';
import { ReceiptCheckScheduler } from '../src/receipt-check.scheduler.ts';
import '../src/receipt-mail.worker.ts';
import '../src/receipt.listener.ts';
import { ReceiptsController } from '../src/receipts.controller.ts';
import { RentalProducer } from '../src/rental.producer.ts';
import { RentalsController } from '../src/rentals.controller.ts';

const ADA_CALL = '${ADA}';

describe('events and jobs', () => {
  // The memory drivers stand for the broker, the queue and the timer: one retry, no wait.
  const app = vitestKit.useTestApp({
    config: { SQL_SQLITE_FILE: ':memory:', SQL_MIGRATE_ON_START: 'true', RENTALS_HOURLY_EUR: '10' },
    setup: () => {
      SqlSqlite.create().configure(SQL_SQLITE_CONFIG).attach();
      BrokerMemory.create().configure({ retries: 1, retryDelayMs: 1 }).attach();
      QueueMemory.create().configure({ retries: 1, retryDelayMs: 1 }).attach();
      ManualSchedulerProvider.create().attach();
    },
  });
  const bus = (): BrokerMemory => brokers.get() as BrokerMemory;
  const queue = (): QueueMemory => queues.get() as QueueMemory;

  test('a rental publishes rentals.bike-rented, and its receipt is written', async () => {
    const bike = { id: 'b-17', model: 'Trail Blazer 29', kind: 'e-bike' };
    testKit.assertSuccess(await app().call(BikesController, 'add', bike));
    const rental = { bikeId: 'b-17', rider: 'ada@velo.example', hours: 3 };
    const options = { correlationId: ADA_CALL };
    testKit.assertSuccess(await app().call(RentalsController, 'rent', rental, options));
    await bus().drain(); // every group handled what was published, retries included

    const [event] = bus().native.get('rentals.bike-rented') ?? [];
    assert.equal(event?.key, 'b-17');
    assert.equal(event?.headers['data-version'], '1');
    assert.equal(event?.headers['correlation-id'], ADA_CALL);

    const receipts = await app().call(ReceiptsController, 'list', { limit: 20, offset: 0 });
    // The billing service failed the first try, so the second one wrote the receipt.
    assert.deepEqual(receipts.ok && receipts.body, {
      items: [
        {
          rentalId: 1,
          rider: 'ada@velo.example',
          totalEur: 30,
          address: 'Moda Cd. 12, Istanbul',
          correlationId: ADA_CALL,
          dataVersion: 1,
          attempt: 2,
        },
      ],
      pagination: { limit: 20, offset: 0, total: 1 },
    });
  });

  test('an event that does not fit BikeRented is refused before it is sent', async () => {
    const sent = bus().native.get('rentals.bike-rented')?.length ?? 0;
    const event = { rentalId: 9, bikeId: 'b-17', rider: 'ada@velo.example' as Email, hours: 0, totalEur: 0 };
    await assert.rejects(app().get(RentalProducer).bikeRented(event), ValidationError);
    assert.equal(bus().native.get('rentals.bike-rented')?.length ?? 0, sent);
  });

  test('a rider without a billing address ends in the dead letters', async () => {
    const bike = { id: 'b-30', model: 'Cargo King', kind: 'cargo' };
    await app().call(BikesController, 'add', bike);
    const rental = { bikeId: 'b-30', rider: 'linus@velo.example', hours: 1 };
    await app().call(RentalsController, 'rent', rental);
    await bus().drain();

    const [dead] = bus().native.get('rentals.bike-rented.dlq') ?? [];
    assert.equal(dead?.key, 'b-30');
    assert.equal(dead?.headers['dlq-error'], 'leyyo.core.NotFoundError');
    assert.equal(dead?.headers['dlq-attempts'], '2');
  });

  test('the mail of the receipt is sent on its second try', async () => {
    await queue().drain(); // every job ran, and its retry waits are over
    const jobs = [...queue().native.values()].map((j) => [j.queue, j.state, j.attempts]);
    assert.deepEqual(jobs, [['mails.send-receipt', 'completed', 2]]);
  });

  test('the receipt check finds the rental without a receipt', async () => {
    const record = await schedulerTesting.run(ReceiptCheckScheduler);
    assert.equal(record.status, 'success');
    assert.deepEqual(record.result, { rentals: 2, missing: [2] });
  });
});
`;

/**
 * Adds a memory broker to the setup of a test file of the rental tutorial: its controller
 * publishes now, and a producer needs a broker to start.
 */
const withBroker = (file: string): string =>
  `perl -0pi -e "s#(import \\{ SQL_SQLITE_CONFIG, SqlSqlite \\} from '\\@leyyo/sql-sqlite';)#import { BrokerMemory } from '\\@leyyo/broker/testing';\\n\\$1#; s#(\\n(\\s+)SqlSqlite.create\\(\\).configure\\(SQL_SQLITE_CONFIG\\).attach\\(\\);)#\\$1\\n\\$2BrokerMemory.create().configure({}).attach();#" ${file}`;

const NPM_TEST = plain('npm test 2>&1 | grep -v -E "Start at|Duration"');

const INSTALL = (packages: string): string =>
  `npm install --no-audit --no-fund --loglevel=error ${packages} > /dev/null`;

// ---------------------------------------------------------------------------------------------
// The steps.

interface Step {
  readonly example: Omit<CliExample, 'commands'>;
  readonly calls: readonly Call[];
}

const STEPS: readonly Step[] = [
  {
    example: {
      id: 'te-broker-generate',
      title: 'Generate the producer and the listener',
      intro: '',
      cwd: 'my-api',
      prepare: [
        SERVERS_UP,
        ...RESET_KAFKA,
        RESET_QUEUE,
        INSTALL('@leyyo/broker @leyyo/broker-kafka'),
        write('.answer.cjs', ANSWER_PRINTER),
        write('.masked.cjs', MASKED_PRINTER),
        write('.log.cjs', LOG_PRINTER),
        write('src/bike-rented.dto.ts', BIKE_RENTED),
      ],
      files: ['src/bike-rented.dto.ts', 'src/rental.producer.ts'],
    },
    calls: [
      plain('npx leyyo g producer Rental --events rentals.bike-rented --dto BikeRented'),
      plain(
        'npx leyyo g listener Receipt --events rentals.bike-rented --purpose receipts --dto BikeRented',
      ),
    ],
  },
  {
    example: {
      id: 'te-events',
      title: 'Publish the event and write the receipt',
      intro: '',
      cwd: 'my-api',
      prepare: [
        write('src/rentals.controller.ts', RENTALS_CONTROLLER_7),
        write('src/receipts.dto.ts', RECEIPTS_DTO_1),
        write('src/assets/migrations/sqlite/main/V002__receipts.sql', MIGRATION_RECEIPTS),
        write('src/receipt.service.ts', RECEIPT_SERVICE_1),
        write('src/receipts.controller.ts', RECEIPTS_CONTROLLER),
        write('src/receipt.listener.ts', RECEIPT_LISTENER_1),
        write('src/main.ts', main('events')),
        appendEnv(ENV_KAFKA),
        ...START_DEV,
      ],
      files: [
        'src/rentals.controller.ts',
        'src/assets/migrations/sqlite/main/V002__receipts.sql',
        'src/receipts.dto.ts',
        'src/receipt.service.ts',
        'src/receipts.controller.ts',
        'src/receipt.listener.ts',
        'src/main.ts',
        '.env',
      ],
      cleanup: [KAFKA_COMMITTED, STOP_DEV],
    },
    calls: [
      call('/rentals', '{"bikeId":"b-17","rider":"ada@velo.example","hours":3}', {
        correlationId: ADA,
      }),
      call('/receipts', undefined, { before: receiptOf(2) }),
    ],
  },
  {
    example: {
      id: 'te-retry',
      title: 'A listener that fails',
      intro: '',
      cwd: 'my-api',
      prepare: [
        write('src/billing.service.ts', BILLING_SERVICE),
        write('src/assets/migrations/sqlite/main/V003__receipt_address.sql', MIGRATION_ADDRESS),
        write('src/receipts.dto.ts', RECEIPTS_DTO_2),
        write('src/receipt.service.ts', receiptService(false)),
        write('src/receipt.listener.ts', receiptListener(false)),
        appendEnv(ENV_RETRIES),
        ...START_DEV,
      ],
      files: [
        'src/billing.service.ts',
        'src/assets/migrations/sqlite/main/V003__receipt_address.sql',
        'src/receipts.dto.ts',
        'src/receipt.listener.ts',
        '.env',
        'dev-events.log',
      ],
      cleanup: [KAFKA_COMMITTED, STOP_DEV],
    },
    calls: [
      call('/rentals', '{"bikeId":"b-30","rider":"grace@velo.example","hours":2}', {
        correlationId: GRACE,
      }),
      call('/receipts', undefined, { before: receiptOf(3) }),
      call('/rentals', '{"bikeId":"b-42","rider":"linus@velo.example","hours":1}', {
        after: `${logHas('goes to the dead letters')}; ${LOG_EXTRACT}`,
      }),
    ],
  },
  {
    example: {
      id: 'te-job-generate',
      title: 'Generate the job',
      intro: '',
      cwd: 'my-api',
      prepare: [INSTALL('@leyyo/scheduler @leyyo/scheduler-croner @leyyo/scheduler-http')],
    },
    calls: [plain('npx leyyo g scheduler ReceiptCheck --pattern "0 2 * * *"')],
  },
  {
    example: {
      id: 'te-job',
      title: 'Run the job by hand',
      intro: '',
      cwd: 'my-api',
      prepare: [
        write('src/receipt.service.ts', receiptService(true)),
        write('src/receipt-check.scheduler.ts', RECEIPT_CHECK_SCHEDULER),
        write('src/main.ts', main('job')),
        ...START_DEV,
      ],
      files: ['src/receipt.service.ts', 'src/receipt-check.scheduler.ts', 'src/main.ts'],
      cleanup: [STOP_DEV],
    },
    calls: [
      call('/leyyo/scheduler/jobs'),
      call('/leyyo/scheduler/jobs/velo.rentals.ReceiptCheckScheduler/trigger', '{}', {
        correlationId: PANEL,
        masked: ['runId'],
      }),
      call('/leyyo/scheduler/jobs/velo.rentals.ReceiptCheckScheduler/runs', undefined, {
        before: logHas('run finished'),
        masked: RUN_MASKED,
      }),
    ],
  },
  {
    example: {
      id: 'te-queue-generate',
      title: 'Generate the worker and the dispatcher',
      intro: '',
      cwd: 'my-api',
      prepare: [INSTALL('@leyyo/queue @leyyo/queue-pgboss @leyyo/sql-postgres')],
    },
    calls: [
      plain('npx leyyo g worker ReceiptMail --queues mails.send-receipt'),
      plain('npx leyyo g dispatcher ReceiptMail --queues mails.send-receipt'),
    ],
  },
  {
    example: {
      id: 'te-queue',
      title: 'Queue the mail of the receipt',
      intro: '',
      cwd: 'my-api',
      prepare: [
        write('src/receipts.dto.ts', RECEIPTS_DTO_3),
        write('src/mail.service.ts', MAIL_SERVICE),
        write('src/receipt-mail.dispatcher.ts', RECEIPT_MAIL_DISPATCHER),
        write('src/receipt-mail.worker.ts', RECEIPT_MAIL_WORKER),
        write('src/receipt.listener.ts', receiptListener(true)),
        write('src/main.ts', main('queue')),
        appendEnv(ENV_QUEUE),
        ...START_DEV,
      ],
      files: [
        'src/receipts.dto.ts',
        'src/mail.service.ts',
        'src/receipt-mail.dispatcher.ts',
        'src/receipt-mail.worker.ts',
        'src/receipt.listener.ts',
        'src/main.ts',
        '.env',
        'dev-events.log',
      ],
      cleanup: [KAFKA_COMMITTED, STOP_DEV],
    },
    calls: [
      call('/bikes', '{"id":"b-55","model":"City Glide","kind":"city"}'),
      call('/rentals', '{"bikeId":"b-55","rider":"grace@velo.example","hours":4}', {
        correlationId: GRACE_2,
        after: `${logHas('mail sent')}; ${LOG_EXTRACT}`,
      }),
    ],
  },
  {
    example: {
      id: 'te-test',
      title: 'Test them',
      intro: '',
      cwd: 'my-api',
      prepare: [
        withBroker('test/rentals.test.ts'),
        withBroker('test/rentals-client.test.ts'),
        write('test/events.test.ts', EVENTS_TEST),
      ],
      files: ['test/events.test.ts', 'test/rentals.test.ts'],
      cleanup: ['rm -f .answer.cjs .masked.cjs .log.cjs answer.json'],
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
  'te-broker-generate': 'npm install @leyyo/broker @leyyo/broker-kafka',
  'te-job-generate': 'npm install @leyyo/scheduler @leyyo/scheduler-croner @leyyo/scheduler-http',
  'te-queue-generate': 'npm install @leyyo/queue @leyyo/queue-pgboss @leyyo/sql-postgres',
};
