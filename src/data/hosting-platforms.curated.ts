/**
 * The hosting platforms page (`/hosting-platforms/`): `@leyyo/platform` of leyyo/server-mono, the
 * platforms Leyyo runs on and those it cannot as data, the preset of each container platform and
 * the warning of the start. The examples read `platformCatalog` and `platformCheck` as they are,
 * so the tables of the page are the package's own data; they run one process each
 * (`npm run examples:generate hosting-platforms`, `isolate`, since a preset marks its process), and their
 * outputs go into `hosting-platforms.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const PLATFORMS_SECTIONS: readonly PiiSink[] = [
  {
    id: 'catalog',
    principles: ['single-source'],
    level: 'build',
    label: 'Where a service runs',
    summary:
      '`platformCatalog` of `@leyyo/platform` is one list of the hosting platforms, each a `PlatformEntry`: its `id` (kebab case), its `name`, its `kind` (`PlatformKind`, `PlatformKindItems`: `function`, `edge`, `runtime`, `container`), its `support` (`PlatformSupport`, `PlatformSupportItems`: `supported`, `unsupported`), the `packageName` an application runs there with, the environment `variable` that shows the platform, its `deployFiles` (the platform’s own files in a project folder: `fly.toml`; `Procfile`, `heroku.yml`; `railway.json`, `railway.toml`; `render.yaml`), its `preset`, the `reason` it is not supported, a `note` for the deployment and `docs`, the page of the platform’s own documentation the entry was checked against. The package’s README, this page, the package catalog and the CLI read this list instead of keeping lists of their own, so a platform is added, or its support changed, in one place. `@leyyo/server` imports `@leyyo/platform`, its peer dependency, so every server package (`@leyyo/server-node`, `-express`, `-fastify`, `-koa`, `-hono`, `-elysia`, `-fetch` and the clouds) runs its start check and none imports it itself. A function platform has its own page (serverless functions), and so have the edge runtimes.',
    examples: [
      {
        id: 'platforms-catalog',
        title: 'Every platform, and the package to run there with',
        intro:
          'Velo’s platform team was asked, for the third time, whether a service can move to Fly.io, and whether Fastly Compute would do for the edge. The answer is data of the package now: the list below is printed from `platformCatalog` as it is installed.',
        kind: 'run',
        logs: false,
        code: `import { platformCatalog } from '@leyyo/platform';

out('supported', platformCatalog.filter((p) => p.support === 'supported').map((p) => \`\${p.name} (\${p.kind}): \${p.packageName}\`));
out('by kind', Object.fromEntries(['function', 'edge', 'runtime', 'container'].map((kind) => [kind, platformCatalog.filter((p) => p.kind === kind).length])));`,
      },
    ],
    nest: 'No such list in NestJS: where it runs is found in the adapters (`@nestjs/platform-express`, `-fastify`), community packages per platform and their issue trackers.',
  },
  {
    id: 'unsupported',
    principles: ['fail-fast'],
    level: 'build',
    label: 'Where it cannot run, and why',
    summary:
      'A platform Leyyo does not run on is in the catalog too, with its `reason`, so the answer is found before a week of trying. Three edge platforms are there today: none of them runs Node.js or the Fetch-based server of `@leyyo/server-fetch`, since they run WebAssembly or an engine of their own, without `node:` modules. An entry changes when the platform does; `docs` names the page it was checked against.',
    examples: [
      {
        id: 'platforms-unsupported',
        title: 'The three edge platforms that are out, in their own words',
        intro:
          'A team at Velo had started a proof of concept on Fastly Compute before asking. The reasons are printed from the catalog here, with the page each was checked against.',
        kind: 'run',
        logs: false,
        code: `import { platformCatalog } from '@leyyo/platform';

out('unsupported', platformCatalog.filter((p) => p.support === 'unsupported').map((p) => ({ name: p.name, kind: p.kind, reason: p.reason, docs: p.docs })));`,
      },
    ],
    nest: 'Found by trying: an adapter that fails to bundle or to start on the platform.',
  },
  {
    id: 'presets',
    principles: ['secure-by-default'],
    level: 'scale',
    label: 'The preset of a container platform',
    summary:
      "A container platform puts a proxy in front of the application, and each writes the client’s address into a header of its own. The preset of the platform, imported once in the entry module (`import '@leyyo/platform/fly';`), gives `config.preset` of `@leyyo/core` the name of that header, for `@leyyo/caller-ip`: Fly.io, Heroku, Railway and Render have one. The values stand under every source, so the environment of a deployment still changes them.\n\n**No preset trusts a proxy.** `@leyyo/caller-ip` believes these headers only from the addresses of `CALLER_IP_TRUSTED_PROXIES`, and none of these platforms publishes the addresses its proxy connects from (checked 2026-12-17). A guessed range would let any client that reaches the application choose its own address, so a preset names the header and nothing more: the deployment sets `CALLER_IP_TRUSTED_PROXIES` to the address the proxy connects from, as the application sees it. Until then the caller of every call is the proxy.\n\n**Private networks.** Calls over a platform’s private network (Railway, Render, Fly) do not pass its proxy and may carry any of these headers: trust only the proxy’s address, never the private range.\n\n**Without a preset.** Plain servers and managed Kubernetes (Akamai Cloud, and every cloud like it) have no proxy of the platform; whatever stands in front, a load balancer or an Ingress, is the deployment’s to name and to trust, as on the reading headers page.",
    examples: [
      {
        id: 'platforms-presets',
        title: 'What each preset gives, and where it comes from',
        intro:
          'On Fly.io every rider of Velo came from the same address, the proxy’s, so the rate limit by address stopped everyone at once. The preset names the header Fly’s proxy writes; the list below is every preset of the catalog with its values and the page of the platform that backs them.',
        kind: 'run',
        logs: false,
        code: `// src/main.ts: once, in the entry module
import '@leyyo/platform/fly';
import { platformCatalog, platformCheck } from '@leyyo/platform';

out('applied', { fly: platformCheck.isPresetApplied('fly'), heroku: platformCheck.isPresetApplied('heroku') });
out('presets', platformCatalog.filter((p) => p.preset !== undefined).map((p) => ({ platform: p.name, module: p.preset!.module, gives: p.preset!.values, source: p.preset!.source })));`,
      },
    ],
    nest: "`app.set('trust proxy', ...)` of Express, set per deployment from a blog post or the platform’s docs; a hop count or `true` there trusts whoever sends the header.",
  },
  {
    id: 'warning',
    principles: ['fail-fast'],
    level: 'scale',
    label: 'A platform seen, a preset forgotten',
    summary:
      '`@leyyo/server` imports `@leyyo/platform`, so whichever server package the application runs on, its start looks once for the variable of every platform, whatever the number of its servers: `platformCheck.detect()` gives the platforms whose `variable` is set and not empty (`FLY_APP_NAME`, `DYNO`, `RAILWAY_ENVIRONMENT_NAME`, `RENDER`, and those of the function platforms). A platform with a preset that the application did not import is a developer warning, once per platform, `leyyo.platform.preset.missing`: its proxy’s header would never be read. Nothing is stopped, since the service still answers; the warning carries the fix (the import, and `CALLER_IP_TRUSTED_PROXIES`). `platformCheck.check(env)` runs the same check on variables of your own and answers the platforms warned of, `platformCheck.find(id)` gives an entry by its id, and `platformCheck.isPresetApplied(id)` tells whether a preset was imported. A platform without a variable is never found.\n\n**The preset imported, the work not done.** Two more developer warnings follow on a platform seen by its variable. `leyyo.platform.proxy.untrusted`: the preset is imported but `CALLER_IP_TRUSTED_PROXIES` is not set, so the address of every caller is still the proxy’s; it names the key. The key counts as set when the environment has it or the loaded config has a value for it from any source. `leyyo.platform.preset.unread`: the preset is imported but `@leyyo/caller-ip`, the only reader of its header, is not loaded in the process, so the preset changes nothing; install and import `@leyyo/caller-ip`, or remove the preset. Off the platform, on a developer machine where its variable is not set, nothing is warned, also with the preset imported.\n\n**Before the deploy.** `leyyo doctor` names the same three keys from the sources, seeing a platform by the `deployFiles` of its entry as well as by its variable; `leyyo new --platform` writes the preset’s reader, `src/caller-ip.ts` with `@leyyo/caller-ip` and its country lookup off (`CALLER_IP_GEO=false` as a `config.preset`; `CALLER_IP_GEO=true` turns it on, about 100 MB of address data on the first lookup), so a new application does not start with `preset.unread` (both on the CLI pages).',
    examples: [
      {
        id: 'platforms-warning',
        title: 'Deployed to Railway without its preset',
        intro:
          'A new service of Velo went to Railway from the template of another platform. The start sees Railway’s variable and no preset, and says so once; the check is run here on variables given by hand, as the start runs it on the process’s own.',
        kind: 'run',
        logs: true,
        code: `import { platformCheck } from '@leyyo/platform';

// what the start does, here with the variables Railway sets
const env = { RAILWAY_ENVIRONMENT_NAME: 'production' };
out('seen', platformCheck.detect(env).map((p) => p.name));
out('warned of', platformCheck.check(env).map((p) => ({ platform: p.id, preset: p.preset?.module })));
out('on a laptop', platformCheck.detect({}).map((p) => p.name));`,
      },
    ],
    nest: 'Nothing checks it: a forgotten `trust proxy` shows as one address in the logs and a rate limit that stops everyone.',
  },
  {
    id: 'api',
    level: 'extend',
    label: 'What the package exports',
    summary:
      '`@leyyo/platform`: `platformCatalog` (the list), `platformCheck` (`find`, `detect`, `isPresetApplied`, `check`; its type is `PlatformCheck`), the literals `PlatformKindItems` and `PlatformSupportItems` with their types `PlatformKind` and `PlatformSupport`, and the types `PlatformEntry` and `PlatformPreset` (`module`, `values`, `source`). The presets are modules of their own, imported for their effect: `@leyyo/platform/fly`, `@leyyo/platform/heroku`, `@leyyo/platform/railway`, `@leyyo/platform/render`. Install: `npm install @leyyo/platform @leyyo/core`. The package is experimental: it has no stability promise yet, and its list grows with every platform that is checked.',
    examples: [],
    nest: 'None.',
  },
];
