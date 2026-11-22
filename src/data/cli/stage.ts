import type { CliCommand } from './types.ts';

export const COMMAND: CliCommand = {
  name: 'stage',
  title: 'leyyo stage / unstage',
  category: 'project',
  order: 20,
  summary:
    'Keeps the message of the next commit or publish of the project, until you use it or drop it.',
  usage: ['leyyo stage "<message>"', 'leyyo unstage'],
  details: [
    'A message is written when the work is fresh, not when the release comes. `leyyo stage "<message>"` keeps it in `.git/leyyo-staged` of the project, which is never committed; `leyyo status` shows it, `leyyo commit` and `leyyo publish` use it when they are given no message, and `leyyo unstage` drops it.',
    'A staged message also marks the project as changed for `leyyo-all publish`: the cascade publishes every changed project and the projects that use it, and a changed project without a staged message stops it (`leyyo.cli.publish.not-staged`), so every project of a release gives its own message.',
  ],
  options: [
    {
      name: '"<message>"',
      does: 'the message, in the style of the repository: `base: the first rental rules`',
    },
  ],
  examples: [
    {
      id: 'cli-stage',
      title: 'Stage, look, drop',
      intro: 'The message shows in the status until it is used or dropped.',
      prepare: ['git checkout -q -- . && git clean -qfd'],
      commands: [
        'leyyo stage "base: the first rental rules"',
        'leyyo status',
        'leyyo unstage',
        'leyyo status',
      ],
    },
  ],
  related: ['status', 'commit', 'publish', 'all-publish'],
};
