import type { CliCommand } from './types.ts';

export const COMMAND: CliCommand = {
  name: 'search',
  title: 'leyyo search',
  category: 'dependencies',
  order: 75,
  summary:
    'Finds what the published packages define: drivers, validators, pipes, literals, errors, config sections.',
  usage: ['leyyo search <words>... [--kind <kind>] [--json] [--scope @x] [--registry <name>]'],
  details: [
    'Before writing a validator or a driver, ask whether a package already has it. `leyyo search iban` reads the manifests of the published packages on the registry (cached per version) and lists what matches: its kind, name, FQN, the package with its version and the page of the docs, with the one-line description of each.',
    '`leyyo add <package>` installs what it found; the last line says so. `--json` writes the hits as data, for a script or a coding agent.',
  ],
  options: [
    {
      name: '<words>...',
      does: 'what to look for, in names, FQNs and descriptions',
    },
    {
      name: '--kind <kind>',
      does: '`driver`, `validator`, `pipe`, `literal`, `error` or `config`',
    },
    {
      name: '--json',
      does: 'the hits as a JSON array',
    },
    {
      name: '--scope @x',
      does: 'another scope',
    },
    {
      name: '--registry <name>',
      does: 'a registry of `cluster.yaml`; the default one otherwise',
    },
  ],
  examples: [],
  related: ['add', 'info', 'list', 'mcp'],
};
