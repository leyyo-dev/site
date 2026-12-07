/**
 * The steps of the tutorial "A live screen" (`/tutorial-live/`), run for real by
 * `npm run cli:generate` (`commands/cli-examples.cjs`; `--guide` runs only the guides) after the
 * tests tutorial, in the project it left (`my-api`): the desk's screen gets GraphQL to read the
 * rentals and the bikes (`@leyyo/graphql`, `@leyyo/graphql-http`, `@leyyo/entity-graphql`) with the
 * security of the security tutorial, then a WebSocket with a typed contract (`@leyyo/websocket`,
 * `@leyyo/websocket-ws`) whose pushes come from the events of the events and entities tutorials,
 * heard by a broadcast listener on Kafka. A small client signs in, watches and prints the pushes
 * while a rider rents a bike and the desk takes another out of the workshop; a test runs both on a
 * real port, and `npm run check` passes at the end.
 *
 * The server runs with `npm run dev` on the test containers (`tutorial-servers.ts`), as in the
 * entities tutorial. The broadcast group of the listener carries the host's name and is deleted
 * first (hidden), and the run waits until it joined Kafka before anything is rented: a new group
 * reads only what comes after it. Answers carry the times of their writes and a random correlation
 * id, which the page masks or leaves out.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { CliExample } from './cli/types.ts';
import { KAFKA_COMMITTED, kafka, QUEUE_PASSWORD, startDevWith } from './tutorial-servers.ts';

/** A file written as the step writes it. */
const write = (file: string, content: string): string => `cat > ${file} <<'EOF'\n${content}EOF`;

/**
 * The password of the record store's PostgreSQL: from the generator's environment, else from the
 * Env block of the test containers' README (as in the entities tutorial).
 */
const POSTGRES_PASSWORD = `\${SQL_POSTGRES_FLEET_PASSWORD:-$(grep -m1 '^SQL_POSTGRES_PASSWORD=' "$HOME/projects/leyyo/docker-compose/test-containers/README.md" | cut -d= -f2-)}`;

/** The passwords a command of the run gets, even if `.env` was edited. */
const WITH_PASSWORD = `export SQL_POSTGRES_FLEET_PASSWORD="${POSTGRES_PASSWORD}" QUEUE_PGBOSS_PASSWORD="${QUEUE_PASSWORD}"`;

/** Starts `npm run dev` once port 3000 is free and the containers run (`tutorial-servers.ts`). */
const START_DEV = startDevWith('/bikes', [WITH_PASSWORD]);

/** Stops the dev server and the screen, as the entities tutorial stops the server. */
const STOP_DEV = [
  'kill $(cat screen.pid 2>/dev/null) 2>/dev/null',
  'kill -- -$(cat dev.pid) 2>/dev/null',
  'for i in $(seq 1 40); do kill -0 -$(cat dev.pid) 2>/dev/null || break; sleep 0.5; done',
  'for i in $(seq 1 20); do curl -s -o /dev/null http://localhost:3000/hello || break; sleep 0.5; done',
  'here=$(pwd -P); for p in $(lsof -t -nP -iTCP:3000 -sTCP:LISTEN); do lsof -a -p $p -d cwd -Fn | grep -qx "n$here" && kill $p; done; sleep 1',
  'rm -f dev.pid screen.pid answer.json',
].join('; ');

/** The broadcast groups of the screen's listener, one per host, as an earlier run left them. */
const RESET_SCREEN_GROUPS = `for g in $(${kafka('kafka-consumer-groups', '--list')} 2>/dev/null | grep '^my-api\\.desk-screen\\.'); do ${kafka('kafka-consumer-groups', '--delete --group $g')} > /dev/null 2>&1; done; true`;

/**
 * Waits until the screen's listener joined Kafka, at most 60 seconds: its group is new on every
 * start and reads only what is published after it joined.
 */
