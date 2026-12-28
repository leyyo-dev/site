import type { GlossaryTerm } from '../glossary.terms';

/** Running in production: Kubernetes, observability, cache, i18n, tooling and testing. */
export const OPERATIONS_TERMS: readonly GlossaryTerm[] = [
  {
    term: 'pod',
    meaning: 'One running copy of a service in Kubernetes.',
    href: '/lifecycle/#shutdown',
    aliases: ['replica', 'instance'],
  },
  {
    term: 'Kubernetes',
    meaning: 'The platform that runs, scales and replaces the pods of services.',
    href: '/lifecycle/#shutdown',
    aliases: ['k8s'],
  },
  {
    term: 'readiness probe',
    meaning: 'The check Kubernetes calls to decide whether a pod gets traffic.',
    href: '/lifecycle/#shutdown',
  },
  {
    term: 'liveness probe',
    meaning: 'The check Kubernetes calls to decide whether a pod must be restarted.',
    href: '/health-metrics-traces/',
  },
  {
    term: 'rolling deploy',
    meaning: 'Replacing the pods of a service one by one, so it keeps answering.',
    href: '/lifecycle/#shutdown',
    aliases: ['rolling update'],
  },
  {
    term: 'terminationGracePeriodSeconds',
    meaning: 'How long Kubernetes waits after SIGTERM before it kills a pod.',
    href: '/lifecycle/#shutdown',
  },
  {
    term: 'ConfigMap',
    meaning: 'Kubernetes’ object of config values given to pods.',
    href: '/configuration/',
  },
  {
    term: 'cold start',
    meaning: 'The time a new process takes before it answers its first call.',
    href: '/lazy-loading/#unit',
  },
  {
    term: 'horizontal scaling',
    meaning: 'Adding pods instead of making one bigger; why leyyo’s jobs claim their runs.',
    href: '/scheduler/',
  },
  {
    term: 'observability',
    meaning: 'Seeing what a running system does from its logs, metrics and traces.',
    href: '/observability/',
  },
  {
    term: 'structured logging',
    meaning: 'Log lines as JSON with named fields, to search and count, not read by eye.',
    href: '/logging/',
  },
  {
    term: 'log level',
    meaning:
      'How important a line is: trace, debug, info, warn, error, fatal; changeable per class while running.',
    href: '/logging/',
    aliases: ['logger level'],
  },
  {
    term: 'log manager',
    meaning: 'Turning logs on or off for a class or a pattern from a central application.',
    href: '/log-manager/',
  },
  {
    term: 'correlation id',
    meaning: 'The id of one flow, in every log line and every call and event of it.',
    href: '/carrying-values/#id',
    aliases: ['request id'],
  },
  {
    term: 'metric',
    meaning: 'A number measured over time, scraped by Prometheus, named `<area>_<name>_<unit>`.',
    href: '/health-metrics-traces/',
    aliases: ['Prometheus'],
  },
  {
    term: 'counter',
    meaning: 'A metric that only grows (`_total`).',
    href: '/health-metrics-traces/',
  },
  {
    term: 'histogram',
    meaning: 'A metric of how values spread (durations), in buckets.',
    href: '/health-metrics-traces/',
  },
  {
    term: 'label',
    meaning: 'A name and value on a metric (`service`, `status_code`); never an unbounded value.',
    href: '/health-metrics-traces/',
  },
  {
    term: 'trace',
    meaning:
      'The path of one request through every service it touched, step by step with its time.',
    href: '/health-metrics-traces/',
    aliases: ['distributed tracing'],
  },
  {
    term: 'span',
    meaning: 'One step of a trace: a call, a query, a handler.',
    href: '/health-metrics-traces/',
  },
  {
    term: 'OpenTelemetry',
    meaning: 'The standard for traces, metrics and logs, and its SDKs.',
    href: '/health-metrics-traces/',
    aliases: ['OTel'],
  },
  {
    term: 'traceparent',
    meaning: 'The W3C header that carries a trace from one service to the next.',
    href: '/health-metrics-traces/',
  },
  {
    term: 'health check',
    meaning: 'An endpoint that says whether the service and what it depends on work.',
    href: '/health-metrics-traces/',
  },
  {
    term: 'error watch',
    meaning: 'A central application told when chosen errors happen, through the hub.',
    href: '/error-classes/#watching',
  },
  {
    term: 'duration limits',
    meaning: 'Expected, warning and error times of a call; a slow one is logged at its level.',
    href: '/handlers/#time',
  },
  {
    term: 'cache',
    meaning: 'A fast copy of data kept near its users, so the source is asked less.',
    href: '/cache/#connect',
  },
  {
    term: 'cache-aside',
    meaning:
      'Read the cache; on a miss read the source and put it in the cache; a write clears the key.',
    href: '/cache/#aside',
    aliases: ['lazy loading cache'],
  },
  {
    term: 'negative caching',
    meaning:
      'Caching "not found" for a while, so a missing key does not reach the database again and again.',
    href: '/cache/#aside',
  },
  {
    term: 'cache hit / miss',
    meaning: 'Whether the value was found in the cache.',
    href: '/cache/#aside',
  },
  {
    term: 'invalidation',
    meaning: 'Removing a cached value that is no longer true, after a write.',
    href: '/cache/#revisions',
  },
  {
    term: 'single flight',
    meaning: 'Concurrent misses of one key go to the source once; the others share its answer.',
    href: '/cache/#single-flight',
    aliases: ['cache stampede', 'thundering herd'],
  },
  {
    term: 'local cache',
    meaning:
      'A cache in the pod’s own memory, in front of the shared one; cleared on every pod by a broadcast.',
    href: '/cache/#local',
  },
  {
    term: 'memoization',
    meaning:
      'Keeping the result of a computation for the same input; leyyo’s `asl.memo` keeps it for one call.',
    href: '/call-context/#memo',
  },
  {
    term: 'i18n',
    meaning:
      'Internationalization: texts in the caller’s language, dates and numbers in its locale.',
    href: '/i18n-by-fqn/',
    aliases: ['internationalization'],
  },
  {
    term: 'l10n',
    meaning: 'Localization: the texts and formats of one language and region.',
    href: '/locales/',
    aliases: ['localization'],
  },
  {
    term: 'locale',
    meaning: 'A language and a region as a tag (`tr-TR`, `zh-Hant`).',
    href: '/locales/',
  },
  {
    term: 'BCP 47',
    meaning: 'The standard form of language tags (`en-GB`, `en-x-velo`).',
    href: '/locales/',
  },
  {
    term: 'Accept-Language',
    meaning: 'The header with the languages a caller prefers.',
    href: '/locales/#attach',
  },
  {
    term: 'fallback language',
    meaning: 'The language a text is taken from when it has none in the caller’s.',
    href: '/i18n-by-fqn/',
  },
  {
    term: 'text key',
    meaning: 'In leyyo, a text is found by the FQN of what it belongs to, not by a free key.',
    href: '/i18n-by-fqn/',
  },
  {
    term: 'pluralization',
    meaning: 'Choosing the form of a text by a count (one bike, 3 bikes).',
    href: '/i18n-by-fqn/',
  },
  {
    term: 'CLI',
    meaning: 'Command-line interface: `leyyo new`, `leyyo generate`, `leyyo extract`, `leyyo run`.',
    href: '/cli/',
  },
  {
    term: 'scaffolding',
    meaning: 'Generating the files of a new project or class from a template.',
    href: '/cli/',
  },
  {
    term: 'codemod',
    meaning: 'A program that rewrites source code, as `leyyo convert nest` does.',
    href: '/cli/',
  },
  {
    term: 'linting',
    meaning: 'Checking code for mistakes and style without running it (ESLint).',
    href: '/editor/',
  },
  {
    term: 'language server',
    meaning: 'What gives an editor completion and errors; leyyo adds its own for FQNs and types.',
    href: '/editor/',
  },
  { term: 'unit test', meaning: 'A test of one piece of code alone.', href: '/test-kit/' },
  {
    term: 'integration test',
    meaning: 'A test of pieces working together, with real or stand-in services.',
    href: '/test-kit/',
  },
  {
    term: 'test double',
    meaning: 'A stand-in for a real dependency in a test: a fake, a stub, a mock.',
    href: '/test-kit/',
    aliases: ['mock', 'stub', 'fake'],
  },
  {
    term: 'test kit',
    meaning: 'leyyo’s helpers that start an application in a test and call it without a network.',
    href: '/test-kit/',
  },
  { term: 'fixture', meaning: 'Data or a setup a test starts from.', href: '/test-kit/' },
  {
    term: 'emulator',
    meaning: 'A local stand-in of a cloud service (Pub/Sub, Firestore, Azurite) for tests.',
    href: '/test-kit/',
  },
  {
    term: 'Vitest',
    meaning: 'The test runner leyyo’s packages and projects use.',
    href: '/test-kit/',
  },
  {
    term: 'use case',
    meaning:
      'A numbered thing a package does, written in its `docs/use-cases.md` with the tests that prove it.',
    href: '/common-mistakes/',
  },
  {
    term: 'common mistake',
    meaning:
      'A mistake a developer can make with the platform and what it does about it, proven by tests.',
    href: '/common-mistakes/',
  },
];
