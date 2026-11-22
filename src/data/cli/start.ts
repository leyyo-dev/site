import type { CliCommand } from './types.ts';

export const COMMAND: CliCommand = {
  name: 'start',
  title: 'leyyo start',
  category: 'run',
  order: 195,
  summary:
    'Starts the application of the project: its dev script, watching the sources, or its build with --prod.',
  usage: ['leyyo start [-w <app>] [--prod] [--migrate] [--seed]'],
  details: [
    'It finds the application of the project (an `x-bare-app` or `x-nest-app`, the project itself or a workspace of a monorepo; `-w` names one when there are several) and runs its `dev` script, which starts it from the sources and starts it again on every change. `--prod` runs `build`, then `start`: the application as a container would run it.',
    '`--migrate` and `--seed` start it with `*_MIGRATE_ON_START=true` / `*_SEED_ON_START=true` of every area (`SQL_`, `DOCUMENT_`, `WIDECOLUMN_`, `GRAPHDB_`, `COLUMNAR_`, `SEARCH_`, `VECTOR_`, `TIMESERIES_`), the same as setting them by hand, so the bootstrap brings the databases up to date before the servers listen. The application runs until Ctrl-C, without a time limit. `leyyo dev` starts it the same way, with the servers it needs.',
  ],
  options: [
    { name: '-w <app>', does: 'the application at a monorepo root' },
    { name: '--prod', does: '`build`, then `start`' },
    { name: '--migrate', does: 'the migrations of every area at bootstrap' },
    { name: '--seed', does: 'the seeds of every area at bootstrap' },
  ],
  examples: [],
  related: ['dev', 'run', 'migrate', 'seed'],
  nest: '`nest start [--watch]` compiles and runs the application; migrations are the ORM’s business.',
};
