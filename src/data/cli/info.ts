import type { CliCommand } from './types.ts';

export const COMMAND: CliCommand = {
  name: 'info',
  title: 'leyyo info',
  category: 'dependencies',
  order: 70,
  summary:
    'Every @leyyo dependency of the project: the ranges it is named with, the copies installed and the registry’s version.',
  usage: ['leyyo info [--scope @x] [--registry <name>]'],
  details: [
    'For each package of the scope (`@leyyo` by default) it lists the ranges the project names it with (dependencies, peer and dev, in every workspace), the versions installed in every `node_modules` (a linked workspace counted once) and the latest version of the registry. A package is outdated only when the latest version is outside its range; a newer version inside the range is fine.',
    'It warns on two things: a range the registry’s version is outside of (`leyyo update` raises it), and a second installed copy of a package. A Leyyo package holds registries of the process (FQNs, stereotypes, the container), so two copies of one would split them; the package guard of each package fails the start when it is loaded twice.',
  ],
  options: [
    { name: '--scope @x', does: 'another scope: `--scope @velo`' },
    { name: '--registry <name>', does: 'a registry of `cluster.yaml`; the default one otherwise' },
  ],
  examples: [
    {
      id: 'cli-info',
      title: 'The tooling of a new monorepo',
      intro: '`@leyyo/cli-manifest` has no range: it comes in through `@leyyo/build`, not by name.',
      commands: ['leyyo info'],
    },
  ],
  related: ['update', 'add'],
  nest: 'No counterpart: `nest info` prints the installed versions of the Nest packages, without ranges, copies or the registry.',
};
