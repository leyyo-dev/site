import type { CliCommand } from './types.ts';

export const COMMAND: CliCommand = {
  name: 'codemod',
  title: 'leyyo codemod',
  category: 'code',
  order: 98,
  summary:
    'Rewrites the code of the packages when the platform changes a way of writing something.',
  usage: ['leyyo codemod formats [--dry-run] [-w <workspace>]'],
  details: [
    "A codemod is named after what it rewrites. `formats` writes the built-ins `text` and `integer` of `@Field`, `@Input` and `@Output` (and `List<text>`) as the formats `leyyo.core.PlainText` and `leyyo.core.Integer`, which cast the same way and carry the format’s rules and texts. Each change is listed with its file, line, before and after; `--dry-run` only lists. Other places that name them (`cast(x, 'text')`) are left to you.",
  ],
  options: [
    { name: 'formats', does: 'the codemod to run' },
    { name: '--dry-run', does: 'lists the changes, writes nothing' },
    { name: '-w <workspace>', does: 'one workspace' },
  ],
  examples: [],
  related: ['fill', 'convert'],
};
