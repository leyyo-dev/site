import type { GlossaryTerm } from '../glossary.terms';

/** Logging, and the cache words leyyo’s pages use. */
export const LOGGING_TERMS: readonly GlossaryTerm[] = [
  {
    term: 'logger',
    meaning:
      'The object code writes log lines with; in leyyo one per class, named by its FQN (`logger.named(...)`).',
    href: '/logging/',
  },
  {
    term: 'log line',
    meaning: 'One record of the log: a level, a logger, a message, fields, an error.',
    href: '/logging/',
    aliases: ['log record', 'log entry'],
  },
  {
    term: 'log level',
    meaning: 'How important a line is: `trace`, `debug`, `info`, `warn`, `error`, `fatal`.',
    href: '/logging/',
    aliases: ['severity'],
  },
  {
    term: 'level per logger',
    meaning:
      'A different level for one class or a `*` pattern, changed while the service runs (`@leyyo/log-levels`).',
    href: '/log-manager/',
  },
  {
    term: 'structured logging',
    meaning: 'Log lines as JSON with named fields, to search and count, not to read by eye.',
    href: '/logging/',
  },
  {
    term: 'log fields',
    meaning:
      'The named values of a line besides its message (`{ bikeId, hours }`), masked where they are personal.',
    href: '/logging/',
  },
  {
    term: 'context fields',
    meaning:
      'The fields of the call context (its correlation id) written into every line of that call by themselves.',
    href: '/logging/',
  },
  {
    term: 'log writer',
    meaning: 'Where lines go: stdout, pino, a file; a provider of the `log-writer` area.',
    href: '/logging/',
    aliases: ['sink', 'transport (log)', 'appender'],
  },
  {
    term: 'stdout',
    meaning:
      'The process’s standard output; in a container the logs are written there and collected by the platform.',
    href: '/logging/',
  },
  {
    term: 'pino',
    meaning: 'A fast JSON logger for Node.js, one of leyyo’s log writers (`@leyyo/log-pino`).',
    href: '/logging/',
  },
  {
    term: 'ECS',
    meaning:
      'Elastic Common Schema: field names Elastic expects (`log.level`, `error.stack_trace`); `@leyyo/log-ecs` writes lines in it.',
    href: '/logging/',
    aliases: ['Elastic Common Schema'],
  },
  {
    term: 'pretty print',
    meaning: 'Log lines laid out for a person on a developer machine, JSON in production.',
    href: '/logging/',
  },
  {
    term: 'redaction',
    meaning: 'Taking secret or personal values out of a line before it is written.',
    href: '/personal-data/#log',
    aliases: ['log masking'],
  },
  {
    term: 'stack trace',
    meaning:
      'Where an error happened: the chain of calls; leyyo shortens it to the lines that matter (`@leyyo/log-stack`).',
    href: '/logging/',
    aliases: ['stack'],
  },
  {
    term: 'error chain',
    meaning: 'An error with the errors that caused it, written together in one line.',
    href: '/error-classes/#wrap',
  },
  {
    term: 'log sampling',
    meaning: 'Writing only some of many similar lines, to keep the volume down.',
    href: '/logging/',
  },
  {
    term: 'dropped lines',
    meaning: 'Lines a full log buffer could not keep, counted so the loss is seen.',
    href: '/logging/',
  },
  {
    term: 'access log',
    meaning: 'One line per HTTP call: method, path, status, duration.',
    href: '/http-server/#observing',
  },
  {
    term: 'audit log',
    meaning: 'Who did what and when, kept for accountability rather than debugging.',
    href: '/history/',
  },
  {
    term: 'log aggregation',
    meaning:
      'Collecting the lines of every pod in one place to search them: Elasticsearch, Loki, Cloud Logging.',
    href: '/logging/',
  },
  {
    term: 'cache invalidation',
    meaning:
      'Removing a cached value after its source changed; in leyyo a write forgets the key (`forget`, `@CacheEvict`) on every pod.',
    href: '/cache/#revisions',
    aliases: ['invalidation', 'forget', 'evict'],
  },
  {
    term: '@Cacheable',
    meaning:
      'A method whose answer is cached by its arguments; leyyo’s cache-aside on a service method.',
    href: '/cache/#cacheable',
  },
  {
    term: '@CacheEvict',
    meaning: 'A method that forgets cached answers when it changes their source.',
    href: '/cache/#cacheable',
  },
  {
    term: 'cache key',
    meaning: 'The name a value is cached under: `<service>:<entity>:<id>`.',
    href: '/cache/#aside',
  },
  {
    term: 'cache revision',
    meaning: 'A counter in the key, so raising it forgets a whole group of values at once.',
    href: '/cache/#revisions',
  },
  {
    term: 'two-level cache',
    meaning:
      'A local cache in each pod in front of the shared one, kept true by a broadcast forget.',
    href: '/cache/#local',
    aliases: ['near cache', 'L1 / L2'],
  },
  {
    term: 'Redis',
    meaning: 'An in-memory key-value server, used as a cache only: a restart loses everything.',
    href: '/cache/#connect',
  },
  { term: 'Memcached', meaning: 'A simple in-memory cache server.', href: '/cache/#connect' },
  {
    term: 'eviction',
    meaning: 'A cache dropping values when it is full or they expire.',
    href: '/cache/#aside',
  },
  {
    term: 'codec',
    meaning: 'How a value is turned into what the cache stores and back.',
    href: '/cache/#primitives',
  },
  {
    term: 'write-through',
    meaning:
      'Writing the cache and the source together; leyyo uses cache-aside instead and forgets on write.',
    href: '/cache/#aside',
  },
  {
    term: 'stale data',
    meaning: 'A cached value that no longer matches its source.',
    href: '/cache/#revisions',
  },
  {
    term: 'event-driven architecture',
    meaning: 'Services that react to events instead of calling each other for everything.',
    href: '/brokers/#connect',
    aliases: ['EDA'],
  },
  {
    term: 'event notification',
    meaning:
      'An event that only says something happened; readers fetch the details if they need them.',
    href: '/brokers/#connect',
  },
  {
    term: 'event-carried state transfer',
    meaning: 'An event that carries the data readers need, so they do not call back.',
    href: '/brokers/#connect',
  },
  {
    term: 'lifecycle event',
    meaning:
      'In leyyo, the event every entity write leaves: `{entity}.record-created`, `.record-updated`, `.record-trashed`, ...',
    href: '/outbox-sagas/#outbox',
  },
  {
    term: 'CloudEvents',
    meaning: 'A standard shape for describing events across systems.',
    href: '/standards/',
  },
];
