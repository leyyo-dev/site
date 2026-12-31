/**
 * The manifest page (`/manifest/`), in four parts: what a package defines, read from
 * its sources and written by its build, and who reads it; routes and config keys, the checks over
 * one package and across packages, empty field types filled; why it is static, its format, a
 * reader of your own. The examples read a small package with
 * `@leyyo/cli-manifest` (and `@leyyo/build`) as they are; hidden lines (`// hide-start` …
 * `// hide-end`) write its sources into a temporary folder first. Each example's code is run as it
 * is by `npm run examples:generate manifest` (`commands/examples.cjs`); its outputs go into
 * `manifest.generated.json`. The page draws them `natural` (`src/components/natural.ts`): each
 * `out('label', expr);` is shown as `console.log(expr);`, so an example reads as an application's
 * code, one scenario each.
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
  'src/leyyo/namespace.ts': "import { defineNamespace } from '@leyyo/core';\\nexport const FQN = defineNamespace('velo.rentals');\\n",
  'src/bike-kind.ts': "// leyyo-define:literal\\nconst ITEMS = ['city', 'cargo', 'e-bike'] as const;\\nexport type BikeKind = (typeof ITEMS)[number];\\nexport const BikeKindItems: readonly [BikeKind, ...BikeKind[]] = ITEMS;\\n",
  'src/literals.ts': "import { defineLiteral } from '@leyyo/core';\\nimport { FQN } from './leyyo/namespace.ts';\\nimport { BikeKindItems } from './bike-kind.ts';\\ndefineLiteral(BikeKindItems, FQN.of('BikeKind'));\\n",
  'src/errors/bike-locked.error.ts': "import { ConflictError, ErrorDef } from '@leyyo/core';\\nimport { FQN } from '../leyyo/namespace.ts';\\n@ErrorDef(FQN, { message: 'Bike {{bikeId}} is locked' })\\nexport class BikeLockedError extends ConflictError {\\n  constructor(bikeId: string) {\\n    super({ bikeId });\\n  }\\n}\\n",
  'src/rental.dto.ts': "import { Dto, Field, Fqn } from '@leyyo/core';\\nimport { FQN } from './leyyo/namespace.ts';\\n@Fqn(FQN)\\n@Dto()\\nexport class RentalDto {\\n  @Field('leyyo.core.PlainText') id!: string;\\n  @Field('velo.rentals.BikeKind') kind!: string;\\n  @Field('leyyo.core.Integer') minutes!: number;\\n}\\n",
};`;

/** The hidden lines that write the rentals package and name its folder `rentalsDir`. */
const RENTALS_DIR = `// hide-start
${FS}
${PACKAGE}
${RENTALS}
const rentalsDir = packageOf(RENTALS);
// hide-end`;

/** The hidden lines that write the payments package and name its folder `paymentsDir`. */
const PAYMENTS_DIR = `// hide-start
${FS}
${PACKAGE}
const paymentsDir = packageOf({
  'package.json': JSON.stringify({ name: '@velo/payments', version: '0.3.0', type: 'module' }),
  'src/leyyo/namespace.ts': "import { defineNamespace } from '@leyyo/core';\\nexport const FQN = defineNamespace('velo.payments');\\n",
  'src/config/payments.config.ts': "import { Config, Field, Secret } from '@leyyo/core';\\nimport { FQN } from '../leyyo/namespace.ts';\\n@Config(FQN, { prefix: 'PAYMENTS' })\\nexport class PaymentsConfig {\\n  @Field('leyyo.core.PlainText') url!: string;\\n  @Field('leyyo.core.Integer') timeoutMs: number = 3000;\\n  @Secret() @Field('leyyo.core.PlainText') apiKey!: string;\\n}\\n",
  'src/payment.api.ts': "import { Field, Fqn, Input, Output } from '@leyyo/core';\\nimport { Get, HttpApi, Path, Post } from '@leyyo/common-http';\\nimport { FQN } from './leyyo/namespace.ts';\\n@Fqn(FQN) export class PaymentDto { @Field('leyyo.core.PlainText') id!: string; @Field('leyyo.core.Integer') cents!: number; }\\n@Fqn(FQN) export class PaymentIdDto { @Path() @Field('leyyo.core.PlainText') paymentId!: string; }\\n@Fqn(FQN) @HttpApi('/payments')\\nexport abstract class PaymentApi {\\n  @Get('/:paymentId') @Input(PaymentIdDto) @Output(PaymentDto) abstract one(input: PaymentIdDto): Promise<PaymentDto>;\\n  @Post() @Input(PaymentDto) @Output(PaymentDto) abstract create(input: PaymentDto): Promise<PaymentDto>;\\n}\\n",
});
// hide-end`;

