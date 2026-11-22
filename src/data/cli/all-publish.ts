import type { CliCommand } from './types.ts';

export const COMMAND: CliCommand = {
  name: 'all-publish',
  title: 'leyyo-all publish',
  category: 'all',
  order: 175,
  summary:
    'The cascade: publishes the changed projects, then the projects whose ranges their new versions leave, each with its own message.',
  usage: ['leyyo-all publish [--registry <name>] [<project>...]'],
  details: [
    'A project is changed when git has uncommitted files or a message is staged for it (`leyyo stage`). The cascade walks the projects in the order of the graph: for each changed project and each project that uses one, the ranges on the packages just published are raised (`^<version>`, links stay), then `npm install`, the versions, `npm run check`, a commit with the staged message, `git push` and the publish. A project whose ranges still cover the new versions stays as it is (`current` in the summary).',
    'Every changed project gives its own message: one without a staged message stops the cascade before anything is published (`leyyo.cli.publish.not-staged`), and nothing bypasses it. A project that fails skips the projects that use it, and the summary names both. Names after the command limit it to those projects. The registry is the default of `cluster.yaml`; `--registry npm` is the developer’s own call.',
  ],
  options: [
    { name: '<project>...', does: 'only these projects (and what they affect)' },
    { name: '--registry <name>', does: 'a registry of `cluster.yaml`' },
  ],
  examples: [
    {
      id: 'cli-all-publish',
      title: 'A changed project without its message',
      intro: 'A change nobody gave a message stops the cascade before anything is published.',
      cwd: '.',
      mayFail: true,
      prepare: [
        'cd velo-mono && leyyo unstage >/dev/null; echo "// the rental flow comes next" >> workspaces/base/src/index.ts',
      ],
      commands: ['leyyo-all publish'],
      cleanup: ['cd velo-mono && git checkout -- .'],
    },
  ],
  errors: [
    { key: 'leyyo.cli.publish.not-staged', when: 'a changed project has no staged message' },
    { key: 'CliCommandError', when: 'a project failed or was skipped' },
  ],
  related: ['all', 'stage', 'publish'],
};
