/**
 * The manifest page (`/manifest/`), in four parts: what a package defines, read from
 * its sources and written by its build, and who reads it; routes and config keys, the checks over
 * one package and across packages, empty field types filled; why it is static, its format, a
 * reader of your own. The examples write a small package into a temporary folder and read it with
 * `@leyyo/cli-manifest` (and `@leyyo/build`) as they are. Each example's code is shown as it is
 * written here and run as it is by `npm run examples:generate manifest` (`commands/examples.cjs`);
 * its outputs go into `manifest.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

/** Writes the files of a package into a new temporary folder and answers it. */
const PACKAGE = `function packageOf(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'velo-'));
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), text);
  }
  return dir;
}`;

const FS = `import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';`;

/** The sources of the rentals package the examples read. */
const RENTALS = `const RENTALS = {
  'package.json': JSON.stringify({ name: '@velo/rentals', version: '1.4.0', type: 'module' }),
  'src/namespace.ts': "import { defineNamespace } from '@leyyo/core';\\nexport const FQN = defineNamespace('velo.rentals');\\n",
  'src/bike-kind.ts': "// leyyo-define:literal\\nconst ITEMS = ['city', 'cargo', 'e-bike'] as const;\\nexport type BikeKind = (typeof ITEMS)[number];\\nexport const BikeKindItems: readonly [BikeKind, ...BikeKind[]] = ITEMS;\\n",
  'src/literals.ts': "import { defineLiteral } from '@leyyo/core';\\nimport { FQN } from './namespace.ts';\\nimport { BikeKindItems } from './bike-kind.ts';\\ndefineLiteral(BikeKindItems, FQN.of('BikeKind'));\\n",
  'src/errors/bike-locked.error.ts': "import { ConflictError, ErrorDef } from '@leyyo/core';\\nimport { FQN } from '../namespace.ts';\\n@ErrorDef(FQN, { message: 'Bike {{bikeId}} is locked' })\\nexport class BikeLockedError extends ConflictError {\\n  constructor(bikeId: string) {\\n    super({ bikeId });\\n  }\\n}\\n",
  'src/rental.dto.ts': "import { Dto, Field, Fqn } from '@leyyo/core';\\nimport { FQN } from './namespace.ts';\\n@Fqn(FQN)\\n@Dto()\\nexport class RentalDto {\\n  @Field('leyyo.core.PlainText') id!: string;\\n  @Field('velo.rentals.BikeKind') kind!: string;\\n  @Field('leyyo.core.Integer') minutes!: number;\\n}\\n",
};`;

