/**
 * The dependency injection page (`/dependency-injection/`): classes and their
 * dependencies without modules, typed keys and providers, the lifetimes of an instance, cycles and
 * the mistakes the start finds. Each example's code is shown as it is written here and run as it
 * is by `npm run examples:generate di` (`commands/examples.cjs`); its outputs go into
 * `di.generated.json`. The page draws them `natural` (`src/components/natural.ts`): each
 * `out('label', expr);` is shown as `console.log(expr);`, one scenario per example.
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
const rentals = container.get(RentalService);

const quote = rentals.quote('b-17', 3);
out('quote', quote);`,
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
        code: `import { Container, defineNamespace, Inject, Injectable, token } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

const TIME_ZONE = token<string>(FQN.of('TimeZone'));
const OPENING = token<string>(FQN.of('Opening'));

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
out('charge', checkout.payments.charge(42));
out('opening', checkout.opening);`,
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
          'A transport runs every request or message as a call; other work runs as one with `callRunner.run`. Both reads of `this.tx` in one call get the same transaction.',
        kind: 'run',
        code: `import { callRunner, Container, Inject, Injectable } from '@leyyo/core';

const journal: string[] = [];

@Injectable({ scope: 'call' })
class Transaction {
  execute(sql: string) {
    journal.push(sql);
  }
  complete() {
    journal.push('commit');
  }
  fail() {
    journal.push('rollback');
  }
  release() {
    journal.push('release');
  }
}

@Injectable()
class RentalService {
  @Inject(Transaction) accessor tx!: Transaction;

  book(bikeId: string) {
    this.tx.execute(\`insert rental of \${bikeId}\`);
    this.tx.execute(\`update bike \${bikeId} set status = 'rented'\`);
  }
}

const rentals = new Container({ classes: [Transaction, RentalService] }).get(RentalService);
await callRunner.run('http', () => rentals.book('b-17'));

out('journal', journal);`,
      },
      {
        id: 'di-scopes-fail',
        title: 'A call that fails',
        intro: 'The error reaches the caller; the transaction rolls back and is released.',
        kind: 'run',
        code: `import { callRunner, Container, Inject, Injectable, NotFoundError } from '@leyyo/core';

const journal: string[] = [];

@Injectable({ scope: 'call' })
class Transaction {
  execute(sql: string) {
    journal.push(sql);
  }
  complete() {
    journal.push('commit');
  }
  fail() {
    journal.push('rollback');
  }
  release() {
    journal.push('release');
  }
}

@Injectable()
class RentalService {
  @Inject(Transaction) accessor tx!: Transaction;

  book(bikeId: string) {
    this.tx.execute(\`insert rental of \${bikeId}\`);
    throw new NotFoundError(\`No bike \${bikeId}\`);
  }
}

const rentals = new Container({ classes: [Transaction, RentalService] }).get(RentalService);
try {
  await callRunner.run('http', () => rentals.book('b-0'));
} catch (e) {
  out('error', (e as NotFoundError).message);
}

out('journal', journal);`,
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
const desk = container.get(RentalDesk);

const invoice = desk.returnBike('r-1042');
out('invoice', invoice);`,
      },
    ],
    nest: '`forwardRef(() => Class)` on both sides of a constructor cycle, and on the modules when the cycle crosses them.',
  },
  {
    id: 'mistakes',
    principles: ['fail-fast'],
    label: 'A missing provider stops the start',
    summary:
      'An accessor is read on first use, but the start checks every accessor the created instances reach: a key nobody provides fails the start with the `DeveloperError` `leyyo.core.di.no-provider`, naming the class, the accessor and the call that fixes it, not the first request that needs it.',
    examples: [
      {
        id: 'di-mistakes',
        title: 'A key that no one provides',
        intro:
          'The start creates the instances (`init`), then locks the container (`lock`) before the application serves; the lock checks the accessors.',
        kind: 'run',
        code: `import { Container, defineNamespace, DeveloperError, Inject, Injectable, token } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

const STOCK_URL = token<string>(FQN.of('StockUrl'));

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
  out('message', error.message);
  out('fix', error.params['fix']);
}`,
      },
    ],
    nest: "Nest checks the constructor parameters at the start too (`Nest can't resolve dependencies of ...`), with the index of the argument and the module to look in.",
  },
  {
    id: 'authors',
    level: 'guru',
    label: 'For package authors: the container of an instance, and the graph',
    summary:
      'A host of a package (a broker, a queue, an HTTP server) takes its handler classes from the container of the application it runs in, not from the whole process: `containerOf(this)` answers the container that created the instance (the global `container` for one made with `new`), so a test application with its own `classes` starts only its own handlers. A key may be a `lazyRef`; `isLazyRef(value)` tells one apart before it is resolved. The container orders its async factories with `stronglyConnected(nodes, edgesOf)` (Tarjan, one pass: groups of nodes that reach each other, dependencies first, each group in the order of `nodes`) and finds the cycle inside a group with `cycleIn(group, edgesOf)` (a path that ends where it starts, `[A, B, A]`): factories that need each other cannot be made, so `init` fails with `leyyo.core.di.cycle` and the chain. Its fix depends on what the keys are: in a cycle with a class it says to take the other as a lazy `@Inject` accessor; in a cycle of factories, which have no fields, it says to drop the other key from the deps of one factory and read it with `container.get` when its value is used. Accessors are read on first use, so a cycle of accessors is never one. A package with a graph of its own (units, migrations, steps) uses the same two functions.',
    examples: [
      {
        id: 'di-authors',
        title: 'A host that takes its handler from the application',
        intro:
          'The host asks the container that made it, so two applications in one process (two tests) each get their own handler.',
        kind: 'run',
        logs: false,
        code: `import { Container, containerOf, Injectable } from '@leyyo/core';

@Injectable()
class OrderPlacedHandler {
  handle(orderId: string) {
    return \`invoice queued for \${orderId}\`;
  }
}

@Injectable()
class BrokerHost {
  deliver(orderId: string) {
    return containerOf(this).get(OrderPlacedHandler).handle(orderId);
  }
}

const app = new Container({ classes: [OrderPlacedHandler, BrokerHost] });
const delivered = app.get(BrokerHost).deliver('o-311');
out('delivered', delivered);`,
      },
      {
        id: 'di-authors-cycle',
        title: 'Two factories that need each other',
        intro: 'The error names the chain, so the key to drop from the deps is plain to see.',
        kind: 'run',
        logs: false,
        code: `import { Container, defineNamespace, DeveloperError, token } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

const PRICES = token<string>(FQN.of('Prices'));
const STOCK = token<string>(FQN.of('Stock'));

const container = new Container();
container.provide(PRICES, { useFactory: async (stock: string) => \`prices for \${stock}\`, deps: [STOCK] });
container.provide(STOCK, { useFactory: async (prices: string) => \`stock for \${prices}\`, deps: [PRICES] });

try {
  await container.init();
} catch (e) {
  out('error', (e as DeveloperError).code);
  out('chain', (e as DeveloperError).params['chain']);
}`,
      },
      {
        id: 'di-authors-graph',
        title: 'The order of the services of a release',
        intro: 'Edges point from a node to what it needs.',
        kind: 'run',
        logs: false,
        code: `import { cycleIn, stronglyConnected } from '@leyyo/core';

const needs: Record<string, string[]> = {
  api: ['orders'],
  orders: ['stock', 'billing'],
  billing: ['orders'],
  stock: [],
};

const groups = stronglyConnected(Object.keys(needs), (service) => needs[service]);
out('groups', groups);

const cycle = cycleIn(['orders', 'billing'], (service) => needs[service]);
out('cycle', cycle);`,
      },
    ],
    nest: '`ModuleRef` gives the module of an injected class; a cycle of providers fails with "Nest can\'t resolve dependencies" or an undefined argument, and Nest has no helper for the graph of your own.',
  },
];
