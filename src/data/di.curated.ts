/**
 * The dependency injection page (`/platform/dependency-injection/`): classes and their
 * dependencies without modules, typed keys and providers, the lifetimes of an instance, cycles and
 * the mistakes the start finds. Each example's code is shown as it is written here and run as it
 * is by `npm run examples:generate di` (`commands/examples.cjs`); its outputs go into
 * `di.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const DI_SECTIONS: readonly PiiSink[] = [
  {
    id: 'basics',
    principles: ['inversion-of-control', 'solid-d'],
    label: 'A class and what it needs',
    summary:
      'A class says it can be injected (`@Injectable`) and names what it needs on its fields (`@Inject(...) accessor`). There are no modules to list it in and no constructor to keep in order: the container finds a class when something asks for it, and a dependency is read when it is first used.',
    examples: [
      {
        id: 'di-basics',
        title: 'Three classes, no module',
        intro:
          'TC39 decorators of the language, no `emitDecoratorMetadata` and no `reflect-metadata`.',
        kind: 'run',
        code: `import { Container, Inject, Injectable } from '@leyyo/core';

@Injectable()
class BikeRepo {
  find(id: string) {
    return { id, model: 'Trail Blazer 29' };
  }
}

@Injectable()
class PriceList {
  hourly(model: string) {
    return model.startsWith('Trail') ? 9 : 6;
  }
}

@Injectable()
class RentalService {
  @Inject(BikeRepo) accessor bikes!: BikeRepo;
  @Inject(PriceList) accessor prices!: PriceList;

  quote(bikeId: string, hours: number) {
    const bike = this.bikes.find(bikeId);
    return { bike: bike.model, total: this.prices.hourly(bike.model) * hours };
  }
}

const container = new Container({ classes: [BikeRepo, PriceList, RentalService] });
out('a quote', container.get(RentalService).quote('b-17', 3));`,
      },
    ],
    nest: 'Every class goes into the `providers` of a module, the module that uses it imports the module that exports it, and constructor parameters are resolved by `emitDecoratorMetadata`.',
  },
  {
    id: 'keys',
    principles: ['solid-d'],
    label: 'Typed keys and providers',
    summary:
      'What is not a class (a time zone, a client from a factory) is provided under a typed key (`token<T>`), so the type of what is injected is checked. An abstract class can stand for an interface: the class that provides it says so, and the rest of the code asks for the abstract one.',
    examples: [
      {
        id: 'di-keys',
        title: 'A value, a factory and an abstract class',
        intro: '`provide` takes `useValue`, `useFactory` with its `deps`, or `useClass`.',
        kind: 'run',
        code: `import { Container, Inject, Injectable, token } from '@leyyo/core';

const TIME_ZONE = token<string>('velo.shop.TimeZone');
const OPENING = token<string>('velo.shop.Opening');

abstract class PaymentGateway {
  abstract charge(amount: number): string;
}

@Injectable({ provide: PaymentGateway })
class CardGateway extends PaymentGateway {
  charge(amount: number) {
    return \`charged \${amount} EUR by card\`;
  }
}

@Injectable()
class Checkout {
  @Inject(PaymentGateway) accessor payments!: PaymentGateway;
  @Inject(OPENING) accessor opening!: string;
}

const container = new Container({ classes: [CardGateway, Checkout] });
container.provide(TIME_ZONE, { useValue: 'Europe/Istanbul' });
container.provide(OPENING, {
  useFactory: (zone: string) => \`09:00 \${zone}\`,
  deps: [TIME_ZONE],
});
const checkout = container.get(Checkout);
out('injected', { payment: checkout.payments.charge(42), opening: checkout.opening });`,
      },
    ],
    nest: "String or symbol tokens with `@Inject('NAME')`: the type at the injection is whatever the parameter says, unchecked against what was provided.",
  },
  {
    id: 'scopes',
    label: 'How long an instance lives',
    summary:
      'An instance is shared by the whole process (`singleton`, the default), made for every use (`transient`), or made once per call (`call`): one per request or message, shared by everything in that call, and ended with it: committed after a success, rolled back after a failure, released after both. A singleton may use a call-scoped one through its accessor; it reads the instance of the current call every time.',
    examples: [
      {
        id: 'di-scopes',
        title: 'A transaction per call',
        intro:
          'A call-scoped class has the ends of a call: `complete` after a success, `fail` after a failure, `release` after both. A transport runs every request or message as a call; other work runs as one with `callRunner.run`.',
        kind: 'run',
        code: `import { callRunner, Container, Inject, Injectable, NotFoundError } from '@leyyo/core';

const steps: string[] = [];
let opened = 0;

@Injectable({ scope: 'call' })
class Transaction {
  readonly id = ++opened;
  complete() {
    steps.push(\`#\${this.id} commit\`);
  }
  fail() {
    steps.push(\`#\${this.id} rollback\`);
  }
  release() {
    steps.push(\`#\${this.id} release\`);
  }
}

@Injectable()
class RentalService {
  @Inject(Transaction) accessor tx!: Transaction;

  book(bikeId: string) {
    steps.push(\`#\${this.tx.id} book \${bikeId}\`);
    if (bikeId === 'b-0') {
      throw new NotFoundError('No bike b-0');
    }
    steps.push(\`#\${this.tx.id} again the same transaction\`);
  }
}

const container = new Container({ classes: [Transaction, RentalService] });
const rentals = container.get(RentalService);
await callRunner.run('http', () => rentals.book('b-17'));
await callRunner.run('http', () => rentals.book('b-0')).catch(() => undefined);
out('two calls', steps);`,
      },
    ],
    nest: '`Scope.REQUEST` makes the class and every class that depends on it request-scoped: the whole chain is built again for each request.',
  },
  {
    id: 'cycles',
    label: 'Cycles',
    summary:
      'Two classes that need each other just work: an accessor is read on first use, after both instances exist. Nothing to wrap, no order to keep.',
    examples: [
      {
        id: 'di-cycles',
        title: 'A rental and its invoice, each asking for the other',
        intro: 'Within one file; across files `lazyRef(() => Class)` breaks a cycle of imports.',
        kind: 'run',
        code: `import { Container, Inject, Injectable, lazyRef } from '@leyyo/core';

@Injectable()
class RentalDesk {
  @Inject(lazyRef(() => InvoiceDesk)) accessor invoices!: InvoiceDesk;
  returnBike(id: string) {
    return this.invoices.bill(id);
  }
  hoursOf(_id: string) {
    return 3;
  }
}

@Injectable()
class InvoiceDesk {
  @Inject(RentalDesk) accessor rentals!: RentalDesk;
  bill(id: string) {
    return \`invoice for \${this.rentals.hoursOf(id)} hours\`;
  }
}

const container = new Container({ classes: [RentalDesk, InvoiceDesk] });
out('returned', container.get(RentalDesk).returnBike('r-1042'));`,
      },
    ],
    nest: '`forwardRef(() => Class)` on both sides of a constructor cycle, and on the modules when the cycle crosses them.',
  },
  {
    id: 'mistakes',
    principles: ['fail-fast'],
    label: 'A missing provider stops the start',
    summary:
      'An accessor is read on first use, but the start checks every accessor the created instances reach: a key nobody provides fails the start, naming the class, the accessor and the call that fixes it, not the first request that needs it.',
    examples: [
      {
        id: 'di-mistakes',
        title: 'A key that no one provides',
        intro:
          'The start creates the instances (`init`), then locks the container (`lock`) before the application serves; the lock checks the accessors.',
        kind: 'run',
        code: `import { Container, DeveloperError, Inject, Injectable, token } from '@leyyo/core';

const STOCK_URL = token<string>('velo.shop.StockUrl');

@Injectable({ eager: true })
class StockClient {
  @Inject(STOCK_URL) accessor url!: string;
}

const container = new Container({ classes: [StockClient] });
await container.init();
try {
  container.lock();
} catch (e) {
  const error = e as DeveloperError;
  out('the start fails', {
    code: error.code,
    message: error.message,
    fix: error.params['fix'],
  });
}`,
      },
    ],
    nest: "Nest checks the constructor parameters at the start too (`Nest can't resolve dependencies of ...`), with the index of the argument and the module to look in.",
  },
];
