import type { CliCommand } from './types.ts';

export const COMMAND: CliCommand = {
  name: 'new',
  title: 'leyyo new',
  category: 'code',
  order: 50,
  summary:
    'Creates a Leyyo application that answers GET /hello, with its test, its scripts and the files coding agents read; `--mono` creates a library monorepo instead.',
  usage: [
    'leyyo new <name> [--template crud|scheduler|serverless|events] [--platform fly|heroku|railway|render] [--mono] [--scope @x] [--github <org>] [--doc "<text>"] [--fqn x.y] [--no-git] [--no-install] [--no-banner]',
    'npm create @leyyo <name>',
    'npm create @leyyo .',
  ],
  details: [
    'By default one application, `<name>`: `src/main.ts` applies `src/leyyo/attach.ts` and starts the lifecycle, `src/leyyo/attach.ts` (`BaseAttach` of `@leyyo/core`, cli 2.0.184) adds the HTTP server on the port the server reads itself (`ServerConfig` of `@leyyo/server`: `SERVER_PORT`, else `PORT`, 1 to 65535, 8040 by default; checked when the config loads, so a bad value fails the start with `ConfigLoadError` naming `SERVER_PORT`), `src/hello.controller.ts` answers `GET /hello`, `src/leyyo/namespace.ts` holds its namespace (derived from the package name and locked in package.json), and `test/hello.test.ts` calls the controller on the test kit. `npm run dev` runs `leyyo extract --watch --run "<command>"`, which starts the application with tsx and starts it again after each write of the records; the server ends with npm, however npm is stopped (Ctrl-C, `SIGTERM`, a closed terminal, a `SIGKILL`; the dev server of the leyyo extract page), `npm test` runs `leyyo extract` and Vitest, `npm run build` builds into `dist/` and `npm start` runs the build, building first a checkout without `dist/main.js` (its `prestart`, since `@leyyo/cli` 2.0.173). `npm run check` starts with `leyyo extract --check`, the step a CI runs, so a stale `types.json`, `src/leyyo/gen/lazy.ts` or `src/leyyo/gen/models.ts` fails it instead of being written quietly by `npm test`; `npm run fix` starts with `leyyo extract`; the commit hook `.githooks/pre-commit` runs `npx --no leyyo extract --check`, and the `prepare` script points `core.hooksPath` to `.githooks` on `npm install` (`git init` sets it too). `src/leyyo/gen/lazy.ts` starts empty, is imported first by `src/main.ts` and is left out of Prettier. Its keywords `typescript` and `x-bare-app` mark it as an application, so `leyyo start` and `leyyo run` find it. TypeScript, ESLint, Prettier, Vitest, `.nvmrc` and `.editorconfig` are set up; `AGENTS.md` tells a coding agent how the project is built, and `CLAUDE.md` and `.cursor/rules/leyyo.mdc` point to it, so an agent reads the same rules.',
    '`--template` starts the application with a use case instead of `GET /hello`, running end to end with nothing to install or run besides npm, each with its tests and a README naming the production setup: `crud` an entity `Note` on SQLite with the routes of `@leyyo/entity-http` (`/notes`), `scheduler` a job of `@leyyo/scheduler` timed by croner and `POST /reports/run` that runs it, `serverless` the handler of `@leyyo/server-aws` for AWS Lambda (`dist/handler.handler`, no `dev` or `start`). `events` (cli 2.0.152) publishes `orders.order-placed` to NATS JetStream (`@leyyo/broker-nats`) through a `@Producer` on `POST /orders`, a `@Listener` writes a receipt for each order, and `GET /receipts` shows them. It is the one template that needs a server: the container `ly-nats` at `127.0.0.1:44222`, the servers of `BROKER_NATS_SERVERS` in its `.env`. `src/broker.check.ts` runs before the broker opens and stops the start when no server answers, with `<name>.broker.not-running` and the command to start the container (`docker start ly-nats`). Its tests run on the memory broker of `@leyyo/broker/testing`, which `main.ts` never imports; another broker changes two files (`src/broker.ts`, `src/broker.check.ts`).',
    '`--platform <id>` (cli 2.0.155) prepares the application for a platform with a preset in `platformCatalog` of `@leyyo/platform`; the CLI keeps no list of its own. `src/main.ts` imports the preset, then `./caller-ip.ts`, before `./leyyo/attach.ts`; `src/caller-ip.ts` adds `CallerIp` of `@leyyo/caller-ip` for every call (`pipeline.use(registry.get(CallerIp))`), the only reader of the header the preset names, so the start does not warn `leyyo.platform.preset.unread` (cli 2.0.158). `@leyyo/platform` and `@leyyo/caller-ip` join the dependencies at the registry’s latest versions, and the README gets a section `Deploying to <platform>` on the reader, `CALLER_IP_TRUSTED_PROXIES` and `CALLER_IP_GEO`.',
    "`src/caller-ip.ts` also calls `config.preset({ CALLER_IP_GEO: 'false' })`: `@leyyo/caller-ip` looks up the country and time zone by default, and its address data takes about 100 MB on the first lookup, which a new application on a small instance should not load unasked. With it off no address data is loaded at all; a deployment that sets `CALLER_IP_GEO=true` turns it on, since its environment wins over a preset. It is in code, not in `.env`, because `.env` is the machine’s settings and is never deployed. It goes with every template whose application keeps `@leyyo/server-node`, so not with `serverless`; that, `--mono` and a platform without a preset are `leyyo.cli.new.invalid-option`, naming the platforms.",
    '`--mono` creates the library monorepo `<name>-mono` with one workspace, `base`, which becomes the package `@scope/<name>`: the root carries TypeScript, ESLint with the rules of `@leyyo/cli-eslint` (`leyyo/no-enum`, `leyyo/prefer-interface` and `@typescript-eslint/consistent-type-imports` as errors; the config of an application has the first and the last), Prettier, Vitest (with a `dist` mode that tests the build), knip, the `.githooks/pre-commit` hook that checks the versions of a commit, a README with its banner and a CONTRIBUTING, with the scripts `leyyo doctor` expects.',
    'Both write files, run `git init` and then `npm install`, whose `prepare` script runs `leyyo extract`, as `nest new` installs (since `@leyyo/cli` 2.0.180 and `@leyyo/create` 2.0.122; before, neither installed); `--no-install` leaves the install to you, and the next steps are printed. There is no default scope or GitHub organization: what is left out stays out of package.json. `npm create @leyyo <name>` (the package `@leyyo/create`) does the same without the CLI installed. `npm create @leyyo .` makes the project in the current folder itself, named after the folder, next to the files there (`docs/`, `.npmrc`, a `.git`, which it keeps); it writes over none, and fails with `leyyo.cli.new.exists` naming the files of the template that are already there.',
  ],
  options: [
    {
      name: '<name>',
      does: 'kebab-case: the folder and the package; with `--mono` the name without `-mono` (`velo` makes `velo-mono`)',
    },
    {
      name: '--template <name>',
      does: 'a use case instead of `GET /hello`: `crud`, `scheduler`, `serverless` or `events`',
    },
    {
      name: '--platform <id>',
      does: 'imports the preset of a platform (`fly`, `heroku`, `railway`, `render`), adds `@leyyo/caller-ip` as its reader with the country lookup off, and adds its deploy notes to the README',
    },
    {
      name: '--mono',
      does: 'a library monorepo with its base workspace instead of an application',
    },
    { name: '--scope @x', does: 'the npm scope of the package' },
    {
      name: '--github <org>',
      does: 'the GitHub organization of the repository, for `repository`, `bugs` and `homepage`',
    },
    { name: '--doc "<text>"', does: 'the description of the package' },
    {
      name: '--fqn x.y',
      does: 'the FQN prefix; derived from the scope and the name when left out',
    },
    { name: '--no-git', does: 'no `git init`' },
    {
      name: '--no-banner',
      does: 'no ASCII banner in the READMEs; with it, the name of the package stands at the top of each README in the Colossal font (cli 2.0.197)',
    },
  ],
  examples: [
    {
      id: 'cli-new',
      title: 'An application',
      intro: 'Every file it writes, and the controller and the test it starts with.',
      cwd: '.',
      commands: [
        'leyyo new rentals-api --scope @velo --doc "The rentals API of velo"',
        'find rentals-api -type f -not -path "*/.git/*" | sort',
      ],
      files: [
        'rentals-api/package.json',
        'rentals-api/src/main.ts',
        'rentals-api/src/hello.controller.ts',
        'rentals-api/test/hello.test.ts',
      ],
      cleanup: ['rm -rf rentals-api'],
    },
    {
      id: 'cli-new-mono',
      title: 'A library monorepo beside the first',
      intro: 'With `--mono`: the root and its base workspace.',
      cwd: '.',
      commands: [
        'leyyo new fleet --mono --scope @velo --github velo-bikes --fqn velo.fleet --doc "The fleet of velo"',
        'find fleet-mono -type f -not -path "*/.git/*" | sort',
      ],
      files: ['fleet-mono/package.json', 'fleet-mono/workspaces/base/package.json'],
    },
  ],
  related: ['generate', 'doctor', 'commit'],
  nest: '`nest new <name>` creates one application with its module, controller and service, and runs the package manager; there is no file for coding agents.',
};
