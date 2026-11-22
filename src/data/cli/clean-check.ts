import type { CliCommand } from './types.ts';

export const COMMAND: CliCommand = {
  name: 'clean-check',
  title: 'leyyo clean-check',
  category: 'release',
  order: 125,
  summary: 'Fails unless the working tree matches a pushed commit.',
  usage: ['leyyo clean-check'],
  details: [
    'A package is published only from a pushed commit, so its `gitHead` on the registry points to code others can see. `clean-check` fails when a file is changed, staged or untracked, when the branch has no upstream, or when commits are not pushed; `leyyo publish` runs the same check before it builds.',
  ],
  options: [],
  examples: [
    {
      id: 'cli-clean-check',
      title: 'Committed, then pushed',
      intro: 'The commit of the `commit` example is local until it is pushed.',
      mayFail: true,
      commands: ['leyyo clean-check', 'git push -q', 'leyyo clean-check'],
    },
  ],
  errors: [
    { key: 'leyyo.cli.clean.changes', when: 'files changed, staged or untracked' },
    { key: 'leyyo.cli.clean.not-pushed', when: 'commits not on the remote' },
  ],
  related: ['publish', 'commit'],
};
