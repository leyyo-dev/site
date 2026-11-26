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
      "Everything a project defines has a fully qualified name in its namespace: `velo.shop.RentalService`, `velo.shop.BikeTakenError`. The namespace is defined once, in `src/namespace.ts` (`export const FQN = defineNamespace('velo.shop')`), and the package names what it defines only from it, never by hand: a class decorator takes the namespace and adds the class name itself (`@Fqn(FQN)`, `@ErrorDef(FQN, { message })`, `@Config(FQN, { prefix })`, `@Settings(FQN)`). `FQN.of('Name')` names everything else the package defines: a class under a name other than its own, and what a function defines by FQN (`registry.define({ fqn: FQN.of('Audited') })`, `defineLiteral(BikeKindItems, FQN.of('BikeKind'))`, `defineUnit(FQN.of('ReportsUnit'), ...)`, `token(FQN.of('Rates'))`); `FQN.sub('billing')` gives a narrower namespace, which a decorator takes the same way. `FQN.of` returns an `FqnName`, a branded string, so an API can ask for a name made from a namespace rather than any text; at run time it is a plain string. Strings stay only for finding what others defined: `findByFqn('velo.shop.billing.InvoiceService')`, a type expression (`List<velo.shop.RentalLine>`), the key of a settings file. The namespace never leaves its package (no module re-exports `FQN`); another package reads an FQN from the class with `getFqn(cls)`. An FQN is what lasts: errors cross services by it, config sections and settings are found by it, texts are keyed by it, a type expression names a class by it, and it survives a rename of the file or the class’s minifying. One FQN, one target: a second one fails at once (`leyyo.core.fqn.duplicated`), and a name that is not dotted identifier segments, such as `Rental Service` or a namespace ending with a dot, is `leyyo.core.fqn.invalid`.",
    examples: [
      {
        id: 'stereotypes-fqn',
        title: 'The namespace of the shop',
        intro:
          'In a package `FQN` comes from `src/namespace.ts`; here it is defined in the script. The decorators add the class names.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, findByFqn, Fqn, getFqn } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');
const BILLING = FQN.sub('billing');

@Fqn(FQN)
class RentalService {}

@Fqn(BILLING)
class InvoiceService {}

out('rental', getFqn(RentalService));
out('invoice', getFqn(InvoiceService));

const found = findByFqn('velo.shop.billing.InvoiceService') as typeof InvoiceService;
out('found', found.name);`,
      },
      {
        id: 'stereotypes-fqn-twice',
        title: 'A class copied under another name',
        intro:
          'The copy keeps the FQN of the original: the second one fails when the class is defined, not when an error crosses a service.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, DeveloperError, Fqn } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

@Fqn(FQN)
class ReturnService {}

try {
  @Fqn(FQN.of('ReturnService'))
  class LegacyReturnService {}
} catch (e) {
  out('error', (e as DeveloperError).code);
}`,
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
        code: `import { Config, ConflictError, defineNamespace, ErrorDef, Field, Injectable, stereotypes } from '@leyyo/core';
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

out('RentalService', stereotypes.of(RentalService));
out('RentalsController', stereotypes.of(RentalsController));
out('DockFullError', stereotypes.of(DockFullError));
out('RentalsConfig', stereotypes.of(RentalsConfig));`,
      },
      {
        id: 'stereotypes-roles-dto',
        title: 'A DTO and its patch',
        intro: 'A plain class with fields becomes a `dto` when its fields are first read.',
        kind: 'run',
        logs: false,
        code: `import { Field, isDto, PartialType, stereotypes } from '@leyyo/core';

class NewRentalDto {
  @Field('leyyo.core.PlainText') bikeId!: string;
}
class RentalPatchDto extends PartialType(NewRentalDto) {}

isDto(RentalPatchDto); // the first read of its fields
out('RentalPatchDto', stereotypes.of(RentalPatchDto));
out('service', stereotypes.info('service').description);`,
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
        title: 'The roles of the process, counted',
        intro:
          'This process has loaded the packages of the page that add roles of their own (entity, http, scheduler, broker, graphql, grpc, websocket, cqrs); a service counts its own.',
        kind: 'run',
        logs: false,
        code: `import { ConflictError, defineNamespace, ErrorDef, stereotypes } from '@leyyo/core';
import '@leyyo/entity'; // hide
import '@leyyo/http'; // hide
import '@leyyo/scheduler'; // hide
import '@leyyo/broker'; // hide
import '@leyyo/graphql'; // hide
import '@leyyo/grpc'; // hide
import '@leyyo/websocket'; // hide
import '@leyyo/cqrs'; // hide

const FQN = defineNamespace('velo.fleet');

@ErrorDef(FQN, { message: 'Bike {{bikeId}} is taken' })
class BikeTakenError extends ConflictError {}

const report = stereotypes.report();
out('services', report['service']);
out('errors', report['error']);

const fleetErrors = stereotypes.list('error').map((entry) => entry.name).filter((name) => name.startsWith('velo.fleet.'));
out('fleetErrors', fleetErrors);
// hide-start
out(
  'every stereotype',
  Object.fromEntries(
    stereotypes.kinds().map((kind) => {
      const info = stereotypes.info(kind);
      return [kind, { description: info.description, suffix: info.suffix, folder: info.folder, hasTexts: info.hasTexts, subs: stereotypes.subsOf(kind) }];
    }),
  ),
);
// hide-end`,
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

out('StockReportJob', stereotypes.of(StockReportJob));
out('jobs', stereotypes.list('shop-job').map((entry) => entry.name));
out('shop-job', stereotypes.info('shop-job'));`,
      },
    ],
    nest: 'A custom decorator with `SetMetadata`; nothing knows it as a kind of class.',
  },
  {
    id: 'fqn-in-code',
    level: 'guru',
    label: 'FQNs without a decorator, and a namespace from the package name',
    summary:
      "`defineNamespace()` without a prefix derives it from the name of the package that calls it (`@velo/rental-api` → `velo.rentalapi`) and checks it against the lock the manifest keeps: a renamed package would change every FQN it gives (an error another service revives, a text key, a stored value), so a derived prefix that left its lock is the developer warning `leyyo.core.namespace.changed`, and the build fails until the old prefix is written or `leyyo build --rename-namespace` confirms the new one. `namespaceTool` is that rule for tools (`derive`, `packageOf`, `lockOf`, `check`); the CLI uses it too. `defineNamespace` returns a `Namespace`: `of`, `sub` and `prefix`. Three lint rules of `@leyyo/cli-eslint` keep the names on the namespace: `leyyo/fqn-short-form` rewrites `FQN.of('OrderService')` on the class `OrderService` to `FQN`, `leyyo/error-def-fqn` moves the FQN of `@ErrorDef` first, and `leyyo/namespace-private` fails a module that re-exports `FQN` or `src/namespace.ts`. A package that names what it makes at run time, not with a decorator (a rule object, a table of handlers, a lazy-loaded `Unit`), calls `setFqn(target, fqn)`: the same FQN again is ignored, another one fails (`leyyo.core.fqn.reassigned`), an FQN another target has fails (`leyyo.core.fqn.duplicated`), and so does an FQN given after someone read the target as nameless (`leyyo.core.fqn.read-before-set`). `isValidFqn` checks a name before it is used: dot-separated segments of letters, digits, `_`, `$` and `-`, none empty and none starting with a digit. `ensureName(fn, prefix)` gives an anonymous class or function a readable name for logs (`Plugin$1`), never an identity; a class with a name keeps it. `derive` joins the scope and the name without the `@` and the dashes (`@velo/rental-api` → `velo.rentalapi`, `rentals` → `rentals`); a package name that gives no valid prefix (`@velo/2-wheels`) is `leyyo.core.fqn.underivable`.",
    examples: [
      {
        id: 'stereotypes-fqn-in-code',
        title: 'Rules made from a table',
        intro: 'The rules come from a table, so no decorator names them.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, getFqn, setFqn } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');
const RULES = FQN.sub('rules');

const rules = {
  Helmet: { check: (rider: { age: number }) => rider.age >= 16 },
  Lock: { check: () => true },
};
for (const [name, rule] of Object.entries(rules)) setFqn(rule, RULES.of(name));

out('helmet', getFqn(rules.Helmet));
out('prefix', RULES.prefix);`,
      },
      {
        id: 'stereotypes-fqn-valid',
        title: 'A rule name from a settings file',
        intro: 'Checked before it is used to find the rule.',
        kind: 'run',
        logs: false,
        code: `import { isValidFqn } from '@leyyo/core';

out('valid', isValidFqn('velo.shop.rules.Helmet'));
out('typo', isValidFqn('velo..shop.rules.Helmet'));`,
      },
      {
        id: 'stereotypes-namespace-derive',
        title: 'The namespace of a package, and a rename',
        intro:
          'What `defineNamespace()` without a prefix derives, and the warning the build gives when the package was renamed after its lock was written.',
        kind: 'run',
        logs: false,
        code: `import { namespaceTool } from '@leyyo/core';

out('derived', namespaceTool.derive('@velo/rental-api'));

const lock = { prefix: 'velo.rentalapi', derivedFrom: '@velo/rental-api' };
const warning = namespaceTool.check('@velo/bike-rentals', 'velo.bikerentals', lock);
out('warning', warning?.message);`,
      },
    ],
    nest: 'Providers are told apart by class reference or by a string token you choose; nothing checks that two tokens differ or that a name stays the same.',
  },
];
