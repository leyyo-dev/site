/**
 * The message broker page (`/brokers/`), in four parts: a broker, a message and its
 * headers, listeners and producers, groups; retries and dead letters, replaying them, a handler
 * that takes too long, data versions, topic names and policies, the errors and an optional broker,
 * the drivers, hooks over a broker, health and metrics; a driver of your own. The examples run on
 * `BrokerMemory` of `@leyyo/broker/testing` (nothing to install). Each example's code is run as it is by `npm run examples:generate brokers`
 * (`commands/examples.cjs`); its outputs go into `brokers.generated.json`.
 *
 * The page draws the examples `natural` (`src/components/natural.ts`): each `out('label', expr);`
 * is shown as `console.log(expr);`, so an example reads as an application's code, one scenario
 * each; lines of the test harness end with `// hide`. Edge cases and misuse errors are told in
 * the summary.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const BROKERS_SECTIONS: readonly PiiSink[] = [
  {
    id: 'connect',
    principles: ['12f-4'],
    level: 'build',
    label: 'A broker, a topic and a message',
    summary:
      "A broker carries what happened from the service that knows it to every service that cares: `rentals.rental-created` is published once, and billing, mail and the warehouse each handle it in their own time, even if one of them is down when it happens. A broker carries events only, never a request waiting for its answer: a call that needs an answer goes to the other service over HTTP (`@Remote`), where a time limit, a retry and the error by its class are already the client’s work. A broker is set up once in `main.ts` with its driver, `BrokerKafka.configure(BROKER_KAFKA_CONFIG).attach()`; `BrokerHost` checks its config at the start and closes it at the end; it opens at the start when it has listeners (or `eager: true`), else on its first publish, so a service that only publishes loads the client library only when it sends (readiness answers `UP` with `connection: 'idle'` until then, and a wrong secret shows on that first call). `publish(topic, { key, data, dataVersion })` sends a message; `subscribe({ topics, purpose, handler })` reads it in the group `<service>.<purpose>`. Topics are `<domain>.<event-name>` in kebab-case and are made when first used. A breaking change of the payload keeps its topic, since `dataVersion` travels in a header; one that consumers cannot read side by side may move to a topic ending in `v2`, `v3`, ... (`orders.order-created.v2`), while the first version has none, and a `v0`, a `v1` or a version anywhere else in the name still works and is warned about once. Why the broker wraps every message in headers of its own instead of sending your data as it is: the receiving service needs to know which shape the data has (`data-version`), how to read it (`content-type`) and which call it belongs to (`correlation-id`). The handler gets that back without reading a header: it runs in a context with the same correlation id, so the log lines of both services share it, and `message.dataVersion` tells the shape. The context fields marked `propagate` (a tenant, a user) travel in the W3C `baggage` header too, and come back only on a broker that trusts its publishers (see the drivers). Who sent a message is not a header of its own: a publisher that must prove it sends a token, which `@Authenticate` checks on the listener. The examples run on `BrokerMemory` of `@leyyo/broker/testing`; while developing, an application runs on a driver against a local server, as it will in production. An application of one process that may lose its messages (a demo, a preview deploy) may run on `BrokerMemory` too: outside `development` and `test` it opens only with a stated reason, `BROKER_MEMORY_REASON='one process'` or `.configure({ memory: { reason: 'one process' } })`, logged as a warning; without one the start fails with `leyyo.broker.memory.refused` (since `@leyyo/broker` 2.0.109). In `development` it only warns.",
    examples: [
      {
        id: 'brokers-connect',
        title: 'Billing hears about a rental, without the rental service calling it',
        intro:
          'Billing used to be called over HTTP when a rental started, and every billing deploy made rentals fail for a minute. Now the rental service only says what happened, and billing reads it when it can. On its first day the billing developer logs what arrives. The memory broker stands for Kafka here; the same code runs on RabbitMQ, NATS or a cloud broker. Both sides run in one process here, the rental service (`@velo/rentals`), so the group starts with `rentals`; in the billing service it starts with that service’s own name. The lines that start the application are left out.',
        kind: 'run',
        code: `import { logger } from '@leyyo/core';
import { BrokerHost, brokers } from '@leyyo/broker';
import { BrokerMemory } from '@leyyo/broker/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

// src/main.ts: BrokerKafka.configure(BROKER_KAFKA_CONFIG).attach();
const app = await testKit.app({ classes: [BrokerHost], setup: () => { BrokerMemory.configure({}).attach(); } }); // hide
const log = logger.named('velo.billing');

// billing’s side: src/billing/rental-events.ts
const subscription = await brokers.get().subscribe({
  topics: 'rentals.rental-created',
  purpose: 'billing', // the pods of billing share this group
  handler: async (message) => {
    log.info('rental heard', { rentalId: message.key, data: message.data, dataVersion: message.dataVersion, headers: message.headers });
  },
});
out('subscription.group', subscription.group);

// the rental service’s side: src/rentals/rental.service.ts
await brokers.get().publish('rentals.rental-created', { key: 'r-1001', data: { bikeId: 'b-17', hours: 3 }, dataVersion: 2 });
await (brokers.get() as BrokerMemory).drain(); // hide
await app.stop(); // hide
for (const line of app.logs) if (!['leyyo.core.Lifecycle', 'leyyo.core.ProviderPool'].includes(line.logger)) out(\`log line (\${line.level})\`, { ...line, time: undefined }); // hide`,
      },
    ],
    nest: '`@nestjs/microservices` with a transport per broker (`Transport.KAFKA`, `Transport.RMQ`), `@EventPattern` handlers; retries, dead letters, versions and the correlation id are written by hand.',
  },
  {
    id: 'listeners',
    principles: ['inversion-of-control'],
    level: 'build',
    label: 'Listeners and producers',
    summary:
      "The event side of controllers and remotes. A `@Listener` class handles topics with its `@OnEvent` methods, which run through the handler pipeline of the core like a route: middleware, `@Input` that checks the data, duration limits; data that does not pass goes to the dead letters without retries, since no retry can fix it. A `@Producer` class publishes with its `@Publish` methods, which check their data before anything is sent, against `@Input` or, without it, against the method’s input recorded in `types.json` by `leyyo extract` (an interface, named on `@Input` by its FQN when it is written: `@Input('velo.rentals.BikeRented')`), as a listener checks what it receives: data that does not fit is a `ValidationError` to the caller, and nothing is sent, so a malformed event never leaves the service. Why check on both sides: the producer’s check catches the bug where it was made, with a stack trace of the caller; the listener’s check protects it from producers it does not control. Why a `@Publish` method’s body is only `return published(rental, options)`: `@Producer` replaces the body with the code that checks and sends; the placeholder is there so TypeScript sees a method that uses its arguments and returns a promise, and it fails with `leyyo.broker.not-a-producer` if the class lacks `@Producer`. Both are injectable; the listeners subscribe in the serve stage, the last of a start, after the brokers opened at bootstrap (held back with `.configure({ listeners: false })` or `BROKER_LISTENERS=off`, logged once and shown as `held` in readiness, until `listeners.start(broker?)`: web pods without consumers and worker pods with them from one image), and stop at shutdown, and the message itself is in the handler context (`ctx.get(EVENT_MESSAGE)`). The interface form is the suggested one: no class and no decorator to keep in step with the type, the TypeScript type is the contract that `leyyo extract` records, and an interface in the service's types package is the very type a front end imports, so both sides check one shape. Under the example the TypeScript and the JavaScript it becomes stand side by side: the interface leaves no trace at run time, and `types.json` keeps its shape. A class run in an isolated worker (`@Isolated()`, the scheduler’s `@Lazy() @Isolated()` jobs, a `@Lazy() @Isolated()` listener) opens no broker: its producers publish through the main thread’s open broker of the same name (`isolated.relay`, relay name `leyyo.broker.publish`), in the context of the worker’s call, with the main thread’s headers, metrics and policies; an error comes back as its class. `ensureTopics` and `replay` go the same way (relay names `leyyo.broker.ensure-topics` and `leyyo.broker.replay`). A broker taken by hand needs nothing attached there: `brokers.get('events')` in a worker (or `brokers.find`) is a stand-in for the main thread’s broker of that name, which opens no connection and whose `publish`, `publishMany`, `ensureTopics` and `replay` go to the main thread; a name the main thread has not fails there with `leyyo.broker.not-found`, and what would open a connection in the worker (`connect`, `subscribe`, `native`) is the developer error `leyyo.broker.worker-call`, since listeners belong to the main thread. An abort of the worker’s call rejects its wait at once but never stops a publish, an `ensureTopics` or a `replay` the main thread began: a message half sent cannot be taken back, so a worker that must not send after an abort checks `isolated.signal` before it publishes (the isolated workers page, /isolated-workers/#relay).",
    examples: [
      {
        id: 'brokers-listeners',
        title: 'Invoice a rental as soon as it starts',
        intro:
          'The rental service announces each rental through a producer; billing turns it into a draft invoice at 9 € an hour. `rentalEvents` is the producer the running rental service holds.',
        kind: 'run',
        compiled: 'rentals',
        code: `import { Field, Input, Output, logger, type HandlerContext } from '@leyyo/core';
import { BrokerHost, EVENT_MESSAGE, Listener, OnEvent, Producer, Publish, brokers, published, type ProduceOptions } from '@leyyo/broker';
import { BrokerMemory } from '@leyyo/broker/testing'; // hide
import { MinLength } from '@leyyo/rule-validator';
import { testKit } from '@leyyo/test'; // hide

const log = logger.named('velo.billing');

// src/rentals/rental-created.dto.ts
class RentalCreatedDto {
  @Field('string')
  @MinLength(1)
  bikeId!: string;

  @Field('leyyo.core.Integer')
  hours!: number;
}

// billing’s side: src/billing/billing.listener.ts
@Listener({ purpose: 'billing' }) // group: <service>.billing
class BillingListener {
  @OnEvent('rentals.rental-created')
  @Input(RentalCreatedDto)
  @Output('undefined')
  async created(rental: RentalCreatedDto, ctx: HandlerContext): Promise<void> {
    const rentalId = ctx.get(EVENT_MESSAGE).key; // the message key is the rental id
    log.info('invoice drafted', { rentalId, bikeId: rental.bikeId, eur: rental.hours * 9 });
  }
}

// the rental service’s side: src/rentals/rental.producer.ts
@Producer()
class RentalProducer {
  @Publish('rentals.rental-created', { dataVersion: 1 })
  @Input(RentalCreatedDto)
  created(rental: RentalCreatedDto, options?: ProduceOptions): Promise<void> {
    return published(rental, options); // the body is replaced by @Producer
  }
}
// compiled-end

const app = await testKit.app({ classes: [BrokerHost, BillingListener, RentalProducer], setup: () => { BrokerMemory.configure({}).attach(); } }); // hide
const rentalEvents = app.get(RentalProducer); // hide
// src/rentals/rental.service.ts, once the rental is saved
await rentalEvents.created({ bikeId: 'b-17', hours: 3 }, { key: 'r-1001' });
await (brokers.get() as BrokerMemory).drain(); // hide
await app.stop(); // hide
for (const line of app.logs) if (!['leyyo.core.Lifecycle', 'leyyo.core.ProviderPool'].includes(line.logger)) out(\`log line (\${line.level})\`, { ...line, time: undefined }); // hide`,
      },
      {
        id: 'brokers-listeners-interface',
        title: 'The same event as an interface, and a rental that never leaves',
        intro:
          'No `@Input`, no `@Output`: `leyyo extract` records the parameter and the return type of each method, so the producer checks what it sends and the listener what it receives against the interface, which lives in the types package of the rental service. A bug in the app sent a rental without a bike and for zero hours; the producer refuses it before it reaches Kafka, and the caller learns why.',
        kind: 'run',
        compiled: 'rentals',
        code: `import { defineNamespace, Fqn, type ValidationError, logger, type HandlerContext } from '@leyyo/core';
import { BrokerHost, EVENT_MESSAGE, Listener, OnEvent, Producer, Publish, brokers, published, type ProduceOptions } from '@leyyo/broker';
import { BrokerMemory } from '@leyyo/broker/testing'; // hide
import type { Integer, PlainText } from '@leyyo/rule-types';
import { testKit } from '@leyyo/test'; // hide

const FQN = defineNamespace('velo.rentals');
const log = logger.named('velo.billing');

// in @velo/rentals-types: the shape both services import
export interface RentalCreated {
  bikeId: PlainText;
  hours: Integer<{ min: 1 }>;
}

@Fqn(FQN)
@Listener({ purpose: 'billing' })
export class BillingListener {
  @OnEvent('rentals.rental-created')
  async created(rental: RentalCreated, ctx: HandlerContext): Promise<void> {
    log.info('invoice drafted', { rentalId: ctx.get(EVENT_MESSAGE).key, bikeId: rental.bikeId, eur: rental.hours * 9 });
  }
}

@Fqn(FQN)
@Producer()
export class RentalProducer {
  @Publish('rentals.rental-created', { dataVersion: 1 })
  created(rental: RentalCreated, options?: ProduceOptions): Promise<void> {
    return published(rental, options); // the body is replaced by @Producer
  }
}
// compiled-end

const app = await testKit.app({ classes: [BrokerHost, BillingListener, RentalProducer], setup: () => { BrokerMemory.configure({}).attach(); } }); // hide
const rentalEvents = app.get(RentalProducer); // hide
await rentalEvents.created({ bikeId: 'b-17', hours: 3 }, { key: 'r-1001' });
try {
  await rentalEvents.created({ bikeId: '', hours: 0 }, { key: 'r-1002' }); // the bug
} catch (e) {
  out('refused', (e as ValidationError).items.map((item) => \`\${String(item.params['path'])}: \${item.message}\`));
}
await (brokers.get() as BrokerMemory).drain(); // hide
await app.stop(); // hide
for (const line of app.logs) if (!['leyyo.core.Lifecycle', 'leyyo.core.ProviderPool'].includes(line.logger)) out(\`log line (\${line.level})\`, { ...line, time: undefined }); // hide`,
      },
    ],
    nest: '`@EventPattern` on a controller method and `ClientProxy.emit(...)`; the data is checked by a `ValidationPipe` if one is bound, and a producer sends whatever it is given.',
  },
  {
    id: 'lazy-listeners',
    level: 'scale',
    principles: ['single-source'],
    label: 'A listener loaded on its first message',
    summary:
      'A class of `@Listener` is imported at start, since its decorators must run for it to be known. A listener that handles a rare event with a heavy class (a report, an export, a large library) need not be in memory on every pod until that event comes. A lazy listener is declared by the FQN of its class with `listeners.lazy(entry, options)` and found through a unit of `@leyyo/core` (`defineUnit`): its consumer subscribes at start like any listener, and its file is imported only when its first message comes. Why the consumer subscribes at start and only the class waits (broker-mono’s design, decision 18): the group exists, the partitions are assigned and no message is missed while the class is not loaded; so the topics and the options are declared in `listeners.lazy`, read without importing the class.\n\n**The declaration.** It takes the options of `@Listener` (`broker`, `purpose`, `isBroadcast`, `fromBeginning`, `retries`, `retryDelayMs`, `retryMaxDelayMs`, `handlerTimeoutMs`, `handlerGraceMs`) and `topics`, and is the listener’s only declaration: the class has `@Listener()` without options and an `@OnEvent` method for each declared topic; without a `purpose` the group is named after the class (`velo.reports.ReportListener` → `report`). `entry` is the FQN or its `lazyEntry` handle. It is called where the units are defined, before the start: a malformed FQN (`leyyo.broker.invalid-listener`), an empty `topics` (`leyyo.broker.no-topics`), an FQN declared twice (`leyyo.broker.duplicate-listener`) and a call after the listeners were prepared (`leyyo.broker.lazy-after-start`) are refused at once, and an FQN that no unit lists stops the start (`leyyo.broker.lazy-without-unit`).\n\n**The first message.** The listener is an inbound user of its broker, so the broker opens at bootstrap, and it is held back like any listener while the broker’s listeners are off (`listeners.held()` names its FQN); a pushed lazy listener opens nothing at start and is never held (the next section), and loads on its first pushed message. The first message loads the unit into the application’s container and compiles the class, once: concurrent messages share the load, and the load is logged at `info` (`lazy listener loaded`, with `loadMs`). A failed load fails that try of the message, never the consumer: the message is tried again (`retries`, each try loading again) and then goes to `<topic>.dlq` like any failure, with `leyyo.broker.lazy-load-failed` (a module that does not load), `lazy-not-a-listener`, `lazy-topics-mismatch` (the `@OnEvent` topics differ from the declared ones) or `lazy-declared-twice` (options on its `@Listener`). A class imported early by other code is still the lazy listener, subscribed once; a `@Listener` class that `listeners.lazy` does not name stays eager.\n\n**The shared lazy host.** The declaration rests on `lazyHost` of `@leyyo/core`, as `scheduler.lazy` of `@leyyo/scheduler`, `workers.lazy` of `@leyyo/queue`, `subscribers.lazy` of `@leyyo/pubsub`, `mqttSubscribers.lazy` of `@leyyo/mqtt` and `wsServer.lazy` of `@leyyo/websocket` do: the same check at start, one shared load, a failed load tried again on the next use. Only the broker retries the message and dead-letters it; a lazy subscriber of pub/sub or MQTT loses it. What it does not do: a unit loads whole, so a listener meant to load alone has a unit of its own, and loaded code stays until the process ends.\n\n**Marked on the class.** A listener can instead keep its declaration on the class, where an eager listener has it, and be marked `@Lazy()` of `@leyyo/core`: no `listeners.lazy` call and no unit. `leyyo extract` reads the class and writes its record into `src/leyyo/gen/lazy.ts`, which `main.ts` imports first; the record (kind `listener`) holds `{ options, methods: [{ member, args }] }`, the options of `@Listener` and the topics of each `@OnEvent` method, from literal values only (a constant or a policy imported from elsewhere is reported and the class left out, as is a class without an `@OnEvent` method). The record holds the `@OnEvent` methods of the class and of the classes of the package it extends: one with `@OnEvent` replaces the base’s handler on the same member, an override without it keeps the base’s, and a base class of another package is reported by `leyyo extract` and the class left out. At start the listener is subscribed from its record through the same path as `listeners.lazy`, importing nothing, and its class loads on its first message (`lazy listener loaded`).\n\n**A stale record.** When it loads, its declaration is compared with its record: a record that differs (`leyyo extract` was not run after the class changed) is the developer warning `leyyo.core.lazy.stale.record`, and the consumer keeps the recorded topics and options until the next start. A message of a recorded topic that the class no longer handles fails with `leyyo.broker.lazy-topics-mismatch` and goes through the retries to `<topic>.dlq`, never acknowledged unhandled, so it is replayed after `leyyo extract` and a new start; a topic the class added is not subscribed until then. With `LEYYO_LAZY=off` (tests), or when other code imported the class before the start, the listener is mounted as an eager one from its class, and its record only compared with it. A class with a record that `listeners.lazy` declares too stops the start (`leyyo.broker.duplicate-listener`): keep one of the two; a record without a topic stops it too (`leyyo.broker.no-topics`). The lazy loading page runs such a listener with a stale record.\n\n**Lazy and isolated.** A `@Lazy()` listener marked `@Isolated()` of `@leyyo/core` too is never loaded on the main thread: every message runs in a `worker_threads` worker of its own that ends after the message, so a rare heavy message (a report, an export) frees what it imported (/isolated-workers/#why). It is opt-in per class: only a class with both decorators runs so, and its record says `isolated`, with the URL of its module. The main thread subscribes the listener from its record at start, as for any lazy listener, and takes its messages; it keeps the consumer, the retries and the dead letters. For each message the worker thread loads the class and runs the `@OnEvent` method of the message’s topic in the event context the broker opened (correlation id, messaging fields, the headers as the request), with `ctx.get(EVENT_MESSAGE)` as on the main thread. The message’s `signal` (its `handlerTimeoutMs`, the stop of its consumer, a pause, the close of the broker) aborts the worker thread’s (`isolated.signal`). At the timeout the worker is ended after its grace, and the message then comes again, as for a listener loaded on the main thread; a stop only tells the thread, and the method may end its work within the stop’s wait. An error of the method is revived as its class, with the worker’s stack, and fails the try: the retries and `<topic>.dlq` follow as for any listener. What the method publishes goes out on the main thread’s brokers (/isolated-workers/#relay). A message costs a worker start, about 80 to 170 ms with the imports of the class, against microseconds for a listener loaded on the main thread: keep it for the rare heavy message, and leave a listener of frequent messages a plain or lazy one.',
    examples: [
      {
        id: 'brokers-lazy-listener',
        title: 'The monthly report, loaded when finance asks for it',
        intro:
          "Finance asks for the rentals report a few times a month, and its listener pulls in a spreadsheet library that every pod of the service loaded at every deploy. Now the listener is declared by its FQN: the group subscribes at start, and the file is imported on the first request. The entry stands for `() => import('./report.listener.ts')`; its module is written inline so the page runs in one file.",
        source: 'broker-mono workspaces/base/README.md "Lazy listeners"; design decision 18',
        kind: 'run',
        code: `import { defineUnit, Fqn, Input, Output, logger } from '@leyyo/core';
import { config, Container, Lifecycle, Registry, testResets } from '@leyyo/core'; // hide
import { BrokerHost, Listener, OnEvent, brokers, listeners } from '@leyyo/broker';
import { BrokerMemory } from '@leyyo/broker/testing'; // hide
import { testTool } from '@leyyo/core/testing'; // hide

const log = logger.named('velo.reports');

// src/reports/reports.unit.ts: imported at start; it names the file without importing it
defineUnit('velo.reports.ReportsUnit', {
  entries: {
    'velo.reports.ReportListener': async () => {
      // src/reports/report.listener.ts, imported only on the first message
      @Fqn('velo.reports.ReportListener')
      @Listener() // no options: listeners.lazy is the only declaration
      class ReportListener {
        @OnEvent('reports.report-asked')
        @Input('string')
        @Output('undefined')
        async asked(month: string): Promise<void> {
          log.info('report built', { month });
        }
      }
      return { ReportListener };
    },
  },
});

// the only declaration of the listener: its topics and options
listeners.lazy('velo.reports.ReportListener', {
  topics: ['reports.report-asked'],
  purpose: 'reports',
  retries: 3,
});

// src/main.ts: BrokerKafka.configure(BROKER_KAFKA_CONFIG).attach();
// hide-start
const lines = logger.$testCapture();
config.load({ sources: [testTool.source()] });
BrokerMemory.configure({}).attach();
const container = new Container({ classes: (cls) => cls === BrokerHost || cls.name === 'ReportListener' });
const lifecycle = new Lifecycle({ container, registry: new Registry() });
await lifecycle.start();
// hide-end
// the service is running: the group subscribed, nothing of the reports is loaded yet
out('groups', listeners.list().map((l) => l.group));

// finance asks twice; the first message loads the listener, the second finds it loaded
await brokers.get().publish('reports.report-asked', { key: 'm-1', data: '2026-11' });
await brokers.get().publish('reports.report-asked', { key: 'm-2', data: '2026-10' });
await (brokers.get() as BrokerMemory).drain(); // hide
await lifecycle.stop(); // hide
await testResets.$testRun(); // hide
for (const line of lines) if (!['leyyo.core.Lifecycle', 'leyyo.core.ProviderPool'].includes(line.logger)) out(\`log line (\${line.level})\`, { ...line, time: undefined, fields: { ...line.fields, loadMs: undefined } }); // hide`,
      },
      {
        id: 'brokers-lazy-record',
        title: 'The same listener, its options kept on the class',
        intro:
          'Declaring the report listener in two places (its topics in `listeners.lazy`, its method on the class) was one place too many. Marked `@Lazy()`, it keeps its decorators; `leyyo extract` records them, and the group still subscribes at start without importing the file.',
        source:
          'broker-mono workspaces/base/README.md "A listener marked `@Lazy()`"; common-mono workspaces/core/README.md "Lazy classes from records: `@Lazy()`"; use case broker-u351',
        kind: 'code',
        result:
          'at start the group subscribes to `reports.report-asked` from the record, and nothing is imported; the first message loads the file. A topic removed from the class without running `leyyo extract` fails its messages with `leyyo.broker.lazy-topics-mismatch`, through the retries to `reports.report-asked.dlq`, and the load logs `leyyo.core.lazy.stale.record`.',
        code: `// src/reports/report.listener.ts: never imported at start (other code uses import type only)
import { Fqn, Input, Lazy } from '@leyyo/core';
import { Listener, OnEvent } from '@leyyo/broker';

@Fqn('velo.reports.ReportListener')
@Lazy()
@Listener({ purpose: 'reports', retries: 3 })
export class ReportListener {
  @OnEvent('reports.report-asked')
  @Input('string')
  async asked(month: string): Promise<void> { /* builds the workbook */ }
}

