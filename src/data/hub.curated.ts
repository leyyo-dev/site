/**
 * The hub page (`/hub/`), in four parts: turning the hub on and changing a level from the
 * central application; the signatures, watched errors and the transports of production; an area of
 * your own on a transport of your own. The transport of the examples is the in-memory one of the
 * test kit (`testTool.transport()`), standing for the broker or the HTTP connection the hub runs
 * on; the examples share one process, so the later ones take it back with `hub.transport`. Each
 * example's code is shown as it is written here and run as it is by
 * `npm run examples:generate hub` (`commands/examples.cjs`); its outputs go into
 * `hub.generated.json`. The page draws them `natural` (`src/components/natural.ts`): each
 * `out('label', expr);` is shown as `console.log(expr);`; what an example reads back from the
 * recording transport is hidden (`// hide`) and shown in the output boxes.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const HUB_SECTIONS: readonly PiiSink[] = [
  {
    id: 'start',
    level: 'build',
    label: 'Turning the hub on',
    summary:
      'A service takes part in the hub with two things in `main.ts`: the areas it wants (`hubAreas.logger(logLevels)`, `hubAreas.errors()`, ...), and one transport, `hub.use(transport)`. When the application starts, after its ready hooks, the hub listens to the channels of each area, asks the central application for the current state where the area says so, and sends what the service has (`logger.declared`: its loggers). Without a transport nothing runs and nothing breaks: a service that is not part of a hub starts as before. An area that changes what a service does listens only once the deploy turns it on.',
    examples: [
      {
        id: 'hub-start',
        title: 'Let the ops console reach the rentals service',
        intro:
          'Velo’s ops team built a small console to turn up logging and watch errors across services, and the rentals service was the first to join. Two things in `main.ts` do it: the areas it takes part in, and one transport. The deploy sets the signing key the console signs with and turns the two areas on (hidden). `central` stands for the transport; in production it is `brokerHookTransport(...)` or `httpHookTransport(...)` (below). The boxes show what reached the console: the loggers the service declared (its own; leyyo’s are listed too) and the channels it now listens to.',
        kind: 'run',
        logs: false,
        code: `// src/main.ts
import { config, envSource, hub, logger } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing'; // hide
import { hubAreas } from '@leyyo/app-hub';
import { logLevels } from '@leyyo/log-levels';

// hide-start
config.load({
  sources: [
    envSource({
      env: {
        HUB_SIGNING_KEY: 'velo-hub-signing-key-of-32-bytes-at-least',
        HUB_LOGGER_CAN_SET_LEVELS: 'true',
        HUB_ERRORS_CAN_WATCH: 'true',
        HUB_ERRORS_WINDOW_MS: '300',
        HUB_LOGGER_SHOULD_FETCH_ON_START: 'false',
        HUB_ERRORS_SHOULD_FETCH_ON_START: 'false',
      },
    }),
  ],
});
// hide-end

// the console may set log levels and watch errors
logLevels.install();
hubAreas.logger(logLevels);
hubAreas.errors();

const central = testTool.transport(); // hide
hub.use(central); // in production: the broker the services already use

logger.named('velo.shop.PriceService').info('price table loaded'); // the loggers used so far are declared
await hub.start(); // hide
// hide-start
const declared = central.sent.find((m) => m.channel === 'logger.declared')?.data as { service: string; loggers: string[] };
out('sent: logger.declared', { service: declared.service, loggers: declared.loggers.filter((n) => n.startsWith('velo.')) });
out('listens to', Object.fromEntries(central.modes));
// hide-end`,
      },
    ],
    nest: 'Nothing like it: each running service is changed by a new deploy, or by a config server and a reload written for each one.',
  },
  {
    id: 'change',
    level: 'build',
    label: 'A level changed from the central application',
    summary:
      'What comes down is a signed message on a channel of an area: `logger.levels-changed` with the levels and a reason. Every pod of the service applies it (`broadcast`), without a restart, and keeps it until the next change. A level may have an end: with `{ level, expiresAt }` (milliseconds since the epoch) in place of the level every pod ends it itself at that moment, also while the central application is away (`@leyyo/log-levels` 2.0.21 or later; an older one rejects it). The same message carries `callLevels`, the levels for calls that match (`{ when, logger?, level, ttlMs, sample? }`): a list replaces the call rules set before it, and a message without it keeps them. A pod that starts later asks for the current levels first, so it does not miss what was set before it (`HUB_LOGGER_SHOULD_FETCH_ON_START`). The change is written before it applies, at `warn`, under `leyyo.audit`, a logger the hub can never silence.',
    examples: [
      {
        id: 'hub-change',
        title: 'Turn on debug for one service while a rider waits',
        intro:
          'A rider wrote in (ticket 4711): the app showed one price and charged another. Support needed the price service’s debug lines, now, not after a deploy. From the console, ops set `debug` on that one logger; every pod applied it without a restart. The hub is the one of the example above; `central.deliver` is the message the console sends. The two audit lines are written before the change applies, so the record never misses one.',
        kind: 'run',
        code: `// what the ops console sends
import { hub, hubSigning } from '@leyyo/core';
import type { RecordingTransport } from '@leyyo/core/testing';
import { logLevels } from '@leyyo/log-levels';

const central = hub.transport as RecordingTransport; // hide
out('before', logLevels.match('velo.shop.PriceService'));

const change = { version: 1, levels: { 'velo.shop.PriceService': 'debug' }, reason: 'ticket 4711' };
await central.deliver('logger.levels-changed', await hubSigning.sign('logger.levels-changed', change));

out('after', logLevels.match('velo.shop.PriceService')); // source: ota, set from the hub`,
      },
    ],
    nest: 'A level is set at start (`app.useLogger([...])`); a change is a deploy.',
  },
  {
    id: 'signatures',
    principles: ['defense-in-depth'],
    level: 'scale',
    label: 'Signed messages, and what is dropped',
    summary:
      'Anyone who can write to the broker could otherwise change every service, so a message from the central application is signed with `HUB_SIGNING_KEY` and checked before its area sees it. The signature travels in the `$signature` field of the data (`HUB_SIGNATURE_FIELD`); the key is a shared HMAC secret of at least 32 bytes (`MIN_HUB_KEY_BYTES`), or an Ed25519 pair: then the central application holds the private key and a service only the public one (`HUB_VERIFY_KEY`), so a service that leaks its key can sign nothing.\n\n**What is dropped.** A message is dropped when it is unsigned, changed after signing, signed for another channel or with another key, older than `HUB_SIGNATURE_MAX_AGE_MS` (five minutes) or seen before (a message is remembered by the SHA-256 of what its signature covers, never by how the signature is spelled, so the same signature sent again with padding or in the other base64 alphabet is still `replayed`); each reason (`unsigned`, `bad-signature`, `unknown-key`, `replayed`, ...) is logged once a minute, never per message, so the message signed for another channel, a `bad-signature` too, adds no line below.\n\n**Keys, rotation and signing.** A key rotates without downtime: the old one stays in `HUB_PREVIOUS_SIGNING_KEY` while the new one rolls out. An area may have its own key when another publisher sends it: `HUB_LOGGER_SIGNING_KEY`, `HUB_ERRORS_SIGNING_KEY`, `HUB_ERROR_REPORTS_SIGNING_KEY` and `HUB_CONFIG_SIGNING_KEY` sign the channels `logger.*`, `errors.*`, `error-reports.*` and `config.*` instead of `HUB_SIGNING_KEY` (a service holds the public key of each pair), so a key that leaks or is rotated is one area’s, and an area without one is signed with `HUB_SIGNING_KEY`; and what a service sends up is signed with `HUB_REPORT_KEY`, never with the key of the commands. Signing runs on WebCrypto, the one crypto every runtime has (Node.js, Workers, Deno, Bun), and WebCrypto is async only: `hubSigning.sign`, `open`, `signReport`, `openReport` and `keyIdOf` return promises, so put `await` in front of them. The signatures are byte for byte those of `node:crypto`. A package that reports up on its own uses `hubSigning.sendReport(transport, channel, data)`: without `HUB_REPORT_KEY` it sends at once, so unsigned reports keep their order.\n\n**The start check.** The hub reads every key at start (`keyIdOf`), so a bad key still stops the start, not the first message. A hub that listens (an area with downstream channels or a resync, and a transport for it) with no key to check them (`HUB_VERIFY_KEY`, `HUB_SIGNING_KEY` or a key of its own area) would take commands from anyone who can publish to the transport: in production (`deployment.environment`: `DEPLOY_ENV`, else `NODE_ENV`, and `production` while neither is set, so a deployment that forgot both counts too) the start stops with the `DeveloperError` `leyyo.core.hub.signature.required` from `hub.start()`, and a command that still reaches a process without a key there is refused as `unsigned` (`hubSigning.openCommand`, which the hub and the scheduler use for their commands; `open` stays for what services send up); elsewhere it stays the warning `leyyo.core.hub.signature.none`, and a local run (`IS_LOCAL=true`) neither stops nor warns, also with `DEPLOY_ENV=production`. A shared HMAC key passes in production with the warning `leyyo.core.hub.signature.shared`; the central application should sign with an Ed25519 private key and the services hold its public key. Why it stops instead of warning: a warning is read after the fact, while an unsigned command channel is open from the first second, and anyone who reaches the broker could silence every service’s logs.',
    examples: [
      {
        id: 'hub-signatures',
        title: 'What a pen tester on the broker could do: nothing',
        intro:
          'Before the hub went to production, Velo’s pen tester got write access to the broker and tried what an attacker would: an unsigned message, a signed one with the levels swapped for `silent`, a signature made for another channel, one made with a key of their own, and a real message sent twice. Each is delivered as the broker would. Only the genuine message changed the level; the drops are logged by reason, once a minute, never per message.',
        kind: 'run',
        code: `// what reached the rentals service
import { hub, hubSigning } from '@leyyo/core';
import type { RecordingTransport } from '@leyyo/core/testing';
import { logLevels } from '@leyyo/log-levels';

const central = hub.transport as RecordingTransport; // hide
const channel = 'logger.levels-changed';
const change = { version: 2, levels: { 'velo.shop.PriceService': 'trace' }, reason: 'ticket 4712' };
const signed = await hubSigning.sign(channel, change);

// the tester's attempts
await central.deliver(channel, change); // unsigned
await central.deliver(channel, { ...signed, levels: { '*': 'silent' } }); // silence everything
await central.deliver(channel, await hubSigning.sign('config.values-changed', change)); // signed for another channel
await central.deliver(channel, await hubSigning.sign(channel, change, { current: 'x'.repeat(40) })); // their own key
out('level', logLevels.match('velo.shop.PriceService').level); // still debug

// the console's real message
await central.deliver(channel, signed);
out('level', logLevels.match('velo.shop.PriceService').level);

await central.deliver(channel, signed); // replayed by the tester`,
      },
    ],
    nest: 'No signatures: whoever can publish to the topic a service reads can change it.',
  },
  {
    id: 'watched',
    level: 'scale',
    label: 'Errors the central application watches',
    summary:
      'With `hubAreas.errors()` and `HUB_ERRORS_CAN_WATCH=true`, the central application names the errors it wants to hear of (`errors.watch-changed`: an FQN, a prefix `velo.shop.*`, or `*`), and every pod sends each such error up as it is created, as `errors.raised`: its name, message and params as they leave the service (never its sensitive values), the pod and the correlation id. A flood never floods the hub: the first error of a name goes up at once, the others of its window (`HUB_ERRORS_WINDOW_MS`, 10 s by default) are counted and sent as one message with `count` and `firstAt`, at most `HUB_ERRORS_MAX_PER_SECOND` (20) messages a second over all names. A watched name is an error’s FQN, a prefix ending with `.*` (which covers the prefix itself too) or `*`, read by `nameMatcher` of `@leyyo/core` like the logger levels and the error reports; the area `error-reports` changes which errors go to an outside tracker the same way.',
    examples: [
      {
        id: 'hub-watched',
        title: 'Hear about double bookings without drowning in them',
        intro:
          'On the first sunny Saturday a school class tried to rent the same row of bikes at once. Ops had asked the console to watch `BikeTakenError`, and got two messages, not fifty: the first error at once, the 49 others counted in one (with a `firstAt` time, left out here). The coupon error is watched by nobody and stays home. The window is 300 ms here, 10 s by default.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/rental.errors.ts
import { ConflictError, defineNamespace, ErrorDef, hub, hubSigning } from '@leyyo/core';
import type { RecordingTransport } from '@leyyo/core/testing';

const FQN = defineNamespace('velo.shop');

@ErrorDef(FQN, { message: 'Bike {{bikeId}} is taken' })
class BikeTakenError extends ConflictError {}
@ErrorDef(FQN, { message: 'Coupon {{code}} expired' })
class CouponExpiredError extends ConflictError {}

const central = hub.transport as RecordingTransport; // hide
// the console: "tell me when a bike is taken"
await central.deliver('errors.watch-changed', await hubSigning.sign('errors.watch-changed', { version: 1, on: ['velo.shop.BikeTakenError'] }));
const before = central.sent.length; // hide

// src/rentals/rental.service.ts: the class, all at once
for (let index = 1; index <= 50; index++) {
  new BikeTakenError({ bikeId: \`b-\${index}\` });
}
new CouponExpiredError({ code: 'SPRING' }); // nobody watches it

await new Promise((resolve) => setTimeout(resolve, 700)); // hide
// hide-start
const raised = central.sent.slice(before).filter((m) => m.channel === 'errors.raised');
out(
  'sent: errors.raised',
  raised.map((m) => {
    const { name, message, count } = m.data as { name: string; message: string; count?: number };
    return { name, message, count };
  }),
);
// hide-end`,
      },
    ],
    nest: 'An error tracker (Sentry and the like) hears every error of every service, configured per service; choosing which ones while the services run is its own console.',
  },
  {
    id: 'transports',
    level: 'scale',
    label: 'The transport, in production',
    summary:
      "The hub runs on what the services already have. Over a broker (`brokerHookTransport` of `@leyyo/broker`: Kafka, RabbitMQ, NATS, ...), a downstream channel is a topic every pod reads with a group of its own (`broadcast`) or one group for the service (`shared`), and a request waits for its answer on a reply topic. Over HTTP (`httpHookTransport` of `@leyyo/http`), sends and requests are `POST`s to the central application and channels are polled (every 5 s by default), for a service without a broker; its client is the application’s, and for a central application of the same system it is `audience: 'internal'` (or has a `tokenProvider`), since a client without a token is taken for a third party’s: the refusals of the central application would lose their class, and its 401 would read as a 502. An area may use another transport than the default, for a central application of its own (the config server). Every call of the hub to its transport is limited by `HUB_CALL_TIMEOUT_MS` (10 s): a central application that does not answer never holds up the start of a service; the hub goes on in the background and tries again with growing waits.",
    examples: [
      {
        id: 'hub-transports',
        title: 'Run the hub on the broker you already have',
        intro:
          'Velo’s services already share a Kafka cluster, so the hub rides on it; nothing new to run. Config is the exception: it comes from Velo’s config server, which speaks HTTP, so that one area gets a transport of its own.',
        kind: 'code',
        source: 'Written for this page, from broker-mono and http-mono `hook-transport.ts`',
        result:
          'logger and errors talk over the broker named bus; config talks over HTTP to the config server; a pod that starts while one of them is down starts anyway and joins when it is back',
        code: `// src/main.ts
import { hub } from '@leyyo/core';
import { brokerHookTransport, brokers } from '@leyyo/broker';
import { HttpClient, httpHookTransport } from '@leyyo/http';

// the default transport: the broker the services already use
hub.use(brokerHookTransport(brokers.get('bus')));

// config from the config server, polled over HTTP. It is Velo's own, so the client says internal:
// a client with no token counts as a third party's, and a refusal would come back as a bare status
const configServer = new HttpClient({ baseUrl: 'https://config.velo.internal', audience: 'internal' });
hub.use(httpHookTransport(configServer, { pollMs: 5000 }), { areas: ['config'] });`,
      },
    ],
    nest: 'A message bus of your own per concern, or a config server with its own client.',
  },
  {
    id: 'own-area',
    level: 'extend',
    label: 'An area of your own, on a transport of your own',
    summary:
      'A package that wants to be changed from a central application registers an area at import, `hub.area({ name, declare, channels, resync })`, and attaches nothing: the application decides whether the hub runs. `declare` is what goes up at start as `{name}.declared`; each channel says its mode and what to do with an item (a failure is logged and the item dropped); `resync` asks for the whole state when a pod starts. The hub checks the signatures before the area sees anything, and skips nothing for the area: versions are its own business. A transport is any object with `send`, `request` and `consume` (`isHookTransport` checks the shape); a package keeps what comes down inside the process with local events, so its own code knows no transport. A transport with no error status of its own (a broker’s reply topic) answers a request with `hookReplyTool`: `ok(data)`, or `fail(error)`, which sends a 4xx error, or a 5xx one whose class is shown, as its public JSON in the language of the call and anything else as a bare `InternalServerError`, so nothing of it leaves the process; the other side calls `unwrap(reply)`, which answers the data or throws the error revived as its class, and `isReply(value)` tells a reply from other data.',
    examples: [
      {
        id: 'hub-own-area',
        title: 'Push a new price table to every pod',
        intro:
          'Velo’s pricing team publishes a new price table a few times a season, and every rentals pod should pick it up without a deploy. The pricing package registers an area for it, and the application connects it to the pricing server with a transport of its own. A pod that starts asks for the current table first; a change sent later wins, and an old one that arrives late is ignored. The transport is in memory here; a real one speaks the server’s protocol. The hub of the examples above is stopped first (hidden): an area joins before the hub starts.',
        kind: 'run',
        logs: false,
        code: `// src/pricing/price-server.transport.ts
import { hub, hubSigning, type HookTransport } from '@leyyo/core';

await hub.stop(); // hide

class PriceServerTransport implements HookTransport {
  readonly sent: { channel: string; data: object }[] = [];
  readonly handlers = new Map<string, (data: unknown) => Promise<void>>();
  async send(channel: string, data: object): Promise<void> {
    this.sent.push({ channel, data });
  }
  async request<R>(channel: string): Promise<R> {
    return (await hubSigning.sign(channel, { version: 3, rows: 240 })) as R; // the central application signs its answers
  }
  async consume(channel: string, handler: (data: unknown) => Promise<void>): Promise<() => Promise<void>> {
    this.handlers.set(channel, handler);
    return async () => {
      this.handlers.delete(channel);
    };
  }
}

// node_modules/@velo/pricing/prices.area.ts: registered at import
let table = { version: 0, rows: 0 };
const apply = (data: unknown) => {
  const next = data as typeof table;
  if (next.version > table.version) table = { version: next.version, rows: next.rows }; // versions are the area's business
};
hub.area({
  name: 'prices',
  declare: () => ({ currencies: ['EUR', 'TRY'] }),
  channels: [{ channel: 'prices.table-changed', mode: 'broadcast', apply }],
  resync: { channel: 'prices.table', isOn: () => true, request: () => ({ service: 'rentals' }), apply },
});

// src/main.ts
const prices = new PriceServerTransport();
hub.use(prices, { areas: ['prices'] });
await hub.start();

out('table', table); // asked for at the start
out('sent', prices.sent.map((m) => m.channel));

// the pricing team publishes version 4; a stale version 2 arrives after it
const tableChanged = prices.handlers.get('prices.table-changed');
await tableChanged?.(await hubSigning.sign('prices.table-changed', { version: 4, rows: 250 }));
await tableChanged?.(await hubSigning.sign('prices.table-changed', { version: 2, rows: 10 }));

out('table', table);
await hub.stop(); // hide`,
      },
      {
        id: 'hub-replies',
        title: 'Answer a request over Kafka without leaking the database address',
        intro:
          'The pricing server answers the pods’ requests over a Kafka reply topic, which has no HTTP status. A table that does not exist should reach the caller as a 404; a database failure must not carry `10.0.4.9` out of the process. The reply sends a 4xx error as it is and anything else as a bare 500, each with its `status` beside the error, since the error’s own `$` params never travel and a caller that does not know the class still keeps a client status.',
        kind: 'run',
        logs: false,
        code: `// pricing server: src/tables/table.handler.ts
import { hookReplyTool, NotFoundError } from '@leyyo/core';

const found = hookReplyTool.ok({ version: 4, rows: 250 });
out('found', found);

const missing = hookReplyTool.fail(new NotFoundError('No price table for TRY'));
out('missing', missing);

// what the database driver threw
const broken = hookReplyTool.fail(new Error('connection to 10.0.4.9 refused'));
out('broken', broken); // nothing of it left the process`,
      },
      {
        id: 'hub-replies-unwrap',
        title: 'Read the reply as if it were a local call',
        intro:
          'On the rentals side, the pod unwraps the reply: the table, or the error thrown again as its class, so a `catch` for `NotFoundError` works as it would for a local call.',
        kind: 'run',
        logs: false,
        code: `// src/pricing/price-table.client.ts
import { hookReplyTool, NotFoundError } from '@leyyo/core';

const found = hookReplyTool.ok({ version: 4, rows: 250 }); // hide
const missing = hookReplyTool.fail(new NotFoundError('No price table for TRY')); // hide
out('table', hookReplyTool.unwrap(found));

try {
  hookReplyTool.unwrap(missing);
} catch (e) {
  if (e instanceof NotFoundError) {
    out('e.message', e.message); // no TRY table yet: fall back to EUR
  }
}

out('isReply', hookReplyTool.isReply({ version: 4 })); // plain data, not a reply`,
      },
    ],
    nest: 'A microservice transport of `@nestjs/microservices` with handlers of your own; what is signed, versioned and fetched at start is code of your own.',
  },
  {
    id: 'reports',
    level: 'scale',
    label: 'What a service reports: connections and endpoints',
    summary:
      'Besides the areas, every service tells the central application what it is made of, as metadata, never measurements (no counts, durations or values of the work). Every data source (sql, cache, broker, bucket, ...) sends `opened` when a connection opens, with the driver, how it was configured (`given`: `options` or `config`, and where each config key came from) and its resolved options, a secret only as an HMAC digest (`sourceHookTool.digest`), so two services that share a password show equal digests without anyone seeing it; and `closed` with how long it was open. `sourceHooks.hook(value)` takes them for every data source of the process at once; `value` is a hook object or a transport, told apart by `isHookTransport` (an object with `send`, `request` and `consume`; a plain hook is not one). The messaging areas (broker, queue, pubsub, MQTT) also report their endpoints through `messagingHookTool`: a `role` of `MessagingRoleItems` (`reader`, `writer`) on a `target`, with a `kind` of `MessagingKindItems`: `declared` in code, `observed` at its first message, `assigned` by its driver (a Kafka rebalance), `paused` and `resumed` by a command. The transports report call endpoints the same way (`callEndpointTool`): a `role` of `CallRoleItems` (`server`, `client`), a `kind` of `CallKindItems` (`declared`, `observed`), a template as `target` (`/rentals/:rentalId`), never a filled-in URL. A declared endpoint is sent again every 7 days, an observed one when it was used since; there is no stop event, the central application ages what it has not seen. Reporting never waits for or fails the work; a message costs one boolean write.\n\n**A report the other side did not take** (it is down while the service starts) is kept and sent again soon, not at the weekly refresh (`@leyyo/core` 2.0.332): after about 1 s, the wait doubling with jitter up to 30 s. Each try starts with one batch of 100 as a probe, so a side that is still down gets no flood. A report that fails while others get through goes behind them. One refused 20 times (a 4xx other than 401, 403, 408, 425 and 429, or any failure while others get through) waits for the weekly refresh, with a warning (`@leyyo/core` 2.0.333); a side that is down is tried without end. A transport that does not answer within `HUB_CALL_TIMEOUT_MS` counts as failed. An outage is one warning for all its reports, with their number and the first five, and one `info` line once they went out. It holds for the call endpoints and the messaging endpoints alike; the other reports are still dropped on failure.\n\n**Nothing without a consumer.** While nothing takes the endpoints (no transport of the hub for the area `calls` or the default; for a messaging area no hook on its set, on a source or on the connection), nothing is kept, sent, timed or logged (`@leyyo/core` 2.0.271): no endpoint is remembered, no weekly timer starts, and a call or a message costs one number compare. Until then every endpoint was remembered and the declared ones were sent when the hub started; that backfill at `hub.start()` is gone. A consumer attached late takes what is declared and used from then on, and each area is read again from its own registry: `callEndpointTool.registerSource(area, role, () => endpoints)` and `messagingHookTool.registerSource(hooks, () => endpoints)`, which the HTTP server, the HTTP client, the gRPC server and client, the WebSocket server and the broker, queue, pub/sub and MQTT bases register. An area without a source is named in one developer warning, `leyyo.core.hub.endpoints.early` (attach the hub before the routes are mounted and the clients are made). A messaging connection that is closed gives no endpoints; one opened again gives its declared writers again. The weekly timer runs only while an endpoint is remembered and ends when the hub stops.',
    examples: [
      {
        id: 'hub-reports',
        title: 'See what each service connects to, without asking its team',
        intro:
          'When Velo moved its Redis, nobody was sure which services used it. Now every data source tells when a connection opens and closes, with the driver and how it was configured. A hook of every data source hears it here, on an in-memory cache standing for Redis; with a transport instead, each event goes on its channel (`cache.opened`). The app is started by the test kit (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/main.ts
import { sourceHooks } from '@leyyo/core';
import { CacheHost, cache } from '@leyyo/cache';
import { CacheMemory } from '@leyyo/cache/testing';
import { testKit } from '@leyyo/test'; // hide

const heard: unknown[] = [];
const hook = {
  opened: (e: { area: string; tech: string; name: string; given: string; fields: object }) =>
    void heard.push({ event: 'opened', area: e.area, tech: e.tech, name: e.name, given: e.given, fields: e.fields }),
  closed: (e: { name: string }) => void heard.push({ event: 'closed', name: e.name }),
};

const app = await testKit.app({ // hide
  classes: [CacheHost], // hide
  setup: () => { // hide
    sourceHooks.hook(hook);
    CacheMemory.configure({ prefix: 'bikes' }).attach();
  }, // hide
}); // hide
await cache.get().set('rate:b-17', '9', 600); // the service works as usual
await app.stop(); // hide
sourceHooks.$testReset(); // hide

out('heard', heard);`,
      },
      {
        id: 'hub-reports-digest',
        title: 'Find services sharing one database password',
        intro:
          'An audit asked which services still log in to the database with the same password. The reports carry a secret only as an HMAC digest: two services with the same password show the same digest, and nobody sees the password.',
        kind: 'run',
        logs: false,
        code: `// what a data source reports for its password
import { sourceHookTool } from '@leyyo/core';

const digest = sourceHookTool.digest('velo-db-password', { id: 'k-2026', secret: 'a digest key of the platform' });
out('digest', digest);`,
      },
    ],
    nest: 'Nothing reports what a service connects to or which routes it serves; a registry of services is kept by hand or read from the gateway.',
  },
  {
    id: 'services',
    level: 'scale',
    principles: ['single-source'],
    label: 'Which services run, and where',
    summary:
      "Since `@leyyo/app-hub` 2.0.35 a running service announces itself, so the central application knows which copies of which service run in which environment without asking a team or a cluster:\n\n```ts\n// src/main.ts\nhubAreas.service();\n```\n\n```dotenv\n# .env\nHUB_SERVICE_APPLICATION=billing\nHUB_SERVICE_COMPONENT=api\nHUB_SERVICE_ENVIRONMENT=prod-eu\n```\n\n- The service sends its `ServiceDeclaration` (`@leyyo/app-types` 2.0.8) on `service.declared`: `service`, `application`, `component`, `environment`, `instance`, `startedAt`, and `name` and `serviceVersion` when known. `instance` is `{pod}:{pid}`, so two processes of one host differ.\n- It goes up at start and again within every `HUB_SERVICE_INTERVAL_MS` (300000 by default, at least 60000), each wait up to a tenth shorter so pods started together drift apart. There is no stop message: a copy not heard from for two or three intervals has stopped.\n- The codes are never guessed from the name of the service: when `HUB_SERVICE_APPLICATION`, `HUB_SERVICE_COMPONENT` or `HUB_SERVICE_ENVIRONMENT` is missing, one warning at start names it, nothing is announced and the service still starts. `HUB_SERVICE_NAME` is optional.\n- While the hub is down the service runs on; when it is back, one announcement goes up, not one per interval missed.\n- Since `@leyyo/app-hub` 2.0.41 it carries `hub`: what of the hub the service uses (`hub.areas()` of `@leyyo/core` 2.0.331), each registered area with `isAttached` (a transport carries it) and its downstream and request channels with `isOn`. The manifest names every channel a package offers (kind `hub-area`); one that is not in `hub`, or is off, is not used by this service. What goes up (`{area}.declared`, ...) has no switch of its own: it goes when the area is attached.\n- Since `@leyyo/app-hub` 2.0.39 it carries `manifest: { digest }`, the content id of the manifest the service was built with (`systemInfo.manifestDigest`), which names what `leyyo sync manifest` published; the manifest itself never goes up. It is missing when the process does not run from its `dist` or runs a build older than its package.json.\n- The receiver opens it with `hubSigning.openReport('service.declared', data)`.",
    examples: [],
    nest: 'No counterpart: a NestJS service does not announce itself; which copies run is read from the cluster or a service registry.',
  },
  {
    id: 'hook-server',
    level: 'scale',
    label: 'The central application: a sample receiver of the hooks',
    summary:
      'The other side of the hook transports is a central application, and it is the product’s own. leyyo/playbook-mono ships a sample of it to read before writing one, `@leyyo/playbook-hook`: the other side of the HTTP transport, in memory, with one area, the scheduler. It is an example, not a product: it hears the scheduler’s events, logs them and sends one command (`trigger-job`); keeping the events, a panel, alerts, rules and several replicas are the work of the server you build (decided 2026-12-24). Since `@leyyo/http` 2.0.73 the routes are the contract `HookServerApi`, which a controller of the application’s own namespace extends (`@leyyo/server` 2.0.160 or later), with `HookMessageInput`, `HookPollInput` and `HookAckInput` as its inputs: `send` and `request` take a channel and its data, `poll` a channel, its mode, group and cursor, and `ack` is called only for a poll answered with `ids`. So an admin panel of any namespace serves `/leyyo/hooks`, and a log level or a config value changed there reaches the services over HTTP where there is no broker; the panel guards the routes with its own security, since whoever reaches them commands the services. Its parts: the three routes of `/leyyo/hooks`, the same for every area (`POST /leyyo/hooks/{channel}` takes an event, `POST .../request` answers a request, `GET /leyyo/hooks/{channel}?mode=&group=&instance=&after=` is the poll); `hookChannels`, which hands events to handlers (`onEvent`), requests to answers (`onRequest`) and commands to polls (`reserve`, `write`); a bounded log of each channel’s items and of the cursors of the shared polls; and `POST /scheduler/jobs/{job}/trigger`, a route of a panel where an operator runs a job of a service. `mode=broadcast` gives the items after `after` and the next `cursor`; `mode=shared` keeps one cursor per channel and group and moves it before answering, so each item reaches one poll of the group. A channel or a group the server forgot reads again from the oldest item kept: an item may come twice, never be skipped. What a service sends is wire data: check every field, and keep what you keep bounded by count or age, since pod names change on every deployment.\n\n**Services report, operators command.** The services send with `HOOK_TOKENS` or `HOOK_API_KEYS` and never send a command; only `HOOK_OPERATOR_TOKENS` and `HOOK_OPERATOR_API_KEYS` do. With no credentials the routes are open only on a developer machine (`IS_LOCAL=true`), elsewhere the start fails with `leyyo.playbook.hook.no-credentials`. A post to a command channel is `HookChannelReservedError` (403), whoever sends it. With `HUB_SIGNING_KEY` (Ed25519) every command and answer is signed and the services check them with `HUB_VERIFY_KEY`, dropping one older than 5 minutes; with `HUB_REPORT_KEY` an event or request without a valid report signature is `HookReportRefusedError` (401).\n\n**Memory, by design.** The channels live in one process: a restart loses the events, the commands and the cursors, and a second replica sees none of them. That is free in `development` and `test`; elsewhere the start fails with `leyyo.playbook.hook.memory-refused` unless `HOOK_MEMORY_REASON` says why it is enough (the setups with a reason page, /setup-reasons/). A server with replicas keeps the channels in a database: one sequence per channel without holes, and a group’s cursor moved atomically past the items before the answer.',
    examples: [
      {
        id: 'hub-hook-server',
        title: 'Point a service at the sample receiver',
        intro:
          'Velo’s team reads the sample before writing its own operations server. A scheduler pod reports to it over HTTP, and an operator runs a job of that pod from the sample’s route.',
        kind: 'code',
        code: `// src/main.ts of a service
import { HttpClient, httpHookTransport } from '@leyyo/http';
import { scheduler } from '@leyyo/scheduler';

const hooks = httpHookTransport(
  new HttpClient({
    baseUrl: hookConfig.baseUrl, // http://localhost:7250/playbook-hook, from a config section
    timeoutMs: 3000,
    shouldSendCorrelationId: false,
    headers: { 'Api-Key': hookConfig.apiKey },
  }),
  { pollMs: 5000 },
);
scheduler.hook(hooks);`,
        result:
          'The sample logs the scheduler’s events, and its trigger route, called with an operator’s key, sends the run-job command to the pod.',
      },
    ],
    nest: 'There is no such server to compare; a team that builds one writes its own routes, polls and tables.',
  },
  {
    id: 'policies',
    level: 'extend',
    label: 'Topic policies and paused readers',
    summary:
      'The owner of a topic writes its policy in code, next to its declaration, usually in its `{name}-types` package: `{ target, owner, access: { writers, readers }, isSensitive, category }`. Everywhere a target is given (a subscribe, a publish, `@OnEvent`), the policy may be given instead, and the bases of the messaging areas check it with `messagingPolicyTool`: `nameOf` and `policyOf` read a target given either way (`policyOf` of a plain name is `undefined`), `isAllowed(policy, role, service)` answers for a service (the owner may always write; without a list any service may), `checkDeclared` refuses a reader or a writer declared in code outside the policy (`leyyo.core.messaging.not-allowed`), and `warnUsed` warns once per target and role about a message read or written at run time outside it, which still goes. It is a guardrail against mistakes; the broker’s ACLs are the protection. The central application pauses and resumes readers through the hub: a base registers how its area does it with `messagingCommandTool.register(area, control)`, `matches(command, reader)` says whether a command names a reader (a field left out matches every reader; the service and the pod are checked too), and `pauseOf(area, reader)` answers the pause that holds, which a reader that starts later asks for. The commands come through `MessagingArea` of `@leyyo/app-hub` (`hubAreas.messaging()`), and only for the areas `HUB_MESSAGING_COMMANDS` lists; without it nothing is ever paused. The other areas of `hubAreas` are classes of the same package too: `LoggerArea` (`hubAreas.logger`) and `ConfigArea` (`hubAreas.config`, which also reports the result of every section on `config.results`).',
    examples: [
      {
        id: 'hub-policies',
        title: 'Say who may read the new-order topic',
        intro:
          'Order events carry riders’ addresses, and Velo found a stock service reading them “just to count”. The orders team now writes the topic’s policy next to its declaration: the import service may write, billing and mail may read. The services are named here; a base asks for the service it runs in.',
        kind: 'run',
        logs: false,
        code: `// @velo/orders-types: src/order-created.topic.ts
import { type DeveloperError, messagingPolicyTool } from '@leyyo/core';

const OrderCreated = {
  target: 'orders.order-created',
  owner: 'order-service',
  access: { writers: ['import-service'], readers: ['billing-service', 'mail-service'] },
  category: 'order',
} as const;

out('name', messagingPolicyTool.nameOf(OrderCreated)); // the policy stands wherever the target does
out('import-service writes', messagingPolicyTool.isAllowed(OrderCreated, 'writer', 'import-service'));
out('stock-service reads', messagingPolicyTool.isAllowed(OrderCreated, 'reader', 'stock-service'));

// stock-service: src/stock/order-counter.ts, declaring itself a reader
try {
  messagingPolicyTool.checkDeclared('broker', OrderCreated, 'reader');
} catch (e) {
  out('(e as DeveloperError).code', (e as DeveloperError).code);
}`,
      },
      {
        id: 'hub-policies-commands',
        title: 'Pause the invoice reader while billing is fixed',
        intro:
          'Billing wrote wrong invoices for an hour, and the fix needed the order events to wait. A pause from the console names readers by the fields it gives: by topic it reaches billing’s invoice reader, by another group it does not. Velo’s broker base registers how its area pauses; nothing is paused yet, so the reader has no pause to ask for.',
        kind: 'run',
        logs: false,
        code: `// src/broker/velo-broker.base.ts
import { messagingCommandTool } from '@leyyo/core';

messagingCommandTool.register('velo-broker', { pause: () => {}, resume: () => {} }); // how this area pauses

const reader = { source: 'main', target: 'orders.order-created', group: 'billing-service.invoices' };
out('every reader of the topic', messagingCommandTool.matches({ target: 'orders.order-created' }, reader));
out('another group', messagingCommandTool.matches({ group: 'mail-service.receipts' }, reader));

out('pause', messagingCommandTool.pauseOf('velo-broker', reader)); // asked by a reader as it starts`,
      },
    ],
    nest: 'The microservice transports of Nest know no owner or readers of a topic, and pausing a consumer is the client library’s own call, made by hand on each pod.',
  },
  {
    id: 'platform-hooks',
    level: 'scale',
    principles: ['single-source', 'secure-by-default'],
    label: 'Security, holds and erasure over the hub',
    summary:
      "Three more conversations of the central application run on the same transport (`@leyyo/core` 2.0.328), each off until a setting turns it on:\n\n| Channel | Direction | What |\n| --- | --- | --- |\n| `security.declared` | up | what the service checks: permissions, roles, groups, scopes and gates, with their routes and fields (`accessCatalog` of `@leyyo/security`), at start and after a lazy class was loaded (`hub.redeclare('security')`) |\n| `security.revoked`, `security.revocations` | down to every pod, and asked at start | a session, a token or the loaded grants of a user taken back (`SECURITY_CAN_REVOKE_FROM_HUB=true`) |\n| `hold.changed`, `hold.list` | down to every pod, and asked at start and before a purge (`hub.refresh`) | records held back from deletion (`RecordHoldSettings.canHoldFromHub` of `@leyyo/entity`) |\n| `erasure.declared`, `erasure.requested`, `erasure.reported` | up, down to one pod of each service, up | the erasure of a person and its report (`ErasureSettings.canEraseFromHub`) |\n\n- A list of holds of a wrong shape makes the whole answer refused, and then nothing is removed for good.\n- `hold.changed` is heard by every pod, which keeps it, and by one pod of the service, which tells the audit trail.\n- No erasure report means the pod stopped or the report was lost: send the same request again, it does only what is left. The report holds the person’s id, so it is personal data.\n- `MemoryHub` of `@leyyo/common-testing` plays the central application in a test (the testing page).",
    examples: [],
    nest: 'No central application: each of these is a job, an admin endpoint or a script of its own per service.',
  },
];

/** The areas of the hub, for the table of "What it is": what goes up, what comes down. */
export const HUB_AREAS: readonly {
  area: string;
  setup: string;
  up: string;
  down: string;
  on: string;
}[] = [
  {
    area: 'logger',
    setup: '`hubAreas.logger(logLevels)`',
    up: 'the loggers the service uses',
    down: 'levels per logger name or prefix',
    on: '`HUB_LOGGER_CAN_SET_LEVELS`',
  },
  {
    area: 'error-reports',
    setup: '`hubAreas.errorReports(errorReports)`',
    up: 'nothing',
    down: 'the names of the errors reported to the outside tracker',
    on: '`HUB_ERROR_REPORTS_CAN_SET_RULES`',
  },
  {
    area: 'errors',
    setup: '`hubAreas.errors()`',
    up: 'the watched errors as they are created',
    down: 'the names of the errors to watch',
    on: '`HUB_ERRORS_CAN_WATCH`',
  },
  {
    area: 'config',
    setup: '`hubAreas.config(configChanges, settingsChanges)`',
    up: 'the schemas of its config and settings (secret fields marked)',
    down: 'values of config and settings',
    on: '`HUB_CONFIG_CAN_CHANGE`',
  },
  {
    area: '{area}-commands',
    setup: '`hubAreas.messaging()`',
    up: 'the readers it paused',
    down: 'pause and resume the readers of a broker, queue, pubsub or MQTT area',
    on: '`HUB_MESSAGING_COMMANDS`',
  },
  {
    area: 'sources',
    setup: 'every data source, with `hub.use`',
    up: 'each connection opened and closed (`sql.opened`, `cache.closed`)',
    down: 'nothing',
    on: 'always, once a transport is attached',
  },
];

