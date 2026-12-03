import type { CliCommand } from './types.ts';

export const COMMAND: CliCommand = {
  name: 'status',
  title: 'leyyo status',
  category: 'project',
  order: 10,
  summary:
    'The version, the git state, the staged message and the graph of the project you are in.',
  usage: ['leyyo', 'leyyo status'],
  details: [
    '`leyyo` without a command is `leyyo status`. It finds the project of the current folder (the nearest package.json, usually a monorepo root) and the `cluster.yaml` in that folder or a parent, and says where the project stands: its version, how many files git sees changed (`dirty`), how many commits it is ahead of and behind its upstream (`ahead`, `behind`), the message staged for its next commit (`leyyo stage`), the projects of the cluster it uses and the ones that use it.',
    'A cluster is the set of projects under the folders of a `cluster.yaml`: `name`, `folders` (relative to the file), optional `prefixes` of folders to skip, and the registries publishing may go to (`registry.default`, `registry.available`). The graph links a project to the projects whose packages it uses (dependencies, peer and dev), so `leyyo-all` can run them in order and a publish knows who is affected.',
  ],
  options: [],
  examples: [
    {
      id: 'cli-status',
      title: 'A new monorepo, clean and alone',
      intro:
        'Right after `leyyo new velo` and its first commit: version 0.1.0, nothing changed, no other project in the cluster.',
      commands: ['leyyo status'],
    },
    {
      id: 'cli-status-dirty',
      title: 'After an edit',
      intro: 'A changed file shows as `dirty`; nothing is committed or staged for you.',
      prepare: ['mkdir -p docs && echo "Rental rules of velo." >> docs/notes.md'],
      commands: ['leyyo status'],
    },
  ],
  errors: [
    {
      key: 'leyyo.cli.cluster.not-found',
      when: 'no `cluster.yaml` in the folder or a parent; the error prints a small one to start from',
    },
  ],
  related: ['stage', 'version', 'all'],
  nest: 'No counterpart: `nest info` prints the versions of the system and of the Nest packages of one project.',
};
