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
    level: 'build',
    label: 'A connection, channels and patterns',
    summary:
      'Pub/sub tells every listener at once that something changed: a price, a setting, an entry of a cache every pod keeps. Every subscriber receives every message published while it listens, at most once, and nothing is kept for later: a subscriber that was not listening never sees it. A connection is set up once in `main.ts` with its driver, `PubsubRedis.configure(PUBSUB_REDIS_CONFIG).attach()`; `PubsubHost` checks its config at the start and closes it at the end; it opens at the start when a pull-mode subscriber uses it (or `eager: true`), else on its first publish, subscribe or iterate, and NATS loads its library only then, so a pod that never uses the connection never opens it; its config is still checked at the start. `publish(channel, { data })` sends; `subscribe({ channels, handler })` listens, to channels named `<domain>.<event-name>` or to patterns where `*` stands for one segment (`prices.*`). The correlation id and the data version travel as headers, and every message runs in a context of its own, so the subscriber’s log lines carry the id of the call that published; with a tracer each message also runs in a span `process <channel>` on the publisher’s trace (below).',
    examples: [
      {
        id: 'pubsub-connect',
        title: 'Every pod shows the new price at once',
        intro:
          'Operations raised the city bike to 7 € at noon. The pod that saved it showed 7 €; the other two kept showing 6 € until their caches expired, and riders sent screenshots. Now every pod hears the change. The memory pub/sub stands for Redis here; the code is the same on NATS or PostgreSQL.',
        kind: 'run',
        code: `import { logger } from '@leyyo/core';
import { PubsubHost, pubsubs } from '@leyyo/pubsub';
import { PubsubMemory } from '@leyyo/pubsub/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

// src/main.ts: PubsubRedis.configure(PUBSUB_REDIS_CONFIG).attach();
const app = await testKit.app({ classes: [PubsubHost], setup: () => { PubsubMemory.configure({}).attach(); } }); // hide
const log = logger.named('velo.pricing');

// src/pricing/price-cache.ts: every pod runs this at its start
await pubsubs.get().subscribe({
  channels: 'prices.price-changed',
  handler: async (message) => {
    log.info('price cache refreshed', message.data as Record<string, unknown>);
  },
});

// src/pricing/price.service.ts: in the pod that saved the price
await pubsubs.get().publish('prices.price-changed', { data: { kind: 'city', eur: 7 } });
await pubsubs.get().drain(); // hide
for (const line of app.logs) if (!['leyyo.core.Lifecycle', 'leyyo.core.ProviderPool'].includes(line.logger)) out(\`log line (\${line.level})\`, { ...line, time: undefined }); // hide
await app.stop(); // hide`,
      },
    ],
    nest: 'The Redis transport of `@nestjs/microservices` or a client of its own; patterns, headers and the correlation id written by hand.',
  },
  {
    id: 'subscribers',
    principles: ['inversion-of-control'],
    level: 'build',
    label: 'Subscribers and publishers',
    summary:
      "The declarative side, like listeners and producers of a broker: a `@Subscriber` class handles channels with its `@OnChannel` methods, one subscription each, subscribed in the serve stage, the last of a start, and stopped at shutdown (held back with `.configure({ listeners: false })` or `PUBSUB_LISTENERS=off` until `subscribers.start(...)`, so web pods and worker pods run from one image); their data goes through `@Input`, and data that does not pass is logged and dropped; the message itself (its channel, data version and headers) is in the handler context, `ctx.get(CHANNEL_MESSAGE)`. A `@Publisher` class sends with its `@Emit` methods, whose data is checked before it leaves, by `@Input` or, without it, against the method’s input recorded in `types.json` by `leyyo extract`: data that does not fit is a `ValidationError`, and nothing is sent. The body of an `@Emit` method is only `return emitted(entry, options)`: `@Publisher` replaces it with the code that checks and sends, and the placeholder keeps TypeScript content (it fails with a developer error if the class lacks `@Publisher`). Both are injectable. Why classes and decorators here and not a `subscribe` call in `main.ts`: the start and the stop are the lifecycle’s, the checks are the same as a route’s, and the class tells a reader at a glance what the service hears and says. A class run in an isolated worker (`@Isolated()`) opens no pub/sub connection: its publishers send through the main thread’s open connection of the same name (`isolated.relay`, relay name `leyyo.pubsub.publish`), in the context of the worker’s call. A connection taken by hand needs nothing attached there: `pubsubs.get('events')` in a worker (and `pubsubs.find`, since the worker cannot know which connections the main thread has) is a stand-in for the main thread’s connection of that name, whose `publish` and `ping` go to the main thread (`ping` under the relay name `leyyo.pubsub.ping`); a name the main thread lacks comes back as `leyyo.pubsub.not-found`. No client exists in the worker: `connect` and `close` do nothing, `isConnected` is `false`, and `native` is the developer error `leyyo.pubsub.worker-connection`. `subscribe` and `iterate` in a worker are `leyyo.pubsub.subscribe-in-worker`, on any connection: a worker answers one call and ends, so a subscription would end with it; a heavy handler runs in a worker the other way round, as a `@Lazy() @Isolated()` subscriber of the next section (the isolated workers page, /isolated-workers/#relay).",
    examples: [
      {
        id: 'pubsub-subscribers',
        title: 'A renamed bike, forgotten by every pod',
        intro:
          'Each pod keeps the bike details in memory, because the map asks for them a hundred times a second. Support renamed a model, and two of three pods kept the old name for ten minutes. Now the pod that saves a bike tells every pod to drop its copy; the next read takes the new one from the database. `bikeCache` stands for the cache publisher the running application holds.',
        kind: 'run',
        logs: false,
        code: `import { Field, Input, Output } from '@leyyo/core';
import { Emit, OnChannel, Publisher, PubsubHost, Subscriber, emitted, pubsubs, type EmitOptions } from '@leyyo/pubsub';
import { PubsubMemory } from '@leyyo/pubsub/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

class EntryChangedDto {
  @Field('string')
  key!: string;
}

// src/fleet/bike-cache.ts: the copy every pod keeps
const localCache = new Map<string, unknown>([
  ['bike:b-17', { model: 'Trail Blazer' }],
  ['bike:b-21', { model: 'City Glide' }],
]);

@Subscriber()
class BikeCacheSubscriber {
  @OnChannel('caches.entry-changed')
  @Input(EntryChangedDto)
  @Output('undefined')
  async changed(entry: EntryChangedDto): Promise<void> {
    localCache.delete(entry.key); // the next read goes to the database
  }
}

@Publisher()
class BikeCachePublisher {
  @Emit('caches.entry-changed')
  @Input(EntryChangedDto)
  changed(entry: EntryChangedDto, options?: EmitOptions): Promise<void> {
    return emitted(entry, options); // the body is replaced by @Publisher
  }
}

// hide-start
const app = await testKit.app({
  classes: [PubsubHost, BikeCacheSubscriber, BikeCachePublisher],
  setup: () => { PubsubMemory.configure({}).attach(); },
});
const bikeCache = app.get(BikeCachePublisher);
// hide-end
// src/fleet/bike.service.ts, after the rename is saved
await bikeCache.changed({ key: 'bike:b-17' });
await pubsubs.get().drain(); // hide
out('localCache.keys()', [...localCache.keys()]);
await app.stop(); // hide`,
      },
    ],
    nest: '`@MessagePattern` / `@EventPattern` on a controller and `ClientProxy.emit(...)`; the data is checked only if a `ValidationPipe` is bound.',
  },
  {
    id: 'lazy-subscribers',
    level: 'scale',
    principles: ['single-source'],
    label: 'A subscriber loaded on its first message',
    summary:
      'A class of `@Subscriber` is imported at start, since its decorators must run for it to be known. A subscriber that handles a rare message with a heavy class need not be in memory on every pod until that message comes. `subscribers.lazy(entry, { channels, pubsub? })` declares it by the FQN of its class, found through a unit of `@leyyo/core` (`defineUnit`): each declared channel (or pattern) gets its subscription at start, as each `@OnChannel` method does, so the connection opens at bootstrap and the subscriber is held back like any other while listeners are off (`subscribers.held()` names its FQN); the file is imported on the first message, once (concurrent messages share the load, logged at `info` as `lazy subscriber loaded`), and the message goes to the method that names its channel.\n\n**The class itself.** The declaration is the only one: the class has `@Subscriber()` without options; options on it are `leyyo.pubsub.lazy-declared-twice`, channels that differ from the declared ones `lazy-channels-mismatch`, a malformed FQN, an empty `channels`, a second declaration and a call after the start are refused at once, and an FQN that no unit lists stops the start (`leyyo.pubsub.lazy-without-unit`).\n\n**A failed load.** A failed load fails that message like a failing handler, never the subscription: it is logged (`a pub/sub message could not be handled`), counted `failed` and dropped, and the next message loads again. Pub/sub delivers at most once, with no retries and no dead letters, so that message is lost, unlike a lazy listener of a broker: make a subscriber lazy only when it is rare or heavy and losing its messages while a deploy is broken is acceptable. It rests on `lazyHost` of `@leyyo/core`, as `listeners.lazy` and `scheduler.lazy` do; a unit loads whole, so a subscriber meant to load alone has a unit of its own.\n\n**Marked on the class.** A subscriber can instead keep its declaration on the class and be marked `@Lazy()` of `@leyyo/core`: no `subscribers.lazy` call and no unit. `leyyo extract` writes its record (kind `subscriber`: the options of `@Subscriber`, `{}` without them, and one `{ member, args }` per `@OnChannel` method with its channels or patterns as written, from literal values only) into `src/leyyo/gen/lazy.ts`, which `main.ts` imports first. The record holds the `@OnChannel` methods of the class and of the classes of the package it extends: one with `@OnChannel` replaces the base’s handler on the same member, an override without it keeps the base’s, and a base class of another package is reported by `leyyo extract` and the class left out. At start it subscribes from the record on the connection of its `@Subscriber`, a subscription per channel, importing nothing; the class loads on its first message (`lazy subscriber loaded`).\n\n**A stale record.** A record that differs from the loaded class is the developer warning `leyyo.core.lazy.stale.record`, and the subscriber keeps the recorded channels until the next start; a message of a recorded channel that the class no longer handles fails with `leyyo.pubsub.lazy-channels-mismatch`, is logged, counted `failed` and dropped, never passed unhandled, so such messages are lost until `leyyo extract` and a new start. With `LEYYO_LAZY=off` (tests) or a class imported early, it is mounted as an eager one. A class with a record that `subscribers.lazy` declares too stops the start (`leyyo.pubsub.duplicate-subscriber`), as does a record without a channel (`leyyo.pubsub.no-channels`).\n\n**Lazy and isolated.** A `@Lazy()` subscriber marked `@Isolated()` of `@leyyo/core` too is never loaded on the main thread: every message runs in a `worker_threads` worker of its own that ends after the message, so a rare heavy message frees what it imported (/isolated-workers/#why). It is opt-in per class, never a default. `leyyo extract` writes `isolated: true` and the module’s `url` on its record, and the main thread subscribes from the record, as for any `@Lazy()` subscriber. The worker thread loads the class and runs the `@OnChannel` method of the subscribed channel or pattern in the event context the connection opened (correlation id, messaging fields, propagated fields), with `ctx.get(CHANNEL_MESSAGE)` and `@Input` as on the main thread. The message’s `signal` (its `handlerTimeoutMs`, the stop of its subscriber, the close of its connection) aborts the worker thread’s (`isolated.signal`). An error of the handler is revived as its class, its stack ending in the worker, and fails the message as on the main thread: logged (`a pub/sub message could not be handled`), counted `failed` and dropped. What the handler publishes, and its pings, go out on the main thread’s connections (/isolated-workers/#relay). The cost: a message takes a worker start, about 80 to 170 ms with the imports of the class, against microseconds on the main thread, and the messages of one subscription are still handled one after the other, so mark only the class whose rare message is heavy. Under `LEYYO_LAZY=off` the class loads before the start like every lazy class and runs on the main thread.',
    examples: [
      {
        id: 'pubsub-lazy-subscriber',
        title: 'The price export, loaded when a pod is told to rebuild it',
        intro:
          "Once a week the pricing team asks every pod to rebuild its export of the prices, a job that pulls in a spreadsheet library the pods otherwise never need. The subscriber is now declared by its FQN: every pod subscribes at start and imports the file on the first signal. The entry stands for `() => import('./export.subscriber.ts')`; its module is written inline so the page runs in one file.",
        source: 'pubsub-mono workspaces/base/README.md "Lazy subscribers"; use case pubsub-u178',
        kind: 'run',
        code: `import { defineUnit, Fqn, Input, Output, logger } from '@leyyo/core';
import { config, Container, Lifecycle, Registry, testResets } from '@leyyo/core'; // hide
import { OnChannel, PubsubHost, Subscriber, pubsubs, subscribers } from '@leyyo/pubsub';
import { PubsubMemory } from '@leyyo/pubsub/testing'; // hide
import { testTool } from '@leyyo/core/testing'; // hide

const log = logger.named('velo.prices');

// src/prices/prices.unit.ts: imported at start; it names the file without importing it
defineUnit('velo.prices.ExportUnit', {
  entries: {
    'velo.prices.ExportSubscriber': async () => {
      // src/prices/export.subscriber.ts, imported only on the first message
      @Fqn('velo.prices.ExportSubscriber')
      @Subscriber() // no options: subscribers.lazy is the only declaration
      class ExportSubscriber {
        @OnChannel('prices.export-asked')
        @Input('string')
        @Output('undefined')
        async asked(week: string): Promise<void> {
          log.info('price export rebuilt', { week });
        }
      }
      return { ExportSubscriber };
    },
  },
});

// the only declaration of the subscriber: its channels
subscribers.lazy('velo.prices.ExportSubscriber', { channels: ['prices.export-asked'] });

// hide-start
const lines = logger.$testCapture();
config.load({ sources: [testTool.source()] });
PubsubMemory.configure({}).attach();
const container = new Container({ classes: (cls) => cls === PubsubHost || cls.name === 'ExportSubscriber' });
const lifecycle = new Lifecycle({ container, registry: new Registry() });
await lifecycle.start();
// hide-end
// the service is running: subscribed, nothing of the export loaded yet
await pubsubs.get().publish('prices.export-asked', { data: '2026-W48' });
await pubsubs.get().publish('prices.export-asked', { data: '2026-W49' });
await pubsubs.get().drain(); // hide
await lifecycle.stop(); // hide
await testResets.$testRun(); // hide
for (const line of lines) if (!['leyyo.core.Lifecycle', 'leyyo.core.ProviderPool'].includes(line.logger)) out(\`log line (\${line.level})\`, { ...line, time: undefined, fields: { ...line.fields, loadMs: undefined } }); // hide`,
      },
      {
        id: 'pubsub-lazy-record',
        title: 'The cache subscriber keeps its decorators',
        intro:
          'The subscriber that clears a rarely used cache keeps its channels on the class again. Marked `@Lazy()`, it is recorded by `leyyo extract`, and it still subscribes at start without importing its file.',
        source:
          'pubsub-mono workspaces/base/README.md "A subscriber marked `@Lazy()`"; use case pubsub-u183',
        kind: 'code',
        result:
          'at start one subscription per channel, `caches.entry-changed` and `caches.entry-removed`, from the record, and nothing is imported; the first message loads the file (`lazy subscriber loaded`).',
        code: `// src/caches/cache.subscriber.ts: never imported at start (other code uses import type only)
import { Fqn, Input, Lazy } from '@leyyo/core';
import { OnChannel, Subscriber } from '@leyyo/pubsub';

@Fqn('velo.caches.CacheSubscriber')
@Lazy()
@Subscriber()
export class CacheSubscriber {
  @OnChannel('caches.entry-changed', 'caches.entry-removed')
  @Input(EntryChangedDto)
  async changed(data: EntryChangedDto): Promise<void> { /* ... */ }
}

// its record in src/leyyo/gen/lazy.ts (kind 'subscriber'), written by leyyo extract
// data: {
//   options: {},
//   methods: [{ member: 'changed', args: ['caches.entry-changed', 'caches.entry-removed'] }],
// }`,
      },
      {
        id: 'pubsub-lazy-isolated',
        title: 'The station report, each request built in a worker of its own',
        intro:
          'An operator asks for the report of a station a few times a week, and building one pulls in a charting library that stayed in the memory of the pod once the subscriber was loaded. The subscriber is now `@Lazy() @Isolated()`: the main thread subscribes from the record, each request is built in a worker that ends with it, and the signal that tells the dashboards the report is there leaves through the main thread’s connection.',
        source:
          'pubsub-mono workspaces/base/README.md "An isolated subscriber: `@Lazy() @Isolated()`" and "Publishers in an isolated worker"; tests pubsub-t199, pubsub-t200, pubsub-t201',
        kind: 'code',
        result:
          'at start one subscription to `reports.report-requested` from the record, and the class is never loaded on the main thread. A request runs in a worker thread, in the context the connection opened for the message (its correlation id), and `reports.report-built` is sent by the main thread’s connection `main` in that context. A request the handler rejects is logged as `a pub/sub message could not be handled` with the error’s own class, counted `failed` and dropped; a stop of the subscriber aborts `isolated.signal` in the worker.',
        code: `// src/reports/report.subscriber.ts: loaded only in the worker of a message
import { Fqn, inject, Input, Isolated, Lazy } from '@leyyo/core';
import { OnChannel, Subscriber } from '@leyyo/pubsub';
import { drawStationReport } from './station-charts.ts'; // the heavy import

@Fqn('velo.reports.ReportSubscriber')
@Lazy()
@Isolated()
@Subscriber()
export class ReportSubscriber {
  private readonly _reports = inject(ReportPublisher); // a @Publisher

  @OnChannel('reports.report-requested')
  @Input(ReportRequestedDto)
  async build(data: ReportRequestedDto): Promise<void> {
    const file = await drawStationReport(data.stationId);

    // sent by the main thread's connection, in the context of this message
    await this._reports.built({ stationId: data.stationId, file });
  }
}`,
      },
    ],
    nest: 'A `@MessagePattern` handler lives in a module that is imported at start; nothing subscribes for a handler whose module is not loaded.',
  },
  {
    id: 'when',
    level: 'build',
    label: 'Pub/sub or a broker',
    summary:
      'Pub/sub and a broker look alike and are not. Pub/sub reaches every subscriber at once, keeps nothing, tries nothing again: it is for news that is useless later or harmless to miss (drop a cached entry, reload a setting, a live counter), and it is fast and light, often on a server the service already has (Redis, PostgreSQL). A broker keeps every message until a group has handled it, tries it again, moves it to the dead letters at last, and shares the work among the pods of a group: it is for work that must not be lost (an invoice, an e-mail, a payment). Why two tools and not one broker for everything: a cache clear that waits in a queue, is tried again and ends in the dead letters is worse than one that is simply missed, since a missed one is fixed by the cache’s time to live, and a clear that arrives late can drop a newer value. A message that matters goes through a broker; one that only tells goes through pub/sub.',
    examples: [
      {
        id: 'pubsub-when',
        title: 'The same rental, two kinds of message',
        intro:
          'A rider starts a rental. Billing must invoice it even if billing is down for an hour; the map of every pod must stop showing the bike as free, and nobody cares about that news a minute later.',
        kind: 'code',
        code: `// src/rentals/rental.service.ts
await rentals.save(rental);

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
    level: 'scale',
    label: 'At most once: a failure is dropped',
    summary:
      'A handler that fails is logged and its message dropped; nothing is tried again and nothing is kept, and the next message is handled as usual. The messages of one subscription are handled one after the other, in the order they came. That is the promise of pub/sub, and why a handler is written for it: it does something that a later message, or the time to live of a cache, makes right anyway. A message that is not JSON, or whose `data-version` is not a positive integer, is dropped with a warning and never handed to the handler; the warning names the channel, the error and the size, never the parse error’s own text, which would quote the payload.',
    examples: [
      {
        id: 'pubsub-at-most-once',
        title: 'One clear fails, the next ones still work',
        intro:
          'Three bikes were edited in a row, and the cache store of one pod hiccuped on the second. That bike stays cached until its time to live; the third is dropped as usual, and the failure is in the log. `cacheStore` stands for the pod’s cache, which fails once here.',
        kind: 'run',
        code: `import { PubsubHost, pubsubs } from '@leyyo/pubsub';
import { PubsubMemory } from '@leyyo/pubsub/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [PubsubHost], setup: () => { PubsubMemory.configure({}).attach(); } }); // hide
// hide-start
const entries = new Map([['bike:b-17', 'Trail'], ['bike:b-21', 'City'], ['bike:b-30', 'Cargo'], ['bike:b-44', 'Kids']]);
const cacheStore = {
  keys: (): string[] => [...entries.keys()],
  delete: (key: string): void => {
    if (key === 'bike:b-21') throw new Error('the cache is being rebuilt');
    entries.delete(key);
  },
};
// hide-end
// src/fleet/bike-cache.ts
await pubsubs.get().subscribe({
  channels: 'caches.entry-changed',
  handler: async (message) => {
    cacheStore.delete((message.data as { key: string }).key); // if this fails, the time to live cleans up
  },
});

// src/fleet/bike.service.ts: three edits in a row
for (const key of ['bike:b-17', 'bike:b-21', 'bike:b-30']) {
  await pubsubs.get().publish('caches.entry-changed', { data: { key } });
}
await pubsubs.get().drain(); // hide

out('cacheStore.keys()', cacheStore.keys());
for (const line of app.logs) if (!['leyyo.core.Lifecycle', 'leyyo.core.ProviderPool'].includes(line.logger)) out(\`log line (\${line.level})\`, { ...line, time: undefined }); // hide
await app.stop(); // hide`,
      },
    ],
    nest: 'An error in an event handler is logged by the transport; whether the message comes again depends on the transport.',
  },
  {
    id: 'slow',
    principles: ['graceful-degradation'],
    level: 'scale',
    label: 'A slow subscriber never fills the memory',
    summary:
      'A subscriber handles its messages one after the other and holds at most `maxPending` of them (1000 by default); one more is dropped and counted as `dropped`, with one warning per overflow. Why drop and not queue: a slow handler with an endless queue fills the memory of the pod while a publisher keeps sending, and the pod dies with every message in it. For pub/sub that is the right trade: the news is lost, the pod stays up. `drain()` waits for the messages received so far; a stop, of a subscriber or at close, aborts the signals of the running handler and the held messages with `PubsubUnavailableError`, waits for them at most `stopTimeoutMs` (10 s), and drops the rest; what fails because of the stop counts as `dropped`. A pause of the hub aborts nothing.',
    examples: [
      {
        id: 'pubsub-slow',
        title: 'Positions faster than the map can draw',
        intro:
          'During the city marathon every bike on the route sent its position at once, and the live map of operations could not keep up. Drawing one position takes 20 ms here, and the subscriber holds at most three (`PUBSUB_REDIS_MAX_PENDING=3`); ten positions arrive together. The map shows the first ones and skips the rest; the next positions, a second later, bring it up to date.',
        kind: 'run',
        logs: false,
        code: `import { PubsubHost, pubsubs } from '@leyyo/pubsub';
import { PubsubMemory } from '@leyyo/pubsub/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [PubsubHost], setup: () => { PubsubMemory.configure({ maxPending: 3 }).attach(); } }); // hide
const drawPosition = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 20)); // hide
// src/operations/live-map.ts
const drawn: number[] = [];
await pubsubs.get().subscribe({
  channels: 'bikes.position-changed',
  handler: async (message) => {
    await drawPosition();
    drawn.push((message.data as { seq: number }).seq);
  },
});

// src/fleet/telemetry.ts: ten positions at once
for (let seq = 1; seq <= 10; seq++) {
  await pubsubs.get().publish('bikes.position-changed', { data: { seq, bikeId: 'b-17' } });
}
await pubsubs.get().drain();

out('drawn', drawn);
await app.stop(); // hide`,
      },
    ],
    nest: 'No bound: a slow handler lets the messages pile up in memory.',
  },
  {
    id: 'timeouts',
    principles: ['timeouts'],
    level: 'scale',
    label: 'A handler that takes too long',
    summary:
      'A handler takes at most `handlerTimeoutMs` with one message (60 s). When it passes, the message’s `signal` is aborted with `HandlerTimeoutError`, and the subscriber waits up to `handlerGraceMs` for it to end before it takes the next message; the message counts as failed. A handler still running then is logged and left behind, so one hung handler never blocks its subscriber, nor makes it drop every new message once `maxPending` is full. Why a signal and not a kill: a running promise cannot be cancelled in JavaScript, so the handler is asked to stop and must listen, by passing the signal to `fetch` and the drivers it calls. `callTimeoutMs` (2 minutes) bounds every call of the connection itself.\n\n**A message past its deadline.** `deadline` of `publish` (and of the options the caller of an `@Emit` method gives) is the time after which a message is not handled anymore, a `Date` or epoch milliseconds, given per message and never taken from the deadline of the call that publishes. It travels in the `Deadline` header. A subscriber reads it when the message’s turn comes, so a message that waited behind a slow handler counts too: past it the message is not handled; it is dropped, as every message pub/sub gives up on, logged as a warning and counted in `pubsub_messages_expired_total` and as `dropped`. A message in time runs with the time left as the deadline of its call (`callDeadline.remainingMs`, `callDeadline.signal`); its own `signal` still ends at `handlerTimeoutMs` only. The clocks of the publisher and the subscriber are compared, so a deadline shorter than their drift is not reliable.',
    examples: [
      {
        id: 'pubsub-timeouts',
        title: 'A stuck reload does not hold up the next setting',
        intro:
          'Two settings changed one after the other: the fee table and the opening hours. Reloading the fees hung on a slow database, and for an hour no other setting reached that pod. Now the fee reload is stopped after its time (50 ms here), and the opening hours go through. `loadSetting` stands for a call that takes the signal.',
        kind: 'run',
        logs: false,
        code: `import { PubsubHost, pubsubs } from '@leyyo/pubsub';
import { PubsubMemory } from '@leyyo/pubsub/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

// src/main.ts: PUBSUB_REDIS_HANDLER_TIMEOUT_MS=50 for this page
const app = await testKit.app({ classes: [PubsubHost], setup: () => { PubsubMemory.configure({ handlerTimeoutMs: 50, handlerGraceMs: 0 }).attach(); } }); // hide
// hide-start
const loadSetting = (name: string, signal: AbortSignal): Promise<void> =>
  name !== 'fees'
    ? Promise.resolve()
    : new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
// hide-end
// src/settings/settings-cache.ts
const reloaded: string[] = [];
await pubsubs.get().subscribe({
  channels: 'settings.setting-changed',
  handler: async (message) => {
    const { name } = message.data as { name: string };
    await loadSetting(name, message.signal); // the signal stops the query when the time is up
    reloaded.push(name);
  },
});

await pubsubs.get().publish('settings.setting-changed', { data: { name: 'fees' } });
await pubsubs.get().publish('settings.setting-changed', { data: { name: 'opening-hours' } });
await pubsubs.get().drain(); // hide

out('reloaded', reloaded);
await app.stop(); // hide`,
      },
    ],
    nest: 'No limit: a stuck handler holds its subscription.',
  },
  {
    id: 'checks',
    principles: ['fail-fast'],
    level: 'scale',
    label: 'Channel names, versions and policies',
    summary:
      'Channels are `<domain>.<event-name>` in kebab-case; a pattern may put `*` for one segment. A channel never carries a version: a breaking change of the data raises `dataVersion`, which travels in the `data-version` header, and a subscriber reads both while publishers move. Why not `prices.price-changed.v2`: the subscribers of the old channel would hear nothing once publishers moved, and every subscriber would have to move on the same day; on one channel the old and the new live side by side as long as needed. A message without the header is version 1. The mistakes are developer errors before anything is sent: a channel of another form (`A channel is <domain>.<event-name> in kebab-case, without *`, for example `prices.priceChanged`), a data version that is no positive integer (`A data version is a positive integer`), a header the connection writes itself (`RESERVED_HEADERS`: `correlation-id`, `data-version`, `content-type`; `The connection writes this header`). A channel or a pattern may be given by its policy (`MessagingPolicy` of `@leyyo/core`), so a subscriber outside its readers fails at the start.',
    examples: [
      {
        id: 'pubsub-checks',
        title: 'Prices in cents, while old pods still send euros',
        intro:
          'Euros as a decimal number rounded a 6.50 € price to 6.499999. The new pricing service sends cents, as version 2, while the old pods still send euros during the rollout. The subscriber reads both.',
        kind: 'run',
        logs: false,
        code: `import { PubsubHost, pubsubs, type PubsubMessage } from '@leyyo/pubsub';
import { PubsubMemory } from '@leyyo/pubsub/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [PubsubHost], setup: () => { PubsubMemory.configure({}).attach(); } }); // hide
// src/pricing/price-cache.ts
function centsOf(message: PubsubMessage): number {
  const price = message.data as { eur?: number; cents?: number };
  return message.dataVersion >= 2 ? price.cents! : Math.round(price.eur! * 100); // version 1 sent euros
}

const prices: number[] = [];
await pubsubs.get().subscribe({
  channels: 'prices.price-changed',
  handler: async (message) => {
    prices.push(centsOf(message));
  },
});

await pubsubs.get().publish('prices.price-changed', { data: { eur: 7 } }); // an old pod: version 1
await pubsubs.get().publish('prices.price-changed', { data: { cents: 650 }, dataVersion: 2 }); // a new pod
await pubsubs.get().drain(); // hide

out('prices', prices);
await app.stop(); // hide`,
      },
    ],
    nest: 'Channel names by convention; versions in the payload; nothing checks either.',
  },
  {
    id: 'errors',
    principles: ['graceful-degradation'],
    level: 'scale',
    label: 'The errors of a connection, and one it can run without',
    summary:
      "Every driver maps its library’s errors to the same classes, so the code that catches them never knows which server is behind: a server that cannot be reached, a broken connection or a failed ping is `PubsubUnavailableError` (503) and marks the connection down; a throttled call or a limit `PubsubQuotaError` (429); a call past `callTimeoutMs` `PubsubTimeoutError` (504); a message over the limit of the system `PubsubMessageTooLargeError` (413); refused credentials `PubsubAuthenticationError`. `.optional()` lets the service start without the connection: its publishes fail at once until it is back, its subscribers subscribe once it is, and what was published meanwhile is not received, since pub/sub keeps nothing. They come back through the restore of the connection (`ConnectionSpec.restore` of the core, on the providers page): the core runs it each time the connection is back, and again with backoff (1 s doubling up to 30 s) while one of them fails to subscribe, whatever the error, so a refused subscription no longer drops one for good. Until all are back the health check is `DOWN`, with the waiting classes in `waiting` and `connection: 'restoring'`; only a developer error (a mistake of the setup, which no retry heals) drops a subscriber and is logged as `error`. A driver built on another connection speaks the area’s errors too: `connect` of `@leyyo/pubsub-redis` or `@leyyo/pubsub-postgres` against a server that is away fails with `PubsubUnavailableError`, never with the error of the cache or SQL connection below it or of the library, so one `catch` covers every driver.",
    examples: [
      {
        id: 'pubsub-errors',
        title: 'Save the bike even when Redis is restarting',
        intro:
          'Redis restarted during a deploy, and for twenty seconds every bike edit answered 500: the save had worked, only the cache notice failed. A missed notice costs a few minutes of a stale cache, so the service now saves, warns and answers. Redis is closed by hand here (hidden) to stand for the restart.',
        kind: 'run',
        code: `import { logger } from '@leyyo/core';
import { PubsubHost, PubsubUnavailableError, pubsubs } from '@leyyo/pubsub';
import { PubsubMemory } from '@leyyo/pubsub/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [PubsubHost], setup: () => { PubsubMemory.configure({}).attach(); } }); // hide
await pubsubs.get().close(); // hide
const log = logger.named('velo.fleet');

// src/fleet/bike.service.ts
async function renameBike(bikeId: string, model: string): Promise<{ bikeId: string; model: string }> {
  // ... the bike is saved here
  try {
    await pubsubs.get().publish('caches.entry-changed', { data: { key: \`bike:\${bikeId}\` } });
  } catch (e) {
    if (!(e instanceof PubsubUnavailableError)) throw e;
    log.warn('cache notice not sent; the copies expire on their own', { bikeId }); // the save stands
  }
  return { bikeId, model };
}

const answer = await renameBike('b-17', 'Trail Blazer 2');
out('answer', answer);
for (const line of app.logs) if (!['leyyo.core.Lifecycle', 'leyyo.core.ProviderPool'].includes(line.logger)) out(\`log line (\${line.level})\`, { ...line, time: undefined }); // hide
await app.stop(); // hide`,
      },
      {
        id: 'pubsub-optional',
        title: 'A connection the service can run without',
        intro:
          'The live map runs on its own NATS server. When that server is down, renting a bike must still work; only the map stands still.',
        kind: 'code',
        code: `// src/main.ts
import { PUBSUB_NATS_CONFIG, PubsubNats } from '@leyyo/pubsub-nats';

PubsubNats.create('events').configure(PUBSUB_NATS_CONFIG).optional().attach();
// down at the start: logged once, probed in the background; its publishes fail at once with
// PubsubUnavailableError until it is back; its subscribers subscribe once it is back, tried again
// with backoff while one fails, and the health check is DOWN (connection: 'restoring') until all are`,
      },
    ],
    nest: 'The errors of each client, mapped by hand.',
  },
  {
    id: 'drivers',
    principles: ['12f-3'],
    level: 'scale',
    label: 'The drivers, and environments on one server',
    summary:
      "Redis on the node-redis of `@leyyo/cache-redis`, core NATS through its official client, and PostgreSQL’s `LISTEN` / `NOTIFY` on a database of `@leyyo/sql-postgres`. Redis and PostgreSQL fall back to `CACHE_REDIS_*` and `SQL_POSTGRES_*` (secrets excepted) and, when they open, share a connection the service attached already with the same parameters, so the cache and its invalidation use one Redis and nobody configures it twice. When a connection opens is no parameter: a root that opens at the start (`CACHE_REDIS_EAGER`, `SQL_POSTGRES_EAGER`) is shared all the same, and so is a pub/sub connection that is eager or holds its listeners back. The PostgreSQL connection the driver listens on follows the transport policy as a connection of `@leyyo/sql-postgres`: off loopback it needs verified TLS, and an exception stated on the pub/sub connection (`insecure: { reason }` in its options, `PUBSUB_POSTGRES_INSECURE_REASON`) goes with it to that connection (/providers/#transport-exceptions). Their servers carry no headers, so the message travels in a JSON envelope (`pubsubEnvelope`, `{ h, v }`). `channelPrefix: 'dev'` writes a first segment before every channel on the wire, so several environments share one server without hearing each other. The Redis driver needs one Redis server (or Sentinel), since pub/sub does not span the shards of a Redis Cluster and a proxy does not pass it: it refuses to share a cache connection set up with `.cluster()` or `.proxy()`, and asks the server when it opens, both as `leyyo.cache.redis.not-single-server`. Each driver has its setup class, `PubsubRedisSetup`, `PubsubNatsSetup` and `PubsubPostgresSetup`: `.native(...)` takes the options of node-redis for Redis and those of the NATS connection (whose servers and credentials give way to the config’s), and PostgreSQL takes none, since it listens on the pool of `@leyyo/sql-postgres`.",
    examples: [
      {
        id: 'pubsub-drivers',
        title: 'The setup line, per server',
        intro:
          'The subscribers and publishers never change; only `main.ts` says which server carries them. Staging and the sales demo share one Redis to save money.',
        kind: 'code',
        code: `// src/main.ts
import { PUBSUB_REDIS_CONFIG, PubsubRedis } from '@leyyo/pubsub-redis';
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
    id: 'push',
    level: 'scale',
    label: 'Messages pushed by a platform',
    summary:
      "Where nothing can listen between requests (an edge runtime), the platform receives the messages (a push subscription, the runtime's queue, a webhook) and hands them in. A subscriber in `push` mode never listens through the driver: `pubsub.subscribe({ channels, mode: 'push', handler })`, or every `@OnChannel` method with `subscribers.useMode('push')` before the start (the mode of the next `prepare` or `mount` whose options name none; `subscribers.mount({ mode: 'push' })` wins over it, `subscribers.mode` reads it, `DeliveryModeItems` lists the modes). The messages are handed in two ways, each answering one `DeliverResult` per message, in order. `subscribers.deliver({ pubsub, channel, messages })` takes the channel by its name or policy, without the prefix, as the handlers see it, on the connection `pubsub` (`main` by default): a channel no subscriber of the connection reads is the developer error `leyyo.pubsub.no-push-subscriber`, one read only by subscribers mounted in `pull` mode is `leyyo.pubsub.not-push`, so a message never comes twice, and after `subscribers.stop()` every message answers `dropped`. `pubsub.deliver(channel, messages)` takes `WireMessage`s for one connection, with the channel as it travelled, with the connection's `channelPrefix`; a channel of another prefix, or one no push subscriber listens on, answers `unmatched`. Each message goes to every push subscriber whose channels or patterns match, as a received message does: its own `event` context with the correlation id of its headers, one after the other per subscriber, `maxPending`, `handlerTimeoutMs`, the metrics and the hub's pauses (a paused push subscriber drops it); the call answers once every one was handled. The answer of a message is the worst of its subscribers: `failed`, then `invalid` (not JSON, or a bad `data-version`), then `dropped`, then `ok`. Nothing is tried again in the process (at most once); the platform decides what a `failed` message is worth. Pub/sub has no retry mode on purpose: the `RetryMode` of the message brokers (`in-process` or `single-try`) chooses who tries a message again, and here nobody does. A subscriber in `pull` mode (the default) never gets what `deliver` hands in, a push subscriber never gets what the driver receives, and a push subscriber never opens a connection. The message brokers and job queues pages have the same for messages and jobs.",
    examples: [],
    nest: 'A NestJS transport listens through its broker; a message a platform pushes is a route of your own that calls the handler by hand.',
  },
  {
    id: 'connection-scope',
    level: 'scale',
    label: 'Connection scope: one client for the process',
    summary:
      "`connectionScope` of the options (`PubsubConnectionScope`, a literal whose values `PubsubConnectionScopeItems` lists: `process` and `request`) says how long the client lives. `process`, the default, opens it once (at bootstrap when the connection is eager or a subscriber is on it, else on its first publish) and shares it with every call until shutdown, so `native` is one object for the process. `request` is for runtimes that forbid reusing a socket across requests (Cloudflare Workers): one client per request, so `native` belongs to the request that reads it and is never kept in a field or across requests. `pubsub.connectionScope` tells the scope, once the config is loaded for a connection that reads its config. It is given in code only (`.configure({ connectionScope })`): no driver config reads it, since it follows the runtime, not the deployment. Every driver runs `process` only today (`PubsubRedis`, `PubsubPostgres`, `PubsubNats` and `PubsubMemory`); `request` on one is the developer error `leyyo.pubsub.unsupported-scope`, never ignored: at `.attach()` for options in code, or at start when a driver turns the values of its config into options that ask for it. A driver that runs per request adds `request` to its `connectionScopes`. The scope does not change when it opens. A connection of the `request` scope never opens at start, also on a driver that opens at start by default (`PubsubMemory`): `eager: true` in its options, or `PUBSUB_{DRIVER}_EAGER` in its driver’s config, is the developer error `leyyo.pubsub.eager-request`, at `.attach()` for options in code or at start for a config, and `PUBSUB_EAGER=true` fails the start with it too while such connection is attached. A subscriber in `pull` mode (the default) is refused on a connection of the `request` scope: the start fails with the developer error `leyyo.pubsub.request-inbound`, for a held or a lazy subscriber too, since a subscriber holds its consumer open for the life of the process while a client of that scope closes with its request. Subscribers mounted in `push` mode (`subscribers.mount({ mode: 'push' })`) take nothing from the connection and are allowed. The calls on the connection are refused the same way: `pubsub.subscribe(...)` in `pull` mode (the default) and `pubsub.iterate(...)` on a connection of the `request` scope throw `leyyo.pubsub.request-inbound`; a subscription with `mode: \'push\'` (its messages handed in with `pubsub.deliver(...)`) is allowed.",
    examples: [
      {
        id: 'pubsub-connection-scope',
        title: 'The live map channel with one client per request, refused',
        intro:
          'The live map channel is tried with one client per request, as a Worker would need. No driver runs that way yet, so the attach refuses it, before any other check of the scope (`eager-request`, `request-inbound`) is asked.',
        source: 'pubsub-mono workspaces/base/README.md "Connection scope"',
        kind: 'run',
        logs: false,
        code: `import { PubsubConnectionScopeItems, PubsubHost, pubsubs } from '@leyyo/pubsub';
import { PubsubMemory } from '@leyyo/pubsub/testing'; // hide
import { testKit } from '@leyyo/test'; // hide
import { testTool } from '@leyyo/core/testing'; // hide

out('scopes', PubsubConnectionScopeItems);
const app = await testKit.app({ classes: [PubsubHost], setup: () => { PubsubMemory.configure({}).attach(); } }); // hide
out('connectionScope', pubsubs.get().connectionScope); // process: one client for the process

// one client per request: no driver runs it today
out('request', testTool.codeOf(() => PubsubMemory.create('edge').configure({ connectionScope: 'request' }).attach()));
await app.stop(); // hide`,
      },
    ],
    nest: 'A Redis client made in a provider lives as long as the module; a per-request client is written by hand.',
  },
  {
    id: 'operations',
    principles: ['12f-11'],
    level: 'scale',
    label: 'Health, metrics, hooks and endpoints',
    summary:
      "`PubsubHost` gives every connection a non-critical health check, `pubsub-<name>`, which asks the server for an answer (a connection not opened yet is `UP` with `connection: 'idle'` without asking, and held subscribers show as `held`); non-critical, because a pod without pub/sub can still serve. `pubsubMetrics` counts the received messages and their durations, labelled with the channel or the pattern a subscriber gave, never the channel a pattern matched, so the label values stay bounded and Prometheus never drowns in one series per bike. A hook (`pubsubs.hook(...)`) is told when a connection opens and closes and which endpoints it declares and observes (a subscriber of a channel or a pattern, a publisher at its first publish); the hub can pause and resume subscribers like the readers of a broker. With a tracer plugged into the core (`@leyyo/app-otel`), `publish` writes `traceparent` from the active span, and every message a subscriber handles, listened or pushed (`deliver`), runs in a span `process <channel>` (a `CONSUMER` span; the channel the message was published to), a child of the trace it carries; the subscriber method’s span (`INTERNAL`) is its child, and the lines written after the handler (its failure, the `complete()` of its call-scoped instances, `a pub/sub message could not be handled`) carry the trace ids. The span ends with `messaging.system`, `messaging.destination.name` (the channel), `messaging.message.id` when the driver has one, `ctx.kind` and `ctx.correlationId`; a failed handler ends it with its error, a handler aborted by a stop without one. The loop of an iterator runs in the caller’s context, so its messages get no span of their own; without a tracer nothing is started.\n\n**The subscribers at the health check.** Past the ping the check lists the subscribers of the pod (`pubsub.subscribers()`, iterators included) with their `channels`, `status` and `handling`: `running`, `starting`, `paused` (held by a pause of the hub, not a failure) or `down`, when its subscriptions were lost and the driver has not restored them yet, or a resume failed and is tried again. A `down` subscriber makes the check `DOWN`; the check is not critical, so the service turns `DEGRADED` and keeps its traffic. A pod without subscribers reports the ping alone.",
    examples: [
      {
        id: 'pubsub-operations',
        title: 'A log line when a connection opens and closes',
        intro:
          'After a night of “was the live map connected at all?”, operations asked for one line in the log when each connection opens and when it closes, with the options it runs with. A hook on the area, attached in `main.ts` before the start.',
        kind: 'run',
        code: `import { logger } from '@leyyo/core';
import { PubsubHost, pubsubs } from '@leyyo/pubsub';
import { PubsubMemory } from '@leyyo/pubsub/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const log = logger.named('velo.ops');

// src/main.ts
pubsubs.hook({
  opened: (e) => log.info('pub/sub opened', { name: e.name, tech: e.tech, options: e.fields }),
  closed: (e) => log.info('pub/sub closed', { name: e.name }),
});
const app = await testKit.app({ classes: [PubsubHost], setup: () => { PubsubMemory.configure({ maxPending: 500 }).attach(); } }); // hide
// the memory driver opens at the start; one of a server with no subscribers would open here, at its first publish
await pubsubs.get().publish('ops.app-started', { data: {} });
await app.stop(); // hide
for (const line of app.logs) if (!['leyyo.core.Lifecycle', 'leyyo.core.ProviderPool'].includes(line.logger)) out(\`log line (\${line.level})\`, { ...line, time: undefined }); // hide`,
      },
    ],
    nest: 'Health indicators and metrics written per client.',
  },
  {
    id: 'own-driver',
    principles: ['solid-o', 'solid-l'],
    level: 'extend',
    label: 'A driver of your own',
    summary:
      'A server the platform has no driver for gets one by extending `PubsubBase`, with a setup of `PubsubSetup`: the driver opens and closes its client, sends a message on the wire (`WireMessage`: channel, payload, headers; `pubsubEnvelope.pack` when the server has no headers), starts a listener (`WireListener`) for channels and patterns, asks the server for an answer (`ping`) and maps its library’s errors (`errorClassOf`). The base gives it the rest: the channel and header checks, the correlation id, data versions and baggage, `maxPending`, handler timeouts and their grace, `callTimeoutMs`, subscribers and publishers, metrics, health, hooks and endpoints. So a new driver is a few hundred lines that know one library, and every rule on this page holds for it the day it ships. `pubsubSuite` of `@leyyo/pubsub-testing` is the shared suite every driver passes. A driver says in `static defaultEager` whether its connections open at the start when neither their `eager` nor the area’s key decides: `false` on `PubsubBase`, `true` on `PubsubMemory`, which opens nothing real.',
    examples: [
      {
        id: 'pubsub-own-driver',
        title: 'The shape of a driver',
        intro:
          'A partner runs its own messaging server, Acme, and Velo must hear its station alerts. What the driver writes; `PubsubMemory` is a complete one to read.',
        kind: 'code',
        code: `// src/pubsub-acme.ts
import { PubsubBase, type PubsubSetup, PubsubUnavailableError, pubsubEnvelope, type PubsubErrorClass, type WireListenOptions, type WireListener, type WireMessage } from '@leyyo/pubsub';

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

// test/acme.test.ts: the tests every driver passes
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
    takes:
      'once: the service starts without it; its subscribers subscribe once it is back, tried again until all are',
  },
  {
    method: '.hook(hook)',
    takes: 'any number: a hook of this connection only, told when it opens and closes',
  },
  {
    method: '.attach()',
    takes:
      'adds the connection to the pool; it opens at bootstrap with a pull subscriber or `eager` (the memory driver by default), else on its first use',
  },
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
