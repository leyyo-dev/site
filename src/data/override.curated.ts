/**
 * The overrider page (`/overrider/`): replacing a class of a library where the library
 * allows it (`@Overridable`, `@Overrider`), what the start says about it, the mistakes found as the
 * class is defined, and a second copy of a class (`fork`). Each example's code is shown as it is
 * written here and run as it is by `npm run examples:generate override` (`commands/examples.cjs`);
 * its outputs go into `override.generated.json`. The page draws them `natural`
 * (`src/components/natural.ts`): each `out('label', expr);` is shown as `console.log(expr);`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const OVERRIDE_SECTIONS: readonly PiiSink[] = [
  {
    id: 'replace',
    principles: ['solid-o'],
    label: 'Replacing a class of a library',
    summary:
      'A library marks what an application may write again: `@Overridable` on a method, a getter, a setter or an `accessor`, or on the class for every public member. The application writes a subclass with `@Overrider(Target)`, and the container, `inject` and the registry give it wherever the target is asked for, inside the library too: asked for `PriceService`, the container answers a `VatPriceService`. `overridesOf()` lists every override of the process, with its target, its overrider and the members it writes. Nothing else changes: no module, no provider list, no option of the library. A replaced class is still one class: a host that lists the classes of its decorator (`container.classesBy(def)`, the scheduler’s jobs, the listeners of a broker) sees it once, as the overrider, so a job of a library runs once per trigger, not once per class; the overrider answers the FQN of its target (`getFqn`, `nameOf`), so what is kept under that name (a job’s runs, pauses and triggers) is still found; and the lifecycle hooks of the library class (`@OnShutdown`) run once, on the instance the container builds for the target.',
    examples: [
      {
        id: 'override-replace',
        title: 'Show prices with VAT, also in the checkout you did not write',
        intro:
          'Velo rents its bikes through a shop package it did not write. When Velo opened in a country where prices must be shown with VAT, the package’s checkout kept quoting net prices, and forking the package for one line felt wrong. The package marked its pricing `@Overridable`, so Velo writes its own `PriceService` and the package’s own checkout picks it up. `PriceService` and `Checkout` below stand for the package; only `VatPriceService` is Velo’s.',
        kind: 'run',
        logs: false,
        code: `// node_modules/@acme/shop/price.service.ts
import { Container, Inject, Injectable, Overridable, Overrider, overridesOf } from '@leyyo/core';

@Injectable()
class PriceService {
  @Overridable()
  hourly(model: string) {
    return model.startsWith('Trail') ? 9 : 6;
  }

  @Overridable()
  accessor currency = 'EUR';
  round(value: number) {
    return Math.round(value * 100) / 100;
  }
}

// node_modules/@acme/shop/checkout.ts
@Injectable()
class Checkout {
  @Inject(PriceService)
  accessor prices!: PriceService;
  quote(model: string, hours: number) {
    return \`\${this.prices.round(this.prices.hourly(model) * hours)} \${this.prices.currency}\`;
  }
}

// src/pricing/vat-price.service.ts
// Wherever the shop asks for a PriceService, it now gets this one
@Overrider(PriceService)
class VatPriceService extends PriceService {
  override hourly(model: string) {
    return super.hourly(model) * 1.2; // the shop's net price, plus 20% VAT
  }
  override accessor currency = 'EUR incl. VAT';
}

// src/main.ts
const container = new Container({ classes: [PriceService, Checkout] });
const checkout = container.get(Checkout); // the shop's own checkout, untouched

out('quote', checkout.quote('Trail Blazer', 3)); // 3 hours on a trail bike

// What did we replace in libraries? One list for the whole process
const overrides = overridesOf().map((o) => \`\${o.overrider.name} overrides \${o.target.name}: \${o.members.join(', ')}\`);
out('overrides', overrides);`,
      },
      {
        id: 'override-job',
        title: 'A nightly job of a library, replaced, still runs once a night',
        intro:
          'The station package cleans the abandoned reservations every night at 04:00, and Velo keeps a reservation a little longer for riders with a child seat. Velo replaces the job’s `run`; the scheduler still sees one job, run as Velo’s class, and its history stays under the package’s name, so the runs of last month are still there. The manual provider of the tests stands for croner.',
        kind: 'run',
        logs: false,
        code: `// node_modules/@acme/stations/cleanup.scheduler.ts
import { Overridable, Overrider } from '@leyyo/core';
import { BaseScheduler, Scheduler, scheduler, SchedulerHost } from '@leyyo/scheduler';
import { schedulers } from '@leyyo/scheduler'; // hide
import { ManualSchedulerProvider } from '@leyyo/scheduler/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

@Scheduler({ pattern: '0 4 * * *', description: 'Drops the abandoned reservations' })
class CleanupScheduler extends BaseScheduler<{ dropped: number; by: string }> {
  @Overridable()
  override run(): Promise<{ dropped: number; by: string }> {
    return Promise.resolve({ dropped: 7, by: 'the package' });
  }
}

// src/stations/my-cleanup.scheduler.ts
@Overrider(CleanupScheduler)
class MyCleanupScheduler extends CleanupScheduler {
  override run(): Promise<{ dropped: number; by: string }> {
    return Promise.resolve({ dropped: 5, by: 'Velo' }); // child-seat reservations wait a day longer
  }
}

// src/main.ts lists both, the package's job and Velo's
// hide-start
let timing!: ManualSchedulerProvider;
const app = await testKit.app({
  classes: [SchedulerHost, CleanupScheduler, MyCleanupScheduler],
  setup: () => {
    timing = ManualSchedulerProvider.create().attach();
    schedulers.attachMemory('main', { memory: { reason: 'an example' } });
  },
});
timing.tick('CleanupScheduler', new Date('2026-12-02T04:00:00.000Z'));
await new Promise((resolve) => setTimeout(resolve, 50));
// hide-end
out('scheduler.jobs', scheduler.jobs);
// 04:00 came once
const { items: runs } = await scheduler.history(CleanupScheduler);
out('runs', runs.map((run) => ({ job: run.job, status: run.status, result: run.result })));
await app.stop(); // hide`,
      },
    ],
    nest: 'A provider is replaced in the module that declares it (`{ provide: PriceService, useClass: VatPriceService }`); a module of the package that declares its own `PriceService` keeps the original, unless the package offers a `forRoot` option for it. Nothing says which members a replacement may change.',
  },
  {
    id: 'mistakes',
    principles: ['fail-fast'],
    label: 'What the library did not allow',
    summary:
      'The library’s marks are checked as the overrider is defined: a member without `@Overridable` (`leyyo.core.override.not-overridable`), a class that does not extend the target (`leyyo.core.override.not-extending`) and a second overrider of one class (`leyyo.core.override.twice`) are developer errors at once, not a behavior that changes quietly at the next update of the library.',
    examples: [
      {
        id: 'override-mistakes',
        title: 'Waive the deposit? The library said no, and said it early',
        intro:
          'For a weekend campaign someone wanted rentals without a deposit and reached for an overrider. The booking package lets apps change the maximum rental hours, but it keeps the deposit for itself: it is not `@Overridable`. The overrider fails the moment its class is defined, on the developer’s machine, not on a rider’s booking after the next update of the package.',
        kind: 'run',
        logs: false,
        code: `// node_modules/@acme/booking/booking-rules.ts
import { type DeveloperError, Overridable, Overrider } from '@leyyo/core';

class BookingRules {
  @Overridable()
  maxHours() {
    return 48;
  }
  deposit() {
    return 50;
  }
}

// src/campaigns/no-deposit.rules.ts
try {
  @Overrider(BookingRules)
  class NoDeposit extends BookingRules {
    override deposit() {
      return 0; // the weekend campaign
    }
  }
} catch (e) {
  out('(e as DeveloperError).message', (e as DeveloperError).message); // thrown as the class is defined
}`,
      },
    ],
    nest: 'Any provider can be replaced by any class with the same methods, or none: a wrong replacement fails when a method is called.',
  },
  {
    id: 'start',
    label: 'What the start says',
    summary:
      'The start logs every override once, with the members it writes, so a log tells which classes of a library were replaced. An overrider that writes no member is a warning (`leyyo.core.override.empty`); `@Suppress` on it silences it with a reason.',
    examples: [
      {
        id: 'override-start',
        title: 'An overrider left empty after a refactor',
        intro:
          'Velo once replaced `reserve` of the stock package to hold bikes a little longer. Later the package did that itself, so the method went from Velo’s `MyStockService`, and the empty class stayed behind. At the next start the log said so. Of the lines the start logs, the two on overrides are shown; the capture of the log is hidden.',
        kind: 'run',
        logs: false,
        code: `// node_modules/@acme/stock/stock.service.ts
import { Container, Injectable, Lifecycle, logger, Overridable, Overrider, Registry } from '@leyyo/core';

@Injectable()
class StockService {
  @Overridable()
  reserve(bikeId: string) {
    return \`\${bikeId} reserved\`;
  }
}

// src/stock/my-stock.service.ts
// reserve() used to be here; the package does it now
@Overrider(StockService)
class MyStockService extends StockService {}

// src/main.ts
const lines = logger.$testCapture(); // hide
const lifecycle = new Lifecycle({
  container: new Container({ classes: [StockService] }),
  registry: new Registry(),
});
await lifecycle.start();
// hide-start
await lifecycle.stop();
const listed = lines.find((l) => l.message === 'overrides')?.fields?.['overrides'] as { target: string }[];
out('log (info): overrides', listed.filter((o) => o.target === 'StockService'));
const warning = lines.find((l) => l.error?.code === 'leyyo.core.override.empty')?.error;
out('log (warn): developer warning', { code: warning?.code, message: warning?.message, fix: warning?.params?.['fix'] });
// hide-end`,
      },
    ],
    nest: 'Nothing is logged about a replaced provider.',
  },
  {
    id: 'fork',
    label: 'A second copy, beside the first',
    summary:
      'An overrider replaces a class; `fork(Base, fqn)` adds another one beside it: a subclass of the base (an `instanceof` it) named after the last part of its FQN (`ArchiveStore`), with its own instance, with the scope and eagerness of the base. Two stores, two clients of one kind, each injected by its own key.',
    examples: [
      {
        id: 'override-fork',
        title: 'Keep retired bikes in a store of their own',
        intro:
          'When a bike is retired, Velo keeps it for the insurance records but out of the live fleet. The archive needs exactly what the live store does, so instead of a second class it is a fork of `BikeStore`: also a `BikeStore`, with its own state, injected by its own key.',
        kind: 'run',
        logs: false,
        code: `// src/fleet/bike.store.ts
import { Container, fork, Inject, Injectable } from '@leyyo/core';

@Injectable()
class BikeStore {
  readonly ids: string[] = [];
}

// src/fleet/archive.store.ts
const ArchiveStore = fork(BikeStore, 'velo.shop.ArchiveStore');

// src/fleet/retirement.service.ts
@Injectable()
class Retirement {
  @Inject(BikeStore)
  accessor live!: BikeStore;

  @Inject(ArchiveStore)
  accessor archive!: BikeStore;
  retire(id: string) {
    this.live.ids.splice(this.live.ids.indexOf(id), 1);
    this.archive.ids.push(id);
  }
}

// src/main.ts
const container = new Container({ classes: [BikeStore, ArchiveStore, Retirement] });
const live = container.get(BikeStore);
const archive = container.get(ArchiveStore);
live.ids.push('b-17', 'b-18');

container.get(Retirement).retire('b-17'); // b-17's frame cracked
out('live.ids', live.ids);
out('archive.ids', archive.ids);`,
      },
    ],
    nest: 'A second provider with a token of its own and `useClass` or `useFactory`; the class is the same, so its injection needs `@Inject(TOKEN)` with a string or a symbol.',
  },
];
