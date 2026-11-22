import type { CliCommand } from './types.ts';

export const COMMAND: CliCommand = {
  name: 'assets',
  title: 'leyyo assets',
  category: 'build',
  order: 136,
  summary: 'Copies src/assets to dist/assets in every package.',
  usage: ['leyyo assets'],
  details: [
    '`src/assets` holds what ships as it is: the texts of `en.json`, the records of `leyyo gen`, templates, fixtures. The build of each package copies it (`npm run build` does it with a `node -e` line, so a CI needs no CLI); `leyyo assets` does the same by hand after an asset changed, without a build.',
  ],
  options: [],
  examples: [
    {
      id: 'cli-assets',
      title: 'After a text changed',
      intro: 'The texts reach the build without compiling again.',
      commands: ['leyyo assets', 'ls workspaces/base/dist/assets/i18n'],
    },
  ],
  related: ['banner', 'clear-dist'],
};
