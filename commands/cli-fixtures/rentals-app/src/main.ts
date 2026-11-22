// The entry point of the rentals service: the SQLite connection, a task of its own, the lifecycle.
import { lifecycle, logger, tasks } from '@leyyo/core';
import { sqls } from '@leyyo/sql';
import '@leyyo/sql-migrate';
import { SQL_SQLITE_CONFIG, SqlSqlite } from '@leyyo/sql-sqlite';

const log = logger.named('velo.rentals.Main');

SqlSqlite.create().configure(SQL_SQLITE_CONFIG).attach(); // SQL_SQLITE_*

tasks.define({
  name: 'rentals.close-overdue',
  description: 'Closes the rentals that ran past their hours: rentals.close-overdue [--hours 24]',
  run: async (args) => {
    const at = args.indexOf('--hours');
    const hours = at < 0 ? 24 : Number(args[at + 1]);
    const { affected } = await sqls.get().execute("UPDATE rentals SET closed = 1 WHERE hours > ? AND closed = 0", [hours]);
    log.info('overdue rentals closed', { hours, closed: affected });
  },
});

await lifecycle.start();
