import type { CliCommand } from './types.ts';

export const COMMAND: CliCommand = {
  name: 'clean',
  title: 'leyyo clean',
  category: 'build',
  order: 140,
  summary: 'Deletes dist of the project and of its workspaces, or node_modules with --modules.',
  usage: ['leyyo clean [--modules] [--dry-run]', 'leyyo-all clean [--modules]'],
  details: [
    'A stale `dist` hides a deleted file: a test keeps passing against a module that no longer has a source. `leyyo clean` deletes `dist/` of the project and of every workspace; `--modules` deletes `node_modules/` instead and leaves the lock file, so the next `npm install` installs the same versions.',
    '`leyyo build` clears `dist` itself before it compiles, so this command is for the times between builds: before measuring a build, or after a branch switch that removed packages. `leyyo-all clean` does it in every project of the cluster.',
  ],
  options: [
    {
      name: '--modules',
      does: 'deletes `node_modules/` instead of `dist/`; the lock file stays',
    },
    {
      name: '--dry-run',
      does: 'says what it would delete',
    },
  ],
  examples: [
    {
      id: 'cli-clean',
      title: 'A monorepo without its builds',
      intro: 'What would go, then gone.',
      commands: ['leyyo clean --dry-run', 'leyyo clean'],
    },
  ],
  related: ['build', 'caches'],
};
