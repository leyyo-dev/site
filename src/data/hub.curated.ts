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
        title: 'A rentals service joins the hub',
        intro:
          '`central` stands for the transport; in production it is `brokerHookTransport(...)` or `httpHookTransport(...)` (below). The boxes show what reached it: the declared loggers (of its own; leyyo’s are listed too) and the channels it listens to.',
        kind: 'run',
        logs: false,
        code: `import { config, envSource, hub, logger } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';
import { hubAreas } from '@leyyo/app-hub';
import { logLevels } from '@leyyo/log-levels';

// The variables of the deploy; the central application signs with the same key.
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

// main.ts: the areas the service takes part in, then its transport
logLevels.install();
hubAreas.logger(logLevels);
hubAreas.errors();
const central = testTool.transport();
hub.use(central);

logger.named('velo.shop.PriceService').info('price table loaded'); // the loggers used so far are declared
await hub.start(); // the lifecycle calls it after the ready hooks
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
      'What comes down is a signed message on a channel of an area: `logger.levels-changed` with the levels and a reason. Every pod of the service applies it (`broadcast`), without a restart, and keeps it until the next change. A pod that starts later asks for the current levels first, so it does not miss what was set before it (`HUB_LOGGER_SHOULD_FETCH_ON_START`). The change is written before it applies, at `warn`, under `leyyo.audit`, a logger the hub can never silence.',
    examples: [
      {
        id: 'hub-change',
        title: 'Debug for the price service, for one ticket',
        intro:
          'The hub of the example above; `central.deliver` is a message the central application sends. The two audit lines are written before the change applies.',
        kind: 'run',
        code: `import { hub, hubSigning } from '@leyyo/core';
import type { RecordingTransport } from '@leyyo/core/testing';
import { logLevels } from '@leyyo/log-levels';

const central = hub.transport as RecordingTransport; // hide
out('before', logLevels.match('velo.shop.PriceService'));

const change = { version: 1, levels: { 'velo.shop.PriceService': 'debug' }, reason: 'ticket 4711' };
await central.deliver('logger.levels-changed', await hubSigning.sign('logger.levels-changed', change));

out('after', logLevels.match('velo.shop.PriceService'));`,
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
      'Anyone who can write to the broker could otherwise change every service, so a message from the central application is signed with `HUB_SIGNING_KEY` and checked before its area sees it. The signature travels in the `$signature` field of the data (`HUB_SIGNATURE_FIELD`); the key is a shared HMAC secret of at least 32 bytes (`MIN_HUB_KEY_BYTES`), or an Ed25519 pair: then the central application holds the private key and a service only the public one (`HUB_VERIFY_KEY`), so a service that leaks its key can sign nothing. A message is dropped when it is unsigned, changed after signing, signed for another channel or with another key, older than `HUB_SIGNATURE_MAX_AGE_MS` (five minutes) or seen before; each reason (`unsigned`, `bad-signature`, `unknown-key`, `replayed`, ...) is logged once a minute, never per message, so the message signed for another channel, a `bad-signature` too, adds no line below. A key rotates without downtime: the old one stays in `HUB_PREVIOUS_SIGNING_KEY` while the new one rolls out. An area may have its own key (`HUB_LOGGER_SIGNING_KEY`, ...) when another publisher sends it, and what a service sends up is signed with `HUB_REPORT_KEY`, never with the key of the commands. Signing runs on WebCrypto, the one crypto every runtime has (Node.js, Workers, Deno, Bun), and WebCrypto is async only: `hubSigning.sign`, `open`, `signReport`, `openReport` and `keyIdOf` return promises, so put `await` in front of them. The signatures are byte for byte those of `node:crypto`. A package that reports up on its own uses `hubSigning.sendReport(transport, channel, data)`: without `HUB_REPORT_KEY` it sends at once, so unsigned reports keep their order. The hub reads every key at start (`keyIdOf`), so a bad key still stops the start, not the first message. A hub that listens (an area with downstream channels or a resync, and a transport for it) with no key to check them (`HUB_VERIFY_KEY`, `HUB_SIGNING_KEY` or a key of its own area) would take commands from anyone who can publish to the transport: in production (`DEPLOY_ENV`, else `NODE_ENV`, is `production`) the start stops with the `DeveloperError` `leyyo.core.hub.signature.required` from `hub.start()`; elsewhere it stays the warning `leyyo.core.hub.signature.none`, and a local run (`IS_LOCAL=true`) neither stops nor warns, also with `DEPLOY_ENV=production`. A shared HMAC key passes in production with the warning `leyyo.core.hub.signature.shared`; the central application should sign with an Ed25519 private key and the services hold its public key. Why it stops instead of warning: a warning is read after the fact, while an unsigned command channel is open from the first second, and anyone who reaches the broker could silence every service’s logs.',
    examples: [
      {
        id: 'hub-signatures',
        title: 'Six messages, one applied',
        intro: 'Each is delivered as the broker would; only the signed one changes the level.',
        kind: 'run',
        code: `import { hub, hubSigning } from '@leyyo/core';