export const MANIFEST_SECTIONS: readonly PiiSink[] = [
  {
    id: 'what',
    principles: ['single-source'],
    level: 'build',
    label: 'What a package defines, read from its sources',
    summary:
      "Every Leyyo package says what it defines in one file: its errors with their parents, messages and params, its literals and enums with their values, its DTOs and their fields, its config sections and their keys, its contracts and their routes, its controllers, listeners, workers, services, providers, decorators, validators and pipes, each with its FQN and the file and line it lives in. A provider comes with its area and, when its class or one it extends declares a `static direction`, its `direction`; a driver of a data source (a class with `create` and a `static direction`, its own or the one of the class it extends, also in an installed package) is an entry of the kind `driver`, without an FQN, with its `direction`: `inbound`, `outbound` or `mixed`, when it is written as that literal. `readManifest(dir)` of `@leyyo/cli-manifest` reads the sources of a package with the TypeScript compiler (ts-morph) and answers it, without running a line of them. The FQN comes from the namespace of `src/leyyo/namespace.ts`, with the class name added (`@Fqn(FQN)`, `@ErrorDef(FQN, { ... })`, `@Config(FQN, ...)`, `@Settings(FQN)`) or another name (`FQN.of('X')`), or from a string; the older `@ErrorDef({ fqn, ... })` is read too; a literal’s values are followed into the file that lists them. An entity of `@leyyo/entity` comes with its model: its isolation, lookup fields, ref, enum fields, search paths and filterable and sortable fields, and its relations as the entity layer announces them, `{ field, target, isMany, kind, role }` (`target` a reference, below), the kind derived from the decorators by the same rules (never written), and `inverseOf` on an `@Inverse` side. The areas of the hub are entries too (kind `hub-area`, `@leyyo/cli-manifest` 2.0.143): every `HubArea` the package gives to `hub.area(...)`, with its channels in `hub.channels`: the name, the `direction` (`upstream`, `downstream`, `request`) and, of a downstream one, the `mode` (`broadcast`, `shared`). A name made at run time stays as written, in `unread`. Whether an area is on, and what it goes over, is the choice of the application (`hub.use(...)`) and not in the manifest.",
    examples: [
      {
        id: 'manifest-read',
        title: 'Answer “what does this error mean” without opening the code',
        intro:
          'Velo’s support team kept asking developers what `velo.rentals.BikeLockedError` means and where it comes from. A small script of the support tools now reads the rentals package’s manifest and answers: the parent, the message, the params, the file and the line, without running a line of the package. `rentalsDir` is the folder of `@velo/rentals`, a small package with a literal `BikeKind`, an error `BikeLockedError` and a `RentalDto`; hidden lines write its sources into a temporary folder.',
        kind: 'run',
        logs: false,
        code: `// tools/explain-error.ts
import { readManifest } from '@leyyo/cli-manifest';
${RENTALS_DIR}

const manifest = readManifest(rentalsDir); // reads the sources, runs nothing
out('manifest.package', manifest.package);
out('manifest.fqnPrefix', manifest.fqnPrefix);

const lockedError = manifest.entries.find((entry) => entry.name === 'BikeLockedError');
out('lockedError', lockedError);`,
      },
      {
        id: 'manifest-read-literal',
        title: 'Fill the bike kind filter of the admin panel from the package',
        intro:
          'The admin panel had its own copy of the bike kinds, and it missed `e-bike` for a month. Now its build reads them from the rentals package: the values of `BikeKind` come from the file that lists them, and the fields of `RentalDto` keep their types.',
        kind: 'run',
        logs: false,
        code: `// admin/tools/bike-kinds.ts
import { readManifest } from '@leyyo/cli-manifest';
${RENTALS_DIR}

const manifest = readManifest(rentalsDir);
const bikeKind = manifest.entries.find((entry) => entry.name === 'BikeKind');
out('bikeKind.values', bikeKind?.values);

const rentalDto = manifest.entries.find((entry) => entry.name === 'RentalDto');
out('rentalDto.fields', rentalDto?.fields);`,
      },
    ],
    nest: 'No counterpart: what a NestJS module offers is known only when it runs (the module graph, `DiscoveryService`), and the Swagger plugin rewrites the build to add metadata.',
  },
  {
    id: 'build',
    level: 'build',
    label: 'Written by the build, shipped with the package',
    summary:
      'The last step of every package’s `build` is `leyyo-build manifest` (`@leyyo/build`, a dev dependency of every project): it writes `dist/leyyo.manifest.json`, so the manifest is published with the package and every project that installs it can read what it defines without its sources. In the same run it writes `dist/leyyo.summary.json` beside it, from the manifest it has just built: `version` (the format, `1`), `package` (name and version), `namespace` (`prefix`, and `derivedFrom` of a derived one) and `project`, the two last when the manifest has them. A running service reads only the summary at its start; the manifest is read only when a developer asks (`leyyo doctor`, `leyyo extract`, `leyyo search`, a site, an agent), so a large package is never parsed at a start for two values. Since core 2.0.274 the start reads nothing else of a build: the namespace lock (`namespaceTool.lockOf`, `namespace.prefix` and `derivedFrom`) and the project group (`readProject`, after package.json and the monorepo) come from the summary, with no fallback to the manifest. A missing, unreadable or broken summary counts as none: no lock and no project group, without an error or a log line, so a package built with `@leyyo/build` older than 2.0.68 is built again. The rule is what is read, not the time: one read of core’s summary (163 B) takes about 13 µs against about 0.3 ms for the read and parse of its manifest (139 KB), once or twice a start (`bench/summary.bench.ts`, Apple M3 Max, Node.js 26.12.1, warm file cache). `leyyo doctor` names a package whose summary is missing or differs from its manifest, and `leyyo publish` stops on one after its build, before anything goes out (`leyyo.cli.publish.summary-stale`); the fix is the build, which has no mode that only compares. The build fails, writing nothing, while a `@Field()` of the package is still empty: a class with an empty field type would fail when it loads, so it never reaches the registry (`leyyo fill` writes the types). `writeManifest(dir)` does the same from code.',
    examples: [
      {
        id: 'manifest-build',
        title: 'Ship what the rentals package defines with the package',
        intro:
          'The admin panel installs `@velo/rentals` from the registry, without its sources, and still wants to read what it defines. So the last step of the package’s build script (`tsc ... && leyyo-build manifest`) writes the manifest into `dist`, and it is published with the package. Here the step is called from code.',
        kind: 'run',
        logs: false,
        code: `// tools/release.ts
import { readFileSync } from 'node:fs'; // hide
import { dirname, join, relative } from 'node:path'; // hide
import { writeManifest } from '@leyyo/build';
${RENTALS_DIR}

const file = writeManifest(rentalsDir); // fails, writing nothing, while a @Field() is empty
out('file', relative(rentalsDir, file));

const manifest = JSON.parse(readFileSync(file, 'utf8'));
out('manifest.version', manifest.version);
out('manifest.classes', manifest.classes);

// What a service reads at its start, written beside the manifest in the same run.
const summary = JSON.parse(readFileSync(join(dirname(file), 'leyyo.summary.json'), 'utf8'));
out('summary', summary);`,
      },
    ],
    nest: 'No counterpart; a published NestJS library ships its compiled code and types only.',
  },
  {
    id: 'readers',
    principles: ['single-source'],
    level: 'build',
    label: 'Who reads it',
    summary:
      "One file, many readers, none of which runs the code. The CLI lists from it (`leyyo list error`, `leyyo list route`, `leyyo list config`: `listOf(word, manifests)` and `renderListing(listing, 'table' | 'json' | 'md')`), checks from it (`leyyo doctor`) and fills from it (`leyyo fill`). The packages that bring commands get it with their request (`leyyo openapi` of `@leyyo/doc-openapi`, `leyyo asyncapi`). The catalogs of this site (errors, config keys, literals, decorators of every package) are built from the published manifests. A running service reads its project group from it (`systemInfo.project`), since its image has no monorepo.",
    examples: [
      {
        id: 'manifest-listing',
        title: 'See everything a package defines on your first day',
        intro:
          'A developer who joined the rentals team asked what the package actually contains. `leyyo list all` prints it as a table, from the manifest, in a second. This is the same listing from code; the lines are split for the page.',
        kind: 'run',
        logs: false,
        code: `// the table of leyyo list all
import { listOf, readManifest, renderListing } from '@leyyo/cli-manifest';
${RENTALS_DIR}

const manifest = readManifest(rentalsDir);
const table = renderListing(listOf('all', [manifest])!, 'table');
out('table', table.trimEnd().split('\\n'));`,
      },
      {
        id: 'manifest-listing-md',
        title: 'Paste the bike kinds into the partner docs',
        intro:
          'The partner API docs list the bike kinds a partner may send, and they used to drift from the code. Now the docs pipeline runs `leyyo list literal --md` and pastes the Markdown in. The same listing from code:',
        kind: 'run',
        logs: false,
        code: `// docs/tools/literals.ts: leyyo list literal --md
import { listOf, readManifest, renderListing } from '@leyyo/cli-manifest';
${RENTALS_DIR}

const manifest = readManifest(rentalsDir);
const markdown = renderListing(listOf('literal', [manifest])!, 'md');
out('markdown', markdown.trimEnd().split('\\n'));`,
      },
    ],
    nest: 'No counterpart.',
  },
  {
    id: 'server',
    level: 'scale',
    principles: ['single-source'],
    label: 'The manifests, on a server',
    summary:
      "Since `@leyyo/cli` 2.0.208 a release can publish the manifest of each package to a catalog server, so a running service is matched to what it was built from without its manifest ever leaving the pod:\n\n```bash\nleyyo build\nleyyo publish\nleyyo sync manifest --dry-run   # lists what it would send, calls no server\nleyyo sync manifest\n```\n\n- One `PUT /leyyo/manifest/{package}/{version}` per workspace, with its built `dist/leyyo.manifest.json`; libraries that never run go too. Each answer is `created`, `same` or `conflict`. A conflict keeps the first manifest of that version; the way out is a new version. A conflict or a refused package fails the command at the end, the other packages still go.\n- It runs alone, never in `leyyo sync --all`: a catalog is often another server with another token. The address and the token come as for the other kinds (`--url`, `LEYYO_SYNC_URL`, `leyyo.sync` of the root package.json; `LEYYO_SYNC_TOKEN`). A package with uncommitted changes is refused, as the commit would not hold what its manifest says.\n- `dist/leyyo.summary.json` carries `manifest.digest`: the SHA-256 of the manifest written as RFC 8785 JSON (`manifestDigest`, since 2.0.0 of `@leyyo/cli-sync`, before of `@leyyo/cli-manifest`). Every replica of a build names the same digest, two versions side by side two.\n- `systemInfo.manifestDigest` (`@leyyo/core` 2.0.330) reads it at the start, only when the process runs from `dist` and the build is of the version in package.json. A bundle run elsewhere gives it with `runtimeInfo.use({ manifestDigest })`.\n- `service.declared` of the hub (`@leyyo/app-hub` 2.0.39, `@leyyo/app-types` 2.0.10) carries `manifest: { digest }`. The catalog matches by the digest alone: the `service` of the message has no npm scope.\n- **Behaviour change (2026-12-31):** the manifest no longer holds the default of a `@Secret()` field, or of one that looks like a credential, since it leaves the machine with the package. `isInitialHidden: true` stands in its place, and `leyyo list config` shows `(not shown)`.\n- **The dependencies go too** (`@leyyo/cli` 2.0.210): the publication may carry `dependencies: { digest, scope: 'production', source, sbom }`, the CycloneDX document of the package read from the lockfile as the command runs. It has a digest of its own (`manifestDigest.ofSbom`, which leaves out `metadata.tools`, so an upgrade of the tool makes no new snapshot), so one manifest may have several snapshots, each kept once; the server answers `dependencies: created | same`. A missing snapshot means unknown, never none. A server that keeps none answers nothing of them: the command logs `not-kept` and does not fail. A lockfile with an open change is refused.\n- A server tests its digests against `test/fixtures/digest-vectors.json` of `workspaces/sync` in leyyo/cli-mono: values with their canonical JSON and digest, made by another implementation.",
    examples: [],
    nest: 'No counterpart: what a NestJS service was built from is told by its image tag and the commit; nothing describes its routes, config and errors for a catalog.',
  },
  {
    id: 'sync-server',
    level: 'extend',
    principles: ['single-source'],
    label: 'A server that leyyo sync registers with',
    summary:
      "`@leyyo/cli-sync` (2.0.0, new) is the contract of the server on the other side of `leyyo sync`: a registry of what the packages define (texts, config fields, errors) or a catalog of their manifests. It depends on nothing of the CLI.\n\n```ts\n// src/registry/manifest.controller.ts\n@Fqn('velo.registry.ManifestController')\n@Controller()\n@Authenticate()\nclass ManifestController extends ManifestApi {\n  override async put(input: ManifestInput, ctx?: HandlerContext): Promise<ManifestPublicationResult> {\n    const { package: name, version, manifest } = input;\n    const digest = manifestDigest.of(manifest);\n    if (digest !== input.digest) {\n      throw new InvalidPublicationError({ package: name, version, reason: 'another digest' });\n    }\n    const held = await this._store.keep(name, version, digest, manifest);\n    if (held !== undefined && held !== digest) {\n      throw new ManifestConflictError({ package: name, version, digest: held });\n    }\n    if (held === undefined) {\n      ctx?.find(HTTP_RESPONSE)?.setStatus(201);\n    }\n    return { outcome: held === undefined ? 'created' : 'same', package: name, version, digest };\n  }\n}\n```\n\n- The root of the package has the types of the calls, `manifestDigest` and the errors `UnknownSyncKindError` (404), `ManifestConflictError` (409) and `InvalidPublicationError` (422). `manifestDigest` and the `ManifestPublication*` types moved here from `@leyyo/cli-manifest`.\n- `@leyyo/cli-sync/api` has `SyncApi` and `ManifestApi`, which a leyyo server extends to answer `GET`/`PUT /leyyo/sync/{kind}/{package}` and `PUT /leyyo/manifest/{package}/{version}`; a route of the application of its own under `/leyyo/` is refused. It needs `@leyyo/common-http`, an optional peer.\n- The contract has no authentication: the controller carries the application's own. Both `PUT` routes read a body up to 16 MiB, also when the server's own limit is lower.\n- A `PUT` of definitions applies all definitions of one version as a whole or not at all. A definition the version no longer has is marked `isUnused`, never deleted; an older version only adds what is missing. A package never seen is `{ version: null, definitions: [] }`; a 404 says only that the kind is unknown.\n- For `i18n` a definition carries `source: { language: 'en', text }`, the text the code has (`@leyyo/cli` 2.0.211). When it differs from the one the server held, the server marks its translations outdated; what a person wrote stays. After the upgrade every key with a text shows once as `~ (source)`, since the server sees its source for the first time.",
    examples: [],
    nest: 'No counterpart: NestJS has no release step that registers what a package defines; a translation or config server gets its keys by hand or from a script of your own.',
  },
  {
    id: 'routes-config',
    level: 'scale',
    label: 'Routes and config keys',
    summary:
      'A contract gives its routes (method, path, the handler, its input and output DTOs) and a config section its keys, each `<PREFIX>_<FIELD>` in UPPER_SNAKE_CASE with its type, its default and whether it is a secret, exactly as the application will read them from its environment. So the keys a deploy must set, and the routes a gateway or a client must know, are known from the package before anything is deployed; `leyyo list config --md` writes them into a document.',
    examples: [
      {
        id: 'manifest-routes-config',
        title: 'Tell the gateway team the payment routes before the deploy',
        intro:
          'The gateway team wanted the routes of the new payments service a week before it was deployed, to write their rules. `leyyo list route` read them from the package. `paymentsDir` is the folder of `@velo/payments`: a contract `PaymentApi` on `/payments` (`GET /:paymentId`, `POST`) and a config section `PaymentsConfig` with the prefix `PAYMENTS` (`url`, `timeoutMs = 3000` and a secret `apiKey`), written by hidden lines.',
        kind: 'run',
        logs: false,
        code: `// the table of leyyo list route
import { listOf, readManifest, renderListing } from '@leyyo/cli-manifest';
${PAYMENTS_DIR}

const manifest = readManifest(paymentsDir);
const routes = renderListing(listOf('route', [manifest])!, 'table');
out('routes', routes.trimEnd().split('\\n'));`,
      },
      {
        id: 'manifest-config',
        title: 'Hand ops the keys the payments service needs',
        intro:
          'The first deploy of a service used to fail on a missing key, one at a time. Now ops gets the list before the deploy: every key the payments package reads, with its type, its default and whether it is a secret that goes into the vault.',
        kind: 'run',
        logs: false,
        code: `// the table of leyyo list config
import { listOf, readManifest, renderListing } from '@leyyo/cli-manifest';
${PAYMENTS_DIR}

const manifest = readManifest(paymentsDir);
const keys = renderListing(listOf('config', [manifest])!, 'table');
out('keys', keys.trimEnd().split('\\n'));`,
      },
    ],
    nest: 'Routes are known when the application runs (`@nestjs/swagger` builds the document then); config keys are read by `ConfigService.get(...)` calls scattered in the code, and no file lists them.',
  },
  {
    id: 'checks',
    principles: ['fail-fast'],
    level: 'scale',
    label: 'Checks over a package and across packages',
    summary:
      'Some rules span files, so no lint rule of one file sees them; the manifest does. `manifestProblems(dir, manifest)` finds an error or a literal without its English text in `src/assets/i18n/en.json` (rule `txt.1.5`). `crossProblems(manifest, deps)` finds an FQN defined twice (`leyyo.core.fqn.duplicated`), in the package or by one of its dependencies (`dependencyManifests(dir)` reads theirs; a package of the same monorepo from its sources). `decoratorProblems(manifest, deps)` checks every decorator used against its definition in the package it comes from: its targets, whether it may repeat, the class decorator it needs, the decorators it conflicts with. `leyyo doctor` reports all of them with their rules.',
    examples: [
      {
        id: 'manifest-checks',
        title: 'Catch an error with no English text before a rider sees its key',
        intro:
          'A rider once saw `velo.rentals.BikeLockedError` on the screen instead of a sentence. Now `leyyo doctor` runs in CI and lists every error and literal of the package without its English text. The rentals package has no `src/assets/i18n/en.json` yet.',
        kind: 'run',
        logs: false,
        code: `// what leyyo doctor checks in CI
import { manifestProblems, readManifest } from '@leyyo/cli-manifest';
${RENTALS_DIR}

const manifest = readManifest(rentalsDir);
const problems = manifestProblems(rentalsDir, manifest);
out('problems', problems.map((problem) => problem.message));`,
      },
      {
        id: 'manifest-checks-cross',
        title: 'Find the copy-pasted namespace before two `BikeKind`s collide',
        intro:
          'The fleet team started their package by copying the rentals one, namespace and all, so both define `velo.rentals.BikeKind` with different values. No lint rule of one file can see that; the check across packages does. Hidden lines write `@velo/fleet` and read its manifest as `fleet`.',
        kind: 'run',
        logs: false,
        code: `// what leyyo doctor checks across the dependencies
import { crossProblems, readManifest } from '@leyyo/cli-manifest';
${RENTALS_DIR}
// hide-start
const fleet = readManifest(packageOf({
  'package.json': JSON.stringify({ name: '@velo/fleet', version: '2.0.0', type: 'module' }),
  'src/leyyo/namespace.ts': "import { defineNamespace } from '@leyyo/core';\\nexport const FQN = defineNamespace('velo.rentals');\\n",
  'src/bike-kind.ts': "// leyyo-define:literal\\nconst ITEMS = ['city', 'mountain'] as const;\\nexport type BikeKind = (typeof ITEMS)[number];\\nexport const BikeKindItems: readonly [BikeKind, ...BikeKind[]] = ITEMS;\\n",
  'src/literals.ts': "import { defineLiteral } from '@leyyo/core';\\nimport { FQN } from './leyyo/namespace.ts';\\nimport { BikeKindItems } from './bike-kind.ts';\\ndefineLiteral(BikeKindItems, FQN.of('BikeKind'));\\n",
}));
// hide-end

const manifest = readManifest(rentalsDir);
const [problem] = crossProblems(manifest, [fleet]);
out('problem', problem);`,
      },
    ],
    nest: 'Two providers with one token, a missing translation or a decorator on the wrong member show up when the application runs, if at all.',
  },
  {
    id: 'fill',
    level: 'scale',
    label: 'Empty field types, filled',
    summary:
      "`@Field()` may be left empty while writing: `unfilledFields(dir)` lists the empty ones, and `fillTypes(dir, deps, { isWrite })` writes each from its TypeScript type, as a type expression of `@leyyo/core`: a primitive by its name, a name defined in the package or a dependency by its FQN, `?` as `| undefined`, a list as `T[]`. A written type is kept when it narrows the TypeScript type (`integer` for `number`); otherwise it is a mismatch, replaced only with `isUpdate`. The file is rewritten in place (`@Field('string[] | undefined') tags?: string[]`). It is `leyyo fill`, and the reason the build refuses a package with an empty field.",
    examples: [
      {
        id: 'manifest-fill',
        title: 'Write the DTO first, let `leyyo fill` write the field types',
        intro:
          'While sketching a new bike DTO, nobody wants to stop at every field to spell its type a second time. The fields stay `@Field()` while writing; `leyyo fill` then writes each type from TypeScript, before the build would refuse them. In `bikeDir` (written by hidden lines), `BikeDto` has `@Field() id!: string`, `@Field() kind!: BikeKind` and `@Field() tags?: string[]`.',
        kind: 'run',
        logs: false,
        code: `// what leyyo fill does
import { fillTypes, unfilledFields } from '@leyyo/cli-manifest';
// hide-start
${FS}
${PACKAGE}
const bikeDir = packageOf({
  'package.json': JSON.stringify({ name: '@velo/rentals', version: '1.4.0', type: 'module' }),
  'src/leyyo/namespace.ts': "import { defineNamespace } from '@leyyo/core';\\nexport const FQN = defineNamespace('velo.rentals');\\n",
  'src/bike-kind.ts': "// leyyo-define:literal\\nconst ITEMS = ['city', 'cargo'] as const;\\nexport type BikeKind = (typeof ITEMS)[number];\\nexport const BikeKindItems: readonly [BikeKind, ...BikeKind[]] = ITEMS;\\n",
  'src/literals.ts': "import { defineLiteral } from '@leyyo/core';\\nimport { FQN } from './leyyo/namespace.ts';\\nimport { BikeKindItems } from './bike-kind.ts';\\ndefineLiteral(BikeKindItems, FQN.of('BikeKind'));\\n",
  'src/bike.dto.ts': "import { Dto, Field, Fqn } from '@leyyo/core';\\nimport type { BikeKind } from './bike-kind.ts';\\nimport { FQN } from './leyyo/namespace.ts';\\n@Fqn(FQN)\\n@Dto()\\nexport class BikeDto {\\n  @Field() id!: string;\\n  @Field() kind!: BikeKind;\\n  @Field() tags?: string[];\\n}\\n",
});
// hide-end

const empty = unfilledFields(bikeDir);
out('empty', empty.map((field) => \`\${field.file}:\${field.line} \${field.member}\`));

const { changes } = fillTypes(bikeDir, [], { isWrite: true }); // rewrites bike.dto.ts in place
out('written', changes.map((change) => \`\${change.member}: \${change.after}\`));`,
      },
    ],
    nest: 'No counterpart: class-validator and Swagger read the types through `emitDecoratorMetadata`, which loses unions, literals and the item types of arrays.',
  },
  {
    id: 'static',
    level: 'extend',
    label: 'Why static, and what it cannot see',
    summary:
      "The manifest is read from the sources, never by importing the package or starting the application. Importing has side effects (a provider attaches, a timer starts), needs servers to be up and config to be set, and misses what loads late (a lazy unit, a hook import); reading the sources has none of that and sees every file. The price is that only what is written can be read: decorators made by a helper at run time (`methodDef('GET', 'Get')`) are not seen and not checked, so the platform writes its own decorators as `builtin(...)` definitions the reader understands. A command that needs the code to run (OpenAPI with samples, a GraphQL schema) comes with its package and runs in the project’s own process.",
    examples: [],
    nest: 'NestJS reads its metadata by running: `Reflect.getMetadata` and the discovery service work on a started application.',
  },
  {
    id: 'references',
    level: 'extend',
    label: 'References between objects',
    summary:
      "A field that names a class holds a reference in one of four forms: `Name`, an object of the same package (`OrderDto`); `file#Name`, the same when two classes of the package have the name (`billing/address#Address`: its file below `src`, without `.ts`); `ns.Name`, when the target has an FQN (`leyyo.core.BadRequestError`); `@package/Name`, another package whose target has no FQN (`@leyyo/broker/BrokerBase`; a subpath stays, `@leyyo/core/testing/TestStage`, and a default export is `@package/default`). The object’s name is what follows the last `#`, `.` or `/`, before a `<`. The fields: `parent` of an entry and of a usage (which keeps the type arguments of `extends` after the reference, `@leyyo/broker/BrokerBase<KafkaClient, Options>`), `input`, `output` and `throws` of a route, `input` and `output` of a GraphQL operation, `contract`, `input` of a handler and `target` of an entity relation. The name is the one the package exports, never the alias of the import; the FQN of an imported name comes from the manifest of its package, installed or linked, and a package without one leaves `@package/Name`. A call (`PartialType(OrderDto)`) or a type written as a string is no single class and stays as it is written. `manifestRef` of `@leyyo/cli-manifest` reads them, so no reader tests the string itself: `parse`, `nameOf`, `packageOf` (the package of a module, `@leyyo/core/testing` → `@leyyo/core`), `resolve` over the manifests at hand, `isSame` (the same FQN, or the same package and name). Two top-level classes of a package may have one name (cli-manifest 2.0.110, build 2.0.70): a reference to one of them carries its file, and `sameNames` of the manifest lists every such class with its `ref`, file, line and `exports`, what another package writes for it through the entry points of the package.json. A bare name that several classes have is never guessed: `manifestRef.resolve` answers it with `isUnclear`, and `manifestRef.ofObject(manifest, entry)` gives the reference of an entry. Two classes with the same FQN stay an error (`leyyo doctor`, the start): `@Fqn(FQN)` in two folders gives `velo.shop.Address` twice; write `FQN.sub('shipping')` on one of them, or `FQN.of('ShippingAddress')`. `@Lazy()` and `@Isolated()` classes and entities still need different names, since `leyyo extract` names what it generates after them. A manifest built before this rule has bare names; it is rebuilt, not read differently, and a reader that follows a chain of parents stops at a name it does not find.",
    examples: [
      {
        id: 'manifest-references',
        title: 'Follow an error of the rentals package to the core class it extends',
        intro:
          'The support tools show, next to each error, the class it extends and the package that class comes from. They read the reference with `manifestRef`, never by splitting the string.',
        kind: 'run',
        code: `// tools/support/parents.ts
import { manifestRef } from '@leyyo/cli-manifest';

out('parse fqn', manifestRef.parse('leyyo.core.ConflictError'));
out('parse package', manifestRef.parse('@leyyo/broker/BrokerBase<KafkaClient, Options>'));
out('nameOf', manifestRef.nameOf('@leyyo/core/testing/TestStage'));
out('packageOf', manifestRef.packageOf('@leyyo/core/testing'));
out('a call', manifestRef.parse('PartialType(OrderDto)'));`,
      },
    ],
    nest: 'No counterpart: a NestJS library ships no description of its classes to refer to.',
  },
  {
    id: 'format',
    level: 'extend',
    label: 'The format',
    summary:
      "`dist/leyyo.manifest.json` is JSON with `version` (1, raised when the format changes), `package` (`name`, `version`), `project` (the project group: `leyyo.project` of package.json, else the `{name}` of the `{name}-mono` it is built in), `fqnPrefix`, `namespace` (the prefix and the package name a `defineNamespace()` derived it from, copied into the summary, which `@leyyo/core` reads as the lock of the package), `entries` (one per definition: `kind`, `name`, `fqn`, `file`, `line`, `isExported`, and the fields of its kind: `parent`, `status`, `message`, `params`, `values`, `prefix`, `fields`, `path`, `routes`, `handlers`, `targets`, `repeat`, ...), `classes` (the number of classes per file, for the one-class-per-file rule), `exports` (since `@leyyo/cli-manifest` 2.0.133, what each entry point exports and what importing it costs, below), `usages` (the decorators used on each class and member), `ruleRelations` (what a rule covers or equals) and `deprecations` (the deprecated classes, members, literal values and config keys, each with `since`, `removeIn`, `use`, `deprecatedAt`, `sunset` and whether it has `@Deprecated` and the JSDoc tag; missing when there are none, the deprecating an API page, /deprecating-an-api/). `MANIFEST_FILE` names the path; a reader of your own loads the file of each installed package and uses the types `Manifest` and `ManifestEntry` of `@leyyo/cli-manifest`.\n\n**What an import costs.** `exports` has one object per entry point (`@acme/kit`, `@acme/kit/testing`). The names under `typeOnly` (interfaces, types, the types of literals) are erased by `import type`, so importing them loads nothing; those under `runtime` (classes, enums, functions, constants) are code that is loaded. `interfaces` names the interface exported with a class: `{ SlugToolImpl: 'SlugTool' }`, which the lint rule `leyyo/prefer-interface` reads to suggest the interface. A name that is both, an interface and a constant `Order`, is `runtime`; a name of another package that is exported on without `type` is in neither list, since its sources are not read.",
    examples: [],
    nest: 'No counterpart.',
  },
];
