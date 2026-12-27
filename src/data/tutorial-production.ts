/**
 * The steps of the tutorial "Ready for production" (`/tutorial-production/`), run for real by
 * `npm run cli:generate` (`commands/cli-examples.cjs`; `--guide` runs only the guides) after the
 * entities tutorial, in the project it left (`my-api`): the probes and the readiness report of
 * `@leyyo/app-infra`, the metrics behind their token and the trace of a call, a graceful stop on
 * `SIGTERM`, the config of an environment and its secrets, a setting changed while the service
 * runs (`@leyyo/app-config`), and the logs of a server: JSON lines, a level changed over the hub,
 * personal data masked.
 *
 * Most steps start the built application as a server does (`node dist/main.js` with
 * `DEPLOY_ENV=production` in its environment), not `npm run dev`. The page shows the start once;
 * the run does it before each step and stops it after. The metrics token is random on every run
 * and the page names it `$INFRA_METRICS_TOKEN`; times, durations, span ids, the host name and the
 * ids of the calls are masked. The hub's topic and its groups of an earlier run are deleted first.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { CliExample } from './cli/types.ts';
import {
  KAFKA_COMMITTED,
  kafka,
  QUEUE_PASSWORD,
  SERVERS_UP,
  START_FAILED_PRINTER,
  startDevWith,
} from './tutorial-servers.ts';

/** A file written as the step writes it. */
const write = (file: string, content: string): string => `cat > ${file} <<'EOF'\n${content}EOF`;

/**
 * The password of the record store's PostgreSQL: from the generator's environment, else from the
 * Env block of the test containers' README (as in the entities tutorial).
 */
const POSTGRES_PASSWORD = `\${SQL_POSTGRES_FLEET_PASSWORD:-$(grep -m1 '^SQL_POSTGRES_PASSWORD=' "$HOME/projects/leyyo/docker-compose/test-containers/README.md" | cut -d= -f2-)}`;

/** The passwords a command of the run gets, even if `.env` was edited. */
const WITH_PASSWORD = `export SQL_POSTGRES_FLEET_PASSWORD="${POSTGRES_PASSWORD}" QUEUE_PGBOSS_PASSWORD="${QUEUE_PASSWORD}"`;

/** The metrics token of the run: random, made once, never shown. */
const METRICS_TOKEN = '$(cat .metrics.token)';

/** The trace of the shop's front end, which the page sends with the rental of step 2. */
const TRACE_ID = '4bf92f3577b34da6a3ce929d0e0e4736';
const TRACEPARENT = `00-${TRACE_ID}-00f067aa0ba902b7-01`;

/** Starts `npm run dev` once port 8040 is free and the containers run (`tutorial-servers.ts`). */
const START_DEV = startDevWith('/infra/ready', [WITH_PASSWORD]);

/** Stops the dev server, as the entities tutorial does. */
const STOP_DEV = [
  'kill -- -$(cat dev.pid) 2>/dev/null',
  'for i in $(seq 1 40); do kill -0 -$(cat dev.pid) 2>/dev/null || break; sleep 0.5; done',
  'for i in $(seq 1 20); do curl -s -o /dev/null http://localhost:8040/hello || break; sleep 0.5; done',
  'here=$(pwd -P); for p in $(lsof -t -nP -iTCP:8040 -sTCP:LISTEN); do lsof -a -p $p -d cwd -Fn | grep -qx "n$here" && kill $p; done; sleep 1',
  'rm -f dev.pid answer.json',
].join('; ');

/** The environment of a server, as the page's start shows it. */
const PRODUCTION = 'DEPLOY_ENV=production LOG_FORMAT=json SCHEDULER_MEMORY_REASON=one-pod';

/**
 * Builds the application and starts it as a server does: `node dist/main.js` with the
 * environment of production over `.env`, in the background; its exit code goes to `prod.exit`
 * and its pid to `prod.pid`. `env` is more of the environment (a rule of the levels). Waits until
 * the readiness probe answers 200, at most 180 seconds.
 */
