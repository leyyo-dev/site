/**
 * The dependency injection page (`/dependency-injection/`): classes and their
 * dependencies without modules, typed keys and providers, the lifetimes of an instance, cycles and
 * the mistakes the start finds. Each example's code is shown as it is written here and run as it
 * is by `npm run examples:generate di` (`commands/examples.cjs`); its outputs go into
 * `di.generated.json`. The page draws them `natural` (`src/components/natural.ts`): each
 * `out('label', expr);` is shown as `console.log(expr);`. Each example starts from a moment of a
 * Velo developer told in its intro and shows the code where it lives in the app, with its file
 * name; the reasons behind the design (no modules, accessors, typed keys) are told in the summaries.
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
      'A class says it can be injected (`@Injectable`) and names what it needs on its fields (`@Inject(...) accessor`). There are no modules to list it in and no constructor to keep in order: the container finds a class when something asks for it, and a dependency is read when it is first used. Why no modules: JavaScript already has modules, with their `import` and `export`; leyyo does not lay a second access layer over them (a module’s `imports`, `exports` and `providers`, and the `forRoot` ceremony and forgotten `exports` that come with it). What must stay private is kept private by the language: a class that is not exported can not be named. The boundary leyyo draws is the service. Why a field and not a constructor parameter: the language’s standard decorators have no parameter decorators and TypeScript writes no types at run time, so the field names its key, its type and when it is read. A constructor is shorter; in exchange a test can set the field directly (`service.bikes = fake`). The decorators are the TC39 ones of the language, with no `experimentalDecorators`, `emitDecoratorMetadata` or `reflect-metadata`; import `@leyyo/core` before any decorated class, since it loads the `Symbol.metadata` polyfill.',
    examples: [
      {
        id: 'di-basics',
        title: 'A rental quote from the bike and the price list',
        intro:
          'The product owner wants a price on the screen before the rider unlocks the bike. The quote needs the bike and the price list; each is a class of its own, and none of them is listed anywhere.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/rental.service.ts
import { Container, Inject, Injectable } from '@leyyo/core';

@Injectable()
class BikeRepo {
  find(id: string) {
    return { id, model: 'Trail Blazer 29' };
  }
}

@Injectable()
class PriceList {
  hourly(model: string) {
    return model.startsWith('Trail') ? 9 : 6; // mountain bikes cost more
  }
}

@Injectable()
class RentalService {
  @Inject(BikeRepo)
  accessor bikes!: BikeRepo; // read on first use

  @Inject(PriceList)
  accessor prices!: PriceList;

  quote(bikeId: string, hours: number) {
    const bike = this.bikes.find(bikeId);
    return { bike: bike.model, total: this.prices.hourly(bike.model) * hours };
  }
}

const container = new Container({ classes: [BikeRepo, PriceList, RentalService] }); // hide
const rentals = container.get(RentalService); // the controller's accessor does this in the app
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
      'What is not a class (a time zone, a client from a factory) is provided under a typed key (`token<T>(fqn)`), so the type of what is injected is checked. A key is a token or a class, never a bare string: a string key is a `DeveloperError`, because two packages can pick the same string and nothing checks the type behind it, while a token carries a type and an FQN that starts with the namespace of its package. An abstract class can stand for an interface: the class that provides it says so (`provide`), and the rest of the code asks for the abstract one. An interface itself can not be a key, since it does not exist when the code runs. `provide` takes `useValue`, `useFactory` with its `deps`, or `useClass`. This is also how a package takes a value that is code and cannot come from the environment (a function, a client of another package): it exports a typed token (`PRICE_ROUNDING = token<(price: number) => number>(...)`) and the application provides it before the start (`container.provide(PRICE_ROUNDING, { useValue: Math.ceil })`), with no provider and no `forRoot`. Left out, the start is refused naming the token, the accessor that needs it and the line that provides it.',
    examples: [
      {
        id: 'di-keys',
        title: 'Card payments today, a wallet tomorrow',
        intro:
          'Checkout charges a card now, and the product owner already talks about a wallet. Checkout asks for the abstract `PaymentGateway`, so the switch is one class; the opening time comes from a factory that needs the shop’s time zone.',
        kind: 'run',
        logs: false,
        code: `// src/checkout/checkout.ts
import { Container, defineNamespace, Inject, Injectable, token } from '@leyyo/core';

const FQN = defineNamespace('velo.shop'); // in a package: src/leyyo/namespace.ts

const TIME_ZONE = token<string>(FQN.of('TimeZone')); // a typed key with a name, not a string
const OPENING = token<string>(FQN.of('Opening'));

abstract class PaymentGateway { // stands for an interface, which does not exist at run time
  abstract charge(amount: number): string;
}

@Injectable({ provide: PaymentGateway }) // the one class to change for the wallet
class CardGateway extends PaymentGateway {
  charge(amount: number) {
    return \`charged \${amount} EUR by card\`;
  }
}

@Injectable()
class Checkout {
  @Inject(PaymentGateway)
  accessor payments!: PaymentGateway;

  @Inject(OPENING)
  accessor opening!: string;
}

// src/main.ts
const container = new Container({ classes: [CardGateway, Checkout] }); // hide
container.provide(TIME_ZONE, { useValue: 'Europe/Istanbul' });
container.provide(OPENING, {
  useFactory: (zone: string) => \`09:00 \${zone}\`,
  deps: [TIME_ZONE],
});

const checkout = container.get(Checkout); // hide
out('checkout.payments.charge(42)', checkout.payments.charge(42));
out('checkout.opening', checkout.opening);`,
      },
    ],
    nest: "String or symbol tokens with `@Inject('NAME')`: the type at the injection is whatever the parameter says, unchecked against what was provided.",
  },
  {
    id: 'scopes',
    label: 'How long an instance lives',
    summary:
      'An instance is shared by the whole process (`singleton`, the default), made for every use (`transient`), or made once per call (`call`): one per request or message, shared by everything in that call, and ended with it: committed after a success, rolled back after a failure, released after both. A singleton may use a call-scoped one through its accessor; it reads the instance of the current call every time. The call scope does not spread: the singleton stays a singleton and only the call-scoped instance is built per call, so nothing else is rebuilt for each request. A transport runs every request or message as a call; other work runs as one with `callRunner.run`. The order of the endings, and what happens when one of them fails, is on the call context page.',
    examples: [
      {
        id: 'di-scopes',
        title: 'One transaction for a booking, whatever happens',
        intro:
          'Booking a bike writes the rental and marks the bike as rented; both must happen or neither. The transaction lives for the call: the first booking commits, the second one finds no bike, rolls back, and the error still reaches the rider.',
        kind: 'run',
        logs: false,
        code: `// src/db/transaction.ts
import { callRunner, Container, Inject, Injectable, NotFoundError } from '@leyyo/core';

const journal: string[] = []; // what the database saw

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

// src/rentals/rental.service.ts
@Injectable()
class RentalService {
  @Inject(Transaction)
  accessor tx!: Transaction; // both reads in one call: the same transaction

  book(bikeId: string) {
    this.tx.execute(\`insert rental of \${bikeId}\`);
    if (bikeId === 'b-0') throw new NotFoundError(\`No bike \${bikeId}\`);
    this.tx.execute(\`update bike \${bikeId} set status = 'rented'\`);
  }
}

const rentals = new Container({ classes: [Transaction, RentalService] }).get(RentalService); // hide
await callRunner.run('http', () => rentals.book('b-17')); // a request, as the server runs it
try {
  await callRunner.run('http', () => rentals.book('b-0'));
} catch (e) {
  out('(e as NotFoundError).message', (e as NotFoundError).message);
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
      'Two classes that need each other just work: an accessor is read on first use, after both instances exist. Nothing to wrap, no order to keep. Across files, the two imports form a cycle of ES modules, where one class is still `undefined` while the other file loads; `lazyRef(() => Class)` names it only when the accessor is read.',
    examples: [
      {
        id: 'di-cycles',
        title: 'The rental desk bills, and the invoice desk asks how long the ride was',
        intro:
          'Returning a bike asks billing for an invoice, and billing asks the rental desk how many hours it was. Each needs the other, and neither has to know about it.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/rental-desk.ts and src/billing/invoice-desk.ts, together here
import { Container, Inject, Injectable, lazyRef } from '@leyyo/core';

@Injectable()
class RentalDesk {
  @Inject(lazyRef(() => InvoiceDesk))
  accessor invoices!: InvoiceDesk; // InvoiceDesk is defined below
  returnBike(id: string) {
    return this.invoices.bill(id);
  }
  hoursOf(_id: string) {
    return 3;
  }
}

@Injectable()
class InvoiceDesk {
  @Inject(RentalDesk)
  accessor rentals!: RentalDesk;
  bill(id: string) {
    return \`invoice for \${this.rentals.hoursOf(id)} hours\`;
  }
}

const container = new Container({ classes: [RentalDesk, InvoiceDesk] }); // hide
const desk = container.get(RentalDesk); // hide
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
      'An accessor is read on first use, but the start checks every accessor the created instances reach: a key nobody provides fails the start with the `DeveloperError` `leyyo.core.di.no-provider`, naming the class, the accessor and the call that fixes it, not the first request that needs it. The start creates the instances (`init`), then locks the container (`lock`) before the application serves; the lock is where the accessors are checked, and after it nothing new can be provided but the new keys of a unit loaded later.',
    examples: [
      {
        id: 'di-mistakes',
        title: 'The stock service’s address, forgotten in a new deployment',
        intro:
          'A new environment went up without the stock URL. Before, the first rider to open the map got a 500; now the pod does not start, and the message names the class, the field and the fix.',
        kind: 'run',
        logs: false,
        code: `// src/stock/stock.client.ts
import { Container, defineNamespace, type DeveloperError, Inject, Injectable, token } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');
const STOCK_URL = token<string>(FQN.of('StockUrl'));

@Injectable({ eager: true }) // made at the start, not on first use
class StockClient {
  @Inject(STOCK_URL)
  accessor url!: string;
}

// the start, as the lifecycle runs it
const container = new Container({ classes: [StockClient] });
await container.init();
try {
  container.lock();
} catch (e) {
  out('(e as DeveloperError).message', (e as DeveloperError).message);
  out("(e as DeveloperError).params['fix']", (e as DeveloperError).params['fix']);
}`,
      },
    ],
    nest: "Nest checks the constructor parameters at the start too (`Nest can't resolve dependencies of ...`), with the index of the argument and the module to look in.",
  },
  {
    id: 'authors',
    level: 'extend',
    label: 'For package authors: the container of an instance, and the graph',
    summary:
      'A host of a package (a broker, a queue, an HTTP server) takes its handler classes from the container of the application it runs in, not from the whole process: `containerOf(this)` answers the container that created the instance (the global `container` for one made with `new`), so a test application with its own `classes` starts only its own handlers. A key may be a `lazyRef`; `isLazyRef(value)` tells one apart before it is resolved. The container orders its async factories with `stronglyConnected(nodes, edgesOf)` (Tarjan, one pass: groups of nodes that reach each other, dependencies first, each group in the order of `nodes`) and finds the cycle inside a group with `cycleIn(group, edgesOf)` (a path that ends where it starts, `[A, B, A]`). For services where `api` needs `orders`, `orders` needs `stock` and `billing`, and `billing` needs `orders`, `stronglyConnected` answers `[["stock"], ["orders", "billing"], ["api"]]` and `cycleIn(["orders", "billing"], ...)` answers `["orders", "billing", "orders"]`. Factories that need each other cannot be made, so `init` fails with `leyyo.core.di.cycle` and the chain. Its fix depends on what the keys are: in a cycle with a class it says to take the other as a lazy `@Inject` accessor; in a cycle of factories, which have no fields, it says to drop the other key from the deps of one factory and read it with `container.get` when its value is used. A cycle of `inject()` reads at construction (a field initializer or the constructor) that `leyyo extract` recorded for classes with an FQN fails the start with the same `leyyo.core.di.cycle`, before anything is created, also for lazy classes: no instance is made, no bootstrap hook runs and the lifecycle ends in `failed`. Accessors are read on first use, so a cycle of accessors is never one. A package with a graph of its own (units, migrations, steps) uses the same two functions.',
    examples: [
      {
        id: 'di-authors',
        title: 'A broker host that takes its handler from the application',
        intro:
          'Two test applications ran in one process, and the first one’s broker delivered to the second one’s handler. The host asks the container that made it, so each application gets its own handler.',
        kind: 'run',
        logs: false,
        code: `// a broker package: src/broker.host.ts
import { Container, containerOf, Injectable } from '@leyyo/core';

@Injectable()
class OrderPlacedHandler { // the application's handler
  handle(orderId: string) {
    return \`invoice queued for \${orderId}\`;
  }
}

@Injectable()
class BrokerHost {
  deliver(orderId: string) {
    return containerOf(this).get(OrderPlacedHandler).handle(orderId); // the application that made this host
  }
}

const app = new Container({ classes: [OrderPlacedHandler, BrokerHost] }); // hide
const delivered = app.get(BrokerHost).deliver('o-311');
out('delivered', delivered);`,
      },
      {
        id: 'di-authors-cycle',
        title: 'Two factories that need each other',
        intro:
          'A package made its price list from the stock and its stock from the price list. Neither can be made first; the error names the chain, so the key to drop from the deps is plain to see.',
        kind: 'run',
        logs: false,
        code: `// a package's providers
import { Container, defineNamespace, type DeveloperError, token } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

const PRICES = token<string>(FQN.of('Prices'));
const STOCK = token<string>(FQN.of('Stock'));

const container = new Container();
container.provide(PRICES, { useFactory: async (stock: string) => \`prices for \${stock}\`, deps: [STOCK] });
container.provide(STOCK, { useFactory: async (prices: string) => \`stock for \${prices}\`, deps: [PRICES] });

try {
  await container.init();
} catch (e) {
  out('(e as DeveloperError).code', (e as DeveloperError).code);
  out("(e as DeveloperError).params['chain']", (e as DeveloperError).params['chain']);
}`,
      },
    ],
    nest: '`ModuleRef` gives the module of an injected class; a cycle of providers fails with "Nest can\'t resolve dependencies" or an undefined argument, and Nest has no helper for the graph of your own.',
  },
];
