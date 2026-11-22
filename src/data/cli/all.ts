import type { CliCommand } from './types.ts';

export const COMMAND: CliCommand = {
  name: 'all',
  title: 'leyyo-all',
  category: 'all',
  order: 170,
  summary: 'One command over every project of the cluster, in the order of the graph.',
  usage: [
    'leyyo-all [show]',
    'leyyo-all graph',
    'leyyo-all pull | install | check | lint | format | test | doctor',
    'leyyo-all clear-dist | clear-nm',
  ],
  details: [
    'The projects are the folders under `folders` of `cluster.yaml` (those starting with a `prefixes` entry left out). `show` (the default) prints each one’s version, git state and staged message; `graph` what each uses, in publish order. The other commands run the same command in every project, one after the other, users after the projects they use: `pull` before a day’s work, `install` after a release, `check` before one.',
    'A command that fails in a project does not stop the others; at the end `leyyo-all` names every project that failed and exits with 1, so a script or a hook sees it.',
  ],
  options: [],
  examples: [
    {
      id: 'cli-all',
      title: 'The cluster of the examples',
      intro:
        'One project after the release of the `reset` example; the folders starting with `xx-` are left out.',
      cwd: '.',
      commands: ['leyyo-all', 'leyyo-all graph'],
    },
    {
      id: 'cli-all-check',
      title: 'Checking every project',
      intro: 'The check of each project in turn, with its own output.',
      cwd: '.',
      maxLines: 30,
      commands: ['leyyo-all check'],
    },
  ],
  errors: [
    {
      key: 'CliCommandError',
      when: 'the command failed in a project; every failed project is named',
    },
  ],
  related: ['all-publish', 'status', 'doctor'],
};
