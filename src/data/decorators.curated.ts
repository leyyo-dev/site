/**
 * The decorator utilities page (`/decorator-utilities/`), in four parts: defining a
 * decorator of your own, tagging and finding what carries it, clearing what a class inherits, and the instance rules
 * of a class. Each example's code is shown as it is written here and run as it is by
 * `npm run examples:generate decorators` (`commands/examples.cjs`); its outputs go into
 * `decorators.generated.json`. The page draws them `natural` (`src/components/natural.ts`): each
 * `out('label', expr);` is shown as `console.log(expr);`, one scenario per example.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const DECORATOR_SECTIONS: readonly PiiSink[] = [
  {
    id: 'define',
    level: 'beginner',
    label: 'A decorator of your own',
    summary:
      'Every decorator of leyyo, the ones of the packages and yours, is defined the same way: an FQN, where it may be written, its tags, and a check of its options. The registry keeps every use, so the code can ask which classes carry it (`registry.classesBy`) and with which options (`registry.decoratorsOf`), and a wrong option fails as the class is defined, with the error its `validate` throws (`@Audited({ retainDays: 0 })` is `velo.shop.audited.invalid-days` below).',
    examples: [
      {
        id: 'decorators-define',
        title: '@Audited, with a check of its option',
        intro:
          '`registry.define` gives the definition, `factory` the decorator a class writes; nothing else is needed.',
        kind: 'run',
        code: `import { defineNamespace, DeveloperError, registry } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

const auditedDef = registry.define<{ retainDays: number } | undefined>({
  fqn: FQN.of('Audited'),
  targets: ['class'],
  tags: ['audit'],
  validate(options) {
    if (options !== undefined && !(options.retainDays > 0)) {
      throw new DeveloperError('velo.shop.audited.invalid-days', 'retainDays must be positive', {
        retainDays: options.retainDays,
      });
    }
  },
});
const Audited = auditedDef.factory((options?: { retainDays: number }) => auditedDef.decorate(options));

@Audited({ retainDays: 90 })
class RentalService {}

@Audited()
class InvoiceService {}

class PriceService {}

const audited = registry.classesBy(Audited).map((cls) => cls.name);
out('audited', audited);

const carried = registry.decoratorsOf(RentalService).map((d) => ({ fqn: d.def.fqn, options: d.options }));
out('carried', carried);`,
      },
    ],
    nest: '`Reflector.createDecorator()` or `SetMetadata` writes metadata under a key; finding the classes that carry it is `DiscoveryService`, for providers and controllers only, and an option is checked by code of your own when it is read.',
  },
  {
    id: 'clear',
    level: 'expert',
    label: 'What a class inherits, and what it drops',
    summary:
      'A subclass inherits the decorators of its parents. `@ClearProto` drops them: all, the ones named, or the ones with a tag (and is listed itself); `@IgnoreRules` does the same for one member.',
    examples: [
      {
        id: 'decorators-clear',
        title: 'A test double without the audit of its parent',
        intro: 'The base keeps its decorators; only the subclass is cleared.',
        kind: 'run',
        code: `import { ClearProto, defineNamespace, registry } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

const auditedDef = registry.define({ fqn: FQN.of('AuditedBase'), targets: ['class'], tags: ['audit'] });
const traced = registry.define({ fqn: FQN.of('Traced'), targets: ['class'] });
const Audited = auditedDef.factory(() => auditedDef.decorate());
const Traced = traced.factory(() => traced.decorate());

@Audited()
@Traced()
class RentalService {}

class RentalServiceStub extends RentalService {}

@ClearProto({ tags: ['audit'] })
class QuietRentalService extends RentalService {}

out('stub', registry.decoratorsOf(RentalServiceStub).map((d) => d.def.fqn));
out('quiet', registry.decoratorsOf(QuietRentalService).map((d) => d.def.fqn));`,
      },
    ],
    nest: 'Metadata of a parent is read through the prototype; dropping it for one subclass means writing other metadata over it, key by key.',
  },
  {
    id: 'instances',
    level: 'expert',
    label: 'How a class may be created',
    summary:
      'Three rules of a class that TypeScript can not say: `@StaticClass` is never created (it groups static members), `@Singleton` is created once (the class with its one exported instance), `@FinalClass` is never extended. A broken rule is a developer error at once, with the class and the fix: `leyyo.core.class.static` for a `new` of a static class, `leyyo.core.class.singleton` for a second instance, `leyyo.core.class.final` for an instance of a subclass of a final class (the language has no hook when a class extends another, so the subclass is refused when it is created).',
    examples: [
      {
        id: 'decorators-instances',
        title: 'A tool with its one instance',
        intro: 'The module exports `slugTool`; a second `new` elsewhere is refused.',
        kind: 'run',
        code: `import { DeveloperError, FinalClass, Singleton, StaticClass } from '@leyyo/core';

@StaticClass()
class Currencies {
  static readonly base = 'EUR';
}

@Singleton()
class SlugToolImpl {
  create(text: string) {
    return text.toLowerCase().replaceAll(' ', '-');
  }
}
const slugTool = new SlugToolImpl();

@FinalClass()
class Money {
  constructor(readonly amount: number) {}
}

out('base', Currencies.base);
out('slug', slugTool.create('Trail Blazer'));
out('amount', new Money(5).amount);

try {
  new SlugToolImpl();
} catch (e) {
  out('error', (e as DeveloperError).code);
}`,
      },
    ],
    nest: 'No such rules: a class meant to be used once is a provider of the container, and nothing stops a second `new` or a subclass.',
  },
  {
    id: 'rules-of-use',
    level: 'expert',
    label: 'Where a decorator may be written',
    summary:
      "A definition says where its decorator belongs, and a wrong use fails at the start, not when something reads it later: `targets` (a class, a method, a field, an accessor), `repeat: 'once'` (once per target), `requiresClass` (only in a class that carries another decorator, as a route only in a `@Controller`), `contexts` (only in the handlers of these transports) and `conflicts` (never with another one on the same target). A wrong target (`leyyo.core.decorator.invalid-target`) and a second use (`leyyo.core.decorator.repeated`) fail as the class is defined; `requiresClass` (`leyyo.core.decorator.requires-class`) and `conflicts` once every class is known, at the lock stage of the start (`registry.check()`). `alias` gives a decorator another name for a team, narrower but never wider than the original.",
    examples: [
      {
        id: 'decorators-rules-of-use',
        title: '@Nightly, only on a method of a @Job class',
        intro:
          'The price export forgot its `@Job`; the start finds it at the lock stage, before the service serves.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, DeveloperError, registry } from '@leyyo/core';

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
const Midnight = nightlyDef.alias({ fqn: FQN.of('Midnight') }).factory(() => nightlyDef.decorate('00:00'));

@Job()
class StockReport {
  @Nightly('02:00') run() {}
}

@Job()
class Backup {
  @Midnight() run() {}
}

class PriceExport {
  @Nightly() run() {}
}
try {
  registry.link(PriceExport); // hide
  registry.check(); // what the lock stage runs
} catch (e) {
  out('error', (e as DeveloperError).code);
}`,
      },
    ],
    nest: 'A decorator is a function; where it is written, how often and in which class is not checked, unless the decorator checks it itself.',
  },
  {
    id: 'method-interceptors',
    level: 'expert',
    label: 'A decorator that wraps a method',
    principles: ['solid-o'],
    summary:
      "`defineMethodInterceptor({ fqn, around })` defines a decorator that wraps a method of any class, a service of `@Injectable` or any other, the way `defineInterceptor` wraps handlers. `around(call, next)` gets the call (`target`, `cls`, `member`, `args` and the `options` of the decorator on this method) and answers what the call answers: it runs `next()` (the next interceptor, then the method) zero or more times, and `next(args)` passes other arguments on. The packages build theirs on it: `@Retryable` of `@leyyo/util-retry` calls `next()` again after a failure, `@CircuitBreaker` of `@leyyo/util-circuit` may not call it, `@Cacheable` and `@CacheEvict` of `@leyyo/cache-aside` answer from the cache or forget after the method, `@Transactional` of `@leyyo/sql` runs it in a transaction. Several interceptors on one method share one wrapper and run in their written order, the first outermost; `after: [Other]` puts one inside another whatever the order of writing. The chain is planned once per class and method, at its first call; the decorator itself is checked when it is defined. `validate` checks the options as the class is defined (`@Retried({ times: 0 })` below fails with its `velo.shop.retried.invalid-times`); `repeat: 'multiple'` allows it more than once on a method (`@CacheEvict` of two caches).",
    examples: [
      {
        id: 'decorators-method-interceptors',
        title: '@Logged and @Retried on a service',
        intro:
          '`@Logged` is written first but declares `after: [Retried]`, so it runs inside: it logs every try, and passes the bike id on in capitals. The stock service is busy at the first try.',
        kind: 'run',
        code: `import { BaseError, defineMethodInterceptor, defineNamespace, DeveloperError, logger } from '@leyyo/core';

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
        return await next();
      } catch (e) {
        if (attempt >= call.options.times) throw e;
        logger.warn('retrying', { method: \`\${call.cls.name}.\${call.member}\`, attempt });
      }
    }
  },
});
const Retried = retriedDef.factory((options: { times: number }) => retriedDef.decorate(options));

const loggedDef = defineMethodInterceptor({
  fqn: FQN.of('Logged'),
  after: [Retried],
  around: (call, next) => {
    logger.info('calling', { method: call.member, args: call.args });
    return next([String(call.args[0]).toUpperCase()]);
  },
});
const Logged = loggedDef.factory(() => loggedDef.decorate());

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

const answer = await new StockClient().reserve('b-17');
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
    level: 'guru',
    label: 'A decorator that does work, and the registry as a source',
    summary:
      'A decorator may do work of its own besides being recorded: `onDecorate` runs when it is applied (to write a rule, to register a class), and `replace` gives back what stands in place of the decorated member: a method wrapped, an accessor that resolves late. A tool reads the registry instead of the source: `definitions({ category, tags, context })` lists the decorators of a kind, `classesBy` the classes that carry one, `decoratorsOf` what a class carries with its options, and `onApply` hears every use as it happens, so a package can build its own index (the routes of a controller, the jobs of a scheduler) without a scan.',
    examples: [
      {
        id: 'decorators-own-work',
        title: '@Counted: a method counted, and what the registry knows',
        intro:
          '`replace` wraps the method; `onApply` keeps an index of the counted methods. To wrap a method of a service, `defineMethodInterceptor` (above) does this for you.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, registry } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

const calls = new Map<string, number>();
const countedDef = registry.define<string>({
  fqn: FQN.of('Counted'),
  targets: ['method'],
  tags: ['metrics'],
  replace(label, value) {
    const method = value as (...args: unknown[]) => unknown;
    return function (this: unknown, ...args: unknown[]) {
      calls.set(label, (calls.get(label) ?? 0) + 1);
      return method.apply(this, args);
    };
  },
});
const Counted = countedDef.factory((label: string) => countedDef.decorate(label));

const index: string[] = [];
registry.onApply(countedDef, ({ entry }) => index.push(\`\${String(entry.member)} as \${entry.options}\`));

class PriceService {
  @Counted('price.quote') quote(hours: number) {
    return hours * 9;
  }
  @Counted('price.refund') refund() {
    return 0;
  }
}

const prices = new PriceService();
out('quote', prices.quote(3));
out('quote', prices.quote(5));

out('calls', Object.fromEntries(calls));
out('index', index);
out('metrics', registry.definitions({ tags: ['metrics'] }).map((d) => d.fqn));`,
      },
    ],
    nest: 'A method decorator wraps `descriptor.value` by hand; finding every use is a scan with `DiscoveryService` and `MetadataScanner` at start.',
  },
  {
    id: 'authors',
    level: 'guru',
    label: 'For package authors: definitions, categories, order and replaced classes',
    summary:
      '`registry.define` answers a `DecoratorDef`: its fields are the spec as it was given (`fqn`, `targets`, `category`, `tags`, `contexts`, ...), `factory(fn)` links a decorator function to it (so `registry.get(Audited)` finds the definition), `decorate(options)` makes the decorator, `alias({ fqn })` a narrower one whose `root` is the original and for which `isA(original)` holds. A category says what a decorator is for: one of `BUILTIN_CATEGORIES` (`system` is the core’s own and refused; `method-interceptor` belongs to `defineMethodInterceptor`: `registry.define` with that category fails at once with `leyyo.core.method-interceptor.invalid`, so no method is ever wrapped by a decorator that does not know its `around`) or one added with `registry.defineCategory(name)`; an unknown one is `leyyo.core.decorator.unknown-category` as the decorator is defined. A context is one of `BUILTIN_CONTEXTS` (`http`, `graphql`, `ws`, `grpc`, `mqtt`, `event`, `cron`, `cli`, `http-client`, `event-publisher`) or one a transport adds with `registry.defineContext(name)`. Where the core orders things by constraints (middleware, lifecycle hooks, method interceptors), it uses `stableTopologicalSort(items, constraints)`: the given order is kept, a constraint moves an item only where it must, a constraint on a missing item is ignored, and constraints that form a cycle fail with `leyyo.core.order.cycle` naming the source of each (`Order constraints form a cycle: stock → price (velo.Price), price → stock (velo.Stock)`). A decorator that replaces a class (`@FinalClass`, `@Override`) links the old reference to the new one with `linkReplacement(original, replacement)`; `resolveForward` follows the chain to its latest form and `resolveOriginal` back to the first, which is how the registry, the container and the FQN find a class written before its decorator ran.',
    examples: [
      {
        id: 'decorators-authors',
        title: 'A category of reports, and a narrower alias',
        intro: 'A package of reports gives its decorators a category of their own.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, registry } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

registry.defineCategory('velo-report');
const reportDef = registry.define({ fqn: FQN.of('Report'), targets: ['class'], category: 'velo-report' });
const dailyDef = reportDef.alias({ fqn: FQN.of('DailyReport') });

out('category', dailyDef.category);
out('root', dailyDef.root.fqn);
out('isA', dailyDef.isA(reportDef));`,
      },
      {
        id: 'decorators-authors-builtin',
        title: 'The categories and contexts of leyyo',
        intro: 'What a definition may name without defining it first.',
        kind: 'run',
        logs: false,
        code: `import { BUILTIN_CATEGORIES, BUILTIN_CONTEXTS } from '@leyyo/core';

out('categories', BUILTIN_CATEGORIES);
out('contexts', BUILTIN_CONTEXTS);`,
      },
      {
        id: 'decorators-authors-order',
        title: 'Steps of a checkout, one constraint',
        intro: 'Only `stock` moves; the rest keep their order.',
        kind: 'run',
        logs: false,
        code: `import { stableTopologicalSort } from '@leyyo/core';

const steps = ['load', 'price', 'stock', 'answer'];
const ordered = stableTopologicalSort(steps, [{ before: 'stock', after: 'price', source: 'velo.Price' }]);
out('ordered', ordered);`,
      },
      {
        id: 'decorators-authors-replaced',
        title: 'A class replaced by its decorator',
        intro: 'What `@FinalClass` does with the class it wraps.',
        kind: 'run',
        logs: false,
        code: `import { linkReplacement, resolveForward, resolveOriginal } from '@leyyo/core';

class Desk {}
class GuardedDesk extends Desk {}
linkReplacement(Desk, GuardedDesk);

out('forward', resolveForward(Desk).name);
out('original', resolveOriginal(GuardedDesk).name);`,
      },
    ],
    nest: 'Metadata keys are plain strings and symbols with no category or context; ordering interceptors is the order they are listed in, and a replaced class is a provider swapped in a module.',
  },
];