const SCREEN_GROUP_JOINED = `for i in $(seq 1 120); do g=$(${kafka('kafka-consumer-groups', '--list')} 2>/dev/null | grep '^my-api\\.desk-screen\\.' | head -1); [ -n "$g" ] && ${kafka('kafka-consumer-groups', '--describe --state --group $g')} 2>/dev/null | grep -q Stable && break; sleep 0.5; done; sleep 2`;

/**
 * Prints `answer.json` with the times of the writes replaced by `…` and without the correlation
 * id of an error, which change on every run.
 */
const ANSWER_PRINTER = `const masked = new Set(['createdAt', 'updatedAt']);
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
 * Writes the lines of `dev.log` whose logger matches a pattern, without the time and the call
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

/** The people of the tutorial, as `test/tokens.ts` knows them. */
type Person = 'ada' | 'desk';

/** A command as the page shows it, and as it runs. */
interface Call {
  readonly shown: string;
  readonly run: string;
}

/** The token of a person: `$ADA` on the page, a file of the run (a token changes on every run). */
const shownToken = (person: Person): string => `$${person.toUpperCase()}`;
const runToken = (person: Person): string => `$(cat .${person}.token)`;

/** Signs tokens: `ADA=$(...)` on the page, a file of the run. */
const tokens = (...people: readonly Person[]): Call => ({
  shown: people
    .map((p) => `${p.toUpperCase()}=$(node --env-file=.env test/tokens.ts ${p})`)
    .join('\n'),
  run: people.map((p) => `node --env-file=.env test/tokens.ts ${p} > .${p}.token`).join(' && '),
});

interface CallOptions {
  /** Sends the token of this person. */
  readonly as?: Person;
  /** The HTTP method, when it is not GET or POST. */
  readonly method?: 'PATCH';
  /** Prints only the status, not the answer. */
  readonly isQuiet?: boolean;
  /** Run before the curl and not shown. */
  readonly before?: string;
}

/** A curl to the dev server: its answer printed without what changes on every run. */
const call = (path: string, body: string | undefined, options: CallOptions = {}): Call => {
  const url = /[?&]/.test(path) ? `"http://localhost:3000${path}"` : `http://localhost:3000${path}`;
  const method = options.method === undefined ? '' : ` -X ${options.method}`;
  const data = body === undefined ? '' : ` -H "content-type: application/json" -d '${body}'`;
  const auth = (token: string): string =>
    options.as === undefined ? '' : ` -H "authorization: Bearer ${token}"`;
  const shownAuth = options.as === undefined ? '' : auth(shownToken(options.as));
  const runAuth = options.as === undefined ? '' : auth(runToken(options.as));
  if (options.isQuiet === true) {
    const quiet = `curl -s -o /dev/null -w "HTTP %{http_code}\\n"${method} ${url}`;
    return {
      shown: `${quiet}${shownAuth}${data}`,
      run: [options.before, `${quiet}${runAuth}${data}`].filter((p) => p !== undefined).join('; '),
    };
  }
  const curl = `rm -f answer.json; curl -s -o answer.json -w "HTTP %{http_code}\\n"${method} ${url}${runAuth}${data} && { [ -s answer.json ] && node .answer.cjs || true; }`;
  return {
    shown: `curl -w "HTTP %{http_code}\\n"${method} ${url}${shownAuth}${data}`,
    run: [options.before, curl].filter((p) => p !== undefined).join('; '),
  };
};