export const MANIFEST_SECTIONS: readonly PiiSink[] = [
  {
    id: 'what',
    principles: ['single-source'],
    level: 'beginner',
    label: 'What a package defines, read from its sources',
    summary:
      "Every Leyyo package says what it defines in one file: its errors with their parents, messages and params, its literals and enums with their values, its DTOs and their fields, its config sections and their keys, its contracts and their routes, its controllers, listeners, workers, services, providers, decorators, validators and pipes, each with its FQN and the file and line it lives in. `readManifest(dir)` of `@leyyo/cli-manifest` reads the sources of a package with the TypeScript compiler (ts-morph) and answers it, without running a line of them. The FQN comes from the namespace of `src/namespace.ts`, with the class name added (`@Fqn(FQN)`, `@ErrorDef(FQN, { ... })`, `@Config(FQN, ...)`, `@Settings(FQN)`) or another name (`FQN.of('X')`), or from a string; the older `@ErrorDef({ fqn, ... })` is read too; a literal’s values are followed into the file that lists them.",
    examples: [
      {
        id: 'manifest-read',
        title: 'The manifest of a small package',
        intro: 'A literal, an error and a DTO; the entries as the reader answers them.',
        kind: 'run',
        logs: false,
        code: `${FS}
import { readManifest } from '@leyyo/cli-manifest';

${PACKAGE}

${RENTALS}

const manifest = readManifest(packageOf(RENTALS));
out('package', { package: manifest.package, fqnPrefix: manifest.fqnPrefix });
out(
  'entries',
  manifest.entries.map((e) => ({ kind: e.kind, name: e.name, fqn: e.fqn, at: \`\${e.file}:\${e.line}\`, parent: e.parent, status: e.status, message: e.message, params: e.params, values: e.values, fields: e.fields?.map((f) => \`\${f.name}: \${f.type}\`) })),
);`,
      },
    ],
    nest: 'No counterpart: what a NestJS module offers is known only when it runs (the module graph, `DiscoveryService`), and the Swagger plugin rewrites the build to add metadata.',
  },
  {
    id: 'build',
    level: 'beginner',
    label: 'Written by the build, shipped with the package',
    summary:
      'The last step of every package’s `build` is `leyyo-build manifest` (`@leyyo/build`, a dev dependency of every project): it writes `dist/leyyo.manifest.json`, so the manifest is published with the package and every project that installs it can read what it defines without its sources. The build fails, writing nothing, while a `@Field()` of the package is still empty: a class with an empty field type would fail when it loads, so it never reaches the registry (`leyyo fill` writes the types). `writeManifest(dir)` does the same from code.',
    examples: [
      {
        id: 'manifest-build',
        title: 'The file the build writes',
        intro: 'The same package; the file in `dist` and its top-level keys.',
        kind: 'run',
        logs: false,
        code: `${FS}
import { writeManifest } from '@leyyo/build';

${PACKAGE}

${RENTALS}

const dir = packageOf(RENTALS);
const file = writeManifest(dir); // the build script: tsc ... && leyyo-build manifest
const written = JSON.parse(readFileSync(file, 'utf8'));
out('written', file.slice(dir.length + 1));
out('top-level keys', Object.keys(written));
out('classes per file', written.classes);`,
      },
    ],
    nest: 'No counterpart; a published NestJS library ships its compiled code and types only.',
  },
  {
    id: 'readers',
    principles: ['single-source'],
    level: 'beginner',
    label: 'Who reads it',
    summary:
      "One file, many readers, none of which runs the code. The CLI lists from it (`leyyo list errors`, `leyyo routes`, `leyyo config`: `listOf(word, manifests)` and `renderListing(listing, 'table' | 'json' | 'md')`), checks from it (`leyyo doctor`) and fills from it (`leyyo fill`). The packages that bring commands get it with their request (`leyyo openapi` of `@leyyo/doc-openapi`, `leyyo asyncapi`). The catalogs of this site (errors, config keys, literals, decorators of every package) are built from the published manifests. A running service reads its project group from it (`systemInfo.project`), since its image has no monorepo.",
    examples: [
      {
        id: 'manifest-listing',
        title: 'A listing, as the CLI prints it',
        intro: 'The listing of `leyyo list all`, from the manifest of the package.',
        kind: 'run',
        logs: false,
        code: `${FS}
import { listOf, readManifest, renderListing } from '@leyyo/cli-manifest';

${PACKAGE}

${RENTALS}

const manifest = readManifest(packageOf(RENTALS));
out('leyyo list all', renderListing(listOf('all', [manifest])!, 'table').trimEnd().split('\\n'));
out('leyyo list literals --md', renderListing(listOf('literals', [manifest])!, 'md').trimEnd().split('\\n'));`,
      },
    ],
    nest: 'No counterpart.',
  },
  {
    id: 'routes-config',
    level: 'expert',
    label: 'Routes and config keys',
    summary:
      'A contract gives its routes (method, path, the handler, its input and output DTOs) and a config section its keys, each `<PREFIX>_<FIELD>` in UPPER_SNAKE_CASE with its type, its default and whether it is a secret, exactly as the application will read them from its environment. So the keys a deploy must set, and the routes a gateway or a client must know, are known from the package before anything is deployed; `leyyo config --md` writes them into a document.',
    examples: [
      {
        id: 'manifest-routes-config',
        title: 'A contract and a config section',
        intro: 'Their routes and keys, read from the sources.',
        kind: 'run',
        logs: false,
        code: `${FS}
import { listOf, readManifest, renderListing } from '@leyyo/cli-manifest';

${PACKAGE}

const dir = packageOf({
  'package.json': JSON.stringify({ name: '@velo/payments', version: '0.3.0', type: 'module' }),
  'src/namespace.ts': "import { defineNamespace } from '@leyyo/core';\\nexport const FQN = defineNamespace('velo.payments');\\n",
  'src/config/payments.config.ts': "import { Config, Field, Secret } from '@leyyo/core';\\nimport { FQN } from '../namespace.ts';\\n@Config(FQN, { prefix: 'PAYMENTS' })\\nexport class PaymentsConfig {\\n  @Field('leyyo.core.PlainText') url!: string;\\n  @Field('leyyo.core.Integer') timeoutMs: number = 3000;\\n  @Secret() @Field('leyyo.core.PlainText') apiKey!: string;\\n}\\n",
  'src/payment.api.ts': "import { Field, Fqn, Input, Output } from '@leyyo/core';\\nimport { Get, HttpApi, Path, Post } from '@leyyo/common-http';\\nimport { FQN } from './namespace.ts';\\n@Fqn(FQN) export class PaymentDto { @Field('leyyo.core.PlainText') id!: string; @Field('leyyo.core.Integer') cents!: number; }\\n@Fqn(FQN) export class PaymentIdDto { @Path() @Field('leyyo.core.PlainText') paymentId!: string; }\\n@Fqn(FQN) @HttpApi('/payments')\\nexport abstract class PaymentApi {\\n  @Get('/:paymentId') @Input(PaymentIdDto) @Output(PaymentDto) abstract one(input: PaymentIdDto): Promise<PaymentDto>;\\n  @Post() @Input(PaymentDto) @Output(PaymentDto) abstract create(input: PaymentDto): Promise<PaymentDto>;\\n}\\n",
});
const manifest = readManifest(dir);
out('leyyo routes', renderListing(listOf('routes', [manifest])!, 'table').trimEnd().split('\\n'));
out('leyyo config', renderListing(listOf('config', [manifest])!, 'table').trimEnd().split('\\n'));`,
      },
    ],
    nest: 'Routes are known when the application runs (`@nestjs/swagger` builds the document then); config keys are read by `ConfigService.get(...)` calls scattered in the code, and no file lists them.',
  },
  {
    id: 'checks',
    principles: ['fail-fast'],
    level: 'expert',
    label: 'Checks over a package and across packages',
    summary:
      'Some rules span files, so no lint rule of one file sees them; the manifest does. `manifestProblems(dir, manifest)` finds an error or a literal without its English text in `src/assets/i18n/en.json`. `crossProblems(manifest, deps)` finds an FQN defined twice, in the package or by one of its dependencies (`dependencyManifests(dir)` reads theirs; a package of the same monorepo from its sources). `decoratorProblems(manifest, deps)` checks every decorator used against its definition in the package it comes from: its targets, whether it may repeat, the class decorator it needs, the decorators it conflicts with. `leyyo doctor` reports all of them with their rules.',
    examples: [
      {
        id: 'manifest-checks',
        title: 'A missing text and an FQN taken twice',
        intro: 'The package has no `en.json`; a dependency defines `velo.rentals.BikeKind` too.',
        kind: 'run',
        logs: false,
        code: `${FS}
import { crossProblems, manifestProblems, readManifest } from '@leyyo/cli-manifest';

${PACKAGE}

${RENTALS}

const dir = packageOf(RENTALS);
const manifest = readManifest(dir);
out('texts', manifestProblems(dir, manifest).map((p) => ({ rule: p.rule, message: p.message })));

const fleet = readManifest(packageOf({
  'package.json': JSON.stringify({ name: '@velo/fleet', version: '2.0.0', type: 'module' }),
  'src/namespace.ts': "import { defineNamespace } from '@leyyo/core';\\nexport const FQN = defineNamespace('velo.rentals');\\n",
  'src/bike-kind.ts': "// leyyo-define:literal\\nconst ITEMS = ['city', 'mountain'] as const;\\nexport type BikeKind = (typeof ITEMS)[number];\\nexport const BikeKindItems: readonly [BikeKind, ...BikeKind[]] = ITEMS;\\n",
  'src/literals.ts': "import { defineLiteral } from '@leyyo/core';\\nimport { FQN } from './namespace.ts';\\nimport { BikeKindItems } from './bike-kind.ts';\\ndefineLiteral(BikeKindItems, FQN.of('BikeKind'));\\n",
}));
out('across packages', crossProblems(manifest, [fleet]).map((p) => ({ rule: p.rule, message: p.message })));`,
      },
    ],
    nest: 'Two providers with one token, a missing translation or a decorator on the wrong member show up when the application runs, if at all.',
  },
  {
    id: 'fill',
    level: 'expert',
    label: 'Empty field types, filled',
    summary:
      '`@Field()` may be left empty while writing: `unfilledFields(dir)` lists the empty ones, and `fillTypes(dir, deps, { isWrite })` writes each from its TypeScript type, as a type expression of `@leyyo/core`: a primitive by its name, a name defined in the package or a dependency by its FQN, `?` as `| undefined`, a list as `T[]`. A written type is kept when it narrows the TypeScript type (`integer` for `number`); otherwise it is a mismatch, replaced only with `isUpdate`. It is `leyyo fill`, and the reason the build refuses a package with an empty field.',
    examples: [
      {
        id: 'manifest-fill',
        title: 'Three empty fields',
        intro: 'Listed, then filled; the literal is written by its FQN.',
        kind: 'run',
        logs: false,
        code: `${FS}
import { fillTypes, unfilledFields } from '@leyyo/cli-manifest';

${PACKAGE}

const dir = packageOf({
  'package.json': JSON.stringify({ name: '@velo/rentals', version: '1.4.0', type: 'module' }),
  'src/namespace.ts': "import { defineNamespace } from '@leyyo/core';\\nexport const FQN = defineNamespace('velo.rentals');\\n",
  'src/bike-kind.ts': "// leyyo-define:literal\\nconst ITEMS = ['city', 'cargo'] as const;\\nexport type BikeKind = (typeof ITEMS)[number];\\nexport const BikeKindItems: readonly [BikeKind, ...BikeKind[]] = ITEMS;\\n",
  'src/literals.ts': "import { defineLiteral } from '@leyyo/core';\\nimport { FQN } from './namespace.ts';\\nimport { BikeKindItems } from './bike-kind.ts';\\ndefineLiteral(BikeKindItems, FQN.of('BikeKind'));\\n",
  'src/bike.dto.ts': "import { Dto, Field, Fqn } from '@leyyo/core';\\nimport type { BikeKind } from './bike-kind.ts';\\nimport { FQN } from './namespace.ts';\\n@Fqn(FQN)\\n@Dto()\\nexport class BikeDto {\\n  @Field() id!: string;\\n  @Field() kind!: BikeKind;\\n  @Field() tags?: string[];\\n}\\n",
});
out('empty', unfilledFields(dir).map((p) => \`\${p.file}:\${p.line} \${p.member}\`));
const result = fillTypes(dir, [], { isWrite: true });
out('filled', result.changes.map((c) => \`\${c.member}: \${c.after}\`));
out('the file after', readFileSync(join(dir, 'src/bike.dto.ts'), 'utf8').split('\\n').filter((l) => l.includes('@Field')));`,
      },
    ],
    nest: 'No counterpart: class-validator and Swagger read the types through `emitDecoratorMetadata`, which loses unions, literals and the item types of arrays.',
  },
  {
    id: 'static',
    level: 'guru',
    label: 'Why static, and what it cannot see',
    summary:
      "The manifest is read from the sources, never by importing the package or starting the application. Importing has side effects (a provider attaches, a timer starts), needs servers to be up and config to be set, and misses what loads late (a lazy unit, a hook import); reading the sources has none of that and sees every file. The price is that only what is written can be read: decorators made by a helper at run time (`methodDef('GET', 'Get')`) are not seen and not checked, so the platform writes its own decorators as `builtin(...)` definitions the reader understands. A command that needs the code to run (OpenAPI with samples, a GraphQL schema) comes with its package and runs in the project’s own process.",
    examples: [],
    nest: 'NestJS reads its metadata by running: `Reflect.getMetadata` and the discovery service work on a started application.',
  },
  {
    id: 'format',
    level: 'guru',
    label: 'The format',
    summary:
      '`dist/leyyo.manifest.json` is JSON with `version` (1, raised when the format changes), `package` (`name`, `version`), `project` (the project group: `leyyo.project` of package.json, else the `{name}` of the `{name}-mono` it is built in), `fqnPrefix`, `entries` (one per definition: `kind`, `name`, `fqn`, `file`, `line`, `isExported`, and the fields of its kind: `parent`, `status`, `message`, `params`, `values`, `prefix`, `fields`, `path`, `routes`, `handlers`, `targets`, `repeat`, ...), `classes` (the number of classes per file, for the one-class-per-file rule), `usages` (the decorators used on each class and member) and `ruleRelations` (what a rule covers or equals). `MANIFEST_FILE` names the path; a reader of your own loads the file of each installed package and uses the types `Manifest` and `ManifestEntry` of `@leyyo/cli-manifest`.',
    examples: [],
    nest: 'No counterpart.',
  },
];
