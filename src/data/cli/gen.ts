import type { CliCommand } from './types.ts';

export const COMMAND: CliCommand = {
  name: 'gen',
  title: 'leyyo gen',
  category: 'code',
  order: 95,
  summary:
    'Writes src/assets/leyyo/types.json: the records of the @Infer classes, the shapes and the handler signatures, read from the TypeScript types.',
  usage: ['leyyo gen [--check | --dry-run] [--watch] [-w <workspace>]'],
  details: [
    'A class marked `@Infer` declares nothing per field: its fields, their types and the signatures of its handlers are read from TypeScript by the compiler and written into `src/assets/leyyo/types.json`, named by their FQNs. The file ships with the package (it is an asset), and the platform reads it at start instead of decorators, so the code stays plain TypeScript.',
    '`--check` fails when the file is out of date, for CI; `--watch` writes it again on every change of `src` while you work. A project without `@Infer` classes gets an empty record.',
  ],
  options: [
    { name: '--check', does: 'fails when the file is out of date' },
    { name: '--dry-run', does: 'says what it would write' },
    { name: '--watch', does: 'writes it again on every change of `src`' },
    { name: '-w <workspace>', does: 'one workspace' },
  ],
  examples: [
    {
      id: 'cli-gen',
      title: 'The record of a package',
      intro: 'No `@Infer` class yet, so the record is empty; `--check` then passes.',
      commands: ['leyyo gen -w base', 'leyyo gen --check -w base'],
      files: ['workspaces/base/src/assets/leyyo/types.json'],
    },
  ],
  related: ['fill', 'generate'],
  see: [{ href: '/types/', label: 'Types' }],
};
