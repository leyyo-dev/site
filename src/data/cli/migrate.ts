import type { CliCommand } from './types.ts';

export const COMMAND: CliCommand = {
  name: 'migrate',
  title: 'leyyo migrate',
  category: 'run',
  order: 185,
  summary: 'Runs the migrations of the application: a shortcut of leyyo run <area>.migrate.',
  usage: ['leyyo migrate [<area>] [--<tech> [<connection>]] [--build] [-w <app>]'],
  details: [
    'Every data source area of the platform migrates the same way (`@leyyo/migrate`, Flyway’s model: forward only, each step once, recorded in a history on its connection): SQL files in the application’s assets (`src/assets/migrations/{tech}/{connection}/V001__name.sql`) or steps in code, run in one order by version. `leyyo migrate` is `leyyo run sql.migrate`; another area is its first word (`document`, `widecolumn`, `graphdb`, `columnar`, `search`, `vector`, `timeseries`).',
    '`--<tech>` limits it to the connections of a driver, `--mysql reports` to one of them by name (`main` without a name); without them every connection that has migrations runs. A second run applies nothing new. `leyyo start --migrate` runs the migrations of every area at bootstrap instead, which a pod in Kubernetes does with `*_MIGRATE_ON_START=true`.',
  ],
  options: [
    { name: '<area>', does: 'the data source area; `sql` when missing' },
    { name: '--<tech> [<connection>]', does: 'one driver’s connections, or one of them by name' },
    { name: '--build', does: 'builds the application first' },
    { name: '-w <app>', does: 'the application at a monorepo root' },
  ],
  examples: [
    {
      id: 'cli-migrate',
      title: 'The first migration, then nothing new',
      intro: 'One SQL file for SQLite; the second run finds it in the history.',
      cwd: 'xx-rentals-app',
      prepare: [
        'cp -R "$FIXTURES/rentals-app/." . && npm install --no-audit --no-fund >/dev/null 2>&1 && npm run build >/dev/null 2>&1',
      ],
      commands: [
        'cat src/assets/migrations/sqlite/main/V001__create_rentals.sql',
        'leyyo migrate --sqlite',
        'leyyo migrate',
      ],
    },
  ],
  errors: [{ key: 'leyyo.cli.migrate.invalid-area', when: 'an area that is no kebab-case word' }],
  related: ['seed', 'run', 'start'],
  see: [{ href: '/migrate/', label: 'Migrations and seeds' }],
};
