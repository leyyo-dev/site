import type { CliCommand } from './types.ts';

export const COMMAND: CliCommand = {
  name: 'caches',
  title: 'leyyo caches',
  category: 'build',
  order: 40,
  summary: 'The caches the tools grow on your machine, and the stale ones removed.',
  usage: ['leyyo caches [--apply]'],
  details: [
    'tsc, ESLint and Prettier turn on Node’s compile cache, which keeps one folder per Node.js version and never removes anything; in the temp folder of a machine it grows by a copy of every tool of every project. So every command the CLI starts (npm, tsc, ESLint, Prettier, git, an application) gets `NODE_COMPILE_CACHE=$XDG_CACHE_HOME/leyyo/node-compile-cache` (`~/.cache/leyyo/node-compile-cache` without `XDG_CACHE_HOME`) unless it is set already: one folder, growing in one place.',
    '`leyyo caches` shows that folder, Node’s default one in the temp folder (where commands run without the CLI still write) and the `leyyo-*` temp folders of the CLI and its builds, with their sizes. `--apply` removes the stale ones: a compile cache of another Node.js version, a temp folder nothing changed in for a day. Only folders named as Node.js names them (`v26.12.1-arm64-310b2ce3-501`) are counted, so a cache folder other tools share loses nothing of theirs. npm’s own cache stays; `npm cache verify` trims it.',
  ],
  options: [{ name: '--apply', does: 'removes the stale folders; without it nothing is removed' }],
  examples: [
    {
      id: 'cli-caches',
      title: 'What this machine holds',
      intro: 'Sizes and counts differ per machine; nothing is removed without `--apply`.',
      cwd: '.',
      commands: ['leyyo caches'],
    },
  ],
  related: ['clear-dist'],
};
