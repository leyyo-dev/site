/**
 * The lazy loading page (`/lazy-loading/`): units of code loaded on demand, known by the
 * FQNs of what they hold before anything is loaded, with their dependencies, their providers and
 * the hooks of their classes. Each example's code is shown as it is written here and run as it is
 * by `npm run examples:generate lazy` (`commands/examples.cjs`); its outputs go into
 * `lazy.generated.json`; the page draws them `natural` (`src/components/natural.ts`). Each example starts from a moment
 * of a Velo developer told in its intro; the small application each one starts (its container and
 * lifecycle, which a service has already) is hidden (`// hide`). An entry stands for `() => import('./report.service.ts')`; the module's code
 * is written inside it so the page can run it in one file, and it runs only when the unit loads.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const LAZY_SECTIONS: readonly PiiSink[] = [
  {
    id: 'unit',
    label: 'A unit, loaded when it is first asked for',
    summary:
      'A unit lists what it holds by FQN, each with the import that defines it. The catalog knows those names from the start without loading anything; the first `catalog.resolve` of a name loads its unit once (in code, through a typed handle: `lazyEntry<ReportService>(fqn)`, whose `load()` answers the class and `get()` the instance, with no string at the call and no cast), registers its classes in the container and runs their hooks, also while the service is running. `catalog.unitOf(name)` answers the unit that lists a name without loading it, and `unit.state` tells where it is (`defined`, then `ready`, or `failed`). A second `resolve` loads nothing again. At stop the unit’s classes are shut down with the rest. In a service `catalog.resolve(name)` uses the application’s container and lifecycle.\n\n**The reason and the cost.** Why units: a serverless function should not load every module at its cold start, and an error revived from another service may name a class this process has not loaded yet; because a unit lists its names up front, the catalog finds the code by the name alone, with no import path written by the caller. What it costs: the first call that asks for a unit pays for its import and its hooks; every later call finds it loaded.\n\n**Against NestJS.** Measured against NestJS 12.6 on 2026-12-02, like for like with its `LazyModuleLoader` (20 fresh processes per row, five areas, each with a package of its own): both keep the areas out of the start, and an area’s first call is equal (the ranges of the runs overlap; the first call adds the same 53 modules and about 4 MB of heap on both). The first answer of the process came sooner on leyyo when the timings were repeated on a quieter machine (136 ms with `@Lazy()` controllers and 137 ms with units against 195 ms, 30%); in the first run, with other builds on the machine, the starts were equal, and bundled into one file they are equal in both. leyyo starts with fewer modules (137 against 849 with `@Lazy()` controllers, 146 with units) and 15% less heap (15.8 against 18.6 MB), from the framework underneath, not from the lazy loading; RSS is equal. Every row, the bundled ones and those where NestJS is ahead, are on the page Lazy loading, measured against NestJS. A unit can also own its controller, where a lazily loaded NestJS module can not register one.\n\n**Where it pays.** What lazy loading does and does not do: it moves the cost of an import from the start to the first use, it does not remove it. So it pays for code that a process rarely or never runs (an admin area, a weekly report, the routes a serverless instance never sees) and for the time until a pod is ready; code that every process soon runs anyway is loaded either way. A unit, once loaded, stays until the process ends. Measured over a simulated week of twenty areas: the eight never called are never loaded on either side (after the week a leyyo service with `@Lazy()` controllers holds 1,488 modules against 1,913 eager, a NestJS one with `LazyModuleLoader` 2,173 against 2,579), while a service whose every area gets called ends with what the eager one holds, and each first call pays its import.\n\n**Areas that run handlers.** The areas that run handlers get the same through a form of their own, since they must time, subscribe or route a class before it is loaded: a lazy job (`scheduler.lazy`, `@leyyo/scheduler` 2.0.27) is timed without being imported and loaded only by the pod that claims a run; a lazy listener (`listeners.lazy`), worker (`workers.lazy`), pub/sub subscriber (`subscribers.lazy`) or MQTT subscriber (`mqttSubscribers.lazy`) subscribes at start and loads its class on its first message or job; a lazy WebSocket controller (`wsServer.lazy`) routes its message types from the start and loads its class on the first of them (below). A job, a broker listener, a queue worker, a pub/sub or MQTT subscriber or an HTTP controller can also keep its decorators and be marked `@Lazy()`: `leyyo extract` records its declaration in `src/leyyo/gen/lazy.ts`, and no unit is written by hand (below).\n\n**When no unit is needed.** Most code needs no unit at all: an `@Injectable` is already made only when it is first asked for (unless `eager`), and units are for code that should not even be imported at the start.',
    examples: [
      {
        id: 'lazy-unit',
        title: 'Monthly reports, loaded on the first report',
        intro:
          "The report service pulls in a PDF engine and a template cache, and only the finance team uses it, once a month; every pod paid for it at every start. Now it is a unit (`leyyo generate unit Reports` writes the file). The entry stands for `() => import('./report.service.ts')`; its module is written inline so the page runs in one file, and it runs only when the unit loads, with the hooks of its class.",
        kind: 'run',
        logs: false,
        code: `// src/reports/reports.unit.ts
import { Container, defineNamespace, defineUnit, Fqn, Injectable, lazyEntry, Lifecycle, logger, OnBootstrap, OnShutdown, Registry } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

const reportsUnit = defineUnit(FQN.of('ReportsUnit'), {
  entries: {
    'velo.shop.ReportService': async () => {
      // src/reports/report.service.ts, imported only now
      @Fqn(FQN)
      @Injectable()
      class ReportService {
        @OnBootstrap()
        open() {
          logger.info('template cache opened');
        }

        @OnShutdown()
        close() {
          logger.info('template cache closed');
        }
        build(month: string) {
          return \`rentals of \${month}\`;
        }
      }
      return { ReportService };
    },
  },
});

const container = new Container({ classes: (cls) => cls.name === 'ReportService' }); // hide
const lifecycle = new Lifecycle({ container, registry: new Registry() }); // hide
await lifecycle.start(); // hide
// the service is running; nothing of the reports is loaded yet
out('reportsUnit.state', reportsUnit.state);

// src/reports/reports.controller.ts: finance asks for November
// (in the app: import type { ReportService } from './report.service.ts', and lazyEntry<ReportService>)
const reports = lazyEntry<{ build(month: string): string }>('velo.shop.ReportService');
const ReportService = await reports.load({ container, lifecycle }); // the class, typed
const report = container.get(ReportService).build('2026-11');
out('report', report);
out('reportsUnit.state', reportsUnit.state);

await lifecycle.stop(); // hide`,
      },
    ],
    nest: '`LazyModuleLoader.load(() => ReportsModule)` after an `import()` of the module and another of the service; the lifecycle hooks of a lazily loaded module never run (`onModuleInit`, `onModuleDestroy`), as the Nest docs say.',
  },
  {
    id: 'deps',
    label: 'What a unit needs, and what it provides',
    summary:
      'A unit names the units it needs (`deps`); they load first, once, also when two loads ask for them at the same time (they share one promise). Its `setup` provides the keys of its own classes, after the lock of the container too: a unit loaded later may add new keys, never replace one the application already has. A dependency is written as a function, so it can be imported on demand as well (`() => import("@velo/currency").then((m) => m.currencyUnit)`). The function is called only when the unit loads, so defining a unit imports none of its deps: a unit that is never loaded never brings their modules into the cold start. Two units that list each other could never finish loading, so that is the `DeveloperError` `leyyo.core.unit.cycle`, whose fix is to drop one of the deps or move what both need into a third unit.',
    examples: [
      {
        id: 'lazy-deps',
        title: 'Prices in lira need the exchange rates',
        intro:
          'The Izmir shop wants prices in lira. The pricing unit needs the currency unit; asking for the price service loads the currencies first, and their `setup` provides the rates the price service injects.',
        kind: 'run',
        logs: false,
        code: `// src/currency/currency.unit.ts
import { Container, defineNamespace, defineUnit, Fqn, Inject, Injectable, lazyEntry, Lifecycle, Registry, token } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

const RATES = token<Record<string, number>>(FQN.of('Rates'));

const currencyUnit = defineUnit(FQN.of('CurrencyUnit'), {
  entries: {
    'velo.shop.Rates': async () => ({ RATES }),
  },
  setup(scope) {
    scope.provide(RATES, { useValue: { EUR: 1, TRY: 35 } }); // from the rates feed, in the app
  },
});

// src/pricing/pricing.unit.ts
defineUnit(FQN.of('PricingUnit'), {
  deps: [() => currencyUnit], // loaded first, once
  entries: {
    'velo.shop.PriceService': async () => {
      @Fqn(FQN)
      @Injectable()
      class PriceService {
        @Inject(RATES)
        accessor rates!: Record<string, number>;
        inLira(euros: number) {
          return euros * this.rates['TRY'];
        }
      }
      return { PriceService };
    },
  },
});

const container = new Container({ classes: (cls) => cls.name === 'PriceService' }); // hide
const lifecycle = new Lifecycle({ container, registry: new Registry() }); // hide
await lifecycle.start(); // hide
const prices = lazyEntry<{ inLira(euros: number): number }>('velo.shop.PriceService');
const PriceService = await prices.load({ container, lifecycle });

const price = container.get(PriceService).inLira(9); // an hour of a mountain bike
out('price', price);
await lifecycle.stop(); // hide`,
      },
    ],
    nest: 'A lazily loaded module imports the modules it needs; providers it registers are its own, reached through the `ModuleRef` the loader answers.',
  },
  {
    id: 'failure',
    principles: ['graceful-degradation'],
    label: 'A load that fails, and the next one',
    summary:
      'A load is all or nothing: when an entry or the `setup` fails, the unit is hidden again (its state is `failed`), its providers and instances are dropped (the container no longer has its keys), and the caller gets the error, a `UnitLoadError`. The next `resolve` tries again from the start. All or nothing as far as the container can see: the modules already imported stay in memory, since JavaScript cannot unload a module.',
    examples: [
      {
        id: 'lazy-failure',
        title: 'The template server was still starting',
        intro:
          'After a deploy, the first report request came before the template server was up. That request fails; the unit is not left half loaded, and the request a moment later loads it from the start.',
        kind: 'run',
        logs: false,
        code: `// src/reports/templates.unit.ts
import { type BaseError, catalog, Container, defineNamespace, defineUnit, Lifecycle, Registry, ServiceUnavailableError, token } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

const TEMPLATES = token<string>(FQN.of('Templates'));
let isTemplateServerUp = false; // hide

const templatesUnit = defineUnit(FQN.of('TemplatesUnit'), {
  entries: { 'velo.shop.Templates': async () => ({ TEMPLATES }) },
  setup(scope) {
    if (!isTemplateServerUp) {
      throw new ServiceUnavailableError('The template server did not answer');
    }
    scope.provide(TEMPLATES, { useValue: 'monthly-report.hbs' });
  },
});

const container = new Container({ classes: [] }); // hide
const lifecycle = new Lifecycle({ container, registry: new Registry() }); // hide
await lifecycle.start(); // hide
// the first request, too early
try {
  await catalog.resolve('velo.shop.Templates', { container, lifecycle });
} catch (e) {
  out('(e as BaseError).name', (e as BaseError).name);
}
out('templatesUnit.state', templatesUnit.state);

isTemplateServerUp = true; // hide
// a moment later
await catalog.resolve('velo.shop.Templates', { container, lifecycle });
out('container.get(TEMPLATES)', container.get(TEMPLATES));

await lifecycle.stop(); // hide`,
      },
    ],
    nest: 'Since 12.5 `LazyModuleLoader` drops the modules of a failed load, so the next load tries again.',
  },
  {
    id: 'areas',
    principles: ['single-source'],
    label: 'A job, a listener, a worker, a subscriber or a controller, loaded on its first use',
    summary:
      'A scheduled job, a broker listener, a queue worker, a pub/sub or MQTT subscriber and a WebSocket controller cannot simply sit in a unit: the area must time the job, subscribe the consumer, start the queue or route the message type before the class is loaded. So each area has its own lazy form, which declares the class by its FQN with what the area needs to know at start, and loads the unit on the first use: `scheduler.lazy(fqn, options)` of `@leyyo/scheduler` (the pattern and the run options; every pod times the job, and only the pod that claims a run imports it), `listeners.lazy(entry, options)` of `@leyyo/broker` (the topics and the options of `@Listener`), `workers.lazy(entry, options)` of `@leyyo/queue` (the queues, `connection` and one `concurrency`; pulled or pushed jobs), `subscribers.lazy(entry, options)` of `@leyyo/pubsub` (the channels or patterns and `pubsub`), `mqttSubscribers.lazy(entry, options)` of `@leyyo/mqtt` (the filters, each made into a subscription of its own, all with the one declared `qos`, `group` and `format`) and `wsServer.lazy(entry, options)` of `@leyyo/websocket` (the message `types`; only messages, since `@OnConnect`, `@OnAuthenticate` and `@OnDisconnect` run for every connection and stay on eager controllers, and not on the first connection, which comes on every pod right after the start). With `<area>.lazy(...)` the declaration is the only source, so a class that also declares options is refused (`lazy-declared-twice`); a class marked `@Lazy()` instead keeps its decorators, and `leyyo extract` records them (below). In every area a class whose methods take other topics, queues, channels, filters or types fails its load (`lazy-topics-mismatch`, `lazy-queues-mismatch`, ...); a malformed FQN, an empty list and a call after the area was prepared are refused at once; an FQN that no unit lists stops the start (`lazy-without-unit`); concurrent first uses share one load, logged at `info` with `loadMs`; and a class imported early by other code is still the lazy one, never mounted twice. A failed load fails that one use, never the scheduler, the consumer, the worker, the subscription or the connection, and the next use loads again; what that use costs is the area’s own (the table below), so a pub/sub or MQTT subscriber, whose message is lost, is made lazy only when it is rare or heavy and losing its messages while a deploy is broken is acceptable. All rest on `lazyHost` of `@leyyo/core`: the check at start (`host.check()`, which imports nothing), the shared load (`host.load()`, through the catalog into the application’s container), and a failed load forgotten so the next one starts over. What a failure means is the area’s decision; the host only throws. An HTTP controller has no `lazy(...)` call: it is made lazy only with `@Lazy() @Controller` (below), the server mounting its routes from the record. An application uses the area’s own `lazy`, never `lazyHost`; an area that adds such a declaration builds on it.',
    examples: [
      {
        id: 'lazy-areas',
        title: 'Six reports, each loaded only when it is needed',
        intro:
          'The finance and fleet reports pull in a spreadsheet library. One runs every night, one is asked through a broker event, one is a queued job, one a signal to every pod, one a crash dump from a bike, one a request over the WebSocket of the back office. Each is declared by its FQN where its unit is defined; nothing of them is imported at start.',
        source:
          'common-mono workspaces/core/README.md "Lazy classes of an area: lazyHost"; the base READMEs of scheduler-mono, broker-mono, queue-mono, pubsub-mono, mqtt-mono and websocket-mono',
        kind: 'code',
        code: `// src/reports/reports.units.ts: imported at start; it names the files without importing them
import { defineUnit } from '@leyyo/core';
import { listeners } from '@leyyo/broker';
import { mqttSubscribers } from '@leyyo/mqtt';
import { subscribers } from '@leyyo/pubsub';
import { workers } from '@leyyo/queue';
import { scheduler } from '@leyyo/scheduler';
import { wsServer } from '@leyyo/websocket';

// a unit loads whole, so each class that should load alone has a unit of its own
defineUnit('velo.reports.NightlyUnit', { entries: { 'velo.reports.NightlyReport': () => import('./nightly.scheduler.ts') } });
defineUnit('velo.reports.AskedUnit', { entries: { 'velo.reports.AskedReport': () => import('./asked.listener.ts') } });
defineUnit('velo.reports.ExportUnit', { entries: { 'velo.reports.ExportWorker': () => import('./export.worker.ts') } });
defineUnit('velo.reports.CacheUnit', { entries: { 'velo.reports.CacheSubscriber': () => import('./cache.subscriber.ts') } });
defineUnit('velo.fleet.DumpUnit', { entries: { 'velo.fleet.DumpSubscriber': () => import('./dump.subscriber.ts') } });
defineUnit('velo.reports.SocketUnit', { entries: { 'velo.reports.ReportSocket': () => import('./report.socket.ts') } });

// timed at start, imported by the pod that claims tonight's run
scheduler.lazy('velo.reports.NightlyReport', { pattern: '0 3 * * *', timeoutMs: 600_000 });
// subscribed at start, imported on the first message or job
listeners.lazy('velo.reports.AskedReport', { topics: ['reports.report-asked'], retries: 3 });
workers.lazy('velo.reports.ExportWorker', { queues: ['reports.build-export'], concurrency: 2 });
subscribers.lazy('velo.reports.CacheSubscriber', { channels: ['reports.cache-cleared'] });
mqttSubscribers.lazy('velo.fleet.DumpSubscriber', { filters: ['devices/+/crash-dump'], qos: 1 });
// routed at start, imported on the first message of its type
wsServer.lazy('velo.reports.ReportSocket', { types: ['reports.build'] });

// every class declares only its FQN: @Scheduler(), @Listener(), @Worker(), @Subscriber(),
// @MqttSubscriber() and @WsController() without options`,
      },
    ],
    nest: '`@Cron`, `@EventPattern`, `@Process` of `@nestjs/bullmq` and `@SubscribeMessage` live in modules imported at start; `LazyModuleLoader` can load a module later, but nothing times a job, subscribes a handler or routes a message to a class whose module is not loaded.',
  },
  {
    id: 'records',
    principles: ['single-source'],
    label: 'A class that keeps its decorators: `@Lazy()`',
    summary:
      "A class marked `@Lazy()` of `@leyyo/core` keeps its declaration where an eager class has it, on its own decorators (`@Scheduler`; `@Listener` and its `@OnEvent` methods, `@Worker` and `@OnJob`, `@Subscriber` and `@OnChannel`, `@MqttSubscriber` and `@OnTopic`; `@Controller` and its routes), and its file is still not imported at start.\n\n**What leyyo extract writes.** `leyyo extract` reads the declaration from the source and writes one record per class into `src/leyyo/gen/lazy.ts` (`lazyRecords.register({ fqn, kind, file, data, hash, load, url })`, with a literal `load: () => import(...)` so bundlers see the file, `url` the absolute URL of the same file (`new URL('./x.ts', import.meta.url).href`) for a worker, where the `load` function cannot go, and `isolated: true` for a class that also carries `@Isolated()`: its area runs each use in a worker of its own through that URL, and the main thread never imports it, the isolated workers page; an isolated record without `url` is refused when it registers, `leyyo.core.lazy.isolated-without-url`, and a module written before these fields registers without them, as a lazy class that is not isolated); `main.ts` imports that module first, and the area starts the class from its record: the scheduler times the job, the broker subscribes the listener, the queue starts the worker’s queues (each with the concurrency of its own `@OnJob`), pub/sub subscribes a subscription per channel, MQTT one subscription per `@OnTopic` method, and the server mounts the controller’s routes (each with its method, path, version and upload storage) after the controllers loaded at start.\n\n**Loading and the options.** The file loads on the first use (a run, a message, a call), through a unit the record makes (`<fqn>.lazy`), as `lazyEntry` does; no unit and no `lazy(...)` call is written by hand. The options are literal values only (strings, numbers, booleans, `null`, arrays and objects of them), since the start reads them without the class: `leyyo extract` reports a constant or a policy imported from elsewhere, a class without an FQN, not exported or of no lazy area, and leaves it out.\n\n**Methods of base classes.** The methods of a listener, worker, subscriber or MQTT subscriber are its own and those of the classes of the package it extends, as `lazyRecords.hostDataOf` reads them from the loaded class: a method with the decorator replaces the base’s handler on the same member, an override without it keeps the base’s, and a change on a base class makes the record stale; a controller’s routes come from the classes it extends too. A base class that is no class of the package (a contract of a published types package, a class of another package, a call such as `EntityApi(Bike)`) cannot be read from the source, so `leyyo extract` reports the class and writes no record. A behavior change for listeners, workers and subscribers: such a class now loads at start like an eager one, as it did without `@Lazy()`, and since it is marked `@Lazy()` it draws `leyyo.core.lazy.loaded.at.start`; before, its record held only the class’s own methods and drew a false `leyyo.core.lazy.stale.record` at its first load. A class stays lazy only with its handler base classes in its own package.\n\n**The hash and the older forms.** The record carries the `hash` of the declaration (SHA-256 of its canonical JSON), not of the file, so a change to a method body, a comment or the formatting keeps it fresh. `scheduler.lazy`, `listeners.lazy`, `workers.lazy`, `subscribers.lazy` and `mqttSubscribers.lazy` stay for a class declared without `leyyo extract`; a class is declared one way, and a record and a `lazy(...)` call for one FQN fail the start (`leyyo.scheduler.duplicate-job`, `leyyo.broker.duplicate-listener`, `leyyo.queue.duplicate-worker`, `leyyo.pubsub.duplicate-subscriber`, `leyyo.mqtt.duplicate-subscriber`).\n\n**A new area.** For the authors of an area: a class with a class decorator and a method decorator is recorded in one shape, `LazyHostData` (`{ options, methods: [{ member, args }] }`, the methods sorted by member and then by their arguments, trailing `undefined` arguments left out); `lazyRecords.hostDataOf(cls, { host, method })` builds the same data from a loaded class, so the area compares it with `lazyRecords.verify`; and a method decorator that turns its arguments into other options keeps them with `lazyRecords.keepArgs(options, args)`, as `@OnJob(queue, options)` does. The area adds its decorator to `LAZY_KINDS` of `@leyyo/cli-manifest`, so `leyyo extract` records its classes.\n\n**Classes that load together: one unit by name.** Without the option every `@Lazy()` class gets a unit of its own, so a feature of five classes (a controller, two jobs, two listeners) loads in five steps, each with its own import, checks and hooks, though the first request to the feature needs most of them at once. `@Lazy({ unit: 'RentalsUnit' })` on each class (core 2.0.267, cli 2.0.150) groups them: `leyyo extract` writes one `defineUnit` per unit name into `src/leyyo/gen/lazy.ts`, with the files of all its classes as entries, and each record names its unit; the first use of one class loads the whole unit. The list of a unit’s files is never written by hand: adding the option to a class adds its file, and `leyyo extract --check` refuses a module that is out of date. The unit is an export (`rentalsUnit`), so a warm-up can load it before the first use. Why this way: the group is said where the class is, like everything else `leyyo extract` reads, and the generated module stays the one place that imports lazy files. A class of `@Isolated()` takes no unit (`leyyo.core.lazy.isolated-in-unit`): a shared unit would import it on the main thread, which an isolated class must never reach. A plain unit name needs the package’s namespace; an FQN taken by a hand-written entry, two units with the same last part and an export name taken twice are problems `leyyo extract` reports. Proven end to end on an application of `leyyo new` installed from the registry (cli 2.0.152): the generated module compiles, passes the project’s own `leyyo extract --check`, and the built server mounts the routes of two lazy controllers of one unit from their records and loads them on a call.\n\n**Turning it off.** `LEYYO_LAZY` is `on` by default (also unset or empty): each class loads on its first use; `off` loads the unit of every record before the start, which tests want, and the `vitest.config.ts` of `leyyo new` sets it; another value fails the start with `leyyo.core.lazy.invalid-mode`.\n\n**Warnings for the developer.** Two developer warnings: `leyyo.core.lazy.loaded.at.start`, a class marked `@Lazy()` was already loaded at start (no record, since `leyyo extract` was not run or the class has no FQN, or another module imported its file with a value import; `import type` keeps it lazy), so it works as an eager class (with a record, only while `LEYYO_LAZY` is on); and `leyyo.core.lazy.stale.record`, the declaration of a loaded class differs from its record because `leyyo extract` was not run after it changed: the area keeps the recorded declaration until the next start (a job its recorded pattern, a listener its recorded topics and options, a controller its recorded routes: a route the class no longer serves answers 500 with `leyyo.http.lazy-route-missing`, and a route it added is not served), and nothing is thrown. `npm run dev` runs `leyyo extract --watch`, and `leyyo extract --check` in the commit hook or CI catches a stale record before it ships. Both keys are dot case, so `@Suppress(key, reason)` or `WarningSettings` can silence them.\n\n**Start checks of lazy classes.** The start checks of the application (a security rule without `@Authenticate` in its chain, an unknown gate, a route without security, ...) never saw a class that loads later, so `catalog.onLoaded(listener)` of `@leyyo/core` gives a check the classes of every unit loaded after the start, after its files are imported and before any of its classes is created: `@leyyo/security` runs its start checks there again, and a class that fails one fails closed (the load fails with the check’s `DeveloperError`, nothing of the unit is created, and the caller sees a failed lazy load; the next use checks again). A module imported with a plain `import()` after the start, outside the catalog, is not checked.",
    examples: [
      {
        id: 'lazy-records',
        title: 'The report listener keeps its decorators',
        intro:
          "The report listener was declared with `listeners.lazy`, its topics and options far from the class. Now it keeps them on the class and is marked `@Lazy()`; `leyyo extract` wrote its record into `src/leyyo/gen/lazy.ts`. Then Deniz raised its retries to 5 and committed without running `leyyo extract`: the record still says 3. The record's `load` stands for `() => import('./report.listener.ts')`; its module is written inline so the page runs in one file.",
        source:
          'common-mono workspaces/core/README.md "Lazy classes from records: `@Lazy()`"; broker-mono workspaces/base/README.md "A listener marked `@Lazy()`"',
        kind: 'run',
        code: `import { Fqn, Input, Lazy, lazyRecords, logger, Output, type LazyRecord } from '@leyyo/core';
import { config, Container, Lifecycle, Registry, testResets } from '@leyyo/core'; // hide
import { BrokerHost, brokers, Listener, listeners, OnEvent } from '@leyyo/broker';
import { BrokerMemory } from '@leyyo/broker/testing'; // hide
import { testTool } from '@leyyo/core/testing'; // hide

const log = logger.named('velo.reports');

// src/leyyo/gen/lazy.ts, written by leyyo extract and imported first by main.ts; never edited by hand
const data: LazyRecord['data'] = {
  options: { purpose: 'reports', retries: 3 },
  methods: [{ member: 'asked', args: ['reports.report-asked'] }],
};
lazyRecords.register({
  fqn: 'velo.reports.ReportListener',
  kind: 'listener',
  file: 'src/reports/report.listener.ts',
  data,
  hash: lazyRecords.hashOf('listener', data),
  url: new URL('./reports/report.listener.ts', import.meta.url).href, // for a worker; this one is not isolated
  load: async () => {
    // src/reports/report.listener.ts, imported only on the first message
    @Fqn('velo.reports.ReportListener')
    @Lazy()
    @Listener({ purpose: 'reports', retries: 5 }) // raised; leyyo extract not run since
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
// the service is running: the group subscribed from the record, nothing of the reports is loaded yet
out('groups', listeners.list().map((l) => l.group));

// finance asks; the first message loads the class and compares it with its record
await brokers.get().publish('reports.report-asked', { key: 'm-1', data: '2026-11' });
await (brokers.get() as BrokerMemory).drain(); // hide
await lifecycle.stop(); // hide
await testResets.$testRun(); // hide
for (const line of lines) if (!['leyyo.core.Lifecycle', 'leyyo.core.ProviderPool'].includes(line.logger)) out(\`log line (\${line.level})\`, { ...line, time: undefined, fields: { ...line.fields, loadMs: undefined } }); // hide`,
      },
    ],
    nest: 'No lazy form for a handler class: `@Cron` and `@EventPattern` handlers live in modules imported at start.',
  },
  {
    id: 'mistakes',
    label: 'Mistakes found at once',
    summary:
      'Two units that list the same name fail as the second is defined (`velo.shop.InvoiceService is listed by units velo.shop.InvoicesUnit and velo.shop.BillingUnit`); a name no unit lists is the `DeveloperError` `leyyo.core.catalog.unknown-entry`, whose `fix` is the line to add: a `lazyEntry` made before the start fails the start with it (several at once as a `MultipleError`), so a typo never waits for the first request; one made later, and a plain `catalog.resolve`, fail at their call. An entry that is no class is `leyyo.core.catalog.not-a-class`. Names are compared as they are written, so a name in other capitals is another name.',
    examples: [
      {
        id: 'lazy-mistakes',
        title: 'A PDF that became “Pdf”',
        intro:
          'The invoice controller asked for `InvoicePDF`; the unit lists `InvoicePdf`. The error says what to add, and to check the spelling, which was the real fix.',
        kind: 'run',
        logs: false,
        code: `// src/invoices/invoices.unit.ts
import { catalog, defineNamespace, defineUnit, type DeveloperError } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

defineUnit(FQN.of('InvoicesUnit'), {
  entries: { 'velo.shop.InvoicePdf': async () => ({}) },
});

// src/invoices/invoices.controller.ts
try {
  await catalog.resolve('velo.shop.InvoicePDF');
} catch (e) {
  out("(e as DeveloperError).params['fix']", (e as DeveloperError).params['fix']);
}`,
      },
    ],
    nest: 'A module a lazy load imports must be imported by path in the code that loads it; a wrong path fails when that code runs.',
  },
];

/** What a failed load costs in each area that loads its handler classes late. */
export const LAZY_AREA_FAILURES: readonly { area: string; declaration: string; failed: string }[] =
  [
    {
      area: 'scheduler',
      declaration: '`scheduler.lazy`, or `@Lazy()` on `@Scheduler`',
      failed: 'that run fails',
    },
    {
      area: 'broker',
      declaration: '`listeners.lazy`, or `@Lazy()` on `@Listener`',
      failed: 'retried, then dead-lettered',
    },
    {
      area: 'queue',
      declaration: '`workers.lazy`, or `@Lazy()` on `@Worker`',
      failed: 'the job retries, then `failed`; a pushed job is a failed try',
    },
    {
      area: 'pubsub',
      declaration: '`subscribers.lazy`, or `@Lazy()` on `@Subscriber`',
      failed: 'the message is dropped',
    },
    {
      area: 'mqtt',
      declaration: '`mqttSubscribers.lazy`, or `@Lazy()` on `@MqttSubscriber`',
      failed: 'acknowledged and lost',
    },
    { area: 'websocket', declaration: '`wsServer.lazy`', failed: 'a hidden 500 for that message' },
    {
      area: 'http server',
      declaration: '`@Lazy()` on `@Controller`',
      failed: 'a hidden 500 for that call; the next call retries',
    },
  ];
