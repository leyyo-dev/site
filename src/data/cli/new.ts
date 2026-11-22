import type { CliCommand } from './types.ts';

export const COMMAND: CliCommand = {
  name: 'new',
  title: 'leyyo new',
  category: 'code',
  order: 50,
  summary: 'Creates a Leyyo monorepo with its base workspace, its tooling and its git repository.',
  usage: [
    'leyyo new <name> [--scope @x] [--github <org>] [--doc "<text>"] [--fqn x.y] [--no-git] [--no-banner]',
    'npm create @leyyo <name>',
    'npm create leyyo <name>',
  ],
  details: [
    'A project starts as a monorepo, `<name>-mono`, with one workspace, `base`, which becomes the package `@scope/<name>`. The root carries the tooling the rules ask for: TypeScript with the base config, ESLint with the rules of `@leyyo/cli-eslint`, Prettier, Vitest (with a `dist` mode that tests the build), knip for unused code, `.nvmrc`, `.editorconfig`, the `.githooks/pre-commit` hook that runs `leyyo guard`, `docs/todo.md`, a README with its banner and a CONTRIBUTING. The scripts are the ones `leyyo doctor` expects, so a new project is healthy from its first commit.',
    'It writes files and runs `git init` (with the hooks folder set); it does not run `npm install`, so you choose when the registry is asked. The next steps are printed. `npm create @leyyo <name>` (the package `@leyyo/create`) and `npm create leyyo <name>` (`create-leyyo`) do the same without the CLI installed.',
    'The FQN prefix (`--fqn velo.rental`) names everything the project defines: errors, DTOs, literals, settings. `src/namespace.ts` is written by `leyyo g fqn` before the first file that needs it, so a project that never defines one has no unused file.',
  ],
  options: [
    {
      name: '<name>',
      does: 'the name without `-mono`: `velo` makes `velo-mono` and `@scope/velo`',
    },
    { name: '--scope @x', does: 'the npm scope of the packages' },
    {
      name: '--github <org>',
      does: 'the GitHub organization of the repository, for `repository`, `bugs` and `homepage`',
    },
    { name: '--doc "<text>"', does: 'the description of the packages' },
    { name: '--fqn x.y', does: 'the FQN prefix the next steps use' },
    { name: '--no-git', does: 'no `git init`' },
    { name: '--no-banner', does: 'no ASCII banner in the READMEs' },
  ],
  examples: [
    {
      id: 'cli-new',
      title: 'A second monorepo beside the first',
      intro: 'Every file it writes, in the folder of the cluster.',
      cwd: '.',
      commands: [
        'leyyo new fleet --scope @velo --github velo-bikes --fqn velo.fleet --doc "The fleet of velo"',
        'find fleet-mono -type f -not -path "*/.git/*" | sort',
      ],
      files: ['fleet-mono/package.json', 'fleet-mono/workspaces/base/package.json'],
    },
  ],
  related: ['generate', 'doctor', 'commit'],
  nest: '`nest new <name>` creates one application with its module, controller and service, and runs the package manager.',
};
