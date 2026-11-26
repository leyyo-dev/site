/**
 * The Guru group (the user, 2026-11-27): for those who write packages that make leyyo richer (a
 * decorator, a pipe, a driver for an SMS provider or a NoSQL store, a format like `Email`), not for
 * those who build an application on it. The sections that teach these already sit on the pages of
 * their area (the `guru` level); this file gathers them, once, for the sidebar and for `/extend/`.
 *
 * Plain TypeScript, so the config and the page read it as it is.
 */

export interface GuruLink {
  readonly label: string;
  readonly href: string;
  /** What it lets a package do, in one line. */
  readonly about: string;
}

export interface GuruTopic {
  readonly id: string;
  readonly label: string;
  /** Shown on the sidebar as its own collapsed list, instead of one by one. */
  readonly isNested: boolean;
  readonly links: readonly GuruLink[];
}

export const GURU_TOPICS: readonly GuruTopic[] = [
  {
    id: 'rules-and-types',
    label: 'Rules and types',
    isNested: false,
    links: [
      {
        label: 'A decorator of your own',
        href: '/decorator-utilities/#define',
        about: 'Define a decorator with an FQN, its targets and its rules of use.',
      },
      {
        label: 'A decorator that does work',
        href: '/decorator-utilities/#own-work',
        about: 'A decorator that wraps a method, and the registry as a source.',
      },
      {
        label: 'A validator of your own',
        href: '/business-rules/#validator',
        about: '`defineValidator`: a rule with its FQN, options and message.',
      },
      {
        label: 'A pipe of your own',
        href: '/business-rules/#pipe',
        about: '`definePipe`: change a value at a stage of the pipeline.',
      },
      {
        label: 'A format, like Email',
        href: '/business-rules/#format',
        about: 'A named type with its primitive, validator and canonical pipe.',
      },
      {
        label: 'A type of your own',
        href: '/types/#own-type',
        about: '`defineType`: a type the runtime reads, with its mask and JSON Schema.',
      },
      {
        label: 'Type trees',
        href: '/types/#trees',
        about: 'Reading type expressions as trees, for tools.',
      },
      {
        label: 'A package of rules',
        href: '/class-rules/#package',
        about: 'Rules a company shares across its services.',
      },
      {
        label: 'A stereotype of your own',
        href: '/stereotypes/#own-stereotype',
        about: 'A new kind of class in the registry, with its sub-kinds.',
      },
      {
        label: 'An FQN from the package name',
        href: '/stereotypes/#fqn-in-code',
        about: 'FQNs without a decorator, and the namespace of a package.',
      },
    ],
  },
  {
    id: 'package',
    label: 'Your package',
    isNested: false,
    links: [
      {
        label: 'Developer errors of your package',
        href: '/developer-errors/#own',
        about: 'Keys, hints and fixes for the mistakes of your users.',
      },
      {
        label: 'Config of your package',
        href: '/config/#for-authors',
        about: 'Typed config sections with your prefix.',
      },
      {
        label: 'The manifest',
        href: '/manifest/#format',
        about: 'What your package declares about itself at build.',
      },
      {
        label: 'Editor support',
        href: '/editor/#own-entry',
        about: 'Completion and checks for your package in the editor.',
      },
      {
        label: 'One copy, assets, test state',
        href: '/test-kit/#package-state',
        about: 'The package guard, assets and `$test` methods.',
      },
      {
        label: 'Shared test suites',
        href: '/test-kit/#shared-suites',
        about: 'One suite every driver of an area passes.',
      },
      {
        label: 'What a package adds to observability',
        href: '/health-metrics-traces/#package-parts',
        about: 'Metrics, traces and health of your package.',
      },
      {
        label: 'Events of your package',
        href: '/local-events/#packages',
        about: 'A package that emits its own local events.',
      },
    ],
  },
  {
    id: 'platform',
    label: 'The platform underneath',
    isNested: false,
    links: [
      {
        label: 'A transport of your own',
        href: '/handlers/#transport',
        about: 'Run handlers on a new transport through the same pipeline.',
      },
      {
        label: 'Hosts, middleware and time',
        href: '/handlers/#transport-tools',
        about: 'The tools of a transport author.',
      },
      {
        label: 'Streamed inputs and schema tags',
        href: '/handlers/#author-options',
        about: 'Options of handlers for package authors.',
      },
      {
        label: 'The call context, for packages',
        href: '/call-context/#authors',
        about: 'The scope, forks and inbound filters.',
      },
      {
        label: 'The container, for packages',
        href: '/dependency-injection/#authors',
        about: 'The container of an instance, and the graph.',
      },
      {
        label: 'Decorators, for packages',
        href: '/decorator-utilities/#authors',
        about: 'Definitions, categories, order and replaced classes.',
      },
      {
        label: 'An extension of the lifecycle',
        href: '/lifecycle/#extensions',
        about: 'Stages and hooks a package adds.',
      },
      {
        label: 'A provider area of your own',
        href: '/providers/#own-area',
        about: 'A new kind of provider an application attaches.',
      },
      {
        label: 'A connection of your own',
        href: '/providers/#own-connection',
        about: 'Connections with the core’s rules.',
      },
      {
        label: 'A pool of your own',
        href: '/providers/#own-pool',
        about: 'A pool that follows the core’s rules.',
      },
      {
        label: 'A hub area of your own',
        href: '/hub/#own-area',
        about: 'Channels from a central application, on a transport of yours.',
      },
      {
        label: 'A settings server',
        href: '/settings/#remote',
        about: 'Serve settings to the pods.',
      },
      {
        label: 'A route a package adds',
        href: '/http-server/#add-route',
        about: 'Endpoints that come with a package.',
      },
      {
        label: 'Extending GraphQL',
        href: '/graphql/#extending',
        about: 'The engine and a transport of your own.',
      },
      {
        label: 'A CQRS transport',
        href: '/cqrs/#own-transport',
        about: 'Commands over a transport of your own.',
      },
    ],
  },
  {
    id: 'drivers',
    label: 'Drivers of your own',
    isNested: true,
    links: [
      { label: 'SMS', href: '/sms/#own-driver', about: 'An SMS provider behind the one SMS API.' },
      {
        label: 'E-mail',
        href: '/email/#own-driver',
        about: 'A mail provider behind the one e-mail API.',
      },
      { label: 'Payments', href: '/payments/#own-driver', about: 'A payment provider.' },
      { label: 'LLMs', href: '/llm/#own-driver', about: 'A model provider.' },
      {
        label: 'Message brokers',
        href: '/brokers/#own-driver',
        about: 'A broker behind the one broker API.',
      },
      { label: 'Job queues', href: '/queues/#own-driver', about: 'A queue backend.' },
      { label: 'Pub/sub', href: '/pubsub/#own-driver', about: 'A pub/sub backend.' },
      { label: 'MQTT', href: '/mqtt/#own-driver', about: 'An MQTT client library.' },
      { label: 'SQL', href: '/sql/#own-driver', about: 'A SQL database.' },
      { label: 'NewSQL', href: '/newsql/#own-driver', about: 'A distributed SQL database.' },
      { label: 'Document stores', href: '/document/#own-driver', about: 'A NoSQL document store.' },
      { label: 'Caches', href: '/cache/#own-driver', about: 'A cache server.' },
      { label: 'Search engines', href: '/search/#own-driver', about: 'A search engine.' },
      { label: 'Vector stores', href: '/vector/#own-driver', about: 'A vector database.' },
      { label: 'Columnar databases', href: '/columnar/#own-driver', about: 'A columnar database.' },
      {
        label: 'Wide-column databases',
        href: '/widecolumn/#own-driver',
        about: 'A wide-column database.',
      },
      {
        label: 'Time series databases',
        href: '/timeseries/#own-driver',
        about: 'A time series database.',
      },
      { label: 'Graph databases', href: '/graphdb/#own-driver', about: 'A graph database.' },
      { label: 'Object storage', href: '/bucket/#own-driver', about: 'A bucket service.' },
      { label: 'Virus scanners', href: '/scanners/#own-driver', about: 'A scanner.' },
      {
        label: 'Legacy systems',
        href: '/legacy-systems/#own-driver',
        about: 'A protocol of an older system.',
      },
      { label: 'ORM adapters', href: '/orm/#own-adapter', about: 'An ORM behind the one ORM API.' },
      {
        label: 'Drivers built on another',
        href: '/data-sources/#built-on',
        about: 'A driver that reuses another.',
      },
    ],
  },
  {
    id: 'providers',
    label: 'Providers of your own',
    isNested: true,
    links: [
      {
        label: 'HTTP server',
        href: '/http-server/#provider-authors',
        about: 'An HTTP server library under leyyo’s routes.',
      },
      {
        label: 'HTTP client',
        href: '/remote-client/#own-provider',
        about: 'An HTTP client library under `HttpClient`.',
      },
      { label: 'WebSocket', href: '/websocket/#own-provider', about: 'A WebSocket library.' },
      { label: 'gRPC', href: '/grpc/#own-provider', about: 'A gRPC library.' },
      {
        label: 'Address guard',
        href: '/address-guard/#own-provider',
        about: 'The guard on a client of yours.',
      },
      {
        label: 'Scheduler timing',
        href: '/scheduler/#own-provider',
        about: 'A timing library for the scheduler.',
      },
      { label: 'Template engine', href: '/templates/#own-engine', about: 'A template engine.' },
      {
        label: 'Log writer: a hook on every line',
        href: '/logging/#own-writer',
        about: '`LogWriterProvider`: every log line, sent wherever you need it.',
      },
      {
        label: 'Log formatter (schema)',
        href: '/logging/#own-schema',
        about: '`LogSchemaProvider`: the shape of a log line, as ECS does.',
      },
      {
        label: 'Migration area',
        href: '/migrate/#own-area',
        about: 'Migrations of a new kind of store.',
      },
    ],
  },
  {
    id: 'stores',
    label: 'Stores of your own',
    isNested: true,
    links: [
      {
        label: 'Delayed jobs',
        href: '/delayed-jobs/#own-store',
        about: 'Where delayed jobs are kept.',
      },
      {
        label: 'Scheduler',
        href: '/scheduler/#own-store',
        about: 'Where runs are claimed and recorded.',
      },
      {
        label: 'Webhooks',
        href: '/webhook-stores/#own-store',
        about: 'Where endpoints and deliveries are kept.',
      },
      {
        label: 'Data protection keys',
        href: '/data-protection/#own-store',
        about: 'Where the key ring is kept.',
      },
      {
        label: 'Cache indexes',
        href: '/cache/#primitives',
        about: 'Sets, references and links on a cache.',
      },
    ],
  },
];
