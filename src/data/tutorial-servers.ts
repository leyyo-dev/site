/**
 * The hidden helpers of the tutorials whose application runs on the containers of the Docker
 * catalog (`~/projects/manage/docker/README.md`): Kafka in `my-kafka` (`@leyyo/broker-kafka`) and
 * pg-boss on `my-postgres` (`@leyyo/queue-pgboss`). Used by the events tutorial, which sets them up,
 * and by the security tutorial, which goes on in the project it left. None of them is shown on a
 * page.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

/**
 * The password of the queue's PostgreSQL: from the generator's environment, else from the Env block
 * of the Docker catalog. The page and `.env` show `<secret>` instead; Node.js keeps a variable of
 * the environment over the one of `--env-file`.
 */
export const QUEUE_PASSWORD = `\${QUEUE_PGBOSS_PASSWORD:-$(grep -m1 '^QUEUE_PGBOSS_PASSWORD=' "$HOME/projects/manage/docker/README.md" | cut -d= -f2-)}`;

/**
 * Starts a container of the catalog that is stopped and waits until it answers; one that runs is
 * left as it is. Other projects share the containers and may stop one between two steps. A
 * container started here is written to `$LEYYO_SITE_STARTED`, and the generator stops it when its
 * run ends (dck.1.1 of the leyyo rules).
 */
export const SERVERS_UP = [
  'for c in my-kafka my-postgres; do if [ "$(docker inspect -f "{{.State.Running}}" $c)" != true ]; then docker start $c > /dev/null && echo $c >> "$LEYYO_SITE_STARTED"; fi; done',
  'for i in $(seq 1 60); do docker exec my-postgres pg_isready -q && break; sleep 1; done',
  'for i in $(seq 1 60); do docker exec my-kafka /opt/kafka/bin/kafka-topics.sh --bootstrap-server localhost:9094 --list > /dev/null 2>&1 && break; sleep 1; done',
].join('; ');

/**
 * Starts `npm run dev` in a process group of its own, once port 3000 is free and the containers
 * run, with the password of PostgreSQL from the catalog. Waits until `path` answers (not `404`),
 * for up to 180 seconds: pg-boss makes its schema on the first start, and a busy machine may take
 * long.
 */
export const startDev = (path: string): readonly string[] => [
  SERVERS_UP,
  'if curl -s -o /dev/null http://localhost:3000/hello; then echo "port 3000 answers already"; exit 1; fi',
  `export QUEUE_PGBOSS_PASSWORD="${QUEUE_PASSWORD}"; set -m; nohup npm run dev > dev.log 2>&1 < /dev/null & echo $! > dev.pid`,
  `for i in $(seq 1 360); do s=$(curl -s -o /dev/null -w "%{http_code}" http://localhost:3000${path}); [ "$s" != "000" ] && [ "$s" != "404" ] && break; sleep 0.5; done`,
];

/**
 * `startDev` with more variables of the environment for the server (`export X="..."` each), such as
 * a password of the catalog the page shows as `<secret>`: the entities tutorial adds
 * `SQL_POSTGRES_FLEET_PASSWORD`.
 */
export const startDevWith = (path: string, exports: readonly string[]): readonly string[] => {
  const [up, free, start, wait] = startDev(path);
  return [up!, free!, `${exports.join('; ')}; ${start!}`, wait!];
};

/** The tools of Kafka in `my-kafka`, on its port for the host. */
export const kafka = (tool: string, args: string): string =>
  `docker exec my-kafka /opt/kafka/bin/${tool}.sh --bootstrap-server localhost:9094 ${args}`;

/**
 * Starts the events tutorial on a Kafka without its state: the group and the topics of an earlier
 * run are deleted, the topic is made again with the driver's 3 partitions, and the group gets its
 * offsets at the start, so the listener reads every event however late it joins the group.
 */
export const RESET_KAFKA: readonly string[] = [
  `${kafka('kafka-consumer-groups', '--delete --group my-api.receipts')} > /dev/null 2>&1 || true`,
  `for t in rentals.bike-rented rentals.bike-rented.dlq; do ${kafka('kafka-topics', '--delete --if-exists --topic "^$t$"')}; done`,
  `for i in $(seq 1 60); do ${kafka('kafka-topics', '--list')} | grep -q -x -E 'rentals\\.bike-rented(\\.dlq)?' || break; sleep 1; done`,
  `${kafka('kafka-topics', '--create --topic rentals.bike-rented --partitions 3 --replication-factor 1')} > /dev/null`,
  `${kafka('kafka-consumer-groups', '--reset-offsets --to-earliest --group my-api.receipts --topic rentals.bike-rented --execute')} > /dev/null`,
];

/**
 * Waits until the group committed every event it read, at most 60 seconds, so the listener has
 * handled the events of a step (and queued their mails) before its server stops: a step that comes
 * after reads their receipts. The stop itself drains (the core answers `SIGTERM`): the consumer
 * commits and leaves its group, so a restarted server reads at once.
 */
export const KAFKA_COMMITTED = `for i in $(seq 1 60); do ${kafka('kafka-consumer-groups', '--describe --group my-api.receipts')} 2>/dev/null | awk '$1 == "my-api.receipts" && $6 != "0" { lag = 1 } $1 == "my-api.receipts" { seen = 1 } END { exit (lag || !seen) }' && break; sleep 1; done`;

/**
 * Drops the schema of the tutorial's pg-boss in `my-postgres`: its queues and jobs. pg-boss makes it
 * again when the application starts. psql runs in the container, over its socket.
 */
export const RESET_QUEUE =
  'docker exec my-postgres psql -q -U yelmer -d leyyo_test -c "DROP SCHEMA IF EXISTS velo_jobs CASCADE" 2>&1 | grep -v NOTICE || true';

/**
 * Writes `.start-failed.cjs`, which prints the log line of a failed start (`application start
 * failed`, one JSON line) from its input with a field per line, without what changes on every
 * run or machine: the time, the duration, the correlation id and the stacks (absolute paths).
 */
export const START_FAILED_PRINTER = `cat > .start-failed.cjs <<'EOF'
const input = require('node:fs').readFileSync(0, 'utf8');
const strip = (value) => {
  if (value !== null && typeof value === 'object') {
    delete value.stack;
    Object.values(value).forEach(strip);
  }
};
for (const line of input.split('\\n').filter((l) => l.includes('"application start failed"'))) {
  const entry = JSON.parse(line);
  delete entry.time;
  if (entry.fields !== undefined && 'durationMs' in entry.fields) entry.fields.durationMs = '…';
  if (entry.context !== undefined && 'correlationId' in entry.context) entry.context.correlationId = '…';
  strip(entry.error);
  console.log(JSON.stringify(entry, null, 2));
}
EOF`;
