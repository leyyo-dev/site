import type { CliCommand } from './types.ts';

export const COMMAND: CliCommand = {
  name: 'seed',
  title: 'leyyo seed',
  category: 'run',
  order: 190,
  summary: 'Runs the seeds of the environment: a shortcut of leyyo run <area>.seed.',
  usage: ['leyyo seed [<area>] [--<tech> [<connection>]] [--build] [-w <app>]'],
  details: [
    'Seeds are the starting data of an environment: demo customers in `development`, the roles every environment needs in all of them. They live next to the migrations, one folder per environment (`src/assets/seeds/{tech}/{connection}/{environment}/S001__name.sql`), and `leyyo seed` runs those of `DEPLOY_ENV`, each once, recorded in the same history. The area and the connection are chosen as for `leyyo migrate`; `leyyo start --seed` runs them at bootstrap.',
  ],
  options: [
    { name: '<area>', does: 'the data source area; `sql` when missing' },
    { name: '--<tech> [<connection>]', does: 'one driver’s connections, or one by name' },
    { name: '--build', does: 'builds the application first' },
    { name: '-w <app>', does: 'the application at a monorepo root' },
  ],
  examples: [
    {
      id: 'cli-seed',
      title: 'The demo rentals of development',
      intro: '`DEPLOY_ENV=development` in the application’s `.env` picks the folder.',
      cwd: 'xx-rentals-app',
      commands: [
        'cat src/assets/seeds/sqlite/main/development/S001__demo_rentals.sql',
        'leyyo seed',
      ],
    },
  ],
  related: ['migrate', 'run', 'start'],
  see: [{ href: '/migrate/', label: 'Migrations and seeds' }],
};
