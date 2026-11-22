import type { CliCommand } from './types.ts';

export const COMMAND: CliCommand = {
  name: 'banner',
  title: 'leyyo banner',
  category: 'build',
  order: 137,
  summary: 'Writes the ASCII banner of the package name at the top of every README.',
  usage: ['leyyo banner'],
  details: [
    'Every README starts with the name of its package in ASCII art (figlet, the Terrace font), between `<!-- banner:start -->` and `<!-- banner:end -->`, wrapped in a Prettier ignore so the two never fight over it. `leyyo banner` adds the banner when it is missing and writes it again when the name changed; a name wider than 80 columns is split at its dashes. It prints nothing when every banner is current.',
  ],
  options: [],
  examples: [
    {
      id: 'cli-banner',
      title: 'The README of the base workspace',
      intro: 'Already current, since `leyyo new` wrote it; the top of the file.',
      commands: ['leyyo banner', 'head -12 workspaces/base/README.md'],
    },
  ],
  related: ['new', 'assets'],
};
