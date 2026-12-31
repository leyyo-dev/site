import type { CliCommand } from './types.ts';

export const COMMAND: CliCommand = {
  name: 'list',
  title: 'leyyo list',
  category: 'read',
  order: 150,
  summary:
    'Lists what the packages define (errors, literals, DTOs, routes, config keys and 25 more), read from their sources, as a table, JSON or Markdown.',
  usage: [
    'leyyo list [<kind>] [--deps] [--json | --md] [--produced | --consumed] [-w <workspace>]',
  ],
  details: [
    'The listings come from the static manifest of each package (`@leyyo/cli-manifest` reads the sources with the TypeScript compiler), never from importing the application: nothing runs, so a lazy unit, a provider that needs a server or an import with side effects cannot hide or break anything. Without a kind it shows the kinds with how many of each there are. `list schema` shows the exported DTOs and entities that have an FQN, which are the ones `leyyo sync schema` registers, or writes into a file with `--out`; `list secret` shows the keys of the `@Secret` fields; `list topic` one row per topic with who sends to it and who takes from it (`--produced` and `--consumed` keep one side); `list collection` the collections the repositories name and `list table` those the migrations create; `list asl` the context fields with their flags and limits (`--propagated` only those in `baggage`, `--expand` opens their DTO types).',
    'A listing of an area the project does not have (`list event` without a messaging package) is empty, with a note of why on stderr, and succeeds. `--deps` adds what the dependencies define, from the manifests they ship (`dist/leyyo.manifest.json`). `--md` writes a Markdown table for a document; `--json` an array for a script.',
    '`leyyo list permission` (`@leyyo/cli-manifest` 2.0.140) shows what the project checks: every `@HasPermission`, `@HasRole`, `@HasGroup`, `@RequireScope`, `@Gate` and field rule of `@leyyo/security`, each with its resource, its handler or field and its route, read from the sources. A renamed permission is renamed in the list, and a name typed wrong in one route stands out next to the right one. A running service tells the same to the central application on the hub (`accessCatalog`, `security.declared`, on the security page); the list from the sources needs nothing running.',
    '`leyyo list command` (cli 2.0.150) shows the `@Command` classes of the application, or of every workspace of a monorepo, each with its description and its options as `--help` writes them; a name that is not a string literal is listed as `(unknown)`, an options DTO of another package by its name, and `@Command` of another package (a CQRS message) is no command of the command line. In an application of `leyyo new` installed from the registry, a command `leyyo g command` wrote runs as `node dist/main.js <command>` (cli 2.0.152).',
  ],
  options: [
    {
      name: '<what>',
      does: '`error`, `literal`, `enum`, `type`, `dto`, `entity`, `schema`, `model`, `config`, `setting`, `secret`, `contract`, `route`, `controller`, `resolver`, `table`, `collection`, `topic`, `event`, `job`, `scheduler`, `socket`, `grpc`, `remote`, `service`, `provider`, `decorator`, `validator`, `pipe`, `middleware`, `rule`, `unit`, `asl`, `view`, `command`, `permission` or `all`; always singular',
    },
    { name: '--deps', does: 'also what the dependencies define' },
    { name: '--json', does: 'a JSON array' },
    { name: '--md', does: 'a Markdown table' },
    { name: '-w <workspace>', does: 'one workspace' },
  ],
  examples: [
    {
      id: 'cli-list',
      title: 'What the generate examples wrote',
      intro: 'Everything, then the errors as a table and the literals as Markdown.',
      commands: ['leyyo list all', 'leyyo list error', 'leyyo list literal --md'],
    },
    {
      id: 'cli-list-routes',
      title: 'Routes and config keys',
      intro:
        'A contract and a config section, written by `generate`, listed without building or starting anything.',
      prepare: [
        'leyyo g contract Rental --routes list,one,create -w base',
        'leyyo g config Payments --fields url:text,timeoutMs:integer=3000 --secret apiKey -w base',
      ],
      commands: ['leyyo list route', 'leyyo list config', 'leyyo list contract --json'],
      cleanup: ['git checkout -- . && git clean -qfd workspaces/base'],
    },
  ],
  related: ['sync', 'explain', 'package-commands', 'generate', 'doctor'],
  see: [{ href: '/environment-keys/', label: 'Environment keys' }],
};
