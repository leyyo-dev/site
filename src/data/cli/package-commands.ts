import type { CliCommand } from './types.ts';

export const COMMAND: CliCommand = {
  name: 'package-commands',
  title: 'What packages bring: commands and kinds',
  category: 'read',
  order: 158,
  summary:
    'A package brings the CLI a command of its own (`leyyo openapi`) or a kind of a command of the CLI (`leyyo sync schema`); the contract both follow.',
  usage: [
    'leyyo openapi [--out <path>] [--context-path <path>]',
    'leyyo asyncapi [--out <path>]',
    'leyyo ui [--check] [--out <path>]',
    'leyyo template preview <name> [--data <file.json>] [--lang <code>] [--engine <tech>] [--out <path>]',
    'leyyo sync schema [--out <path>]',
    'leyyo <command> --help',
  ],
  details: [
    'Thin core, growing edges: what loads the code of the project comes with the package of its capability, never with the CLI. A package brings a command of its own (`leyyo openapi`) or a kind of a command of the CLI (`leyyo sync schema`), or several; a project without the package is told how to add it.',
    '`leyyo help`, `leyyo <command> --help` and `leyyo help --json` show what the packages of the project bring, with the package of each, so the help of one project differs from that of another. `leyyo sync --help` also names what a package that is not installed would add, with its `leyyo add` line.',
    '**The contract.** A package declares what it brings in its package.json (`"leyyo": { "cli": { "entry", "commands", "kinds" } }`, the shape `CliDeclaration` of `@leyyo/cli-manifest`), so the help loads no code of it. Each command and each kind has a `summary`, its `options` (each with a summary and the kind of its value), the shared options it supports in `shared`, and `contract`, the version of the contract it is written for (`1`).',
    '**The CLI parses the options.** It refuses an option that is not declared, a missing value and a word the command does not take; the entry gets them checked. The shared options mean the same everywhere: `--dry-run`, `--check`, `--json`, `--out <path>`. A command names those it supports, and one it does not name is refused, so `--dry-run` never reaches a command that would write. `-w` and `--build` (builds the project first) are the CLI’s own.',
    '**The entry runs in a process of its own** in the project’s folder, so the project’s own copies of the packages run it. Its first argument names a JSON file, the `CliRequest`: the command, its words and options, the definitions read from the sources, and the name, version and description of the project. The file stands in `node_modules/.cache/leyyo/` and is gone after the run.',
    '**A kind is declared once by its word**, with a part per command. Only `sync` takes parts so far: the entry runs once per package that exports one of the definitions the kind `reads`, and writes `{ <name>: <definition> }` to the `result` file of its request (`CliSyncRequest`). The server, the comparison, `--dry-run`, `--check`, `--out` and the removal of credentials stay in the CLI. Writing nothing is an error (`leyyo.cli.sync.no-result`), never "none".',
    '**A word has one owner.** A second package that brings the same kind is refused, also when its part is for another command, and so is a kind the CLI already has (`leyyo.cli.contribution-clash`): with two owners a word could mean two sets of things. **The contract has a version.** A package written for a newer contract says to update the CLI, one for an older contract to update the package (`leyyo.cli.contribution-contract`); nothing is skipped without a word.',
  ],
  options: [
    { name: '--dry-run', does: 'shared: shows what would happen and writes or sends nothing' },
    { name: '--check', does: 'shared: fails on a difference; writes or sends nothing' },
    { name: '--json', does: 'shared: the result as JSON, for a tool' },
    {
      name: '--out <path>',
      does: 'shared: writes into a file instead of the terminal or a server',
    },
  ],
  tables: [
    {
      id: 'commands',
      title: 'What the packages bring today',
      head: ['Command', 'Package', 'What it does'],
      rows: [
        ['`openapi`', '`@leyyo/doc-openapi`', 'the OpenAPI document as the server serves it'],
        ['`asyncapi`', '`@leyyo/doc-asyncapi`', 'the AsyncAPI document of the event contracts'],
        ['`ui`', '`@leyyo/doc`', 'the UI descriptors of the DTOs'],
        [
          '`template`',
          '`@leyyo/template`',
          'renders a template of `src/assets` with the project’s engine and texts',
        ],
        [
          '`sync schema`',
          '`@leyyo/doc`',
          'the DTOs and entities as JSON Schema, registered with a server or written with `--out <path>`',
        ],
      ],
    },
  ],
  examples: [
    {
      id: 'cli-package-kind',
      title: 'A kind a package brings',
      intro:
        'With `@leyyo/doc` added, the help of the project ends with what its packages bring, `leyyo sync` has the kind `schema`, and `--out` writes the schemas into a file without a server.',
      prepare: [
        'leyyo add @leyyo/doc --dev -w base >/dev/null 2>&1',
        'leyyo build >/dev/null 2>&1',
      ],
      commands: [
        'leyyo help | tail -n 8',
        'leyyo help sync schema',
        'leyyo sync schema --out ../schemas.json',
        'head -c 600 ../schemas.json',
      ],
      cleanup: ['rm -f ../schemas.json', 'git checkout -- .'],
      mayFail: true,
    },
    {
      id: 'cli-openapi',
      title: 'A command whose package is missing',
      intro: 'The project has no `@leyyo/doc-openapi`, so the CLI says how to add it.',
      mayFail: true,
      commands: ['leyyo openapi'],
    },
  ],
  errors: [
    {
      key: 'leyyo.cli.contribution-missing',
      when: 'the package that brings the command or the kind is not a dependency of the project',
    },
    {
      key: 'leyyo.cli.contribution-clash',
      when: 'two packages bring the same word, or a package brings a word the CLI has',
    },
    {
      key: 'leyyo.cli.contribution-contract',
      when: 'the package is written for another version of the contract than the CLI knows',
    },
    {
      key: 'leyyo.cli.contribution-options',
      when: 'an option that is not declared, a missing value, or a shared option the command does not support',
    },
    {
      key: 'leyyo.cli.sync.no-result',
      when: 'the entry of a sync kind wrote nothing into its result file',
    },
  ],
  related: ['sync', 'help', 'list', 'add'],
};