/** The variables of the hub for the reference table: default and meaning, by variable. */
export const HUB_ENV_NOTES: Readonly<Record<string, { initial: string; text: string }>> = {
  HUB_SIGNING_KEY: {
    initial: 'none',
    text: 'The key the messages of the central application are signed with: an HMAC secret of 32 bytes or more, or an Ed25519 key in PEM. In production a hub that listens needs it or `HUB_VERIFY_KEY`, else the start stops (`leyyo.core.hub.signature.required`).',
  },
  HUB_PREVIOUS_SIGNING_KEY: {
    initial: 'none',
    text: 'The key before it, accepted while a rotation runs.',
  },
  HUB_VERIFY_KEY: {
    initial: 'none',
    text: 'The public Ed25519 key a service checks with, so it holds nothing that signs. In production a hub that listens needs it (or `HUB_SIGNING_KEY`), else the start stops (`leyyo.core.hub.signature.required`).',
  },
  HUB_PREVIOUS_VERIFY_KEY: {
    initial: 'none',
    text: 'The public key before it, during a rotation.',
  },
  HUB_REPORT_KEY: {
    initial: 'none',
    text: 'The key of what a service sends up; never the key of the commands.',
  },
  HUB_PREVIOUS_REPORT_KEY: {
    initial: 'none',
    text: 'The report key before it, during a rotation.',
  },
  HUB_SIGNATURE_MAX_AGE_MS: {
    initial: '300000',
    text: 'How old a signed message may be; an older one is dropped.',
  },
  HUB_CALL_TIMEOUT_MS: {
    initial: '10000',
    text: 'The longest one call of the hub to its transport may take; `0` without a limit.',
  },
  HUB_LOGGER_SHOULD_FETCH_ON_START: {
    initial: 'true',
    text: 'Take the levels set centrally when a pod starts.',
  },
  HUB_LOGGER_CAN_SET_LEVELS: {
    initial: 'false',
    text: 'Let the central application set levels; off, the channel is not listened to.',
  },
  HUB_LOGGER_SIGNING_KEY: {
    initial: 'none',
    text: 'An own key of the logger area, when another publisher sends it.',
  },
  HUB_LOGGER_PREVIOUS_SIGNING_KEY: { initial: 'none', text: 'Its key before, during a rotation.' },
  HUB_ERROR_REPORTS_SHOULD_FETCH_ON_START: {
    initial: 'true',
    text: 'Take the rules of the error reports set centrally when a pod starts.',
  },
  HUB_ERROR_REPORTS_CAN_SET_RULES: {
    initial: 'false',
    text: 'Let the central application choose which errors go to the outside tracker (`@leyyo/error`); off, the channel is not listened to.',
  },
  HUB_ERROR_REPORTS_SIGNING_KEY: {
    initial: 'none',
    text: 'An own key of the error reports area.',
  },
  HUB_ERROR_REPORTS_PREVIOUS_SIGNING_KEY: {
    initial: 'none',
    text: 'Its key before, during a rotation.',
  },
  HUB_ERRORS_SHOULD_FETCH_ON_START: {
    initial: 'true',
    text: 'Take the watched errors when a pod starts.',
  },
  HUB_ERRORS_CAN_WATCH: {
    initial: 'false',
    text: 'Let the central application name the errors to watch.',
  },
  HUB_ERRORS_MAX_WATCHED: {
    initial: '1000',
    text: 'The names watched at most; a name past it is skipped with a warning.',
  },
  HUB_ERRORS_WINDOW_MS: {
    initial: '10000',
    text: 'The errors of one name in a window go up as one message with `count`; `0` sends each on its own.',
  },
  HUB_ERRORS_MAX_PER_SECOND: {
    initial: '20',
    text: 'The `errors.raised` messages a pod sends at most a second.',
  },
  HUB_ERRORS_SIGNING_KEY: { initial: 'none', text: 'An own key of the errors area.' },
  HUB_ERRORS_PREVIOUS_SIGNING_KEY: { initial: 'none', text: 'Its key before, during a rotation.' },
  HUB_CONFIG_SHOULD_FETCH_ON_START: {
    initial: 'true',
    text: 'Take the values set centrally when a pod starts.',
  },
  HUB_CONFIG_CAN_CHANGE: {
    initial: 'false',
    text: 'Let the central application change config and settings values.',
  },
  HUB_CONFIG_SIGNING_KEY: {
    initial: 'none',
    text: 'An own key of the config area (the config server signs it).',
  },
  HUB_CONFIG_PREVIOUS_SIGNING_KEY: { initial: 'none', text: 'Its key before, during a rotation.' },
  HUB_MESSAGING_COMMANDS: {
    initial: 'none',
    text: 'The messaging areas whose readers take pause and resume: `broker;queue`.',
  },
};
