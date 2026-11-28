import type { CliCommand } from './types.ts';

export const COMMAND: CliCommand = {
  name: 'dev',
  title: 'leyyo dev',
  category: 'run',
  order: 200,
  summary:
    'The local development environment of one service: the containers its drivers need, their keys in .env, a trace dashboard, and the service.',
  usage: ['leyyo dev [-w <app>] [--no-dashboard] [--no-env] [--dry-run] [--migrate] [--seed]'],
  details: [
    'The driver packages among the application’s dependencies name the servers they need: `@leyyo/sql-postgres` a PostgreSQL, `@leyyo/cache-redis` a Redis, `@leyyo/broker-kafka` a Kafka. For each, a missing image is pulled, a missing container is run, a stopped one started, and each is waited for until its readiness check answers; a container is never stopped, removed or created again, so the data of other projects stays. A container created now runs its one-time setup (the replica set of MongoDB, the buckets of Couchbase).',
    'The `.env` of the application gets the keys of its drivers (`SQL_POSTGRES_HOST`, `_PORT`, ...): only missing keys are written, under a comment naming the container, and a key you set to another value is kept and reported, never overwritten. The Aspire dashboard runs beside them (traces on `http://localhost:18888`), and the service starts as `leyyo start` starts it, with `OTEL_EXPORTER_OTLP_ENDPOINT` pointing at it. Ctrl-C stops the service; the containers keep running for the next start.',
    'The CLI carries its own catalog of servers; `~/.leyyo/dev.json` (yours) and `leyyo.dev` in the application’s package.json (the project’s) override it: another data folder, a port, a server the drivers do not name. A port of the application (`appPorts` of the overrides, `PRJ_PORT`, `PORT` or `SERVER_PORT` of its `.env`) that a container would take fails before anything runs. `--dry-run` prints the docker commands, with passwords as `***`, and the `.env` changes, and runs or writes nothing.',
  ],
  options: [
    { name: '-w <app>', does: 'the application at a monorepo root' },
    { name: '--no-dashboard', does: 'without the trace dashboard' },
    { name: '--no-env', does: 'leaves `.env` alone' },
    { name: '--dry-run', does: 'prints what it would run and write' },
    { name: '--migrate', does: 'the migrations of every area at bootstrap' },
    { name: '--seed', does: 'the seeds of every area at bootstrap' },
  ],
  examples: [
    {
      id: 'cli-dev',
      title: 'A service on SQLite, then on PostgreSQL',
      intro:
        'SQLite needs no server, so only the dashboard comes; with the PostgreSQL driver come its container (used as it is, since it already runs on the machine that made this page) and its keys in `.env`. A dry run: nothing is started or written.',
      cwd: 'xx-rentals-app',
      commands: [
        'leyyo dev --dry-run',
        'npm pkg set dependencies.@leyyo/sql-postgres=^2.0.0 && leyyo dev --dry-run',
      ],
      cleanup: ['npm pkg delete dependencies.@leyyo/sql-postgres'],
    },
  ],
  errors: [
    {
      key: 'leyyo.cli.dev.port-taken',
      when: 'a port of the application is a host port of a container, or two containers share one',
    },
    {
      key: 'DevNotReadyError',
      when: 'a container did not answer its readiness check in time (120 s by default)',
    },
  ],
  related: ['start', 'migrate', 'seed'],
  see: [{ href: '/health-metrics-traces/', label: 'Health, metrics and traces' }],
  nest: 'No counterpart: a docker-compose file written and kept by hand.',
};
