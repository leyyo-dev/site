/**
 * The WebSocket page (`/websocket/`): `@leyyo/websocket` (the `ws` area, `@WsController`,
 * `@OnMessage`, `@OnConnect`, `@OnAuthenticate`, `@OnDisconnect`, `wsServer`, `WsServerHost`) and
 * its providers `@leyyo/websocket-ws` and `@leyyo/websocket-socketio`, with the relay of
 * `@leyyo/websocket-pubsub`. The examples run as they are shown, one process each
 * (`npm run examples:generate websocket`, `isolate`): a real server of `@leyyo/server-node` on a
 * port the system picks, the ws provider and the ws library's own client, the memory pub/sub of
 * `@leyyo/pubsub/testing` for the relay. Their outputs go into `websocket.generated.json`; ports,
 * connection ids and correlation ids the server made are left out of them. The Socket.IO examples
 * are code only: their client is not a dependency of the packages.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const WEBSOCKET_SECTIONS: readonly PiiSink[] = [
  {
    id: 'first-socket',
    level: 'build',
    principles: ['single-source'],
    label: 'Messages and their handlers',
    summary:
      'A class marked `@WsController()` takes WebSocket messages; each `@OnMessage(type)` method is the handler of one message type, a dotted kebab-case name (`bikes.one`) that one handler of the process owns (`leyyo.websocket.duplicate-message` at mount otherwise). A handler is compiled once with `compileHandler` of `@leyyo/core`, as an HTTP route is: `@Input` casts and validates the data, `@Output` shapes the answer, the middleware of the `ws` context and the duration limits apply, and what it returns is the answer. The server runs on the port of the HTTP server, through the HTTP upgrade: attach an HTTP server provider of `@leyyo/server` and one provider of the `ws` area, `WsLibProvider` of `@leyyo/websocket-ws` (plain WebSocket frames) or `SocketIoProvider` of `@leyyo/websocket-socketio`; the socket is at `.ws({ path })` (`/ws`) below the context path, here `/rentals/ws`. With the ws provider a message is a JSON text frame `{ type, id, data }`; an answer carries `replyTo` (the `id`), an error is a frame of type `error` whose `data` is the error answer of every Leyyo transport, `{ name, message, params, status, time, correlation }`, named by the FQN of its class. A frame has no status of its own, so the status travels as `status` in the answer (since `@leyyo/core` 2.0.104); the error’s own `$` params, `$status` among them, never leave the service, and a client tells errors apart by `name`. A type no handler takes is answered with `MessageNotFoundError` (404), a frame that is not JSON of that shape with `InvalidMessageError` (400); neither closes the connection. A message without `id` asks for no answer, and its error comes as an `error` frame without `replyTo`. `error`, `ping`, `pong` and `auth` belong to the server: a client checks the connection itself with `ping`: with an `id` it is answered as asked (a `ping` frame with `replyTo` and the same data), without one with a `pong` message carrying the data, never through a handler or a metric.',
    examples: [
      {
        id: 'websocket-first-socket',
        title: 'The battery of a bike, live in the app',
        intro:
          'The rider’s app polled `GET /bikes/:id` every few seconds to show the battery, and the phones paid for it in data and battery of their own. Now the app keeps one socket open and asks over it. A message handler is a method, like a route: `@Input` checks the data and `@Output` shapes the answer. Why the same pipeline as a route: a handler is compiled once with `compileHandler` of the core, so validation, middleware, security and duration limits written for HTTP run unchanged on each message, and the error comes back with the same `name` an HTTP answer would carry. In an app `HttpServerHost` and `WsServerHost` mount and listen when it starts (hidden here). `connect` is a small client of the ws library (hidden): `ask` sends a message and waits for its answer, `pushed` keeps what the server sends unasked.',
        kind: 'run',
        logs: false,
        code: `// src/bikes/bike.socket.ts
import { Field, Input, NotFoundError, Output } from '@leyyo/core';
import { httpServer } from '@leyyo/server';
import { NodeHttpProvider } from '@leyyo/server-node';
import { OnMessage, WsController, wsServer } from '@leyyo/websocket';
import { WebSocket, WsLibProvider } from '@leyyo/websocket-ws';

class BikeId {
  @Field('leyyo.core.PlainText')
  bikeId!: string;
}
class Bike {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.Integer')
  batteryPercent!: number;
}

@WsController()
class BikeSocket {
  @OnMessage('bikes.one')
  @Input(BikeId)
  @Output(Bike)
  one(input: BikeId): Bike {
    if (input.bikeId !== 'b-17') throw new NotFoundError({ entity: 'bike', id: input.bikeId });
    return { id: 'b-17', batteryPercent: 82 };
  }
}

// src/main.ts
const http = NodeHttpProvider.create().http({ port: 0, host: '127.0.0.1', contextPath: 'rentals' }).attach();
WsLibProvider.create().ws({ path: '/ws' }).attach();
httpServer.mount({ controllers: [] }); // hide
wsServer.mount({ controllers: [BikeSocket] }); // hide
const { port } = await http.listen(); // hide
out('types', wsServer.types);

// hide-start
interface Frame {
  type: string;
  replyTo?: string;
  data?: any;
  position?: string;
}
const connect = async (url: string, options?: { headers?: Record<string, string> }) => {
  const socket = new WebSocket(url, options);
  const waiting = new Map<string, (frame: Frame) => void>();
  const pushed: Frame[] = [];
  let next = 0;
  const closed = new Promise<string>((resolve) => socket.on('close', (code, reason) => resolve(\`\${code} \${String(reason)}\`.trim())));
  socket.on('message', (raw) => {
    const frame = JSON.parse(String(raw)) as Frame;
    if (frame.replyTo !== undefined && waiting.has(frame.replyTo)) {
      waiting.get(frame.replyTo)?.(frame);
      waiting.delete(frame.replyTo);
      return;
    }
    pushed.push(frame);
  });
  await new Promise((resolve) => socket.once('open', resolve));
  const ask = (type: string, data?: unknown): Promise<Frame> =>
    new Promise((resolve) => {
      next += 1;
      waiting.set(String(next), resolve);
      socket.send(JSON.stringify({ type, id: String(next), data }));
    });
  const until = async (count: number) => {
    for (let i = 0; i < 400 && pushed.length < count; i++) await new Promise((r) => setTimeout(r, 5));
  };
  return { socket, ask, pushed, until, closed, send: (frame: object) => socket.send(JSON.stringify(frame)), close: () => socket.close() };
};
// hide-end
// app/src/bike.screen.ts: the rider's app
const client = await connect(\`ws://127.0.0.1:\${port}/rentals/ws\`);

const bike = await client.ask('bikes.one', { bikeId: 'b-17' });
out('answer', bike);

// a bike that is not in the fleet: an error frame, told apart by its name
const missing = await client.ask('bikes.one', { bikeId: 'b-99' });
out('missing.data.name', missing.data.name);

// the app checks the connection itself; no handler runs for it
const ping = await client.ask('ping', 'are you there?');
out('ping', ping);

client.close(); // hide
await wsServer.close(); // hide
await httpServer.close(); // hide`,
      },
    ],
    nest: 'A `@WebSocketGateway()` with `@SubscribeMessage` on `@nestjs/platform-ws` or `platform-socket.io`; platform-ws expects `{ event, data }`, an error must be a `WsException` or becomes a generic `Internal server error`, and the answer’s shape is left to the team.',
  },
  {
    id: 'connections',
    level: 'build',
    label: 'Connections, rooms and sending',
    summary:
      '`@OnConnect()` runs when a connection opens, in the connection’s context, so the values it sets (the user) reach every message of it; an error there closes the connection (1008). `@OnDisconnect()` runs when it closed, by either side. Every handler reads its connection from the handler context, `ctx.get(WS_CONNECTION)` (its last parameter), never from the async local storage: a `WsConnection` with `id` (unique in the process), `handshake` (`WsHandshake`: the `path`, `query`, `headers` with lower-case names and `ip` of the upgrade), `rooms`, `isAuthenticated`, `send(type, data)`, `close(code?, reason?)`, `join(room)` and `leave(room)`. `wsServer` sends from anywhere in the process: `send(connectionId, type, data)` to one connection of this pod (`false` when it is not open here), `await broadcast(type, data)` to every connection, `await toRoom(room, type, data)` to a room. Rooms live in the process; with a relay `broadcast` and `toRoom` reach every pod (below). A connection takes sends, broadcasts and room messages only once its `@OnConnect` handlers passed; `join` of a connection that closed is ignored. `wsServer.size` counts the open connections of the process, `wsServer.types` the mounted message types.',
    examples: [
      {
        id: 'websocket-connections',
        title: 'A rider’s room, and a price change for everyone',
        intro:
          'When a rental ends, the receipt should pop up on that rider’s phone and nowhere else; when prices change, every open app should hear it. Each connection joins the room `riders.<id>` when it opens; the rider comes from the query here, from the token in a real service (see “Signing in” below). Why a value set at connect reaches every message: each message runs in a fork of the connection’s context. `connect` is a small client of the ws library (hidden): `ask` sends a message and waits for its answer, `pushed` keeps what the server sends unasked.',
        kind: 'run',
        logs: false,
        code: `// src/riders/rider.socket.ts
import { asl, defineNamespace, NoInput, token, type HandlerContext } from '@leyyo/core';
import { httpServer } from '@leyyo/server';
import { NodeHttpProvider } from '@leyyo/server-node';
import { OnConnect, OnDisconnect, WS_CONNECTION, WsController, wsServer } from '@leyyo/websocket';
import { WebSocket, WsLibProvider } from '@leyyo/websocket-ws';

const FQN = defineNamespace('velo.rentals');

const RIDER = token<string>(FQN.of('Rider'));

@WsController()
class RiderSocket {
  @OnConnect()
  @NoInput()
  connected(_input: undefined, ctx: HandlerContext): void {
    const connection = ctx.get(WS_CONNECTION);
    const rider = connection.handshake.query['rider'] ?? 'anonymous';
    asl.set(RIDER, rider); // reaches every message of the connection
    connection.join(\`riders.\${rider}\`);
  }

  @OnDisconnect()
  disconnected(): void {
    out('left', asl.get(RIDER));
  }
}

// src/main.ts
const http = NodeHttpProvider.create().http({ port: 0, host: '127.0.0.1', contextPath: 'rentals' }).attach();
WsLibProvider.create().ws({ path: '/ws' }).attach();
httpServer.mount({ controllers: [] }); // hide
wsServer.mount({ controllers: [RiderSocket] }); // hide
const { port } = await http.listen(); // hide

// hide-start
interface Frame {
  type: string;
  replyTo?: string;
  data?: any;
  position?: string;
}
const connect = async (url: string, options?: { headers?: Record<string, string> }) => {
  const socket = new WebSocket(url, options);
  const waiting = new Map<string, (frame: Frame) => void>();
  const pushed: Frame[] = [];
  let next = 0;
  const closed = new Promise<string>((resolve) => socket.on('close', (code, reason) => resolve(\`\${code} \${String(reason)}\`.trim())));
  socket.on('message', (raw) => {
    const frame = JSON.parse(String(raw)) as Frame;
    if (frame.replyTo !== undefined && waiting.has(frame.replyTo)) {
      waiting.get(frame.replyTo)?.(frame);
      waiting.delete(frame.replyTo);
      return;
    }
    pushed.push(frame);
  });
  await new Promise((resolve) => socket.once('open', resolve));
  const ask = (type: string, data?: unknown): Promise<Frame> =>
    new Promise((resolve) => {
      next += 1;
      waiting.set(String(next), resolve);
      socket.send(JSON.stringify({ type, id: String(next), data }));
    });
  const until = async (count: number) => {
    for (let i = 0; i < 400 && pushed.length < count; i++) await new Promise((r) => setTimeout(r, 5));
  };
  return { socket, ask, pushed, until, closed, send: (frame: object) => socket.send(JSON.stringify(frame)), close: () => socket.close() };
};
// hide-end
// app/src/riders.ts: two riders' apps
const ada = await connect(\`ws://127.0.0.1:\${port}/rentals/ws?rider=u-42\`);
const cem = await connect(\`ws://127.0.0.1:\${port}/rentals/ws?rider=u-7\`);
await new Promise((r) => setTimeout(r, 30)); // hide
out('open connections', wsServer.size);

await wsServer.toRoom('riders.u-42', 'rentals.rental-ended', { rentalId: 'r-1', costCents: 800 });
await wsServer.broadcast('prices.price-changed', { perHourCents: 450 });
await ada.until(2); // hide
await cem.until(1); // hide
out('ada got', ada.pushed);
out('cem got', cem.pushed);

ada.close();
await new Promise((r) => setTimeout(r, 30)); // hide
cem.close(); // hide
await wsServer.close(); // hide
await httpServer.close(); // hide`,
      },
    ],
    nest: '`handleConnection` and `handleDisconnect` of the gateway; rooms exist only on Socket.IO (`client.join`), so code that uses them does not run on platform-ws, and the user is kept on the socket object or in nestjs-cls by hand.',
  },
  {
    id: 'lazy-controllers',
    level: 'scale',
    principles: ['single-source'],
    label: 'A controller loaded on its first message',
    summary:
      'A class of `@WsController` is imported at start, since its decorators must run for it to be known. A controller whose messages are rare and whose class is heavy (a report builder, an export) need not be in memory on every pod until one of its messages comes. `wsServer.lazy(entry, { types })` declares it by the FQN of its class, found through a unit of `@leyyo/core` (`defineUnit`): its message types are routed to it from the start (a type another controller takes stops the start, `leyyo.websocket.duplicate-message`; a plug of the same type is refused; the types are reported on the hub and listed in `wsServer.types`), and its file is imported on the first message of one of them, once (concurrent messages share the load, logged at `info` as `lazy websocket controller loaded`). Not on the first connection: nearly every connection comes right after the start, so that would load the class on every pod at once. Only messages: `@OnConnect`, `@OnAuthenticate` and `@OnDisconnect` run for every connection and decide at start whether connections are secured, so they stay on eager controllers, and a lazy class with one is `leyyo.websocket.lazy-lifecycle-handler`. The message contract (`@WsApi`) and the security of the handlers are checked when the class loads; with `isAuthRequired`, a connection that has not authenticated is refused (401) before any handler, so it never loads the class. The declaration is the only one: a malformed FQN, an empty `types`, a type that is not dotted kebab-case or is one of the server’s, a second declaration and a call after the mount are refused at once, an FQN that no unit lists stops the start (`leyyo.websocket.lazy-without-unit`), and `@OnMessage` types that differ from the declared ones are `lazy-types-mismatch`. A failed load fails that message like a failing handler, never the connection: it is answered with the hidden `leyyo.core.InternalError` (an `error` frame for a message without `id`), logged (`a lazy websocket controller could not be loaded`) and counted `error` in `websocket_messages_total`; the connection stays open and the next message loads again. The transport library (`ws`, Socket.IO) still loads at start. It rests on `lazyHost` of `@leyyo/core`, as `listeners.lazy` and `scheduler.lazy` do; a unit loads whole.',
    examples: [
      {
        id: 'websocket-lazy-controller',
        title: 'The report builder of the back office, loaded on the first request',
        intro:
          'The back office asks for a report over its socket a few times a day, and building one pulls in a spreadsheet library every pod loaded at every deploy. The controller is now declared by its FQN: `reports.build` is routed from the start, and the file is imported on the first such message.',
        source:
          'websocket-mono workspaces/base/README.md "Lazy controllers"; use case websocket-u177',
        kind: 'code',
        result:
          'at start: `reports.build` is in `wsServer.types` and nothing of the report is imported. The first `reports.build` message imports report.socket.ts and is answered by it; a later one finds it loaded. A load that fails answers that message with a hidden 500 and leaves the connection open.',
        code: `// src/reports/report.socket.ts: the class takes only messages
import { Fqn, Input, Output } from '@leyyo/core';
import { OnMessage, WsController } from '@leyyo/websocket';

@Fqn('velo.reports.ReportSocket')
@WsController()
export class ReportSocket {
  @OnMessage('reports.build')
  @Input(BuildReport)
  @Output(Report)
  build(input: BuildReport): Promise<Report> { ... }
}

// src/reports/reports.unit.ts: imported at start; it names the file without importing it
import { defineUnit } from '@leyyo/core';
import { wsServer } from '@leyyo/websocket';

export const reportsUnit = defineUnit('velo.reports.ReportsUnit', {
  entries: { 'velo.reports.ReportSocket': () => import('./report.socket.ts') },
});

// the only declaration of the controller: its message types
wsServer.lazy('velo.reports.ReportSocket', { types: ['reports.build'] });`,
      },
    ],
    nest: 'A `@WebSocketGateway` lives in a module imported at start; `LazyModuleLoader` can load a module later, but a gateway of a lazily loaded module is never bound to the server.',
  },
  {
    id: 'socket-io',
    level: 'build',
    label: 'The same handlers on Socket.IO',
    summary:
      "Switching the library is one line of setup: `SocketIoProvider.create().socketIo({ ... }).ws({ path: '/ws' }).attach()` serves the same controllers, rooms, sends and errors. On Socket.IO an event is a message: its name is the type, its first argument the data, its acknowledgement the answer, `{ data }` or `{ error: { name, message, params, status, ... } }`, the same error answer as on ws (with `language` when the answer names one). The websocket transport alone is served unless the setup asks for long polling too (since 2.0.24), for clients behind a proxy that cuts WebSocket upgrades: `.socketIo({ transports: ['polling', 'websocket'] })`. The plain requests of the ws path and below come through the HTTP server provider (`addRawPath` of `@leyyo/server`, on its providers on `node:http`), behind what an upgrade passes: the origin check (`allowedOrigins`, else the same origin) on every request, also one that carries the session id of an open connection (403 when refused; a browser of an allowed origin gets the CORS headers and its preflight answered, and Socket.IO’s `cors` stays unused); the security of the `@OnConnect` handlers on the request that opens the connection, a refusal being its HTTP answer (401 with its challenge), while the polls, the posts and the upgrade to websocket of an open connection carry its session id and are not authorized again; and the limits, a body past `maxPayloadBytes` answered 413 and the messages no poll has taken yet counted against `maxBufferedBytes` (a client that stopped polling is disconnected). It is opt-in for a reason: the requests of one polling connection must reach the same pod, so several pods need sticky sessions at the load balancer, which the websocket transport does not. On an HTTP server that hands no raw requests on (a function platform) the setup fails at start with `leyyo.websocket.socket-io.polling-unsupported`, and a transport other than `polling` and `websocket` with `leyyo.websocket.socket-io.invalid-transports`. Socket.IO clients see no close codes, only that the connection closed. The library’s own options go to `.socketIo(...)` (`SocketIoOptions`, Socket.IO’s `ServerOptions`) and the ws library’s to `.wsLib(...)` (`WsLibOptions`, its `ServerOptions`), since `.ws(...)` is the area’s method with one type for both providers. Options Leyyo owns are overridden with a warning at start: Socket.IO’s `path`, `maxHttpBufferSize`, `cors`, `pingInterval`, `allowRequest`, `serveClient`; ws’s `server`, `port`, `host`, `noServer`, `path`, `maxPayload`, `clientTracking`. Each package re-exports its library (`Server` and `Socket` of Socket.IO; `WebSocket` and `WebSocketServer` of ws), so an application never installs its own copy. Function platforms (AWS, Azure, GCP) and the memory HTTP provider cannot upgrade: a `ws` provider on them fails at mount (`leyyo.http.upgrade-unsupported`), and without an HTTP server at all with `leyyo.websocket.no-http-server`.",
    examples: [
      {
        id: 'websocket-socket-io',
        title: 'main.ts on Socket.IO, and a browser client',
        intro:
          'The web team already used socket.io-client and its acknowledgements, and did not want to change it. Only `main.ts` changes: the controllers stay as they are. The browser uses socket.io-client with the websocket transport.',
        kind: 'code',
        code: `// src/main.ts
import { lifecycle } from '@leyyo/core';
import { FastifyProvider } from '@leyyo/server-fastify';
import { SocketIoProvider } from '@leyyo/websocket-socketio';
import './bikes/bike.socket.ts';

FastifyProvider.create().fastify({}).http({ port: 8040, contextPath: 'rentals' }).attach();
SocketIoProvider.create().socketIo({ pingTimeout: 20_000 }).ws({ path: '/ws' }).attach();
await lifecycle.start();

// web/src/bike-card.ts: the browser
import { io } from 'socket.io-client';
const socket = io('https://api.velo.example', { path: '/rentals/ws', transports: ['websocket'] });
const answer = await socket.emitWithAck('bikes.one', { bikeId: 'b-17' });
// { data: { id: 'b-17', batteryPercent: 82 } }
// or { error: { name: 'leyyo.core.NotFoundError', message: '...', params: { ... } } }
socket.on('prices.price-changed', (data) => render(data));`,
        result:
          'The socket is at /rentals/ws on port 8040; Socket.IO’s own path option, if given, is overridden with a warning.',
      },
      {
        id: 'websocket-socket-io-polling',
        title: 'Long polling for the riders behind a hotel proxy',
        intro:
          'Riders on some hotel networks never got a live battery: the proxy there cuts WebSocket upgrades. Long polling is asked for in the setup; the polling requests pass the same origin check, the same `@OnConnect` security and the same limits as the upgrade. With several pods the load balancer keeps one connection on one pod (sticky sessions).',
        kind: 'code',
        code: `// src/main.ts
import { lifecycle } from '@leyyo/core';
import { NodeHttpProvider } from '@leyyo/server-node';
import { SocketIoProvider } from '@leyyo/websocket-socketio';
import './bikes/bike.socket.ts';

NodeHttpProvider.create().http({ port: 8040, contextPath: 'rentals' }).attach();
SocketIoProvider.create()
  .socketIo({ transports: ['polling', 'websocket'] })
  .ws({ path: '/ws', allowedOrigins: ['https://app.velo.example'] })
  .attach();
await lifecycle.start();

// web/src/bike-card.ts: the browser starts on polling and upgrades when the proxy lets it
import { io } from 'socket.io-client';
const socket = io('https://api.velo.example', { path: '/rentals/ws', transports: ['polling', 'websocket'] });`,
        result:
          'The polling requests (/rentals/ws/?EIO=4&transport=polling) are answered by Socket.IO through the HTTP server; another origin gets 403, a body past maxPayloadBytes 413.',
      },
    ],
    nest: 'The adapter is swappable (`WsAdapter`, `IoAdapter`), but the message shape is not: acknowledgements and rooms exist only on Socket.IO.',
  },
  {
    id: 'contract',
    level: 'build',
    principles: ['single-source', 'fail-fast'],
    label: 'One message contract for the server and the front ends',
    summary:
      'The mobile team ships a screen that sends `rentals.end` with `{ id }`, while the server has taken `{ rentalId }` since last week, and nobody finds out until a rider cannot stop the clock. `@WsApi` of `@leyyo/websocket` (since 2.0.21) shares the plain `@OnMessage` handlers of a service with its front ends the way `@HttpApi` of `@leyyo/common-http` shares its routes, in three places.\n\n**The types package.** The service’s types package, the one its front ends already load, declares the messages as types only, since a front end never runs Leyyo code: the literal of the message types (`RentalSocketTypeItems`), `WsMessages<RentalSocketType, { ... }>`, a map from each type to its `input` and `output` (it refuses a type of the literal without its spec and a spec the literal does not list), and the map of what the server sends unasked, joined as `WsContract<Messages, Sends>`; these generic types come from `@leyyo/websocket-types` (2.0.1 and later, types only).\n\n**The backend contract.** The backend’s contract is a class with `@WsApi<RentalSocketContract>({ types, sends })`: its methods are `@OnMessage` with `@Input` and `@Output` and the DTOs that implement the interfaces of the types package, and their body is `messageContract(input)`, which only throws `leyyo.websocket.not-implemented` if it ever runs (it takes the arguments so the linter counts them as used). The type parameter checks `types` and `sends` against the types package when the code compiles: `sends` must name every type the contract sends, with the DTO of its data, and no other; `types` is the runtime list of the literal, since a decorator cannot read a TypeScript type, and is what the start compares the methods with. The `@WsController` extends the contract and overrides every method; it inherits their `@OnMessage`, `@Input` and `@Output`, so it writes none of them again.\n\n**The start check.** Why the server checks it at start and not at the first message: a socket has no route table a client could read to find a missing message, so `wsServer.mount` refuses a controller that does not serve its contract as declared: a method not overridden (`leyyo.websocket.contract-method`), an override with its own `@OnMessage` of another type (`contract-type`) or another `@Input` or `@Output` (`contract-io`), contract methods that are not the types of the literal (`contract-types`, with `missing` and `extra`), and a type of `types` or `sends` that is not dotted kebab-case, is reserved or comes twice (`leyyo.websocket.invalid-type`, where the decorator is written). A controller without a contract is not checked, and a contract controller may take more types of its own.\n\n**The front end.** A front end loads only the types package and `@leyyo/websocket-types` and implements `WsContractSocket<RentalSocketContract>` once on its own client (`send(type, input)` settles with the answer’s type, `on(type, listener)` gets the data of a message sent unasked), with the frame types `WsRequestFrame`, `WsReplyFrame`, `WsErrorFrame` (its `WsErrorData`: `name`, `message`, `params`, told apart by `name`), `WsSentFrame`, `WsUpFrame` and `WsDownFrame`, and the helpers `WsMessageType`, `WsInput`, `WsOutput`, `WsInputArgs`, `WsSentType`, `WsSent`, `WsMessageSpec` and `WsMessageMap`. The same contract works on plain WebSocket and on Socket.IO, and the AsyncAPI document of `@leyyo/doc-asyncapi` writes its `sends` as `send` operations. `@WsApi` covers a service’s own handlers; the `http`, `subscribe` and `unsubscribe` messages of Live have their own types in `@leyyo/websocket-types` (`LiveHttpRequest`, ...).',
    examples: [
      {
        id: 'websocket-contract',
        title: 'Ending a rental from the app, with one contract for both sides',
        intro:
          'The mobile team shipped a screen that sent `rentals.end` with `{ id }`, while the server had taken `{ rentalId }` for a week, and riders couldn’t stop the clock. Now the service declares its socket once, in three places: the types package the app already loads (types only), the backend’s contract class, and the controller that extends it. A renamed field is a compile error on both sides. `app` is a small client of the ws library (hidden).',
        kind: 'run',
        logs: false,
        code: `// packages/rentals-types/src/rental-socket.contract.ts
import { Field, Input, Output } from '@leyyo/core';
import { httpServer } from '@leyyo/server';
import { NodeHttpProvider } from '@leyyo/server-node';
import { messageContract, OnMessage, WsApi, WsController, wsServer } from '@leyyo/websocket';
import type { WsContract, WsMessages } from '@leyyo/websocket-types';
import { WebSocket, WsLibProvider } from '@leyyo/websocket-ws';

// leyyo-define:literal
const ITEMS = ['rentals.one', 'rentals.end'] as const;
type RentalSocketType = (typeof ITEMS)[number];
const RentalSocketTypeItems: readonly [RentalSocketType, ...RentalSocketType[]] = ITEMS;

interface RentalRef { rentalId: string }
interface Rental { id: string; status: string; priceCents: number }
interface RentalChanged { id: string; revision: number }

type RentalSocketContract = WsContract<
  WsMessages<RentalSocketType, {
    'rentals.one': { input: RentalRef; output: Rental };
    'rentals.end': { input: RentalRef; output: Rental };
  }>,
  { 'rentals.changed': RentalChanged } // what the server sends unasked
>;

// packages/rentals-contracts/src/rental-socket.api.ts: backends only; the DTOs implement the interfaces above
class RentalRefDto implements RentalRef {
  @Field('leyyo.core.PlainText')
  rentalId!: string;
}
class RentalDto implements Rental {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  status!: string;

  @Field('leyyo.core.Integer')
  priceCents!: number;
}
class RentalChangedDto implements RentalChanged {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.Integer')
  revision!: number;
}

@WsApi<RentalSocketContract>({ types: RentalSocketTypeItems, sends: { 'rentals.changed': RentalChangedDto } })
class RentalSocketApi {
  @OnMessage('rentals.one')
  @Input(RentalRefDto)
  @Output(RentalDto)
  one(input: RentalRefDto): Promise<RentalDto> {
    return messageContract(input); // the controller gives the body
  }

  @OnMessage('rentals.end')
  @Input(RentalRefDto)
  @Output(RentalDto)
  end(input: RentalRefDto): Promise<RentalDto> {
    return messageContract(input);
  }
}

// src/rentals/rental.socket.ts: the types, inputs and outputs come from the contract
@WsController()
class RentalSocket extends RentalSocketApi {
  override async one(input: RentalRefDto): Promise<RentalDto> {
    return { id: input.rentalId, status: 'active', priceCents: 0 };
  }

  override async end(input: RentalRefDto): Promise<RentalDto> {
    return { id: input.rentalId, status: 'ended', priceCents: 1250 }; // 25 minutes
  }
}

// src/main.ts
const http = NodeHttpProvider.create().http({ port: 0, host: '127.0.0.1', contextPath: 'rentals' }).attach();
WsLibProvider.create().ws({ path: '/ws' }).attach();
httpServer.mount({ controllers: [] }); // hide
wsServer.mount({ controllers: [RentalSocket] }); // checks RentalSocket against its contract
const { port } = await http.listen(); // hide

// hide-start
const connect = async (url: string) => {
  const socket = new WebSocket(url);
  const waiting = new Map<string, (frame: unknown) => void>();
  let next = 0;
  socket.on('message', (raw) => {
    const frame = JSON.parse(String(raw)) as { replyTo?: string };
    if (frame.replyTo !== undefined) waiting.get(frame.replyTo)?.(frame);
  });
  await new Promise((resolve) => socket.once('open', resolve));
  const ask = (type: string, data?: unknown): Promise<unknown> =>
    new Promise((resolve) => {
      next += 1;
      waiting.set(String(next), resolve);
      socket.send(JSON.stringify({ type, id: String(next), data }));
    });
  return { ask, close: () => socket.close() };
};
const app = await connect(\`ws://127.0.0.1:\${port}/rentals/ws\`);
// hide-end
// app/src/ride.screen.ts: the rider taps "End ride"
const answer = await app.ask('rentals.end', { rentalId: 'r-1001' });
out('answer', answer);

app.close(); // hide
await wsServer.close(); // hide
await httpServer.close(); // hide`,
      },
      {
        id: 'websocket-contract-start',
        title: 'A new message in the contract, forgotten in the controller',
        intro:
          'A teammate added `rentals.extend` to the contract for the next app release, but not to the controller. The service does not start, instead of answering the first rider who taps “Extend” with an error. Why at the start and not at the first message: a socket has no route table a client could read, so nobody would find the missing message before a rider did.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/rental.socket.ts
import { DeveloperError, Field, Input, Output } from '@leyyo/core';
import { httpServer } from '@leyyo/server';
import { NodeHttpProvider } from '@leyyo/server-node';
import { messageContract, OnMessage, WsApi, WsController, wsServer } from '@leyyo/websocket';
import { WsLibProvider } from '@leyyo/websocket-ws';

// leyyo-define:literal
const ITEMS = ['rentals.end', 'rentals.extend'] as const;
type RentalSocketType = (typeof ITEMS)[number];
const RentalSocketTypeItems: readonly [RentalSocketType, ...RentalSocketType[]] = ITEMS;

class RentalRefDto {
  @Field('leyyo.core.PlainText')
  rentalId!: string;
}
class RentalDto {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  status!: string;
}

@WsApi({ types: RentalSocketTypeItems })
class RentalSocketApi {
  @OnMessage('rentals.end')
  @Input(RentalRefDto)
  @Output(RentalDto)
  end(input: RentalRefDto): Promise<RentalDto> {
    return messageContract(input);
  }

  @OnMessage('rentals.extend') // new in this release
  @Input(RentalRefDto)
  @Output(RentalDto)
  extend(input: RentalRefDto): Promise<RentalDto> {
    return messageContract(input);
  }
}

@WsController()
class RentalSocket extends RentalSocketApi {
  override async end(input: RentalRefDto): Promise<RentalDto> {
    return { id: input.rentalId, status: 'ended' };
  }
  // extend() was never written
}

NodeHttpProvider.create().http({ port: 0, host: '127.0.0.1', contextPath: 'rentals' }).attach(); // hide
WsLibProvider.create().ws({ path: '/ws' }).attach(); // hide
httpServer.mount({ controllers: [] }); // hide
try {
  wsServer.mount({ controllers: [RentalSocket] }); // WsServerHost does this as the service starts
} catch (e) {
  if (e instanceof DeveloperError) out('the start fails', e.message);
}`,
      },
      {
        id: 'websocket-contract-app',
        title: 'The app’s side: a typed socket from the types package',
        intro:
          'The app loads `@velo/rentals-types` and `@leyyo/websocket-types`, nothing of the server, and types its own client once (here on the browser’s `WebSocket`).',
        kind: 'code',
        code: `// app/rental-socket.ts
import type { RentalSocketContract } from '@velo/rentals-types';
import type { WsContractSocket, WsDownFrame, WsErrorData, WsInputArgs, WsMessageType, WsOutput, WsSent, WsSentType } from '@leyyo/websocket-types';

type Frame = WsDownFrame<RentalSocketContract>;

export class RentalSocketClient implements WsContractSocket<RentalSocketContract> {
  private _next = 0;
  private readonly _waiting = new Map<string, (frame: Frame) => void>();
  private readonly _listeners = new Map<string, Set<(data: unknown) => void>>();

  constructor(private readonly _socket: WebSocket) {
    _socket.addEventListener('message', (event) => {
      const frame = JSON.parse(String(event.data)) as Frame;
      if ('replyTo' in frame && frame.replyTo !== undefined) this._waiting.get(frame.replyTo)?.(frame);
      else this._listeners.get(frame.type)?.forEach((listener) => listener(frame.data));
    });
  }

  send<T extends WsMessageType<RentalSocketContract>>(type: T, ...input: WsInputArgs<RentalSocketContract, T>): Promise<WsOutput<RentalSocketContract, T>> {
    const id = String(++this._next);
    return new Promise((resolve, reject) => {
      this._waiting.set(id, (frame) => {
        this._waiting.delete(id);
        // errors are told apart by their name, never by a code
        if (frame.type === 'error') reject(frame.data as WsErrorData);
        else resolve(frame.data as WsOutput<RentalSocketContract, T>);
      });
      this._socket.send(JSON.stringify({ type, id, data: input[0] }));
    });
  }

  on<T extends WsSentType<RentalSocketContract>>(type: T, listener: (data: WsSent<RentalSocketContract, T>) => void): () => void {
    const listeners = this._listeners.get(type) ?? new Set();
    this._listeners.set(type, listeners);
    const each = (data: unknown): void => listener(data as WsSent<RentalSocketContract, T>);
    listeners.add(each);
    return () => listeners.delete(each);
  }
}

// the ride screen
const socket = new RentalSocketClient(new WebSocket('wss://api.velo.example/rentals/ws'));
const rental = await socket.send('rentals.end', { rentalId: 'r-1001' }); // Rental
socket.on('rentals.changed', (data) => refresh(data.id)); // data: RentalChanged
// socket.send('rentals.end', { id: 'r-1001' }) and socket.send('rentals.stop') do not compile`,
        result:
          '`rental` is typed `Rental` and `data` `RentalChanged`, both from the types package; a renamed type or a changed field on the server breaks the app’s build, not a ride. The types are checked by the tests of websocket-mono (websocket-t153 to websocket-t159).',
      },
    ],
    nest: "`@SubscribeMessage('rentals.end')` names an event in the gateway only; nothing shares the events, their payloads or what the server emits with a client. Teams keep an interface file by hand, or use Socket.IO’s typed `Server<ClientToServerEvents, ServerToClientEvents>`, which types the emitter but not the acknowledgements and ties the types to Socket.IO.",
  },
  {
    id: 'authentication',
    level: 'scale',
    principles: ['secure-by-default', 'least-privilege'],
    label: 'Authentication after the upgrade',
    summary:
      "A browser cannot set headers on a WebSocket, and a token in the URL ends up in access logs, so a client authenticates with its first message after the upgrade, the reserved `auth` message: `{ type: 'auth', id, data: { authorization: 'Bearer ...' } }`. The `@OnAuthenticate()` handlers of the controllers verify it: the application puts its security middleware on one (`@Authenticate()` of `@leyyo/security`), which reads the message’s credentials as `CALL_REQUEST` of `@leyyo/core`. Only the headers of `credentialHeaders` (`['authorization']`) are taken, as texts (`InvalidCredentialsMessageError` otherwise). When every handler passes, the credentials replace those of the connection, `isAuthenticated` turns `true` and the answer is `true`. A message of another shape (a cookie instead of the authorization) is answered with its error, and the connection keeps what it had.\n\n**Messages behind a pending `auth`** (2.0.53). A client may send its next messages right after the `auth`, without waiting for its answer: they wait for it, in order. When the `auth` passes, its answer goes out first and the waiting messages run in arrival order, before any later one; when it is refused or `authTimeoutMs` passes meanwhile, each waiting message is answered with `UnauthenticatedConnectionError` (401) and the connection closes. A message with no `auth` before it is refused at once, as before. One connection may have `maxAuthWaitMessages` (16) messages and `maxAuthWaitBytes` (`maxPayloadBytes`) bytes of their data waiting; one more is answered at once with `AuthWaitFullError` (429, `params.bound`: `messages` or `bytes`) and is not kept. A waiting message counts as running, so `maxAuthWaitMessages` stays below `maxMessagesInFlight`. A connection that closes while messages wait keeps none.\n\n**A refused sign-in.** A handler that refuses (401 for a bad token) is answered with its error, then the connection is closed (`WS_AUTH_CLOSE_CODE`, `authentication rejected`; since 2.0.36, when it kept what it had before), and the client connects again with a good token. Why close: the refused handler ran in the connection’s context and may have left a part of the new identity there, and a context has no way to undo its writes. The handlers run in the connection’s context (values they set reach every later message) and again for every `auth`, so a new token before the old one expires refreshes the connection; `isAuthenticated` tells a refresh from a first sign-in.\n\n**Renewing a token.** A renewal replaces the caller as a whole: the `jwt` scheme of `@leyyo/security-jwt` writes every field of the caller for each verified token and clears those the new token lacks (`caller.clientId`, `caller.sessionId`, `caller.actorId`, `GROUPS` with a groups claim; since security-jwt 2.0.15, see `/iam/#jwt`), because the fields of the first token sit in the connection’s context and a group taken away, a session ended or an impersonation dropped by the renewal would otherwise live as long as the connection.\n\n**Requiring authentication.** Without an `@OnAuthenticate` handler the server takes no `auth` message. `isAuthRequired` (`WS_IS_AUTH_REQUIRED`) answers every other message of a connection that has not authenticated with `UnauthenticatedConnectionError` (401), with or without a handler, so it learns nothing of the types, and sends it nothing (`send` answers `false`, no broadcast or room message); `authTimeoutMs` (`WS_AUTH_TIMEOUT_MS`) closes a connection that has not authenticated in time (`authentication timeout`) with the close code of credentials, `WS_AUTH_CLOSE_CODE` (`authCloseCode` of `.ws(...)`, which wins; since 2.0.20): 1008 (policy violation) by default, so no client of today sees another code, or a code of 3000-4999 the service picks (4401 by custom) so its clients tell a token problem from any other close; any other value fails the setup (`leyyo.websocket.invalid-auth-close-code`). The rider above stays connected meanwhile. Both are off by default; `.ws(...)` wins over the environment, so `0` and `false` there turn off what the environment turned on, and either one without an `@OnAuthenticate` handler fails the mount (`leyyo.websocket.no-authenticate`).\n\n**Expiry and the upgrade.** When the verified claims (`AUTH_CLAIMS`) carry `exp`, the connection is closed then (`WS_AUTH_CLOSE_CODE`, `credentials expired`), unless a later `auth` moved it; this is always on. A message’s own `@Authenticate` still verifies the current credentials, so a token revoked while the connection is open is refused from that message on. `@OnConnect` runs at the upgrade, before any `auth`, with the upgrade request only: leave `@Authenticate` off it, and off `@OnDisconnect`, which runs when the token may have expired. When a security middleware on an `@OnConnect` handler verified the upgrade’s credentials anyway (a service client that can send a header), claims with `exp` close the connection at that time, as after an `auth` (since 2.0.36; before, such a connection outlived its token); it is not marked authenticated by it. **Signing a user out**: `await userSignOut.everywhere(userId)` of `@leyyo/caller` (since `@leyyo/websocket` 2.0.60) ends the user’s sessions, then closes the user’s open connections on every pod through the relay, with `WS_AUTH_CLOSE_CODE` and `signed out`, one that is just opening too. A connection belongs to the `caller.userId` its `@OnConnect` or `@OnAuthenticate` handlers set, as `@Authenticate` does, so nothing has to be joined or kept. `wsServer.disconnectUser(userId)` closes the connections alone, and the client then connects again. With several pods and no relay only the pod that runs the call closes its own.",
    examples: [
      {
        id: 'websocket-authentication',
        title: 'A rider signs in on the socket',
        intro:
          'A browser can’t set an `Authorization` header on a WebSocket upgrade, so the app signs in with its first message instead. With `isAuthRequired` every other message waits for it, a message of the wrong shape is refused without closing, a wrong token is refused and closes the connection, and a connection that never signs in is closed after `authTimeoutMs`. `Token` stands for `@Authenticate()` of `@leyyo/security`: the same check runs on the routes. `connect` is a small client of the ws library (hidden): `ask` sends a message and waits for its answer, `pushed` keeps what the server sends unasked.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/rental.socket.ts
import { AUTH_CLAIMS, CALL_REQUEST, defineCheck, defineNamespace, NoInput, Output, UnauthorizedError, type HandlerContext } from '@leyyo/core';
import { httpServer } from '@leyyo/server';
import { NodeHttpProvider } from '@leyyo/server-node';
import { OnAuthenticate, OnMessage, WS_CONNECTION, WsController, wsServer } from '@leyyo/websocket';
import { WebSocket, WsLibProvider } from '@leyyo/websocket-ws';

const FQN = defineNamespace('velo.rentals');

const tokenDef = defineCheck({
  fqn: FQN.of('Token'),
  contexts: ['ws'],
  failure: UnauthorizedError,
  callback: (ctx: HandlerContext) => {
    const header = ctx.find(CALL_REQUEST)?.headers['authorization'];
    if (header !== 'Bearer rider-u-42') return false;
    ctx.set(AUTH_CLAIMS, { sub: 'u-42' });
    return true;
  },
});
const Token = tokenDef.factory(() => tokenDef.decorate());

@WsController()
class RentalSocket {
  @OnAuthenticate()
  @Token()
  @NoInput()
  authenticated(_input: undefined, ctx: HandlerContext): void {
    const connection = ctx.get(WS_CONNECTION);
    if (!connection.isAuthenticated) connection.join(\`riders.\${String(ctx.get(AUTH_CLAIMS)['sub'])}\`);
  }

  @OnMessage('rentals.mine')
  @NoInput()
  @Output('string[]')
  mine(): string[] {
    return ['r-1', 'r-4'];
  }
}

// src/main.ts
const http = NodeHttpProvider.create().http({ port: 0, host: '127.0.0.1', contextPath: 'rentals' }).attach();
WsLibProvider.create().ws({ path: '/ws', isAuthRequired: true, authTimeoutMs: 300 }).attach();
httpServer.mount({ controllers: [] }); // hide
wsServer.mount({ controllers: [RentalSocket] }); // hide
const { port } = await http.listen(); // hide

// hide-start
interface Frame {
  type: string;
  replyTo?: string;
  data?: any;
  position?: string;
}
const connect = async (url: string, options?: { headers?: Record<string, string> }) => {
  const socket = new WebSocket(url, options);
  const waiting = new Map<string, (frame: Frame) => void>();
  const pushed: Frame[] = [];
  let next = 0;
  const closed = new Promise<string>((resolve) => socket.on('close', (code, reason) => resolve(\`\${code} \${String(reason)}\`.trim())));
  socket.on('message', (raw) => {
    const frame = JSON.parse(String(raw)) as Frame;
    if (frame.replyTo !== undefined && waiting.has(frame.replyTo)) {
      waiting.get(frame.replyTo)?.(frame);
      waiting.delete(frame.replyTo);
      return;
    }
    pushed.push(frame);
  });
  await new Promise((resolve) => socket.once('open', resolve));
  const ask = (type: string, data?: unknown): Promise<Frame> =>
    new Promise((resolve) => {
      next += 1;
      waiting.set(String(next), resolve);
      socket.send(JSON.stringify({ type, id: String(next), data }));
    });
  const until = async (count: number) => {
    for (let i = 0; i < 400 && pushed.length < count; i++) await new Promise((r) => setTimeout(r, 5));
  };
  return { socket, ask, pushed, until, closed, send: (frame: object) => socket.send(JSON.stringify(frame)), close: () => socket.close() };
};
// hide-end
// app/src/sign-in.ts: the rider's app
const rider = await connect(\`ws://127.0.0.1:\${port}/rentals/ws\`);

const early = await rider.ask('rentals.mine');
out('before auth', early.data.name);

const cookie = await rider.ask('auth', { cookie: 'session=1' }); // not the authorization: the connection stays
out('a cookie', cookie.data.name);

const signedIn = await rider.ask('auth', { authorization: 'Bearer rider-u-42' });
out('auth', signedIn.data);

const rentals = await rider.ask('rentals.mine');
out('rentals', rentals.data);

const thief = await connect(\`ws://127.0.0.1:\${port}/rentals/ws\`);
const stolen = await thief.ask('auth', { authorization: 'Bearer stolen' });
out('a wrong token', stolen.data.name);
out('closed', await thief.closed); // connect again with a good token

const silent = await connect(\`ws://127.0.0.1:\${port}/rentals/ws\`);
out('closed', await silent.closed);

rider.close(); // hide
await wsServer.close(); // hide
await httpServer.close(); // hide`,
      },
      {
        id: 'websocket-auth-renewal',
        title: 'Deniz left the fleet team at noon',
        intro:
          'Deniz ran the fleet desk until noon, then moved to billing, and the identity provider took her out of `fleet-admins`. Her dashboard has been open since the morning and renews its token on the socket every few minutes. The next token carries no `groups` claim at all, and the connection must not go on with the groups of the token before it: the renewal clears what the new token lacks, so retiring a bike is refused from the next message on. `sign` stands for the identity provider and `connect` is a small client of the ws library (both hidden).',
        kind: 'run',
        logs: false,
        source:
          'security-mono/workspaces/jwt/README.md (security-t219); security-mono/docs/design.md ("A renewed token")',
        code: `// src/fleet/fleet.socket.ts
import { NoInput, Output } from '@leyyo/core';
import { httpServer } from '@leyyo/server';
import { NodeHttpProvider } from '@leyyo/server-node';
import { Authenticate, HasGroup } from '@leyyo/security';
import { jose, JwtSecurityProvider } from '@leyyo/security-jwt';
import { OnAuthenticate, OnMessage, WsController, wsServer } from '@leyyo/websocket';
import { WebSocket, WsLibProvider } from '@leyyo/websocket-ws';

@WsController()
class FleetSocket {
  @OnAuthenticate()
  @Authenticate() // the first auth message, and every renewal after it
  @NoInput()
  authenticated(): void {}

  // no @Authenticate() here: the message runs with what the connection holds since its last auth
  @OnMessage('bikes.retire')
  @HasGroup('fleet-admins')
  @NoInput()
  @Output('string')
  retire(): string {
    return 'b-17 retired';
  }
}

// src/main.ts: the groups come from the token's groups claim; on a server both settings are
// SECURITY_JWT_SECRET (or the key set of the identity provider) and SECURITY_JWT_GROUPS_CLAIM
const SECRET = 'velo-fleet-secret-of-32-bytes-at-least'; // hide
JwtSecurityProvider.create()
  .jwt({ issuers: ['https://id.velo.example'], audiences: ['fleet'], secret: SECRET, groupsClaim: 'groups' })
  .attach();
const http = NodeHttpProvider.create().http({ port: 0, host: '127.0.0.1', contextPath: 'fleet' }).attach();
WsLibProvider.create().ws({ path: '/ws', isAuthRequired: true }).attach();
httpServer.mount({ controllers: [] }); // hide
wsServer.mount({ controllers: [FleetSocket] }); // hide
const { port } = await http.listen(); // hide

// hide-start
const sign = (claims: jose.JWTPayload) =>
  new jose.SignJWT({ iss: 'https://id.velo.example', aud: 'fleet', ...claims })
    .setProtectedHeader({ alg: 'HS256', typ: 'at+jwt' })
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(new TextEncoder().encode(SECRET));
// hide-end
// hide-start
interface Frame {
  type: string;
  replyTo?: string;
  data?: any;
  position?: string;
}
const connect = async (url: string, options?: { headers?: Record<string, string> }) => {
  const socket = new WebSocket(url, options);
  const waiting = new Map<string, (frame: Frame) => void>();
  const pushed: Frame[] = [];
  let next = 0;
  const closed = new Promise<string>((resolve) => socket.on('close', (code, reason) => resolve(\`\${code} \${String(reason)}\`.trim())));
  socket.on('message', (raw) => {
    const frame = JSON.parse(String(raw)) as Frame;
    if (frame.replyTo !== undefined && waiting.has(frame.replyTo)) {
      waiting.get(frame.replyTo)?.(frame);
      waiting.delete(frame.replyTo);
      return;
    }
    pushed.push(frame);
  });
  await new Promise((resolve) => socket.once('open', resolve));
  const ask = (type: string, data?: unknown): Promise<Frame> =>
    new Promise((resolve) => {
      next += 1;
      waiting.set(String(next), resolve);
      socket.send(JSON.stringify({ type, id: String(next), data }));
    });
  const until = async (count: number) => {
    for (let i = 0; i < 400 && pushed.length < count; i++) await new Promise((r) => setTimeout(r, 5));
  };
  return { socket, ask, pushed, until, closed, send: (frame: object) => socket.send(JSON.stringify(frame)), close: () => socket.close() };
};
// hide-end
// dashboard/src/fleet-socket.ts: Deniz's dashboard, open since the morning
const deniz = await connect(\`ws://127.0.0.1:\${port}/fleet/ws\`);
await deniz.ask('auth', { authorization: \`Bearer \${await sign({ sub: 'deniz', groups: ['fleet-admins'] })}\` });

const morning = await deniz.ask('bikes.retire');
out('morning', morning.data);

// After noon the dashboard renews its token; the new one has no groups claim
const renewed = await deniz.ask('auth', { authorization: \`Bearer \${await sign({ sub: 'deniz' })}\` });
out('renewed', renewed.data);

const afternoon = await deniz.ask('bikes.retire');
out('afternoon', afternoon.data.name);

deniz.close(); // hide
await wsServer.close(); // hide
await httpServer.close(); // hide`,
      },
    ],
    nest: 'Nothing is prescribed: a gateway reads a token from the handshake in `handleConnection` (on plain ws from the query string) and a guard checks each message; a connection that never authenticates stays open, and pushes keep reaching it after its token expired.',
  },
  {
    id: 'revoked',
    level: 'scale',
    principles: ['secure-by-default'],
    label: 'A revoked session or token closes its sockets',
    summary:
      "An administrator ends a session, but its WebSocket stays open and keeps getting pushes until the token expires. When the central application revokes a session or a token (`revocations` of `@leyyo/security` 2.0.67, `SECURITY_CAN_REVOKE_FROM_HUB`), every pod closes the connections it opened with `WS_AUTH_CLOSE_CODE` and the reason `credentials revoked` (`@leyyo/websocket` 2.0.64), so no push reaches it any more. No relay is needed: every pod hears the revocation itself.\n\n- The connection knows its session from `caller.sessionId` and its token from the `jti` of the claims `@Authenticate` verified. A client that sent a new token in an `auth` message stays when only the old one is revoked.\n- One that is just opening, or whose handler runs, is closed after it.\n- A connection without verified credentials has neither, and stays.\n- Revoking the grants of a user (`grants`) closes nothing: the next check loads them again.\n- An application that ends sessions itself reports them on every pod with `revocationSignal.report({ kind: 'session', id: sid })` of `@leyyo/core` (2.0.329), after it made `isSessionRevoked` refuse them; otherwise the client only connects again. Code that keeps another call open listens with `revocationSignal.listen({ name, revoked: ({ kind, id }) => ... })`.\n- Only WebSocket connections are closed; an SSE route or another open HTTP stream is not.",
    examples: [],
    nest: 'Nothing built in: a gateway of your own keeps a map of sockets per session and closes them when an admin endpoint is called, on one pod only unless a pub/sub relays it.',
  },
  {
    id: 'live-calls',
    level: 'scale',
    principles: ['single-source', 'secure-by-default'],
    label: 'Live: HTTP calls over the socket',
    summary:
      "`@leyyo/websocket-live` (2.0.3) carries one way of working over one connection, in two directions: the client calls the service’s HTTP routes through the socket (up), and the service tells it which records changed (down), so a screen stays in step without polling. It is a plug of the server, not a provider: `.ws({ plugs: [wsLive({ calls, events })] })` (the base package takes `plugs` since 2.0.20; a server without them runs no plug code), each direction on its own (`leyyo.websocket.live.nothing-on` with neither), one server per plug (`leyyo.websocket.live.mounted`), and an `@OnAuthenticate` handler required (`leyyo.websocket.live.no-authenticate` at mount), since both directions run as the connection’s caller. Its types (`http`, `subscribe`, `unsubscribe`; `resync` goes down only) are reserved only where it is plugged in.\n\n**A call and its answer.** With `calls: true` an `http` message, `{ type: 'http', id, data: { method, path, headers?, body? } }`, is answered `{ status, headers, body }` with `replyTo`; `id` is required (`InvalidLiveMessageError` otherwise) and `path` is the route as HTTP sees it, context path and query included. The call runs through `httpServer.dispatch` of `@leyyo/server`: the route’s input pipeline, middleware, security and rate limiters run as for a request (a limiter counts each call), and an error is the standard error body with its status.\n\n**The caller and its headers.** The caller is the connection, never the message: the call gets the connection’s request headers with the credentials of its `auth` message, and a message may set only the headers a bulk entry may set. Both share `virtualCallHeaders` of `@leyyo/common-http` (2.0.56): `WS_LIVE_CALL_HEADERS` (by default `accept`, `accept-language`, the conditional `if-*` headers, `idempotency-key`, `prefer`), never `authorization`, `cookie`, `dpop`, `host`, the forwarding or trace headers (400 `LiveHeaderNotAllowedError`; a list naming one fails the mount, `leyyo.websocket.live.header-not-allowable`), at most `WS_LIVE_CALL_MAX_HEADERS` (20) and `WS_LIVE_CALL_MAX_HEADER_BYTES` (8192; 431 `LiveHeadersTooLargeError`); the upgrade’s cookies reach a call only by `WS_LIVE_INHERITED_COOKIES`. The answer keeps the result headers bulk keeps, in lower case, never `set-cookie`.\n\n**What is refused.** Refused before the route: a body on `GET`, `HEAD` or `OPTIONS` (400 `LiveBodyNotAllowedError`), a `content-type` that is not JSON (415 `LiveMediaTypeUnsupportedError`), an `accept` of a stream or a route that answers with one (406 `LiveStreamNotAcceptableError`: streams stay on HTTP), Leyyo’s own endpoints under `/leyyo/` (404). No token, no connection: a connection that sends `http` before its `auth` passed is closed unanswered with `WS_AUTH_CLOSE_CODE` (reason `unauthenticated call`), and the `@Public` routes are not reachable without a token either; open calls go over HTTP. At the token’s expiry no new message is taken and the running calls get `WS_LIVE_EXPIRY_GRACE_MS` (5000) before the close. Each call gets a correlation id of its own; the connection’s id stays in `connectionId` of `wsCall`.\n\n**Two common mistakes.** Two mistakes every front end makes once: it fires its first `http` while the `auth` message is still on its way (the connection closes unanswered; wait for `auth` to answer `true`, then call), and it copies its `Authorization` header or a cookie onto a call out of habit (400 `LiveHeaderNotAllowedError`; the caller is the connection, so a refreshed token goes in a new `auth` message, not on the call). The gateway does not see these calls: its per-route rate limits, address lists and access logs do not apply, so a service that relies on them does the same in its own middleware.",
    examples: [
      {
        id: 'websocket-live-calls',
        title: 'A rental fetched over the socket',
        intro:
          'On a train with a weak signal every new HTTP request of the app costs a TLS handshake. With Live, the app sends its HTTP calls through the socket it already has: the route, its input pipeline, middleware and security run as they are, only the transport differs. A call may not bring its own `authorization`: it runs as the connection that signed in. The service picked 4401 as its close code for an unauthenticated call. `connect` is a small client of the ws library (hidden): `ask` sends a message and waits for its answer, `pushed` keeps what the server sends unasked.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/rental.socket.ts
import { AUTH_CLAIMS, CALL_REQUEST, defineCheck, defineNamespace, Field, Input, NoInput, Output, UnauthorizedError, type HandlerContext } from '@leyyo/core';
import { Get, Path } from '@leyyo/common-http';
import { Controller, httpServer } from '@leyyo/server';
import { NodeHttpProvider } from '@leyyo/server-node';
import { OnAuthenticate, WsController, wsServer } from '@leyyo/websocket';
import { WebSocket, WsLibProvider } from '@leyyo/websocket-ws';
import { wsLive } from '@leyyo/websocket-live';

const FQN = defineNamespace('velo.rentals');

// Stands for @Authenticate() of @leyyo/security, on the socket and on the routes.
const tokenDef = defineCheck({
  fqn: FQN.of('Token'),
  contexts: ['ws', 'http'],
  failure: UnauthorizedError,
  callback: (ctx: HandlerContext) => {
    const header = ctx.find(CALL_REQUEST)?.headers['authorization'];
    if (header !== 'Bearer rider-u-42') return false;
    ctx.set(AUTH_CLAIMS, { sub: 'u-42' });
    return true;
  },
});
const Token = tokenDef.factory(() => tokenDef.decorate());

@WsController()
class RentalSocket {
  @OnAuthenticate()
  @Token()
  @NoInput()
  authenticated(): void {}
}

class RentalRef {
  @Path()
  @Field('leyyo.core.PlainText')
  rentalId!: string;
}
class RentalView {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  bikeId!: string;

  @Field('leyyo.core.PlainText')
  riderId!: string;
}

@Controller({ path: '/rentals' })
@Token()
class RentalController {
  @Get('/:rentalId')
  @Input(RentalRef)
  @Output(RentalView)
  one(input: RentalRef, ctx: HandlerContext): RentalView {
    return { id: input.rentalId, bikeId: 'b-17', riderId: String(ctx.get(AUTH_CLAIMS)['sub']) };
  }
}

// src/main.ts
const http = NodeHttpProvider.create().http({ port: 0, host: '127.0.0.1', contextPath: 'rentals-api' }).attach();
WsLibProvider.create()
  .ws({ path: '/ws', authCloseCode: 4401, plugs: [wsLive({ calls: true })] })
  .attach();
httpServer.mount({ controllers: [RentalController] }); // hide
wsServer.mount({ controllers: [RentalSocket] }); // hide
const { port } = await http.listen(); // hide
const url = \`ws://127.0.0.1:\${port}/rentals-api/ws\`;

// hide-start
interface Frame {
  type: string;
  replyTo?: string;
  data?: any;
  position?: string;
}
const connect = async (url: string, options?: { headers?: Record<string, string> }) => {
  const socket = new WebSocket(url, options);
  const waiting = new Map<string, (frame: Frame) => void>();
  const pushed: Frame[] = [];
  let next = 0;
  const closed = new Promise<string>((resolve) => socket.on('close', (code, reason) => resolve(\`\${code} \${String(reason)}\`.trim())));
  socket.on('message', (raw) => {
    const frame = JSON.parse(String(raw)) as Frame;
    if (frame.replyTo !== undefined && waiting.has(frame.replyTo)) {
      waiting.get(frame.replyTo)?.(frame);
      waiting.delete(frame.replyTo);
      return;
    }
    pushed.push(frame);
  });
  await new Promise((resolve) => socket.once('open', resolve));
  const ask = (type: string, data?: unknown): Promise<Frame> =>
    new Promise((resolve) => {
      next += 1;
      waiting.set(String(next), resolve);
      socket.send(JSON.stringify({ type, id: String(next), data }));
    });
  const until = async (count: number) => {
    for (let i = 0; i < 400 && pushed.length < count; i++) await new Promise((r) => setTimeout(r, 5));
  };
  return { socket, ask, pushed, until, closed, send: (frame: object) => socket.send(JSON.stringify(frame)), close: () => socket.close() };
};
// hide-end
// app/src/rental.screen.ts: the rider's app
const rider = await connect(url);
await rider.ask('auth', { authorization: 'Bearer rider-u-42' });

const rental = await rider.ask('http', { method: 'GET', path: '/rentals-api/rentals/r-1', headers: { 'accept-language': 'tr' } });
out('status', rental.data.status);
out('body', rental.data.body);

const spoofed = await rider.ask('http', { method: 'GET', path: '/rentals-api/rentals/r-1', headers: { authorization: 'Bearer someone-else' } });
out('status', spoofed.data.status);
out('error', spoofed.data.body.name);

const stranger = await connect(url);
stranger.send({ type: 'http', id: '1', data: { method: 'GET', path: '/rentals-api/rentals/r-1' } });
out('closed', await stranger.closed);

rider.close(); // hide
await wsServer.close(); // hide
await httpServer.close(); // hide`,
      },
    ],
    nest: 'A gateway handler is another thing than a controller route: the same use case is written twice (a `@SubscribeMessage` and a `@Get`), with its own pipes and guards on each, or the client keeps both a socket and an HTTP client.',
  },
  {
    id: 'live-events',
    level: 'scale',
    principles: ['least-privilege'],
    label: 'Live: record events down the socket',
    summary:
      "With `events`, Live sends the lifecycle events of records to the connections that subscribed to them. An event is thin: `{ type: '<entity>.record-updated', data: { id, revision }, position }`, nothing of the record and no list of changed fields, so it leaks nothing a call would not show; the client fetches what it shows with a call, whose route applies the record and field rules, and skips an event whose revision is not newer than its own. The names are the entity’s lifecycle topics of leyyo/entity-mono (`record-created`, `record-updated`, `record-trashed`, `record-removed`, `LiveRecordEventItems` of `@leyyo/websocket-types`; `record-recovered` left with recovery in entity 2.0.130), so an event has one name on the broker and on the socket; a service may add topics of its own of the same form. Only the topics declared on the plug are taken from the hub (`hub.need('websocket', topic)`, every pod, as each pod has its own connections; the application gives the hub its broker’s topics) and may be subscribed; Live reads the data of an entity event (`id`, `revision`, `isolation`) without importing `@leyyo/entity`, and drops an event of another shape or without a value of the topic’s isolation.\n\n**Who makes the events.** A repository of `@leyyo/entity` writes a lifecycle event only when something reads it. The mounted plug declares itself the reader: for every repository of the process, also one made after the mount, the declared topics that are lifecycle topics of its entity (`entityNames.eventTopic`: `shop.Order` -> `shop.order.record-updated`) are declared, until the server closes; nothing is to be set for it. `@leyyo/entity` is an optional peer of `@leyyo/websocket-live`, loaded at the mount when the application has it; a write in the instant before it is loaded leaves no event. A topic whose entity another service writes is out of its reach: that service declares the reader where it is set up (`entities.hook({ lifecycle: { events: ['record-updated', 'record-removed'] } }, { models: [Order] })`), else its writes leave no event and the rooms stay silent.\n\n**Subscribing.** `{ type: 'subscribe', id, data: { topics, since? } }` and `unsubscribe` (`{ topics }`) both answer `{ topics }`; all topics of one `subscribe` are taken, or none. A subscription is a room per topic and isolation, so a connection gets only its own tenant’s events (`isolationOf` reads the caller’s values in the connection’s context; an isolated topic without it is `leyyo.websocket.live.no-isolation-reader`).\n\n**Permissions.** Each topic declares the permission a subscriber needs (`WsLivePermission`: `action`, and `resource`, the FQN of what it guards, left out for an action of the service), asked of `permissionCheck.has(action, resource)` of `@leyyo/core` in the connection’s context. An empty action, or a `resource` given but empty or blank (a config value left unset, say), is refused where the plug is made (`leyyo.websocket.live.invalid-permission`, since 2.0.2): a check against a resource named `''` would ask about nothing and answer by accident. A caller without the permission, or without a value of the topic’s isolation, is refused 403 (`LiveSubscriptionForbiddenError`), an undeclared topic 404 (`LiveTopicNotFoundError`), a connection that has not authenticated 401 (`UnauthenticatedConnectionError`). Without a security hook every caller may, as everywhere in Leyyo.\n\n**Positions and resuming.** No silent gaps: every event carries a `position` (opaque; send it back as `since`, one for every topic or one per topic). A client that connects again subscribes with `since` and gets the events after it from a short buffer per room. Without `since` it gets only what happens from then on: the events sent while it was away are lost without a word, so a front end keeps the last `position` it saw and sends it back on every reconnect. With `since` it gets them, or a `resync` (`{ topic }`) when the buffer no longer reaches back, and then loads its screen again. The buffer is memory per pod, bounded by `WS_LIVE_BUFFER_SIZE` (100 per room) and `WS_LIVE_BUFFER_MS` (2 minutes, `0` keeps none); every pod hears the same events, so a client may resume on any pod, and losing the buffer only costs a `resync`. An event heard twice (a broker delivering again) is sent once.\n\n**The catalog and the types.** `wsLive(...).catalog` lists what the plug takes and sends with the JSON Schemas of their data, each topic with its permission and isolation; the AsyncAPI document writes it on the `ws` channel, and the server reports the types and topics as call endpoints of its path. A front end takes the shapes from `@leyyo/websocket-types` (types and literal lists only, no runtime dependencies; the same package holds the message contract types of `@WsApi`): `LiveHttpRequest`, `LiveHttpResponse`, `LiveSubscribe`, `LiveUnsubscribe`, `LiveTopics`, `LiveEvent`, `LiveEventData`, `LiveResync`, and the literals `LiveHttpMethod` (`LiveHttpMethodItems`: `GET`, `HEAD`, `OPTIONS`, `POST`, `PUT`, `PATCH`, `DELETE`), `LiveMessageType` (`LiveMessageTypeItems`: `http`, `subscribe`, `unsubscribe`, `resync`) and `LiveRecordEvent` (`LiveRecordEventItems`), which `@leyyo/websocket-live` registers (`leyyo.websocket.LiveMessageType`, ...). On Socket.IO a live event’s `position` comes as the event’s second argument.",
    examples: [
      {
        id: 'websocket-live-events',
        title: 'Rentals of Istanbul, live',
        intro:
          'The Istanbul office keeps a board of open rentals, and reloading it every minute showed changes a minute late. The board subscribes to the record events of rentals; each event reaches only connections of its tenant that may list rentals. Ada may, Bob may not, and the event of an Izmir rental never reaches Ada. A stand-in for the broker (hidden) hands the hub the events, as `hub.useTopics(brokerHubTopics(broker))` does; `permissionCheck` reads the permissions the token check loaded. `connect` is a small client of the ws library (hidden): `ask` sends a message and waits for its answer, `pushed` keeps what the server sends unasked.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/rental.socket.ts
import { asl, AUTH_CLAIMS, CALL_REQUEST, defineCheck, defineNamespace, hub, NoInput, permissionCheck, PERMISSIONS, token, UnauthorizedError, type HandlerContext, type HubTopics } from '@leyyo/core';
import { httpServer } from '@leyyo/server';
import { NodeHttpProvider } from '@leyyo/server-node';
import { OnAuthenticate, WsController, wsServer } from '@leyyo/websocket';
import { WebSocket, WsLibProvider } from '@leyyo/websocket-ws';
import { wsLive } from '@leyyo/websocket-live';

const FQN = defineNamespace('velo.rentals');
const TENANT = token<string>(FQN.of('Tenant'));

// Stands for @Authenticate() and @LoadPermissions() of @leyyo/security: "Bearer <user>.<tenant>".
const tokenDef = defineCheck({
  fqn: FQN.of('Token'),
  contexts: ['ws'],
  failure: UnauthorizedError,
  callback: (ctx: HandlerContext) => {
    const [user, tenant] = (ctx.find(CALL_REQUEST)?.headers['authorization'] ?? '').replace('Bearer ', '').split('.');
    if (user === undefined || tenant === undefined) return false;
    ctx.set(AUTH_CLAIMS, { sub: user });
    asl.set(TENANT, tenant);
    asl.set(PERMISSIONS, user === 'ada' ? ['list:velo.rentals.Rental'] : []);
    return true;
  },
});
const Token = tokenDef.factory(() => tokenDef.decorate());

@WsController()
class RentalSocket {
  @OnAuthenticate()
  @Token()
  @NoInput()
  authenticated(): void {}
}

// hide-start
permissionCheck.use((action, resource) => (asl.find(PERMISSIONS) ?? []).includes(\`\${action}:\${resource ?? ''}\`));
let publish: (topic: string, data: unknown) => Promise<void> = () => Promise.resolve();
const broker: HubTopics = {
  subscribe: (_topics, handler) => {
    publish = (topic, data) => handler(topic, undefined, data);
    return Promise.resolve(() => Promise.resolve());
  },
};
// hide-end
const permission = { action: 'list', resource: 'velo.rentals.Rental' };
// src/main.ts
const http = NodeHttpProvider.create().http({ port: 0, host: '127.0.0.1', contextPath: 'rentals-api' }).attach();
WsLibProvider.create()
  .ws({
    path: '/ws',
    plugs: [
      wsLive({
        events: {
          topics: {
            'rental.record-updated': { permission, isolation: ['tenant'] },
            'rental.record-removed': { permission, isolation: ['tenant'] },
          },
          isolationOf: () => ({ tenant: asl.find(TENANT) }),
        },
      }),
    ],
  })
  .attach();
hub.useTopics(broker); // brokerHubTopics(broker) of the service's broker
httpServer.mount({ controllers: [] }); // hide
wsServer.mount({ controllers: [RentalSocket] }); // hide
await hub.start(); // hide
await hub.whenSynced(); // hide
const { port } = await http.listen(); // hide
const url = \`ws://127.0.0.1:\${port}/rentals-api/ws\`;

// hide-start
interface Frame {
  type: string;
  replyTo?: string;
  data?: any;
  position?: string;
}
const connect = async (url: string, options?: { headers?: Record<string, string> }) => {
  const socket = new WebSocket(url, options);
  const waiting = new Map<string, (frame: Frame) => void>();
  const pushed: Frame[] = [];
  let next = 0;
  const closed = new Promise<string>((resolve) => socket.on('close', (code, reason) => resolve(\`\${code} \${String(reason)}\`.trim())));
  socket.on('message', (raw) => {
    const frame = JSON.parse(String(raw)) as Frame;
    if (frame.replyTo !== undefined && waiting.has(frame.replyTo)) {
      waiting.get(frame.replyTo)?.(frame);
      waiting.delete(frame.replyTo);
      return;
    }
    pushed.push(frame);
  });
  await new Promise((resolve) => socket.once('open', resolve));
  const ask = (type: string, data?: unknown): Promise<Frame> =>
    new Promise((resolve) => {
      next += 1;
      waiting.set(String(next), resolve);
      socket.send(JSON.stringify({ type, id: String(next), data }));
    });
  const until = async (count: number) => {
    for (let i = 0; i < 400 && pushed.length < count; i++) await new Promise((r) => setTimeout(r, 5));
  };
  return { socket, ask, pushed, until, closed, send: (frame: object) => socket.send(JSON.stringify(frame)), close: () => socket.close() };
};
// hide-end
// app/src/rentals-board.ts: the Istanbul office's board
const ada = await connect(url);
await ada.ask('auth', { authorization: 'Bearer ada.istanbul' });
const subscribed = await ada.ask('subscribe', { topics: ['rental.record-updated'] });
out('subscribed', subscribed.data);

// The outbox of the rentals service publishes the lifecycle event of a record.
await publish('rental.record-updated', { entity: 'velo.rentals.Rental', id: 'r-1', revision: 8, isolation: { tenant: 'istanbul' } });
await publish('rental.record-updated', { entity: 'velo.rentals.Rental', id: 'r-5', revision: 2, isolation: { tenant: 'izmir' } });
await ada.until(1); // hide
out('event', ada.pushed[0]);

const bob = await connect(url);
await bob.ask('auth', { authorization: 'Bearer bob.istanbul' });
const refused = await bob.ask('subscribe', { topics: ['rental.record-updated'] });
out('error', refused.data.name);
out('params', refused.data.params);

ada.close(); // hide
bob.close(); // hide
await wsServer.close(); // hide
await hub.stop(); // hide
await httpServer.close(); // hide`,
      },
      {
        id: 'websocket-live-resume',
        title: 'A phone back from a lift',
        intro:
          'A rider’s phone lost its network in a lift for two minutes. When it is back it sends the position of the last event it saw (`8@r-1`), and gets what it missed from the buffer, without a reload. The removals it asks with a position the buffer no longer knows, so it is told to fetch them again. `connect` is a small client of the ws library (hidden): `ask` sends a message and waits for its answer, `pushed` keeps what the server sends unasked.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/rental.socket.ts
import { asl, AUTH_CLAIMS, CALL_REQUEST, defineCheck, defineNamespace, hub, NoInput, permissionCheck, PERMISSIONS, token, UnauthorizedError, type HandlerContext, type HubTopics } from '@leyyo/core';
import { httpServer } from '@leyyo/server';
import { NodeHttpProvider } from '@leyyo/server-node';
import { OnAuthenticate, WsController, wsServer } from '@leyyo/websocket';
import { WebSocket, WsLibProvider } from '@leyyo/websocket-ws';
import { wsLive } from '@leyyo/websocket-live';

const FQN = defineNamespace('velo.rentals');
const TENANT = token<string>(FQN.of('Tenant'));

// Stands for @Authenticate() and @LoadPermissions() of @leyyo/security: "Bearer <user>.<tenant>".
const tokenDef = defineCheck({
  fqn: FQN.of('Token'),
  contexts: ['ws'],
  failure: UnauthorizedError,
  callback: (ctx: HandlerContext) => {
    const [user, tenant] = (ctx.find(CALL_REQUEST)?.headers['authorization'] ?? '').replace('Bearer ', '').split('.');
    if (user === undefined || tenant === undefined) return false;
    ctx.set(AUTH_CLAIMS, { sub: user });
    asl.set(TENANT, tenant);
    asl.set(PERMISSIONS, user === 'ada' ? ['list:velo.rentals.Rental'] : []);
    return true;
  },
});
const Token = tokenDef.factory(() => tokenDef.decorate());

@WsController()
class RentalSocket {
  @OnAuthenticate()
  @Token()
  @NoInput()
  authenticated(): void {}
}

// hide-start
permissionCheck.use((action, resource) => (asl.find(PERMISSIONS) ?? []).includes(\`\${action}:\${resource ?? ''}\`));
let publish: (topic: string, data: unknown) => Promise<void> = () => Promise.resolve();
const broker: HubTopics = {
  subscribe: (_topics, handler) => {
    publish = (topic, data) => handler(topic, undefined, data);
    return Promise.resolve(() => Promise.resolve());
  },
};
// hide-end
const permission = { action: 'list', resource: 'velo.rentals.Rental' };
// src/main.ts
const http = NodeHttpProvider.create().http({ port: 0, host: '127.0.0.1', contextPath: 'rentals-api' }).attach();
WsLibProvider.create()
  .ws({
    path: '/ws',
    plugs: [
      wsLive({
        events: {
          topics: {
            'rental.record-updated': { permission, isolation: ['tenant'] },
            'rental.record-removed': { permission, isolation: ['tenant'] },
          },
          isolationOf: () => ({ tenant: asl.find(TENANT) }),
        },
      }),
    ],
  })
  .attach();
hub.useTopics(broker); // brokerHubTopics(broker) of the service's broker
httpServer.mount({ controllers: [] }); // hide
wsServer.mount({ controllers: [RentalSocket] }); // hide
await hub.start(); // hide
await hub.whenSynced(); // hide
const { port } = await http.listen(); // hide
const url = \`ws://127.0.0.1:\${port}/rentals-api/ws\`;

// hide-start
interface Frame {
  type: string;
  replyTo?: string;
  data?: any;
  position?: string;
}
const connect = async (url: string, options?: { headers?: Record<string, string> }) => {
  const socket = new WebSocket(url, options);
  const waiting = new Map<string, (frame: Frame) => void>();
  const pushed: Frame[] = [];
  let next = 0;
  const closed = new Promise<string>((resolve) => socket.on('close', (code, reason) => resolve(\`\${code} \${String(reason)}\`.trim())));
  socket.on('message', (raw) => {
    const frame = JSON.parse(String(raw)) as Frame;
    if (frame.replyTo !== undefined && waiting.has(frame.replyTo)) {
      waiting.get(frame.replyTo)?.(frame);
      waiting.delete(frame.replyTo);
      return;
    }
    pushed.push(frame);
  });
  await new Promise((resolve) => socket.once('open', resolve));
  const ask = (type: string, data?: unknown): Promise<Frame> =>
    new Promise((resolve) => {
      next += 1;
      waiting.set(String(next), resolve);
      socket.send(JSON.stringify({ type, id: String(next), data }));
    });
  const until = async (count: number) => {
    for (let i = 0; i < 400 && pushed.length < count; i++) await new Promise((r) => setTimeout(r, 5));
  };
  return { socket, ask, pushed, until, closed, send: (frame: object) => socket.send(JSON.stringify(frame)), close: () => socket.close() };
};
// hide-end
// Events of the minutes the phone was offline.
const record = (id: string, revision: number) => ({ entity: 'velo.rentals.Rental', id, revision, isolation: { tenant: 'istanbul' } });
await publish('rental.record-updated', record('r-1', 8)); // the last one the phone saw
await publish('rental.record-updated', record('r-2', 3));
await publish('rental.record-removed', record('r-1', 9));

// app/src/rentals-board.ts: the phone, back online
const phone = await connect(url);
await phone.ask('auth', { authorization: 'Bearer ada.istanbul' });
await phone.ask('subscribe', {
  topics: ['rental.record-updated', 'rental.record-removed'],
  since: { 'rental.record-updated': '8@r-1', 'rental.record-removed': 'gone' },
});
await phone.until(2); // hide
out('after the reconnect', phone.pushed);

phone.close(); // hide
await wsServer.close(); // hide
await hub.stop(); // hide
await httpServer.close(); // hide`,
      },
    ],
    nest: 'Nothing is built in; Socket.IO’s connection state recovery replays packets only on the same server and adapter, and the events a gateway sends are filtered per receiver by hand.',
  },
  {
    id: 'relay',
    level: 'scale',
    principles: ['secure-by-default', 'defense-in-depth'],
    label: 'Rooms and broadcasts across pods',
    summary:
      'A connection lives on one pod. `.ws({ relay })` gives the server a `WsRelay`: `broadcast` and `toRoom` then publish to the relay, and every pod, this one included, takes the message and sends it to its own connections; `send(connectionId, ...)` stays on this pod, so a user is reached on any pod through a room the user’s connections join (`riders.<id>`). `pubsubRelay(options?)` of `@leyyo/websocket-pubsub` is the relay over a connection of `@leyyo/pubsub` (`PubsubRelay`): one channel per service, `<service>.ws-message-sent`, on ws and on Socket.IO alike; `PubsubRelayOptions` takes `pubsub` (a connection by name, DI token or itself; `main` by default), `channel` and `isUnsignedAllowed`. Delivery is at most once, like the sockets: a message for sockets that are gone is not worth keeping. What arrives goes to browsers, so the relay is signed: with `WS_RELAY_KEY` (32 bytes or more, the same on every pod; `WS_RELAY_PREVIOUS_KEY` while a rotation runs) every message is signed with `hubSigning` of `@leyyo/core` and one without a valid signature is dropped, at most one warning a minute. A relay without the key does not start: `leyyo.websocket.pubsub.missing-relay-key`, which fails the start of the server. Only on a single-tenant private network opt in to an unsigned relay (`WS_RELAY_IS_UNSIGNED_ALLOWED=true` or `isUnsignedAllowed: true`, the option wins), which starts with the developer warning `leyyo.websocket.pubsub.relay.unsigned`. Every pod also checks the shape: only `type` (dotted kebab-case, not reserved), plain JSON `data` (at most 64 levels) and a text `room`, within `maxPayloadBytes`; anything else is dropped and logged (`relay message dropped`), never sent and never thrown. With a relay `broadcast` and `toRoom` refuse a type the pods would drop (`leyyo.websocket.invalid-type`). `wsServer.connectRelay()` starts the relay right after the mount (`WsServerHost` does it); one that cannot start because its pub/sub connection is down does not stop the start: it is tried again with a growing wait (1 s doubled up to 30 s, ±20 %) and meanwhile broadcasts reach only this pod, with a warning at most once a minute, while the health check reports `WsRelayUnavailableError`. A relay set up wrong (a `DeveloperError` from its start) fails the start and is not tried again.',
    examples: [
      {
        id: 'websocket-relay',
        title: 'A price change from one pod reaches a browser on another',
        intro:
          'Velo runs the rentals service on three pods, and a price change sent from one pod reached only the browsers connected to it. With a relay each broadcast goes through the pub/sub every pod shares, and each pod sends it to its own connections. Why a signature on the relay’s messages: anyone who can publish on the channel could otherwise push a message to every browser; the second message here is published without one, as an outsider could, and is dropped. The memory pub/sub of `@leyyo/pubsub/testing` stands for Redis. `connect` is a small client of the ws library (hidden): `ask` sends a message and waits for its answer, `pushed` keeps what the server sends unasked.',
        kind: 'run',
        logs: false,
        code: `// src/main.ts
import { PubsubHost, pubsubs } from '@leyyo/pubsub';
import { PubsubMemory } from '@leyyo/pubsub/testing'; // hide
import { httpServer } from '@leyyo/server';
import { NodeHttpProvider } from '@leyyo/server-node';
import { testKit } from '@leyyo/test'; // hide
import { wsServer } from '@leyyo/websocket';
import { pubsubRelay } from '@leyyo/websocket-pubsub';
import { WebSocket, WsLibProvider } from '@leyyo/websocket-ws';

// hide-start
const app = await testKit.app({
  classes: [PubsubHost],
  http: false,
  config: { WS_RELAY_KEY: 'k'.repeat(40) },
  setup: () => void PubsubMemory.configure({}).attach(),
});
// hide-end

const relay = pubsubRelay();
out('channel', relay.channel);
const http = NodeHttpProvider.create().http({ port: 0, host: '127.0.0.1', contextPath: 'rentals' }).attach();
WsLibProvider.create().ws({ path: '/ws', relay }).attach();
httpServer.mount({ controllers: [] }); // hide
wsServer.mount({ controllers: [] }); // hide
await wsServer.connectRelay(); // hide
const { port } = await http.listen(); // hide

// hide-start
interface Frame {
  type: string;
  replyTo?: string;
  data?: any;
  position?: string;
}
const connect = async (url: string, options?: { headers?: Record<string, string> }) => {
  const socket = new WebSocket(url, options);
  const waiting = new Map<string, (frame: Frame) => void>();
  const pushed: Frame[] = [];
  let next = 0;
  const closed = new Promise<string>((resolve) => socket.on('close', (code, reason) => resolve(\`\${code} \${String(reason)}\`.trim())));
  socket.on('message', (raw) => {
    const frame = JSON.parse(String(raw)) as Frame;
    if (frame.replyTo !== undefined && waiting.has(frame.replyTo)) {
      waiting.get(frame.replyTo)?.(frame);
      waiting.delete(frame.replyTo);
      return;
    }
    pushed.push(frame);
  });
  await new Promise((resolve) => socket.once('open', resolve));
  const ask = (type: string, data?: unknown): Promise<Frame> =>
    new Promise((resolve) => {
      next += 1;
      waiting.set(String(next), resolve);
      socket.send(JSON.stringify({ type, id: String(next), data }));
    });
  const until = async (count: number) => {
    for (let i = 0; i < 400 && pushed.length < count; i++) await new Promise((r) => setTimeout(r, 5));
  };
  return { socket, ask, pushed, until, closed, send: (frame: object) => socket.send(JSON.stringify(frame)), close: () => socket.close() };
};
// hide-end
// app/src/prices.ts: a browser on another pod
const browser = await connect(\`ws://127.0.0.1:\${port}/rentals/ws\`);
await new Promise((r) => setTimeout(r, 20)); // hide

await wsServer.broadcast('prices.price-changed', { perHourCents: 450 });
await browser.until(1); // hide
await pubsubs.get().publish(relay.channel, { data: { type: 'prices.price-changed', data: { perHourCents: 0 } } });
await new Promise((r) => setTimeout(r, 50)); // hide
out('the browser got', browser.pushed);

browser.close(); // hide
await wsServer.close(); // hide
await httpServer.close(); // hide
await app.stop(); // hide`,
      },
      {
        id: 'websocket-relay-setup',
        title: 'main.ts with a relay on Redis',
        intro:
          'The production setup of the relay: Redis carries the broadcasts, and every pod of the service gets the same `WS_RELAY_KEY`, so they sign and check the relay’s messages alike.',
        kind: 'code',
        code: `// src/main.ts
import { PUBSUB_REDIS_CONFIG, PubsubRedis } from '@leyyo/pubsub-redis';
import { pubsubRelay } from '@leyyo/websocket-pubsub';
import { WsLibProvider } from '@leyyo/websocket-ws';

PubsubRedis.configure(PUBSUB_REDIS_CONFIG).attach();
WsLibProvider.create().ws({ path: '/ws', relay: pubsubRelay() }).attach();
// another connection or channel:
// pubsubRelay({ pubsub: 'events', channel: 'rentals.ws-message-sent' })

// src/rentals/rental.service.ts: on whichever pod the rental ends
await wsServer.toRoom(\`riders.\${rental.riderId}\`, 'rentals.rental-ended', rental);`,
        result:
          'WS_RELAY_KEY=<32 bytes or more>, WS_RELAY_PREVIOUS_KEY=<the old key, during a rotation>; without a key the start fails with leyyo.websocket.pubsub.missing-relay-key.',
      },
    ],
    nest: '`@socket.io/redis-adapter` carries Socket.IO rooms across pods and trusts everything on its channels; plain ws (platform-ws) has no rooms at all, so a team builds rooms and a Redis fan-out by hand.',
  },
  {
    id: 'limits',
    level: 'scale',
    principles: ['defense-in-depth', 'secure-by-default'],
    label: 'Limits a client cannot break',
    summary:
      'The same limits hold on every provider, in `.ws(...)` (`WsOptions`). `maxPayloadBytes` (1 MB): a larger message closes the connection (1009). `maxMessagesInFlight` (32): one message more while that many handlers of the connection run closes it (1008), so one client cannot pin the event loop. `maxBufferedBytes` (4 MB): a send that would leave more waiting to go out (a client that reads slower than it is sent to) closes it (1013; Socket.IO disconnects) instead of buffering without end. `allowedOrigins`: without a list only a browser whose `Origin` names the upgrade’s `Host` connects (a client without `Origin`, not a browser, connects either way), so a page of another site cannot open a socket with the user’s cookies; the ws provider answers the upgrade with 403. `pingIntervalMs` (30 000): the heartbeat, a ping frame a browser answers without its code seeing it; a connection that missed the last one is closed. A path that is not kebab-case segments is `leyyo.websocket.invalid-path` and an `authTimeoutMs` that is not a whole number of 0 or more `leyyo.websocket.invalid-auth-timeout`, when the provider is created.',
    examples: [
      {
        id: 'websocket-limits',
        title: 'An origin, a large frame and a flood',
        intro:
          'A security review of the rentals socket asked three questions: can another site’s page open it with the rider’s cookies, can one frame eat the pod’s memory, can one client flood it. Each client below meets one limit: a page of another origin is refused at the upgrade, a frame over `maxPayloadBytes` closes with 1009, and a client that sends more messages while `maxMessagesInFlight` of its handlers run is closed with 1008, so it can’t pin the event loop. Small helpers (hidden) wait for the upgrade’s outcome and for the close code.',
        kind: 'run',
        logs: false,
        code: `// src/reports/report.socket.ts
import { NoInput, Output } from '@leyyo/core';
import { httpServer } from '@leyyo/server';
import { NodeHttpProvider } from '@leyyo/server-node';
import { OnMessage, WsController, wsServer } from '@leyyo/websocket';
import { WebSocket, WsLibProvider } from '@leyyo/websocket-ws';

@WsController()
class SlowSocket {
  @OnMessage('reports.build')
  @NoInput()
  @Output('string')
  async build(): Promise<string> {
    await new Promise((r) => setTimeout(r, 200));
    return 'built';
  }
}

// src/main.ts
const http = NodeHttpProvider.create().http({ port: 0, host: '127.0.0.1', contextPath: 'rentals' }).attach();
WsLibProvider.create()
  .ws({ path: '/ws', allowedOrigins: ['https://app.velo.example'], maxPayloadBytes: 256, maxMessagesInFlight: 2 })
  .attach();
httpServer.mount({ controllers: [] }); // hide
wsServer.mount({ controllers: [SlowSocket] }); // hide
const { port } = await http.listen(); // hide
const url = \`ws://127.0.0.1:\${port}/rentals/ws\`;

// hide-start
const outcome = (socket: InstanceType<typeof WebSocket>) =>
  new Promise<string>((resolve) => {
    socket.on('unexpected-response', (_request, response) => resolve(\`refused with \${response.statusCode}\`));
    socket.on('open', () => resolve('open'));
    socket.on('error', () => undefined);
  });
const closeOf = (socket: InstanceType<typeof WebSocket>) => new Promise<number>((resolve) => socket.on('close', (code) => resolve(code)));
// hide-end
// app/src/clients.ts: four clients, one limit each
out('Origin https://evil.example', await outcome(new WebSocket(url, { origin: 'https://evil.example' })));

const app = new WebSocket(url, { origin: 'https://app.velo.example' });
out('Origin https://app.velo.example', await outcome(app));
app.close(); // hide

const large = new WebSocket(url);
await outcome(large); // hide
large.send(JSON.stringify({ type: 'reports.build', data: 'x'.repeat(1_000) }));
out('a frame over 256 bytes', await closeOf(large));

const flood = new WebSocket(url);
await outcome(flood); // hide
for (let i = 1; i <= 3; i++) flood.send(JSON.stringify({ type: 'reports.build', id: String(i) }));
out('three messages, two may run', await closeOf(flood));
await wsServer.close(); // hide
await httpServer.close(); // hide`,
      },
    ],
    nest: 'Payload size is a library option (`maxPayload`, `maxHttpBufferSize`); limits on handlers in flight and on buffered bytes are not there, and the origin check is Socket.IO’s `cors` or code in `handleConnection`.',
  },
  {
    id: 'contexts',
    level: 'scale',
    principles: ['single-source'],
    label: 'Contexts, correlation and language',
    summary:
      "A connection runs in a context of kind `ws`, opened at the upgrade with the correlation id of the upgrade’s headers (or a new one) and the trace of its `traceparent`; each message runs in a fork of it (`asl.fork('ws', ...)`), with the connection’s values and an id of its own. The call fields of `wsCall` (`WsCallFields`, after the OpenTelemetry conventions) are in every log line: `wsCall.path` (the mounted path, `url.path`) and `wsCall.connectionId` (the `id` of `WS_CONNECTION`), written by the connection, and `wsCall.event`, the type of the running message, written only for a type that has a handler; none is propagated. Every message of a connection sees the same values. The connection itself is in the handler context (`WS_CONNECTION`), never in the async local storage. The upgrade request is `CALL_REQUEST` of every message, in the handler context, so a caller middleware reads its headers for every message. The W3C `baggage` header sets context fields only from a trusted caller: `isBaggageTrusted` of `.ws(...)` when set, else `PROPAGATION_TRUSTED_KINDS` of `@leyyo/core` (none by default). An answer names the locale of its texts in `language` (`{ data, language }`, a frame of the ws provider next to `data`) only when it carries such texts: an error whose message the error texts wrote, or data of a message whose middleware set a language (`@CallerLanguage` of `@leyyo/caller-language` from the upgrade’s `Accept-Language`). A type no handler takes runs the application’s `ws` enrichers (`pipeline.use(...)`, or the `pipeline` of `wsServer.mount`) before its `MessageNotFoundError`, which then comes in the same language.",
    examples: [
      {
        id: 'websocket-contexts',
        title: 'What a message sees of its call',
        intro:
          'Support asked why the logs of a socket message had no correlation id, while those of an HTTP call did. They do: the connection opens a context with the correlation id of the upgrade, and each message runs in a fork of it with an id of its own, so every log line of a message carries both. `connect` is a small client of the ws library (hidden): `ask` sends a message and waits for its answer, `pushed` keeps what the server sends unasked.',
        kind: 'run',
        logs: false,
        code: `// src/debug/trace.socket.ts
import { asl, CALL_REQUEST, defineNamespace, Field, NoInput, Output, token, type HandlerContext } from '@leyyo/core';
import { httpServer } from '@leyyo/server';
import { NodeHttpProvider } from '@leyyo/server-node';
import { OnConnect, OnMessage, wsCall, WsController, wsServer } from '@leyyo/websocket';
import { WebSocket, WsLibProvider } from '@leyyo/websocket-ws';

const FQN = defineNamespace('velo.rentals');

const RIDER = token<string>(FQN.of('Rider'));

class CallView {
  @Field('leyyo.core.PlainText | undefined')
  correlationId?: string;

  @Field('leyyo.core.PlainText')
  rider!: string;

  @Field('leyyo.core.PlainText')
  path!: string;

  @Field('leyyo.core.PlainText')
  event!: string;

  @Field('leyyo.core.PlainText | undefined')
  userAgent?: string;
}

@WsController()
class TraceSocket {
  @OnConnect()
  @NoInput()
  connected(): void {
    asl.set(RIDER, 'u-42');
  }

  @OnMessage('debug.context')
  @NoInput()
  @Output(CallView)
  context(_input: undefined, ctx: HandlerContext): CallView {
    return {
      correlationId: asl.correlationId,
      rider: asl.get(RIDER),
      path: wsCall.path,
      event: wsCall.event,
      userAgent: ctx.get(CALL_REQUEST).headers['user-agent'],
    };
  }
}

// src/main.ts
const http = NodeHttpProvider.create().http({ port: 0, host: '127.0.0.1', contextPath: 'rentals' }).attach();
WsLibProvider.create().ws({ path: '/ws' }).attach();
httpServer.mount({ controllers: [] }); // hide
wsServer.mount({ controllers: [TraceSocket] }); // hide
const { port } = await http.listen(); // hide

// hide-start
interface Frame {
  type: string;
  replyTo?: string;
  data?: any;
  position?: string;
}
const connect = async (url: string, options?: { headers?: Record<string, string> }) => {
  const socket = new WebSocket(url, options);
  const waiting = new Map<string, (frame: Frame) => void>();
  const pushed: Frame[] = [];
  let next = 0;
  const closed = new Promise<string>((resolve) => socket.on('close', (code, reason) => resolve(\`\${code} \${String(reason)}\`.trim())));
  socket.on('message', (raw) => {
    const frame = JSON.parse(String(raw)) as Frame;
    if (frame.replyTo !== undefined && waiting.has(frame.replyTo)) {
      waiting.get(frame.replyTo)?.(frame);
      waiting.delete(frame.replyTo);
      return;
    }
    pushed.push(frame);
  });
  await new Promise((resolve) => socket.once('open', resolve));
  const ask = (type: string, data?: unknown): Promise<Frame> =>
    new Promise((resolve) => {
      next += 1;
      waiting.set(String(next), resolve);
      socket.send(JSON.stringify({ type, id: String(next), data }));
    });
  const until = async (count: number) => {
    for (let i = 0; i < 400 && pushed.length < count; i++) await new Promise((r) => setTimeout(r, 5));
  };
  return { socket, ask, pushed, until, closed, send: (frame: object) => socket.send(JSON.stringify(frame)), close: () => socket.close() };
};
// hide-end
// app/src/debug.ts: the app, with the headers of its upgrade
const client = await connect(\`ws://127.0.0.1:\${port}/rentals/ws\`, { headers: { 'correlation-id': 'c-7f3a91', 'user-agent': 'velo-app/3.2' } });
const answer = await client.ask('debug.context');
out('context', answer.data);

client.close(); // hide
await wsServer.close(); // hide
await httpServer.close(); // hide`,
      },
    ],
    nest: 'The socket object is passed around; correlation ids and async local storage (nestjs-cls) are set up by hand per message.',
  },
  {
    id: 'shutdown',
    level: 'scale',
    principles: ['graceful-degradation'],
    label: 'Shutdown that drains the sockets',
    summary:
      '`WsServerHost` puts the server into the lifecycle: on `@OnReady` it mounts the controllers of the application it runs in (the `@WsController` classes its container sees, never every controller of the process; its lazy controllers load into that container too), starts the provider on the upgrades of its path and the relay; on `@OnDrain` it calls `wsServer.close()`, which stops the relay, stops taking messages, waits for the message handlers still running, closes every connection with 1001 (going away), waits for their `@OnDisconnect` handlers and stops the provider. The waits share one bound, `drainTimeoutMs` (10 000 ms): a handler or a relay still running after it is logged and left behind. The provider waits at most `closeTimeoutMs` (5 000 ms) for the close handshakes and cuts the rest. So clients see 1001 and reconnect to another pod, and no handler runs after the drain against a pool a later `@OnDrain` or `@OnShutdown` hook closed. A handler may close the server itself (`await wsServer.close()`): the close waits for every other handler, never for the one that called it.',
    examples: [
      {
        id: 'websocket-shutdown',
        title: 'A report still being built when the pod drains',
        intro:
          'Kubernetes drained a pod while a fleet manager’s report was half built, and the report was gone. On drain the server stops taking new messages, lets running handlers finish for up to `drainTimeoutMs`, sends their answers and only then closes the connections with 1001, so the client knows to connect again. The handler logs its steps; the client logs what it got.',
        kind: 'run',
        logs: false,
        code: `// src/reports/report.socket.ts
import { NoInput, Output } from '@leyyo/core';
import { httpServer } from '@leyyo/server';
import { NodeHttpProvider } from '@leyyo/server-node';
import { OnDisconnect, OnMessage, WsController, wsServer } from '@leyyo/websocket';
import { WebSocket, WsLibProvider } from '@leyyo/websocket-ws';

@WsController()
class ReportSocket {
  @OnMessage('reports.build')
  @NoInput()
  @Output('string')
  async build(): Promise<string> {
    out('step', 'handler started');
    await new Promise((r) => setTimeout(r, 100));
    out('step', 'handler finished');
    return 'report ready';
  }

  @OnDisconnect()
  disconnected(): void {
    out('step', '@OnDisconnect');
  }
}

// src/main.ts
const http = NodeHttpProvider.create().http({ port: 0, host: '127.0.0.1', contextPath: 'rentals' }).attach();
WsLibProvider.create().ws({ path: '/ws', drainTimeoutMs: 2_000 }).attach();
httpServer.mount({ controllers: [] }); // hide
wsServer.mount({ controllers: [ReportSocket] }); // hide
const { port } = await http.listen(); // hide

// app/src/report.screen.ts: the client of the report
const socket = new WebSocket(\`ws://127.0.0.1:\${port}/rentals/ws\`);
socket.on('message', (raw) => out('step', \`client got \${JSON.parse(String(raw)).data}\`));
const closed = new Promise<number>((resolve) => socket.on('close', (code) => resolve(code)));
await new Promise((resolve) => socket.once('open', resolve)); // hide
socket.send(JSON.stringify({ type: 'reports.build', id: '1' }));
await new Promise((r) => setTimeout(r, 30)); // hide

out('step', 'drain');
await wsServer.close();
out('step', \`client closed with \${await closed}\`);
await httpServer.close(); // hide`,
      },
    ],
    nest: '`enableShutdownHooks` closes the gateway’s server; open connections are cut and handlers still running are not awaited.',
  },
  {
    id: 'operations',
    level: 'scale',
    principles: ['12f-11'],
    label: 'Health, metrics and endpoints',
    summary:
      "`WsServerHost` registers a non-critical health check, `websocket-<name>` (the provider’s name, its technology by default: `websocket-ws-lib`), through `healthChecks` of `@leyyo/core`; it runs `wsServer.assertReady(name)`, which fails with `WsServerUnavailableError` (503) while no server takes connections (not mounted, or closing) and with `WsRelayUnavailableError` (503) while a relay is set up but has not started. `wsMetrics` measures through `metricFactory` of `@leyyo/core`, so the metrics show on `/infra/metrics` once `@leyyo/app-infra` is imported: `websocket_connections` (a gauge, by `connection`, the provider’s name: `ws-lib` or `socket-io` unless it was given one) and `websocket_messages_total` (by `type` and `result`, `ok` or `error`); a type no handler takes is counted as `unknown`, so a client never makes a label of its own. `wsServer.mount` also reports the path and every `@OnMessage` type on the hub as call endpoints (`callEndpointTool` of `@leyyo/core`, area `websocket`, role `server`, tech the provider’s `library`: `ws` or `socket.io`): the path for the connection, observed with the first one, and each type with the type in `method`, observed with its first message. Types no handler takes and the types the server sends out are not reported; counts and durations are in the metrics. Without a transport of the hub for the area `calls` (or the default) nothing is kept, sent or read (`@leyyo/core` 2.0.271); a hub attached after the mount still learns the path and the types, as the server is the source of `('websocket', 'server')` (`callEndpointTool.registerSource`), so no `leyyo.core.hub.endpoints.early` warning names it.",
    examples: [
      {
        id: 'websocket-operations',
        title: 'Readiness and metrics of the fleet socket',
        intro:
          'The on-call engineer wants to see the socket in the readiness probe and in the dashboards like any other part of the service. `WsServerHost` registers a health check that fails while no server takes connections, and the metrics count connections and messages by type, with a type no handler takes counted as `unknown`, so a client can never make a label of its own. `testTool.infra()` stands for `@leyyo/app-infra` and keeps what the metrics took. `connect` is a small client of the ws library (hidden): `ask` sends a message and waits for its answer, `pushed` keeps what the server sends unasked.',
        kind: 'run',
        logs: false,
        code: `// src/fleet/fleet.socket.ts
import { NoInput, Output } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';
import { httpServer } from '@leyyo/server';
import { NodeHttpProvider } from '@leyyo/server-node';
import { OnMessage, WsController, wsServer } from '@leyyo/websocket';
import { WebSocket, WsLibProvider } from '@leyyo/websocket-ws';

@WsController()
class FleetSocket {
  @OnMessage('fleet.count')
  @NoInput()
  @Output('number')
  count(): number {
    return 120;
  }
}

// src/main.ts
const infra = testTool.infra().plug(); // stands for @leyyo/app-infra
const http = NodeHttpProvider.create().http({ port: 0, host: '127.0.0.1', contextPath: 'rentals' }).attach();
const ws = WsLibProvider.create().ws({ path: '/ws' }).attach(); // its name is its technology, ws-lib
const readiness = () => {
  try {
    wsServer.assertReady(ws.name);
    return 'up';
  } catch (e) {
    return (e as Error).name;
  }
};
out('before the mount', readiness());
httpServer.mount({ controllers: [] }); // hide
wsServer.mount({ controllers: [FleetSocket] }); // hide
const { port } = await http.listen(); // hide
out('after the mount', readiness());

// hide-start
interface Frame {
  type: string;
  replyTo?: string;
  data?: any;
  position?: string;
}
const connect = async (url: string, options?: { headers?: Record<string, string> }) => {
  const socket = new WebSocket(url, options);
  const waiting = new Map<string, (frame: Frame) => void>();
  const pushed: Frame[] = [];
  let next = 0;
  const closed = new Promise<string>((resolve) => socket.on('close', (code, reason) => resolve(\`\${code} \${String(reason)}\`.trim())));
  socket.on('message', (raw) => {
    const frame = JSON.parse(String(raw)) as Frame;
    if (frame.replyTo !== undefined && waiting.has(frame.replyTo)) {
      waiting.get(frame.replyTo)?.(frame);
      waiting.delete(frame.replyTo);
      return;
    }
    pushed.push(frame);
  });
  await new Promise((resolve) => socket.once('open', resolve));
  const ask = (type: string, data?: unknown): Promise<Frame> =>
    new Promise((resolve) => {
      next += 1;
      waiting.set(String(next), resolve);
      socket.send(JSON.stringify({ type, id: String(next), data }));
    });
  const until = async (count: number) => {
    for (let i = 0; i < 400 && pushed.length < count; i++) await new Promise((r) => setTimeout(r, 5));
  };
  return { socket, ask, pushed, until, closed, send: (frame: object) => socket.send(JSON.stringify(frame)), close: () => socket.close() };
};
// hide-end
// app/src/fleet.screen.ts: the fleet screen
const client = await connect(\`ws://127.0.0.1:\${port}/rentals/ws\`);
await client.ask('fleet.count');
await client.ask('fleet.random');
client.close();
await new Promise((r) => setTimeout(r, 30)); // hide

const messages = infra.metrics.get('websocket_messages_total')?.calls.map((c) => c.labels);
out('websocket_messages_total', messages?.sort((a, b) => String(a['type']).localeCompare(String(b['type']))));
out('websocket_connections', infra.metrics.get('websocket_connections')?.calls.map((c) => ({ op: c.op, labels: c.labels })));

await wsServer.close();
out('while closed', readiness());
await httpServer.close(); // hide`,
      },
    ],
    nest: 'No list of gateway events at runtime beyond `DiscoveryService`; metrics come from a community package and code per gateway.',
  },
  {
    id: 'own-provider',
    level: 'extend',
    principles: ['solid-o', 'solid-d'],
    label: 'A provider of your own',
    summary:
      "A provider of the `ws` area extends `WsProvider` (one per process; the area requires an `http-server` provider): it sets `library` (the `tech` of its call endpoints) and `native`, passes its technology, name and the `WsOptions` of `.ws(...)` to the base, which checks them and keeps `path`, `maxPayloadBytes`, `pingIntervalMs`, `credentialHeaders`, `relay`, `isBaggageTrusted`, `maxMessagesInFlight`, `maxBufferedBytes`, `closeTimeoutMs`, `drainTimeoutMs`, and reads `authTimeoutMs` and `isAuthRequired` from the setup or `WsConfig`.\n\n**The two methods.** It writes two methods, on two neutral shapes, so it is tied to neither `node:http` nor the `http-server` provider. `start(upgrades, fullPath, sessions)` takes a `WsUpgradeSource`, anything with `addUpgrade(upgrade)` that hands the upgrades of `upgrade.path` to `upgrade.handle` (the `HttpUpgrade` of `@leyyo/server`, today the Node.js variant `handle(request, socket, head)`): the server passes its `http-server` provider, which fits (one that cannot upgrade refuses it with `leyyo.http.upgrade-unsupported`), and a test or a host of its own passes any other source, a bare `node:http` server that hands its `upgrade` events on included. A source may also have `addRawPath({ path, handle })` beside `addUpgrade` (since 2.0.24): the plain requests of a path prefix, as `node:http` made them, which a library that also speaks plain HTTP needs (Socket.IO’s long polling). The `http-server` provider has it on `node:http` (`HttpServerProvider.addRawPath` of `@leyyo/server`); the ws server wraps it as it wraps the upgrades, so a request that comes while the server closes is answered 503 and the registration is removed with the server. A source without it still fits, and a provider that needs it says so at start. For each connection it calls `sessions.open(socket, handshake)` with a `WsSocket` (`send(type, data)`, `close(code?, reason?)`) and the `WsHandshake`, which `handshakeOf(request)` builds from a `WsUpgradeRequest`: `url` (a path and query, `/orders-api/ws?room=a`, or a whole URL as a fetch `Request` gives it), `headers` (names in any case, read in lower case; a header given several times joined with `, `) and `remoteAddress`, the connection’s address, which becomes `ip` and `peer` (left out, the handshake has neither; an address is never read from a header).\n\n**What changed for providers.** A breaking change for a provider of your own: `start` took the `HttpServerProvider` and `handshakeOf` a Node.js `IncomingMessage`; a provider now passes the parts, `handshakeOf({ url: request.url ?? '/', headers: request.headers, remoteAddress: request.socket.remoteAddress })`, as both providers of leyyo do; the `WsSession` it gets back takes each message, `receive({ type, data, answer? })` (a `WsInbound`; `answer` gets a `WsAnswer`, `{ data }` or `{ error }`, with `language` when given), and `closed(code, reason)`.\n\n**Closing, checks and setup.** `close()` stops taking connections; the server has closed the open ones by then. The provider checks the origin (`isOriginAllowed`), the payload size and the buffered bytes; handlers, contexts, rooms, limits in flight and errors are the server’s. Its setup is a `WsSetup` (or a subclass with the library’s own method, as `WsLibSetup` and `SocketIoSetup` are), created with a `ProviderFactory`. The shared tests of `@leyyo/websocket-testing` check a provider against a real port (below).\n\n**A plug instead.** A package that takes messages of its own types beside the handlers is a plug instead (`WsPlug`, given in `.ws({ plugs })`), as Live is: it names its `types` (dotted kebab-case, taken by nothing else, `leyyo.websocket.plug-type-taken` otherwise) and an optional `expiryGraceMs`; `mount(host)` gets a `WsPlugHost` (`label`, `hasAuthenticate`, `authCloseCode`, and `deliver(room, type, data, fields)` to the room’s connections of this pod); `receive(message)` gets each `WsPlugMessage` (`type`, `data`, `isAsking`, `answer(...)`, and its `connection`, a `WsPlugConnection` with the caller’s `request`) in the connection’s context, before the check of `isAuthRequired`; `close()` runs when the server closes. Its optional `catalog` (`WsPlugCatalog`: `takes` and `sends`, each a `WsPlugMessageSpec` with `type`, `summary`, `payload`, `reply`, `isTopic`, `details`) is plain JSON that the AsyncAPI document reads from the provider. `WsSocket.send` and `WsConnection.send` take envelope fields (`WsSendFields`: `position`), which the ws provider writes into the frame and Socket.IO gives as the event’s second argument.",
    examples: [
      {
        id: 'websocket-own-provider',
        title: 'A provider over an in-process channel',
        intro:
          'Velo’s kiosks talk to a local agent over a channel that is not WebSocket at all, and the team wanted the same handlers there. A provider adapts any transport: it opens sessions and hands each message to the server, which runs the handlers as for any other provider. This one opens no socket, so it runs on the memory HTTP server; a channel of the process stands for the library and its client.',
        kind: 'run',
        logs: false,
        code: `// src/channel/channel.provider.ts
import { Field, Input, NotFoundError, Output, type ProviderFactory } from '@leyyo/core';
import { MemoryHttpProvider } from '@leyyo/server';
import { handshakeOf, OnMessage, WsController, WsProvider, wsServer, WsSetup, type WsAnswer, type WsSessions, type WsSetupOptions, type WsUpgradeSource } from '@leyyo/websocket';

class ChannelProvider extends WsProvider<undefined> {
  readonly native = undefined;
  readonly library = 'channel';
  sessions: WsSessions | undefined;

  static create(name?: string): WsSetup<ChannelProvider> {
    const factory: ProviderFactory<ChannelProvider, WsSetupOptions> = (o, n) => new ChannelProvider(n, o);
    return new WsSetup(name, factory);
  }

  protected constructor(name: string | undefined, options: Readonly<WsSetupOptions>) {
    super('channel', name, options.ws);
  }

  start(_upgrades: WsUpgradeSource, fullPath: string, sessions: WsSessions): void {
    // a library over node:http calls _upgrades.addUpgrade({ path: fullPath, handle }) here;
    // the channel takes no upgrade, so it only keeps the sessions
    this.started = fullPath;
    this.sessions = sessions;
  }
  started = '';

  close(): Promise<void> {
    return Promise.resolve();
  }
}

class BikeId {
  @Field('leyyo.core.PlainText')
  bikeId!: string;
}

@WsController()
class BikeSocket {
  @OnMessage('bikes.lock')
  @Input(BikeId)
  @Output('string')
  lock(input: BikeId): string {
    if (input.bikeId !== 'b-17') throw new NotFoundError({ entity: 'bike', id: input.bikeId });
    return \`locked \${input.bikeId}\`;
  }
}

// src/main.ts
MemoryHttpProvider.create().http({ contextPath: 'rentals' }).attach();
const provider = ChannelProvider.create().ws({ path: '/live' }).attach();
wsServer.mount({ controllers: [BikeSocket] }); // hide
out('started on', provider.started);

const pushed: unknown[] = [];
const session = provider.sessions!.open(
  { send: (type, data) => void pushed.push({ type, data }), close: (code) => void pushed.push({ closed: code }) },
  handshakeOf({ url: '/rentals/live?kiosk=k-4', headers: { 'X-Kiosk': 'k-4' }, remoteAddress: '10.0.0.4' }),
);
out('handshake', handshakeOf({ url: '/rentals/live?kiosk=k-4', headers: { 'X-Kiosk': 'k-4' }, remoteAddress: '10.0.0.4' }));
const ask = (type: string, data: unknown) =>
  new Promise<WsAnswer>((resolve) => session.receive({ type, data, answer: resolve }));
await new Promise((r) => setTimeout(r, 10));
out('locked', await ask('bikes.lock', { bikeId: 'b-17' }));

const missing = await ask('bikes.lock', { bikeId: 'b-99' });
if ('error' in missing) out('error', missing.error.name);

await wsServer.broadcast('fleet.changed', { bikes: 120 });
out('pushed', pushed);
session.closed(1000, '');
await wsServer.close(); // hide`,
      },
    ],
    nest: 'A custom `WebSocketAdapter` (`create`, `bindClientConnect`, `bindMessageHandlers`, `close`), which also decides the message shape.',
  },
  {
    id: 'testing',
    level: 'extend',
    label: 'Testing sockets and providers',
    summary:
      "A handler is a method: a unit test calls it, or `testKit.app(...).call(Socket, 'method', input)` runs it through its pipeline. A test of the server mounts it as the examples here do, on a port the system picks (`port: 0`), with the client of the library, and closes it after: `wsServer.close()`, then `wsServer.$testReset()` forgets the handlers and the connections (`testResets.$testRun()` of `@leyyo/core` does both, and `wsMetrics.$testReset()`). A provider of the area runs the shared suites of `@leyyo/websocket-testing` against a real port with the node HTTP provider: `wsSuite(file, attach, attachHttp, connect)` checks answers, errors, contexts, rooms, relays, limits, language and shutdown, and `wsAuthSuite(...)` the authentication with `isAuthRequired` and a deadline, in a test file of its own since one process holds one server. `connect(url, headers)` gives a `SuiteClient` (`request`, `emit`, `next`, `closed`, `hasCloseCodes`, `close`) of the provider’s own client (`SuiteConnect`). The suites need Vitest.",
    examples: [
      {
        id: 'websocket-testing',
        title: 'The tests of a provider',
        intro: 'What `@leyyo/websocket-ws` runs; `connect` wraps the ws client in a `SuiteClient`.',
        kind: 'code',
        source: 'websocket-mono/workspaces/ws/test/ws-lib.test.ts',
        code: `import { NodeHttpProvider } from '@leyyo/server-node';
import { wsSuite } from '@leyyo/websocket-testing';
import { WsLibProvider } from '@leyyo/websocket-ws';
import { connect } from './client.ts';

wsSuite(
  1,
  (ws) => WsLibProvider.create().ws(ws).attach(),
  (http) => NodeHttpProvider.create().http(http).attach(),
  connect,
);`,
        result: 'About 40 shared tests run against the provider on a real port.',
      },
    ],
    nest: 'An e2e test that starts the application and connects with socket.io-client or ws; nothing shared checks an adapter.',
  },
];

/** The options of `.ws(...)`, the same for every provider. */
export const WS_OPTIONS = [
  {
    name: 'path',
    value: "`'/ws'`",
    what: 'below the HTTP server’s context path, kebab-case segments: `/rentals/ws`',
  },
  {
    name: 'maxPayloadBytes',
    value: '1 048 576',
    what: 'the largest message; a larger one closes the connection (1009)',
  },
  {
    name: 'allowedOrigins',
    value: 'same origin',
    what: 'the `Origin` values a browser may connect from; without a list only the upgrade’s own `Host`; a client without `Origin` connects either way',
  },
  {
    name: 'pingIntervalMs',
    value: '30 000',
    what: 'the heartbeat; a connection that missed one is closed',
  },
  {
    name: 'credentialHeaders',
    value: "`['authorization']`",
    what: 'the headers an `auth` message may set, names in any case',
  },
  {
    name: 'isAuthRequired',
    value: '`WS_IS_AUTH_REQUIRED`, off',
    what: 'until it authenticated, every message but `auth` and `ping` is refused (401) and nothing is sent to the connection',
  },
  {
    name: 'authTimeoutMs',
    value: '`WS_AUTH_TIMEOUT_MS`, 0',
    what: 'a connection not authenticated within it is closed (1008); 0 waits without end',
  },
  {
    name: 'authCloseCode',
    value: '`WS_AUTH_CLOSE_CODE`, 1008',
    what: 'the close code of a connection closed for its credentials (the auth deadline, the expiry, a refused `auth`, a Live call before `auth`); 1008 or 3000-4999',
  },
  {
    name: 'plugs',
    value: 'none',
    what: 'packages that take messages of their own types beside the handlers (`WsPlug`): Live of `@leyyo/websocket-live`',
  },
  {
    name: 'isBaggageTrusted',
    value: 'unset',
    what: 'whether the upgrade’s `baggage` sets context fields; unset, `PROPAGATION_TRUSTED_KINDS` decides',
  },
  {
    name: 'maxMessagesInFlight',
    value: '32',
    what: 'handlers of one connection running at once; one more closes it (1008)',
  },
  {
    name: 'maxAuthWaitMessages',
    value: '16',
    what: 'messages of one connection that may wait for its pending `auth`; one more is answered with `AuthWaitFullError` (429); `0` lets none wait',
  },
  {
    name: 'maxAuthWaitBytes',
    value: '`maxPayloadBytes`',
    what: 'bytes of data the waiting messages may hold together (as JSON); one that would pass it is answered with `AuthWaitFullError` (429)',
  },
  {
    name: 'maxBufferedBytes',
    value: '4 194 304',
    what: 'bytes waiting to go out to one connection; a send beyond it closes it (1013)',
  },
  {
    name: 'closeTimeoutMs',
    value: '5 000',
    what: 'how long a shutdown waits for the close handshakes before it cuts the rest',
  },
  {
    name: 'drainTimeoutMs',
    value: '10 000',
    what: 'how long a shutdown waits in all for the handlers and the relay still running',
  },
  {
    name: 'relay',
    value: 'none',
    what: 'a `WsRelay` that carries `broadcast` and `toRoom` to every pod',
  },
] as const;

