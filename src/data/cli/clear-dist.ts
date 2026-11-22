import type { CliCommand } from './types.ts';

export const COMMAND: CliCommand = {
  name: 'clear-dist',
  title: 'leyyo clear-dist / clear-nm',
  category: 'build',
  order: 140,
  summary: 'Deletes the builds, or the installed packages, of the project.',
  usage: ['leyyo clear-dist', 'leyyo clear-nm', 'leyyo-all clear-dist', 'leyyo-all clear-nm'],
  details: [
    '`clear-dist` deletes `dist/` of every package of the project; `clear-nm` deletes every `node_modules/` (the lock file stays, so `npm install` brings the same versions back). With `leyyo-all` they run over every project of the cluster, which frees the most room after a release.',
  ],
  options: [],
  examples: [
    {
      id: 'cli-clear-dist',
      title: 'The builds gone',
      intro: 'Nothing is printed; the folder is gone.',
      commands: ['ls workspaces/base | grep dist', 'leyyo clear-dist', 'ls workspaces/base'],
    },
  ],
  related: ['caches', 'minify'],
};