import type { RecordingTransport } from '@leyyo/core/testing';
import { logLevels } from '@leyyo/log-levels';

const central = hub.transport as RecordingTransport; // hide
const channel = 'logger.levels-changed';
const change = { version: 2, levels: { 'velo.shop.PriceService': 'trace' }, reason: 'ticket 4712' };
const signed = await hubSigning.sign(channel, change);

await central.deliver(channel, change); // unsigned
await central.deliver(channel, { ...signed, levels: { '*': 'silent' } }); // changed after signing
await central.deliver(channel, await hubSigning.sign('config.values-changed', change)); // for another channel
await central.deliver(channel, await hubSigning.sign(channel, change, { current: 'x'.repeat(40) })); // another key
out('level', logLevels.match('velo.shop.PriceService').level);

await central.deliver(channel, signed);
out('level', logLevels.match('velo.shop.PriceService').level);

await central.deliver(channel, signed); // the same again`,
      },
    ],
    nest: 'No signatures: whoever can publish to the topic a service reads can change it.',
  },
  {
    id: 'watched',
    level: 'scale',
    label: 'Errors the central application watches',
    summary:
      'With `hubAreas.errors()` and `HUB_ERRORS_CAN_WATCH=true`, the central application names the errors it wants to hear of (`errors.watch-changed`: an FQN, a prefix `velo.shop.*`, or `*`), and every pod sends each such error up as it is created, as `errors.raised`: its name, message and params as they leave the service (never its sensitive values), the pod and the correlation id. A flood never floods the hub: the first error of a name goes up at once, the others of its window (`HUB_ERRORS_WINDOW_MS`, 10 s by default) are counted and sent as one message with `count` and `firstAt`, at most `HUB_ERRORS_MAX_PER_SECOND` (20) messages a second over all names.',
    examples: [
      {
        id: 'hub-watched',
        title: 'Fifty refused rentals in a moment',
        intro:
          'The central application watches `BikeTakenError`; the window is 300 ms here. The coupon error is watched by nobody and stays home. The box shows what went up: the first error at once, the 49 others as one message (with a `firstAt` time, left out here).',
        kind: 'run',
        logs: false,
        code: `import { ConflictError, defineNamespace, ErrorDef, hub, hubSigning } from '@leyyo/core';
import type { RecordingTransport } from '@leyyo/core/testing';

const FQN = defineNamespace('velo.shop');

@ErrorDef(FQN, { message: 'Bike {{bikeId}} is taken' })
class BikeTakenError extends ConflictError {}
@ErrorDef(FQN, { message: 'Coupon {{code}} expired' })
class CouponExpiredError extends ConflictError {}

const central = hub.transport as RecordingTransport; // hide
await central.deliver('errors.watch-changed', await hubSigning.sign('errors.watch-changed', { version: 1, on: ['velo.shop.BikeTakenError'] }));
const before = central.sent.length; // hide

for (let index = 1; index <= 50; index++) {
  new BikeTakenError({ bikeId: \`b-\${index}\` });
}
new CouponExpiredError({ code: 'SPRING' });

await new Promise((resolve) => setTimeout(resolve, 700)); // past the window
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
      'The hub runs on what the services already have. Over a broker (`brokerHookTransport` of `@leyyo/broker`: Kafka, RabbitMQ, NATS, ...), a downstream channel is a topic every pod reads with a group of its own (`broadcast`) or one group for the service (`shared`), and a request waits for its answer on a reply topic. Over HTTP (`httpHookTransport` of `@leyyo/http`), sends and requests are `POST`s to the central application and channels are polled (every 5 s by default), for a service without a broker. An area may use another transport than the default, for a central application of its own (the config server). Every call of the hub to its transport is limited by `HUB_CALL_TIMEOUT_MS` (10 s): a central application that does not answer never holds up the start of a service; the hub goes on in the background and tries again with growing waits.',
    examples: [
      {
        id: 'hub-transports',
        title: 'main.ts of a service in production',
        intro: 'One default transport; one area on a transport of its own.',
        kind: 'code',
        source: 'Written for this page, from broker-mono and http-mono `hook-transport.ts`',
        result:
          'logger and errors talk over the broker named bus; config talks over HTTP to the config server; a pod that starts while one of them is down starts anyway and joins when it is back',
        code: `import { hub } from '@leyyo/core';
import { brokerHookTransport, brokers } from '@leyyo/broker';
import { HttpClient, httpHookTransport } from '@leyyo/http';

// the default transport: the broker the services already use
hub.use(brokerHookTransport(brokers.get('bus')));

// config from the config server, polled over HTTP; no correlation id leaves with it
const configServer = new HttpClient({ baseUrl: 'http://config.velo.internal', shouldSendCorrelationId: false });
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
        title: 'The price table, changed from the central application',
        intro:
          'The hub of the examples above is stopped first: an area joins before the hub starts. Its own transport keeps the price area apart from the default one.',
        kind: 'run',
        logs: false,
        code: `import { hub, hubSigning, type HookTransport } from '@leyyo/core';

await hub.stop(); // hide

// A transport of your own: in memory here; a real one speaks its protocol.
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

// The area, registered by a package at import.
let table = { version: 0, rows: 0 };
const apply = (data: unknown) => {
  const next = data as typeof table;
  if (next.version > table.version) table = { version: next.version, rows: next.rows };
};
hub.area({
  name: 'prices',
  declare: () => ({ currencies: ['EUR', 'TRY'] }),
  channels: [{ channel: 'prices.table-changed', mode: 'broadcast', apply }],
  resync: { channel: 'prices.table', isOn: () => true, request: () => ({ service: 'rentals' }), apply },
});

// main.ts of the application
const prices = new PriceServerTransport();
hub.use(prices, { areas: ['prices'] });
await hub.start();

out('table', table);
out('sent', prices.sent.map((m) => m.channel));

// the central application sends a change, then an older one arrives late
const tableChanged = prices.handlers.get('prices.table-changed');
await tableChanged?.(await hubSigning.sign('prices.table-changed', { version: 4, rows: 250 }));
await tableChanged?.(await hubSigning.sign('prices.table-changed', { version: 2, rows: 10 }));

out('table', table);
await hub.stop(); // hide`,
      },
      {
        id: 'hub-replies',
        title: 'Replies of a request, over a transport without statuses',
        intro:
          'What the broker transport sends back on its reply topic: a 4xx error as it is, anything else as a bare 500, each with its `status` beside the error, since the error’s own `$` params never travel and a caller that does not know the class still keeps a client status.',
        kind: 'run',
        logs: false,
        code: `import { hookReplyTool, NotFoundError } from '@leyyo/core';

const found = hookReplyTool.ok({ version: 4, rows: 250 });
out('found', found);

const missing = hookReplyTool.fail(new NotFoundError('No price table for TRY'));
out('missing', missing);

const broken = hookReplyTool.fail(new Error('connection to 10.0.4.9 refused'));
out('broken', broken);`,
      },
      {
        id: 'hub-replies-unwrap',
        title: 'The caller reads the reply',
        intro: 'The error comes back as its class.',
        kind: 'run',
        logs: false,
        code: `import { hookReplyTool, NotFoundError } from '@leyyo/core';

const found = hookReplyTool.ok({ version: 4, rows: 250 }); // hide
const missing = hookReplyTool.fail(new NotFoundError('No price table for TRY')); // hide
out('table', hookReplyTool.unwrap(found));

try {
  hookReplyTool.unwrap(missing);
} catch (e) {
  if (e instanceof NotFoundError) {
    out('error', e.message);
  }
}

out('isReply', hookReplyTool.isReply({ version: 4 }));`,
      },
    ],
    nest: 'A microservice transport of `@nestjs/microservices` with handlers of your own; what is signed, versioned and fetched at start is code of your own.',
  },
  {
    id: 'reports',
    level: 'scale',
    label: 'What a service reports: connections and endpoints',
    summary:
      'Besides the areas, every service tells the central application what it is made of, as metadata, never measurements (no counts, durations or values of the work). Every data source (sql, cache, broker, bucket, ...) sends `opened` when a connection opens, with the driver, how it was configured (`given`: `options` or `config`, and where each config key came from) and its resolved options, a secret only as an HMAC digest (`sourceHookTool.digest`), so two services that share a password show equal digests without anyone seeing it; and `closed` with how long it was open. `sourceHooks.hook(value)` takes them for every data source of the process at once; `value` is a hook object or a transport, told apart by `isHookTransport` (an object with `send`, `request` and `consume`; a plain hook is not one). The messaging areas (broker, queue, pubsub, MQTT) also report their endpoints through `messagingHookTool`: a `role` of `MessagingRoleItems` (`reader`, `writer`) on a `target`, with a `kind` of `MessagingKindItems`: `declared` in code, `observed` at its first message, `assigned` by its driver (a Kafka rebalance), `paused` and `resumed` by a command. The transports report call endpoints the same way (`callEndpointTool`): a `role` of `CallRoleItems` (`server`, `client`), a `kind` of `CallKindItems` (`declared`, `observed`), a template as `target` (`/rentals/:rentalId`), never a filled-in URL. A declared endpoint is sent again every 7 days, an observed one when it was used since; there is no stop event, the central application ages what it has not seen. Reporting never waits for or fails the work; a message costs one boolean write.',
    examples: [
      {
        id: 'hub-reports',
        title: 'A connection opens and closes',
        intro:
          'A hook of every data source, on an in-memory cache; with a transport instead, each event goes on its channel (`cache.opened`).',
        kind: 'run',
        logs: false,
        code: `import { sourceHooks } from '@leyyo/core';
import { CacheHost, cache } from '@leyyo/cache';
import { CacheMemory } from '@leyyo/cache/testing';
import { testKit } from '@leyyo/test';

const heard: unknown[] = [];
const hook = {
  opened: (e: { area: string; tech: string; name: string; given: string; fields: object }) =>
    void heard.push({ event: 'opened', area: e.area, tech: e.tech, name: e.name, given: e.given, fields: e.fields }),
  closed: (e: { name: string }) => void heard.push({ event: 'closed', name: e.name }),
};

const app = await testKit.app({
  classes: [CacheHost],
  setup: () => {
    sourceHooks.hook(hook);
    CacheMemory.configure({ prefix: 'bikes' }).attach();
  },
});
await cache.get().set('rate:b-17', '9', 600);
await app.stop();
sourceHooks.$testReset(); // hide

out('heard', heard);`,
      },
      {
        id: 'hub-reports-digest',
        title: 'A password, as it goes up',
        intro:
          'Two services with the same password show the same digest; nobody sees the password.',
        kind: 'run',
        logs: false,
        code: `import { sourceHookTool } from '@leyyo/core';

const digest = sourceHookTool.digest('velo-db-password', { id: 'k-2026', secret: 'a digest key of the platform' });
out('digest', digest);`,
      },
    ],
    nest: 'Nothing reports what a service connects to or which routes it serves; a registry of services is kept by hand or read from the gateway.',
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
        title: 'The policy of orders.order-created',
        intro: 'The services are named here; a base asks for the service it runs in.',
        kind: 'run',
        logs: false,
        code: `import { DeveloperError, messagingPolicyTool } from '@leyyo/core';

// in @velo/orders-types
const OrderCreated = {
  target: 'orders.order-created',
  owner: 'order-service',
  access: { writers: ['import-service'], readers: ['billing-service', 'mail-service'] },
  category: 'order',
} as const;

out('name', messagingPolicyTool.nameOf(OrderCreated));
out('import-service writes', messagingPolicyTool.isAllowed(OrderCreated, 'writer', 'import-service'));
out('stock-service reads', messagingPolicyTool.isAllowed(OrderCreated, 'reader', 'stock-service'));

try {
  messagingPolicyTool.checkDeclared('broker', OrderCreated, 'reader'); // this service is no reader of the list
} catch (e) {
  out('error', (e as DeveloperError).code);
}`,
      },
      {
        id: 'hub-policies-commands',
        title: 'A pause command and the reader it names',
        intro:
          'A base registers how its area pauses; the command matches readers by the fields it gives.',
        kind: 'run',
        logs: false,
        code: `import { messagingCommandTool } from '@leyyo/core';

messagingCommandTool.register('velo-broker', { pause: () => {}, resume: () => {} });

const reader = { source: 'main', target: 'orders.order-created', group: 'billing-service.invoices' };
out('every reader of the topic', messagingCommandTool.matches({ target: 'orders.order-created' }, reader));
out('another group', messagingCommandTool.matches({ group: 'mail-service.receipts' }, reader));

out('pause', messagingCommandTool.pauseOf('velo-broker', reader));`,
      },
    ],
    nest: 'The microservice transports of Nest know no owner or readers of a topic, and pausing a consumer is the client library’s own call, made by hand on each pod.',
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