/** The members of `wsServer`. */
export const WS_MEMBERS = [
  {
    member: 'send(connectionId, type, data)',
    what: 'to one connection of this pod; `false` when it is not open here, not past `@OnConnect` or not authenticated while required',
  },
  { member: 'broadcast(type, data)', what: 'to every connection, of every pod through the relay' },
  {
    member: 'toRoom(room, type, data)',
    what: 'to the connections of a room, of every pod through the relay',
  },
  { member: 'size', what: 'the open connections of this process' },
  { member: 'types', what: 'the message types mounted so far' },
  {
    member: 'mount(options?)',
    what: 'compiles the handlers of `controllers`, else of the controllers of `container` (the global one by default), and starts the provider; `pipeline` and the options of `compileHandler`; `WsServerHost` does it',
  },
  {
    member: 'connectRelay()',
    what: 'starts the relay, tried again in the background while it cannot',
  },
  { member: 'open(socket, handshake)', what: 'takes a connection of the provider (`WsSessions`)' },
  {
    member: 'assertReady(server)',
    what: 'throws `WsServerUnavailableError` or `WsRelayUnavailableError`; the health check runs it',
  },
  {
    member: 'close()',
    what: 'drains: the relay, the handlers, the connections (1001), the provider',
  },
  { member: '$testReset()', what: 'only for tests: forgets the handlers and the connections' },
] as const;

