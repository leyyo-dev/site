import type { CliCommand } from './types.ts';

export const COMMAND: CliCommand = {
  name: 'version',
  title: 'leyyo version',
  category: 'release',
  order: 30,
  summary: 'The local version of each package of the project and the version the registry has.',
  usage: ['leyyo version [--registry <name>]'],
  details: [
    'Every package of the project (each workspace of a monorepo, and the libraries of an Angular workspace in it) with the version in its package.json and the latest version the registry has, so you see what a publish would add. Packages version on their own: a monorepo has no single version, and `leyyo bump` raises only what changed.',
    'The registry is the default of `cluster.yaml` (`registry.default`), or the one named by `--registry`. A package the registry has never seen shows no remote version.',
  ],
  options: [
    {
      name: '--registry <name>',
      does: 'a registry of `registry.available` in `cluster.yaml`: `verdaccio`, `npm`',
    },
  ],
  examples: [
    {
      id: 'cli-version',
      title: 'A package that was never published',
      intro:
        'The base workspace of the new monorepo: version 0.1.0 locally, nothing in Verdaccio yet.',
      commands: ['leyyo version'],
    },
  ],
  related: ['bump', 'publish', 'info'],
};
