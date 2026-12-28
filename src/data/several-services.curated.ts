/**
 * The several services in one project page (`/several-services/`): one package with an entry per
 * service, each started by its own process, sharing the package's code, `types.json` and assets.
 * The facts are those of `@leyyo/core` 2.0.300 (the README, "Shipped files"; common-t2238 of
 * `workspaces/core/test/assets.test.ts`; common-2236) and of `@leyyo/cli-runner` (its README, the
 * lazy modules of a package with several entries). The examples quote the files of such a
 * project (`kind: 'code'`); nothing on this page is run.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

const CORE = 'common-mono workspaces/core/README.md "Shipped files"; test common-t2238';
const RUNNER = 'cli-mono workspaces/runner/README.md, the lazy modules of several entries';

export const SEVERAL_SERVICES_SECTIONS: readonly PiiSink[] = [
  {
    id: 'entries',
    level: 'build',
    label: 'The entries and their lazy modules',
    summary:
      'The entries are the files that `main`, `exports` (every condition but `types`) and `bin` of the package.json name, read as their sources: `./dist/catalog/main.js` is `src/catalog/main.ts`. With several entries `leyyo extract` writes one lazy module per entry, `src/leyyo/gen/lazy.<entry>.ts`, with the parts of a file below a folder joined by `-` (`src/leyyo/gen/lazy.catalog-main.ts`), and each entry imports its own: the server mounts every lazy controller of the modules an entry imports, so a module holds only what its entry runs. A package with one entry, or none, keeps the one `src/leyyo/gen/lazy.ts`.',
    examples: [
      {
        id: 'several-services-entries',
        title: 'Two entries in the package.json',
        intro:
          'The catalog and the orders of Velo in one package: `exports` names both entries, and `npm run build` writes both into `dist`.',
        source: RUNNER,
        kind: 'code',
        result:
          '`leyyo extract` writes `src/leyyo/gen/lazy.catalog-main.ts` and `src/leyyo/gen/lazy.orders-main.ts`; each holds the lazy classes its entry reaches through its imports.',
        code: `// package.json (the part that names the entries)
{
  "exports": {
    "./catalog": "./dist/catalog/main.js",
    "./orders": "./dist/orders/main.js"
  }
}`,
      },
    ],
    nest: 'Each app of the monorepo has its own `main.ts`, `tsconfig.app.json` and entry in `nest-cli.json`; a module is imported where it is used.',
  },
  {
    id: 'assets',
    level: 'scale',
    label: 'One `dist/assets` for every service',
    summary:
      'An application reads its shipped files (texts, settings, `types.json`, the files of `config/`) from `assets` next to its main script, else from the nearest `assets` above it in the same package, up to the folder of its package.json (since `@leyyo/core` 2.0.300). So `dist/catalog/main.js` and `dist/orders/main.js` share the one `dist/assets` that `npm run build` copies from `src/assets`, and one image starts either service with its own command. When no `types.json` is found, the start names the file it looked for in the fix of its developer error.',
    examples: [
      {
        id: 'several-services-image',
        title: 'One image, two commands',
        intro:
          'The image of the package holds `dist` once; the Deployment of each service runs its own entry, with its own port.',
        source: CORE,
        kind: 'code',
        result:
          'both processes read `dist/assets/leyyo/types.json`: the catalog finds it one folder up from `dist/catalog/main.js`, the orders from `dist/orders/main.js`.',
        code: `# the container of the catalog
command: ['node', 'dist/catalog/main.js']

# the container of the orders
command: ['node', 'dist/orders/main.js']`,
      },
    ],
    nest: 'Each app is built into `dist/apps/<name>` with the assets its `nest-cli.json` entry lists, so shared files are listed or copied per app.',
  },
  {
    id: 'elsewhere',
    level: 'extend',
    label: 'Assets that live elsewhere: `packageAssets.useAppDir`',
    summary:
      'Only when the assets are neither next to the main script nor above it in the package (a bundler that writes one file somewhere else, a script started from another folder) does the application name the folder, with `packageAssets.useAppDir(dir)` of `@leyyo/core` before the start. Without a file system it gives the bundled files instead (`packageAssets.useSource(new BundledAssetSource(files))`, on the page of edge runtimes).',
    examples: [
      {
        id: 'several-services-app-dir',
        title: 'A bundle that keeps its assets beside it',
        intro:
          'The bundle of the orders is written to `build/orders.js`, its assets to `build/assets`.',
        source: CORE,
        kind: 'code',
        result: 'the start reads `build/assets/leyyo/types.json`.',
        code: `// src/orders/main.ts
import path from 'node:path';
import { packageAssets } from '@leyyo/core';

packageAssets.useAppDir(path.join(import.meta.dirname, 'assets'));`,
      },
    ],
    nest: 'The paths of assets are set per app in `nest-cli.json` (`assets`, `outDir`).',
  },
];
