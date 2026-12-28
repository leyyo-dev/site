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
    level: 'build',
    label: 'Namespaces and FQNs',
    summary:
      "Everything a project defines has a fully qualified name in its namespace: `velo.shop.RentalService`, `velo.shop.BikeTakenError`. The namespace is defined once, in `src/leyyo/namespace.ts` (`export const FQN = defineNamespace('velo.shop')`), and the package names what it defines only from it, never by hand: a class decorator takes the namespace and adds the class name itself (`@Fqn(FQN)`, `@ErrorDef(FQN, { message })`, `@Config(FQN, { prefix })`, `@Settings(FQN)`). `FQN.of('Name')` names everything else the package defines: a class under a name other than its own, and what a function defines by FQN (`registry.define({ fqn: FQN.of('Audited') })`, `defineLiteral(BikeKindItems, FQN.of('BikeKind'))`, `defineUnit(FQN.of('ReportsUnit'), ...)`, `token(FQN.of('Rates'))`); `FQN.sub('billing')` gives a narrower namespace, which a decorator takes the same way. `FQN.of` returns an `FqnName`, a branded string, so an API can ask for a name made from a namespace rather than any text; at run time it is a plain string. Strings stay only for finding what others defined: `findByFqn('velo.shop.billing.InvoiceService')`, a type expression (`List<velo.shop.RentalLine>`), the key of a settings file. The namespace never leaves its package (no module re-exports `FQN`); another package reads an FQN from the class with `getFqn(cls)`. An FQN is what lasts: errors cross services by it, config sections and settings are found by it, texts are keyed by it, a type expression names a class by it, and it survives a rename of the file or the class’s minifying. One FQN, one target: a second one fails at once (`leyyo.core.fqn.duplicated`), and a name that is not dotted identifier segments, such as `Rental Service` or a namespace ending with a dot, is `leyyo.core.fqn.invalid`.\n\n**URNs.** A record or a type is named across services by a URN: the segments of its FQN joined with `:`, then its parts, with no `urn:` in front. `urnTool.of('velo.shop.Order', 42)` is `velo:shop:Order:42`. A colon is always a break between segments, so a part is percent-encoded: a `:` inside an id is `%3A` (as are `%`, `?`, `#`, spaces and `/`), a `Date` is its timestamp in milliseconds, a boolean `1` or `0`, a `bigint` its digits. `urnTool.partsOf(urn, fqn)` gives the parts of a URN of a known FQN, decoded; `urnTool.parse(urn)` finds the FQN itself, the longest prefix that is a registered FQN. An FQN that is not well formed is `leyyo.core.urn.invalid-fqn`.",
    examples: [
      {
        id: 'stereotypes-fqn',
        title: 'Names that outlive a move to another folder',
        intro:
          'When Velo’s shop moved invoicing into a `billing` folder, the support tool that found classes by file path broke overnight. Now every class carries a name made from the package’s namespace, and the tool looks it up by that. In the package `FQN` lives in `src/leyyo/namespace.ts`; here it sits at the top of the file.',
        kind: 'run',
        logs: false,
        code: `// src/billing/invoice.service.ts
import { defineNamespace, findByFqn, Fqn, getFqn } from '@leyyo/core';

const FQN = defineNamespace('velo.shop'); // src/leyyo/namespace.ts, once per package
const BILLING = FQN.sub('billing');

// The decorators add the class names; nobody types them by hand
@Fqn(FQN)
class RentalService {}

@Fqn(BILLING)
class InvoiceService {}

out('getFqn(RentalService)', getFqn(RentalService));
out('getFqn(InvoiceService)', getFqn(InvoiceService));

// The support tool reads the name from an error report and finds the class by it
const found = findByFqn('velo.shop.billing.InvoiceService') as typeof InvoiceService;
out('found.name', found.name);`,
      },
      {
        id: 'stereotypes-fqn-twice',
        title: 'Catch a copied class on your machine, not in production',
        intro:
          'During the returns refactor someone copied `ReturnService` to keep the old flow around, decorator and all. Two classes answering to one name would mix up the errors other services revive. The copy fails the moment it is defined, not when an error crosses a service.',
        kind: 'run',
        logs: false,
        code: `// src/returns/legacy-return.service.ts
import { defineNamespace, type DeveloperError, Fqn } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

@Fqn(FQN)
class ReturnService {}

try {
  // copied for the old flow, still claiming the original's name
  @Fqn(FQN.of('ReturnService'))
  class LegacyReturnService {}
} catch (e) {
  out('e.code', (e as DeveloperError).code);
}`,
      },
      {
        id: 'stereotypes-urn',
        title: 'One text that names an order in every service',
        intro:
          'A comment, a notification and an audit line each point at "order 42 of the shop". A URN says it in one text, made from the FQN and the id; an id with a colon in it never splits, and the reader gets the FQN and the id back.',
        kind: 'run',
        logs: false,
        code: `// src/orders/order-urn.ts
import { defineNamespace, Fqn, urnTool } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

@Fqn(FQN)
class Order {}

const urn = urnTool.of('velo.shop.Order', 42);
out('urn', urn);

// an id from the marketplace, with a colon of its own
const imported = urnTool.of('velo.shop.Order', 'TR:42');
out('imported', imported);
out('partsOf', urnTool.partsOf(imported, 'velo.shop.Order'));

// the reader knows no FQN: the longest prefix that is a registered one
out('parse', urnTool.parse(urn));`,
      },
    ],
    nest: 'A class is known by its name and its import path; two classes of one name in two modules are told apart only by the module they are provided in.',
  },
  {
    id: 'roles',
    principles: ['ubiquitous-language'],
    level: 'build',
    label: 'Every class has a role',
    summary:
      'What defines a class gives it its stereotype: `@Injectable` a `service`, `@Controller` a `controller`, `@ErrorDef` an `error`, `@Config` a `config` (not a `dto`, although it has fields), a mapped type a `dto` of the sub-kind `partial`, `pick`, ...; a plain class with fields becomes a `dto` when its fields are first read. A class has one role; two that clash fail at the start. The roles are what the start counts, what the editor plugin and the CLI read, and what the catalogs of this site list.',
    examples: [
      {
        id: 'stereotypes-roles',
        title: 'What each class of the rentals module is',
        intro:
          'A new developer at Velo asked why `RentalsConfig` was not listed with the DTOs although it has fields. Each class gets its role from what defines it, and `stereotypes.of` answers it for one target.',
        kind: 'run',
        logs: false,
        code: `// src/leyyo/namespace.ts
import { Config, ConflictError, defineNamespace, ErrorDef, Field, Injectable, stereotypes } from '@leyyo/core';
import { Controller } from '@leyyo/server';
import { Public } from '@leyyo/security';

const FQN = defineNamespace('velo.shop');

// src/rentals/rental.service.ts
@Injectable()
class RentalService {}

// src/rentals/rentals.controller.ts
@Controller({ path: '/rentals' })
@Public()
class RentalsController {}

// src/rentals/dock-full.error.ts
@ErrorDef(FQN, { message: 'Dock {{dockId}} is full' })
class DockFullError extends ConflictError {}

// src/config/rentals.config.ts
@Config(FQN, { prefix: 'RENTALS' })
class RentalsConfig {
  @Field('leyyo.core.Integer')
  maxHours = 48;
}

// What each class is, asked one by one
out('RentalService', stereotypes.of(RentalService));
out('RentalsController', stereotypes.of(RentalsController));
out('DockFullError', stereotypes.of(DockFullError));
out('RentalsConfig', stereotypes.of(RentalsConfig)); // a config, not a dto`,
      },
      {
        id: 'stereotypes-roles-dto',
        title: 'The body of a rental patch is a DTO too',
        intro:
          'Riders can change the bike of a booked rental, so the patch body is every field of a new rental, each optional. Nothing marks it: a plain class with fields becomes a `dto` when its fields are first read, and a mapped type adds its sub-kind.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/rental-patch.dto.ts
import { Field, isDto, PartialType, stereotypes } from '@leyyo/core';

class NewRentalDto {
  @Field('leyyo.core.PlainText')
  bikeId!: string;
}
class RentalPatchDto extends PartialType(NewRentalDto) {}

isDto(RentalPatchDto); // the first read of its fields, as validation does
out('RentalPatchDto', stereotypes.of(RentalPatchDto));
out('service', stereotypes.info('service').description); // every role says what it is`,
      },
    ],
    nest: 'A class is a provider, a controller or a module by where it is listed; an exception, a DTO or a config has no role the framework knows.',
  },
  {
    id: 'manifest',
    level: 'scale',
    label: 'The manifest of a package',
    summary:
      'The build writes `dist/leyyo.manifest.json` beside the code of every package: each definition with its stereotype, FQN, file and line, and what its kind needs (a validator its message, a literal its values, an error its status and params, a config its keys). Nothing reads the source again: the CLI, the editor plugin, the hub and the catalogs of this site read the manifests. A definition that is not exported is listed too, marked so.',
    examples: [
      {
        id: 'stereotypes-manifest',
        title: 'What the catalogs read about @leyyo/caller-geo',
        intro:
          'Two entries of the package’s manifest, written by `leyyo-build manifest`, the last step of `npm run build`. Nobody reads the source again: the tools read this.',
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
    level: 'scale',
    label: 'What the process knows of its roles',
    summary:
      'Every stereotype says what it is, which file suffix and folder its definitions take (`error` → `*.error.ts`, `config` → `src/config/`), and whether each one needs English texts. `stereotypes.report()` counts the targets of each role in the process, the line the start writes, so a service that suddenly has a controller fewer, or a hundred errors more, shows it; `stereotypes.list(kind)` gives the targets of one role. The table above is built from the same information.',
    examples: [
      {
        id: 'stereotypes-report',
        title: 'Notice when a service suddenly has a hundred errors more',
        intro:
          'The fleet service writes a count of its roles when it starts, and the team compares it after each upgrade: a controller fewer or a hundred errors more shows at once. This process has loaded the packages of the page that add roles of their own (entity, http, scheduler, broker, graphql, grpc, websocket, cqrs; hidden), so its numbers are bigger than one service’s.',
        kind: 'run',
        logs: false,
        code: `// src/fleet/role-report.ts
import { ConflictError, defineNamespace, ErrorDef, stereotypes } from '@leyyo/core';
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

// The line the start writes: how many targets each role has
const report = stereotypes.report();
out('services', report['service']);
out('errors', report['error']);

// Which of the errors are the fleet's own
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
    level: 'extend',
    label: 'A stereotype of your own',
    summary:
      'A package that brings a new kind of class (jobs of a scheduler, handlers of a queue) defines its stereotype: `stereotypes.define(kind, { description, suffix, folder, hasTexts, subs })`, with the kind added to `StereotypeMap` so TypeScript knows it, and gives it to the decorator that defines such a class (`stereotype` of `registry.define`). From then on its classes have that role: the start counts them, the manifest lists them, the CLI and the editor plugin know their files, and the catalogs of the site get a page for them. A kind defined twice with other information fails at once.',
    examples: [
      {
        id: 'stereotypes-own',
        title: 'Give the shop’s jobs a role of their own',
        intro:
          'Velo’s shop runs a stock report every night and a price sync every hour. Once jobs are a role, the start counts them, the manifest lists them and the CLI knows where their files go. The decorator gives the role; nothing else marks the class.',
        kind: 'run',
        logs: false,
        code: `// src/leyyo/namespace.ts
import { defineNamespace, registry, stereotypes } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

// src/jobs/shop-job.ts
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

// src/jobs/stock-report.job.ts
@ShopJob('nightly')
class StockReportJob {}

// src/jobs/price-sync.job.ts
@ShopJob('hourly')
class PriceSyncJob {}

// What the start, the manifest and the CLI now see
out('StockReportJob', stereotypes.of(StockReportJob));
out('jobs', stereotypes.list('shop-job').map((entry) => entry.name));
out('shop-job', stereotypes.info('shop-job'));`,
      },
    ],
    nest: 'A custom decorator with `SetMetadata`; nothing knows it as a kind of class.',
  },
  {
    id: 'fqn-in-code',
    level: 'extend',
    label: 'FQNs without a decorator, and a namespace from the package name',
    summary:
      "`defineNamespace()` without a prefix derives it from the name of the package that calls it (`@velo/rental-api` → `velo.rentalapi`) and checks it against the lock the manifest keeps: a renamed package would change every FQN it gives (an error another service revives, a text key, a stored value), so a derived prefix that left its lock is the developer warning `leyyo.core.namespace.changed`, and the build fails until the old prefix is written or `leyyo build --rename-namespace` confirms the new one. `namespaceTool` is that rule for tools (`derive`, `packageOf`, `lockOf`, `check`); the CLI uses it too. `defineNamespace` returns a `Namespace`: `of`, `sub` and `prefix`. Three lint rules of `@leyyo/cli-eslint` keep the names on the namespace: `leyyo/fqn-short-form` rewrites `FQN.of('OrderService')` on the class `OrderService` to `FQN`, `leyyo/error-def-fqn` moves the FQN of `@ErrorDef` first, and `leyyo/namespace-private` fails a module that re-exports `FQN` or `src/leyyo/namespace.ts`. A package that names what it makes at run time, not with a decorator (a rule object, a table of handlers, a lazy-loaded `Unit`), calls `setFqn(target, fqn)`: the same FQN again is ignored, another one fails (`leyyo.core.fqn.reassigned`), an FQN another target has fails (`leyyo.core.fqn.duplicated`), and so does an FQN given after someone read the target as nameless (`leyyo.core.fqn.read-before-set`). `isValidFqn` checks a name before it is used: dot-separated segments of letters, digits, `_`, `$` and `-`, none empty and none starting with a digit. `ensureName(fn, prefix)` gives an anonymous class or function a readable name for logs (`Plugin$1`), never an identity; a class with a name keeps it. `derive` joins the scope and the name without the `@` and the dashes (`@velo/rental-api` → `velo.rentalapi`, `rentals` → `rentals`); a package name that gives no valid prefix (`@velo/2-wheels`) is `leyyo.core.fqn.underivable`.",
    examples: [
      {
        id: 'stereotypes-fqn-in-code',
        title: 'Name the rider rules that live in a table',
        intro:
          'The checks before a rental (a helmet for young riders, a working lock) are a small table, not classes, so no decorator names them. `setFqn` gives each one its name, so the logs and the settings can refer to them.',
        kind: 'run',
        logs: false,
        code: `// src/rules/rental-rules.ts
import { defineNamespace, getFqn, setFqn } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');
const RULES = FQN.sub('rules');

const rules = {
  Helmet: { check: (rider: { age: number }) => rider.age >= 16 },
  Lock: { check: () => true },
};
for (const [name, rule] of Object.entries(rules)) setFqn(rule, RULES.of(name));

out('getFqn(rules.Helmet)', getFqn(rules.Helmet));
out('RULES.prefix', RULES.prefix);`,
      },
      {
        id: 'stereotypes-fqn-valid',
        title: 'Check a rule name typed into the settings',
        intro:
          'Ops switch rules on and off by name in the settings file, and names typed by hand pick up typos. The loader checks each name before it looks the rule up.',
        kind: 'run',
        logs: false,
        code: `// src/rules/rule-settings.ts
import { isValidFqn } from '@leyyo/core';

out('valid', isValidFqn('velo.shop.rules.Helmet'));
out('typo', isValidFqn('velo..shop.rules.Helmet')); // two dots: an empty segment`,
      },
      {
        id: 'stereotypes-namespace-derive',
        title: 'Rename a package without quietly renaming everything in it',
        intro:
          'Velo renamed `@velo/rental-api` to `@velo/bike-rentals`. With a derived namespace every FQN of the package would have moved with it, the stored values and text keys included. The build compares the new prefix with the lock and warns; this is the same check, called by hand.',
        kind: 'run',
        logs: false,
        code: `// tools/namespace-check.ts
import { namespaceTool } from '@leyyo/core';

// What defineNamespace() without a prefix gives the package
out('derived', namespaceTool.derive('@velo/rental-api'));

// The lock the manifest kept from before the rename
const lock = { prefix: 'velo.rentalapi', derivedFrom: '@velo/rental-api' };
const warning = namespaceTool.check('@velo/bike-rentals', 'velo.bikerentals', lock);
out('warning?.message', warning?.message);`,
      },
    ],
    nest: 'Providers are told apart by class reference or by a string token you choose; nothing checks that two tokens differ or that a name stays the same.',
  },
];
