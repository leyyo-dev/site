/**
 * The stereotypes and FQNs page (`/platform/stereotypes/`): the namespace of a project and the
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
    label: 'Namespaces and FQNs',
    summary:
      'Everything a project defines has a fully qualified name in its namespace: `velo.shop.RentalService`, `velo.shop.BikeTakenError`. The namespace is defined once (`src/namespace.ts`, `defineNamespace`), so nobody writes the prefix by hand. An FQN is what lasts: errors cross services by it, config sections and settings are found by it, texts are keyed by it, a type expression names a class by it, and it survives a rename of the file or the class’s minifying. One FQN, one target: a second one fails at once.',
    examples: [
      {
        id: 'stereotypes-fqn',
        title: 'The namespace of the shop',
        intro: '`FQN.of` and `FQN.sub` build the names; `findByFqn` finds what has one.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, DeveloperError, findByFqn, Fqn, getFqn } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');
const BILLING = FQN.sub('billing');

@Fqn(FQN.of('RentalService'))
class RentalService {}

@Fqn(BILLING.of('InvoiceService'))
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
        code: `import { Config, ConflictError, ErrorDef, Field, Injectable, isDto, PartialType, stereotypes } from '@leyyo/core';
import { Controller } from '@leyyo/server';
import { Public } from '@leyyo/security';

@Injectable()
class RentalService {}

@Controller({ path: '/rentals' })
@Public()
class RentalsController {}

@ErrorDef({ fqn: 'velo.shop.DockFullError', message: 'Dock {{dockId}} is full' })
class DockFullError extends ConflictError {}

@Config('velo.shop.Rentals', { prefix: 'RENTALS' })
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
];
