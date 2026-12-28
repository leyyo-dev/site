/**
 * The decorator utilities page (`/decorator-utilities/`), in four parts: defining a
 * decorator of your own, tagging and finding what carries it, clearing what a class inherits, and the instance rules
 * of a class. Each example's code is shown as it is written here and run as it is by
 * `npm run examples:generate decorators` (`commands/examples.cjs`); its outputs go into
 * `decorators.generated.json`. The page draws them `natural` (`src/components/natural.ts`): each
 * `out('label', expr);` is shown as `console.log(expr);`. Each example starts from a moment of a
 * Velo developer told in its intro and shows the code where it lives in the app, with its file
 * name; the reasons behind the design are told in the summaries.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const DECORATOR_SECTIONS: readonly PiiSink[] = [
  {
    id: 'define',
    level: 'build',
    label: 'A decorator of your own',
    summary:
      'Every decorator of leyyo, the ones of the packages and yours, is defined the same way: an FQN, where it may be written, its tags, and a check of its options. The registry keeps every use, so the code can ask which classes carry it (`registry.classesBy`) and with which options (`registry.decoratorsOf`), and a wrong option fails as the class is defined, with the error its `validate` throws (`@Audited({ retainDays: 0 })` is `velo.shop.audited.invalid-days` below). Why a definition and not a plain function: a plain decorator knows nothing of where it may go and says nothing when it is misused, so a mistake is ignored until something reads it; a definition is checked in one place, and misuse fails at the start. The FQN is its one name in the registry, in error messages and in the manifest, the same whatever file imports it. Defining it takes two calls: `registry.define` makes the definition, and `factory` links the function a class writes to it, so `registry.get(Audited)` finds the definition from the function. These are the standard decorators of the language (TC39), not TypeScript’s `experimentalDecorators`: no `emitDecoratorMetadata`, no `reflect-metadata`, and nothing a bundler or `tsx` can drop. Their metadata lives on `context.metadata` and in the registry.',
    examples: [
      {
        id: 'decorators-define',
        title: '@Audited, for the services the auditors ask about',
        intro:
          'The auditors asked which services keep an audit trail and for how long, and the answer was a grep. Now the services carry `@Audited`, and the registry answers the question; a retention of zero days is refused as the class is defined.',
        kind: 'run',
        logs: false,
        code: `// src/audit/audited.ts
import { defineNamespace, DeveloperError, registry } from '@leyyo/core';

const FQN = defineNamespace('velo.shop'); // in a package: src/leyyo/namespace.ts

const auditedDef = registry.define<{ retainDays: number } | undefined>({
  fqn: FQN.of('Audited'), // its name in the registry, the errors and the manifest
  targets: ['class'],
  tags: ['audit'],
  validate(options) {
    // runs as each class is defined, not when someone reads it later
    if (options !== undefined && !(options.retainDays > 0)) {
      throw new DeveloperError('velo.shop.audited.invalid-days', 'retainDays must be positive', {
        retainDays: options.retainDays,
      });
    }
  },
});
const Audited = auditedDef.factory((options?: { retainDays: number }) => auditedDef.decorate(options));

// src/rentals/rental.service.ts
@Audited({ retainDays: 90 })
class RentalService {}

// src/billing/invoice.service.ts
@Audited()
class InvoiceService {}

class PriceService {} // not audited

// src/audit/audit-report.ts: the auditors' question
const audited = registry.classesBy(Audited).map((cls) => cls.name);
out('audited', audited);

const rentalAudit = registry.decoratorsOf(RentalService).map((d) => ({ fqn: d.def.fqn, options: d.options }));
out('rentalAudit', rentalAudit);`,
      },
    ],
    nest: '`Reflector.createDecorator()` or `SetMetadata` writes metadata under a key; finding the classes that carry it is `DiscoveryService`, for providers and controllers only, and an option is checked by code of your own when it is read.',
  },
  {
    id: 'clear',
    level: 'scale',
    label: 'What a class inherits, and what it drops',
    summary:
      'A subclass inherits the decorators of its parents. `@ClearProto` drops them: all, the ones named, or the ones with a tag (and is listed itself, so the registry shows that something was dropped on purpose); `@IgnoreRules` does the same for one member. The base keeps its decorators; only the subclass is cleared.',
    examples: [
      {
        id: 'decorators-clear',
        title: 'A stand-in that should not fill the audit log',
        intro:
          'The demo shop runs on a stand-in of the rental service, and its fake rentals filled the real audit log. The stand-in drops the audit decorators by their tag and keeps tracing.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/demo-rental.service.ts
import { ClearProto, defineNamespace, registry } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

// hide-start
const auditedDef = registry.define({ fqn: FQN.of('AuditedBase'), targets: ['class'], tags: ['audit'] });
const traced = registry.define({ fqn: FQN.of('Traced'), targets: ['class'] });
const Audited = auditedDef.factory(() => auditedDef.decorate());
const Traced = traced.factory(() => traced.decorate());
// hide-end
@Audited() // tagged 'audit'
@Traced()
class RentalService {}

class RentalServiceStub extends RentalService {} // inherits both

@ClearProto({ tags: ['audit'] }) // drops the audit, keeps the rest
class DemoRentalService extends RentalService {}

out('stub', registry.decoratorsOf(RentalServiceStub).map((d) => d.def.fqn));
out('demo', registry.decoratorsOf(DemoRentalService).map((d) => d.def.fqn));`,
      },
    ],
    nest: 'Metadata of a parent is read through the prototype; dropping it for one subclass means writing other metadata over it, key by key.',
  },
  {
    id: 'instances',
    level: 'scale',
    label: 'How a class may be created',
    summary:
      'Three rules of a class that TypeScript can not say: `@StaticClass` is never created (it groups static members), `@Singleton` is created once (the class with its one exported instance), `@FinalClass` is never extended. A broken rule is a developer error at once, with the class and the fix: `leyyo.core.class.static` for a `new` of a static class, `leyyo.core.class.singleton` for a second instance, `leyyo.core.class.final` for an instance of a subclass of a final class (the language has no hook when a class extends another, so the subclass is refused when it is created).',
    examples: [
      {
        id: 'decorators-instances',
        title: 'The slug tool that someone made twice',
        intro:
          'A new teammate wrote `new SlugToolImpl()` in a controller, missed the exported `slugTool`, and the two instances drifted apart in their settings. `@Singleton` turns that into an error the first time it runs.',
        kind: 'run',
        logs: false,
        code: `// src/shared/slug-tool.ts
import { type DeveloperError, FinalClass, Singleton, StaticClass } from '@leyyo/core';

@StaticClass() // only static members; a new is a mistake
class Currencies {
  static readonly base = 'EUR';
}

@Singleton() // one instance, the exported one
class SlugToolImpl {
  create(text: string) {
    return text.toLowerCase().replaceAll(' ', '-');
  }
}
const slugTool = new SlugToolImpl();

@FinalClass() // money is never extended
class Money {
  constructor(readonly amount: number) {}
}

out('slugTool.create(...)', slugTool.create('Trail Blazer'));

// src/bikes/bikes.controller.ts, the teammate's line
try {
  new SlugToolImpl();
} catch (e) {
  out('(e as DeveloperError).code', (e as DeveloperError).code);
}`,
      },
    ],
    nest: 'No such rules: a class meant to be used once is a provider of the container, and nothing stops a second `new` or a subclass.',
  },
  {
    id: 'rules-of-use',
    level: 'scale',
    label: 'Where a decorator may be written',
    summary:
      "A definition says where its decorator belongs, and a wrong use fails at the start, not when something reads it later: `targets` (a class, a method, a field, an accessor), `repeat: 'once'` (once per target), `requiresClass` (only in a class that carries another decorator, as a route only in a `@Controller`), `contexts` (only in the handlers of these transports) and `conflicts` (never with another one on the same target). A wrong target (`leyyo.core.decorator.invalid-target`) and a second use (`leyyo.core.decorator.repeated`) fail as the class is defined; two conflicting decorators on the same member of one class (`leyyo.core.decorator.conflict`) fail as the second one is applied, also in a class that carries no class decorator; `requiresClass` (`leyyo.core.decorator.requires-class`) and a conflict that comes from a parent class once every class is known, at the lock stage of the start (`registry.check()`): the decorator of a member runs before the decorator of its class, so whether the class carries the other decorator is known only later. `alias` gives a decorator another name for a team, narrower but never wider than the original.\n\n**Typed by their targets.** Since core 2.0.290 a decorator made by `def.decorate(...)` is typed by the targets of its definition (`UniversalDecorator<'method'>`), so tsc refuses it on another target with the file and the line (TS1238 on a class, TS1240 on a field, TS1241 on a method), before the registry would refuse it at the import; the standard decorators, the validators of `defineValidator` and the pipes of `definePipe` are typed this way, and so are the route decorators and `@Controller` since core 2.0.313 (`@Get` on a class is TS1238). A definition with an option type names its targets too: `registry.define<AuditOptions, 'class' | 'method'>({ targets: ['class', 'method'], ... })`, the form `leyyo generate decorator --option` writes since `@leyyo/cli` 2.0.183; with the option type alone (`define<AuditOptions>`) the decorator compiles on every target and only the import refuses a wrong one. A test that puts a decorator on a wrong target on purpose widens it: `@(Url() as UniversalDecorator)`.",
    examples: [
      {
        id: 'decorators-rules-of-use',
        title: 'A nightly export that never ran',
        intro:
          'The price export carried `@Nightly` for a month and never ran: its class had no `@Job`, so the scheduler never saw it. Now `@Nightly` requires a `@Job` class, and the start says so before the service serves.',
        kind: 'run',
        logs: false,
        code: `// src/jobs/job.decorators.ts
import { defineNamespace, type DeveloperError, registry } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

const jobDef = registry.define({ fqn: FQN.of('Job'), targets: ['class'], repeat: 'once' });
const Job = jobDef.factory(() => jobDef.decorate());
const nightlyDef = registry.define<string | undefined>({
  fqn: FQN.of('Nightly'),
  targets: ['method'],
  repeat: 'once',
  requiresClass: [jobDef], // the definition, not its factory
});
const Nightly = nightlyDef.factory((at?: string) => nightlyDef.decorate(at));
const Midnight = nightlyDef.alias({ fqn: FQN.of('Midnight') }).factory(() => nightlyDef.decorate('00:00')); // the ops team's name

@Job()
class StockReport {
  @Nightly('02:00')
  run() {}
}

@Job()
class Backup {
  @Midnight()
  run() {}
}

// src/prices/price-export.job.ts: the @Job is missing
class PriceExport {
  @Nightly()
  run() {}
}
try {
  registry.link(PriceExport); // hide
  registry.check(); // what the lock stage of the start runs
} catch (e) {
  out('(e as DeveloperError).code', (e as DeveloperError).code);
}`,
      },
    ],
    nest: 'A decorator is a function; where it is written, how often and in which class is not checked, unless the decorator checks it itself.',
  },
  {
    id: 'method-interceptors',
    level: 'scale',
    label: 'A decorator that wraps a method',
    principles: ['solid-o'],
    summary:
      "`defineMethodInterceptor({ fqn, around })` defines a decorator that wraps a method of any class, a service of `@Injectable` or any other, the way `defineInterceptor` wraps handlers. `around(call, next)` gets the call (`target`, `cls`, `member`, `args` and the `options` of the decorator on this method) and answers what the call answers: it runs `next()` (the next interceptor, then the method) zero or more times, and `next(args)` passes other arguments on. The packages build theirs on it: `@Retryable` of `@leyyo/util-retry` calls `next()` again after a failure, `@CircuitBreaker` of `@leyyo/util-circuit` may not call it, `@Cacheable` and `@CacheEvict` of `@leyyo/cache-aside` answer from the cache or forget after the method, `@Transactional` of `@leyyo/sql` runs it in a transaction. Several interceptors on one method share one wrapper and run in their written order, the first outermost; `after: [Other]` puts one inside another whatever the order of writing, so a team that writes them in another order still gets the same behavior. The chain is planned once per class and method, at its first call; the decorator itself is checked when it is defined. Only instance methods: the chain is planned for the class of the instance a call is made on, so on a static method it would never run (a `@Transactional` without a transaction), and an interceptor written on one fails as the class is defined with `leyyo.core.method-interceptor.static`; move the method into an `@Injectable` service. `validate` checks the options as the class is defined (`@Retried({ times: 0 })` would fail with its `velo.shop.retried.invalid-times`); `repeat: 'multiple'` allows it more than once on a method (`@CacheEvict` of two caches).",
    examples: [
      {
        id: 'decorators-method-interceptors',
        title: 'Retry the stock service, and log every try',
        intro:
          'The stock service answers “busy” now and then for a second, and a rider saw “no bike” for a bike standing right there. `@Retried` tries again; `@Logged` is written first but says `after: [Retried]`, so it runs inside and logs every try (and passes the bike id on in capitals, as the stock service wants it).',
        kind: 'run',
        code: `// src/shared/retried.ts
import { BaseError, defineMethodInterceptor, defineNamespace, DeveloperError, logger } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

const retriedDef = defineMethodInterceptor<{ times: number }>({
  fqn: FQN.of('Retried'),
  validate: (options) => {
    if (!(options.times >= 1)) {
      throw new DeveloperError('velo.shop.retried.invalid-times', 'times must be 1 or more', { times: options.times });
    }
  },
  around: async (call, next) => {
    for (let attempt = 1; ; attempt++) {
      try {
        return await next(); // the next interceptor, then the method
      } catch (e) {
        if (attempt >= call.options.times) throw e;
        logger.warn('retrying', { method: \`\${call.cls.name}.\${call.member}\`, attempt });
      }
    }
  },
});
const Retried = retriedDef.factory((options: { times: number }) => retriedDef.decorate(options));

// src/shared/logged.ts
const loggedDef = defineMethodInterceptor({
  fqn: FQN.of('Logged'),
  after: [Retried], // inside @Retried, whatever order they are written in
  around: (call, next) => {
    logger.info('calling', { method: call.member, args: call.args });
    return next([String(call.args[0]).toUpperCase()]); // the stock service wants capitals
  },
});
const Logged = loggedDef.factory(() => loggedDef.decorate());

// src/stock/stock.client.ts
let isBusy = true; // hide
class StockClient {
  @Logged()
  @Retried({ times: 3 })
  async reserve(bikeId: string) {
    // hide-start
    if (isBusy) {
      isBusy = false;
      throw new BaseError('Stock service busy');
    }
    // hide-end
    return \`reserved \${bikeId}\`;
  }
}

const answer = await new StockClient().reserve('b-17'); // busy at the first try
out('answer', answer);`,
      },
      {
        id: 'decorators-retryable-source',
        title: 'How @Retryable is built',
        intro:
          'The whole decorator: the options checked once, every call run through the retry tool.',
        kind: 'code',
        source: 'util-mono/workspaces/retry/src/retryable.ts',
        code: `const retryableDef = defineMethodInterceptor<RetryableOptions>({
  fqn: 'leyyo.util.retry.Retryable',
  validate: (options) => {
    retryTool.check(options);
  },
  around: (call, next) =>
    retryTool.run(
      () => {
        const result = next();
        if (!(result instanceof Promise)) {
          throw new DeveloperError('leyyo.util.retry.not-async', ...);
        }
        return result;
      },
      { ...call.options, isRetryable: (e) => !(e instanceof DeveloperError) && ... },
    ),
});

export const Retryable = retryableDef.factory((options: RetryableOptions) =>
  retryableDef.decorate(options),
);`,
        result:
          '`@Retryable({ times: 3, retryOn: [ServiceUnavailableError] })` on any async method; a developer error is never tried again, and a method that returns no promise fails at its first call.',
      },
    ],
    nest: 'An interceptor (`NestInterceptor`) wraps only the handlers of a controller; wrapping a method of a service means replacing `descriptor.value` in a decorator of your own, with no order between two of them.',
  },
  {
    id: 'own-work',
    level: 'extend',
    label: 'A decorator that does work, and the registry as a source',
    summary:
      'A decorator may do work of its own besides being recorded: `onDecorate` runs when it is applied (to write a rule, to register a class), and `replace` gives back what stands in place of the decorated member: a method wrapped, an accessor that resolves late. To wrap a method of a service, `defineMethodInterceptor` (above) does this for you, with an order between several. A tool reads the registry instead of the source: `definitions({ category, tags, context })` lists the decorators of a kind, `classesBy` the classes that carry one, `decoratorsOf` what a class carries with its options, and `onApply` hears every use as it happens, so a package can build its own index (the routes of a controller, the jobs of a scheduler) without a scan of the classes at the start.',
    examples: [
      {
        id: 'decorators-own-work',
        title: '@Counted, and a metrics page that knows every counter',
        intro:
          'The metrics page listed counters by hand, and a new one was always missing. `@Counted` counts the calls of a method (`replace` wraps it), and `onApply` keeps the list as each class is defined.',
        kind: 'run',
        logs: false,
        code: `// src/metrics/counted.ts
import { defineNamespace, registry } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

const calls = new Map<string, number>();
const countedDef = registry.define<string>({
  fqn: FQN.of('Counted'),
  targets: ['method'],
  tags: ['metrics'],
  replace(label, value) {
    // what stands in place of the method
    const method = value as (...args: unknown[]) => unknown;
    return function (this: unknown, ...args: unknown[]) {
      calls.set(label, (calls.get(label) ?? 0) + 1);
      return method.apply(this, args);
    };
  },
});
const Counted = countedDef.factory((label: string) => countedDef.decorate(label));

const counters: string[] = []; // the metrics page reads this
registry.onApply(countedDef, ({ entry }) => counters.push(\`\${String(entry.member)} as \${entry.options}\`));

// src/prices/price.service.ts
class PriceService {
  @Counted('price.quote')
  quote(hours: number) {
    return hours * 9;
  }

  @Counted('price.refund')
  refund() {
    return 0;
  }
}

const prices = new PriceService();
prices.quote(3);
prices.quote(5);

out('calls', Object.fromEntries(calls));
out('counters', counters);
out('metrics', registry.definitions({ tags: ['metrics'] }).map((d) => d.fqn));`,
      },
    ],
    nest: 'A method decorator wraps `descriptor.value` by hand; finding every use is a scan with `DiscoveryService` and `MetadataScanner` at start.',
  },
  {
    id: 'authors',
    level: 'extend',
    label: 'For package authors: definitions, categories, order and replaced classes',
    summary:
      '`registry.define` answers a `DecoratorDef`: its fields are the spec as it was given (`fqn`, `targets`, `category`, `tags`, `contexts`, ...), `factory(fn)` links a decorator function to it (so `registry.get(Audited)` finds the definition), `decorate(options)` makes the decorator, `alias({ fqn })` a narrower one whose `root` is the original and for which `isA(original)` holds. A category says what a decorator is for: one of `BUILTIN_CATEGORIES` (`system`, `marker`, `di`, `lifecycle`, `host`, `endpoint`, `field`, `pipe`, `validator`, `middleware`, `method-interceptor`, `policy`, `doc`; `system` is the core’s own and refused; `method-interceptor` belongs to `defineMethodInterceptor`: `registry.define` with that category fails at once with `leyyo.core.method-interceptor.invalid`, so no method is ever wrapped by a decorator that does not know its `around`) or one added with `registry.defineCategory(name)`; an unknown one is `leyyo.core.decorator.unknown-category` as the decorator is defined. A context is one of `BUILTIN_CONTEXTS` (`http`, `graphql`, `ws`, `grpc`, `mqtt`, `event`, `cron`, `cli`, `http-client`, `event-publisher`) or one a transport adds with `registry.defineContext(name)`. Where the core orders things by constraints (middleware, lifecycle hooks, method interceptors), it uses `stableTopologicalSort(items, constraints)`: the given order is kept, a constraint moves an item only where it must (so the order can be read from the code, and one new constraint does not reshuffle the rest), a constraint on a missing item is ignored, and constraints that form a cycle fail with `leyyo.core.order.cycle` naming the source of each (`Order constraints form a cycle: stock → price (velo.Price), price → stock (velo.Stock)`). A decorator that replaces a class (`@FinalClass`, `@Override`) links the old reference to the new one with `linkReplacement(original, replacement)`; `resolveForward` follows the chain to its latest form and `resolveOriginal` back to the first, which is how the registry, the container and the FQN find a class written before its decorator ran: after `linkReplacement(Desk, GuardedDesk)`, `resolveForward(Desk)` is `GuardedDesk` and `resolveOriginal(GuardedDesk)` is `Desk`.',
    examples: [
      {
        id: 'decorators-authors',
        title: 'A reports package with a category of its own',
        intro:
          'The reports package wants its decorators listed apart from the core’s, and a `@DailyReport` that is a narrower `@Report`, so code that looks for reports finds both.',
        kind: 'run',
        logs: false,
        code: `// a reports package: src/report.decorators.ts
import { defineNamespace, registry } from '@leyyo/core';

const FQN = defineNamespace('velo.reports');

registry.defineCategory('velo-report');
const reportDef = registry.define({ fqn: FQN.of('Report'), targets: ['class'], category: 'velo-report' });
const dailyDef = reportDef.alias({ fqn: FQN.of('DailyReport') }); // narrower, never wider

out('dailyDef.category', dailyDef.category);
out('dailyDef.root.fqn', dailyDef.root.fqn);
out('dailyDef.isA(reportDef)', dailyDef.isA(reportDef));`,
      },
      {
        id: 'decorators-authors-order',
        title: 'Checkout steps, and the one that must come earlier',
        intro:
          'The stock must be reserved before the price is fixed. One constraint moves `stock`; every other step keeps the order it was written in.',
        kind: 'run',
        logs: false,
        code: `// a pipeline package: the steps of a checkout
import { stableTopologicalSort } from '@leyyo/core';

const steps = ['load', 'price', 'stock', 'answer'];
const ordered = stableTopologicalSort(steps, [{ before: 'stock', after: 'price', source: 'velo.Price' }]);
out('ordered', ordered);`,
      },
    ],
    nest: 'Metadata keys are plain strings and symbols with no category or context; ordering interceptors is the order they are listed in, and a replaced class is a provider swapped in a module.',
  },
];
