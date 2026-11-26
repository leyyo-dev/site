/**
 * The pub/sub page (`/pubsub/`), in four parts: a connection, channels and patterns,
 * subscribers and publishers, pub/sub or a broker; at most once and nothing kept, a slow
 * subscriber, a handler that takes too long, channel names and versions, the errors and an
 * optional connection, the drivers and environments, health and hooks; a driver of your own. The
 * examples run on `PubsubMemory` of `@leyyo/pubsub/testing` (nothing to install). Each example's
 * code is run as it is by `npm run examples:generate pubsub`
 * (`commands/examples.cjs`); its outputs go into `pubsub.generated.json`.
 *
 * The page draws the examples `natural` (`src/components/natural.ts`): each `out('label', expr);`
 * is shown as `console.log(expr);`, so an example reads as an application's code, one scenario
 * each; lines of the test harness end with `// hide`. Edge cases and misuse errors are told in
 * the summary.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const PUBSUB_SECTIONS: readonly PiiSink[] = [
  {
    id: 'connect',
    principles: ['12f-4'],
    level: 'beginner',
    label: 'A connection, channels and patterns',
    summary:
      'Pub/sub tells every listener at once that something changed: a price, a setting, an entry of a cache every pod keeps. Every subscriber receives every message published while it listens, at most once, and nothing is kept for later: a subscriber that was not listening never sees it. A connection is set up once in `main.ts` with its driver, `PubsubRedis.configure(PUBSUB_REDIS_CONFIG).attach()`; `PubsubHost` opens it at the start and closes it at the end. `publish(channel, { data })` sends; `subscribe({ channels, handler })` listens, to channels named `<domain>.<event-name>` or to patterns where `*` stands for one segment (`prices.*`). The correlation id and the data version travel as headers, and every message runs in a context of its own.',
    examples: [
      {
        id: 'pubsub-connect',
        title: 'Two pods hear a price change',
        intro:
          'The memory pub/sub of `@leyyo/pubsub/testing` stands for Redis, NATS or PostgreSQL, and the two subscriptions for two pods: one listens to the channel, one to a pattern.',
        kind: 'run',
        logs: false,
        code: `import { PubsubHost, pubsubs } from '@leyyo/pubsub';
import { PubsubMemory } from '@leyyo/pubsub/testing';
import { testKit } from '@leyyo/test';

// main.ts: PubsubRedis.configure(PUBSUB_REDIS_CONFIG).attach();
const app = await testKit.app({ classes: [PubsubHost], setup: () => { PubsubMemory.configure({}).attach(); } });
const bus = pubsubs.get();

// pod a
await bus.subscribe({
  channels: 'prices.price-changed',
  handler: async (message) => {
    out('price', message.data);
  },
});
// pod b
await bus.subscribe({
  channels: 'prices.*',
  handler: async (message) => {
    out('channel', message.channel);
  },
});

await bus.publish('prices.price-changed', { data: { kind: 'city', eur: 7 } });
await bus.drain(); // hide
await app.stop(); // hide`,
      },
    ],
    nest: 'The Redis transport of `@nestjs/microservices` or a client of its own; patterns, headers and the correlation id written by hand.',
  },
  {
    id: 'subscribers',
    principles: ['inversion-of-control'],
    level: 'beginner',
    label: 'Subscribers and publishers',
    summary:
      'The declarative side, like listeners and producers of a broker: a `@Subscriber` class handles channels with its `@OnChannel` methods, one subscription each, subscribed at bootstrap and stopped at shutdown; their data goes through `@Input`, and data that does not pass is logged and dropped; the message itself (its channel, data version and headers) is in the handler context, `ctx.get(CHANNEL_MESSAGE)`. A `@Publisher` class sends with its `@Emit` methods, whose data is checked before it leaves, by `@Input` or, without it, against the method’s input recorded in `types.json` by `leyyo gen`: data that does not fit is a `ValidationError`, and nothing is sent. Both are injectable. The typical use is a cache every pod keeps in memory: one pod changes the record, every pod drops its copy.',
    examples: [
      {
        id: 'pubsub-subscribers',
        title: 'A local cache, dropped in every pod',
        intro: 'The publisher of the pod that saved the bike; the subscriber of every pod.',
        kind: 'run',
        logs: false,
        code: `import { Field, Input, Output } from '@leyyo/core';
import { Emit, OnChannel, Publisher, PubsubHost, Subscriber, emitted, pubsubs, type EmitOptions } from '@leyyo/pubsub';
import { PubsubMemory } from '@leyyo/pubsub/testing';
import { testKit } from '@leyyo/test';

class EntryChangedDto {
  @Field('string') key!: string;
}

const localCache = new Map<string, unknown>([
  ['bike:b-17', { model: 'Trail Blazer' }],
  ['bike:b-21', { model: 'City Glide' }],
]);

@Subscriber()
class LocalCacheSubscriber {
  @OnChannel('caches.entry-changed')
  @Input(EntryChangedDto)
  @Output('undefined')
  async changed(entry: EntryChangedDto): Promise<void> {
    localCache.delete(entry.key);
  }
}

@Publisher()
class LocalCachePublisher {
  @Emit('caches.entry-changed')
  @Input(EntryChangedDto)
  changed(entry: EntryChangedDto, options?: EmitOptions): Promise<void> {
    return emitted(entry, options); // replaced by @Publisher
  }
}

const app = await testKit.app({
  classes: [PubsubHost, LocalCacheSubscriber, LocalCachePublisher],
  setup: () => { PubsubMemory.configure({}).attach(); },
});

await app.get(LocalCachePublisher).changed({ key: 'bike:b-17' });
await pubsubs.get().drain(); // hide
out('cached', [...localCache.keys()]);
await app.stop(); // hide`,
      },
    ],
    nest: '`@MessagePattern` / `@EventPattern` on a controller and `ClientProxy.emit(...)`; the data is checked only if a `ValidationPipe` is bound.',
  },
  {
    id: 'when',
    level: 'beginner',
    label: 'Pub/sub or a broker',
    summary:
      'Pub/sub and a broker look alike and are not. Pub/sub reaches every subscriber at once, keeps nothing, tries nothing again: it is for news that is useless later or harmless to miss (drop a cached entry, reload a setting, a live counter), and it is fast and light, often on a server the service already has (Redis, PostgreSQL). A broker keeps every message until a group has handled it, tries it again, moves it to the dead letters at last, and shares the work among the pods of a group: it is for work that must not be lost (an invoice, an e-mail, a payment). A message that matters goes through a broker; one that only tells goes through pub/sub.',
    examples: [
      {
        id: 'pubsub-when',
        title: 'The same rental, two kinds of message',
        intro: 'In the service that saves a rental.',
        kind: 'code',
        code: `await rentals.save(rental);

// work that must not be lost: one billing pod handles it, tried again, dead letters at last
await brokers.get().publish('rentals.rental-created', { key: rental.id, data: rental });

// news for every pod, useless a minute later: drop the cached availability of the bike
await pubsubs.get().publish('caches.entry-changed', { data: { key: \`availability:\${rental.bikeId}\` } });`,
      },
    ],
    nest: 'Both are transports of `@nestjs/microservices`; the difference is left to the developer.',
  },
  {
    id: 'at-most-once',
    principles: ['graceful-degradation'],
    level: 'expert',
    label: 'At most once: a failure is dropped',
    summary:
      'A handler that fails is logged and its message dropped; nothing is tried again and nothing is kept, and the next message is handled as usual. The messages of one subscription are handled one after the other, in the order they came. That is the promise of pub/sub, and why a handler is written for it: it does something that a later message, or the time-to-live of a cache, makes right anyway. A message that is not JSON, or whose `data-version` is not a positive integer, is dropped with a warning and never handed to the handler.',
    examples: [
      {
        id: 'pubsub-at-most-once',
        title: 'A cache being rebuilt',
        intro:
          'Three bikes changed; dropping the second fails. It stays cached until its time to live, and the third is dropped as usual.',
        kind: 'run',
        logs: false,
        code: `import { PubsubHost, pubsubs } from '@leyyo/pubsub';
import { PubsubMemory } from '@leyyo/pubsub/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [PubsubHost], setup: () => { PubsubMemory.configure({}).attach(); } });
const bus = pubsubs.get();

const localCache = new Map([['bike:b-17', 'Trail'], ['bike:b-21', 'City'], ['bike:b-30', 'Cargo'], ['bike:b-44', 'Kids']]);
await bus.subscribe({
  channels: 'caches.entry-changed',
  handler: async (message) => {
    const { key } = message.data as { key: string };
    if (key === 'bike:b-21') throw new Error('the cache is being rebuilt');
    localCache.delete(key);
  },
});

for (const key of ['bike:b-17', 'bike:b-21', 'bike:b-30']) {
  await bus.publish('caches.entry-changed', { data: { key } });
}
await bus.drain(); // hide

out('cached', [...localCache.keys()]);
await app.stop(); // hide`,
      },
    ],
    nest: 'An error in an event handler is logged by the transport; whether the message comes again depends on the transport.',
  },
  {
    id: 'slow',
    principles: ['graceful-degradation'],
    level: 'expert',
    label: 'A slow subscriber never fills the memory',
    summary:
      'A subscriber handles its messages one after the other and holds at most `maxPending` of them (1000 by default); one more is dropped and counted as `dropped`, with one warning per overflow (ten messages at once to a subscriber that holds three and takes 20 ms each: three are handled, seven dropped), so a slow handler never fills the memory of the pod while a publisher keeps sending. `drain()` waits for the messages received so far; a stop, of a subscriber or at close, aborts the signals of the running handler and the held messages with `PubsubUnavailableError`, waits for them at most `stopTimeoutMs` (10 s), and drops the rest; what fails because of the stop counts as `dropped`. A pause aborts nothing. For pub/sub that is the right trade: the news is lost, the pod stays up.',
    examples: [
      {
        id: 'pubsub-slow',
        title: 'Positions faster than the map can draw',
        intro:
          '`maxPending` is 3 here (`PUBSUB_REDIS_MAX_PENDING`) and drawing a position takes 20 ms; ten positions come at once.',
        kind: 'run',
        logs: false,
        code: `import { PubsubHost, pubsubs } from '@leyyo/pubsub';
import { PubsubMemory } from '@leyyo/pubsub/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [PubsubHost], setup: () => { PubsubMemory.configure({ maxPending: 3 }).attach(); } });
const bus = pubsubs.get();

const drawn: number[] = [];
await bus.subscribe({
  channels: 'bikes.position-changed',
  handler: async (message) => {
    await new Promise((resolve) => setTimeout(resolve, 20)); // drawing it
    drawn.push((message.data as { seq: number }).seq);
  },
});

for (let seq = 1; seq <= 10; seq++) {
  await bus.publish('bikes.position-changed', { data: { seq, bikeId: 'b-17' } });
}
await bus.drain();

out('drawn', drawn);
await app.stop(); // hide`,
      },
    ],
    nest: 'No bound: a slow handler lets the messages pile up in memory.',
  },
  {
    id: 'timeouts',
    principles: ['timeouts'],
    level: 'expert',
    label: 'A handler that takes too long',
    summary:
      'A handler takes at most `handlerTimeoutMs` with one message (60 s). When it passes, the message’s `signal` is aborted with `HandlerTimeoutError`, and the subscriber waits up to `handlerGraceMs` for it to end before it takes the next message; the message counts as failed. A handler still running then is logged and left behind, so one hung handler never blocks its subscriber, nor makes it drop every new message once `maxPending` is full. A handler honours its signal. `callTimeoutMs` (2 minutes) bounds every call of the connection itself.',
    examples: [
      {
        id: 'pubsub-timeouts',
        title: 'A stuck reload, and the next message',
        intro:
          '`handlerTimeoutMs` is 50 here. `reload` stands for a call given the signal: the fee table hangs until the signal aborts it.',
        kind: 'run',
        logs: false,
        code: `import { PubsubHost, pubsubs } from '@leyyo/pubsub';
import { PubsubMemory } from '@leyyo/pubsub/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [PubsubHost], setup: () => { PubsubMemory.configure({ handlerTimeoutMs: 50, handlerGraceMs: 0 }).attach(); } });
const bus = pubsubs.get();

// hide-start
const reload = (name: string, signal: AbortSignal): Promise<void> =>
  name !== 'fees'
    ? Promise.resolve()
    : new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
// hide-end
const reloaded: string[] = [];
await bus.subscribe({
  channels: 'settings.setting-changed',
  handler: async (message) => {
    const { name } = message.data as { name: string };
    await reload(name, message.signal);
    reloaded.push(name);
  },
});

await bus.publish('settings.setting-changed', { data: { name: 'fees' } });
await bus.publish('settings.setting-changed', { data: { name: 'opening-hours' } });
await bus.drain(); // hide

out('reloaded', reloaded);
await app.stop(); // hide`,
      },
    ],
    nest: 'No limit: a stuck handler holds its subscription.',
  },
  {
    id: 'checks',
    principles: ['fail-fast'],
    level: 'expert',
    label: 'Channel names, versions and policies',
    summary:
      'Channels are `<domain>.<event-name>` in kebab-case; a pattern may put `*` for one segment. A breaking change of the data raises `dataVersion`, which travels in the `data-version` header, and a subscriber reads both while publishers move. The mistakes are developer errors before anything is sent: a channel of another form (`A channel is <domain>.<event-name> in kebab-case, without *`), a data version that is no positive integer (`A data version is a positive integer`), a header the connection writes itself (`RESERVED_HEADERS`: `correlation-id`, `data-version`, `content-type`; `The connection writes this header`). A channel or a pattern may be given by its policy (`MessagingPolicy` of `@leyyo/core`), so a subscriber outside its readers fails at the start.',
    examples: [
      {
        id: 'pubsub-checks',
        title: 'Two versions on one channel',
        intro:
          'Version 2 sends the price in cents; the subscriber reads both while publishers move.',
        kind: 'run',
        logs: false,
        code: `import { PubsubHost, pubsubs, type PubsubMessage } from '@leyyo/pubsub';
import { PubsubMemory } from '@leyyo/pubsub/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [PubsubHost], setup: () => { PubsubMemory.configure({}).attach(); } });
const bus = pubsubs.get();

function centsOf(message: PubsubMessage): number {
  const price = message.data as { eur?: number; cents?: number };
  return message.dataVersion >= 2 ? price.cents! : price.eur! * 100;
}

const prices: number[] = [];
await bus.subscribe({
  channels: 'prices.price-changed',
  handler: async (message) => {
    prices.push(centsOf(message));
  },
});

await bus.publish('prices.price-changed', { data: { eur: 7 } }); // version 1
await bus.publish('prices.price-changed', { data: { cents: 650 }, dataVersion: 2 });
await bus.drain(); // hide

out('prices', prices);
await app.stop(); // hide`,
      },
      {
        id: 'pubsub-checks-channel',
        title: 'A channel in camel case',
        intro: 'Refused before anything is sent.',
        kind: 'run',
        logs: false,
        code: `import { PubsubHost, pubsubs } from '@leyyo/pubsub';
import { PubsubMemory } from '@leyyo/pubsub/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [PubsubHost], setup: () => { PubsubMemory.configure({}).attach(); } });

try {
  await pubsubs.get().publish('prices.priceChanged', { data: { eur: 7 } });
} catch (e) {
  out('error', (e as Error).message);
}
await app.stop(); // hide`,
      },
    ],
    nest: 'Channel names by convention; versions in the payload; nothing checks either.',
  },
  {
    id: 'errors',
    principles: ['graceful-degradation'],
    level: 'expert',
    label: 'The errors of a connection, and one it can run without',
    summary:
      'Every driver maps its library’s errors to the same classes: a server that cannot be reached, a broken connection or a failed ping is `PubsubUnavailableError` (503) and marks the connection down; a throttled call or a limit `PubsubQuotaError` (429); a call past `callTimeoutMs` `PubsubTimeoutError` (504); a message over the limit of the system `PubsubMessageTooLargeError` (413); refused credentials `PubsubAuthenticationError`. `.optional()` lets the service start without the connection: its publishes fail at once until it is back, its subscribers subscribe once it is, and what was published meanwhile is not received, since pub/sub keeps nothing.',
    examples: [
      {
        id: 'pubsub-errors',
        title: 'A connection that went away',
        intro: 'The connection is closed by hand (hidden) to stand for a lost one.',
        kind: 'run',
        logs: false,
        code: `import { PubsubHost, PubsubUnavailableError, pubsubs } from '@leyyo/pubsub';
import { PubsubMemory } from '@leyyo/pubsub/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [PubsubHost], setup: () => { PubsubMemory.configure({}).attach(); } });
await pubsubs.get().close(); // hide

try {
  await pubsubs.get().publish('caches.entry-changed', { data: { key: 'bike:b-17' } });
} catch (e) {
  if (e instanceof PubsubUnavailableError) {
    out('unavailable', e.message);
  }
}
await app.stop(); // hide`,
      },
      {
        id: 'pubsub-optional',
        title: 'A connection the service can run without',
        intro: 'Where it is defined, in `main.ts`.',
        kind: 'code',
        code: `import { PUBSUB_NATS_CONFIG, PubsubNats } from '@leyyo/pubsub-nats';

PubsubNats.create('events').configure(PUBSUB_NATS_CONFIG).optional().attach();
// down at the start: logged once, probed in the background; its publishes fail at once with
// PubsubUnavailableError until it is back; its subscribers subscribe once it is back`,
      },
    ],
    nest: 'The errors of each client, mapped by hand.',
  },
  {
    id: 'drivers',
    principles: ['12f-3'],
    level: 'expert',
    label: 'The drivers, and environments on one server',
    summary:
      "Redis on the node-redis of `@leyyo/cache-redis`, core NATS through its official client, and PostgreSQL’s `LISTEN` / `NOTIFY` on a database of `@leyyo/sql-postgres`. Redis and PostgreSQL fall back to `CACHE_REDIS_*` and `SQL_POSTGRES_*` (secrets excepted) and share a connection the service attached already with the same parameters, so the cache and its invalidation use one Redis. Their servers carry no headers, so the message travels in a JSON envelope (`pubsubEnvelope`). `channelPrefix: 'dev'` writes a first segment before every channel on the wire, so several environments share one server without hearing each other. The Redis driver needs one Redis server (or Sentinel), since pub/sub does not span the shards of a Redis Cluster and a proxy does not pass it: it refuses to share a cache connection set up with `.cluster()` or `.proxy()`, and asks the server when it opens, both as `leyyo.cache.redis.not-single-server`. Each driver has its setup class, `PubsubRedisSetup`, `PubsubNatsSetup` and `PubsubPostgresSetup`: `.native(...)` takes the options of node-redis for Redis and those of the NATS connection (whose servers and credentials give way to the config’s), and PostgreSQL takes none, since it listens on the pool of `@leyyo/sql-postgres`.",
    examples: [
      {
        id: 'pubsub-drivers',
        title: 'The setup line, per server',
        intro: 'In `main.ts`; the subscribers and publishers do not change.',
        kind: 'code',
        code: `import { PUBSUB_REDIS_CONFIG, PubsubRedis } from '@leyyo/pubsub-redis';
import { PUBSUB_POSTGRES_CONFIG, PubsubPostgres } from '@leyyo/pubsub-postgres';
import { PUBSUB_NATS_CONFIG, PubsubNats } from '@leyyo/pubsub-nats';

PubsubRedis.configure(PUBSUB_REDIS_CONFIG).attach(); // falls back to CACHE_REDIS_*, shares its connection
PubsubPostgres.create('db').configure(PUBSUB_POSTGRES_CONFIG).attach(); // LISTEN / NOTIFY, SQL_POSTGRES_*
PubsubNats.create('events').configure(PUBSUB_NATS_CONFIG).attach(); // PUBSUB_NATS_EVENTS_SERVERS

// staging and the demo share one Redis: PUBSUB_REDIS_CHANNEL_PREFIX=staging / =demo`,
      },
    ],
    nest: 'One client per server; environments kept apart by naming channels by hand.',
  },
  {
    id: 'operations',
    principles: ['12f-11'],
    level: 'expert',
    label: 'Health, metrics, hooks and endpoints',
    summary:
      '`PubsubHost` gives every connection a non-critical health check, `pubsub-<name>`, which asks the server for an answer. `pubsubMetrics` counts the received messages and their durations, labelled with the channel or the pattern a subscriber gave, never the channel a pattern matched, so the label values stay bounded. A hook (`pubsubs.hook(...)`) is told when a connection opens and closes and which endpoints it declares and observes (a subscriber of a channel or a pattern, a publisher at its first publish); the hub can pause and resume subscribers like the readers of a broker.',
    examples: [
      {
        id: 'pubsub-operations',
        title: 'A hook that logs the connections',
        intro: 'A hook on the area, attached before the start, as `main.ts` does.',
        kind: 'run',
        logs: false,
        code: `import { PubsubHost, pubsubs } from '@leyyo/pubsub';
import { PubsubMemory } from '@leyyo/pubsub/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [PubsubHost],
  setup: () => {
    pubsubs.hook({
      opened: (e) => {
        out('opened', { area: e.area, tech: e.tech, name: e.name, fields: e.fields });
      },
      closed: (e) => {
        out('closed', e.name);
      },
    });
    PubsubMemory.configure({ maxPending: 500 }).attach();
  },
});
await app.stop();`,
      },
    ],
    nest: 'Health indicators and metrics written per client.',
  },
  {
    id: 'own-driver',
    principles: ['solid-o', 'solid-l'],
    level: 'guru',
    label: 'A driver of your own',
    summary:
      'A server the platform has no driver for gets one by extending `PubsubBase`, with a setup of `PubsubSetup`: the driver opens and closes its client, sends a message on the wire (`WireMessage`: channel, payload, headers; `pubsubEnvelope.pack` when the server has no headers), starts a listener (`WireListener`) for channels and patterns, asks the server for an answer (`ping`) and maps its library’s errors (`errorClassOf`). The base gives it the rest: the channel and header checks, the correlation id, data versions and baggage, `maxPending`, handler timeouts and their grace, `callTimeoutMs`, subscribers and publishers, metrics, health, hooks and endpoints. `pubsubSuite` of `@leyyo/pubsub/testing/suite` is the shared suite every driver passes.',
    examples: [
      {
        id: 'pubsub-own-driver',
        title: 'The shape of a driver',
        intro: 'What a driver writes; `PubsubMemory` is a complete one to read.',
        kind: 'code',
        code: `import { PubsubBase, PubsubSetup, PubsubUnavailableError, pubsubEnvelope, type PubsubErrorClass, type WireListenOptions, type WireListener, type WireMessage } from '@leyyo/pubsub';

export class PubsubAcme extends PubsubBase<AcmeClient, PubsubAcmeOptions> {
  static create(name?: string): PubsubSetup<PubsubAcme, PubsubAcmeOptions> { /* the setup */ }
  protected async open(): Promise<AcmeClient> { /* the client, from this.options() */ }
  protected async shut(client: AcmeClient): Promise<void> { /* close it */ }
  protected async send(client: AcmeClient, message: WireMessage): Promise<void> {
    await client.publish(message.channel, pubsubEnvelope.pack(message)); // a server without headers
  }
  protected async listen(client: AcmeClient, options: WireListenOptions): Promise<WireListener> {
    // subscribe to options.channels and options.patterns, calling options.onMessage(wireMessage)
  }
  protected errorClassOf(e: unknown): PubsubErrorClass | undefined {
    return isConnectionLost(e) ? PubsubUnavailableError : undefined;
  }
}