// src/main.ts: the records first, never the files of the lazy classes
import './leyyo/gen/lazy.ts'; // written by leyyo extract (npm run dev runs leyyo extract --watch)`,
      },
      {
        id: 'brokers-lazy-isolated',
        title: 'The monthly report, each request built in a worker of its own',
        intro:
          'Lazy loading kept the workbook library out of the pods until the first report was asked for, and then it stayed in the memory of the pod that got the message until the next deploy. Reports are asked for a few times a month, so the listener is now `@Lazy() @Isolated()`: the main thread keeps the consumer, each request is built in a worker that ends with it, and the event that says the report is ready leaves through the main thread’s broker.',
        source:
          'broker-mono workspaces/base/README.md "A listener marked `@Lazy() @Isolated()`" and "Producers in an isolated worker"; tests broker-t378, broker-t379, broker-t380',
        kind: 'code',
        result:
          'at start the group subscribes to `reports.report-requested` from the record, and the class is never loaded on the main thread. A request runs in a worker thread, in the event context of its message (the correlation id of its headers), and `reports.report-built` is published by the main thread’s broker `main` in that context. A request the method rejects fails the try with the error’s own class and goes through the retries to `reports.report-requested.dlq`; a stop of the listener aborts `isolated.signal` in the worker.',
        code: `// src/reports/report.listener.ts: loaded only in the worker of a message
import { Fqn, inject, Input, Isolated, Lazy } from '@leyyo/core';
import { Listener, OnEvent } from '@leyyo/broker';
import { buildWorkbook } from './workbook.ts'; // the heavy import

@Fqn('velo.reports.ReportListener')
@Lazy()
@Isolated()
@Listener({ purpose: 'reports' })
export class ReportListener {
  private readonly _reports = inject(ReportProducer); // a @Producer

  @OnEvent('reports.report-requested')
  @Input(ReportRequestedDto)
  async requested(data: ReportRequestedDto): Promise<void> {
    const file = await buildWorkbook(data.month);

    // sent by the main thread's broker, in the context of this message
    await this._reports.built({ month: data.month, file });
  }
}`,
      },
    ],
    nest: 'A `@EventPattern` handler lives in a module that is imported at start; `LazyModuleLoader` can load a module later, but nothing subscribes for a handler whose module is not loaded.',
  },
  {
    id: 'push',
    level: 'scale',
    label: 'Messages pushed by a platform',
    summary:
      "Where a platform hands the messages over instead of a consumer taking them from the broker (a queue consumer of an edge runtime, a function triggered by a topic, a push subscription of a hosted broker), the listeners run in `push` mode: no consumer of the driver starts, and the platform’s messages go to `listeners.deliver(...)`, which runs each in the `@OnEvent` method of its topic and answers a `DeliveryOutcome` per message, in their order. `listeners.useMode('push')` sets the mode of the next mount when its options say nothing (`listeners.mode` reads it, `pull` by default); call it before the start, as listeners mounted already keep their mode. `mount({ mode })` sets it for one mount, and `subscribe({ ..., mode: 'push' })` for one consumer without `BrokerHost`.\n\n**Delivering messages.** `listeners.deliver({ broker?, group?, topic, messages, retryMode? })` finds the listener mounted with `mode: 'push'` that reads the topic (by name or by its policy; `broker` is `main` when left out); `group` (`<service>.<purpose>`) is needed only when several listeners read the topic, since each has its own group and gets every message. `Subscription.deliver(topic, messages, { retryMode? })` does the same on a consumer of `subscribe({ mode: 'push' })`. The messages are `WireMessage`s the host builds from the platform’s: `value` the JSON body as text, `headers` a record of strings (a `correlation-id` header gives the message’s context its correlation id, otherwise a new one is made), `key` and `messageId` text, `deliveryCount` an integer from 1; every field is checked, not trusted. Each message is handled as a pulled one: its context, `@Input` (data that is not JSON or does not pass goes to `<topic>.dlq` at once), `handlerTimeoutMs` and its grace, its dead letter, the metrics; `deliver` never rejects for a message, an error is in its outcome.\n\n**The outcome.** A `DeliveryOutcome` has four fields: `isAcked` (the platform acknowledges the message: it was handled, or moved to `<topic>.dlq`; otherwise it is given back, to be delivered again), `result` (how it was settled, as the `result` of `broker_messages_consumed_total`: `ok`, `retried`, `dead-letter`, `expired`, past its deadline and acknowledged unrun, or `kept`, a dead letter whose handler failed, given back; missing for a message given back unsettled: a failed try of `single-try`, a stop, a pause, a lost lease, an overrun), `error` (why it is given back; missing for an acknowledged message) and `retryDelayMs` (for a failed try of `single-try` with tries left: the wait before the next try, for the host to pass to the platform’s retry). `WireMessage` and `DeliveryOutcome` are stable public contracts: a host maps an outcome to the platform’s own answer, so a change to them is a breaking change.\n\n**Who retries.** `retryMode` says who tries a failed message again: `single-try` (the default) tries once per delivery and gives a failed try with tries left back at once (`isAcked: false`) with `retryDelayMs`, the wait `in-process` would have made (`retryDelayMs` of the listener, doubled per try, at most `retryMaxDelayMs`), logged as a warning; the platform’s `deliveryCount` counts the tries, so once `retries + 1` are spent the message goes to `<topic>.dlq` and is acknowledged, and a delivery past that count goes there untried (`BrokerDeliveryLimitError`); without `deliveryCount` every delivery is a first try. `in-process` runs the tries here, waiting between them, for a platform that delivers a message once.\n\n**Opening and holding back.** What a pushed listener opens: nothing at start. It takes nothing from its broker, so it is not an inbound user of it (`usedBy` lists it, `hasInbound` stays `false`) and the broker stays closed until its first publish, or the first dead letter of a pushed message, which also creates `<topic>.dlq`. A pushed listener is never held back and never waits for an optional broker that is down. Lazy listeners, declared with `listeners.lazy` or marked `@Lazy()`, load on their first pushed message, as on their first pulled one.\n\n**Order, stops and refusals.** The messages of one `deliver` call run one after another, in their order; separate calls run concurrently. A consumer that is stopped, paused or closed, and `listeners.deliver` after `listeners.stop()` (a shutdown), give every message back untried with `BrokerUnavailableError`, so the platform delivers it again, to the next pod. The refusals: `leyyo.broker.not-found` (an unknown broker), `no-push-listener` (no listener of the topic and group is mounted), `ambiguous-listener` (several pushed listeners read the topic and no `group` says which), `not-push` (the listener or consumer pulls: a message pushed to it as well could be handled twice), `unknown-topic` (`Subscription.deliver` with a topic the consumer does not read) and `invalid-options` (messages that are not `WireMessage`s, a mode or retry mode that is not one of the literals, a pushed broadcast, or `mode: 'push'` on Leyyo’s own topics). On the function platforms the host is written already (the serverless functions page): `lambdaSqs` of `@leyyo/broker-aws` takes the batches of the SQS queue that triggers a Lambda, `functionsServiceBus` of `@leyyo/broker-azure` the messages of a Service Bus subscription on Azure Functions, and `functionsPubsub` of `@leyyo/broker-gcp` what Pub/Sub pushes to a Cloud Run function. Push for `@leyyo/pubsub` is not built yet; the job queues page has the same for jobs (`workers.deliver`).",
    examples: [
      {
        id: 'brokers-push',
        title: 'Returned bikes, handed over by the platform',
        intro:
          'The returns service of Velo moves to a platform whose queue consumer hands the messages over. Its listeners run pushed: the broker stays closed at start, and the platform’s batch goes to `listeners.deliver`. One message is not JSON; the invoice listener fails a message on every try, and the platform redelivers it with its count.',
        source:
          'broker-mono workspaces/base/README.md "Messages pushed by a platform"; use case broker-u360',
        kind: 'run',
        logs: false,
        code: `import { Input, Output } from '@leyyo/core';
import { config, Container, Lifecycle, Registry, testResets } from '@leyyo/core'; // hide
import { BrokerHost, Listener, OnEvent, brokers, listeners } from '@leyyo/broker';
import { BrokerMemory } from '@leyyo/broker/testing'; // hide
import { testTool } from '@leyyo/core/testing'; // hide

const returned: string[] = [];

@Listener({ purpose: 'returns' })
class ReturnListener {
  @OnEvent('rentals.bike-returned')
  @Input('string')
  @Output('undefined')
  async returned(bikeId: string): Promise<void> {
    returned.push(bikeId);
  }
}

@Listener({ purpose: 'invoices', retries: 2, retryDelayMs: 20 })
class InvoiceListener {
  @OnEvent('rentals.rental-ended')
  @Input('string')
  @Output('undefined')
  async ended(rentalId: string): Promise<void> {
    throw new Error(\`no price for \${rentalId}\`);
  }
}

// src/worker.ts, before the start
listeners.useMode('push');
// hide-start
config.load({ sources: [testTool.source()] });
BrokerMemory.configure({ eager: false }).attach();
const container = new Container({ classes: (cls) => cls === BrokerHost || cls === ReturnListener || cls === InvoiceListener });
const lifecycle = new Lifecycle({ container, registry: new Registry() });
// hide-end
await lifecycle.start();
out('the broker is open after the start', brokers.get().isConnected);

// the platform's batch of returned bikes
const outcomes = await listeners.deliver({
  topic: 'rentals.bike-returned',
  messages: [
    { value: JSON.stringify('b-17'), headers: { 'correlation-id': 'c-ret-1' }, messageId: 'm-1', deliveryCount: 1 },
    { value: JSON.stringify('b-23'), headers: {}, messageId: 'm-2', deliveryCount: 1 },
    { value: '{not json', headers: {}, messageId: 'm-3', deliveryCount: 1 },
  ],
});
out('outcomes', outcomes);
out('returned', returned);
out('the dead letter opened the broker', brokers.get().isConnected);

// single-try: the platform redelivers with its count
for (const deliveryCount of [1, 2, 3]) {
  const [outcome] = await listeners.deliver({
    topic: 'rentals.rental-ended',
    messages: [{ value: JSON.stringify('r-9'), headers: {}, messageId: 'm-9', deliveryCount }],
  });
  out(\`delivery \${deliveryCount}\`, { ...outcome, error: outcome?.error?.message });
}

// a topic no pushed listener reads
out('unknown topic', await testTool.rejectionCodeOf(listeners.deliver({ topic: 'rentals.unknown', messages: [] })));
await lifecycle.stop(); // hide
listeners.useMode('pull'); // hide
await testResets.$testRun(); // hide`,
      },
    ],
    nest: 'A NestJS microservice transport pulls from its broker; a message a platform pushes is a route of your own that calls the handler by hand, without its retries or dead letter.',
  },
  {
    id: 'groups',
    level: 'build',
    label: 'Groups: who gets a message',
    summary:
      'A subscription reads in a group, `<service>.<purpose>`: the pods of one service share it, so each message is handled once by one of them, while another purpose (or another service) is another group and gets every message too. So billing and mail both hear every rental, and ten pods of billing share the work. Some work every pod must do itself, such as clearing a cache it keeps in memory: `isBroadcast: true` gives every instance its own group, `<service>.<purpose>.<instance>`. Why a group per pod and not some “send to all” flag: a group is how every broker shares messages among its members, so the only way for each pod to get every message is to be the only member of a group. The last part is the pod’s `HOSTNAME`, lowercased, which Kubernetes makes unique per pod and which needs no setting; only the library builds these three-part names, a developer gives only the purpose. The cost: every pod that ever ran leaves a group behind on the broker (a driver may drop its queue when the instance goes). `fromBeginning` reads a new group from the oldest message the broker keeps.\n\n**Deleting a group.** The driver deletes no group itself. Code that cleans up with Kafka’s admin client should know that an empty group whose committed offsets went with its deleted topic is gone at once on Redpanda, so `deleteGroups` answers `GROUP_ID_NOT_FOUND`, while Apache Kafka 4.1 still lists it until its next cleanup round. Neither server promises the group outlives its topics: list the groups first, or delete the group before its topics.',
    examples: [
      {
        id: 'brokers-groups',
        title: 'A welcome mail, without touching billing',
        intro:
          'Marketing wanted a mail after every rental. Nobody changed billing or the rental service: the mail service reads the same topic in a group of its own. Three rentals; each group gets all three. Both subscriptions run in the rental service here, so both groups start with `rentals`.',
        kind: 'run',
        logs: false,
        code: `import { BrokerHost, brokers } from '@leyyo/broker';
import { BrokerMemory } from '@leyyo/broker/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [BrokerHost], setup: () => { BrokerMemory.configure({}).attach(); } }); // hide
const invoiced: string[] = [];
const mailed: string[] = [];

// billing
const billing = await brokers.get().subscribe({ topics: 'rentals.rental-created', purpose: 'billing', handler: async (m) => { invoiced.push(m.key!); } });
// mail, added later
const mail = await brokers.get().subscribe({ topics: 'rentals.rental-created', purpose: 'mail', handler: async (m) => { mailed.push(m.key!); } });

for (const rentalId of ['r-1', 'r-2', 'r-3']) {
  await brokers.get().publish('rentals.rental-created', { key: rentalId, data: { bikeId: 'b-17' } });
}
await (brokers.get() as BrokerMemory).drain(); // hide

out('billing.group', billing.group);
out('invoiced', invoiced);
out('mail.group', mail.group);
out('mailed', mailed);
await app.stop(); // hide`,
      },
    ],
    nest: 'A consumer group of each transport, set by hand in its options; broadcast written per broker.',
  },
  {
    id: 'retries',
    principles: ['retry-backoff', 'graceful-degradation'],
    level: 'scale',
    label: 'Retries and dead letters',
    summary:
      'A handler that fails is tried again (`retries`, 3 by default), with a wait that doubles from `retryDelayMs` (1 s) up to `retryMaxDelayMs` (30 s), spread by ±20 %, and then moved to `<topic>.dlq` with `dlq-error` (the error’s name as the HTTP answers give it, through `contractNames` of the core: the FQN of its class, so `findByFqn` finds the class again when the message is replayed; a class without an FQN goes by its class name and logs the warning `leyyo.core.fqn.missing`, and an error revived from another service keeps the name it came with; never the message, which may hold personal data), `dlq-attempts` and `dlq-topic` headers. Why a dead letter and not endless retries: one bad message would hold up every message behind it, and dropping it would lose a payment. So it is put aside, with the reason, until someone fixes the cause and replays it. Why only the broker writes to `.dlq` (a publish there is refused): a dead letter is trusted to carry those headers and nothing else, and the replay moves back only what the broker put there. Why retries in the process and not the broker’s own redrive: a RabbitMQ group reads several topics, and a dead-letter exchange added later as a queue argument would fail every queue declared before it with `PRECONDITION_FAILED`; so no driver uses the broker’s redrive (SQS queues get no `RedrivePolicy`), and every driver moves a dead letter to `<topic>.dlq`, which the replay reads. A dead letter keeps no credentials: the headers the logger masks (`authorization`, `cookie`, `x-api-key`, ... and the keys the application added) are dropped, so a replayed message that needs a token fails again unless its consumer has another way in. Data that fails its `@Input` goes to the dead letters at once, since a retry cannot fix it. The broker’s own redeliveries count as tries too: a message the broker gives back again and again (its pod died on it, its handler overran its grace) reaches the dead letters once its deliveries used up `retries + 1` tries, as `BrokerDeliveryLimitError`, where the server counts deliveries (NATS, SQS, a RabbitMQ quorum queue, Service Bus, Pub/Sub with a dead-letter policy; on Kafka the driver counts per partition, and a rebalance or a restart starts the count again). A dead letter whose own reader fails is never dropped: it is given back to the broker and kept (`.dlq.dlq` does not exist), so fix that reader or stop it. The dead-letter step runs in the event context of the message’s last try, so its log lines carry the message’s correlation id. A stop (of the subscription, a pause, a close) ends a wait at once and aborts the running try’s signal with `BrokerUnavailableError`: the message comes again, never retried in the process or sent to the dead letters.',
    examples: [
      {
        id: 'brokers-retries',
        title: 'The ledger is busy for a moment at month end',
        intro:
          'On the last day of the month the ledger database locks for a few seconds while it closes the books, and payments captured then failed for good. With retries the second try books them. Two retries and waits of 5 ms here (`BROKER_KAFKA_RETRIES=2`, `BROKER_KAFKA_RETRY_DELAY_MS`); `ledger.book` stands for the database call, which is busy once.',
        kind: 'run',
        code: `import { logger, messaging } from '@leyyo/core';
import { BrokerHost, brokers } from '@leyyo/broker';
import { BrokerMemory } from '@leyyo/broker/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

// hide-start
const app = await testKit.app({
  classes: [BrokerHost],
  setup: () => { BrokerMemory.configure({ retries: 2, retryDelayMs: 5, retryMaxDelayMs: 20 }).attach(); },
});
let isBusy = true;
const ledger = { book: async (): Promise<void> => { if (isBusy) { isBusy = false; throw new Error('ledger is locked'); } } };
// hide-end
const log = logger.named('velo.ledger');

// src/ledger/payment-events.ts
await brokers.get().subscribe({
  topics: 'payments.payment-captured',
  purpose: 'ledger',
  handler: async (payment) => {
    await ledger.book(); // throws while the books are being closed; the broker tries again
    log.info('payment booked', { paymentId: payment.key, attempt: messaging.attempt });
  },
});

await brokers.get().publish('payments.payment-captured', { key: 'p-1', data: { eur: 27 } });
await (brokers.get() as BrokerMemory).drain(); // hide
await app.stop(); // hide
for (const line of app.logs) if (!['leyyo.core.Lifecycle', 'leyyo.core.ProviderPool'].includes(line.logger)) out(\`log line (\${line.level})\`, { ...line, time: undefined }); // hide`,
      },
      {
        id: 'brokers-retries-dlq',
        title: 'A payment for a closed account, put aside with its reason',
        intro:
          'A rider’s account was closed by fraud checks a second before the payment came. No retry will help, so after the tries the payment lands in `payments.payment-captured.dlq`. `deadLetter` is what the Kafka console shows there: the reason and the tries are in its headers, the shop id stayed, the rider’s token is gone.',
        kind: 'run',
        logs: false,
        code: `import { BrokerHost, brokers } from '@leyyo/broker';
import { BrokerMemory } from '@leyyo/broker/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

// hide-start
const app = await testKit.app({
  classes: [BrokerHost],
  setup: () => { BrokerMemory.configure({ retries: 2, retryDelayMs: 5, retryMaxDelayMs: 20 }).attach(); },
});
const ledger = { book: async (): Promise<void> => { throw new Error('account a-9 is closed'); } };
// hide-end
// src/ledger/payment-events.ts
await brokers.get().subscribe({
  topics: 'payments.payment-captured',
  purpose: 'ledger',
  handler: async () => {
    await ledger.book(); // the account is closed: fails on every try
  },
});

await brokers.get().publish('payments.payment-captured', {
  key: 'p-2',
  data: { eur: 14 },
  headers: { authorization: 'Bearer abc', 'shop-id': 'kadikoy' },
});
await (brokers.get() as BrokerMemory).drain(); // hide

const [deadLetter] = (brokers.get() as BrokerMemory).native.get('payments.payment-captured.dlq') ?? []; // hide
out('deadLetter.headers', deadLetter?.headers);
await app.stop(); // hide`,
      },
    ],
    nest: 'Retries and dead letters are the transport’s (RabbitMQ’s dead-letter exchange) or written by hand (Kafka); a token travels into the dead letters with the message.',
  },
  {
    id: 'replay',
    level: 'scale',
    label: 'Replaying the dead letters',
    summary:
      'Once the cause is fixed (the account opened, the bug deployed), `broker.replay(topic, { limit, idleMs })` moves the dead letters of `<topic>.dlq` back to `<topic>`, key, data and headers without the `dlq-*` ones, so its consumers try them again; it ends after `limit` messages or when none came for `idleMs` (5000), and answers `{ topic, moved, expired }`: how many it moved, and how many it dropped because they were past their deadline by then (see “A message past its deadline” below). Each message is sent before it leaves the dead letters: a stop between the two sends it twice, never loses it, which is one more reason for idempotent handlers. It runs as a task of the application, `broker.replay`, which `@leyyo/broker` defines when it loads (`brokerReplayTask`): `leyyo run broker.replay payments.payment-captured --limit 100` takes one or more topics (never their `.dlq`), `--broker <name>` (`main` by default), `--limit <n>` and `--idle-ms <ms>`, prints how many dead letters went back to each topic, and refuses anything else as a developer error (`leyyo.broker.replay.invalid-argument`) before it moves a message. Why a task and not an admin endpoint: it runs once, by a person who decided the cause is fixed, with the same code and config as the service, and nothing stays open afterwards.',
    examples: [
      {
        id: 'brokers-replay',
        title: 'The account is open again: book the payment that waited',
        intro:
          'Support reopened the account after the fraud check cleared the rider. The payment waits in the dead letters; one replay brings it back and the ledger books it. In production this is `leyyo run broker.replay payments.payment-captured`; here the call it makes.',
        kind: 'run',
        code: `import { logger } from '@leyyo/core';
import { BrokerHost, brokers } from '@leyyo/broker';
import { BrokerMemory } from '@leyyo/broker/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [BrokerHost], setup: () => { BrokerMemory.configure({ retries: 1, retryDelayMs: 5 }).attach(); } }); // hide
const log = logger.named('velo.ledger');
const accounts = { 'a-9': { isOpen: false } };

// src/ledger/payment-events.ts
await brokers.get().subscribe({
  topics: 'payments.payment-captured',
  purpose: 'ledger',
  handler: async (payment) => {
    if (!accounts['a-9'].isOpen) throw new Error('account a-9 is closed');
    log.info('payment booked', { paymentId: payment.key });
  },
});

await brokers.get().publish('payments.payment-captured', { key: 'p-2', data: { account: 'a-9', eur: 14 } });
await (brokers.get() as BrokerMemory).drain(); // hide

accounts['a-9'].isOpen = true; // support reopened it
const replayed = await brokers.get().replay('payments.payment-captured', { idleMs: 100 });
out('replayed', replayed);
await (brokers.get() as BrokerMemory).drain(); // hide
await app.stop(); // hide
for (const line of app.logs) if (line.logger.startsWith('velo.')) out(\`log line (\${line.level})\`, { ...line, time: undefined }); // hide`,
      },
    ],
    nest: 'A script that reads the dead-letter queue and publishes again, written for each broker.',
  },
  {
    id: 'one-dead-letter',
    level: 'scale',
    label: 'One dead letter: list, replay, discard',
    summary:
      'One order failed among thousands, and only that one should run again after the fix. `broker.listDeadLetters(topic, { limit, cursor, group })` tells the id, the group, the error, the attempts, the `event-id` and the size of each letter, never its data, key or headers. `broker.replay(topic, { id, group })` moves one letter back, wherever it stands, and `broker.discardDeadLetter(topic, { id, group })` removes one for good; the others stay. As a task of the application: `leyyo run broker.replay orders.order-created --id <id> [--group <group>]`.\n\n**Which letter.** `id` is the letter’s own id or its `event-id`. An event that failed in several groups has a letter for each, so its `event-id` needs the `group` too (`BrokerDeadLetterAmbiguousError`, 409). An id nothing has is a `BrokerDeadLetterNotFoundError` (404), never the oldest letter instead.\n\n**Who runs it.** Only the group the letter failed in, also without the event ledger. It is sent before it is removed, so a failed send leaves it for another try. Two calls in one process send it once; two processes may both send it, and the ledger runs it once.\n\n**Broadcast groups.** A letter that failed under a broadcast group goes back to that one instance, so a replay by id is lost once the instance is gone; replay those letters together, without an id.\n\n**What the broker can do.** `broker.deadLetterSupport` tells it (`canList`, `canSelect`). NATS and the memory broker show and delete one message by its place, so all three calls work there. Kafka lists (`canList`), but refuses a replay by id and a discard, since nothing can be taken out of a log. RabbitMQ, SQS, Pub/Sub and Service Bus refuse all three: a look hides the message or counts as a delivery, and enough of them drop it. A refusal is `leyyo.broker.dead-letters-unsupported` and touches nothing; the replay of the whole topic above works on every broker.\n\n**Listing on Kafka.** (`@leyyo/broker-kafka` 2.0.57) A reader of its own reads the log and commits nothing; letters a replay moved are left out. It joins a temporary group, `<service>.dlq-replay.list-<id>`, deleted afterwards, so a page takes a few seconds, and with ACLs the service needs to read and delete groups of the prefix `<service>.dlq-replay`. The oldest letters come first within a page, not across the pages of several partitions.',
    examples: [
      {
        id: 'brokers-one-dead-letter',
        title: 'Three payments failed, one is fixed',
        intro:
          'The payments of three closed accounts wait in the dead letters. Support reopened one account and confirmed that another payment was a test. The first is replayed, the second discarded, and the third stays where it is.',
        kind: 'run',
        code: `import { logger } from '@leyyo/core';
import { BrokerHost, brokers } from '@leyyo/broker';
import { BrokerMemory } from '@leyyo/broker/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [BrokerHost], setup: () => { BrokerMemory.configure({ retries: 0 }).attach(); } }); // hide
const log = logger.named('velo.ledger');
const open = new Set<string>();

// src/ledger/payment-events.ts
await brokers.get().subscribe({
  topics: 'payments.payment-captured',
  purpose: 'ledger',
  handler: async (payment) => {
    if (!open.has(String(payment.key))) throw new Error('the account is closed');
    log.info('payment booked', { paymentId: payment.key });
  },
});

for (const id of ['p-1', 'p-2', 'p-3']) {
  await brokers.get().publish('payments.payment-captured', { key: id, data: { eur: 14 }, headers: { 'event-id': \`captured-\${id}\` } });
}
await (brokers.get() as BrokerMemory).drain(); // hide

const letters = await brokers.get().listDeadLetters('payments.payment-captured');
out('letters', letters.items.map((l) => ({ eventId: l.eventId, attempts: l.attempts })));

open.add('p-2'); // support reopened the account
await brokers.get().replay('payments.payment-captured', { id: 'captured-p-2' });
await brokers.get().discardDeadLetter('payments.payment-captured', { id: 'captured-p-3' }); // it was a test
await (brokers.get() as BrokerMemory).drain(); // hide

const left = await brokers.get().listDeadLetters('payments.payment-captured');
out('left', left.items.map((l) => l.eventId));
await app.stop(); // hide
for (const line of app.logs) if (line.logger.startsWith('velo.')) out(\`log line (\${line.level})\`, { ...line, time: undefined }); // hide`,
      },
    ],
    nest: 'Nothing for it; the console of the broker, where it has one.',
  },
  {
    id: 'timeouts',
    principles: ['timeouts'],
    level: 'scale',
    label: 'A handler that takes too long',
    summary:
      'One try of a handler takes at most `handlerTimeoutMs` (60 s). When it passes, the try’s `message.signal` is aborted with `HandlerTimeoutError`, and the broker waits up to `handlerGraceMs` (5 % of the timeout, at least a second) for the handler to end: one that ends failed with the timeout and is tried again like any failure; one that does not is logged and left to the broker’s own redelivery, so two tries of one message never run side by side in a process. Why a signal and not a kill: a running promise cannot be cancelled in JavaScript, so the handler is asked to stop and must listen: it passes the signal to `fetch` and to the drivers it calls, and checks it between steps. `callTimeoutMs` (2 minutes) bounds every call of the broker itself (a connect, a publish with the creation of its topic).',
    examples: [
      {
        id: 'brokers-timeouts',
        title: 'The dispatch service hangs, and the battery swap still goes out',
        intro:
          'When a bike’s battery runs low, a van is sent to swap it. One night the dispatch service accepted the call and never answered, and the swap for b-17 waited until morning. Now the try is stopped after its time (50 ms here) and the second try gets through. `callDispatch` stands for a `fetch` given the signal.',
        kind: 'run',
        code: `import { logger, messaging } from '@leyyo/core';
import { BrokerHost, brokers } from '@leyyo/broker';
import { BrokerMemory } from '@leyyo/broker/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

// src/main.ts: BROKER_KAFKA_HANDLER_TIMEOUT_MS=50 for this page
// hide-start
const app = await testKit.app({
  classes: [BrokerHost],
  setup: () => { BrokerMemory.configure({ handlerTimeoutMs: 50, handlerGraceMs: 0, retries: 2, retryDelayMs: 5 }).attach(); },
});
const callDispatch = (bikeId: string, signal: AbortSignal): Promise<void> =>
  messaging.attempt > 1
    ? Promise.resolve()
    : new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
// hide-end
const log = logger.named('velo.fleet');

// src/fleet/battery-events.ts
await brokers.get().subscribe({
  topics: 'bikes.battery-low',
  purpose: 'dispatch',
  handler: async (message) => {
    await callDispatch(message.key!, message.signal); // the signal ends the call when the time is up
    log.info('swap dispatched', { bikeId: message.key, attempt: messaging.attempt });
  },
});

await brokers.get().publish('bikes.battery-low', { key: 'b-17', data: { level: 9 } });
await (brokers.get() as BrokerMemory).drain(); // hide
await app.stop(); // hide
for (const line of app.logs) if (line.logger.startsWith('velo.')) out(\`log line (\${line.level})\`, { ...line, time: undefined }); // hide`,
      },
    ],
    nest: 'No limit on a handler: a stuck one holds its partition, and nothing tells it to stop.',
  },
  {
    id: 'deadlines',
    principles: ['timeouts'],
    level: 'scale',
    label: 'A message past its deadline',
    summary:
      'A message may have a deadline, the time after which nobody waits for its work: `deadline` of the publish (`PublishInput`, `ProduceOptions` of a `@Publish` method), a `Date` or epoch milliseconds, written to the `Deadline` header as ISO 8601 in UTC (`callDeadline.toMessage` of `@leyyo/core`). It is given per message and never taken from the deadline of the call that publishes (`Request-Timeout`, `callDeadline`): an event published by a request is meant to outlive it. A consumer reads it into the context of each try (`callDeadline.fromMessage`), so a handler sees the time left (`callDeadline.remainingMs`), may pass `callDeadline.signal` on, and its outgoing calls send the time left. One rule for a late message: one that comes past its deadline, or whose next try would begin past it, is not run, not tried again and not sent to `<topic>.dlq`; it is acknowledged, logged once as a warning (`a broker message past its deadline is not handled`, with the tries it had and the failure of its last try) and counted with the result `expired` of `broker_messages_consumed_total`, without a duration, on every driver and for a pushed message too. With an `event-id` it is settled, so a second copy is dropped as a duplicate. The same rule holds in `@leyyo/mqtt` and `@leyyo/pubsub`; a job of `@leyyo/queue` ends `failed`, since a job needs a final state. A try that began in time is not ended at the deadline by the broker; its time limit stays `handlerTimeoutMs`. A message that failed in time is a dead letter as ever: a reader of `<topic>.dlq` reads it also past its deadline, without a deadline in its call. A replay does not move one that is late by then: on the topic it would not be run, so the replay drops it by the same rule (warned about and counted as `expired` on `<topic>.dlq`, in `expired` of its answer, not in `moved` and not in the `limit`). Publish the event again with a new deadline when its work is still wanted. A header that is not such a time is no deadline. The clocks of the publisher and the consumer must agree (NTP); a `Deadline` header of the caller is refused (`leyyo.broker.reserved-header`).',
    examples: [
      {
        id: 'brokers-deadline',
        title: 'An offer nobody can take anymore is not pushed to the rider',
        intro:
          'A bike offer holds for 15 minutes. The push service was down for 20, and when it came back the first offer in its backlog was already over; pushing it would send the rider to a bike that is gone. The late offer is acknowledged with one warning, the one in time is pushed.',
        kind: 'run',
        code: `import { logger } from '@leyyo/core';
import { BrokerHost, brokers } from '@leyyo/broker';
import { BrokerMemory } from '@leyyo/broker/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [BrokerHost], setup: () => { BrokerMemory.configure({}).attach(); } }); // hide
const log = logger.named('velo.push');
const FIFTEEN_MINUTES_MS = 15 * 60_000;
const offeredAt = Date.parse('2026-12-01T08:00:00Z'); // the push service was down from 07:55 to 08:20 that day

// src/offers/offer-events.ts
await brokers.get().publish('offers.offer-made', { key: 'o-1', data: { bikeId: 'b-17' }, deadline: offeredAt + FIFTEEN_MINUTES_MS });
await brokers.get().publish('offers.offer-made', { key: 'o-2', data: { bikeId: 'b-23' }, deadline: Date.now() + FIFTEEN_MINUTES_MS });

// src/push/offer-events.ts
await brokers.get().subscribe({
  topics: 'offers.offer-made',
  purpose: 'push',
  fromBeginning: true,
  handler: async (offer) => {
    log.info('offer pushed', { offerId: offer.key });
  },
});
await (brokers.get() as BrokerMemory).drain(); // hide
await app.stop(); // hide
for (const line of app.logs) if (!['leyyo.core.Lifecycle', 'leyyo.core.ProviderPool'].includes(line.logger)) out(\`log line (\${line.level})\`, { ...line, time: undefined }); // hide`,
      },
    ],
    nest: 'No deadline on a message: a late one runs like any other, or each handler compares a time in its payload by hand.',
  },
  {
    id: 'lease',
    principles: ['timeouts'],
    level: 'scale',
    label: 'Leases and fencing: a message another consumer took',
    summary:
      'Every broker on this page delivers at least once: a message can come twice, after a pod died on it, after a lease ran out, after a replay. So a handler must be idempotent, safe to run twice: it upserts by the rental id, or records the ids it handled. The broker drops only the second copies of a message that carries an `event-id` header (the relay of `@leyyo/outbox` writes it), through the event ledger of its consumer within `eventWindowMs` (the inbox, below with the errors): a narrower net, never exactly once. For other messages `@Idempotent()` of `@leyyo/caller-idempotency` on an `@OnEvent` method does it for messages that carry a key, the `Idempotency-Key` header the publisher set or a field of the format `leyyo.caller.IdempotencyKey` in the data: a message that comes again after its handler ended gets the first result and the handler is not called, the key with other data fails with `IdempotencyKeyReusedError`, and a 5xx frees the key, so the retry runs (/cookies-sessions-limits/#idempotency-messages). For a guard of your own the broker gives what a key needs (the message key, and the partition and offset of Kafka or the stream and sequence of NATS, see the drivers), and it keeps two tries of one message from running side by side in one process. On a queue-like broker a consumer holds a message under a lease while its handler runs, and the broker gives the message to another consumer once the lease runs out: the visibility of an SQS message, the ack wait of NATS JetStream, the channel a RabbitMQ message came on (it can be acknowledged only there). Retries in the process may outlast the lease, so the drivers keep it: SQS extends the visibility every third of it, NATS sends progress signals every half of `ackWaitMs`. When that fails (the network drops the extension, the connection or the channel closes), the message is the other consumer’s now, and a handler that goes on would run it a second time beside it, its late writes landing over the newer ones. Fencing stops it: the driver aborts the lease of the message (`leaseLost` of the `WireMessage` it hands the base), and the base aborts the handler’s `signal` with the reason (`BrokerUnavailableError`, `op`: `keep-hidden`, `working`, `channel`, or `lease`), stops waiting for it like at its timeout, and fails the message back without another try and without a dead letter, both of which belong to the consumer that has it now; a lease lost before a try starts means no try at all. Each case is a warning in the log. Kafka, Pub/Sub and Service Bus keep the lease in their library (the partitions of a group member, an ack deadline extended past every try, a lock renewed for at least 30 minutes), so their drivers cannot tell a lost lease and leave `leaseLost` out. Fencing ends what the process controls: a write a handler already sent, or one that ignores its signal, still lands, which is why the handler passes `signal` on and stays idempotent.',
    examples: [
      {
        id: 'brokers-lease',
        title: 'An invoice whose lease ran out while the PDF hung',
        intro:
          'The invoice PDF service hung on rental r-1, the SQS lease ran out, and another pod took the message. Before fencing, the first pod woke up later and sent a second invoice. Now its handler is stopped, not retried (three more tries were allowed) and nothing goes to the dead letters; r-1 comes again with its next delivery and is invoiced once. A memory broker whose first delivery loses its lease after 50 ms (hidden) stands for the SQS driver whose extension failed.',
        kind: 'run',
        logs: false,
        code: `import { BrokerHost, BrokerSetup, BrokerUnavailableError, brokers, type BrokerSettings, type WireConsumer, type WireConsumerOptions } from '@leyyo/broker'; // hide
import { BrokerMemory, type BrokerMemoryOptions } from '@leyyo/broker/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

// hide-start
class LeaseLosingBroker extends BrokerMemory {
  private readonly delivered = new Set<string>();
  constructor(name: string, settings: BrokerSettings<BrokerMemoryOptions, BrokerMemoryOptions>) {
    super(name, settings);
  }
  protected override consume(options: WireConsumerOptions): Promise<WireConsumer> {
    return super.consume({
      ...options,
      onMessage: (topic, wire) => {
        const id = wire.messageId ?? '';
        if (this.delivered.has(id)) return options.onMessage(topic, wire);
        this.delivered.add(id);
        const lease = new AbortController();
        setTimeout(() => lease.abort(new BrokerUnavailableError({ broker: 'main', op: 'keep-hidden' })), 50);
        return options.onMessage(topic, { ...wire, leaseLost: lease.signal });
      },
    });
  }
}
const app = await testKit.app({
  classes: [BrokerHost],
  setup: () => void new BrokerSetup<LeaseLosingBroker, BrokerMemoryOptions>(undefined, (settings, n) => new LeaseLosingBroker(n, settings), undefined).configure({ retries: 3, retryDelayMs: 5 }).attach(),
});
let isPdfServiceSlow = true;
const renderPdf = (signal: AbortSignal): Promise<void> => {
  if (!isPdfServiceSlow) return Promise.resolve();
  isPdfServiceSlow = false;
  return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
};
// hide-end
// src/billing/invoice-events.ts
const invoiced: string[] = [];
await brokers.get().subscribe({
  topics: 'rentals.rental-ended',
  purpose: 'invoices',
  handler: async (rental) => {
    await renderPdf(rental.signal); // passes the signal on, so a lost lease ends the call
    invoiced.push(rental.key!);
  },
});

await brokers.get().publish('rentals.rental-ended', { key: 'r-1', data: {} });
await new Promise((resolve) => setTimeout(resolve, 100)); // hide
// the broker gives r-1 again with its next delivery: here, the one of the next rental
await brokers.get().publish('rentals.rental-ended', { key: 'r-2', data: {} });
await (brokers.get() as BrokerMemory).drain(); // hide

out('invoiced', invoiced);
await app.stop(); // hide`,
      },
    ],
    nest: 'The visibility, ack wait or lock of each transport is extended by hand, if at all; the handler is not told when an extension fails and goes on beside the consumer that got the message.',
  },
  {
    id: 'versions',
    principles: ['fail-fast'],
    level: 'scale',
    label: 'Topic names, data versions and the headers the broker writes',
    summary:
      'A topic never carries a version: a breaking change of the data raises `dataVersion`, which travels in the `data-version` header on the same topic, and a handler dispatches on it, supporting the old and the new while producers move. Why not `rentals.rental-created.v2`: the listeners of the old topic would hear nothing once the producers moved, so every consumer would have to switch on the same day, and the order of one rental’s events would be split over two topics. On one topic the two versions live side by side as long as the slowest consumer needs. A received message without the header is version 1; one whose version is no positive integer, or whose data is no JSON, goes to the dead letters at once, without a try (`BrokerDataVersionInvalidError` for the version), since trying again does not help and dropping it would lose it. The mistakes are developer errors before anything is sent: a topic that is not `<domain>.<event-name>` in kebab-case (`rentals.rentalCreated`), a publish to `.dlq` (only the broker writes there), both refused with `A topic is <domain>.<event-name> in kebab-case; only the broker publishes to .dlq`; a data version that is no positive integer (`A data version is a positive integer`); a header the broker writes itself (`The broker writes this header`), since a header of the caller would break the correlation, the versions or the dead letters. Those are `RESERVED_HEADERS`: `correlation-id`, `data-version` and `content-type` on every message, `message-key` (`BROKER_KEY_HEADER`), where the drivers of a broker without a key of its own carry the key (RabbitMQ, NATS, SNS and SQS, Service Bus, the attributes of Pub/Sub), and `dlq-error`, `dlq-attempts`, `dlq-topic`, which a dead letter carries on `<topic>.dlq` (`BROKER_DLQ_SUFFIX`). A `baggage` header of the caller is not refused: its entries are kept, and the context fields marked `propagate` follow them.',
    examples: [
      {
        id: 'brokers-versions',
        title: 'Rentals in minutes, while old pods still send hours',
        intro:
          'Product wanted to bill by the minute. The new rental service sends `minutes` as version 2; during the rollout the old pods still send `hours` as version 1. Billing reads both, and once no version 1 arrives for a week, its branch goes.',
        kind: 'run',
        logs: false,
        code: `import { BrokerHost, brokers, type BrokerMessage } from '@leyyo/broker';
import { BrokerMemory } from '@leyyo/broker/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [BrokerHost], setup: () => { BrokerMemory.configure({}).attach(); } }); // hide
// src/billing/rental-minutes.ts
function minutesOf(message: BrokerMessage): number {
  const rental = message.data as { hours?: number; minutes?: number };
  return message.dataVersion >= 2 ? rental.minutes! : rental.hours! * 60; // version 1 sent whole hours
}

const billedMinutes: number[] = [];
await brokers.get().subscribe({
  topics: 'rentals.rental-created',
  purpose: 'billing',
  handler: async (message) => {
    billedMinutes.push(minutesOf(message));
  },
});

await brokers.get().publish('rentals.rental-created', { key: 'r-1', data: { hours: 2 } }); // an old pod: version 1
await brokers.get().publish('rentals.rental-created', { key: 'r-2', data: { minutes: 45 }, dataVersion: 2 }); // a new pod
await (brokers.get() as BrokerMemory).drain(); // hide

out('billedMinutes', billedMinutes);
await app.stop(); // hide`,
      },
    ],
    nest: 'Versions in the topic name (`orders.created.v2`) or in the payload, by convention; nothing checks a topic name.',
  },
  {
    id: 'policies',
    principles: ['least-privilege', 'single-source'],
    level: 'scale',
    label: 'Topic policies: who may read and write',
    summary:
      'A topic may be given by its policy wherever it is given by its name: a `MessagingPolicy` of `@leyyo/core`, kept by the owning service in its types package, with its `owner`, the services that may read it (`access.readers`) and its category. A consumer outside the policy, or a declared producer outside it, is a developer error at the start (`leyyo.core.messaging.not-allowed`); a message published outside it still goes, with a warning. Why in the types package: the owner decides who reads its events, in one place, and every service that imports the topic imports its rule with it. The endpoints a service declares and observes carry the policy, so a registry of the platform sees who reads and writes what.',
    examples: [
      {
        id: 'brokers-policies',
        title: 'Rental events for billing and mail, not for marketing',
        intro:
          'Rental events carry where a rider went and when. The rental team decided billing and mail may read them; marketing asked too and was told no. The policy as the rental service keeps it in its types package.',
        kind: 'code',
        code: `// in @velo/rentals-types: src/rental-created.policy.ts
import type { MessagingPolicy } from '@leyyo/core';

export const RentalCreated = {
  target: 'rentals.rental-created',
  owner: 'rental-service',
  access: { readers: ['billing-service', 'mail-service'] },
  category: 'rental',
} as const satisfies MessagingPolicy;

// in billing-service: allowed
@Listener({ purpose: 'invoices' })
class BillingListener {
  @OnEvent(RentalCreated)
  @Input(RentalCreatedDto)
  async created(data: RentalCreatedDto): Promise<void> { /* ... */ }
}

// in marketing-service: leyyo.core.messaging.not-allowed at the start
@OnEvent(RentalCreated)`,
      },
    ],
    nest: 'Access is the broker’s ACLs, if set; nothing in the code says which service may read a topic.',
  },
  {
    id: 'errors',
    principles: ['graceful-degradation'],
    level: 'scale',
    label: 'The errors of a broker, and one it can run without',
    summary:
      "Every driver maps its library’s errors to the same classes, so the code that catches them never knows which broker is behind: a server that cannot be reached or a broken connection is `BrokerUnavailableError` (503) and marks the broker down; a throttled call or a limit `BrokerQuotaError` (429); a call past `callTimeoutMs` `BrokerTimeoutError` (504); a message too large `BrokerMessageTooLargeError` (413); refused credentials or a missing grant `BrokerAuthenticationError` (500, a problem of the setup). The first four extend the error class of their status, so a route that lets one through answers with that status, and the rider sees “try again” instead of a crash. Every broker is required by default: one that cannot open at the start stops the start. `.optional()` lets the service start without it: its publishes fail at once until it is back, and its listeners subscribe when it is. They come back through the restore of the connection (`ConnectionSpec.restore` of the core, on the providers page): the core runs it each time the connection is back, and again with backoff (1 s doubling up to 30 s) while one of them fails to subscribe, whatever the error, so a refused subscription no longer drops one for good. Until all are back the health check is `DOWN`, with the waiting classes in `waiting` and `connection: 'restoring'`; only a developer error (a mistake of the setup, which no retry heals) drops a listener and is logged as `error`. **A publish that follows a database write.** A publish is not part of a database transaction: one sent before the commit goes out even when the transaction rolls back, and one sent after it is lost when the pod dies between the two (or while the broker is down). `@leyyo/broker` never connects to a database, so it cannot close that gap itself. A message that must go out if and only if the write commits is written with `@leyyo/outbox` in the same transaction (`outboxes.get().in(tx).publish(topic, data, { key })`); its relay publishes it through `brokers.get(connection).publish(...)` after the commit, at least once, with the message’s id in the `event-id` header so a listener drops a second copy. A publish that need not follow a write (a notification, a metric) stays a plain `publish`: the outbox costs a row and a relay round per message.\n\n**Second copies of a relayed message.** The relay may publish a message twice: the delete of its outbox row failed, and another pod sent it again after the lease. Before the first try of a message with an `event-id` header, the broker claims its event for the topic and the group, and once the message is settled (handled, or moved to the dead letters) it marks the event finished for `eventWindowMs` (24 hours by default, `BROKER_{DRIVER}_EVENT_WINDOW_MS`, `0` turns it off). A message whose event its group settled within the window, or holds now in another delivery, is acknowledged without running its handler, logged at `info` and counted in `broker_messages_duplicate_total`, never as consumed; every group runs the event once, so a group of another service is not a copy. A message without the header is never dropped. `eventLedger: 'events'` (`BROKER_{DRIVER}_EVENT_LEDGER`, or `BROKER_EVENT_LEDGER` for every broker without its own) names a cache connection of `@leyyo/cache` shared by every pod, where each event is a key claimed with `setIfAbsent`; a missing package stops the subscribe with `leyyo.broker.event-ledger-missing`. Without a cache named, the events are kept in the memory of the process (at most 100000), and a copy is dropped only when the same pod takes it: a service with several pods names a cache.\n\n**The inbox in a store of the service’s own.** The event ledger is the inbox of a consumer. A service without a cache, or one that wants the window to survive a restart of its Redis, attaches its own: `brokerEventLedgers.attach('main', ledger)` (broker 2.0.89) gives the broker `main` any `BrokerEventLedger`, three calls over a table of the service, and wins over `eventLedger`; `brokerEventLedgers.attachMemory('main')` keeps one broker in memory while `BROKER_EVENT_LEDGER` names a cache for the others. Attach at start, before the listeners subscribe: a broker asks for its ledger once, and a second ledger for it is `leyyo.broker.event-ledger-taken`. Its three calls: `claim(topic, group, eventId, holdMs)`, one atomic write, so of two pods only one gets a claim (`undefined`: the event is finished or held, and the message is dropped); `finish(topic, group, eventId, windowMs)`, the message was settled, remember the event for `windowMs`; `release(topic, group, eventId, claim)`, the message comes again, free the event only while it still holds this claim.\n\n**What each ledger guarantees.** Delivery stays at least once on all of them: the ledger narrows the second copies, it never makes a message run exactly once, so a handler stays idempotent. The memory ledger drops a copy the same pod takes within the window, and a copy still runs when another pod takes it, after a restart, or after more than 100000 events; a cache drops a copy any pod takes, and one still runs when the cache lost its keys (a Redis without a disk restarted, an eviction) or a finish failed (warned); an attached store drops as its store keeps it (a database survives restarts), and one still runs when the store lost the record or a finish failed. On every one a copy runs past `eventWindowMs`, when a handler outran its claim (every try and wait of a delivery), and when the pod died after the handler, before the finish. A handler that needs its effect and the finished event in one commit calls `brokerEvent.finishInTransaction()` inside its own transaction, with the ledger in the same database (`BrokerInboxRecords` of `@leyyo/broker-records`): both are kept or neither, so a pod that dies after the commit leaves the event finished and the copy that comes again is dropped. Nothing calls it for the handler, and only what the transaction writes is covered: a mail or a call to another service still needs an idempotency key. A ledger in memory or in a cache cannot join (`leyyo.broker.event.ledger-not-transactional`). Losing the ledger loses no message, only lets a copy run, so a cache is enough and a database only makes the window survive restarts. A ledger that cannot be asked gives the message back (it comes again); one that cannot keep a settled event leaves the message settled and warns. The base never writes the ledger in the handler’s transaction: a handler that needs its effect and “this event is done” in one commit keeps its own table of handled ids and checks it itself.",
    examples: [
      {
        id: 'brokers-errors',
        title: 'Kafka is down: the rider is asked to try again',
        intro:
          'During a Kafka upgrade the endpoint that starts a rental answered 500 with a stack trace. A rental without its event would never be billed, so it must not start; but the rider should read “try again”, not see a crash. The broker is closed by hand here (hidden) to stand for the upgrade.',
        kind: 'run',
        code: `import { logger } from '@leyyo/core';
import { BrokerHost, BrokerUnavailableError, brokers } from '@leyyo/broker';
import { BrokerMemory } from '@leyyo/broker/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [BrokerHost], setup: () => { BrokerMemory.configure({}).attach(); } }); // hide
await brokers.get().publish('rentals.rental-requested', { key: 'b-1', data: { bikeId: 'b-1' } }); // hide
await brokers.get().close(); // hide
const log = logger.named('velo.rentals');

// src/rentals/rental.service.ts
async function startRental(bikeId: string): Promise<void> {
  try {
    await brokers.get().publish('rentals.rental-requested', { key: bikeId, data: { bikeId } });
  } catch (e) {
    if (e instanceof BrokerUnavailableError) log.warn('rental not started: the broker is down', { bikeId });
    throw e; // a ServiceUnavailableError: the route answers 503
  }
}

try {
  await startRental('b-17');
} catch (e) {
  out('message', (e as BrokerUnavailableError).message); // what the 503 answer says
}
await app.stop(); // hide
for (const line of app.logs) if (!['leyyo.core.Lifecycle', 'leyyo.core.ProviderPool'].includes(line.logger)) out(\`log line (\${line.level})\`, { ...line, time: undefined }); // hide`,
      },
      {
        id: 'brokers-optional',
        title: 'An audit broker the service can run without',
        intro:
          'Audit events go to a second Kafka cluster that the security team runs. When it is down, rentals must still work; the audit catches up when it is back.',
        kind: 'code',
        code: `// src/main.ts
import { BROKER_KAFKA_CONFIG, BrokerKafka } from '@leyyo/broker-kafka';

BrokerKafka.named('audit').configure(BROKER_KAFKA_CONFIG).optional().attach();
// down at the start: logged once, probed in the background; its publishes fail at once with
// BrokerUnavailableError until it is back; its listeners subscribe once it is back, tried again
// with backoff while one fails, and the health check is DOWN (connection: 'restoring') until all are`,
      },
    ],
    nest: 'Each client throws its own errors (`KafkaJSConnectionError`, an AMQP channel error), mapped by hand.',
  },
  {
    id: 'drivers',
    principles: ['12f-3'],
    level: 'scale',
    label: 'The drivers',
    summary:
      'Kafka (and Redpanda) through the official Confluent client, RabbitMQ through rabbitmq-client, NATS JetStream through nats.js, AWS SNS and SQS, Google Cloud Pub/Sub, Azure Service Bus. Every driver takes the same options under its prefix (`retries`, `retryDelayMs`, `retryMaxDelayMs`, `handlerTimeoutMs`, `handlerGraceMs`, `callTimeoutMs`, `maxTopics`, `isBaggageTrusted`, `eager` to open at the start, `listeners` to hold its listeners back; `BROKER_EAGER` and `BROKER_LISTENERS` for every broker), a broker named other than `main` reads `BROKER_{DRIVER}_{NAME}_*`, and `.native(...)` takes the library’s own options (TLS, SASL). The cloud drivers take their credentials from `@leyyo/cloud-aws`, `-gcp` and `-azure`, under their own prefix, and the platform’s own identity without them.\n\n**Trusting the baggage header.** `isBaggageTrusted` lets a listener take the context fields marked `propagate` (a tenant, a user) from the W3C `baggage` header. Why it is off by default: whoever can publish to a topic could write any tenant into that header, so it is turned on only on a broker inside the platform, where every publisher is a service of it (`BROKER_{DRIVER}_IS_BAGGAGE_TRUSTED`, or `PROPAGATION_TRUSTED_KINDS=event` of the core for every kind of listener).\n\n**Setup classes and message context.** Each driver has a setup class of its own (`BrokerKafkaSetup`, `BrokerRabbitmqSetup`, `BrokerNatsSetup`, `BrokerAwsSetup`, `BrokerGcpSetup`, `BrokerAzureSetup`), whose `.native(...)` takes the library’s options, and the values of the config win over them: the `brokers`, `clientId` and `ssl` of Kafka, the `url` of RabbitMQ, the servers and credentials of NATS, the `region` and `endpoint` of SNS and SQS (one options object for each client), the `projectId` and the emulator of Pub/Sub; Service Bus takes the options of its message client (retries, the WebSocket transport). Kafka and NATS add what only they know about a received message to its context, beside `messaging`: `kafkaCall.partition` and `kafkaCall.offset` (the offset as text, since it is a 64-bit number), `natsCall.stream` and `natsCall.sequence`, for a log line or an idempotency key.\n\n**How Kafka and Pub/Sub read.** The Kafka driver reads with a partition reader of its own, since the client fetches only while no message is in hand and a slow handler inside its `eachMessage` held every partition of the consumer: the client’s `eachMessage` only queues a message on its partition, the reader handles up to `concurrency` partitions at once (else `partitions`, else 3), each in its order, so a slow message or its retries hold only its own partition. A partition with 100 messages waiting is paused and resumed once 50 or fewer wait, which bounds its memory. Commits are explicit: the client’s `autoCommit` is off, and the next offset of a message is committed once it is handled; a message given back drops those queued behind it and its partition is sought back to its offset. A rebalance that revokes partitions waits for the messages in hand there, commits them and drops what is still queued; a stop does the same before the consumer leaves its group. On Pub/Sub, `concurrency` is the `maxMessages` of the subscription’s flow control and the library holds no message back, so a stop that waits for the messages in hand never hangs on one the library kept leased and never handed over.',
    examples: [
      {
        id: 'brokers-drivers',
        title: 'The setup line, per broker',
        intro:
          'Velo started on RabbitMQ, moved its events to Kafka when the fleet passed ten thousand bikes, and runs analytics on Pub/Sub. The listeners and producers never changed; only the setup lines in `main.ts` did.',
        kind: 'code',
        code: `// src/main.ts
import { BROKER_KAFKA_CONFIG, BrokerKafka } from '@leyyo/broker-kafka';
import { BROKER_RABBITMQ_CONFIG, BrokerRabbitmq } from '@leyyo/broker-rabbitmq';
import { BROKER_AWS_CONFIG, BrokerAws } from '@leyyo/broker-aws';
import { BROKER_GCP_CONFIG, BrokerGcp } from '@leyyo/broker-gcp';
import { BROKER_NATS_CONFIG, BrokerNats } from '@leyyo/broker-nats';
import { BROKER_AZURE_CONFIG, BrokerAzure } from '@leyyo/broker-azure';

BrokerKafka.configure(BROKER_KAFKA_CONFIG).native({ sasl }).attach(); // BROKER_KAFKA_BROKERS, _RETRIES, ...
BrokerRabbitmq.named('jobs').configure(BROKER_RABBITMQ_CONFIG).attach(); // BROKER_RABBITMQ_JOBS_URL
BrokerNats.named('fleet').configure(BROKER_NATS_CONFIG).attach(); // JetStream; BROKER_NATS_FLEET_SERVERS, _ACK_WAIT_MS
BrokerAws.named('events').configure(BROKER_AWS_CONFIG).attach(); // SNS and SQS; BROKER_AWS_EVENTS_REGION, the pod's role
BrokerGcp.named('analytics').configure(BROKER_GCP_CONFIG).attach(); // Pub/Sub; ADC or BROKER_GCP_ANALYTICS_CREDENTIALS_JSON
BrokerAzure.named('billing').configure(BROKER_AZURE_CONFIG).attach(); // Service Bus; BROKER_AZURE_BILLING_NAMESPACE and Entra ID, or _CONNECTION_STRING

@Producer({ broker: 'events' }) // a producer of another broker than main
class FleetProducer { /* ... */ }

// in a listener of the Kafka broker: where the message came from, for a log line or an idempotency key
import { kafkaCall } from '@leyyo/broker-kafka';
log.info('invoice built', { partition: kafkaCall.partition, offset: kafkaCall.offset });`,
      },
    ],
    nest: 'One transport per broker, its options written by hand; the cloud brokers through custom transports.',
  },
  {
    id: 'tracing',
    principles: ['12f-11'],
    level: 'scale',
    label: 'Tracing: the consumer continues the publisher’s trace',
    summary:
      'With a tracer plugged into the core (`@leyyo/app-otel`), `publish` writes `traceparent` from the active span, and every try of a received message runs in a span `process <topic>` (a `CONSUMER` span), a child of the trace the message carries; a message without one starts a trace of its own. The step that moves a message to the dead letters, or gives back a dead letter that failed, runs in a span `settle <topic>`. The span of the listener method (the handler’s span of `@leyyo/core`, `INTERNAL`) is a child of the `process` span, and the lines written after the handler (its failure, the `complete()` of its call-scoped instances, the dead-letter line) carry the trace ids. A span ends with the call attributes of the message’s `event` context: `messaging.system`, `messaging.destination.name` (the topic), `messaging.consumer.group.name`, `messaging.message.id` when the driver has one, a driver’s own (Kafka: `messaging.destination.partition.id`, `messaging.kafka.offset`), `ctx.kind` and `ctx.correlationId`; a try that failed ends it with its error. The trace context is read whether or not the broker trusts the baggage. It sits in the base, so every driver has it, with the same span names and attributes; without a tracer nothing is started.',
    examples: [
      {
        id: 'brokers-tracing',
        title: 'From the rental request to the failed invoice, one trace',
        intro:
          'A rental was created, its event published, and billing failed on it in another service. Support opened the trace of the request and found billing’s tries and the dead letter under it, with billing’s error line carrying the same trace id.',
        source: 'broker-mono workspaces/base/README.md "Tracing"; use case broker-u350',
        kind: 'code',
        result:
          'one trace: the span of `POST /rentals`, then in billing `process rentals.rental-created` (`CONSUMER`) for each try with the listener method’s span (`INTERNAL`) under it, and `settle rentals.rental-created` for the dead letter; the failure lines carry the trace ids.',
        code: `// src/main.ts of both services: a tracer plugged into the core
import '@leyyo/app-otel';

// rentals service: publish writes traceparent from the span of the request
await rentalProducer.created({ rentalId: 'r-1042', bikeId: 'b-17' });

// billing service: no code for tracing in the listener
@Listener({ purpose: 'invoices' })
class InvoiceListener {
  @OnEvent('rentals.rental-created')
  async created(data: RentalCreated): Promise<void> { /* ... */ }
}`,
      },
    ],
    nest: 'Nest has no tracing of its own; an OpenTelemetry instrumentation per client library, each with its own span names, and the trace reaches a handler’s log lines only when the logger is wired to it by hand.',
  },
  {
    id: 'hooks',
    level: 'scale',
    label: 'Hooks and requests over a broker',
    summary:
      "`brokerHookTransport(broker)` is the broker transport of every Leyyo hook: the events of the data sources, the hub and the schedulers travel on topics of their own, `leyyo.{channel}`, keyed so the events of one source keep their order. `consume(channel, handler, { mode })` reads them in a shared group (one pod takes each: a trigger) or a broadcast one (every pod: a pause, a cache clear). `request` sends a question with a new `request-id` header (`HOOK_REQUEST_ID_HEADER`) and a `reply-to` header (`HOOK_REPLY_TO_HEADER`) that names its answer’s topic, and waits for the answer on `leyyo.{channel}.reply`, matched by that id, which `brokerHookReplier(broker).answer(channel, handler)` gives on the other side; an error comes back as its own class. The `leyyo.` topics are Leyyo’s own: `publish` and `subscribe` refuse them with a developer error (`Topics starting with leyyo. are Leyyo's`), and only the platform’s services may read and write them. An event sent before the broker opened (another data source opened first at start, so its `opened` event comes before the broker exists) is held and published in order once the broker opens, before any newer event: at most 1000, beyond that the oldest is dropped with one warning per transport (`hook events wait for their broker to open; the oldest are dropped`), and a held event that fails to publish stays held with the ones after it. An event sent after the broker closed (the connections that close after it at shutdown), or one whose publish fails because the broker closed meanwhile, is dropped and logged at `debug` (`a hook event after its broker closed is dropped`), with what was still held; neither reopens the broker. So a start and a stop log no failed hook through the transport, whatever order the connections open and close in. In an isolated worker nothing is held or dropped: the publish goes to the main thread.",
    examples: [
      {
        id: 'brokers-hooks',
        title: 'Ask the scheduler which jobs a shop has',
        intro:
          'The operations panel shows the jobs of each shop, but it cannot reach the scheduler pods over HTTP; both are on the broker. The scheduler service answers on a hook channel, the panel asks and waits for the answer, matched by its request id.',
        kind: 'run',
        logs: false,
        code: `import { BrokerHost, brokerHookReplier, brokerHookTransport, brokers } from '@leyyo/broker';
import { BrokerMemory } from '@leyyo/broker/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [BrokerHost], setup: () => { BrokerMemory.configure({}).attach(); } }); // hide
const bus = brokers.get();

// in the scheduler service: src/jobs/jobs-replier.ts
const stopAnswering = await brokerHookReplier(bus).answer('scheduler.jobs', async (query) => {
  const { shop } = query as { shop: string };
  return [{ job: 'nightly-invoices', shop }, { job: 'battery-report', shop }];
});

// in the operations panel: src/panel/jobs.ts
const transport = brokerHookTransport(bus, { timeoutMs: 2000 });
const jobs = await transport.request?.('scheduler.jobs', { shop: 'kadikoy' });
out('jobs', jobs);

await stopAnswering();
await app.stop(); // hide`,
      },
    ],
    nest: 'Request and reply of `ClientProxy.send(...)` with a reply queue per transport.',
  },
  {
    id: 'connection-scope',
    level: 'scale',
    label: 'Connection scope: one client for the process',
    summary:
      "`connectionScope` of the options (`BrokerConnectionScope`, a literal whose values `BrokerConnectionScopeItems` lists: `process` and `request`) says how long the client lives. `process`, the default, opens it once (at bootstrap when the broker is eager or has a listener, else on its first publish) and shares it with every call until shutdown, so `native` is one object for the process. `request` is for runtimes that forbid reusing a socket across requests (Cloudflare Workers): one client per request, so `native` belongs to the request that reads it and is never kept in a field or across requests. `broker.connectionScope` tells the scope, once the config is loaded for a broker that reads its config. It is given in code only (`.configure({ connectionScope })`): no driver config reads it, since it follows the runtime, not the deployment. Every driver runs `process` only today (`BrokerKafka`, `BrokerRabbitmq`, `BrokerNats`, `BrokerAws`, `BrokerGcp`, `BrokerAzure` and `BrokerMemory`); `request` on one is the developer error `leyyo.broker.unsupported-scope`, never ignored: at `.attach()` for options in code, or at start when a driver turns the values of its config into options that ask for it. A driver that runs per request adds `request` to its `connectionScopes`. The scope does not change when it opens. A broker of the `request` scope never opens at start, also on a driver that opens at start by default (`BrokerMemory`): `eager: true` in its options, or `BROKER_{DRIVER}_EAGER` in its driver’s config, is the developer error `leyyo.broker.eager-request`, at `.attach()` for options in code or at start for a config, and `BROKER_EAGER=true` fails the start with it too while such broker is attached. A listener that takes its messages from the broker (pull, the default) is refused on a broker of the `request` scope: the start fails with the developer error `leyyo.broker.request-inbound`, for a held or a lazy listener too, since a listener holds its consumer open for the life of the process while a client of that scope closes with its request. Pushed listeners (`listeners.useMode('push')`, the section on messages pushed by a platform) take nothing from the broker and are allowed, so a broker of the `request` scope publishes, and takes messages only when a platform pushes them. A direct `broker.subscribe(...)` in pull mode (the default) on such a broker throws the same developer error, `leyyo.broker.request-inbound`, for the same reason; a consumer with `mode: \'push\'` is allowed.",
    examples: [
      {
        id: 'brokers-connection-scope',
        title: 'The events broker with one client per request, refused',
        intro:
          'The events broker is tried with one client per request, as a Worker would need. No driver runs that way yet, so the attach refuses it, before any other check of the scope (`eager-request`, `request-inbound`) is asked.',
        source: 'broker-mono workspaces/base/README.md "Connection scope"',
        kind: 'run',
        logs: false,
        code: `import { BrokerConnectionScopeItems, BrokerHost, brokers } from '@leyyo/broker';
import { BrokerMemory } from '@leyyo/broker/testing'; // hide
import { testKit } from '@leyyo/test'; // hide
import { testTool } from '@leyyo/core/testing'; // hide

out('scopes', BrokerConnectionScopeItems);
const app = await testKit.app({ classes: [BrokerHost], setup: () => { BrokerMemory.configure({}).attach(); } }); // hide
out('connectionScope', brokers.get().connectionScope); // process: one client for the process

// one client per request: no driver runs it today
out('request', testTool.codeOf(() => BrokerMemory.create('edge').configure({ connectionScope: 'request' }).attach()));
await app.stop(); // hide`,
      },
    ],
    nest: 'A microservice client made by its module lives as long as the module; a per-request client is written by hand.',
  },
  {
    id: 'operations',
    principles: ['12f-11'],
    level: 'scale',
    label: 'Health, metrics, endpoints and pausing readers',
    summary:
      "`BrokerHost` gives every broker a non-critical health check, `broker-<name>`, which asks the server one cheap question (the topics of Kafka, a PING of NATS, one page of SNS topics) within `callTimeoutMs`; a broker not opened yet is `UP` with `connection: 'idle'`, without a question, and listeners held back show as `held`. `brokerMetrics` counts `broker_messages_published_total`, `broker_messages_consumed_total` (`result`, a `ConsumeResult`: `ok` at the first try, `retried` after retries, `dead-letter`, also for a message with an invalid `data-version` or past its deliveries, `expired` for a message past its `deadline`, acknowledged without a try and never a dead letter, and `kept` for a dead letter whose reader failed and was given back to the broker; `ConsumeResultItems` lists them for a dashboard) and `broker_message_duration_seconds`, retries included (an `expired` message has none). A broker reports its endpoints through the hooks: the consumers it declares at `subscribe`, the producers it observes at their first publish, the Kafka partitions a pod holds. With `MESSAGING_COMMANDS=broker` its readers take the pause and the resume of the hub (`broker.pause-reader`), by service, pod, topic or group, so an operator stops a consumer in every pod while a downstream system is repaired, without a deploy. Why the health check is non-critical: a pod whose broker is down can still answer the requests that need no broker, so Kubernetes should not take it out of service for it.",
    examples: [
      {
        id: 'brokers-operations',
        title: 'A log line when a broker opens and closes',
        intro:
          'After a night of “was the audit broker up at all?”, operations asked for one line in the log when each broker opens and closes, with the options it runs with. A hook on the area, attached in `main.ts` before the start; a broker with no listeners opens on its first publish, so its line comes then.',
        kind: 'run',
        code: `import { logger } from '@leyyo/core';
import { BrokerHost, brokers } from '@leyyo/broker';
import { BrokerMemory } from '@leyyo/broker/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const log = logger.named('velo.ops');

// src/main.ts
brokers.hook({
  opened: (e) => log.info('broker opened', { name: e.name, tech: e.tech, options: e.fields }),
  closed: (e) => log.info('broker closed', { name: e.name }),
});
const app = await testKit.app({ classes: [BrokerHost], setup: () => { BrokerMemory.configure({ retries: 5 }).attach(); } }); // hide
// the memory broker opens at the start; a Kafka broker with no listeners would open here, at its first publish
await brokers.get().publish('audit.app-started', { key: 'rentals', data: {} });
await app.stop(); // hide
for (const line of app.logs) if (!['leyyo.core.Lifecycle', 'leyyo.core.ProviderPool'].includes(line.logger)) out(\`log line (\${line.level})\`, { ...line, time: undefined }); // hide`,
      },
    ],
    nest: 'Health indicators per transport with `@nestjs/terminus`; pausing a consumer is a deploy.',
  },
  {
    id: 'inbox-records',
    principles: ['graceful-degradation'],
    level: 'scale',
    label: 'The inbox on the record stores',
    summary:
      "`@leyyo/broker-records` (0.1.0, experimental) is the event ledger of a broker on the system records of `@leyyo/record`: one collection of a record store, so a second copy of a message with an `event-id` is dropped across pods and over restarts on every database the record stores run on (PostgreSQL, MySQL, SQL Server, Oracle, MongoDB, Couchbase, Cosmos DB, Firestore, DynamoDB), with no table of the service’s own. `BrokerInboxRecords.create().configure({ store: 'main' }).attach()` gives the broker `main` its inbox; `BrokerInboxRecords.create('events').configure({ store: 'main', collection: 'events_inbox' })` another broker one of its own. It wins over `eventLedger`; attach it at start, before the listeners subscribe (a second ledger is `leyyo.broker.event-ledger-taken`). Two brokers that name one store and collection share their events, as the pods of one service do.\n\n**What it keeps.** The collection `broker.inbox` (`leyyo_broker_inbox`, with the prefix of `RECORD_TABLE_PREFIX`), one record per event of a group, keyed by the SHA-256 of the topic, the group and the event id. A claim is one `insertIfAbsent` that the database decides by the key, so of many pods one wins; a release removes the record only at the revision it read, so a delivery that outran its hold never frees a claim another took. Times come from the store’s clock, never the pod’s. Ended records read as absent at once and are removed in the background after a claim, at most every `expireEveryMs` (10 minutes), never awaited by the message; there is no timer. A message with an `event-id` costs an insert before its first try and a read and a write after it settled. The collection is `ephemeral`: losing it loses no message, a copy only runs again.\n\n**Its schema.** The collection is in the schema step `records.broker.{store}`, deployed with `leyyo run core.schema`. In development and test the first message makes it; in staging and production a missing collection is `leyyo.record.missing-collection`, the delivery is given back and the next message asks again. Delivery stays at least once, as with every ledger, so the handler stays idempotent. Its suite is `ledgerSuite` of `@leyyo/broker-testing`.",
    examples: [],
    nest: 'No inbox in `@nestjs/microservices`; a table of handled ids of your own, checked in every handler.',
  },
  {
    id: 'schema-registry',
    principles: ['fail-fast', 'single-source'],
    level: 'scale',
    label: 'Payload checks: a schema registry',
    summary:
      "`@leyyo/broker-schema-registry` (0.1.3, experimental) registers the JSON Schema of the DTO of every event through the Confluent Schema Registry REST API (Confluent and Confluent Cloud, Apicurio 2 and 3 through `ccompat`, Redpanda, Karapace; AWS Glue, Avro and Protobuf further down). `BrokerSchemaRegistry.create().configure(BROKER_SCHEMA_REGISTRY_CONFIG).attach()` beside the broker, with `BROKER_SCHEMA_REGISTRY_URL`, `_USER` and `_PASSWORD`, calls through `@leyyo/http`; the producers and listeners stay as they are. A broker has one payload check (`brokerPayloadChecks` of `@leyyo/broker` 2.0.91); a second is `leyyo.broker.payload-check-taken`.\n\n**At start** the events of the `@Publish` methods, their data version and the DTO of `@Input`, are registered under their subjects (`<topic>-value`, `<topic>.v<n>-value` for a data version above 1), with the schema `@leyyo/doc` writes for the DTO, the same the AsyncAPI document shows: one source of truth. The same schema again keeps its id, so restarts add no version. An event sent with `broker.publish(...)` is declared on the setup (`.event('orders.order-shipped', OrderShippedDto, { dataVersion: 2 })`). A schema the registry refuses ends the start with `BrokerSchemaIncompatibleError`, so the service never publishes what its consumers cannot read; a registry that cannot be reached at start is warned about, and until the event is registered its publish fails with `BrokerSchemaRegistryUnavailableError` (503) and sends nothing. An event whose schema id is already kept needs no registry and is published while the registry is down (`@leyyo/broker-schema-registry` 0.1.13). `compatibility` sets the mode of every subject (`backward` … `none`), else the registry’s own stays.\n\n**On publish** the id goes in the `schema-id` header; the payload stays plain JSON. **On consume**, with `shouldValidate`, each payload is checked against the schema its id names before each try, the schema read once per id: one that does not fit is a `ValidationError` (422) and goes to the dead letters without another try, as does an unknown id (`BrokerSchemaUnknownError`), an Avro or Protobuf schema or a bad id; a registry that is down is a failed try, tried again. A message without the header runs, unless `isRequired`.\n\n**Before a deploy** `leyyo run broker.schema-check` (`--broker events`, `--register`) asks the registry whether every event of the build keeps the compatibility of its subject and fails with `BrokerSchemaIncompatibleError` when one does not; without `--register` it changes nothing. With `shouldRegister: false` a service only looks its ids up, so its credentials need no write grant. `leyyo run broker.schema-files` (`--broker`, `--out`) writes the schemas to `dist/broker-schemas/{topic}.v{dataVersion}.json` (`.avsc`, `.proto`) without asking the registry, to keep them in a review or to generate consumers in another language; files of events that are gone stay, so empty the folder first.\n\n**Checked on publish too.** The payload of a declared event is checked against the schema of that event before it is sent, in the form it is sent (JSON): one that does not fit fails the publish with a `ValidationError` (422, one item per broken rule) and nothing is sent. So `broker.publish(...)` of an event declared with `.event(...)`, which no `@Input` checks, is checked too. It calls no registry: the validator is made from the service’s own schema at the first publish of the event (about 2 ms) and kept, and a check then costs about 2 µs for a 190-byte payload (measured 2026-12-23). `shouldValidateOutgoing: false` (`BROKER_SCHEMA_REGISTRY_SHOULD_VALIDATE_OUTGOING`) turns it off; a schema zod cannot read is warned about once and its payloads go unchecked.\n\n**The id must belong to the topic.** On consume the schema an id names has to be one of the subject of the message’s topic and data version (`GET /schemas/ids/{id}/subjects`), else any schema of the registry would do, `{}` of another team included. One that is not is `BrokerSchemaForeignError` (422) and goes to the dead letters without another try. The subjects of an id are asked once and kept; an id found outside the subject is asked about again after 5 minutes, and the id the service registered itself is never asked about. A consumer with its own `subjectOf` must name the subjects as the producers do.\n\n**Metrics.** `broker_schema_registry_registrations_total`, `_lookups_total` (`op`: `lookup`, `read`, `subjects`), `_cache_hits_total` (`cache`: `id` for a publish, `schema` for a received message), `_failures_total` (`kind`: `unavailable`, `authentication`, `incompatible`, `unknown`, `foreign`, `invalid-id`, `unsupported-type`, `invalid-payload`) and the histogram `broker_schema_registry_request_duration_seconds`, each with the broker as `connection`; never a topic, a subject or an id. The health check `broker-schema-registry-<broker>` is not critical: while the registry does not answer the service is `DEGRADED`, still ready.\n\n**The Confluent wire format on Kafka.** Confluent’s serializers expect the id in front of the value instead of in a header: the magic byte `0`, the id as four big-endian bytes, then the payload. `shouldFrameSchemaId: true` of the Kafka driver (`BROKER_KAFKA_SHOULD_FRAME_SCHEMA_ID`, off by default) writes a message with a `schema-id` header so, without the header, and reads such a value back into the header and the JSON text, so `shouldValidate`, the handler and the dead letters work as before; a plain JSON value never begins with that byte and is read as it was, and a dead letter is framed again. Every producer and consumer of the topic must read the format. A CloudEvent in structured mode is refused (`leyyo.broker.kafka.framed-cloud-event`), and an id that is no integer of 1 to 2147483647 is `leyyo.broker.kafka.schema-id-unframed`. Only the Kafka driver has it; the other drivers stay plain JSON. Verified on Apache Kafka 4.1 with Confluent Schema Registry 8.4.1 and its own Java serializers and deserializers, in both directions and for JSON Schema, Avro and Protobuf, and on Apicurio Registry 3.4.1 with the documented bytes (broker-kafka 2.0.50, broker-schema-registry 0.1.8). That run found a short Avro or Protobuf payload that looks like JSON after its id (an Avro record of one integer 25 is the byte of the text `2`), which was read as a number or went to the dead letters; with the registry package attached only an object or a list is taken as JSON there, and anything else is read by the schema of its id. A payload a `@Publish` method already checked against its type is not checked again by the registry when the schema of the event was made from that type; a method without a type, or an event whose schema comes from another type, is checked as before. The mark is no field of the publish input, so a caller cannot forge it. \n\n**Avro and Protobuf** (broker-schema-registry 0.1.6): `format: 'avro'` or `'protobuf'` (`BROKER_SCHEMA_REGISTRY_FORMAT`), or `formatOf(topic)` for some events, writes the payload in the bytes of a schema made from the same JSON Schema of the DTO, registered with its type; producers and listeners stay as they are, and a handler gets the data as a JSON message would have given it. JSON stays the default. On the wire the value is Confluent’s wire format (the magic byte, the id, the payload) with `content-type` `application/avro` or `application/protobuf`. A field without a faithful form (`unknown`, a tuple, a union of several types; for Protobuf also `T | null` and a list of lists) ends the start with `leyyo.broker.schema.unmapped-field`, naming the field; a payload the schema has no place for is `BrokerSchemaPayloadUnfitError` (422) and nothing is sent; what cannot be read is `BrokerSchemaPayloadUnreadableError` (422), to the dead letters untried. Lengths, patterns and the values of an enum are not in the schema but are still checked against the JSON Schema. Protobuf field numbers are made from the field’s name, so adding or moving a field never moves another’s; `fieldNumberOf` gives numbers of your own. Kafka, RabbitMQ, NATS JetStream, Pub/Sub, Service Bus and memory carry the bytes (an Azure Functions trigger of Service Bus needs `dataType: 'binary'`); SNS and SQS carry text only and refuse them (`leyyo.broker.unsupported-bytes`), and CloudEvents in structured mode hold JSON only. `avsc` and `protobufjs` are optional peers. **AWS Glue**: `GlueSchemaRegistry` of `@leyyo/broker-schema-registry/glue` does the same with Glue’s schemas, UUID ids and wire format; Glue cannot compare a schema without registering it, so a check is `leyyo.broker.schema.no-comparison`; it was not run against AWS, only the real SDK against a fake of the service. From a script, `schemaRegistryBuild.run({ broker, mode })` answers the schemas, a check or a registration of every event of the build (`mode` `schemas`, `check` or `register`), printing nothing.",
    examples: [],
    nest: 'No schema registry in `@nestjs/microservices`; a serializer and deserializer of your own around a registry client.',
  },
  {
    id: 'own-driver',
    principles: ['solid-o', 'solid-l'],
    level: 'extend',
    label: 'A driver of your own',
    summary:
      'A broker the platform has no driver for gets one by extending `BrokerBase`, with a setup of `BrokerSetup`: the driver opens and closes its client, sends messages on the wire (`WireMessage`: topic, key, data as bytes, headers), starts a consumer (`WireConsumer`) for a group and topics, creates topics, reads its dead letters for a replay, answers the health question (`pingServer`) and maps its library’s errors (`errorClassOf`). It writes the key into `message-key` when its broker has no key, and names dead letter topics with `.dlq`. The base gives it the rest: the topic and header checks, the correlation id, data versions and baggage, retries and their waits, dead letters, handler timeouts and their grace, `callTimeoutMs` (`bounded`), the per-topic cache within `maxTopics` (`topicCache`), listeners and producers, metrics, health, hooks and endpoints. So a driver is the code that knows one library, and every rule on this page holds for it the day it ships. `brokerSuite` of `@leyyo/broker-testing` is the shared suite every driver passes. A driver says in `static defaultEager` whether its brokers open at the start when neither their `eager` nor the area’s key decides: `false` on `BrokerBase`, `true` on `BrokerMemory`, which opens nothing real.',
    examples: [
      {
        id: 'brokers-own-driver',
        title: 'The shape of a driver',
        intro:
          'A city partner runs its own message server, Acme, for its station sensors, and Velo must read it. What the driver writes; `BrokerMemory` is a complete one to read.',
        kind: 'code',
        code: `// src/broker-acme.ts
import { BrokerBase, type BrokerSetup, BrokerUnavailableError, type BrokerErrorClass, type WireConsumer, type WireConsumerOptions, type WireMessage } from '@leyyo/broker';

export class BrokerAcme extends BrokerBase<AcmeClient, BrokerAcmeOptions> {
  static create(name?: string): BrokerSetup<BrokerAcme, BrokerAcmeOptions> { /* the setup */ }
  protected async open(): Promise<AcmeClient> { /* the client, from this.options() */ }
  protected async shut(client: AcmeClient): Promise<void> { /* close it */ }
  protected async send(client: AcmeClient, messages: readonly WireMessage[]): Promise<void> {
    await this.bounded('publish', () => client.produce(messages)); // within callTimeoutMs
  }
  protected async consume(client: AcmeClient, options: WireConsumerOptions): Promise<WireConsumer> {
    // a consumer of options.group over options.topics, calling options.onMessage(wireMessage)
  }
  protected async pingServer(client: AcmeClient): Promise<void> { /* one cheap question */ }
  protected errorClassOf(e: unknown): BrokerErrorClass | undefined {
    return isConnectionLost(e) ? BrokerUnavailableError : undefined;
  }
}

// test/acme.test.ts: the tests every driver passes
brokerSuite(3, () => BrokerAcme.create().configure({ url: process.env.BROKER_ACME_URL! }));`,
      },
    ],
    nest: 'A custom transport strategy (`CustomTransportStrategy`) per broker, with retries and dead letters of its own.',
  },
];

