import type { CliCommand } from './types.ts';

export const COMMAND: CliCommand = {
  name: 'add',
  title: 'leyyo add',
  category: 'dependencies',
  order: 80,
  summary:
    'Adds a package the way its kind of project needs it: a peer and a dev dependency of a component, a dependency of an application, with its missing @leyyo peers.',
  usage: ['leyyo add <name[@range]> [-w <workspace>] [--no-install] [--dev]'],
  details: [
    'A component (a library) never brings its own copy of a platform package: one copy per process is a rule. So in a component the package is a `peerDependency` (the application installs it once) and a `devDependency` (for its own tests); in an application it is a plain dependency. The range is `^<latest>` unless you give one. The `@leyyo` peers the package needs and the project lacks are added the same way, so the install has no missing peers: `leyyo add @leyyo/server` brings `@leyyo/platform`, its peer. `@leyyo/platform` added to an application prints a note of what makes a preset work: the import of the preset, its reader `@leyyo/caller-ip` (with its `leyyo add` when the application lacks it) and `CALLER_IP_TRUSTED_PROXIES` (cli 2.0.158).',
    'After the install it refreshes the list of package docs in the project’s `AGENTS.md`: between `<!-- leyyo:llms:start -->` and `<!-- leyyo:llms:end -->` it writes the `dist/llms.md` of every `@leyyo/*` package the project names and has installed, with its version, so a coding agent reads the docs of the versions installed and of nothing else. The markers are appended when they are missing (the application of `leyyo new` has them); a project without an `AGENTS.md` gets none.',
    'When the package is a provider (a driver of a data source, a logger, an HTTP server), it prints the line that attaches it in `main.ts`; it never edits `main.ts` itself. Then it runs `npm install` unless `--no-install` says otherwise.',
  ],
  options: [
    {
      name: '<name[@range]>',
      does: 'the package, with an optional range: `@leyyo/sql-postgres@^2`',
    },
    { name: '-w <workspace>', does: 'the workspace at a monorepo root' },
    { name: '--dev', does: 'a dev dependency only (a tool, a package for the tests)' },
    { name: '--no-install', does: 'writes package.json without `npm install`' },
  ],
  examples: [
    {
      id: 'cli-add',
      title: 'A platform package into a component',
      intro:
        'The base workspace is a component, so the package goes to its peers and its dev dependencies.',
      commands: [
        'leyyo add @leyyo/common-http -w base --no-install',
        'git diff workspaces/base/package.json',
      ],
      cleanup: ['git checkout -- workspaces/base/package.json'],
    },
  ],
  related: ['info', 'update'],
  nest: '`nest add <library>` installs a library and runs its schematic; peers and component rules are the package manager’s business.',
};
