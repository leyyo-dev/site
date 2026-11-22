import type { CliCommand } from './types.ts';

export const COMMAND: CliCommand = {
  name: 'run',
  title: 'leyyo run',
  category: 'run',
  order: 192,
  summary:
    'Runs a task of the application with its config and connections, then exits; without a task it lists them.',
  usage: ['leyyo run [<task> [args...]] [--build] [-w <app>]', 'leyyo run <task> -- <args...>'],
  details: [
    'Some work needs the application’s config and connections but is not the application serving: creating collections and indexes, running migrations, replaying dead letters, closing what ran overdue. A package or the application defines it with `tasks.define({ name, description, run })` of `@leyyo/core`, named `<area>.<name>` in dotted kebab-case. `leyyo run <task>` starts the built application with `LEYYO_TASK` (and `LEYYO_TASK_ARGS`): the lifecycle runs the bootstrap stage only (connections open, no server listens, no consumer takes messages), runs the task, shuts down and exits.',
    'Without a task it lists the tasks the application and its packages define. The words and flags after the task go to it as given; only `--build` and `-w` are the CLI’s, and after `--` everything is the task’s. `--build` builds the application first; without it the application must be built. A task runs without a time limit.',
  ],
  options: [
    { name: '<task> [args...]', does: 'the task and what it is given' },
    { name: '--build', does: 'builds the application first' },
    { name: '-w <app>', does: 'the application at a monorepo root' },
  ],
  examples: [
    {
      id: 'cli-run',
      title: 'The tasks of a small service',
      intro: 'A rentals service on SQLite: the tasks of `@leyyo/sql-migrate` and one of its own.',
      cwd: 'xx-rentals-app',
      commands: ['cat src/main.ts', 'leyyo run --build'],
    },
    {
      id: 'cli-run-task',
      title: 'A task of the application, with its arguments',
      intro:
        'After the migration and the seeds of `leyyo migrate` and `leyyo seed`; the log lines are the application’s.',
      cwd: 'xx-rentals-app',
      commands: ['leyyo run rentals.close-overdue --hours 12'],
    },
  ],
  errors: [
    { key: 'leyyo.cli.run.not-built', when: 'the application has no build; run it with `--build`' },
    { key: 'leyyo.core.task.invalid-name', when: 'a task named otherwise than `<area>.<name>`' },
  ],
  related: ['migrate', 'seed', 'start'],
  see: [{ href: '/lifecycle/', label: 'Lifecycle and shutdown' }],
  nest: 'No counterpart: a standalone application (`NestFactory.createApplicationContext`) and a script per job, or a package such as nest-commander.',
};