/** The options every driver has, with their defaults. */
export const BROKERS_OPTIONS: readonly { option: string; does: string }[] = [
  { option: 'retries', does: '3; the tries after the first, then the dead letters (at most 100)' },
  {
    option: 'retryDelayMs, retryMaxDelayMs',
    does: '1000 and 30000; the wait doubles between them, ±20 %',
  },
  { option: 'handlerTimeoutMs', does: '60000; one try of a handler, its signal aborted after it' },
  {
    option: 'handlerGraceMs',
    does: '5 % of the timeout, at least 1000; the wait for a handler to end',
  },
  { option: 'callTimeoutMs', does: '120000, `0` for none; one call of the broker itself' },
  {
    option: 'maxTopics',
    does: '1000; the topics and clients the broker keeps, the least recently used dropped',
  },
  {
    option: 'isBaggageTrusted',
    does: 'whether listeners take the `propagate` context fields from `baggage`',
  },
];

/** What a broker does. */
export const BROKERS_MEMBERS: readonly { member: string; does: string }[] = [
  {
    member: 'brokers.get(name?)',
    does: 'the broker of the name (`BROKER_DEFAULT_NAME`, `main`, without one)',
  },
  {
    member: 'publish(topic, { key, data, dataVersion, headers })',
    does: 'sends a message; `publishMany` several',
  },
  {
    member: 'subscribe({ topics, purpose, handler, isBroadcast, fromBeginning, retries, ... })',
    does: 'reads in the group `<service>.<purpose>`; answers `{ group, stop() }`',
  },
  { member: 'replay(topic, { limit, idleMs })', does: 'moves the dead letters back to the topic' },
  { member: 'declare(topic)', does: 'declares a producer of a topic, for the endpoints' },
  { member: 'pauseReaders, resumeReaders', does: 'what the hub’s pause and resume call' },
  { member: 'ping()', does: 'one cheap question to the server; the health check' },
  { member: 'native', does: 'the library’s client' },
];

/** The setup of a broker, the same for every driver. */
export const BROKERS_SETUP: readonly { method: string; takes: string }[] = [
  {
    method: '.configure(value)',
    takes: 'required, once: the options, or the config (FQN, class or arrow), read at the start',
  },
  {
    method: '.native(options)',
    takes: 'once: the library’s own options (TLS objects, SASL, credentials, timeouts)',
  },
  {
    method: '.optional()',
    takes:
      'once: the service starts without the broker; its listeners subscribe once it is back, tried again until all are',
  },
  {
    method: '.hook(hook)',
    takes: 'any number: a hook of this broker only, told when it opens and closes',
  },
  {
    method: '.attach()',
    takes:
      'adds the broker to the pool; it opens at bootstrap when it has listeners or is eager (the memory broker by default), else on its first publish',
  },
];