const startProd = (env = ''): string =>
  [
    SERVERS_UP,
    'if curl -s -o /dev/null http://localhost:8040/hello; then echo "port 8040 answers already"; exit 1; fi',
    'npm run build > /dev/null 2>&1 || { echo "build failed"; exit 1; }',
    'rm -f prod.log prod.exit',
    `${WITH_PASSWORD} INFRA_METRICS_TOKEN="${METRICS_TOKEN}"; ( env ${PRODUCTION} ${env} node --env-file=.env dist/main.js > prod.log 2>&1 & echo $! > prod.pid; wait $!; echo $? > prod.exit ) > /dev/null 2>&1 < /dev/null &`,
    'for i in $(seq 1 360); do [ "$(curl -s -o /dev/null -w "%{http_code}" http://localhost:8040/infra/ready)" = 200 ] && break; sleep 0.5; done',
  ].join('\n');

/** Stops the server with `SIGTERM` and waits until it ended, at most 30 seconds. */
const STOP_PROD = [
  'kill -TERM $(cat prod.pid) 2>/dev/null',
  'for i in $(seq 1 60); do [ -f prod.exit ] && break; sleep 0.5; done',
  'rm -f prod.pid prod.exit answer.json',
].join('; ');

/**
 * Prints `answer.json` with what changes on every run replaced by `…` (times, durations, the
 * host, the uptime), and without the time and the correlation id of an error answer.
 */