// test/acme.test.ts
pubsubSuite(3, () => PubsubAcme.create().configure({ url: process.env.PUBSUB_ACME_URL! }));`,
      },
    ],
    nest: 'A custom transport strategy per server.',
  },
];

/** The setup of a connection, the same for every driver. */
export const PUBSUB_SETUP: readonly { method: string; takes: string }[] = [
  {
    method: '.configure(value)',
    takes: 'required, once: the options, or the config (FQN, class or arrow), read at the start',
  },
  { method: '.native(options)', takes: 'once: the library’s own options' },
  {
    method: '.optional()',
    takes: 'once: the service starts without it; its subscribers subscribe once it is back',
  },
  {
    method: '.hook(hook)',
    takes: 'any number: a hook of this connection only, told when it opens and closes',
  },
  { method: '.attach()', takes: 'adds the connection to the pool; it opens at bootstrap' },
];

/** The options every driver has, with their defaults. */
export const PUBSUB_OPTIONS: readonly { option: string; does: string }[] = [
  { option: 'maxPending', does: '1000; the messages a subscriber holds, one more is dropped' },
  { option: 'stopTimeoutMs', does: '10000; how long a stop waits for the messages held' },
  {
    option: 'handlerTimeoutMs',
    does: '60000; one message of a handler, its signal aborted after it',
  },
  {
    option: 'handlerGraceMs',
    does: '5 % of the timeout, at least 1000; the wait for a handler to end',
  },
  { option: 'callTimeoutMs', does: '120000, `0` for none; one call of the connection' },
  { option: 'maxChannels', does: '1000; the channels whose markers are kept' },
  {
    option: 'channelPrefix',
    does: 'a first segment before every channel on the wire, per environment',
  },
  {
    option: 'isBaggageTrusted',
    does: 'whether subscribers take the `propagate` context fields from `baggage`',
  },
];

/** What a connection does. */
export const PUBSUB_MEMBERS: readonly { member: string; does: string }[] = [
  {
    member: 'pubsubs.get(name?)',
    does: 'the connection of the name (`PUBSUB_DEFAULT_NAME`, `main`, without one)',
  },
  {
    member: 'publish(channel, { data, dataVersion, headers })',
    does: 'sends to every subscriber listening now',
  },
  {
    member: 'subscribe({ channels, handler, reason })',
    does: 'listens to channels and patterns (`prices.*`); answers `{ channels, stop() }`',
  },
  { member: 'drain()', does: 'waits for the messages received so far' },
  { member: 'declare(channel)', does: 'declares a publisher of a channel, for the endpoints' },
  { member: 'ping()', does: 'asks the server for an answer; the health check' },
  {
    member: 'close()',
    does: 'stops the subscribers (their handlers’ signals aborted), waits for them, closes the connection',
  },
];
