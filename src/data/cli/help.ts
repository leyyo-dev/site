import type { CliCommand } from './types.ts';

export const COMMAND: CliCommand = {
  name: 'help',
  title: 'leyyo help',
  category: 'read',
  order: 5,
  summary:
    'Every command of the CLI in its group, with a line each; the flags and the details of one command.',
  usage: ['leyyo help', 'leyyo help <command>', 'leyyo <command> --help', 'leyyo --version'],
  details: [
    '`leyyo help` lists the commands in groups, each with one line. `leyyo <command> --help` (or `leyyo help <command>`) shows the usage, the flags and the details of one command, and `--json` gives either to a tool.',
    '`leyyo --version` prints the version of the installed CLI; `leyyo version` is another thing, the versions of the packages of the project. Six commands typed often have a short name, shown after the name: `g`, `x`, `e`, `v`, `b`, `d`; the others are typed in full.',
    'The output below is what the command prints, taken from the CLI itself with every release, never written by hand.',
  ],
  options: [
    { name: '--json', does: 'the same as JSON, for a tool' },
    { name: '--version', does: 'the version of the installed CLI' },
  ],
  examples: [
    {
      id: 'cli-help',
      title: 'Every command',
      intro: 'The whole output of `leyyo help`, as a terminal shows it.',
      commands: ['leyyo help'],
    },
    {
      id: 'cli-help-command',
      title: 'One command',
      intro: 'The flags and the details of `leyyo sync`.',
      commands: ['leyyo sync --help'],
    },
    {
      id: 'cli-help-version',
      title: 'The installed version',
      intro: 'The version of the CLI itself.',
      commands: ['leyyo --version'],
    },
  ],
  related: ['list', 'explain', 'doctor'],
};