const ANSWER_PRINTER = `const masked = new Set(['timestamp', 'durationMs', 'startedAt', 'uptimeSeconds', 'hostname', 'createdAt', 'updatedAt']);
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
 * Prints the JSON lines of a log file whose logger and message match a pattern (node .lines.cjs
 * <file> <pattern>), without what changes on every run: the time, the number of the call, a span
 * id, a trace id the page did not send, a correlation id that is a UUID, durations and stacks.
 */
const LINES_PRINTER = `const [file, pattern] = process.argv.slice(2);
const shown = new RegExp(pattern);
for (const text of require('node:fs').readFileSync(file, 'utf8').split('\\n')) {
  if (!text.startsWith('{')) continue;
  const line = JSON.parse(text);
  if (!shown.test(\`\${line.logger} \${line.message}\`)) continue;
  delete line.time;
  const context = line.context ?? {};
  delete context.contextId;
  if (context.spanId !== undefined) context.spanId = '…';
  if (context.traceId !== undefined && context.traceId !== '${TRACE_ID}') context.traceId = '…';
  if (/^[0-9a-f-]{36}$/.test(context.correlationId ?? '')) context.correlationId = '…';
  if (line.fields?.durationMs !== undefined) line.fields.durationMs = '…';
  if (line.error !== undefined) delete line.error.stack;
  const attributes = line.attributes ?? {};
  // The group of a broadcast consumer ends with the host's name; the offset counts every run;
  // a message without a key goes to any partition.
  if (attributes['messaging.consumer.group.name'] !== undefined) {
    attributes['messaging.consumer.group.name'] = attributes['messaging.consumer.group.name'].replace(/\\.[^.]+$/, '.<host>');
  }
  if (attributes['messaging.kafka.offset'] !== undefined) attributes['messaging.kafka.offset'] = '…';
  if (attributes['messaging.destination.partition.id'] !== undefined) attributes['messaging.destination.partition.id'] = '…';
  console.log(JSON.stringify(line));
}
`;

/**
 * The JSON lines of `prod.log` that match a pattern of logger and message: a grep on the page
 * (`shown`), the printer in the run, which cuts what changes on every run.
 */
const lines = (shown: string, pattern: string): Call => ({
  shown,
  run: `node .lines.cjs prod.log '${pattern}'`,
});

/**
 * Writes the text lines of `dev.log` whose logger matches a pattern, without the time and the call
 * they ran in (node .devlines.cjs <pattern>).
 */
const DEV_LINES_PRINTER = `const shown = new RegExp(process.argv[2]);
const head = /^\\d\\d:\\d\\d:\\d\\d\\.\\d{3}\\s+(DEBUG|INFO|WARN|ERROR)\\s+(\\S+)\\s{2}/;
for (const line of require('node:fs').readFileSync('dev.log', 'utf8').split('\\n')) {
  const m = head.exec(line);
  if (m !== null && shown.test(m[2])) {
    console.log(line.replace(/^\\S+\\s+/, '').replace(/\\s{2}[a-z]+#\\d+·[0-9a-f]+$/, ''));
  }
}
`;

/** Waits until a log file has the text, at most 60 seconds. */
const logHas = (file: string, text: string): string =>
  `for i in $(seq 1 240); do grep -q "${text}" ${file} && break; sleep 0.25; done`;

/** The people of the tutorial, as `test/tokens.ts` knows them. */
type Person = 'ada' | 'desk';

/** A command as the page shows it, and as it runs. */
interface Call {
  readonly shown: string;
  readonly run: string;
}

interface CallOptions {
  /** Sends the token of this person (`$ADA` on the page, a file of the run). */
  readonly as?: Person;
  /** Sends the metrics token (`$INFRA_METRICS_TOKEN` on the page). */
  readonly isMetrics?: boolean;
  /** More headers, as they are sent. */
  readonly headers?: readonly string[];
  /** Run before the curl and not shown. */
  readonly before?: string;
  /** Run after the printer and not shown. */
  readonly after?: string;
}

const call = (path: string, body?: string, options: CallOptions = {}): Call => {
  const url = /[?&]/.test(path) ? `"http://localhost:8040${path}"` : `http://localhost:8040${path}`;
  const data = body === undefined ? '' : ` -H "content-type: application/json" -d '${body}'`;
  const headers = (options.headers ?? []).map((h) => ` -H "${h}"`).join('');
  const shownAuth =
    options.as !== undefined
      ? ` -H "authorization: Bearer $${options.as.toUpperCase()}"`
      : options.isMetrics === true
        ? ' -H "authorization: Bearer $INFRA_METRICS_TOKEN"'
        : '';
  const runAuth =
    options.as !== undefined
      ? ` -H "authorization: Bearer $(cat .${options.as}.token)"`
      : options.isMetrics === true
        ? ` -H "authorization: Bearer ${METRICS_TOKEN}"`
        : '';
  const curl = `rm -f answer.json; curl -s -o answer.json -w "HTTP %{http_code}\\n" ${url}${runAuth}${headers}${data} && { [ -s answer.json ] && node .prod.cjs || true; }`;
  return {
    shown: `curl -w "HTTP %{http_code}\\n" ${url}${shownAuth}${headers}${data}`,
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

/** A bike the desk adds, so the step has one to rent (every bike of the tutorials is out). */
const addBike = (id: string, kind: string): Call => {
  const body = `-H "content-type: application/json" -d '{"id":"${id}","model":"Commuter 3","kind":"${kind}"}'`;
  return {
    shown: `curl -s -o /dev/null -w "HTTP %{http_code}\\n" http://localhost:8040/bikes -H "authorization: Bearer $DESK" ${body}`,
    run: `curl -s -o /dev/null -w "HTTP %{http_code}\\n" http://localhost:8040/bikes -H "authorization: Bearer $(cat .desk.token)" ${body}`,
  };
};

const INSTALL = (packages: string): string =>
  `npm install --no-audit --no-fund --loglevel=error ${packages} > /dev/null`;

/**
 * Changes a file of the tutorials before by its text: each pair replaces its first text with the
 * second. Fails when a text is not there, so a change of those tutorials is seen here.
 */
const swap = (file: string, pairs: readonly (readonly [string, string])[]): string =>
  `node -e '${`const fs = require("node:fs");
let text = fs.readFileSync(${JSON.stringify(file)}, "utf8");
for (const [from, to] of ${JSON.stringify(pairs)}) {
  if (!text.includes(from)) throw new Error(${JSON.stringify(file)} + ": not found: " + from);
  text = text.split(from).join(to);
}
fs.writeFileSync(${JSON.stringify(file)}, text);`.replaceAll("'", "'\\''")}'`;

/** The hub topic of the levels and its groups, as an earlier run left them, are deleted. */
const RESET_HUB: readonly string[] = [
  `for g in $(${kafka('kafka-consumer-groups', '--list')} 2>/dev/null | grep '^my-api\\.hook-'); do ${kafka('kafka-consumer-groups', '--delete --group $g')} > /dev/null 2>&1; done; true`,
  `${kafka('kafka-topics', "--delete --if-exists --topic '^leyyo\\.logger\\..*'")} > /dev/null 2>&1 || true`,
];

// ---------------------------------------------------------------------------------------------
// The files of the steps, as the reader writes them.

/** How the page starts the application as a server does (not a command of a step). */
export const PRODUCTION_START = `npm run build
export INFRA_METRICS_TOKEN=$(openssl rand -hex 24)
${PRODUCTION} node --env-file=.env dist/main.js &
PID=$!`;

/** The steps of `src/main.ts` in this tutorial; each adds to the one before. */
type MainStep = 'infra' | 'otel' | 'config' | 'settings' | 'logs';
const MAIN_STEPS: readonly MainStep[] = ['infra', 'otel', 'config', 'settings', 'logs'];

/** `src/main.ts` of the steps: the one of the entities tutorial, ready for production. */
const main = (step: MainStep): string => {
  const at = (from: MainStep): boolean => MAIN_STEPS.indexOf(step) >= MAIN_STEPS.indexOf(from);
  const isLogs = at('logs');
  return [
    '// Starts the application: `npm run dev` while you work, `npm start` for the built one.',
    isLogs
      ? "import { hub, lifecycle } from '@leyyo/core';"
      : "import { lifecycle } from '@leyyo/core';",
    ...(isLogs ? ["import { hubAreas } from '@leyyo/app-hub';"] : []),
    ...(isLogs ? ["import { brokerHookTransport, brokers } from '@leyyo/broker';"] : []),
    "import { BROKER_KAFKA_CONFIG, BrokerKafka } from '@leyyo/broker-kafka';",
    "import { caller } from '@leyyo/caller';",
    "import { entityContext } from '@leyyo/entity';",
    "import { EntityOutbox } from '@leyyo/entity/outbox';",
    "import { PostgresRecordStore } from '@leyyo/record-postgres';",
    ...(isLogs ? ["import { logLevels } from '@leyyo/log-levels';"] : []),
    "import { dataProtection } from '@leyyo/protect';",
    "import { QUEUE_PGBOSS_CONFIG, QueuePgboss } from '@leyyo/queue-pgboss';",
    "import { CronerProvider } from '@leyyo/scheduler-croner';",
    "import { httpSchedulerApi } from '@leyyo/scheduler-http';",
    "import { SQL_POSTGRES_CONFIG, SqlPostgres } from '@leyyo/sql-postgres';",
    "import { SQL_SQLITE_CONFIG, SqlSqlite } from '@leyyo/sql-sqlite';",
    "import '@leyyo/sql-migrate';",
    '// The probes, the metrics and the graceful stop: imported once, nothing to wire.',
    "import '@leyyo/app-infra';",
    ...(at('otel')
      ? [
          '// A span for every call, sent to an OpenTelemetry Collector.',
          "import '@leyyo/app-otel';",
        ]
      : []),
    ...(at('settings')
      ? [
          '// Settings and config that change while the service runs.',
          "import '@leyyo/app-config';",
        ]
      : []),
    "import { SqlKeyStore } from './sql-key-store.ts';",
    "import { VeloSecurityProvider } from './velo-security.provider.ts';",
    "import './literals.ts';",
    ...(at('settings') ? ["import './rental.settings.ts';"] : []),
    ...(at('config') ? ["import './config-report.task.ts';"] : []),
    "import { attach } from './leyyo/attach.ts';",
    "import './hello.controller.ts';",
    '// The repositories register themselves when their modules load.',
    "import './bike.repo.ts';",
    "import './brand.repo.ts';",
    "import './bike.controller.ts';",
    "import './brand.controller.ts';",
    "import './rentals.controller.ts';",
    "import './receipts.controller.ts';",
    "import './receipt.listener.ts';",
    "import './receipt-check.scheduler.ts';",
    "import './receipt-mail.worker.ts';",
    "import './fleet.listener.ts';",
    '',
    'SqlSqlite.create().configure(SQL_SQLITE_CONFIG).attach(); // SQL_SQLITE_FILE',
    '// The bikes and the brands: a PostgreSQL connection of their own, and the record store on it.',
    "SqlPostgres.create('fleet').configure(SQL_POSTGRES_CONFIG).attach(); // SQL_POSTGRES_FLEET_*",
    "PostgresRecordStore.create().database('fleet').schema('velo_fleet').attach();",
    '// Who writes a record: createdBy and updatedBy of every write.',
    'entityContext.use({ user: () => caller.userId, client: () => caller.clientId });',
    'BrokerKafka.create().configure(BROKER_KAFKA_CONFIG).attach(); // BROKER_KAFKA_*',
    '// Sends the events of the outbox to Kafka, from the start until the drain.',
    "EntityOutbox.create().configure({ broker: 'main' }).attach();",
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
    ...(isLogs
      ? [
          '// Levels per logger: LOG_LEVELS_RULES at the start, the hub while running.',
          'logLevels.install();',
          'hubAreas.logger(logLevels); // HUB_LOGGER_*',
          '// The hub listens on Kafka; HUB_VERIFY_KEY checks what comes.',
          'hub.use(brokerHookTransport(brokers.get()));',
        ]
      : []),
    '',
    'attach.apply();',
    'await lifecycle.start();',
    '',
  ].join('\n');
};

/** The rentals count what they book, by the kind of the bike. */
const RENTALS_CONTROLLER_METRIC = swap('src/rentals.controller.ts', [
  ['  InjectLogger,\n  NotFoundError,\n', '  InjectLogger,\n  metricFactory,\n  NotFoundError,\n'],
  [
    '/** Serves `RentalsApi`:',
    "/** Rentals booked, by the kind of the bike: `rentals_booked_total` on the metrics. */\nconst booked = metricFactory.createCounter({\n  name: 'rentals_booked_total',\n  help: 'Rentals booked, by the kind of the bike',\n  labelNames: ['kind'],\n});\n\n/** Serves `RentalsApi`:",
  ],
  [
    "    this.log.info('bike rented', { rental, by: caller.userId });\n",
    "    this.log.info('bike rented', { rental, by: caller.userId });\n    booked.inc({ kind: bike.kind });\n",
  ],
]);

/** The price takes the discount of the settings. */
const RENTALS_CONTROLLER_SETTINGS = swap('src/rentals.controller.ts', [
  ['  permissionCheck,\n  type Logger,\n', '  permissionCheck,\n  settings,\n  type Logger,\n'],
  [
    "import { RentalService } from './rental.service.ts';\n",
    "import { RentalService } from './rental.service.ts';\nimport { RentalSettings } from './rental.settings.ts';\n",
  ],
  [
    '      totalEur: input.hours * this.config.hourlyEur,\n',
    '      totalEur: this.priceOf(input.hours),\n',
  ],
  [
    '  /** Whether the caller sees every rental',
    '  /** The price of a rental: the hourly price of the config, less the discount of the settings. */\n  private priceOf(hours: number): number {\n    const { discountPercent } = settings.get(RentalSettings);\n    return Math.round((hours * this.config.hourlyEur * (100 - discountPercent)) / 100);\n  }\n\n  /** Whether the caller sees every rental',
  ],
]);

const CONFIG_REPORT_TASK = `import { config, tasks } from '@leyyo/core';

/**
 * Prints where each key of the config came from, never a value: \`leyyo run ops.config-report\`.
 * Keys that kept their default or that nobody set are left out.
 */
tasks.define({
  name: 'ops.config-report',
  description: 'Prints the keys of the config and where each came from',
  // it awaits nothing, so it returns its promise itself (\`tasks.define\` wants one back)
  run: () => {
    for (const line of config.report()) {
      if (line.status !== 'default' && line.status !== 'empty') {
        console.log(\`\${line.status.padEnd(8)} \${line.key.padEnd(34)} \${line.source ?? ''}\`);
      }
    }
    return Promise.resolve();
  },
});
`;

const RENTAL_SETTINGS = `import { Field, Settings, settings } from '@leyyo/core';
import { FQN } from './leyyo/namespace.ts';

/** How the rentals are tuned: \`velo.rentals.RentalSettings\`, the same in every environment. */
@Settings(FQN)
export class RentalSettings {
  /** Taken off the price of every rental, in percent: an offer of the shop. */
  @Field('leyyo.core.Integer')
  discountPercent = 0;
}

// Opens the field: a change of the settings file reaches it while the service runs.
settings.onChange(RentalSettings, 'discountPercent');
`;

/** The settings file of the application, with a discount. */
const settingsFile = (discount: string): string =>
  `echo '{ "velo.rentals.RentalSettings": { "discountPercent": ${discount} } }' > src/assets/settings/default.json`;

/** The keys of \`.env\` the logs step adds, as the reader writes them (shown on the page). */
export const ENV_HUB = `HUB_LOGGER_CAN_SET_LEVELS=true
HUB_LOGGER_SHOULD_FETCH_ON_START=false
`;

/**
 * The key pair of the hub: the central application signs with the private key, the services hold
 * the public one (`HUB_VERIFY_KEY`). In production a hub that listens does not start without it.
 */
export const HUB_KEYS = `openssl genpkey -algorithm ed25519 -out .hub.pem   # the central application keeps it
openssl pkey -in .hub.pem -pubout -out .hub.pub       # the services get it: HUB_VERIFY_KEY`;

/** Signs the change of the levels as the central application would, with its private key. */
export const SIGN_LEVELS = `// Stands in for the central application: signs a change of the levels with its private key.
import { readFileSync } from 'node:fs';
import { hubSigning } from '@leyyo/core';

const change = { version: 1, levels: { 'velo.rentals.*': 'debug' }, reason: 'why is the list of bikes slow' };
const signed = await hubSigning.sign('logger.levels-changed', change, { current: readFileSync('.hub.pem', 'utf8') });
console.log(JSON.stringify(signed));
`;

/** Sends the signed change onto the hub's topic, with the tool of Kafka. */
const SEND_LEVELS = `node sign-levels.mjs | docker exec -i ly-kafka /opt/kafka/bin/kafka-console-producer.sh --bootstrap-server ly-kafka:9092 --topic leyyo.logger.levels-changed`;

/**
 * The run sends the change until the server applied it: the hub's consumer joins its group a few
 * seconds after the start, and reads only what comes after. The version makes a second copy a
 * no-op.
 */
const SEND_LEVELS_RUN = `for i in $(seq 1 30); do ${SEND_LEVELS}; for j in $(seq 1 8); do grep -q "log levels changed" prod.log && break 2; sleep 0.25; done; done`;

/** A start with two wrong values, as a typo in a deployment would give: the log line of the failed start. */
const WRONG_START: Call = {
  shown: `${PRODUCTION} RENTALS_HOURLY_EUR=twelve INFRA_DRAIN_DELAY_MS=5s node --env-file=.env dist/main.js`,
  run: `${WITH_PASSWORD}; env ${PRODUCTION} RENTALS_HOURLY_EUR=twelve INFRA_DRAIN_DELAY_MS=5s node --env-file=.env dist/main.js 2>&1 | node .start-failed.cjs`,
};

/** The lines of a task run the page shows: without npm's script lines and what changes on every run. */
const TASK_LINES = `grep -v -E '^(> |$)|manifest written|leyyo\\.cli\\.Cli  written' | sed -E -e 's/  app#[0-9]+·[0-9a-f]+$//' -e 's/durationMs=[0-9]+/durationMs=…/'`;

// ---------------------------------------------------------------------------------------------
// The steps.

interface Step {
  readonly example: Omit<CliExample, 'commands'>;
  readonly calls: readonly Call[];
}

const STEPS: readonly Step[] = [
  {
    example: {
      id: 'tp-health',
      title: 'Health',
      intro: '',
      cwd: 'my-api',
      prepare: [
        SERVERS_UP,
        ...RESET_HUB,
        INSTALL('@leyyo/app-infra'),
        write('.prod.cjs', ANSWER_PRINTER),
        write('.lines.cjs', LINES_PRINTER),
        write('.devlines.cjs', DEV_LINES_PRINTER),
        'openssl rand -hex 24 > .metrics.token',
        write('src/main.ts', main('infra')),
        ...START_DEV,
      ],
      files: ['src/main.ts'],
      cleanup: [STOP_PROD],
    },
    calls: [
      call('/infra/live'),
      call('/infra/ready'),
      call('/infra/info'),
      call('/infra/ready', undefined, {
        before: `${STOP_DEV}; ${startProd()}`,
      }),
      call('/infra/ready', undefined, { isMetrics: true }),
    ],
  },
  {
    example: {
      id: 'tp-metrics',
      title: 'Metrics and traces',
      intro: '',
      cwd: 'my-api',
      prepare: [
        INSTALL('@leyyo/app-otel'),
        RENTALS_CONTROLLER_METRIC,
        write('src/main.ts', main('otel')),
        startProd(),
      ],
      files: ['src/rentals.controller.ts', 'src/main.ts'],
      cleanup: [KAFKA_COMMITTED, STOP_PROD],
    },
    calls: [
      call('/infra/metrics'),
      tokens('desk', 'ada'),
      addBike('b-90', 'city'),
      call('/rentals', '{"bikeId":"b-90","hours":2}', {
        as: 'ada',
        headers: [`traceparent: ${TRACEPARENT}`, 'correlation-id: rent-b-90'],
        after: logHas('prod.log', 'mail sent'),
      }),
      {
        shown:
          'curl -s http://localhost:8040/infra/metrics -H "authorization: Bearer $INFRA_METRICS_TOKEN" | grep -E \'^(rentals_booked|http_server_requests_total.*route="/(bikes|rentals)"|broker_messages_published_total.*rentals)\'',
        run: `curl -s http://localhost:8040/infra/metrics -H "authorization: Bearer ${METRICS_TOKEN}" | grep -E '^(rentals_booked|http_server_requests_total.*route="/(bikes|rentals)"|broker_messages_published_total.*rentals)'`,
      },
      lines(`grep '"bike rented"' prod.log`, 'bike rented'),
      {
        shown:
          'grep rent-b-90 prod.log | jq -r \'[.level, .logger, .message, .context.kind, .context.traceId // "-"] | @tsv\' | column -t',
        run: `node .lines.cjs prod.log . | grep rent-b-90 | node -e 'for (const l of require("node:fs").readFileSync(0, "utf8").split("\\n").filter(Boolean)) { const j = JSON.parse(l); console.log([j.level.padEnd(5), j.logger.padEnd(36), j.message.padEnd(16), j.context.kind, j.context.traceId ?? "-"].join(" ")); }'`,
      },
    ],
  },
  {
    example: {
      id: 'tp-shutdown',
      title: 'A graceful stop',
      intro: '',
      cwd: 'my-api',
      prepare: [startProd()],
      cleanup: [STOP_PROD],
    },
    calls: [
      {
        shown: 'kill -TERM $PID\ncurl -w "HTTP %{http_code}\\n" http://localhost:8040/infra/ready',
        run: `kill -TERM $(cat prod.pid); sleep 0.5; ${call('/infra/ready').run}`,
      },
      call('/bikes?limit=1&fields=model'),
      {
        shown: 'wait $PID; echo "exit code $?"',
        run: 'for i in $(seq 1 60); do [ -f prod.exit ] && break; sleep 0.5; done; echo "exit code $(cat prod.exit)"',
      },
      lines(
        "grep -E 'leyyo\\.(infra\\.Shutdown|core\\.Lifecycle)' prod.log",
        '^leyyo\\.(infra\\.Shutdown|core\\.Lifecycle) ',
      ),
      plain(
        `${kafka('kafka-consumer-groups', '--describe --group my-api.receipts --state')} 2>/dev/null`,
      ),
    ],
  },
  {
    example: {
      id: 'tp-config',
      title: 'Config per environment',
      intro: '',
      cwd: 'my-api',
      prepare: [
        write('src/config-report.task.ts', CONFIG_REPORT_TASK),
        write('src/main.ts', main('config')),
        'npm run build > /dev/null 2>&1',
        START_FAILED_PRINTER,
      ],
      files: ['src/config-report.task.ts'],
      cleanup: ['rm -f .start-failed.cjs'],
    },
    calls: [
      WRONG_START,
      {
        shown: 'leyyo run ops.config-report',
        run: `set -o pipefail; ${WITH_PASSWORD}; leyyo run ops.config-report 2>&1 | ${TASK_LINES}`,
      },
    ],
  },
  {
    example: {
      id: 'tp-settings',
      title: 'Settings while running',
      intro: '',
      cwd: 'my-api',
      prepare: [
        INSTALL('@leyyo/app-config'),
        write('src/rental.settings.ts', RENTAL_SETTINGS),
        'mkdir -p src/assets/settings',
        settingsFile('0'),
        RENTALS_CONTROLLER_SETTINGS,
        write('src/main.ts', main('settings')),
        ...START_DEV,
      ],
      files: [
        'src/rental.settings.ts',
        'src/assets/settings/default.json',
        'src/rentals.controller.ts',
      ],
      cleanup: [KAFKA_COMMITTED, STOP_DEV],
    },
    calls: [
      addBike('b-91', 'city'),
      call('/rentals', '{"bikeId":"b-91","hours":2}', { as: 'ada' }),
      plain(`${settingsFile('25')}; ${logHas('dev.log', 'discountPercent')}`),
      addBike('b-92', 'city'),
      call('/rentals', '{"bikeId":"b-92","hours":2}', { as: 'ada' }),
      plain(`${settingsFile('"half"')}; ${logHas('dev.log', 'change refused')}`),
      plain(`${settingsFile('0')}; ${logHas('dev.log', '"next":0')}`),
      { shown: 'grep ChangeApplier dev.log', run: 'node .devlines.cjs ChangeApplier' },
    ].map((c, i) =>
      // The page shows the edits of the file and the log, without the waits of the run.
      i === 2 || i === 5 || i === 6 ? { ...c, shown: c.shown.replace(/; for i in .*$/, '') } : c,
    ),
  },
  {
    example: {
      id: 'tp-logs',
      title: 'Logs',
      intro: '',
      cwd: 'my-api',
      prepare: [
        INSTALL('@leyyo/log-levels @leyyo/app-hub'),
        `cat >> .env <<'EOF'\n${ENV_HUB}EOF`,
        write('src/main.ts', main('logs')),
        `${HUB_KEYS.replace(/ +#.*$/gm, '').replace(/\n/g, ' && ')} 2> /dev/null`,
        write('sign-levels.mjs', SIGN_LEVELS),
        startProd(`LOG_LEVELS_RULES='leyyo.scheduler.*=warn' HUB_VERIFY_KEY="$(cat .hub.pub)"`),
      ],
      files: ['src/main.ts', 'sign-levels.mjs'],
      cleanup: [
        KAFKA_COMMITTED,
        STOP_PROD,
        'rm -f .prod.cjs .lines.cjs .devlines.cjs .metrics.token .ada.token .desk.token answer.json .hub.pem .hub.pub sign-levels.mjs',
      ],
    },
    calls: [
      addBike('b-93', 'cargo'),
      call('/rentals', '{"bikeId":"b-93","hours":1,"phone":"+90 555 010 0321"}', {
        as: 'ada',
        after: logHas('prod.log', 'bike rented'),
      }),
      lines(`grep '"bike rented"' prod.log`, 'bike rented'),
      { shown: SEND_LEVELS, run: SEND_LEVELS_RUN },
      call('/bikes?limit=1&fields=model'),
      lines(
        "grep -E 'leyyo\\.audit|BikeController' prod.log",
        '^(leyyo\\.audit|velo\\.rentals\\.BikeController)',
      ),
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

/** The packages each step installs, as the reader types it. */
export const TUTORIAL_INSTALLS: Readonly<Record<string, string>> = {
  'tp-health': 'npm install @leyyo/app-infra',
  'tp-metrics': 'npm install @leyyo/app-otel',
  'tp-settings': 'npm install @leyyo/app-config',
  'tp-logs': 'npm install @leyyo/log-levels @leyyo/app-hub',
};
