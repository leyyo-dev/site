import type { CliCommand } from './types.ts';

export const COMMAND: CliCommand = {
  name: 'reset',
  title: 'leyyo reset',
  category: 'release',
  order: 145,
  summary:
    'Sets every package of the repository to one version and every range on them to ^<version>, in one commit of its own.',
  usage: ['leyyo reset <x.y.z> [-m "<message>"]'],
  details: [
    'A fresh start for a repository whose packages drifted apart, or the first stable release: every package gets the version, every range of the repository on its own scope becomes `^<x.y.z>` (links like `*` stay), the lock file follows, and only that is committed. The pre-commit hook accepts this one commit as a fresh start (`LEYYO_RESET`); every commit after it follows the usual rule. It writes no `CHANGELOG.md` section; the changelogs start with the next `leyyo commit`.',
  ],
  options: [
    { name: '<x.y.z>', does: 'the version every package gets' },
    { name: '-m "<message>"', does: 'the message of the commit' },
  ],
  examples: [
    {
      id: 'cli-reset',
      title: 'Version 1.0.0 for the repository',
      intro: 'One commit, with the versions and the lock file only.',
      commands: [
        'leyyo reset 1.0.0 -m "velo-mono: version 1.0.0"',
        'git log --oneline -3',
        'git show --stat --format= HEAD',
      ],
    },
  ],
  related: ['bump', 'guard', 'commit'],
};
