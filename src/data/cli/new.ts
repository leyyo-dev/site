import type { CliCommand } from './types.ts';

export const COMMAND: CliCommand = {
  name: 'new',
  title: 'leyyo new',
  category: 'code',
  order: 50,
  summary:
    'Creates a Leyyo application that answers GET /hello, with its test, its scripts and the files coding agents read; `--mono` creates a library monorepo instead.',
  usage: [
    'leyyo new <name> [--mono] [--scope @x] [--github <org>] [--doc "<text>"] [--fqn x.y] [--no-git] [--no-banner]',
    'npm create @leyyo <name>',
    'npm create @leyyo .',
  ],
  details: [
    'By default one application, `<name>`: `src/main.ts` starts the lifecycle, `src/app-setup.service.ts` attaches the HTTP provider at the bootstrap on the port of `src/config/prj.config.ts` (`PRJ_PORT`, else `PORT`, 1 to 65535, 3000 by default; checked when the config loads, so a bad value fails the start with `ConfigLoadError`), `src/hello.controller.ts` answers `GET /hello`, `src/namespace.ts` holds its namespace (derived from the package name and locked in package.json), and `test/hello.test.ts` calls the controller on the test kit. `npm run dev` runs `leyyo gen --watch --run "<command>"`, which starts the application with tsx and starts it again after each write of the records; the server ends with npm, however npm is stopped (Ctrl-C, `SIGTERM`, a closed terminal, a `SIGKILL`; the dev server of the leyyo gen page), `npm test` runs `leyyo gen` and Vitest, `npm run build` builds into `dist/` and `npm start` runs the build. `npm run check` starts with `leyyo gen --check`, the step a CI runs, so a stale `types.json`, `src/leyyo.lazy.gen.ts` or `src/leyyo.models.gen.ts` fails it instead of being written quietly by `npm test`; `npm run fix` starts with `leyyo gen`; the commit hook `.githooks/pre-commit` runs `npx --no leyyo gen --check`, and the `prepare` script points `core.hooksPath` to `.githooks` on `npm install` (`git init` sets it too). `src/leyyo.lazy.gen.ts` starts empty, is imported first by `src/main.ts` and is left out of Prettier. Its keywords `typescript` and `x-bare-app` mark it as an application, so `leyyo start` and `leyyo run` find it. TypeScript, ESLint, Prettier, Vitest, `.nvmrc` and `.editorconfig` are set up; `AGENTS.md` tells a coding agent how the project is built, and `CLAUDE.md` and `.cursor/rules/leyyo.mdc` point to it, so an agent reads the same rules.',
    '`--mono` creates the library monorepo `<name>-mono` with one workspace, `base`, which becomes the package `@scope/<name>`: the root carries TypeScript, ESLint with the rules of `@leyyo/cli-eslint`, Prettier, Vitest (with a `dist` mode that tests the build), knip, the `.githooks/pre-commit` hook that runs `leyyo guard`, a README with its banner and a CONTRIBUTING, with the scripts `leyyo doctor` expects.',
    'Both write files and run `git init`; neither runs `npm install`, so you choose when the registry is asked, and the next steps are printed. There is no default scope or GitHub organization: what is left out stays out of package.json. `npm create @leyyo <name>` (the package `@leyyo/create`) does the same without the CLI installed. `npm create @leyyo .` makes the project in the current folder itself, named after the folder, next to the files there (`docs/`, `.npmrc`, a `.git`, which it keeps); it writes over none, and fails with `leyyo.cli.new.exists` naming the files of the template that are already there.',
  ],
  options: [
    {
      name: '<name>',
      does: 'kebab-case: the folder and the package; with `--mono` the name without `-mono` (`velo` makes `velo-mono`)',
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
    { name: '--no-banner', does: 'no ASCII banner in the READMEs' },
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
