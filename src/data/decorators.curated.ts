/**
 * The decorator utilities page (`/decorator-utilities/`), in four parts: defining a
 * decorator of your own, tagging and finding what carries it, clearing what a class inherits, and the instance rules
 * of a class. Each example's code is shown as it is written here and run as it is by
 * `npm run examples:generate decorators` (`commands/examples.cjs`); its outputs go into
 * `decorators.generated.json`.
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
      'Every decorator of leyyo, the ones of the packages and yours, is defined the same way: an FQN, where it may be written, its tags, and a check of its options. The registry keeps every use, so the code can ask which classes carry it, and a wrong option fails as the class is defined.',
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

out(
  'classes with @Audited',
  registry.classesBy(Audited).map((cls) => cls.name),
);
out(
  'what RentalService carries',
  registry.decoratorsOf(RentalService).map((d) => ({ fqn: d.def.fqn, options: d.options })),
);
try {
  Audited({ retainDays: 0 });
} catch (e) {
  out('a wrong option', (e as DeveloperError).code);
}
void InvoiceService;
void PriceService;`,
      },
    ],
    nest: '`Reflector.createDecorator()` or `SetMetadata` writes metadata under a key; finding the classes that carry it is `DiscoveryService`, for providers and controllers only, and an option is checked by code of your own when it is read.',
  },
  {
    id: 'clear',
    level: 'expert',
    label: 'What a class inherits, and what it drops',
    summary:
      'A subclass inherits the decorators of its parents. `@ClearProto` drops them: all, the ones named, or the ones with a tag; `@IgnoreRules` does the same for one member.',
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

const fqnsOf = (cls: abstract new (...args: never[]) => unknown) =>
  registry.decoratorsOf(cls).map((d) => d.def.fqn);
out('inherited', fqnsOf(RentalServiceStub));
out('with @ClearProto({ tags: [audit] })', fqnsOf(QuietRentalService));`,
      },
    ],
    nest: 'Metadata of a parent is read through the prototype; dropping it for one subclass means writing other metadata over it, key by key.',
  },
  {
    id: 'instances',
    level: 'expert',
    label: 'How a class may be created',
    summary:
      'Three rules of a class that TypeScript can not say: `@StaticClass` is never created (it groups static members), `@Singleton` is created once (the class with its one exported instance), `@FinalClass` is never extended. A broken rule is a developer error at once, with the class and the fix.',
    examples: [
      {
        id: 'decorators-instances',
        title: 'Three rules, three mistakes',
        intro:
          'The language has no hook when a class extends another: a final class refuses the subclass when it is created.',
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
class Discount extends Money {}

const codeOf = (make: () => unknown): string => {
  try {
    make();
    return 'created';
  } catch (e) {
    return (e as DeveloperError).code;
  }
};
out('allowed', { base: Currencies.base, slug: slugTool.create('Trail Blazer'), money: new Money(5).amount });
out('refused', {
  'new Currencies()': codeOf(() => new Currencies()),
  'new SlugToolImpl() again': codeOf(() => new SlugToolImpl()),
  'new Discount(1)': codeOf(() => new Discount(1)),
});`,
      },
    ],
    nest: 'No such rules: a class meant to be used once is a provider of the container, and nothing stops a second `new` or a subclass.',
  },
  {
    id: 'rules-of-use',
    level: 'expert',
    label: 'Where a decorator may be written',
    summary:
      "A definition says where its decorator belongs, and a wrong use fails at the start, not when something reads it later: `targets` (a class, a method, a field, an accessor), `repeat: 'once'` (once per target), `requiresClass` (only in a class that carries another decorator, as a route only in a `@Controller`), `contexts` (only in the handlers of these transports) and `conflicts` (never with another one on the same target). A wrong target and a second use fail as the class is defined; `requiresClass` and `conflicts` once every class is known, at the lock stage of the start (`registry.check()`). `alias` gives a decorator another name for a team, narrower but never wider than the original.",
    examples: [
      {
        id: 'decorators-rules-of-use',
        title: '@Nightly, only on a method of a @Job class',
        intro: 'Each mistake is a developer error before the service serves.',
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

const codeOf = (define: () => unknown) => {
  try {
    define();
    return 'accepted';
  } catch (e) {
    return (e as DeveloperError).code;
  }
};
out('uses', {
  'on a method of a @Job': codeOf(() => {
    @Job()
    class StockReport {
      @Nightly('02:00') run() {}
    }
    return StockReport;
  }),
  'on a class': codeOf(() => {
    // @ts-expect-error -- a method decorator written on a class
    @Nightly()
    class Wrong {}
    return Wrong;
  }),
  'twice on one method': codeOf(() => {
    @Job()
    class Twice {
      @Nightly('02:00') @Nightly('03:00') run() {}
    }
    return Twice;
  }),
  'the alias, on a method of a @Job': codeOf(() => {
    @Job()
    class Backup {
      @Midnight() run() {}
    }
    return Backup;
  }),
});
registry.check(); // what the lock stage runs: requiresClass is checked once every class is known
out('a method of a class without @Job', codeOf(() => {
  class Orphan {
    @Nightly() run() {}
  }
  registry.link(Orphan);
  registry.check();
}));`,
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
      "`defineMethodInterceptor({ fqn, around })` defines a decorator that wraps a method of any class, a service of `@Injectable` or any other, the way `defineInterceptor` wraps handlers. `around(call, next)` gets the call (`target`, `cls`, `member`, `args` and the `options` of the decorator on this method) and answers what the call answers: it runs `next()` (the next interceptor, then the method) zero or more times, and `next(args)` passes other arguments on. The packages build theirs on it: `@Retryable` of `@leyyo/util-retry` calls `next()` again after a failure, `@CircuitBreaker` of `@leyyo/util-circuit` may not call it, `@Cacheable` and `@CacheEvict` of `@leyyo/cache-aside` answer from the cache or forget after the method, `@Transactional` of `@leyyo/sql` runs it in a transaction. Several interceptors on one method share one wrapper and run in their written order, the first outermost; `after: [Other]` puts one inside another whatever the order of writing. The chain is planned once per class and method, at its first call; the decorator itself is checked when it is defined. `validate` checks the options as the class is defined; `repeat: 'multiple'` allows it more than once on a method (`@CacheEvict` of two caches).",
    examples: [
      {
        id: 'decorators-method-interceptors',
        title: '@Logged and @Retried on a service',
        intro:
          '`@Logged` is written first but declares `after: [Retried]`, so it runs inside: it sees every try.',
        kind: 'run',
        logs: false,
        code: `import { BaseError, defineMethodInterceptor, defineNamespace, DeveloperError } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

const steps: string[] = [];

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
        steps.push(\`retry \${call.cls.name}.\${call.member} after try \${attempt}\`);
      }
    }
  },
});
const Retried = retriedDef.factory((options: { times: number }) => retriedDef.decorate(options));

const loggedDef = defineMethodInterceptor({
  fqn: FQN.of('Logged'),
  after: [Retried],
  around: (call, next) => {
    steps.push(\`call \${call.member}(\${call.args.join(', ')})\`);
    return next([String(call.args[0]).toUpperCase()]);
  },
});
const Logged = loggedDef.factory(() => loggedDef.decorate());

let tries = 0;
class StockClient {
  @Logged()
  @Retried({ times: 3 })
  async reserve(bikeId: string) {
    tries++;
    if (tries < 2) throw new BaseError('Stock service busy');
    return \`reserved \${bikeId}\`;
  }
}

out('the answer', await new StockClient().reserve('b-17'));
out('in order', steps);
try {
  class Wrong {
    @Retried({ times: 0 }) async run() {}
  }
  void Wrong;
} catch (e) {
  out('a wrong option, as the class is defined', (e as DeveloperError).code);
}`,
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
        title: '@Timed: a method measured, and what the registry knows',
        intro:
          '`replace` wraps the method; `onApply` keeps an index of the timed methods. To wrap a method of a service, `defineMethodInterceptor` (above) does this for you.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, registry } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

const timings: string[] = [];
const timedDef = registry.define<string>({
  fqn: FQN.of('Timed'),
  targets: ['method'],
  tags: ['metrics'],
  replace(label, value) {
    const method = value as (...args: unknown[]) => unknown;
    return function (this: unknown, ...args: unknown[]) {
      const started = performance.now();
      try {
        return method.apply(this, args);
      } finally {
        timings.push(\`\${label}: \${performance.now() - started < 50 ? 'measured' : 'slow'}\`);
      }
    };
  },
});
const Timed = timedDef.factory((label: string) => timedDef.decorate(label));
const index: string[] = [];
registry.onApply(timedDef, ({ entry }) => index.push(\`\${String(entry.member)} as \${entry.options}\`));

class PriceService {
  @Timed('price.quote') quote(hours: number) {
    return hours * 9;
  }
  @Timed('price.refund') refund() {
    return 0;
  }
}

out('the method still answers', new PriceService().quote(3));
out('what @Timed measured', timings);
out('what onApply heard', index);
out('every decorator tagged metrics', registry.definitions({ tags: ['metrics'] }).map((d) => d.fqn));`,
      },
    ],
    nest: 'A method decorator wraps `descriptor.value` by hand; finding every use is a scan with `DiscoveryService` and `MetadataScanner` at start.',
  },
  {
    id: 'authors',
    level: 'guru',
    label: 'For package authors: definitions, categories, order and replaced classes',
    summary:
      '`registry.define` answers a `DecoratorDef`: its fields are the spec as it was given (`fqn`, `targets`, `category`, `tags`, `contexts`, ...), `factory(fn)` links a decorator function to it (so `registry.get(Audited)` finds the definition), `decorate(options)` makes the decorator, `alias({ fqn })` a narrower one whose `root` is the original and for which `isA(original)` holds. A category says what a decorator is for: one of `BUILTIN_CATEGORIES` (`system` is the core’s own and refused; `method-interceptor` belongs to `defineMethodInterceptor`: `registry.define` with that category fails at once with `leyyo.core.method-interceptor.invalid`, so no method is ever wrapped by a decorator that does not know its `around`) or one added with `registry.defineCategory(name)`; an unknown one is `leyyo.core.decorator.unknown-category`. A context is one of `BUILTIN_CONTEXTS` (`http`, `graphql`, `ws`, `grpc`, `mqtt`, `event`, `cron`, `cli`, `http-client`, `event-publisher`) or one a transport adds with `registry.defineContext(name)`. Where the core orders things by constraints (middleware, lifecycle hooks, method interceptors), it uses `stableTopologicalSort(items, constraints)`: the given order is kept, a constraint moves an item only where it must, a constraint on a missing item is ignored, and constraints that form a cycle fail with `leyyo.core.order.cycle` naming the source of each. A decorator that replaces a class (`@FinalClass`, `@Override`) links the old reference to the new one with `linkReplacement(original, replacement)`; `resolveForward` follows the chain to its latest form and `resolveOriginal` back to the first, which is how the registry, the container and the FQN find a class written before its decorator ran.',
    examples: [
      {
        id: 'decorators-authors',
        title: 'A definition, an order and a replaced class',
        intro: 'What a package does with the registry, in one place.',
        kind: 'run',
        logs: false,
        code: `import { BUILTIN_CATEGORIES, BUILTIN_CONTEXTS, DecoratorDef, defineNamespace, DeveloperError, linkReplacement, registry, resolveForward, resolveOriginal, stableTopologicalSort } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

registry.defineCategory('velo-report');
const reportDef = registry.define({ fqn: FQN.of('Report'), targets: ['class'], category: 'velo-report' });
const dailyDef = reportDef.alias({ fqn: FQN.of('DailyReport') });
out('a definition', {
  isDef: reportDef instanceof DecoratorDef,
  category: reportDef.category,
  aliasRoot: dailyDef.root.fqn,
  aliasIsA: dailyDef.isA(reportDef),
});
out('built in', { categories: BUILTIN_CATEGORIES.length, contexts: BUILTIN_CONTEXTS.length });
try {
  registry.define({ fqn: FQN.of('Wrong'), targets: ['class'], category: 'velo-unknown' });
} catch (e) {
  out('an unknown category', (e as DeveloperError).code);
}

const steps = ['load', 'price', 'stock', 'answer'];
out('ordered', stableTopologicalSort(steps, [{ before: 'stock', after: 'price', source: 'velo.Price' }]));
try {
  stableTopologicalSort(steps, [
    { before: 'stock', after: 'price', source: 'velo.Price' },
    { before: 'price', after: 'stock', source: 'velo.Stock' },
  ]);
} catch (e) {
  out('a cycle', (e as DeveloperError).message);
}

class Desk {}
class GuardedDesk extends Desk {}
linkReplacement(Desk, GuardedDesk);
out('replaced', {
  forward: resolveForward(Desk).name,
  original: resolveOriginal(GuardedDesk).name,
});`,
      },
    ],
    nest: 'Metadata keys are plain strings and symbols with no category or context; ordering interceptors is the order they are listed in, and a replaced class is a provider swapped in a module.',
  },
];
