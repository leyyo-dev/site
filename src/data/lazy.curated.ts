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
      'A unit lists what it holds by FQN, each with the import that defines it. The catalog knows those names from the start without loading anything; the first `catalog.resolve` of a name loads its unit once (in code, through a typed handle: `lazyEntry<ReportService>(fqn)`, whose `load()` answers the class and `get()` the instance, with no string at the call and no cast), registers its classes in the container and runs their hooks, also while the service is running. `catalog.unitOf(name)` answers the unit that lists a name without loading it, and `unit.state` tells where it is (`defined`, then `ready`, or `failed`). A second `resolve` loads nothing again. At stop the unit’s classes are shut down with the rest. In a service `catalog.resolve(name)` uses the application’s container and lifecycle. Why units: a serverless function should not load every module at its cold start, and an error revived from another service may name a class this process has not loaded yet; because a unit lists its names up front, the catalog finds the code by the name alone, with no import path written by the caller. What it costs: the first call that asks for a unit pays for its import and its hooks; every later call finds it loaded. Measured against NestJS 12.6, like for like with its `LazyModuleLoader` (20 fresh processes, five areas, each with a heavy package): both keep the areas out of the start and pay the same at an area’s first call (about 30 ms and 4 MB of heap); leyyo starts with 57% fewer modules and 11% less heap, from the framework underneath, and answers first 16% sooner, a small lead at most within the spread of the runs. NestJS’s documented default, eager modules, loads every area at start (1,791 modules, 391 ms to the first answer); that gap is between two setups, not two lazy loaders. A unit can also own its controller, where a lazily loaded NestJS module can not register one. What lazy loading does and does not do: it moves the cost of an import from the start to the first use, it does not remove it. So it pays for code that a process rarely or never runs (an admin area, a weekly report, the routes a serverless instance never sees) and for the time until a pod is ready; code that every process soon runs anyway is loaded either way. A unit, once loaded, stays until the process ends. Measured over a simulated week of twenty areas: the eight never called are never loaded (lazy NestJS holds 16% fewer modules than its eager setup after the week, 40% fewer before the weekly call), while a service whose every area gets called ends equal to eager in time, and each first call pays its import (about 100 ms for a heavy spreadsheet library). A scheduled job gets the same from the scheduler: a lazy job (`scheduler.lazy(fqn, options)`, `@leyyo/scheduler` 2.0.27) is timed without being imported, and only the pod that claims a run loads it. Most code needs no unit at all: an `@Injectable` is already made only when it is first asked for (unless `eager`), and units are for code that should not even be imported at the start.',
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
        @OnBootstrap() open() {
          logger.info('template cache opened');
        }
        @OnShutdown() close() {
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
        @Inject(RATES) accessor rates!: Record<string, number>;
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
import { BaseError, catalog, Container, defineNamespace, defineUnit, Lifecycle, Registry, ServiceUnavailableError, token } from '@leyyo/core';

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
import { catalog, defineNamespace, defineUnit, DeveloperError } from '@leyyo/core';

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
