import type { CliCommand } from './types.ts';

export const COMMAND: CliCommand = {
  name: 'dev',
  title: 'leyyo dev',
  category: 'run',
  order: 200,
  summary:
    'The local development environment of a service, or of several services of a monorepo: the containers its drivers need, their keys in .env, a trace dashboard, and the service.',
  usage: [
    'leyyo dev [<name>...] [-w <app>] [--no-dashboard] [--no-env] [--dry-run] [--stop] [--migrate] [--seed] [--restart] [--no-wait]',
  ],
  details: [
    'The driver packages among the application’s dependencies name the servers they need: `@leyyo/sql-postgres` a PostgreSQL, `@leyyo/cache-redis` a Redis, `@leyyo/broker-kafka` a Kafka. The containers run through docker compose, in the compose project `leyyo-resources` of leyyo’s test containers and its network `ly`: `leyyo dev` writes the compose file of its catalog and overrides to `~/.leyyo/dev/compose.yaml` (one service per server, `ly-postgres` in the profile `postgres`; rewritten on every run) and runs `docker compose -p leyyo-resources -f ~/.leyyo/dev/compose.yaml --profile <name>... up -d --no-recreate <container>...` for the missing and stopped containers of the service: compose pulls a missing image, creates a missing container and starts a stopped one; a paused one is unpaused, a running one used. `--no-recreate` keeps every container of the project as it is, so a container is never made again, stopped or removed, and the data of other projects stays. The services set themselves up as leyyo’s compose file has them: MongoDB its replica set and MSSQL its database in their healthchecks, Couchbase its cluster and buckets in its entrypoint. Each container is waited for: its first host port, then its health where its service has a healthcheck, then its readiness command (`docker exec`, e.g. `pg_isready`), 120 seconds by default. A container of the same name made without compose (`docker run`, an older `leyyo dev`) is started with plain `docker start`, used as it is and reported; remove it to let compose make it. Without `docker compose` (the compose plugin of docker v2) it stops with `leyyo.cli.dev.no-compose`; there is no `docker run` fallback. `--stop` stops the running containers of the service that the project owns (`docker compose ... stop`; they stay, with their data) and starts nothing; `docker compose -p leyyo-resources -f ~/.leyyo/dev/compose.yaml ps` lists them.',
    'The `.env` of the application gets the keys of its drivers (`SQL_POSTGRES_HOST`, `_PORT`, ...): only missing keys are written, under a comment naming the container, and a key you set to another value is kept and reported, never overwritten. The Aspire dashboard runs beside them (traces on `http://localhost:48888`), and the service starts as `leyyo start` starts it, with `OTEL_EXPORTER_OTLP_ENDPOINT` pointing at it. Ctrl-C stops the service; the containers keep running for the next start.',
    'The CLI carries its own catalog of servers; `~/.leyyo/dev.json` (yours) and `leyyo.dev` in the application’s package.json (the project’s) override it: another data folder, a port, a server the drivers do not name. A port of the application (`appPorts` of the overrides, `PRJ_PORT`, `PORT` or `SERVER_PORT` of its `.env`) that a container would take fails before anything runs. An override that changes a container which exists already (a port, a password) reaches it only after the container is removed: `--no-recreate` never makes it again. `--dry-run` prints the docker commands and the `.env` changes, and runs or writes nothing (the compose file neither); it still asks docker what exists.',
    'Two services on one port stop the command before anything starts, naming both (`leyyo.cli.dev.port-shared`); `leyyo dev` never moves a service to another port. A `.env.example` is never read as the `.env`, so when two share a port because a service has no `.env` beside a `.env.example` that names one, the `fix` names the example to copy. A port that answers before its service was started is held by something else (an earlier run, another program): a warning names the service and the port, the service starts all the same (its own error says whether it could listen), and those that wait for it start without a wait (`portHeld` of the result).',
    'At the root of a monorepo with several applications (cli 2.0.155), `leyyo dev` runs them all together and `leyyo dev orders web` those named (a folder or package name each); one name, `-w <app>` or a run inside one application’s folder runs that one alone. The servers are the union of what the services need, each container once; two services that set one server differently in their `leyyo.dev` stop the command (`leyyo.cli.dev.server-differs`). Each service keeps its own port (`PRJ_PORT`, `PORT` or `SERVER_PORT` of its `.env`, else `appPorts` of its `leyyo.dev`, else the default of its config, else 8040); two on one port stop the command before anything starts (`leyyo.cli.dev.port-shared`), and no service is moved to another port. A remote that reads its address from a config section, as `leyyo g remote` writes it, gets `http://127.0.0.1:<port>` of the service of the run that serves its contract, in that field’s variable (`ORDER_REMOTE_BASE_URL`), matched by the contract’s class name; what cannot be read statically is named in the caller’s `leyyo.dev` (`{ "calls": { "ORDERS_URL": "orders" } }`). The address goes into the process’s environment, never into its `.env`, and a variable the `.env` or the shell already sets is kept and reported. The addresses are `http://` only: a service runs without TLS in development, so there is nothing to read an `https` address from. A remote whose contract no service of the run serves (another repository, or one left out of `leyyo dev orders web`) gets no address: the start summary names it with the variable to set, as a warning when neither the `.env` nor the shell sets it.',
    '**The order.** A service starts after the services it was given the address of are ready, that is when their port accepts connections; the order is the calls the addresses already show, so nothing is declared for it (`starts after  service=web after=[orders]`). A service that does not answer within a minute, or ended first, is a warning and its callers start anyway. Services that call each other in a cycle start together, and the cycle is named. Ready is the port, and for a service with `@leyyo/app-infra` in its `dependencies` also its startup probe (`/{context path}/infra/startup`, or `/infra/startup`, on `SERVER_INTERNAL_PORT` when it is set) no longer answering 503, so a server that listens before its connections are up is waited for; the context path is `PRJ_CONTEXT_PATH` or the package name without the scope, and a probe found at neither place leaves the port to decide. `--no-wait` starts all at once. Each process gets its own `OTEL_SERVICE_NAME`: the value its `.env` sets, else its package name without the scope (`@acme/orders` → `orders`, the name the leyyo telemetry uses), else its name in the run; a value the shell sets is not passed on. Every line carries the service’s name in front (`orders | listening on 8041`). A service that ends is reported with its exit code and the others keep running. Nothing is started again by default: the `dev` script is a watch that outlives a crash of its server and starts it on the next file change, so a script that ended could not run at all, and a loop of restarts would bury its error. `--restart` starts a script that ended with another code than 0 again after 1 s, 2 s, 4 s, … up to 30 s, from 1 s again after a minute up; an end with 0, or a script that could not be started, is not tried again; Ctrl-C, `SIGTERM` and a closed terminal stop every service as a process group, wait 8 s and kill what is left. The containers keep running.',
  ],
  options: [
    {
      name: '<name>...',
      does: 'the services of a monorepo to run together (all of them by default)',
    },
    { name: '-w <app>', does: 'the application at a monorepo root' },
    { name: '--no-dashboard', does: 'without the trace dashboard' },
    { name: '--no-env', does: 'leaves `.env` alone' },
    { name: '--dry-run', does: 'prints what it would run and write' },
    {
      name: '--stop',
      does: 'stops the running containers of the service (they stay, with their data) and starts nothing',
    },
    { name: '--no-wait', does: 'starts every service at once, not after the services it calls' },
    {
      name: '--restart',
      does: 'starts a service whose `dev` script failed again, with a doubling wait up to 30 s',
    },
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
      key: 'leyyo.cli.dev.no-compose',
      when: 'docker has no `compose` (the compose plugin of docker v2); there is no `docker run` fallback',
    },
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
