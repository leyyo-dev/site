/**
 * The weights of the scoreboard rows of the NestJS comparison (`src/components/MeasuredScoreboard
 * .astro`). Who is ahead comes from the measurements (the scoreboard of the root README of
 * leyyo-dev/nest-vs-leyyo-mono, `measured-scoreboard.generated.json`); the weight is the site's own
 * reading of how much a topic matters, on the scale below (the user, 2026-12-12), with a row of its
 * own only where a row differs from its topic. A weight is an opinion, not a measurement, and the
 * page says so. Every topic of the scoreboard needs a weight: the page refuses to build without one.
 *
 * Plain TypeScript, so the page reads it as it is.
 */

/** How much a row matters. */
export type MeasuredWeight = 1 | 2 | 3;

/** The meaning of each weight, shown under the table. */
export const MEASURED_WEIGHT_SCALE: Readonly<Record<MeasuredWeight, string>> = {
  3: 'a risk in production: data lost or wrong, an outage, a security hole',
  2: 'the cost of running: memory, latency, start time, the bill',
  1: 'the time of the developer: what to write, read and wait for',
};

/** The weight of each topic, by its workspace; every row of the topic takes it. */
export const MEASURED_TOPIC_WEIGHTS: Readonly<Record<string, MeasuredWeight>> = {
  validation: 3,
  'output-routes': 3,
  di: 1,
  websocket: 2,
  messaging: 3,
  cron: 3,
  shutdown: 3,
  interceptor: 2,
  cqrs: 3,
  graphql: 3,
  cycles: 1,
  mistakes: 1,
  input: 3,
  rules: 1,
  contract: 1,
  decorators: 1,
  types: 1,
  secrets: 3,
  tenancy: 3,
  'api-docs': 1,
  live: 2,
  conflict: 2,
  'rate-limit': 3,
  crud: 1,
  sdk: 1,
  list: 2,
  roles: 3,
  texts: 1,
  config: 2,
  testing: 1,
  trace: 2,
  'first-endpoint': 1,
  ide: 1,
  abort: 2,
  idempotency: 3,
  webhook: 3,
  options: 2,
  duplicate: 3,
  footprint: 2,
  'nightly-job': 3,
  'signup-email': 3,
  'soft-delete': 3,
  history: 2,
  migration: 3,
  'db-down': 3,
  'lost-update': 3,
  context: 2,
  metrics: 2,
  logs: 2,
  upload: 3,
  lazy: 2,
  'lazy-curve': 2,
  'cold-start': 2,
  'first-minute': 2,
  'large-upload': 3,
  'watch-loop': 1,
  'hung-downstream': 3,
  'slow-client': 3,
  sse: 3,
  soak: 2,
  'build-cost': 1,
};

/** A row that matters more or less than its topic, by its id. */
export const MEASURED_ROW_WEIGHTS: Readonly<Record<string, MeasuredWeight>> = {};
