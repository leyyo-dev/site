import type { CliCommand } from './types.ts';

export const COMMAND: CliCommand = {
  name: 'bump',
  title: 'leyyo bump',
  category: 'release',
  order: 115,
  summary:
    'Raises the version of the packages that changed against HEAD, or of the one you name: the build number, or a step you give.',
  usage: ['leyyo bump [minor | major | patch | beta | rc | <x.y.z>] [-w <workspace|package>]'],
  details: [
    'Without a step it raises the build number, the last number (`1.2.3` → `1.2.4`, `1.2.0-beta.1` → `1.2.0-beta.2`), of every package that changed against HEAD, each from its own version. The developer decides a bigger step: `minor`, `major`, `patch`, a prerelease (`beta`, `rc`) or an exact version. `-w` names one package by its folder or its package name, changed or not.',
    'The packages of the repository that depend on a raised one follow: a range that no longer covers the new version becomes `^<new>` and that package gets a build-number step; a peer that left its range on a major gives its users a major step. The lock file is updated. Nothing is committed: `leyyo commit` does that, and keeps the versions bump wrote.',
  ],
  options: [
    { name: 'minor | major | patch | beta | rc', does: 'the step; the build number when missing' },
    { name: '<x.y.z>', does: 'an exact version' },
    { name: '-w <workspace|package>', does: 'one package, changed or not' },
  ],
  examples: [
    {
      id: 'cli-bump',
      title: 'A change, then the build number',
      intro:
        'Nothing changed after the last commit, so there is nothing to raise until a file changes.',
      mayFail: true,
      commands: [
        'leyyo bump',
        'echo "// the rental flow comes next" >> workspaces/base/src/index.ts && leyyo bump',
        'git diff --stat',
      ],
      cleanup: ['git checkout -- .'],
    },
    {
      id: 'cli-bump-minor',
      title: 'A minor step for one package',
      intro: 'A step the developer chose, for the package named by its folder.',
      commands: ['leyyo bump minor -w base', 'git diff workspaces/base/package.json'],
      cleanup: ['git checkout -- .'],
    },
  ],
  errors: [
    {
      key: 'leyyo.cli.version.unchanged',
      when: 'no package changed against HEAD and none was named',
    },
  ],
  related: ['commit', 'reset', 'guard', 'version'],
};
