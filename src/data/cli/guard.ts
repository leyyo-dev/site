import type { CliCommand } from './types.ts';

export const COMMAND: CliCommand = {
  name: 'guard',
  title: 'leyyo guard',
  category: 'release',
  order: 120,
  summary:
    'The pre-commit check of the versions: every changed package raised above HEAD, the others untouched.',
  usage: ['leyyo guard', 'leyyo guard install'],
  details: [
    '`.githooks/pre-commit` runs `leyyo guard` before every commit. It compares the staged package.json files with HEAD: a package with staged changes must have a version above the one in HEAD (`not-raised`), a package without changes must keep its version (`stray`), and every version must be valid (`invalid`). It skips the first commit, a package.json new in the commit and merge commits; `leyyo reset` passes its one commit with `LEYYO_RESET`.',
    '`leyyo guard install` points `core.hooksPath` at `.githooks`; `npm install` does it too through the `prepare` script of the root (`git config core.hooksPath .githooks || exit 0`), so a fresh clone is guarded after its first install. Only the developer decides to skip the hook with `git commit --no-verify`.',
  ],
  options: [{ name: 'install', does: 'sets `core.hooksPath` to `.githooks`' }],
  examples: [
    {
      id: 'cli-guard',
      title: 'A change staged without its version',
      intro: 'The same check the hook runs, by hand.',
      mayFail: true,
      prepare: [
        'echo "// the rental flow comes next" >> workspaces/base/src/index.ts && git add workspaces/base/src/index.ts',
      ],
      commands: ['leyyo guard'],
      cleanup: ['git reset -q && git checkout -- .'],
    },
  ],
  errors: [
    {
      key: 'leyyo.cli.guard.version',
      when: 'a changed package not raised, an unchanged one raised, or an invalid version',
    },
  ],
  related: ['commit', 'bump', 'reset'],
};
