import type { CliCommand } from './types.ts';

/**
 * The `leyyo-build` bin of `@leyyo/build` (leyyo/cli-mono `workspaces/build/README.md`). Its
 * examples run in the monorepo of the work folder, on its workspace `base`, built first (hidden).
 */
export const COMMAND: CliCommand = {
  name: 'leyyo-build',
  title: 'leyyo-build',
  category: 'build',
  order: 137,
  summary:
    'The build steps a Leyyo package runs: the manifest and llms.md, the assets next to a bundle or as one module for an edge runtime, the GraphQL schema, and the coverage and SBOM it ships.',
  usage: [
    'leyyo-build manifest [dir] [--rename-namespace]',
    'leyyo-build assets <out> [dir] [--allow-dynamic-require "<reason>"] [--allow-renamed-classes "<reason>"]',
    'leyyo-build assets <file> [dir] --module',
    'leyyo-build schema [dir]',
    'leyyo-build coverage [dir] [--summary <file>]',
    'leyyo-build sbom [dir]',
    'leyyo-build lists [dir...] [--check] [--init]',
    'leyyo-build lint [--fix]',
  ],
  details: [
    '`leyyo-build` is the bin of `@leyyo/build`, a dev dependency of every Leyyo package: the steps its `build` script runs after `tsc`, so a CI needs no CLI installed (`npm ci`, `npm run build`). It reads the static manifest through `@leyyo/cli-manifest`, its peer, so a project that builds with it installs neither the engine of the CLI nor its dependencies. Each step has its function for code: `writeManifest(dir)`, `checkNamespace(dir, isRename)`, `bundleAssets.copy` and `bundleAssets.generate`, `graphqlSchema.write(dir)`, `packageCoverage.write(dir, summary?)`, `packageSbom.write(dir)`.',
    '`manifest` writes `dist/leyyo.manifest.json` at the end of every package’s `build`, so the manifest ships with the package (the manifest page), and next to it `dist/llms.md`, the documentation of the package for coding agents. A library (`x-be-component`, `x-js-component`, `x-nj-component`, `x-ng-component`) gets the detailed form, since other applications are coded against it: the README, the public API from the manifest, the use cases that name the package, the pitfalls (the developer errors it throws, with their why and fix, and the capability flags of its drivers) and the signatures of its exports. An application or a monorepo (`x-bare-app`, `x-nest-app`, `x-ng-app`, `x-monorepo`) is used, not coded against, and gets the short form: its name, its version and one paragraph, the package’s `description` or else the first paragraph of its README; a package with no type keyword gets the detailed form and a warning. It fails, writing nothing, while a `@Field()` of the package is still empty (`leyyo fill`). A defect that is known and not fixed yet belongs in the package’s `limits.md` (or `docs/limits.md`), which `llms.md` carries under `### Limits`, so its users read what it breaks. With `LEYYO_BUILD_TODO_FILE` set to the path of a to-do list, `manifest` warns when an open `hot` item of that list (`- [<id>][hot] ...`) names the package and the package has no such file; the warning names the items and never fails the build, and without the key the check is skipped. It also keeps the namespace lock in package.json (`"leyyo": { "namespace": { "prefix", "derivedFrom" } }`): a package renamed so that its derived prefix left the lock fails with `leyyo.core.namespace.changed`, since every FQN of the package would change; keep the old prefix in `src/leyyo/namespace.ts`, or confirm the new one with `--rename-namespace`.',
    '`assets <out>` copies the assets of an application bundled with esbuild (or for a serverless function) next to the bundle: the `dist/assets` of every package the application runs on (its `dependencies` and `peerDependencies`, and theirs) into a folder per package, `<out>/assets/@leyyo/core/i18n/en.json`, which `packageAssets` of `@leyyo/core` reads, and the application’s own `dist/assets` (with its merged `leyyo/types.json`) into `<out>/assets`.',
    'Before copying, `assets <out>` reads the `.js` and `.mjs` files of the bundle (`@leyyo/build` 2.0.75): an ES module bundle that calls `require` through esbuild\'s shim and has no `require` of its own fails the step, copies nothing, and names the fix, the `createRequire` banner of esbuild. Without the step that bundle fails on its first request (`Dynamic require of "node:path" is not supported`), not at the start. A bundle whose only such `require` calls are optional ones inside a `try` passes with `--allow-dynamic-require "<reason>"`; the step prints the reason and refuses the flag without one.',
    'The step also fails when the bundle renamed a class of the application (`@leyyo/build` 2.0.76): Leyyo finds a class by its name, and esbuild renames a class whose name another module uses too (`BikeService2`), or every class when it minifies, unless `keepNames` keeps them. It looks for every class that `types.json` names (the controllers of its handlers, the classes that inject) in the bundle and names the missing ones with the fix, `keepNames: true` (terser: `keep_classnames`). Without the step a lazy controller or a unit fails at its first request, and an eager one answers under the new name, which its logs, config sections and errors carry from then on. An eager bundle that means the new names passes with `--allow-renamed-classes "<reason>"`.',
    '`assets <file> --module` writes the same files as one module, for a runtime without a file system (Cloudflare Workers, Vercel Edge): `<file>` ends with `.js` or `.ts`, and its default export is the map that `BundledAssetSource` of `@leyyo/core` reads (the edge runtimes page). The keys are `<package>/<path>` (the `dist/assets` of every package found), `app/<path>` (the application’s own `dist/assets`), `config/<file>` (the `*.json` files of its `config` folder), `node_modules/<package>/package.json` (so `installed(name)` answers its version), `node_modules/<package>/dist/assets/leyyo/types.json` (the records of a package that has them) and `node_modules/<package>/<path>` (the files a package or the application names in `leyyo.bundleFiles` of its package.json, such as the files of a viewer a route serves). Text stays a string; any other file is base64 in the source and a `Uint8Array` once the module loads. The keys are sorted and the module holds no date, so the same files give the same module: commit it, or write it in the build before bundling. It prints the number of files, their size and the packages; the module counts toward the script size limit of the runtime, and a file read with `fs` from another place, or a package reached only by a `devDependency`, is missing at run time.',
    '`schema` writes `dist/schema.graphql` for a service that is a subgraph of a federated graph and is published to a schema registry from CI: the output of `schemaBuilder` of `@leyyo/graphql` over every `@GraphqlResolver` class the package registers, or with `@leyyo/graphql-federation` in reach the SDL of `graphqlFederation.sdl()` with its federation directives. It imports the package’s built entry in a process of its own, so importing must not start the service. It fails (exit 1, nothing written) when the package has no `@leyyo/graphql` in reach, is not built, fails to load, or has no `@GraphqlQuery`.',
    '`coverage` writes `coverage/leyyo.coverage.json`, the coverage of the last test run on this machine (the package status page reads it; the folder is ignored by git, so the file is never committed, never removed by a build and never in the npm package): the package’s `version` and the `total` of `lines`, `statements`, `functions` and `branches`, each `{ total, covered, skipped, pct }`. It reads Vitest’s `coverage/coverage-summary.json`, which only the `json-summary` reporter writes (add it to `coverage.reporter`), from `--summary <file>`, else from `dir`, else from the nearest folder above it, so a monorepo whose coverage runs at its root needs no flag. It counts only the files of the package (the summary’s file entries below `dir`) and sums them, so each workspace gets its own numbers, never the root’s `total`; `pct` is Istanbul’s, floored to two decimals, `100` when there is nothing to cover. The file holds no date. It fails (exit 1, nothing written) when the package.json has no `version`, there is no summary, the summary is not JSON or not a summary, or it has no file of the package (`coverage not written: <reason>`).',
    'The coverage file lives in `dist`, which `npm run build` empties, so it is written after the last build and the publish takes it with `dist`: `npm run test:coverage`, `npm run build`, `npx leyyo-build coverage` in each published package, then a publish that does not build again. A publish that builds before it publishes (`x:prepublish` of `publish:npm` and `publish:verdaccio`, `commands/mono-publish.cjs`, `leyyo publish`) empties `dist` after the step, so the file does not reach a package published that way.',
    '`sbom` writes `dist/leyyo.sbom.json`, the software bill of materials of the package as CycloneDX 1.6 JSON: the package’s own `dependencies` and `optionalDependencies` and their trees (a dependency’s own dependencies, optional ones and peers), never its `peerDependencies` or `devDependencies`, which the application installs itself. Each component has its package URL (`pkg:npm/%40scope/name@version`, also its `bom-ref`), its license as an SPDX id, expression or name, the hashes of its tarball from the `integrity` of the lockfile and the tarball’s URL; `dependencies` says which component needs which. The versions come from the nearest `package-lock.json` that knows the package (a monorepo’s at its root, workspaces followed through their links), else from the installed tree (`node_modules`, resolved as Node.js resolves it). The file holds no timestamp and no serial number, so the same lockfile writes the same file. It fails (exit 1, nothing written) when the package.json has no name or version, or a dependency that is not optional is neither in the lockfile nor installed (`sbom not written: <reason>`).',
    'The SBOM lives in `dist` too, so it goes where the coverage goes: after the last build, in each published package, before a publish that does not build again. No publish tool runs it yet (the support policy page).',
    '`lists [dir...]` writes what a package has into its `README.md`, between the markers `<!-- lists:start -->` and `<!-- lists:end -->`, each on a line of its own: the environment variables (every key of the config sections, with its type, default, `secret` and aliases; the inherited ones and those of a nested class too, and the default of a secret never shown), the exported error classes (status, base, message), the keys of the developer errors the package makes, and the exported literals. Several folders can be given, so one call covers a monorepo (`npx leyyo-build lists workspaces/*`); `--check` writes nothing, fails and names the stale ones. The dependencies must be installed.',
    '`lint [--fix]` (`@leyyo/build` 2.0.85) is the `lint` script of a Leyyo monorepo, the one `leyyo new` makes too. One ESLint process keeps the type information of every workspace until it ends, so a repository of 71 workspaces ran out of 8 GB. The command keeps each process small: up to 16 workspaces it is one process, the same as `eslint .`; more are linted in parts of at most 16 workspaces, with one more process for the files of the root, side by side, at most half the cores and one for each 4 GB of memory. It uses the ESLint and the config of the project and prints what each process said, one after another. The exit code is the highest of ESLint’s: `1` for errors, `2` when a process could not finish. `projectLint.run(root, { isFix, out })` is the same in code.',
  ],
  options: [
    { name: '[dir]', does: 'the package (or application); the current folder by default' },
    {
      name: '--rename-namespace',
      does: '`manifest`: confirms a new derived namespace prefix after a rename',
    },
    { name: '<out>', does: '`assets`: the folder of the bundle, which gets an `assets` folder' },
    {
      name: '<file> --module',
      does: '`assets`: one module (`.js` or `.ts`) with every file, for `BundledAssetSource`',
    },
    {
      name: '--allow-dynamic-require "<reason>"',
      does: '`assets`: lets a bundle through whose shimmed `require` calls are all optional; the reason is required',
    },
    {
      name: '--allow-renamed-classes "<reason>"',
      does: '`assets`: lets an eager bundle through whose classes took new names on purpose; the reason is required',
    },
    { name: '--fix', does: '`lint`: writes the fixes ESLint can make' },
    {
      name: '--summary <file>',
      does: '`coverage`: Vitest’s `coverage-summary.json`, when it is not in `dir` or above it',
    },
  ],
  tables: [
    {
      id: 'steps',
      title: 'The steps and what they write',
      head: ['Command', 'Writes'],
      rows: [
        [
          '`leyyo-build manifest [dir] [--rename-namespace]`',
          '`dist/leyyo.manifest.json` and `dist/llms.md`',
        ],
        [
          '`leyyo-build assets <out> [dir]`',
          'the assets of the application and its packages next to a bundle',
        ],
        [
          '`leyyo-build assets <file> [dir] --module`',
          'the same files as one module, for a runtime without a file system',
        ],
        ['`leyyo-build schema [dir]`', '`dist/schema.graphql`'],
        ['`leyyo-build coverage [dir] [--summary <file>]`', '`coverage/leyyo.coverage.json`'],
        ['`leyyo-build sbom [dir]`', '`dist/leyyo.sbom.json`, CycloneDX 1.6'],
        ['`leyyo-build lists [dir...] [--check]`', 'the lists in `README.md`'],
        [
          '`leyyo-build lint [--fix]`',
          'nothing: ESLint over the project, in parts when it is large',
        ],
      ],
    },
  ],
  examples: [
    {
      id: 'cli-leyyo-build-manifest',
      title: 'The manifest and llms.md of a package',
      intro:
        'The last step of the `build` script of every package; here run by hand on the built workspace `base`.',
      prepare: ['npm run build -w workspaces/base > /dev/null 2>&1'],
      commands: [
        'npx leyyo-build manifest workspaces/base',
        'ls workspaces/base/dist | grep -E "^(leyyo\\.manifest\\.json|llms\\.md)$"',
      ],
    },
    {
      id: 'cli-leyyo-build-assets-module',
      title: 'The assets as one module, for an edge runtime',
      intro:
        'Every file the package and the packages it runs on ship, in one module that `BundledAssetSource` reads.',
      prepare: ['npm run build -w workspaces/base > /dev/null 2>&1'],
      commands: [
        'npx leyyo-build assets assets.gen.js workspaces/base --module',
        'grep -o -E \'^  "[^"]+":\' assets.gen.js | head -5',
      ],
      cleanup: ['rm -f assets.gen.js'],
      maxLines: 20,
    },
  ],
  errors: [
    { key: 'leyyo.core.namespace.changed', when: 'the derived namespace prefix left the lock' },
  ],
  related: ['build', 'publish', 'fill'],
  see: [
    { href: '/manifest/', label: 'The manifest of a package' },
    { href: '/edge-runtimes/', label: 'Edge runtimes' },
    { href: '/package-status/', label: 'Package status' },
    { href: '/support-policy/#sbom', label: 'The SBOM of a package' },
  ],
  nest: 'Nest CLI builds with `nest build` (tsc, swc or webpack); it writes no manifest, no assets module, no coverage file and no SBOM.',
};