/** The developer errors, by key. */
export const WS_DEV_ERRORS = [
  { key: 'leyyo.websocket.invalid-path', when: 'a `path` that is not kebab-case segments' },
  {
    key: 'leyyo.websocket.invalid-auth-timeout',
    when: 'an `authTimeoutMs` that is not a whole number of 0 or more',
  },
  {
    key: 'leyyo.websocket.invalid-type',
    when: 'an `@OnMessage` type, or a type of `types` or `sends` of `@WsApi`, that is not dotted kebab-case or is reserved (or comes twice in `@WsApi`); with a relay, a type `broadcast` / `toRoom` would drop',
  },
  {
    key: 'leyyo.websocket.contract-method',
    when: 'a `@WsController` that does not override a method of its `@WsApi` contract, at mount',
  },
  {
    key: 'leyyo.websocket.contract-type',
    when: 'an override with its own `@OnMessage` of another type than its contract’s, at mount',
  },
  {
    key: 'leyyo.websocket.contract-io',
    when: 'an override with another `@Input` or `@Output` than its contract’s, at mount',
  },
  {
    key: 'leyyo.websocket.contract-types',
    when: 'the `@OnMessage` types of a contract that are not its `types` (the literal), at mount',
  },
  {
    key: 'leyyo.websocket.not-implemented',
    when: '`messageContract(...)`, the body of a contract method, ran: the controller did not override it',
  },
  {
    key: 'leyyo.websocket.no-server',
    when: 'WebSocket controllers but no `ws` provider attached, at mount',
  },
  {
    key: 'leyyo.websocket.no-http-server',
    when: 'a `ws` provider without an HTTP server provider, at mount',
  },
  {
    key: 'leyyo.http.upgrade-unsupported',
    when: 'an HTTP provider that cannot upgrade (functions, memory), at mount',
  },
  { key: 'leyyo.websocket.duplicate-message', when: 'one message type on two handlers, at mount' },
  {
    key: 'leyyo.websocket.invalid-auth-close-code',
    when: 'an `authCloseCode` or `WS_AUTH_CLOSE_CODE` other than 1008 or 3000-4999',
  },
  {
    key: 'leyyo.websocket.plug-type-taken',
    when: 'a type of a plug that a handler or another plug takes, at mount',
  },
  {
    key: 'leyyo.websocket.live.nothing-on',
    when: '`wsLive({})` with neither `calls` nor `events`',
  },
  { key: 'leyyo.websocket.live.mounted', when: 'one `wsLive(...)` plugged into a second server' },
  {
    key: 'leyyo.websocket.live.no-authenticate',
    when: 'Live on a server without an `@OnAuthenticate` handler, at mount',
  },
  {
    key: 'leyyo.websocket.live.header-not-allowable',
    when: '`WS_LIVE_CALL_HEADERS` naming a header no call may set (`authorization`, `cookie`, ...), at mount',
  },
  {
    key: 'leyyo.websocket.live.no-topics',
    when: '`events` without a topic',
  },
  {
    key: 'leyyo.websocket.live.invalid-topic',
    when: 'a topic that is not dotted kebab-case `<domain>.<event>`, or an isolation name that is no field name',
  },
  {
    key: 'leyyo.websocket.live.invalid-permission',
    when: 'a topic whose permission has an empty `action`, or a `resource` given empty or blank (since 2.0.2; leave it out for an action of the service)',
  },
  {
    key: 'leyyo.websocket.live.no-isolation-reader',
    when: 'a topic with `isolation` and no `isolationOf` on the plug',
  },
  {
    key: 'leyyo.websocket.no-authenticate',
    when: '`isAuthRequired` or `authTimeoutMs` without an `@OnAuthenticate` handler, at mount',
  },
  {
    key: 'leyyo.websocket.pubsub.missing-relay-key',
    when: 'a relay without `WS_RELAY_KEY` and without the unsigned opt-in, at its start',
  },
  { key: 'leyyo.websocket.pubsub.not-started', when: '`publish` on a relay that has not started' },
  {
    key: 'leyyo.websocket.pubsub.not-a-pubsub',
    when: '`pubsub` of `pubsubRelay` names something that is not a pub/sub connection',
  },
] as const;