/** The screen's query of `desk-screen.graphql`, sent with curl: jq makes the JSON body. */
const screenQuery = (as?: Person): Call => {
  const auth = (token: string): string =>
    as === undefined ? '' : ` -H "authorization: Bearer ${token}"`;
  const body = "jq -n --rawfile query desk-screen.graphql '{$query}'";
  const curl = (token: string): string =>
    `curl -s http://localhost:3000/graphql -H "content-type: application/json"${auth(token)} -d @-`;
  return {
    shown: `${body} |\n  ${curl(as === undefined ? '' : shownToken(as))}`,
    run: `set -o pipefail; ${body} | ${curl(as === undefined ? '' : runToken(as))} > answer.json && node .answer.cjs`,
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

/** `src/main.ts` imports the endpoint and the resolvers. */
const MAIN_GRAPHQL = swap('src/main.ts', [
  [
    "import '@leyyo/sql-migrate';\n",
    "import '@leyyo/sql-migrate';\nimport '@leyyo/graphql-http';\n",
  ],
  [
    "import './fleet.listener.ts';\n",
    "import './fleet.listener.ts';\nimport './bike.resolver.ts';\nimport './rental.resolver.ts';\n",
  ],
]);

/** `src/main.ts` imports the socket and its listener. */
const MAIN_SOCKET = swap('src/main.ts', [
  [
    "import './rental.resolver.ts';\n",
    "import './rental.resolver.ts';\nimport './desk-screen.socket.ts';\nimport './desk-screen.listener.ts';\n",
  ],
]);

// ---------------------------------------------------------------------------------------------
// The files of the steps, as the reader writes them.

const BIKE_RESOLVER = `import { Fqn } from '@leyyo/core';
import type { HttpList } from '@leyyo/common-http';
import type { EntityDocument } from '@leyyo/entity';
import {
  EntityResolver,
  type FilterInput,
  type IdInput,
  type PageInput,
} from '@leyyo/entity-graphql';
import { GraphqlResolver } from '@leyyo/graphql';
import { Authenticate, HasPermission, LoadPermissions, Public, Resource } from '@leyyo/security';
import { Bike } from './bike.entity.ts';
// The lookup types of the enums are named after their lists: the names come first.
import './literals.ts';
import { FQN } from './namespace.ts';

/**
 * The bikes over GraphQL, with the rules of their routes: the desk (\`bike:manage\`) writes,
 * everyone reads them, with their brands.
 */
@GraphqlResolver(Bike)
@Fqn(FQN)
@Resource('bike')
@Authenticate()
@LoadPermissions()
@HasPermission('manage')
export class BikeResolver extends EntityResolver(Bike) {
  @Public()
  override one(input: IdInput): Promise<EntityDocument> {
    return super.one(input);
  }

  @Public()
  override list(input: PageInput): Promise<HttpList<EntityDocument>> {
    return super.list(input);
  }

  @Public()
  override filter(input: FilterInput): Promise<HttpList<EntityDocument>> {
    return super.filter(input);
  }
}
`;

const RENTAL_RESOLVER = `import { Fqn, Inject } from '@leyyo/core';
import { HttpList, type PageQuery } from '@leyyo/common-http';
import { GraphqlQuery, GraphqlResolver } from '@leyyo/graphql';
import { Authenticate, HasPermission, LoadPermissions, Resource } from '@leyyo/security';
import { FQN } from './namespace.ts';
import { RentalService } from './rental.service.ts';
import type { Rental } from './rentals.dto.ts';

/** The rentals over GraphQL: every rental, for the desk (\`rental:see-all\`) only. */
@GraphqlResolver()
@Fqn(FQN)
@Resource('rental')
@Authenticate()
@LoadPermissions()
export class RentalResolver {
  @Inject(RentalService)
  accessor table!: RentalService;

  /** A page of every rental, by id. */
  @GraphqlQuery()
  @HasPermission('see-all')
  async rentals(input: PageQuery): Promise<HttpList<Rental>> {
    const { items, total } = await this.table.list(undefined, input.limit, input.offset);
    return HttpList.of(items, { limit: input.limit, offset: input.offset, total });
  }
}
`;

const DESK_SCREEN_QUERY = `# What the desk's screen shows when it opens: the latest rentals and the fleet, in one request.
query DeskScreen {
  rentals(limit: 3, offset: 10) {
    items {
      id
      bikeId
      hours
      totalEur
    }
    pagination {
      total
    }
  }
  bikesFilter(orderBy: [{ name: "id", direction: "asc" }], limit: 3) {
    items {
      id
      model
      kind
      isInRepair
      brand {
        name
      }
    }
  }
}
`;

const DESK_SCREEN_DTO = `import type { Integer, PlainText } from '@leyyo/rule-types';

/** \`rentals.started\`, to the desk's screen: a rental began. It reads the rest when it needs it. */
export interface RentalStarted {
  rentalId: Integer;
  bikeId: PlainText;
}

/** \`bikes.changed\`, to the desk's screen: a bike was written, and its revision after the write. */
export interface BikeChanged {
  id: PlainText;
  revision: Integer;
}
`;

const DESK_SCREEN_TYPE = `// leyyo-define:literal
const ITEMS = ['desk.watch'] as const;
/** What the desk's screen sends over its socket. */
export type DeskScreenType = (typeof ITEMS)[number];
/** Every value of \`DeskScreenType\`. */
export const DeskScreenTypeItems: readonly [DeskScreenType, ...DeskScreenType[]] = ITEMS;
`;

const DESK_SCREEN_API = `import { Fqn, NoInput, Output, type HandlerContext } from '@leyyo/core';
import { messageContract, OnMessage, WsApi } from '@leyyo/websocket';
import type { WsContract, WsMessages } from '@leyyo/websocket-types';
import type { BikeChanged, RentalStarted } from './desk-screen.dto.ts';
import { DeskScreenTypeItems, type DeskScreenType } from './desk-screen-type.ts';
import { FQN } from './namespace.ts';

/** The socket of the desk's screen as its front end sees it: types only. */
export type DeskScreenContract = WsContract<
  WsMessages<DeskScreenType, { 'desk.watch': { input: undefined; output: number } }>,
  { 'rentals.started': RentalStarted; 'bikes.changed': BikeChanged }
>;

/** The socket of the desk's screen, for the server: what it takes and what it pushes. */
@WsApi<DeskScreenContract>({
  types: DeskScreenTypeItems,
  sends: {
    'rentals.started': 'velo.rentals.RentalStarted',
    'bikes.changed': 'velo.rentals.BikeChanged',
  },
})
@Fqn(FQN)
export class DeskScreenApi {
  /** Starts the pushes to this screen; answers how many rentals there are so far. */
  @OnMessage('desk.watch')
  @NoInput()
  @Output('leyyo.core.Integer')
  watch(_input: undefined, ctx: HandlerContext): Promise<number> {
    return messageContract(ctx);
  }
}
`;

const DESK_SCREEN_SOCKET = `import { Fqn, Inject, type HandlerContext } from '@leyyo/core';
import { Authenticate, HasPermission, LoadPermissions, Resource } from '@leyyo/security';
import { OnAuthenticate, WS_CONNECTION, WsController } from '@leyyo/websocket';
import { DeskScreenApi } from './desk-screen.api.ts';
import { FQN } from './namespace.ts';
import { RentalService } from './rental.service.ts';

/** The room of the screens that watch the shop. */
export const DESK_ROOM = 'desk';

/** Serves \`DeskScreenApi\`: only the desk (\`rental:see-all\`) watches the shop. */
@WsController()
@Fqn(FQN)
@Resource('rental')
@Authenticate()
@LoadPermissions()
export class DeskScreenSocket extends DeskScreenApi {
  @Inject(RentalService)
  accessor rentals!: RentalService;

  /** The \`auth\` message: the token is checked here, once for the connection. */
  @OnAuthenticate()
  authenticated(): void {}

  @HasPermission('see-all')
  override async watch(_input: undefined, ctx: HandlerContext): Promise<number> {
    ctx.get(WS_CONNECTION).join(DESK_ROOM);
    const { total } = await this.rentals.list(undefined, 1, 0);
    return total;
  }
}
`;

const DESK_SCREEN_LISTENER = `import { Fqn, Input } from '@leyyo/core';
import { Listener, OnEvent } from '@leyyo/broker';
import { Public } from '@leyyo/security';
import { wsServer } from '@leyyo/websocket';
import type { BikeRented } from './bike-rented.dto.ts';
import type { BikeUpdated } from './bike-updated.dto.ts';
import { DESK_ROOM } from './desk-screen.socket.ts';
import { FQN } from './namespace.ts';

/**
 * Pushes what happens in the shop to the desk's screens. A broadcast: every pod hears every event
 * and tells the screens connected to it, in the group \`<service>.desk-screen.<pod>\`.
 */
@Listener({ purpose: 'desk-screen', isBroadcast: true })
@Fqn(FQN)
@Public()
export class DeskScreenListener {
  /** A bike went out: the screen adds the rental. */
  @OnEvent('rentals.bike-rented')
  @Input('velo.rentals.BikeRented')
  async bikeRented(data: BikeRented): Promise<void> {
    await wsServer.toRoom(DESK_ROOM, 'rentals.started', {
      rentalId: data.rentalId,
      bikeId: data.bikeId,
    });
  }

  /** A bike was written (back from the workshop, a new brand): the screen reads it again. */
  @OnEvent('velo.rentals.bike.record-updated')
  @Input('velo.rentals.BikeUpdated')
  async bikeUpdated(data: BikeUpdated): Promise<void> {
    await wsServer.toRoom(DESK_ROOM, 'bikes.changed', { id: data.id, revision: data.revision });
  }
}
`;

const APP_SETUP_SOCKET = `import { config, Fqn, Injectable, OnBootstrap } from '@leyyo/core';
import { NodeHttpProvider } from '@leyyo/server-node';
import { WsLibProvider } from '@leyyo/websocket-ws';
import { PrjConfig } from './config/prj.config.ts';
import { FQN } from './namespace.ts';

/** Attaches the HTTP server once the config is loaded, on the port of \`PrjConfig\`. */
@Injectable()
@Fqn(FQN)
export class AppSetup {
  /** Attaches the HTTP server, and the sockets on its port. */
  @OnBootstrap()
  attach(): void {
    NodeHttpProvider.create()
      .http({ port: config.get(PrjConfig).port })
      .attach();
    WsLibProvider.create().ws({ path: '/ws' }).attach();
  }
}
`;

const SCREEN_CLIENT = `// The desk's screen, cut down to its socket. The tests open it with \`openScreen\`; on a developer
// machine \`node test/screen.ts <token>\` signs in, starts watching and prints every push.
import type { WsDownFrame } from '@leyyo/websocket-types';
import type { DeskScreenContract } from '../src/desk-screen.api.ts';

/** A frame the server sends: an answer, an error or a push. */
export type Frame = WsDownFrame<DeskScreenContract>;

/** An open socket of the screen. */
export interface Screen {
  /** Sends a message and waits for its answer: its data, or an \`error\` frame. */
  ask(type: string, data?: unknown): Promise<Frame>;
  /** What the server pushed so far, oldest first. */
  readonly pushed: Frame[];
  /** Waits until \`count\` pushes came, at most two seconds. */
  until(count: number): Promise<void>;
  close(): void;
}

/** Opens the socket of the screen at \`url\`; \`onPush\` sees every push as it comes. */
export async function openScreen(url: string, onPush?: (frame: Frame) => void): Promise<Screen> {
  const socket = new WebSocket(url);
  const waiting = new Map<string, (frame: Frame) => void>();
  const pushed: Frame[] = [];
  let next = 0;
  socket.addEventListener('message', (event) => {
    const frame = JSON.parse(String(event.data)) as Frame;
    if ('replyTo' in frame && frame.replyTo !== undefined) {
      waiting.get(frame.replyTo)?.(frame);
    } else {
      pushed.push(frame);
      onPush?.(frame);
    }
  });
  await new Promise((resolve) => socket.addEventListener('open', resolve, { once: true }));
  return {
    pushed,
    ask: (type, data) => {
      const id = String(++next);
      return new Promise((resolve) => {
        waiting.set(id, resolve);
        socket.send(JSON.stringify({ type, id, data }));
      });
    },
    until: async (count) => {
      for (let i = 0; i < 200 && pushed.length < count; i++) {
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
    },
    close: () => socket.close(),
  };
}

/** A frame as the screen's log shows it: the data, or the name and status of an error. */
function textOf(frame: Frame): string {
  if (frame.type === 'error') {
    const { name, status } = frame.data as { name: string; status: number };
    return \`\${name} \${status}\`;
  }
  return JSON.stringify(frame.data);
}

if (import.meta.main) {
  const screen = await openScreen('ws://localhost:3000/ws', (frame) => {
    console.log('pushed', frame.type, textOf(frame));
  });
  const token = process.argv[2] ?? '';
  console.log('auth', textOf(await screen.ask('auth', { authorization: \`Bearer \${token}\` })));
  const watching = await screen.ask('desk.watch');
  console.log('desk.watch', textOf(watching));
  if (watching.type === 'error') {
    screen.close(); // nothing to watch: the process ends
  }
}
`;

const LIVE_TEST = `import { strict as assert } from 'node:assert';
import type { AddressInfo } from 'node:net';
import { describe, test } from 'vitest';
import { brokers } from '@leyyo/broker';
import { BrokerMemory } from '@leyyo/broker/testing';
import { MemoryRecordStore } from '@leyyo/record/testing';
import '@leyyo/graphql-http';
import { NodeHttpProvider } from '@leyyo/server-node';
import { SQL_SQLITE_CONFIG, SqlSqlite } from '@leyyo/sql-sqlite';
import '@leyyo/sql-migrate';
import { testKit } from '@leyyo/test';
import { vitestKit } from '@leyyo/test/vitest';
import { WsLibProvider } from '@leyyo/websocket-ws';
import { BikeController } from '../src/bike.controller.ts';
import '../src/bike.resolver.ts';
import '../src/brand.repo.ts';
import '../src/desk-screen.listener.ts';
import '../src/desk-screen.socket.ts';
import '../src/rental.resolver.ts';
import { RentalsController } from '../src/rentals.controller.ts';
import { openScreen } from './screen.ts';
import { as, attachSecurity, SECURITY_CONFIG, tokenOfTest } from './security.ts';

describe('the live screen of the desk', () => {
  // A real server on a free port: a socket needs one, the in-memory server takes no upgrade.
  let http: NodeHttpProvider;
  const app = vitestKit.useTestApp({
    http: false,
    config: {
      SQL_SQLITE_FILE: ':memory:',
      SQL_MIGRATE_ON_START: 'true',
      RENTALS_HOURLY_EUR: '10',
      ...SECURITY_CONFIG,
    },
    setup: () => {
      http = NodeHttpProvider.create().http({ port: 0, host: '127.0.0.1' }).attach();
      WsLibProvider.create().ws({ path: '/ws' }).attach();
      SqlSqlite.create().configure(SQL_SQLITE_CONFIG).attach();
      MemoryRecordStore.create().attach();
      BrokerMemory.create().configure({}).attach();
      attachSecurity();
    },
  });
  const bus = (): BrokerMemory => brokers.get() as BrokerMemory;
  const address = (scheme: string, path: string): string =>
    \`\${scheme}://127.0.0.1:\${(http.native.address() as AddressInfo).port}\${path}\`;

  /** Asks GraphQL over HTTP, as the person or without a token. */
  const graphql = async (query: string, person?: 'desk'): Promise<unknown> => {
    const auth =
      person === undefined ? {} : { authorization: \`Bearer \${await tokenOfTest(person)}\` };
    const reply = await fetch(address('http', '/graphql'), {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...auth },
      body: JSON.stringify({ query }),
    });
    return reply.json();
  };

  test('a rental reaches the screen of the desk', async () => {
    const screen = await openScreen(address('ws', '/ws'));
    const token = await tokenOfTest('desk');
    assert.equal((await screen.ask('auth', { authorization: \`Bearer \${token}\` })).data, true);
    assert.equal((await screen.ask('desk.watch')).data, 0);

    const bike = { id: 'b-17', model: 'Trail Blazer 29', kind: 'e-bike' };
    testKit.assertSuccess(await app().call(BikeController, 'create', bike, await as('desk')));
    const rental = { bikeId: 'b-17', hours: 2 };
    testKit.assertSuccess(await app().call(RentalsController, 'rent', rental, await as('ada')));
    await bus().drain();
    await screen.until(1);
    assert.deepEqual(screen.pushed, [
      { type: 'rentals.started', data: { rentalId: 1, bikeId: 'b-17' } },
    ]);
    screen.close();
  });

  test('a rider may sign in, but not watch the shop', async () => {
    const screen = await openScreen(address('ws', '/ws'));
    const token = await tokenOfTest('ada');
    assert.equal((await screen.ask('auth', { authorization: \`Bearer \${token}\` })).data, true);
    const refused = await screen.ask('desk.watch');
    assert.equal(refused.type, 'error');
    assert.equal((refused.data as { name: string }).name, 'leyyo.core.ForbiddenError');
    screen.close();
  });

  test('GraphQL gives the desk the rentals, and everyone the bikes', async () => {
    const query = '{ rentals { items { id bikeId } } bikes { items { id model } } }';
    assert.deepEqual(await graphql(query, 'desk'), {
      data: {
        rentals: { items: [{ id: 1, bikeId: 'b-17' }] },
        bikes: { items: [{ id: 'b-17', model: 'Trail Blazer 29' }] },
      },
    });
    const anonymous = (await graphql(query)) as {
      data: unknown;
      errors: { extensions: { name: string } }[];
    };
    assert.deepEqual(anonymous.data, {
      rentals: null,
      bikes: { items: [{ id: 'b-17', model: 'Trail Blazer 29' }] },
    });
    assert.equal(anonymous.errors[0]?.extensions.name, 'leyyo.core.UnauthorizedError');
  });
});
`;

/** Vitest's start time and duration change on every run; the page leaves them out. */
const NO_TIMES = 'grep -v -E "Start at|Duration"';

// ---------------------------------------------------------------------------------------------
// The steps.

interface Step {
  readonly example: Omit<CliExample, 'commands'>;
  readonly calls: readonly Call[];
}

const STEPS: readonly Step[] = [
  {
    example: {
      id: 'tl-graphql',
      title: 'Rentals and bikes over GraphQL',
      intro: '',
      cwd: 'my-api',
      prepare: [
        INSTALL('@leyyo/graphql @leyyo/graphql-http @leyyo/entity-graphql'),
        write('.answer.cjs', ANSWER_PRINTER),
        write('src/bike.resolver.ts', BIKE_RESOLVER),
        write('src/rental.resolver.ts', RENTAL_RESOLVER),
        MAIN_GRAPHQL,
        write('desk-screen.graphql', DESK_SCREEN_QUERY),
        ...START_DEV,
      ],
      files: ['src/bike.resolver.ts', 'src/rental.resolver.ts', 'desk-screen.graphql'],
      cleanup: [STOP_DEV],
    },
    calls: [
      tokens('desk', 'ada'),
      screenQuery('desk'),
      screenQuery(),
      call(
        '/graphql',
        '{"query":"mutation { patchBike(id: \\"b-30\\", revision: 1, isInRepair: true) { id } }"}',
        { as: 'ada' },
      ),
    ],
  },
  {
    example: {
      id: 'tl-socket',
      title: 'A socket that pushes what happens',
      intro: '',
      cwd: 'my-api',
      prepare: [
        INSTALL('@leyyo/websocket @leyyo/websocket-ws @leyyo/websocket-types'),
        write('.devlines.cjs', DEV_LINES_PRINTER),
        write('src/desk-screen.dto.ts', DESK_SCREEN_DTO),
        write('src/desk-screen-type.ts', DESK_SCREEN_TYPE),
        write('src/desk-screen.api.ts', DESK_SCREEN_API),
        write('src/desk-screen.socket.ts', DESK_SCREEN_SOCKET),
        write('src/desk-screen.listener.ts', DESK_SCREEN_LISTENER),
        write('src/app-setup.service.ts', APP_SETUP_SOCKET),
        MAIN_SOCKET,
        write('test/screen.ts', SCREEN_CLIENT),
        RESET_SCREEN_GROUPS,
        ...START_DEV,
        SCREEN_GROUP_JOINED,
      ],
      files: [
        'src/desk-screen.dto.ts',
        'src/desk-screen-type.ts',
        'src/desk-screen.api.ts',
        'src/desk-screen.socket.ts',
        'src/desk-screen.listener.ts',
        'src/app-setup.service.ts',
        'test/screen.ts',
      ],
    },
    calls: [{ shown: 'npm run dev', run: "node .devlines.cjs '^leyyo\\.websocket'" }],
  },
  {
    example: {
      id: 'tl-push',
      title: 'The screen sees the shop',
      intro: '',
      cwd: 'my-api',
      cleanup: [KAFKA_COMMITTED, STOP_DEV, 'rm -f screen.log .answer.cjs .devlines.cjs'],
    },
    calls: [
      {
        shown: `node test/screen.ts ${shownToken('desk')} > screen.log &`,
        run: `node test/screen.ts ${runToken('desk')} > screen.log 2>&1 & echo $! > screen.pid; for i in $(seq 1 40); do grep -q '^desk.watch' screen.log && break; sleep 0.25; done`,
      },
      {
        shown: `node test/screen.ts ${shownToken('ada')}`,
        run: `node test/screen.ts ${runToken('ada')}`,
      },
      call('/bikes', '{"id":"b-94","model":"Commuter 4","kind":"city"}', {
        as: 'desk',
        isQuiet: true,
      }),
      call('/rentals', '{"bikeId":"b-94","hours":2}', { as: 'ada' }),
      call('/bikes/b-21?revision=3', '{"isInRepair":false}', {
        as: 'desk',
        method: 'PATCH',
        isQuiet: true,
      }),
      {
        shown: 'cat screen.log',
        run: "for i in $(seq 1 80); do [ $(grep -c '^pushed' screen.log) -ge 2 ] && break; sleep 0.25; done; cat screen.log",
      },
      call('/graphql', '{"query":"{ bike(id: \\"b-21\\") { model isInRepair brand { name } } }"}'),
    ],
  },
  {
    example: {
      id: 'tl-test',
      title: 'Test both',
      intro: '',
      cwd: 'my-api',
      prepare: [write('test/live.test.ts', LIVE_TEST)],
      files: ['test/live.test.ts'],
      cleanup: ['rm -f .ada.token .desk.token'],
    },
    calls: [
      {
        shown: 'npx vitest run test/live.test.ts --reporter=verbose',
        run: `set -o pipefail; npx vitest run test/live.test.ts --reporter=verbose 2>&1 | ${NO_TIMES}`,
      },
    ],
  },
  {
    example: {
      id: 'tl-green',
      title: 'Everything passes',
      intro: '',
      cwd: 'my-api',
    },
    calls: [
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

/** The packages each step installs, as the reader types it. */
export const TUTORIAL_INSTALLS: Readonly<Record<string, string>> = {
  'tl-graphql': 'npm install @leyyo/graphql @leyyo/graphql-http @leyyo/entity-graphql',
  'tl-socket': 'npm install @leyyo/websocket @leyyo/websocket-ws @leyyo/websocket-types',
};
