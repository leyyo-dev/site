import type { CliCommand } from './types.ts';

export const COMMAND: CliCommand = {
  name: 'commit',
  title: 'leyyo commit',
  category: 'release',
  order: 110,
  summary:
    'Commits what is staged, raising the build number of every changed package that is not yet above HEAD and adding the new version’s section to the CHANGELOG.md of every published package it raises.',
  usage: ['leyyo commit "<message>"', 'leyyo commit'],
  details: [
    'Packages version on their own: a commit raises the version of each package it changes, and only of those. `leyyo commit` does it for you: it looks at what is staged, raises the build number of every changed package whose version is not above HEAD yet (`0.1.0` → `0.1.1`; a version `leyyo bump` raised already stays), stages those package.json files with the lock file, and commits with the message. Without a message it takes the one `leyyo stage` kept.',
    'It commits only what is staged: you choose the files with `git add`, never everything that happens to be in the folder. It stops when a version file holds a change nobody staged, and when an unchanged package has another version than in HEAD. A commit that fails (the hook refused it) puts back what it wrote. The pre-commit hook (`leyyo guard`) checks the same rule, so a plain `git commit` that skipped a version is stopped too.',
    'Every published (not private) package whose version the commit raises (by the build number, by `leyyo bump` or by hand) gets a section on top of its `CHANGELOG.md`: `## <version> (YYYY-MM-DD)`, the local day, then the commit message. A new file starts with `# Changelog`. The older sections and the text above them are never touched, so a person may edit them, and a version that has its section already gets none. When the package lists `files` in its package.json, `CHANGELOG.md` is added to them, so npm packs it. An unstaged edit in a changelog or a package.json it would write stops the commit before anything is written; a failed commit removes a changelog it created, from the index too. An application gets no changelog, and `leyyo reset` writes none. A repository gets its changelogs from its next `leyyo commit` with this CLI; the versions before are not written back (the changelog page).',
    'A package of the repository whose range on a raised package no longer covers its new version gets the new range and a build-number step of its own; one whose range still covers it is left alone.',
  ],
  options: [
    {
      name: '"<message>"',
      does: 'the commit message; the staged one (`leyyo stage`) when missing',
    },
  ],
  examples: [
    {
      id: 'cli-commit',
      title: 'The work of the generate examples, committed',
      intro:
        'A plain `git commit` is refused by the hook; `leyyo commit` raises the version and commits.',
      mayFail: true,
      commands: [
        'git add workspaces/base',
        'git commit -m "base: rental DTOs, bike kinds and the locked error"',
        'leyyo commit "base: rental DTOs, bike kinds and the locked error"',
      ],
    },
  ],
  errors: [
    {
      key: 'leyyo.cli.commit.unstaged',
      when: 'a version file, or a changelog or package.json the commit would write, holds a change that is not staged',
    },
    {
      key: 'leyyo.cli.guard.version',
      when: 'from the hook: a changed package was not raised, or an unchanged one was',
    },
  ],
  related: ['stage', 'bump', 'guard', 'publish'],
  see: [{ href: '/changelog/', label: 'Changelog' }],
};
