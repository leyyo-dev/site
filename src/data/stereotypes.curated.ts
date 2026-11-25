/**
 * The stereotypes and FQNs page (`/stereotypes/`), in four parts: the namespace of a project and the
 * FQNs it gives, the role (stereotype) every class and definition gets from what defines it, and
 * the manifest the build writes from both, which the catalogs of this site read. Each example's
 * code is shown as it is written here and run as it is by
 * `npm run examples:generate stereotypes` (`commands/examples.cjs`); its outputs go into
 * `stereotypes.generated.json`. The manifest is quoted from the build of `@leyyo/caller-geo`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const STEREOTYPES_SECTIONS: readonly PiiSink[] = [
  {
    id: 'fqn',
    principles: ['ubiquitous-language'],
    level: 'beginner',
    label: 'Namespaces and FQNs',
    summary:
      "Everything a project defines has a fully qualified name in its namespace: `velo.shop.RentalService`, `velo.shop.BikeTakenError`. The namespace is defined once, in `src/namespace.ts` (`export const FQN = defineNamespace('velo.shop')`), and the package names what it defines only from it, never by hand: a class decorator takes the namespace and adds the class name itself (`@Fqn(FQN)`, `@ErrorDef(FQN, { message })`, `@Config(FQN, { prefix })`, `@Settings(FQN)`). `FQN.of('Name')` names everything else the package defines: a class under a name other than its own, and what a function defines by FQN (`registry.define({ fqn: FQN.of('Audited') })`, `defineLiteral(BikeKindItems, FQN.of('BikeKind'))`, `defineUnit(FQN.of('ReportsUnit'), ...)`, `token(FQN.of('Rates'))`); `FQN.sub('billing')` gives a narrower namespace, which a decorator takes the same way. `FQN.of` returns an `FqnName`, a branded string, so an API can ask for a name made from a namespace rather than any text; at run time it is a plain string. Strings stay only for finding what others defined: `findByFqn('velo.shop.billing.InvoiceService')`, a type expression (`List<velo.shop.RentalLine>`), the key of a settings file. The namespace never leaves its package (no module re-exports `FQN`); another package reads an FQN from the class with `getFqn(cls)`. An FQN is what lasts: errors cross services by it, config sections and settings are found by it, texts are keyed by it, a type expression names a class by it, and it survives a rename of the file or the class’s minifying. One FQN, one target: a second one fails at once.",
    examples: [
      {
        id: 'stereotypes-fqn',
        title: 'The namespace of the shop',
        intro:
          "In a package `FQN` comes from `src/namespace.ts`; here it is defined in the script. The decorators add the class names; `FQN.of('RentalService')` on another class makes a clash on purpose; `findByFqn` finds what has one by its string.",
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, DeveloperError, findByFqn, Fqn, getFqn } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');
const BILLING = FQN.sub('billing');

@Fqn(FQN)
class RentalService {}

@Fqn(BILLING)
class InvoiceService {}

out('the names', {
  rental: getFqn(RentalService),
  invoice: getFqn(InvoiceService),
  found: (findByFqn('velo.shop.billing.InvoiceService') as { name: string } | undefined)?.name,
});
const codeOf = (make: () => unknown) => {
  try {
    make();
    return 'fine';
  } catch (e) {
    return (e as DeveloperError).code;
  }
};
out('mistakes', {
  'the same FQN twice': codeOf(() => {
    @Fqn(FQN.of('RentalService'))
    class OtherRentalService {}
    return OtherRentalService;
  }),
  'a name with a space': codeOf(() => FQN.of('Rental Service')),
  'a namespace ending with a dot': codeOf(() => defineNamespace('velo.shop.')),
});`,
      },
    ],
    nest: 'A class is known by its name and its import path; two classes of one name in two modules are told apart only by the module they are provided in.',
  },
  {
    id: 'roles',
    principles: ['ubiquitous-language'],
    level: 'beginner',
    label: 'Every class has a role',
    summary:
      'What defines a class gives it its stereotype: `@Injectable` a `service`, `@Controller` a `controller`, `@ErrorDef` an `error`, `@Config` a `config` (not a `dto`, although it has fields), a mapped type a `dto` of the sub-kind `partial`, `pick`, ...; a plain class with fields becomes a `dto` when its fields are first read. A class has one role; two that clash fail at the start. The roles are what the start counts, what the editor plugin and the CLI read, and what the catalogs of this site list.',
    examples: [
      {
        id: 'stereotypes-roles',
        title: 'Classes of the shop and their roles',
        intro: '`stereotypes.of` answers the role of one target.',
        kind: 'run',
        logs: false,
        code: `import { Config, ConflictError, defineNamespace, ErrorDef, Field, Injectable, isDto, PartialType, stereotypes } from '@leyyo/core';
import { Controller } from '@leyyo/server';
import { Public } from '@leyyo/security';

const FQN = defineNamespace('velo.shop');

@Injectable()
class RentalService {}

@Controller({ path: '/rentals' })
@Public()
class RentalsController {}

@ErrorDef(FQN, { message: 'Dock {{dockId}} is full' })
class DockFullError extends ConflictError {}

@Config(FQN, { prefix: 'RENTALS' })
class RentalsConfig {
  @Field('leyyo.core.Integer') maxHours = 48;
}

class NewRentalDto {
  @Field('leyyo.core.PlainText') bikeId!: string;
}
class RentalPatchDto extends PartialType(NewRentalDto) {}

const roleOf = (target: object) => {
  const entry = stereotypes.of(target);
  return entry === undefined ? 'none' : [entry.kind, entry.sub].filter(Boolean).join(':');
};
out('roles', {
  RentalService: roleOf(RentalService),
  RentalsController: roleOf(RentalsController),
  DockFullError: roleOf(DockFullError),
  RentalsConfig: roleOf(RentalsConfig),
  'NewRentalDto, not used yet': roleOf(NewRentalDto),
});
isDto(NewRentalDto); // the first read of their fields
isDto(RentalPatchDto);
out('the DTOs, once read', { NewRentalDto: roleOf(NewRentalDto), RentalPatchDto: roleOf(RentalPatchDto) });
out('what a service is', stereotypes.info('service').description);`,
      },
    ],
    nest: 'A class is a provider, a controller or a module by where it is listed; an exception, a DTO or a config has no role the framework knows.',
  },
  {
    id: 'manifest',
    level: 'expert',
    label: 'The manifest of a package',
    summary:
      'The build writes `dist/leyyo.manifest.json` beside the code of every package: each definition with its stereotype, FQN, file and line, and what its kind needs (a validator its message, a literal its values, an error its status and params, a config its keys). Nothing reads the source again: the CLI, the editor plugin, the hub and the catalogs of this site read the manifests. A definition that is not exported is listed too, marked so.',
    examples: [
      {
        id: 'stereotypes-manifest',
        title: 'Two entries of @leyyo/caller-geo',
        intro: 'Written by `leyyo-build manifest`, the last step of `npm run build`.',
        kind: 'code',
        source: 'caller-mono/workspaces/geo/dist/leyyo.manifest.json',
        result:
          'the error, environment and literal catalogs of this site are built from these files',
        code: `{
  "kind": "literal",
  "name": "ExchangeCurrency",
  "fqn": "leyyo.caller.ExchangeCurrency",
  "file": "src/literals.ts",
  "line": 6,
  "isExported": true,
  "values": ["try", "usd", "eur", "inr"]
},
{
  "kind": "validator",
  "name": "IsCountry",
  "fqn": "leyyo.caller.IsCountry",
  "file": "src/rules.ts",
  "line": 8,
  "isExported": true,
  "defVar": "IsCountry",
  "message": "Must be an ISO 3166-1 alpha-2 country code",
  "params": []
}`,
      },
    ],
    nest: 'No manifest: a tool that lists the providers or the routes reads them from a running application (`DiscoveryService`) or from the source.',
  },
  {
    id: 'report',
    level: 'expert',
    label: 'What the process knows of its roles',
    summary:
      'Every stereotype says what it is, which file suffix and folder its definitions take (`error` → `*.error.ts`, `config` → `src/config/`), and whether each one needs English texts. `stereotypes.report()` counts the targets of each role in the process, the line the start writes, so a service that suddenly has a controller fewer, or a hundred errors more, shows it; `stereotypes.list(kind)` gives the targets of one role. The table above is built from the same information.',
    examples: [
      {
        id: 'stereotypes-report',
        title: 'The roles of the shop, counted',
        intro: 'This process has loaded the packages of the page; a service counts its own.',
        kind: 'run',
        logs: false,
        code: `import { stereotypes } from '@leyyo/core';

// The packages that add roles of their own: repositories, remotes, jobs, brokers, resolvers, ...
for (const pkg of ['entity', 'http', 'scheduler', 'broker', 'graphql', 'grpc', 'websocket', 'cqrs']) {
  await import(\`@leyyo/\${pkg}\`);
}

const report = stereotypes.report();
out('a few counts', { service: report['service'], dto: report['dto'], error: report['error'], literal: report['literal'] });
out('the services of the shop', stereotypes.list('service').map((e) => (e.target as { name?: string }).name).filter((n) => n?.startsWith('Rental')));
out(
  'every stereotype',
  Object.fromEntries(
    stereotypes.kinds().map((kind) => {
      const info = stereotypes.info(kind);
      return [kind, { description: info.description, suffix: info.suffix, folder: info.folder, hasTexts: info.hasTexts, subs: stereotypes.subsOf(kind) }];
    }),
  ),
);`,
      },
    ],
    nest: 'Nothing counts them: the modules list their providers and controllers, the rest is not known to the framework.',
  },
  {
    id: 'own-stereotype',
    level: 'guru',
    label: 'A stereotype of your own',
    summary:
      'A package that brings a new kind of class (jobs of a scheduler, handlers of a queue) defines its stereotype: `stereotypes.define(kind, { description, suffix, folder, hasTexts, subs })`, with the kind added to `StereotypeMap` so TypeScript knows it, and gives it to the decorator that defines such a class (`stereotype` of `registry.define`). From then on its classes have that role: the start counts them, the manifest lists them, the CLI and the editor plugin know their files, and the catalogs of the site get a page for them. A kind defined twice with other information fails at once.',
    examples: [
      {
        id: 'stereotypes-own',
        title: 'Jobs, a role of the scheduler',
        intro: 'The decorator gives the role; nothing else marks the class.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, registry, stereotypes } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

declare module '@leyyo/core' {
  interface StereotypeMap {
    'shop-job': true;
  }
}

stereotypes.define('shop-job', {
  description: 'A job that runs on a schedule',
  suffix: 'job',
  folder: 'jobs',
  subs: ['nightly', 'hourly'],
});
const jobDef = registry.define<'nightly' | 'hourly'>({ fqn: FQN.of('ShopJob'), targets: ['class'], stereotype: 'shop-job' });
const ShopJob = jobDef.factory((when: 'nightly' | 'hourly') => jobDef.decorate(when));

@ShopJob('nightly')
class StockReportJob {}
@ShopJob('hourly')
class PriceSyncJob {}

out('their roles', [StockReportJob, PriceSyncJob].map((cls) => ({ name: cls.name, role: stereotypes.of(cls)?.kind })));
out('the jobs of the process', stereotypes.list('shop-job').map((e) => (e.target as { name: string }).name));
out('what the role is', stereotypes.info('shop-job'));`,
      },
    ],
    nest: 'A custom decorator with `SetMetadata`; nothing knows it as a kind of class.',
  },
  {
    id: 'fqn-in-code',
    level: 'guru',
    label: 'FQNs without a decorator, and a namespace from the package name',
    summary:
      "`defineNamespace()` without a prefix derives it from the name of the package that calls it (`@velo/rental-api` → `velo.rentalapi`) and checks it against the lock the manifest keeps: a renamed package would change every FQN it gives (an error another service revives, a text key, a stored value), so a derived prefix that left its lock is the developer warning `leyyo.core.namespace.changed`, and the build fails until the old prefix is written or `leyyo build --rename-namespace` confirms the new one. `namespaceTool` is that rule for tools (`derive`, `packageOf`, `lockOf`, `check`); the CLI uses it too. `defineNamespace` returns a `Namespace`: `of`, `sub` and `prefix`. Three lint rules of `@leyyo/cli-eslint` keep the names on the namespace: `leyyo/fqn-short-form` rewrites `FQN.of('OrderService')` on the class `OrderService` to `FQN`, `leyyo/error-def-fqn` moves the FQN of `@ErrorDef` first, and `leyyo/namespace-private` fails a module that re-exports `FQN` or `src/namespace.ts`. A package that names what it makes at run time, not with a decorator (a rule object, a table of handlers, a lazy-loaded `Unit`), calls `setFqn(target, fqn)`: the same FQN again is ignored, another one fails, and so does an FQN given after someone read the target as nameless. `isValidFqn` checks a name before it is used; `ensureName(fn, prefix)` gives an anonymous class or function a readable name for logs (`Plugin$1`), never an identity.",
    examples: [
      {
        id: 'stereotypes-fqn-in-code',
        title: 'Rules made at run time, and the namespace of a package',
        intro: 'The rules come from a table, so no decorator names them.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, DeveloperError, ensureName, getFqn, isValidFqn, Namespace, namespaceTool, setFqn } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');
const rules = Object.fromEntries(['Helmet', 'Lock'].map((name) => [name, { check: () => true }]));
for (const [name, rule] of Object.entries(rules)) setFqn(rule, FQN.sub('rules').of(name));
setFqn(rules['Helmet']!, 'velo.shop.rules.Helmet'); // the same again: ignored

const codeOf = (run: () => unknown) => {
  try {
    run();
    return 'fine';
  } catch (e) {
    return (e as DeveloperError).code;
  }
};
const late = {};
getFqn(late); // read while it has none
out('setFqn', {
  names: Object.values(rules).map((r) => getFqn(r)),
  'another FQN': codeOf(() => setFqn(rules['Lock']!, 'velo.shop.rules.Chain')),
  'one FQN, two targets': codeOf(() => setFqn({}, 'velo.shop.rules.Lock')),
  'after a read': codeOf(() => setFqn(late, 'velo.shop.Late')),
});
out('isValidFqn', Object.fromEntries(['velo.shop.Bike', 'velo..shop', 'velo.shop.', '2wheels.Bike'].map((n) => [n, isValidFqn(n)])));
out('a Namespace', { isNamespace: FQN instanceof Namespace, prefix: FQN.prefix, sub: String(FQN.sub('billing')) });

const plugin = [class {}][0]!;
out('ensureName', { before: plugin.name, given: ensureName(plugin, 'Plugin').startsWith('Plugin$'), kept: ensureName(class Dock {}) });

out('derived', ['@velo/rental-api', 'rentals'].map((name) => namespaceTool.derive(name)));
out('a name with no namespace', codeOf(() => namespaceTool.derive('@velo/2-wheels')));
out('renamed after the lock', namespaceTool.check('@velo/bike-rentals', 'velo.bikerentals', { prefix: 'velo.rentalapi', derivedFrom: '@velo/rental-api' })?.key);`,
      },
    ],
    nest: 'Providers are told apart by class reference or by a string token you choose; nothing checks that two tokens differ or that a name stays the same.',
  },
];
