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
    level: 'beginner',
    principles: ['single-source'],
    label: 'Messages and their handlers',
    summary:
      'A class marked `@WsController()` takes WebSocket messages; each `@OnMessage(type)` method is the handler of one message type, a dotted kebab-case name (`bikes.one`) that one handler of the process owns (`leyyo.websocket.duplicate-message` at mount otherwise). A handler is compiled once with `compileHandler` of `@leyyo/core`, as an HTTP route is: `@Input` casts and validates the data, `@Output` shapes the answer, the middleware of the `ws` context and the duration limits apply, and what it returns is the answer. The server runs on the port of the HTTP server, through the HTTP upgrade: attach an HTTP server provider of `@leyyo/server` and one provider of the `ws` area, `WsLibProvider` of `@leyyo/websocket-ws` (plain WebSocket frames) or `SocketIoProvider` of `@leyyo/websocket-socketio`; the socket is at `.ws({ path })` (`/ws`) below the context path, here `/rentals/ws`. With the ws provider a message is a JSON text frame `{ type, id, data }`; an answer carries `replyTo` (the `id`), an error is a frame of type `error` whose `data` is the public error, `{ name, message, params }`, named by the FQN of its class. A type no handler takes is answered with `MessageNotFoundError` (404), a frame that is not JSON of that shape with `InvalidMessageError` (400); neither closes the connection. A message without `id` asks for no answer, and its error comes as an `error` frame without `replyTo`. `error`, `ping`, `pong` and `auth` belong to the server: a client checks the connection itself with `ping`: with an `id` it is answered as asked (a `ping` frame with `replyTo` and the same data), without one with a `pong` message carrying the data, never through a handler or a metric.',
    examples: [
      {
        id: 'websocket-first-socket',
        title: 'The battery of a bike, over a socket',
        intro:
          '`main.ts` attaches the two providers; `HttpServerHost` and `WsServerHost` mount and listen when the application starts, done by hand here. The client is the ws library’s own.',
        kind: 'run',
        logs: false,
        code: `import { Field, Input, NotFoundError, Output } from '@leyyo/core';
import { httpServer } from '@leyyo/server';
import { NodeHttpProvider } from '@leyyo/server-node';
import { OnMessage, WsController, wsServer } from '@leyyo/websocket';
import { WebSocket, WsLibProvider } from '@leyyo/websocket-ws';

class BikeId {
  @Field('leyyo.core.PlainText') bikeId!: string;
}
class Bike {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.Integer') batteryPercent!: number;
}

@WsController()
class BikeSocket {
  @OnMessage('bikes.one')
  @Input(BikeId)
  @Output(Bike)
  one(input: BikeId): Bike {
    if (input.bikeId !== 'b-17') throw new NotFoundError({ entity: 'bike', id: input.bikeId });
    return Object.assign(new Bike(), { id: 'b-17', batteryPercent: 82 });
  }
}

const http = NodeHttpProvider.create().http({ port: 0, host: '127.0.0.1', contextPath: 'rentals' }).attach();
WsLibProvider.create().ws({ path: '/ws' }).attach();
httpServer.mount({ controllers: [] });
wsServer.mount({ controllers: [BikeSocket] });
const { port } = await http.listen();

const socket = new WebSocket(\`ws://127.0.0.1:\${port}/rentals/ws\`);
const frames: { type: string; replyTo?: string; data: Record<string, unknown> }[] = [];
socket.on('message', (raw) => frames.push(JSON.parse(String(raw))));
await new Promise((resolve) => socket.once('open', resolve));
socket.send(JSON.stringify({ type: 'bikes.one', id: '1', data: { bikeId: 'b-17' } }));
socket.send(JSON.stringify({ type: 'bikes.one', id: '2', data: { bikeId: 'b-99' } }));
socket.send(JSON.stringify({ type: 'bikes.one', id: '3', data: { bikeId: { nested: true } } }));
socket.send(JSON.stringify({ type: 'bikes.nothing', id: '4', data: {} }));
socket.send(JSON.stringify({ type: 'ping', id: '5', data: 'are you there?' }));
socket.send('not a frame');
for (let i = 0; i < 400 && frames.length < 6; i++) await new Promise((r) => setTimeout(r, 5));

const shown = frames.map(({ data, ...frame }) => {
  if (frame.type !== 'error') return { ...frame, data };
  const { name, message, params } = data;
  return { ...frame, data: { name, message, params } };
});
out('the frames that came back', shown.sort((a, b) => String(a.replyTo).localeCompare(String(b.replyTo))));
out('the message types of the server', wsServer.types);
socket.close();
await wsServer.close();
await httpServer.close();`,
      },
    ],
    nest: 'A `@WebSocketGateway()` with `@SubscribeMessage` on `@nestjs/platform-ws` or `platform-socket.io`; platform-ws expects `{ event, data }`, an error must be a `WsException` or becomes a generic `Internal server error`, and the answer’s shape is left to the team.',
  },
  {
    id: 'connections',
    level: 'beginner',
    label: 'Connections, rooms and sending',
    summary:
      '`@OnConnect()` runs when a connection opens, in the connection’s context, so the values it sets (the user) reach every message of it; an error there closes the connection (1008). `@OnDisconnect()` runs when it closed, by either side. Every handler reads its connection from the handler context, `ctx.get(WS_CONNECTION)` (its last parameter), never from the async local storage: a `WsConnection` with `id` (unique in the process), `handshake` (`WsHandshake`: the `path`, `query`, `headers` with lower-case names and `ip` of the upgrade), `rooms`, `isAuthenticated`, `send(type, data)`, `close(code?, reason?)`, `join(room)` and `leave(room)`. `wsServer` sends from anywhere in the process: `send(connectionId, type, data)` to one connection of this pod (`false` when it is not open here), `await broadcast(type, data)` to every connection, `await toRoom(room, type, data)` to a room. Rooms live in the process; with a relay `broadcast` and `toRoom` reach every pod (below). A connection takes sends, broadcasts and room messages only once its `@OnConnect` handlers passed; `join` of a connection that closed is ignored. `wsServer.size` counts the open connections of the process, `wsServer.types` the mounted message types.',
    examples: [
      {
        id: 'websocket-connections',
        title: 'A rider’s room, and a price change for everyone',
        intro:
          'Each rider joins the room `riders.<id>` when the connection opens; the user comes from the query here, from the token in a real service (below).',
        kind: 'run',
        logs: false,
        code: `import { asl, defineNamespace, NoInput, token, type HandlerContext } from '@leyyo/core';
import { httpServer } from '@leyyo/server';
import { NodeHttpProvider } from '@leyyo/server-node';
import { OnConnect, OnDisconnect, WS_CONNECTION, WsController, wsServer } from '@leyyo/websocket';
import { WebSocket, WsLibProvider } from '@leyyo/websocket-ws';

const FQN = defineNamespace('velo.rentals');

const RIDER = token<string>(FQN.of('Rider'));
const joined: string[] = [];
const left: string[] = [];

@WsController()
class RiderSocket {
  @OnConnect()
  @NoInput()
  connected(_input: undefined, ctx: HandlerContext): void {
    const connection = ctx.get(WS_CONNECTION);
    const rider = connection.handshake.query['rider'] ?? 'anonymous';
    asl.set(RIDER, rider); // reaches every message of the connection
    connection.join(\`riders.\${rider}\`);
    joined.push(rider);
  }

  @OnDisconnect()
  disconnected(): void {
    left.push(asl.get(RIDER));
  }
}

const http = NodeHttpProvider.create().http({ port: 0, host: '127.0.0.1', contextPath: 'rentals' }).attach();
WsLibProvider.create().ws({ path: '/ws' }).attach();
httpServer.mount({ controllers: [] });
wsServer.mount({ controllers: [RiderSocket] });
const { port } = await http.listen();
const until = async (check: () => boolean) => { for (let i = 0; i < 400 && !check(); i++) await new Promise((r) => setTimeout(r, 5)); };

const received: Record<string, string[]> = { 'u-42': [], 'u-7': [] };
const sockets = Object.keys(received).map((rider) => {
  const socket = new WebSocket(\`ws://127.0.0.1:\${port}/rentals/ws?rider=\${rider}\`);
  socket.on('message', (raw) => {
    const { type, data } = JSON.parse(String(raw));
    received[rider].push(\`\${type} \${JSON.stringify(data)}\`);
  });
  return socket;
});
await until(() => joined.length === 2);
await new Promise((r) => setTimeout(r, 20));
out('open connections', wsServer.size);

await wsServer.toRoom('riders.u-42', 'rentals.rental-ended', { rentalId: 'r-1', costCents: 800 });
await wsServer.broadcast('prices.price-changed', { perHourCents: 450 });
await until(() => received['u-42'].length === 2 && received['u-7'].length === 1);
out('what each rider got', received);

for (const socket of sockets) socket.close();
await until(() => left.length === 2);
out('left', left.sort());
await wsServer.close();
await httpServer.close();`,
      },
    ],
    nest: '`handleConnection` and `handleDisconnect` of the gateway; rooms exist only on Socket.IO (`client.join`), so code that uses them does not run on platform-ws, and the user is kept on the socket object or in nestjs-cls by hand.',
  },
  {
    id: 'socket-io',
    level: 'beginner',
    label: 'The same handlers on Socket.IO',
    summary:
      "Switching the library is one line of setup: `SocketIoProvider.create().socketIo({ ... }).ws({ path: '/ws' }).attach()` serves the same controllers, rooms, sends and errors. On Socket.IO an event is a message: its name is the type, its first argument the data, its acknowledgement the answer, `{ data }` or `{ error: { name, message, params } }` (with `language` when the answer names one). Only the websocket transport is served (no long polling yet), and Socket.IO clients see no close codes, only that the connection closed. The library’s own options go to `.socketIo(...)` (`SocketIoOptions`, Socket.IO’s `ServerOptions`) and the ws library’s to `.wsLib(...)` (`WsLibOptions`, its `ServerOptions`), since `.ws(...)` is the area’s method with one type for both providers. Options Leyyo owns are overridden with a warning at start: Socket.IO’s `path`, `transports`, `maxHttpBufferSize`, `cors`, `pingInterval`, `allowRequest`, `serveClient`; ws’s `server`, `port`, `host`, `noServer`, `path`, `maxPayload`, `clientTracking`. Each package re-exports its library (`Server` and `Socket` of Socket.IO; `WebSocket` and `WebSocketServer` of ws), so an application never installs its own copy. Function platforms (AWS, Azure, GCP) and the memory HTTP provider cannot upgrade: a `ws` provider on them fails at mount (`leyyo.http.upgrade-unsupported`), and without an HTTP server at all with `leyyo.websocket.no-http-server`.",
    examples: [
      {
        id: 'websocket-socket-io',
        title: 'main.ts on Socket.IO, and a browser client',
        intro:
          'The controllers do not change. The browser uses socket.io-client with the websocket transport.',
        kind: 'code',
        code: `// main.ts of the rentals service
import { lifecycle } from '@leyyo/core';
import { FastifyProvider } from '@leyyo/server-fastify';
import { SocketIoProvider } from '@leyyo/websocket-socketio';
import './bike.socket.ts';

FastifyProvider.create().fastify({}).http({ port: 8040, contextPath: 'rentals' }).attach();
SocketIoProvider.create().socketIo({ pingTimeout: 20_000 }).ws({ path: '/ws' }).attach();
await lifecycle.start();

// the browser
import { io } from 'socket.io-client';
const socket = io('https://api.velo.example', { path: '/rentals/ws', transports: ['websocket'] });
const answer = await socket.emitWithAck('bikes.one', { bikeId: 'b-17' });
// { data: { id: 'b-17', batteryPercent: 82 } }
// or { error: { name: 'leyyo.core.NotFoundError', message: '...', params: { ... } } }
socket.on('prices.price-changed', (data) => render(data));`,
        result:
          'The socket is at /rentals/ws on port 8040; Socket.IO’s own path option, if given, is overridden with a warning.',
      },
    ],
    nest: 'The adapter is swappable (`WsAdapter`, `IoAdapter`), but the message shape is not: acknowledgements and rooms exist only on Socket.IO.',
  },
  {
    id: 'authentication',
    level: 'expert',
    principles: ['secure-by-default', 'least-privilege'],
    label: 'Authentication after the upgrade',
    summary:
      "A browser cannot set headers on a WebSocket, and a token in the URL ends up in access logs, so a client authenticates with its first message after the upgrade, the reserved `auth` message: `{ type: 'auth', id, data: { authorization: 'Bearer ...' } }`. The `@OnAuthenticate()` handlers of the controllers verify it: the application puts its security middleware on one (`@Authenticate()` of `@leyyo/security`), which reads the message’s credentials as `CALL_REQUEST` of `@leyyo/core`. Only the headers of `credentialHeaders` (`['authorization']`) are taken, as texts (`InvalidCredentialsMessageError` otherwise). When every handler passes, the credentials replace those of the connection, `isAuthenticated` turns `true` and the answer is `true`; otherwise the first error is the answer and the connection keeps what it had. The handlers run in the connection’s context (values they set reach every later message) and again for every `auth`, so a new token before the old one expires refreshes the connection; `isAuthenticated` tells a refresh from a first sign-in. Without an `@OnAuthenticate` handler the server takes no `auth` message. `isAuthRequired` (`WS_IS_AUTH_REQUIRED`) answers every other message of a connection that has not authenticated with `UnauthenticatedConnectionError` (401), with or without a handler, so it learns nothing of the types, and sends it nothing (`send` answers `false`, no broadcast or room message); `authTimeoutMs` (`WS_AUTH_TIMEOUT_MS`) closes a connection that has not authenticated in time (1008, `authentication timeout`). Both are off by default; `.ws(...)` wins over the environment, so `0` and `false` there turn off what the environment turned on, and either one without an `@OnAuthenticate` handler fails the mount (`leyyo.websocket.no-authenticate`). When the verified claims (`AUTH_CLAIMS`) carry `exp`, the connection is closed then (1008, `credentials expired`), unless a later `auth` moved it; this is always on. A message’s own `@Authenticate` still verifies the current credentials, so a token revoked while the connection is open is refused from that message on. `@OnConnect` runs at the upgrade, before any `auth`, with the upgrade request only: leave `@Authenticate` off it, and off `@OnDisconnect`, which runs when the token may have expired.",
    examples: [
      {
        id: 'websocket-authentication',
        title: 'A rider signs in on the socket',
        intro:
          '`Token` stands for `@Authenticate()` of `@leyyo/security`: it reads the credentials of the message and writes the claims. The second client never signs in.',
        kind: 'run',
        logs: false,
        code: `import { AUTH_CLAIMS, CALL_REQUEST, defineCheck, defineNamespace, NoInput, Output, UnauthorizedError, type HandlerContext } from '@leyyo/core';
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

const http = NodeHttpProvider.create().http({ port: 0, host: '127.0.0.1', contextPath: 'rentals' }).attach();
WsLibProvider.create().ws({ path: '/ws', isAuthRequired: true, authTimeoutMs: 300 }).attach();
httpServer.mount({ controllers: [] });
wsServer.mount({ controllers: [RentalSocket] });
const { port } = await http.listen();
const until = async (check: () => boolean) => { for (let i = 0; i < 400 && !check(); i++) await new Promise((r) => setTimeout(r, 5)); };

const open = async () => {
  const socket = new WebSocket(\`ws://127.0.0.1:\${port}/rentals/ws\`);
  const answers = new Map<string, unknown>();
  const closed = new Promise<string>((resolve) => socket.on('close', (code, reason) => resolve(\`\${code} \${String(reason)}\`)));
  socket.on('message', (raw) => {
    const frame = JSON.parse(String(raw));
    answers.set(frame.replyTo, frame.type === 'error' ? { error: frame.data.name, status: frame.data.params?.$status } : frame.data);
  });
  await new Promise((resolve) => socket.once('open', resolve));
  const ask = async (id: string, type: string, data: unknown) => {
    socket.send(JSON.stringify({ type, id, data }));
    await until(() => answers.has(id));
    return answers.get(id);
  };
  return { socket, ask, closed };
};

const rider = await open();
out('before auth', await rider.ask('1', 'rentals.mine', {}));
out('a wrong token', await rider.ask('2', 'auth', { authorization: 'Bearer stolen' }));
out('the right token', await rider.ask('3', 'auth', { authorization: 'Bearer rider-u-42' }));
out('after auth', await rider.ask('4', 'rentals.mine', {}));
out('a cookie is not taken', await rider.ask('5', 'auth', { cookie: 'session=1' }));

const silent = await open();
out('a client that never signs in', await silent.closed);
out('the rider is still connected', rider.socket.readyState === WebSocket.OPEN);
rider.socket.close();
await wsServer.close();
await httpServer.close();`,
      },
    ],
    nest: 'Nothing is prescribed: a gateway reads a token from the handshake in `handleConnection` (on plain ws from the query string) and a guard checks each message; a connection that never authenticates stays open, and pushes keep reaching it after its token expired.',
  },
  {
    id: 'relay',
    level: 'expert',
    principles: ['secure-by-default', 'defense-in-depth'],
    label: 'Rooms and broadcasts across pods',
    summary:
      'A connection lives on one pod. `.ws({ relay })` gives the server a `WsRelay`: `broadcast` and `toRoom` then publish to the relay, and every pod, this one included, takes the message and sends it to its own connections; `send(connectionId, ...)` stays on this pod, so a user is reached on any pod through a room the user’s connections join (`riders.<id>`). `pubsubRelay(options?)` of `@leyyo/websocket-pubsub` is the relay over a connection of `@leyyo/pubsub` (`PubsubRelay`): one channel per service, `<service>.ws-message-sent`, on ws and on Socket.IO alike; `PubsubRelayOptions` takes `pubsub` (a connection by name, DI token or itself; `main` by default), `channel` and `isUnsignedAllowed`. Delivery is at most once, like the sockets: a message for sockets that are gone is not worth keeping. What arrives goes to browsers, so the relay is signed: with `WS_RELAY_KEY` (32 bytes or more, the same on every pod; `WS_RELAY_PREVIOUS_KEY` while a rotation runs) every message is signed with `hubSigning` of `@leyyo/core` and one without a valid signature is dropped, at most one warning a minute. A relay without the key does not start: `leyyo.websocket.pubsub.missing-relay-key`, which fails the start of the server. Only on a single-tenant private network opt in to an unsigned relay (`WS_RELAY_IS_UNSIGNED_ALLOWED=true` or `isUnsignedAllowed: true`, the option wins), which starts with the developer warning `leyyo.websocket.pubsub.relay.unsigned`. Every pod also checks the shape: only `type` (dotted kebab-case, not reserved), plain JSON `data` (at most 64 levels) and a text `room`, within `maxPayloadBytes`; anything else is dropped and logged (`relay message dropped`), never sent and never thrown. With a relay `broadcast` and `toRoom` refuse a type the pods would drop (`leyyo.websocket.invalid-type`). `wsServer.connectRelay()` starts the relay right after the mount (`WsServerHost` does it); one that cannot start because its pub/sub connection is down does not stop the start: it is tried again with a growing wait (1 s doubled up to 30 s, ±20 %) and meanwhile broadcasts reach only this pod, with a warning at most once a minute, while the health check reports `WsRelayUnavailableError`. A relay set up wrong (a `DeveloperError` from its start) fails the start and is not tried again.',
    examples: [
      {
        id: 'websocket-relay',
        title: 'A signed relay, and a message someone else published',
        intro:
          'One pod on the memory pub/sub: its own broadcast comes back through the relay; an unsigned message on the service’s channel reaches nobody. The key comes from the config, as `WS_RELAY_KEY` would.',
        kind: 'run',
        logs: false,
        code: `import { DeveloperError } from '@leyyo/core';
import { PubsubHost, pubsubs } from '@leyyo/pubsub';
import { PubsubMemory } from '@leyyo/pubsub/testing';
import { httpServer } from '@leyyo/server';
import { NodeHttpProvider } from '@leyyo/server-node';
import { testKit } from '@leyyo/test';
import { wsServer } from '@leyyo/websocket';
import { pubsubRelay } from '@leyyo/websocket-pubsub';
import { WebSocket, WsLibProvider } from '@leyyo/websocket-ws';

const app = await testKit.app({
  classes: [PubsubHost],
  http: false,
  config: { WS_RELAY_KEY: 'k'.repeat(40) },
  setup: () => void PubsubMemory.configure({}).attach(),
});
const until = async (check: () => boolean) => { for (let i = 0; i < 400 && !check(); i++) await new Promise((r) => setTimeout(r, 5)); };

const relay = pubsubRelay();
out('the channel', relay.channel);
const http = NodeHttpProvider.create().http({ port: 0, host: '127.0.0.1', contextPath: 'rentals' }).attach();
WsLibProvider.create().ws({ path: '/ws', relay }).attach();
httpServer.mount({ controllers: [] });
wsServer.mount({ controllers: [] });
await wsServer.connectRelay();
const { port } = await http.listen();

const got: string[] = [];
const socket = new WebSocket(\`ws://127.0.0.1:\${port}/rentals/ws\`);
socket.on('message', (raw) => got.push(String(raw)));
await new Promise((resolve) => socket.once('open', resolve));
await new Promise((r) => setTimeout(r, 20));

await wsServer.broadcast('prices.price-changed', { perHourCents: 450 });
await until(() => got.length === 1);
await pubsubs.get().publish(relay.channel, { data: { type: 'prices.price-changed', data: { perHourCents: 0 } } });
await new Promise((r) => setTimeout(r, 50));
out('what the browser got', got);
try {
  await wsServer.broadcast('Prices', {});
} catch (e) {
  out('a type the pods would drop', (e as DeveloperError).code);
}
socket.close();
await wsServer.close();
await httpServer.close();
await app.stop();`,
      },
      {
        id: 'websocket-relay-setup',
        title: 'main.ts with a relay on Redis',
        intro: 'Every pod of the service gets the same `WS_RELAY_KEY`.',
        kind: 'code',
        code: `import { PUBSUB_REDIS_CONFIG, PubsubRedis } from '@leyyo/pubsub-redis';
import { pubsubRelay } from '@leyyo/websocket-pubsub';
import { WsLibProvider } from '@leyyo/websocket-ws';

PubsubRedis.configure(PUBSUB_REDIS_CONFIG).attach();
WsLibProvider.create().ws({ path: '/ws', relay: pubsubRelay() }).attach();
// another connection or channel:
// pubsubRelay({ pubsub: 'events', channel: 'rentals.ws-message-sent' })

// anywhere in the service, on whichever pod:
await wsServer.toRoom(\`riders.\${rental.riderId}\`, 'rentals.rental-ended', rental);`,
        result:
          'WS_RELAY_KEY=<32 bytes or more>, WS_RELAY_PREVIOUS_KEY=<the old key, during a rotation>; without a key the start fails with leyyo.websocket.pubsub.missing-relay-key.',
      },
    ],
    nest: '`@socket.io/redis-adapter` carries Socket.IO rooms across pods and trusts everything on its channels; plain ws (platform-ws) has no rooms at all, so a team builds rooms and a Redis fan-out by hand.',
  },
  {
    id: 'limits',
    level: 'expert',
    principles: ['defense-in-depth', 'secure-by-default'],
    label: 'Limits a client cannot break',
    summary:
      'The same limits hold on every provider, in `.ws(...)` (`WsOptions`). `maxPayloadBytes` (1 MB): a larger message closes the connection (1009). `maxMessagesInFlight` (32): one message more while that many handlers of the connection run closes it (1008), so one client cannot pin the event loop. `maxBufferedBytes` (4 MB): a send that would leave more waiting to go out (a client that reads slower than it is sent to) closes it (1013; Socket.IO disconnects) instead of buffering without end. `allowedOrigins`: without a list only a browser whose `Origin` names the upgrade’s `Host` connects (a client without `Origin`, not a browser, connects either way), so a page of another site cannot open a socket with the user’s cookies; the ws provider answers the upgrade with 403. `pingIntervalMs` (30 000): the heartbeat, a ping frame a browser answers without its code seeing it; a connection that missed the last one is closed. A path that is not kebab-case segments is `leyyo.websocket.invalid-path` and an `authTimeoutMs` that is not a whole number of 0 or more `leyyo.websocket.invalid-auth-timeout`, when the provider is created.',
    examples: [
      {
        id: 'websocket-limits',
        title: 'A page of another site, a large frame, a flood',
        intro: 'Small limits, so the example stays short.',
        kind: 'run',
        logs: false,
        code: `import { NoInput, Output } from '@leyyo/core';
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

const http = NodeHttpProvider.create().http({ port: 0, host: '127.0.0.1', contextPath: 'rentals' }).attach();
WsLibProvider.create()
  .ws({ path: '/ws', allowedOrigins: ['https://app.velo.example'], maxPayloadBytes: 256, maxMessagesInFlight: 2 })
  .attach();
httpServer.mount({ controllers: [] });
wsServer.mount({ controllers: [SlowSocket] });
const { port } = await http.listen();
const url = \`ws://127.0.0.1:\${port}/rentals/ws\`;

const outcome = (socket: InstanceType<typeof WebSocket>) =>
  new Promise<string>((resolve) => {
    socket.on('unexpected-response', (_request, response) => resolve(\`refused with \${response.statusCode}\`));
    socket.on('open', () => resolve('open'));
    socket.on('error', () => undefined);
  });
const closeOf = (socket: InstanceType<typeof WebSocket>) => new Promise<number>((resolve) => socket.on('close', (code) => resolve(code)));

out('Origin https://evil.example', await outcome(new WebSocket(url, { origin: 'https://evil.example' })));
const app = new WebSocket(url, { origin: 'https://app.velo.example' });
out('Origin https://app.velo.example', await outcome(app));
app.close();

const large = new WebSocket(url);
await outcome(large);
large.send(JSON.stringify({ type: 'reports.build', data: 'x'.repeat(1_000) }));
out('a frame over 256 bytes', await closeOf(large));

const flood = new WebSocket(url);
await outcome(flood);
for (let i = 1; i <= 3; i++) flood.send(JSON.stringify({ type: 'reports.build', id: String(i) }));
out('three messages, two may run', await closeOf(flood));

try {
  WsLibProvider.create('second').ws({ path: 'Live' }).attach();
} catch (e) {
  out('a path that is not kebab-case', (e as { code: string }).code);
}
await wsServer.close();
await httpServer.close();`,
      },
    ],
    nest: 'Payload size is a library option (`maxPayload`, `maxHttpBufferSize`); limits on handlers in flight and on buffered bytes are not there, and the origin check is Socket.IO’s `cors` or code in `handleConnection`.',
  },
  {
    id: 'contexts',
    level: 'expert',
    principles: ['single-source'],
    label: 'Contexts, correlation and language',
    summary:
      "A connection runs in a context of kind `ws`, opened at the upgrade with the correlation id of the upgrade’s headers (or a new one) and the trace of its `traceparent`; each message runs in a fork of it (`asl.fork('ws', ...)`), with the connection’s values and an id of its own. The call fields of `wsCall` (`WsCallFields`, after the OpenTelemetry conventions) are in every log line: `wsCall.path` (the mounted path, `url.path`) and `wsCall.connectionId`, written by the connection, and `wsCall.event`, the type of the running message, written only for a type that has a handler; none is propagated. The upgrade request is `CALL_REQUEST` of every message, in the handler context, so a caller middleware reads its headers for every message. The W3C `baggage` header sets context fields only from a trusted caller: `isBaggageTrusted` of `.ws(...)` when set, else `PROPAGATION_TRUSTED_KINDS` of `@leyyo/core` (none by default). An answer names the locale of its texts in `language` (`{ data, language }`, a frame of the ws provider next to `data`) only when it carries such texts: an error whose message the error texts wrote, or data of a message whose middleware set a language (`@CallerLanguage` of `@leyyo/caller-language` from the upgrade’s `Accept-Language`). A type no handler takes runs the application’s `ws` enrichers (`pipeline.use(...)`, or the `pipeline` of `wsServer.mount`) before its `MessageNotFoundError`, which then comes in the same language.",
    examples: [
      {
        id: 'websocket-contexts',
        title: 'What a message knows about itself',
        intro:
          'The upgrade carries `correlation-id: c-7f3a91`; the ids the server made are compared, not shown.',
        kind: 'run',
        logs: false,
        code: `import { asl, CALL_REQUEST, defineNamespace, NoInput, Output, token, type HandlerContext } from '@leyyo/core';
import { httpServer } from '@leyyo/server';
import { NodeHttpProvider } from '@leyyo/server-node';
import { OnConnect, OnMessage, WS_CONNECTION, wsCall, WsController, wsServer } from '@leyyo/websocket';
import { WebSocket, WsLibProvider } from '@leyyo/websocket-ws';

const FQN = defineNamespace('velo.rentals');

const RIDER = token<string>(FQN.of('Rider'));

@WsController()
class TraceSocket {
  @OnConnect()
  @NoInput()
  connected(): void {
    asl.set(RIDER, 'u-42');
  }

  @OnMessage('debug.context')
  @NoInput()
  @Output('Record<string, unknown>')
  context(_input: undefined, ctx: HandlerContext): Record<string, unknown> {
    return {
      correlationId: asl.correlationId,
      rider: asl.get(RIDER),
      path: wsCall.path,
      event: wsCall.event,
      isConnectionId: wsCall.connectionId === ctx.get(WS_CONNECTION).id,
      userAgent: ctx.get(CALL_REQUEST).headers['user-agent'],
      isConnectionInAsl: asl.find(WS_CONNECTION) !== undefined,
    };
  }
}

const http = NodeHttpProvider.create().http({ port: 0, host: '127.0.0.1', contextPath: 'rentals' }).attach();
WsLibProvider.create().ws({ path: '/ws' }).attach();
httpServer.mount({ controllers: [] });
wsServer.mount({ controllers: [TraceSocket] });
const { port } = await http.listen();

const socket = new WebSocket(\`ws://127.0.0.1:\${port}/rentals/ws\`, {
  headers: { 'correlation-id': 'c-7f3a91', 'user-agent': 'velo-app/3.2' },
});
const answers: unknown[] = [];
socket.on('message', (raw) => answers.push(JSON.parse(String(raw)).data));
await new Promise((resolve) => socket.once('open', resolve));
socket.send(JSON.stringify({ type: 'debug.context', id: '1' }));
socket.send(JSON.stringify({ type: 'debug.context', id: '2' }));
for (let i = 0; i < 400 && answers.length < 2; i++) await new Promise((r) => setTimeout(r, 5));
out('the first message', answers[0]);
out('the second sees the same', JSON.stringify(answers[0]) === JSON.stringify(answers[1]));
socket.close();
await wsServer.close();
await httpServer.close();`,
      },
    ],
    nest: 'The socket object is passed around; correlation ids and async local storage (nestjs-cls) are set up by hand per message.',
  },
  {
    id: 'shutdown',
    level: 'expert',
    principles: ['graceful-degradation'],
    label: 'Shutdown that drains the sockets',
    summary:
      '`WsServerHost` puts the server into the lifecycle: on `@OnReady` it mounts the controllers, starts the provider on the upgrades of its path and the relay; on `@OnDrain` it calls `wsServer.close()`, which stops the relay, stops taking messages, waits for the message handlers still running, closes every connection with 1001 (going away), waits for their `@OnDisconnect` handlers and stops the provider. The waits share one bound, `drainTimeoutMs` (10 000 ms): a handler or a relay still running after it is logged and left behind. The provider waits at most `closeTimeoutMs` (5 000 ms) for the close handshakes and cuts the rest. So clients see 1001 and reconnect to another pod, and no handler runs after the drain against a pool a later `@OnDrain` or `@OnShutdown` hook closed. A handler may close the server itself (`await wsServer.close()`): the close waits for every other handler, never for the one that called it.',
    examples: [
      {
        id: 'websocket-shutdown',
        title: 'A deploy stops the pod while a report is built',
        intro: 'The handler still running finishes and answers; then the client sees 1001.',
        kind: 'run',
        logs: false,
        code: `import { NoInput, Output } from '@leyyo/core';
import { httpServer } from '@leyyo/server';
import { NodeHttpProvider } from '@leyyo/server-node';
import { OnDisconnect, OnMessage, WsController, wsServer } from '@leyyo/websocket';
import { WebSocket, WsLibProvider } from '@leyyo/websocket-ws';

const steps: string[] = [];

@WsController()
class ReportSocket {
  @OnMessage('reports.build')
  @NoInput()
  @Output('string')
  async build(): Promise<string> {
    steps.push('handler started');
    await new Promise((r) => setTimeout(r, 100));
    steps.push('handler finished');
    return 'report ready';
  }

  @OnDisconnect()
  disconnected(): void {
    steps.push('@OnDisconnect');
  }
}

const http = NodeHttpProvider.create().http({ port: 0, host: '127.0.0.1', contextPath: 'rentals' }).attach();
WsLibProvider.create().ws({ path: '/ws', drainTimeoutMs: 2_000 }).attach();
httpServer.mount({ controllers: [] });
wsServer.mount({ controllers: [ReportSocket] });
const { port } = await http.listen();

const socket = new WebSocket(\`ws://127.0.0.1:\${port}/rentals/ws\`);
socket.on('message', (raw) => steps.push(\`client got \${JSON.parse(String(raw)).data}\`));
const closed = new Promise<number>((resolve) => socket.on('close', (code) => resolve(code)));
await new Promise((resolve) => socket.once('open', resolve));
socket.send(JSON.stringify({ type: 'reports.build', id: '1' }));
await new Promise((r) => setTimeout(r, 30));
steps.push('drain');
await wsServer.close();
steps.push(\`client closed with \${await closed}\`);
out('in order', steps);
await httpServer.close();`,
      },
    ],
    nest: '`enableShutdownHooks` closes the gateway’s server; open connections are cut and handlers still running are not awaited.',
  },
  {
    id: 'operations',
    level: 'expert',
    principles: ['12f-11'],
    label: 'Health, metrics and endpoints',
    summary:
      '`WsServerHost` registers a non-critical health check, `websocket-<name>` (the provider’s name, its technology by default: `websocket-ws-lib`), through `healthChecks` of `@leyyo/core`; it runs `wsServer.assertReady(name)`, which fails with `WsServerUnavailableError` (503) while no server takes connections (not mounted, or closing) and with `WsRelayUnavailableError` (503) while a relay is set up but has not started. `wsMetrics` measures through `metricFactory` of `@leyyo/core`, so the metrics show on `/infra/metrics` once `@leyyo/app-infra` is imported: `websocket_connections` (a gauge, by `connection`, the provider’s name: `ws-lib` or `socket-io` unless it was given one) and `websocket_messages_total` (by `type` and `result`, `ok` or `error`); a type no handler takes is counted as `unknown`, so a client never makes a label of its own. `wsServer.mount` also reports the path and every `@OnMessage` type on the hub as call endpoints (`callEndpointTool` of `@leyyo/core`, area `websocket`, role `server`, tech the provider’s `library`: `ws` or `socket.io`): the path for the connection, observed with the first one, and each type with the type in `method`, observed with its first message. Types no handler takes and the types the server sends out are not reported; counts and durations are in the metrics.',
    examples: [
      {
        id: 'websocket-operations',
        title: 'The check before and after the mount, and two messages counted',
        intro: '`testTool.infra().plug()` stands for `@leyyo/app-infra`.',
        kind: 'run',
        logs: false,
        code: `import { NoInput, Output } from '@leyyo/core';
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

const infra = testTool.infra().plug(); // stands for @leyyo/app-infra
const http = NodeHttpProvider.create().http({ port: 0, host: '127.0.0.1', contextPath: 'rentals' }).attach();
const ws = WsLibProvider.create().ws({ path: '/ws' }).attach(); // its name is its technology, ws-lib
const check = () => {
  try {
    wsServer.assertReady(ws.name);
    return 'up';
  } catch (e) {
    return (e as Error).name;
  }
};
out(\`websocket-\${ws.name} before the mount\`, check());
httpServer.mount({ controllers: [] });
wsServer.mount({ controllers: [FleetSocket] });
const { port } = await http.listen();
out(\`websocket-\${ws.name} after the mount\`, check());

const socket = new WebSocket(\`ws://127.0.0.1:\${port}/rentals/ws\`);
const answers: unknown[] = [];
socket.on('message', (raw) => answers.push(JSON.parse(String(raw)).type));
await new Promise((resolve) => socket.once('open', resolve));
socket.send(JSON.stringify({ type: 'fleet.count', id: '1' }));
socket.send(JSON.stringify({ type: 'fleet.random', id: '2' }));
for (let i = 0; i < 400 && answers.length < 2; i++) await new Promise((r) => setTimeout(r, 5));
socket.close();
await new Promise((r) => setTimeout(r, 30));
out('websocket_messages_total', infra.metrics.get('websocket_messages_total')?.calls.map((c) => c.labels).sort((a, b) => String(a['type']).localeCompare(String(b['type']))));
out('websocket_connections', infra.metrics.get('websocket_connections')?.calls.map((c) => ({ op: c.op, labels: c.labels })));
await wsServer.close();
out('while closed', check());
await httpServer.close();`,
      },
    ],
    nest: 'No list of gateway events at runtime beyond `DiscoveryService`; metrics come from a community package and code per gateway.',
  },
  {
    id: 'own-provider',
    level: 'guru',
    principles: ['solid-o', 'solid-d'],
    label: 'A provider of your own',
    summary:
      'A provider of the `ws` area extends `WsProvider` (one per process; the area requires an `http-server` provider): it sets `library` (the `tech` of its call endpoints) and `native`, passes its technology, name and the `WsOptions` of `.ws(...)` to the base, which checks them and keeps `path`, `maxPayloadBytes`, `pingIntervalMs`, `credentialHeaders`, `relay`, `isBaggageTrusted`, `maxMessagesInFlight`, `maxBufferedBytes`, `closeTimeoutMs`, `drainTimeoutMs`, and reads `authTimeoutMs` and `isAuthRequired` from the setup or `WsConfig`. It writes two methods. `start(http, fullPath, sessions)` registers the upgrade of `fullPath` with `http.addUpgrade({ path, handle })` (an HTTP provider that cannot upgrade refuses it) and, for each connection, calls `sessions.open(socket, handshake)` with a `WsSocket` (`send(type, data)`, `close(code?, reason?)`) and the `WsHandshake` (`handshakeOf(request)` builds it from a Node request); the `WsSession` it gets back takes each message, `receive({ type, data, answer? })` (a `WsInbound`; `answer` gets a `WsAnswer`, `{ data }` or `{ error }`, with `language` when given), and `closed(code, reason)`. `close()` stops taking connections; the server has closed the open ones by then. The provider checks the origin (`isOriginAllowed`), the payload size and the buffered bytes; handlers, contexts, rooms, limits in flight and errors are the server’s. Its setup is a `WsSetup` (or a subclass with the library’s own method, as `WsLibSetup` and `SocketIoSetup` are), created with a `ProviderFactory`. The shared tests of `@leyyo/websocket/testing/suite` check a provider against a real port (below).',
    examples: [
      {
        id: 'websocket-own-provider',
        title: 'A provider over an in-process channel',
        intro:
          'It opens no socket, so it runs on the memory HTTP server; a channel of the process stands for the library and its client.',
        kind: 'run',
        logs: false,
        code: `import { Field, Input, NotFoundError, Output, type ProviderFactory } from '@leyyo/core';
import { MemoryHttpProvider, type HttpServerProvider } from '@leyyo/server';
import { OnMessage, WsController, WsProvider, wsServer, WsSetup, type WsAnswer, type WsSessions, type WsSetupOptions } from '@leyyo/websocket';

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

  start(_http: HttpServerProvider, fullPath: string, sessions: WsSessions): void {
    this.started = fullPath; // a library would call http.addUpgrade({ path: fullPath, handle }) here
    this.sessions = sessions;
  }
  started = '';

  close(): Promise<void> {
    return Promise.resolve();
  }
}

class BikeId {
  @Field('leyyo.core.PlainText') bikeId!: string;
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

MemoryHttpProvider.create().http({ contextPath: 'rentals' }).attach();
const provider = ChannelProvider.create().ws({ path: '/live' }).attach();
wsServer.mount({ controllers: [BikeSocket] });
out('started on', provider.started);

const pushed: unknown[] = [];
const session = provider.sessions!.open(
  { send: (type, data) => void pushed.push({ type, data }), close: (code) => void pushed.push({ closed: code }) },
  { path: '/rentals/live', query: {}, headers: {} },
);
const ask = (type: string, data: unknown) =>
  new Promise<WsAnswer>((resolve) => session.receive({ type, data, answer: resolve }));
await new Promise((r) => setTimeout(r, 10));
out('bikes.lock b-17', await ask('bikes.lock', { bikeId: 'b-17' }));
const missing = await ask('bikes.lock', { bikeId: 'b-99' });
out('bikes.lock b-99', 'error' in missing ? { name: missing.error.name, params: missing.error.params } : missing);
await wsServer.broadcast('fleet.changed', { bikes: 120 });
out('pushed to the connection', pushed);
session.closed(1000, '');
await wsServer.close();`,
      },
    ],
    nest: 'A custom `WebSocketAdapter` (`create`, `bindClientConnect`, `bindMessageHandlers`, `close`), which also decides the message shape.',
  },
  {
    id: 'testing',
    level: 'guru',
    label: 'Testing sockets and providers',
    summary:
      "A handler is a method: a unit test calls it, or `testKit.app(...).call(Socket, 'method', input)` runs it through its pipeline. A test of the server mounts it as the examples here do, on a port the system picks (`port: 0`), with the client of the library, and closes it after: `wsServer.close()`, then `wsServer.$testReset()` forgets the handlers and the connections (`testResets.$testRun()` of `@leyyo/core` does both, and `wsMetrics.$testReset()`). A provider of the area runs the shared suites of `@leyyo/websocket/testing/suite` against a real port with the node HTTP provider: `wsSuite(file, attach, attachHttp, connect)` checks answers, errors, contexts, rooms, relays, limits, language and shutdown, and `wsAuthSuite(...)` the authentication with `isAuthRequired` and a deadline, in a test file of its own since one process holds one server. `connect(url, headers)` gives a `SuiteClient` (`request`, `emit`, `next`, `closed`, `hasCloseCodes`, `close`) of the provider’s own client (`SuiteConnect`). The suites need Vitest.",
    examples: [
      {
        id: 'websocket-testing',
        title: 'The tests of a provider',
        intro: 'What `@leyyo/websocket-ws` runs; `connect` wraps the ws client in a `SuiteClient`.',
        kind: 'code',
        source: 'websocket-mono/workspaces/ws/test/ws-lib.test.ts',
        code: `import { NodeHttpProvider } from '@leyyo/server-node';
import { wsSuite } from '@leyyo/websocket/testing/suite';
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
    what: 'compiles the handlers of every controller (or `controllers`) and starts the provider; `pipeline` and the options of `compileHandler`; `WsServerHost` does it',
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
    when: 'an `@OnMessage` type that is not dotted kebab-case or is reserved; with a relay, a type `broadcast` / `toRoom` would drop',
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
