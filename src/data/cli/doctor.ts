import type { CliCommand } from './types.ts';

export const COMMAND: CliCommand = {
  name: 'doctor',
  title: 'leyyo doctor',
  category: 'health',
  order: 160,
  summary:
    'Checks the project against the mechanical rules and the rules read from the sources, and fixes what it can.',
  usage: ['leyyo doctor [--fix]', 'leyyo-all doctor'],
  details: [
    'The rules a person forgets and a machine never does. In package.json: exactly one type keyword (`x-be-component`, `x-ng-app`, ...), the ISC license, `repository`, `bugs`, `homepage`, `author`, the scripts of the `leyyo new` templates and no forbidden ones. In the folder: `.gitignore`, the pre-commit hook, `.nvmrc`, the banners, `src/assets`, no `commands/` scripts, the package guard of every package. Each problem names its rule (`g:npm.5.5`, `g:key.2.2.1`) and its file.',
    'It reads the project without running it (`staticProject`, cli 2.0.166): every check that reads a config key or asks whether a package is loaded sees the same sources. A key is found where `config.load` of `@leyyo/core` would find it, the strongest first: a fixed `config.preset`, the variables of the run, the `.env` of the project, `config/<environment>.json`, `config/default.json`, the files of other environments, a plain `config.preset`; a value given by section path in a file of `config/` is found through `configPath` and `keyCase` of the config sections in the manifests. What only a run shows (a computed preset, `config.useSources(...)`, a config package) is named as not seen statically, and a key is never reported as missing while such a source exists. ESLint runs in a process beside the other checks and each package is parsed once, so a run takes about as long as ESLint needs to load the project’s config: about 2 s for a monorepo of 9 packages, under 1 s for an application (cli-mono itself: 15.3 s before, 1.7 s now).',
    'A file of a dependency that cannot be read (its `package.json`, `leyyo.manifest.json` or `types.json` is no JSON) is skipped and every other check runs: `doctor` answers it as the warning `leyyo.cli.unreadable` with the package, the file, the line and the fix (install it again, or build it when it is linked), and every other command logs the same warning when it ends; no command fails on it. A broken `package.json` of the project itself is the error `leyyo.cli.project.broken-json`, with its file and line.',
    'A package whose built manifest has no `dist/leyyo.summary.json` beside it, or one that differs from it, is named (rule `cli.3.5`): a running service reads only the summary at its start, so a stale one starts it with the wrong namespace or project. The fix is the build, which always writes both files.',
    'From the manifests: missing texts of errors and literals, duplicate FQNs across the packages, decorators on the wrong target, repeated, or without the class decorator they need, imports in lifecycle hooks nothing waits for, the open items of a NestJS conversion and the empty `@Field()` types of `leyyo fill`. Then it runs the `leyyo/*` rules of `@leyyo/cli-eslint` with the project’s own ESLint (file names per stereotype, topics, the keys of developer errors, the size of classes, an enum where a literal would do, a class imported as a type while its package exports the interface): a finding at `error` fails it, one at `warn` is a recommendation. With them it runs `@typescript-eslint/consistent-type-imports`, which finds a value import of a name used only as a type: at the project’s level, or as a recommendation when its config has typescript-eslint but says nothing of the rule. `--fix` never changes these imports.',
    'Every published library of the leyyo scope says its stability once: exactly one keyword in package.json, `stable` or `experimental`, and one README line under the keyword lines that says the same, `Stability: stable — follows semantic versioning from 1.0.` or `Stability: experimental — 0.x, no stability promise yet.` (rule `key.1.7`; the support policy page says what each promises). A private package or an application carries none. `--fix` sets a missing keyword from the package’s role in its sources: a driver (its `src` declares a `{Provider}{Driver}Setup` data source setup class, or a `class X extends <Area>Provider`) is `experimental` unless it is one of the six stable drivers (`@leyyo/broker-kafka`, `@leyyo/cache-redis`, `@leyyo/sql-postgres`, `@leyyo/server-node`, `@leyyo/server-express`, `@leyyo/server-fastify`); a base, a `-types` package, a `-testing` package (the shared suites of a monorepo) and a single package are `stable`; anything else is reported as one to set by hand. A keyword already there is never overridden (two keywords are replaced), and the README line is written from the keyword. `leyyo new --mono` marks the base workspace `stable`.',
    'In an application of your own (a single package outside `@leyyo`, such as the one `leyyo new` makes) it checks what that project needs: `.gitignore` covering `node_modules/`, `dist/` and `.env`, the lock file not ignored, `.nvmrc`, the sources, and the three files of `leyyo extract`: `src/assets/leyyo/types.json`, the lazy module `src/leyyo/gen/lazy.ts` and the lookup and ref types `src/leyyo/gen/models.ts`. One that is missing or out of date, also a module edited by hand, is a warning under `leyyo.cli.gen`, since a stale lazy module would start the `@Lazy()` classes by their old declaration; `--fix` writes them with one run of `leyyo extract`. The scripts of package.json are yours there and are never touched. It also hints at a class whose leyyo decorators are all on its instance members (a DTO of `@Field`s, a plain class with a `@Deprecated()` method): the warning `leyyo.cli.member-only-class`. The core links such a class when its first instance is made, so the checks of the start (variants, deprecations) never see it; a class decorator (`@Fqn(FQN)`, `@Dto()`) or a leyyo decorator on a static member links it at its definition. With `debug` on for `leyyo.core.MemberOnlyReport`, the start writes one line, `member-only classes not known at start`, naming the classes the manifests know and the start never linked.',
    'An application that deploys to a platform with a preset in `platformCatalog` of `@leyyo/platform` (cli 2.0.155) gets the warnings of `leyyo.cli.platform`. The platform is seen by a deployment file (`deployFiles` of its `PlatformEntry`: `fly.toml`, `Procfile`, `heroku.yml`, `railway.json`, `railway.toml`, `render.yaml`; the CLI keeps no list of them, cli 2.0.158), by its variable in the environment or by the import of its preset. Each warning says of the sources what a start warning of `@leyyo/platform` says of the running process, and names its key.',
    '`leyyo.platform.preset.missing`: a platform seen by a file or its variable, and no source imports its preset; `--fix` writes the import into `src/main.ts` once `@leyyo/platform` is a dependency. `leyyo.platform.preset.unread`: a source imports a preset and none imports `@leyyo/caller-ip`, the only reader of its header (the message adds `leyyo add @leyyo/caller-ip` when it is not a dependency either); add it and `pipeline.use(registry.get(CallerIp))` or `@CallerIp()`, or remove the preset. A type import does not count. `leyyo.platform.proxy.untrusted`: a platform seen, and `CALLER_IP_TRUSTED_PROXIES` neither named in one of its deployment files nor set in the environment, since no preset trusts a proxy and the caller’s address is the proxy’s until then; set it to the address or range the proxy connects from, never the platform’s whole private range.',
    '`--fix` fixes only the first of them: where the reader goes and the proxy’s address are the application’s and the deployment’s. A dashboard or a secret store of the platform, a config file and a `config.preset` are not seen, so there the reminder of `CALLER_IP_TRUSTED_PROXIES` stays; a `@leyyo/caller-ip` that only another package loads is not seen either.',
    '`--fix` fixes what is mechanical (the license, the repository fields, the scripts, a missing banner or `.gitkeep`, a stability keyword it can tell and the README line) and lists the rest for a person. `leyyo-all doctor` runs it in every project of the cluster.',
  ],
  options: [{ name: '--fix', does: 'fixes what it can, then reports what is left' }],
  examples: [
    {
      id: 'cli-doctor',
      title: 'A package.json someone edited by hand',
      intro:
        'A new monorepo is healthy; then the license, the repository and the type keyword of its package are broken, and `--fix` mends what it can.',
      mayFail: true,
      cwd: 'xx-depot-mono',
      prepare: [
        'cd .. && leyyo new depot --mono --scope @velo --github velo-bikes >/dev/null && rm -rf xx-depot-mono && mv depot-mono xx-depot-mono',
      ],
      commands: [
        'leyyo doctor',
        `node -e "const f='workspaces/base/package.json';const p=require('./'+f);p.license='MIT';delete p.repository;p.keywords=p.keywords.filter((k)=>k!=='x-be-component');require('fs').writeFileSync(f,JSON.stringify(p,null,2))"`,
        'leyyo doctor',
        'leyyo doctor --fix',
      ],
      cleanup: ['cd .. && rm -rf xx-depot-mono'],
    },
    {
      id: 'cli-doctor-app',
      title: 'The application of `leyyo new`',
      intro:
        'A new application before its first `npm run dev` or `npm test` has no `types.json` yet, which `leyyo doctor` recommends writing; then its `.gitignore` loses `.env`, which is a problem, and `--fix` mends both.',
      mayFail: true,
      cwd: 'xx-doctor-app',
      prepare: [
        'cd .. && leyyo new doctor-app >/dev/null && rm -rf xx-doctor-app && mv doctor-app xx-doctor-app && cd xx-doctor-app && npm install --silent >/dev/null 2>&1',
      ],
      commands: [
        'leyyo doctor',
        `node -e "const fs=require('fs');fs.writeFileSync('.gitignore',fs.readFileSync('.gitignore','utf8').split('\\n').filter((l)=>l.trim()!=='.env').join('\\n'))"`,
        'leyyo doctor',
        'leyyo doctor --fix',
      ],
      cleanup: ['cd .. && rm -rf xx-doctor-app'],
    },
  ],
  errors: [
    {
      key: 'leyyo.cli.doctor.problems',
      when: 'problems are left; each is logged with its rule and file',
    },
  ],
  related: ['fill', 'convert', 'editor', 'new', 'all'],
  see: [{ href: '/support-policy/#stability', label: 'Stable and experimental' }],
};
