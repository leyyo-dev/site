/**
 * The decorator utilities page (`/platform/decorator-utilities/`): defining a decorator of your
 * own, tagging and finding what carries it, clearing what a class inherits, and the instance rules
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
        code: `import { DeveloperError, registry } from '@leyyo/core';

const auditedDef = registry.define<{ retainDays: number } | undefined>({
  fqn: 'velo.shop.Audited',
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
    label: 'What a class inherits, and what it drops',
    summary:
      'A subclass inherits the decorators of its parents. `@ClearProto` drops them: all, the ones named, or the ones with a tag; `@IgnoreRules` does the same for one member.',
    examples: [
      {
        id: 'decorators-clear',
        title: 'A test double without the audit of its parent',
        intro: 'The base keeps its decorators; only the subclass is cleared.',
        kind: 'run',
        code: `import { ClearProto, registry } from '@leyyo/core';

const auditedDef = registry.define({ fqn: 'velo.shop.AuditedBase', targets: ['class'], tags: ['audit'] });
const traced = registry.define({ fqn: 'velo.shop.Traced', targets: ['class'] });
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
];
