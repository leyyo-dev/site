import type { CliCommand } from './types.ts';

export const COMMAND: CliCommand = {
  name: 'package-commands',
  title: 'leyyo openapi / asyncapi / schemas / template',
  category: 'read',
  order: 158,
  summary:
    'Commands that come with the package of their capability: the OpenAPI and AsyncAPI documents, the JSON Schemas, the templates.',
  usage: [
    'leyyo openapi',
    'leyyo asyncapi',
    'leyyo schemas [--out <file>]',
    'leyyo template',
    'leyyo <command> --help',
  ],
  details: [
    'Thin core, growing edges: a command that loads the code of the project comes with the package of its capability, never with the CLI. A package names its commands in its package.json (`"leyyo": { "cli": { "entry", "commands" } }`); the CLI finds them among the dependencies of the project and runs the entry in a process of its own in the project’s folder, so the project’s own copies of the packages run it. The request (the command, its arguments, the definitions read from the sources, the project’s name, version and description) is a JSON file named by `LEYYO_CLI_REQUEST` in `node_modules/.cache/leyyo/`, removed after the run.',
    'Today: `openapi` from `@leyyo/doc-openapi` (the OpenAPI document of the routes), `asyncapi` from `@leyyo/doc-asyncapi` (the AsyncAPI document of the events), `schemas` from `@leyyo/doc` (the JSON Schema 2020-12 of every exported DTO and entity as one JSON object, a schema by FQN, with the fields of both sides marked `readOnly` and `writeOnly`; to the terminal, or into a file with `--out`), `template` from `@leyyo/template`. A project without the package is told how to add it.',
  ],
  options: [],
  tables: [
    {
      id: 'commands',
      title: 'Commands and their packages',
      head: ['Command', 'Package', 'Writes'],
      rows: [
        [
          '`openapi`',
          '`@leyyo/doc-openapi`',
          'the OpenAPI document of the contracts and controllers',
        ],
        [
          '`asyncapi`',
          '`@leyyo/doc-asyncapi`',
          'the AsyncAPI document of the listeners, producers and channels',
        ],
        [
          '`schemas`',
          '`@leyyo/doc`',
          'the JSON Schemas of the DTOs and entities as one JSON object by FQN',
        ],
        ['`template`', '`@leyyo/template`', 'the templates of the template engine'],
      ],
    },
  ],
  examples: [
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
      when: 'the package that brings the command is not a dependency of the project',
    },
  ],
  related: ['list', 'add'],
};
