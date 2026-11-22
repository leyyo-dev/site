import type { CliCommand } from './types.ts';

export const COMMAND: CliCommand = {
  name: 'minify',
  title: 'leyyo minify',
  category: 'build',
  order: 135,
  summary: 'Minifies the builds with terser and source maps, keeping class and function names.',
  usage: ['leyyo minify'],
  details: [
    'terser over `dist/**/*.js` of every package, with source maps. Class and function names are kept on purpose: the platform names classes by their FQNs, but logs, stack traces and the editor still show class names, and a minified name would make them unreadable. `leyyo publish --minify` runs it before publishing.',
  ],
  options: [],
  examples: [
    {
      id: 'cli-minify',
      title: 'The build of the publish example',
      intro: 'Each file with its size before and after.',
      commands: ['leyyo minify'],
    },
  ],
  related: ['publish', 'clear-dist'],
};
