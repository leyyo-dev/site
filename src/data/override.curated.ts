/**
 * The overrider page (`/configuration/overrider/`): replacing a class of a library where the library
 * allows it (`@Overridable`, `@Overrider`), what the start says about it, the mistakes found as the
 * class is defined, and a second copy of a class (`fork`). Each example's code is shown as it is
 * written here and run as it is by `npm run examples:generate override` (`commands/examples.cjs`);
 * its outputs go into `override.generated.json`.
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
      'A library marks what an application may write again: `@Overridable` on a method, a getter, a setter or an `accessor`, or on the class for every public member. The application writes a subclass with `@Overrider(Target)`, and the container, `inject` and the registry give it wherever the target is asked for, inside the library too. Nothing else changes: no module, no provider list, no option of the library.',
    examples: [
      {
        id: 'override-replace',
        title: 'Prices with tax, in the shop package’s own checkout',
        intro:
          '`PriceService` and `Checkout` stand for a package; only `MyPriceService` is the application’s.',
        kind: 'run',
        logs: false,
        code: `import { Container, Inject, Injectable, Overridable, Overrider, overridesOf } from '@leyyo/core';

// the package
@Injectable()
class PriceService {
  @Overridable() hourly(model: string) {
    return model.startsWith('Trail') ? 9 : 6;
  }
  @Overridable() accessor currency = 'EUR';
  round(value: number) {
    return Math.round(value * 100) / 100;
  }
}

@Injectable()
class Checkout {
  @Inject(PriceService) accessor prices!: PriceService;
  quote(model: string, hours: number) {
    return \`\${this.prices.round(this.prices.hourly(model) * hours)} \${this.prices.currency}\`;
  }
}

// the application
@Overrider(PriceService)
class MyPriceService extends PriceService {
  override hourly(model: string) {
    return super.hourly(model) * 1.2;
  }
  override accessor currency = 'EUR incl. VAT';
}

const container = new Container({ classes: [PriceService, Checkout] });
out('the package’s checkout', container.get(Checkout).quote('Trail Blazer', 3));
out('asked for PriceService', container.get(PriceService).constructor.name);
out(
  'overridesOf()',
  overridesOf().map((o) => ({ target: o.target.name, overrider: o.overrider.name, members: o.members })),
);
void MyPriceService;`,
      },
    ],
    nest: 'A provider is replaced in the module that declares it (`{ provide: PriceService, useClass: MyPriceService }`); a module of the package that declares its own `PriceService` keeps the original, unless the package offers a `forRoot` option for it. Nothing says which members a replacement may change.',
  },
  {
    id: 'mistakes',
    principles: ['fail-fast'],
    label: 'What the library did not allow',
    summary:
      'The library’s marks are checked as the overrider is defined: a member without `@Overridable`, a class that does not extend the target and a second overrider of one class are developer errors at once, not a behavior that changes quietly at the next update of the library.',
    examples: [
      {
        id: 'override-mistakes',
        title: 'Three overriders that never load',
        intro: 'Each one fails as its class is defined.',
        kind: 'run',
        logs: false,
        code: `import { DeveloperError, Overridable, Overrider } from '@leyyo/core';

class BookingRules {
  @Overridable() maxHours() {
    return 48;
  }
  deposit() {
    return 50;
  }
}

const codeOf = (define: () => unknown) => {
  try {
    define();
    return 'defined';
  } catch (e) {
    return (e as DeveloperError).code;
  }
};

out('refused', {
  'writes deposit()': codeOf(() => {
    @Overrider(BookingRules)
    class NoDeposit extends BookingRules {
      override deposit() {
        return 0;
      }
    }
    return NoDeposit;
  }),
  'does not extend': codeOf(() => {
    @Overrider(BookingRules)
    class Standalone {
      maxHours() {
        return 72;
      }
    }
    return Standalone;
  }),
  'the first one': codeOf(() => {
    @Overrider(BookingRules)
    class LongRentals extends BookingRules {
      override maxHours() {
        return 72;
      }
    }
    return LongRentals;
  }),
  'a second one': codeOf(() => {
    @Overrider(BookingRules)
    class WeekRentals extends BookingRules {
      override maxHours() {
        return 168;
      }
    }
    return WeekRentals;
  }),
});`,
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
        title: 'A replacement that writes nothing',
        intro:
          'Of the lines the start logs, the two on overrides; `$testCapture` is how a test reads them.',
        kind: 'run',
        logs: false,
        code: `import { Container, Injectable, Lifecycle, logger, Overridable, Overrider, Registry } from '@leyyo/core';

@Injectable()
class StockService {
  @Overridable() reserve(bikeId: string) {
    return \`\${bikeId} reserved\`;
  }
}

@Overrider(StockService)
class MyStockService extends StockService {}

const lines = logger.$testCapture();
const lifecycle = new Lifecycle({
  container: new Container({ classes: [StockService] }),
  registry: new Registry(),
});
await lifecycle.start();
await lifecycle.stop();

const listed = lines.find((l) => l.message === 'overrides')?.fields?.['overrides'] as { target: string }[];
out('info: overrides', listed.filter((o) => o.target === 'StockService'));
const warning = lines.find((l) => l.error?.code === 'leyyo.core.override.empty')?.error;
out('warn: developer warning', { code: warning?.code, message: warning?.message, fix: warning?.params?.['fix'] });
void MyStockService;`,
      },
    ],
    nest: 'Nothing is logged about a replaced provider.',
  },
  {
    id: 'fork',
    label: 'A second copy, beside the first',
    summary:
      'An overrider replaces a class; `fork(Base, fqn)` adds another one beside it: a subclass with its own FQN and its own instance, with the scope and eagerness of the base. Two stores, two clients of one kind, each injected by its own key.',
    examples: [
      {
        id: 'override-fork',
        title: 'The live bikes and the archived ones',
        intro: 'Both are a `BikeStore`; each has its own state.',
        kind: 'run',
        logs: false,
        code: `import { Container, fork, Inject, Injectable } from '@leyyo/core';

@Injectable()
class BikeStore {
  readonly ids: string[] = [];
}

const ArchiveStore = fork(BikeStore, 'velo.shop.ArchiveStore');

@Injectable()
class Retirement {
  @Inject(BikeStore) accessor live!: BikeStore;
  @Inject(ArchiveStore) accessor archive!: BikeStore;
  retire(id: string) {
    this.live.ids.splice(this.live.ids.indexOf(id), 1);
    this.archive.ids.push(id);
  }
}

const container = new Container({ classes: [BikeStore, ArchiveStore, Retirement] });
container.get(BikeStore).ids.push('b-17', 'b-18');
container.get(Retirement).retire('b-17');
out('the stores', {
  live: container.get(BikeStore).ids,
  archive: container.get(ArchiveStore).ids,
  isBikeStore: container.get(ArchiveStore) instanceof BikeStore,
  name: ArchiveStore.name,
});`,
      },
    ],
    nest: 'A second provider with a token of its own and `useClass` or `useFactory`; the class is the same, so its injection needs `@Inject(TOKEN)` with a string or a symbol.',
  },
];
