/**
 * The lazy loading page (`/lazy-loading/`): units of code loaded on demand, known by the
 * FQNs of what they hold before anything is loaded, with their dependencies, their providers and
 * the hooks of their classes. Each example's code is shown as it is written here and run as it is
 * by `npm run examples:generate lazy` (`commands/examples.cjs`); its outputs go into
 * `lazy.generated.json`; the page draws them `natural` (`src/components/natural.ts`). An entry stands for `() => import('./report.service.ts')`; the module's code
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
      'A unit lists what it holds by FQN, each with the import that defines it. The catalog knows those names from the start without loading anything; the first `catalog.resolve` of a name loads its unit once, registers its classes in the container and runs their hooks, also while the service is running. `catalog.unitOf(name)` answers the unit that lists a name without loading it, and `unit.state` tells where it is (`defined`, then `ready`, or `failed`). A second `resolve` loads nothing again. At stop the unit’s classes are shut down with the rest. In a service `catalog.resolve(name)` uses the application’s container and lifecycle; the examples pass a small application of their own.',
    examples: [
      {
        id: 'lazy-unit',
        title: 'Monthly reports, loaded on the first report',
        intro:
          "`leyyo generate unit Reports` writes such a file. The entry here stands for `() => import('./report.service.ts')`; its module runs only when the unit loads, and the hooks of its class run then: the template cache opens as the report service is loaded and closes at stop.",
        kind: 'run',
        logs: false,
        code: `import { catalog, Container, defineNamespace, defineUnit, Fqn, Injectable, Lifecycle, logger, OnBootstrap, OnShutdown, Registry } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

// reports.unit.ts
const reportsUnit = defineUnit(FQN.of('ReportsUnit'), {
  entries: {
    'velo.shop.ReportService': async () => {
      // report.service.ts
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

const container = new Container({ classes: (cls) => cls.name === 'ReportService' });
const lifecycle = new Lifecycle({ container, registry: new Registry() });
await lifecycle.start();

out('unit', catalog.unitOf('velo.shop.ReportService')?.fqn);
out('state', reportsUnit.state);

type Reports = new () => { build(month: string): string };
const ReportService = (await catalog.resolve('velo.shop.ReportService', { container, lifecycle })) as Reports;

const report = container.get(ReportService).build('2026-11');
out('report', report);
out('state', reportsUnit.state);

await lifecycle.stop();`,
      },
    ],
    nest: '`LazyModuleLoader.load(() => ReportsModule)` after an `import()` of the module and another of the service; the lifecycle hooks of a lazily loaded module never run (`onModuleInit`, `onModuleDestroy`), as the Nest docs say.',
  },
  {
    id: 'deps',
    label: 'What a unit needs, and what it provides',
    summary:
      'A unit names the units it needs (`deps`); they load first, once, also when two loads ask for them at the same time. Its `setup` provides the keys of its own classes, after the lock of the container too.',
    examples: [
      {
        id: 'lazy-deps',
        title: 'Pricing needs the currencies',
        intro:
          'Loading the pricing unit loads the currency unit first; `setup` provides a token the pricing service injects.',
        kind: 'run',
        logs: false,
        code: `import { catalog, Container, defineNamespace, defineUnit, Fqn, Inject, Injectable, Lifecycle, Registry, token } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

const RATES = token<Record<string, number>>(FQN.of('Rates'));

const currencyUnit = defineUnit(FQN.of('CurrencyUnit'), {
  entries: {
    'velo.shop.Rates': async () => ({ RATES }),
  },
  setup(scope) {
    scope.provide(RATES, { useValue: { EUR: 1, TRY: 35 } });
  },
});

defineUnit(FQN.of('PricingUnit'), {
  deps: [() => currencyUnit],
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

const container = new Container({ classes: (cls) => cls.name === 'PriceService' });
const lifecycle = new Lifecycle({ container, registry: new Registry() });
await lifecycle.start();
type Prices = new () => { inLira(euros: number): number };
const PriceService = (await catalog.resolve('velo.shop.PriceService', { container, lifecycle })) as Prices;

const price = container.get(PriceService).inLira(9);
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
      'A load is all or nothing: when an entry or the `setup` fails, the unit is hidden again (its state is `failed`), its providers and instances are dropped (the container no longer has its keys), and the caller gets the error, a `UnitLoadError`. The next `resolve` tries again from the start.',
    examples: [
      {
        id: 'lazy-failure',
        title: 'The template server is not there yet',
        intro: 'The first load fails in its `setup`; the second, a moment later, succeeds.',
        kind: 'run',
        logs: false,
        code: `import { BaseError, catalog, Container, defineNamespace, defineUnit, Lifecycle, Registry, ServiceUnavailableError, token } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

const TEMPLATES = token<string>(FQN.of('Templates'));
let isTemplateServerUp = false;

const templatesUnit = defineUnit(FQN.of('TemplatesUnit'), {
  entries: { 'velo.shop.Templates': async () => ({ TEMPLATES }) },
  setup(scope) {
    if (!isTemplateServerUp) {
      throw new ServiceUnavailableError('The template server did not answer');
    }
    scope.provide(TEMPLATES, { useValue: 'monthly-report.hbs' });
  },
});

const container = new Container({ classes: [] });
const lifecycle = new Lifecycle({ container, registry: new Registry() });
await lifecycle.start();

try {
  await catalog.resolve('velo.shop.Templates', { container, lifecycle });
} catch (e) {
  out('error', (e as BaseError).name);
}
out('state', templatesUnit.state);

isTemplateServerUp = true;
await catalog.resolve('velo.shop.Templates', { container, lifecycle });
out('templates', container.get(TEMPLATES));

await lifecycle.stop(); // hide`,
      },
    ],
    nest: 'Since 12.5 `LazyModuleLoader` drops the modules of a failed load, so the next load tries again.',
  },
  {
    id: 'mistakes',
    label: 'Mistakes found at once',
    summary:
      'Two units that list the same name fail as the second is defined (`velo.shop.InvoiceService is listed by units velo.shop.InvoicesUnit and velo.shop.BillingUnit`); a name no unit lists fails at the `resolve` with the `DeveloperError` `leyyo.core.catalog.unknown-entry`, whose `fix` is the line to add.',
    examples: [
      {
        id: 'lazy-mistakes',
        title: 'A typo in a name',
        intro:
          'The fix in the params of the error is the line to add, or a hint to check the spelling.',
        kind: 'run',
        logs: false,
        code: `import { catalog, defineNamespace, defineUnit, DeveloperError } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

defineUnit(FQN.of('InvoicesUnit'), {
  entries: { 'velo.shop.InvoicePdf': async () => ({}) },
});

try {
  await catalog.resolve('velo.shop.InvoicePDF');
} catch (e) {
  out('fix', (e as DeveloperError).params['fix']);
}`,
      },
    ],
    nest: 'A module a lazy load imports must be imported by path in the code that loads it; a wrong path fails when that code runs.',
  },
];
