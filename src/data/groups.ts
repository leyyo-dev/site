/**
 * The groups of the site, each a way of building a service ("observability-driven", ...), with
 * the pages that belong to it and what is still to come. The sidebar, the overview page of each
 * group and the redirects of the pages that moved into a group are built from here
 * (`astro.config.mjs` reads `GROUPS` and `MOVED`), so a page is listed in one place.
 *
 * Plain TypeScript, so the build and the config read it as it is.
 */

/** A page of a group. */
export interface GroupPage {
  readonly link: string;
  readonly label: string;
}

/** A group: its address, its name, what the idea means and its pages. */
export interface Group {
  readonly slug: string;
  readonly label: string;
  /** Whether the name is an established term, or one this platform gives itself. */
  readonly isEstablished: boolean;
  /** What the idea is, in a sentence or two. */
  readonly idea: string;
  /** What the platform does for it. */
  readonly platform: string;
  readonly pages: readonly GroupPage[];
  /** What belongs here and is not written yet. */
  readonly planned: readonly string[];
}

export const GROUPS: readonly Group[] = [
  {
    slug: 'observability',
    label: 'Observability-driven',
    isEstablished: true,
    idea: 'A service is built so that what it does can be seen from outside while it runs: every line, number and trace tells which call, which service and which code, so a problem is found from its signals, not from a debugger.',
    platform:
      'Named loggers with levels changed while running, masked lines in the schema of the log store, one correlation id across services, health checks, metrics and traces, from importing the packages.',
    pages: [
      { link: '/logging/', label: 'Logging' },
      { link: '/health-metrics-traces/', label: 'Health, metrics and traces' },
      { link: '/log-manager/', label: 'Log manager' },
    ],
    planned: [],
  },
  {
    slug: 'errors',
    label: 'Error-driven',
    isEstablished: false,
    idea: 'Errors are designed like the rest of the code: every kind is a class with a status and params, every mistake of the code or its setup tells where, why and how to fix it, and a failure can be heard and watched from outside.',
    platform:
      'Error classes told apart by name across services, texts in the caller’s language, developer errors and warnings that guide, the error catalog of every package, groups for alerts, watched errors on the hub, reports to an outside tracker (Sentry or a target of your own).',
    pages: [
      { link: '/error-classes/', label: 'Errors' },
      { link: '/developer-errors/', label: 'Developer errors and warnings' },
      { link: '/error-reports/', label: 'Error reports' },
      { link: '/pitfalls/', label: 'Developer pitfalls' },
    ],
    planned: [],
  },
  {
    slug: 'testing',
    label: 'Test-driven',
    isEstablished: true,
    idea: 'Tests are written with the code and run it as production does: the whole pipeline, the real config, the real error classes, with only the outside world replaced.',
    platform:
      'An application for a test, calls with and without HTTP, failures checked by class, model factories, a fake server, resets of every state, and the shared suites every driver and provider passes.',
    pages: [
      { link: '/test-kit/', label: 'Testing' },
      { link: '/test-containers/', label: 'Test containers' },
      { link: '/use-cases/', label: 'Use cases' },
      { link: '/common-mistakes/', label: 'Common mistakes' },
    ],
    planned: ['the test cases of every package, generated from their test files'],
  },
  {
    slug: 'domain',
    label: 'Domain-driven',
    isEstablished: true,
    idea: 'The code speaks the language of the business: every definition has a name that lasts in its namespace, a role, and types and rules that say what a value may be.',
    platform:
      'Namespaces and FQNs, stereotypes, DTOs with types and rules, literals, the validators and pipes of the platform, generic DTOs and unions of DTOs.',
    pages: [
      { link: '/dtos/', label: 'DTOs' },
      { link: '/types/', label: 'Types' },
      { link: '/literals/', label: 'Literals' },
      { link: '/entity/', label: 'Entities' },
      { link: '/records/', label: 'Records' },
      { link: '/refs-and-lookups/', label: 'Refs and lookups' },
      { link: '/history/', label: 'Record history' },
      { link: '/cqrs/', label: 'Commands and queries' },
    ],
    planned: ['entities and their repositories'],
  },
  {
    slug: 'rules',
    label: 'Rule-driven',
    isEstablished: false,
    idea: 'What a team writes again and again (the same routes under every record, the same five decorators on every title, the same CRUD in every controller) is written once as a rule, and every place takes it in one line; a decision is changed in one place and reaches all of them.',
    platform:
      'Presets that make many decorators one, class rules that are base classes with parameters (routes, fields, injections, hooks), rules stacked with `rules(...)`, what a class is built on with `rulesOf`, and `leyyo generate rule` and `preset`.',
    pages: [
      { link: '/business-rules/', label: 'Rules' },
      { link: '/class-rules/', label: 'Class rules and presets' },
      { link: '/validators/', label: 'Validators' },
      { link: '/pipes/', label: 'Pipes' },
      { link: '/asserts/', label: 'Asserts' },
      { link: '/text-tools/', label: 'Text tools' },
    ],
    planned: ['the rules the platform ships: entity CRUD, paging, soft delete, history'],
  },
  {
    slug: 'api',
    label: 'API-driven',
    isEstablished: true,
    idea: 'An API is a contract written first, in its own types package: the service implements it, its callers extend it, and nothing is written twice.',
    platform:
      'Contracts of `@leyyo/common-http` served by a controller and called by a remote, versions by media type, the caller read from headers or a gateway.',
    pages: [
      { link: '/http-server/', label: 'HTTP server' },
      { link: '/remote-client/', label: 'Remote client' },
      { link: '/server-and-remote/', label: 'Server and remote together' },
      { link: '/reading-headers/', label: 'Reading headers' },
      { link: '/behind-a-gateway/', label: 'Behind a gateway' },
      { link: '/host-root-files/', label: 'Host-root files' },
      { link: '/graphql/', label: 'GraphQL' },
      { link: '/grpc/', label: 'gRPC' },
      { link: '/websocket/', label: 'WebSocket' },
    ],
    planned: [],
  },
  {
    slug: 'events',
    label: 'Event-driven',
    isEstablished: true,
    idea: 'Services tell each other what happened instead of calling each other: a message is produced once and handled by whoever listens, with the same pipeline, errors and context as a call.',
    platform:
      'Brokers, pub/sub, queues and MQTT behind one shape per area, listeners and producers with the correlation id carried, scheduled jobs and local events inside the process.',
    pages: [
      { link: '/brokers/', label: 'Message brokers' },
      { link: '/pubsub/', label: 'Pub/sub' },
      { link: '/queues/', label: 'Job queues' },
      { link: '/scheduler/', label: 'Scheduled jobs' },
      { link: '/locks/', label: 'Distributed locks' },
      { link: '/mqtt/', label: 'MQTT' },
      { link: '/local-events/', label: 'Local events' },
    ],
    planned: [],
  },
  {
    slug: 'flow',
    label: 'Flow-driven',
    isEstablished: false,
    idea: 'Work that takes more than one step, more than one try or more than one service is described as a flow: what may come next, what is tried again, what is undone when a later step fails, and what waits for its time. The steps stay plain code; the flow is declared, so it is checked, logged and shown.',
    platform:
      'State machines over the status of a record, with timeouts that move it in its own tenant, one-off jobs at a time tied to records, retries and circuit breakers around any call, outboxes that never lose an event, sagas that undo what was done, wait for events, for the replies of queued commands and for deadlines, in the service’s own database or on a Temporal cluster, and a flow engine that runs blueprints of connectors with branches, loops, waits and signals, triggers that listen with the application, flows that call flows, by a fixed version or the latest published one, human tasks with an inbox, reminders and escalations, deadlines in working hours and a log of who did what, lookups, decision tables with named tables on entities, expressions and sandboxed code, tried by a simulation without side effects that makes the scenarios of failures and simulates the flows it calls, its versions moving from draft to published to archived with every button of a task connected and their samples kept, moved between environments as a manifest with the flows they call, checked by a preflight before they are imported as drafts, its runs, blueprints and tasks on entities, driven on any pod through the service’s queue, woken by delayed jobs and taken over, with the sagas, by one recovery host when a pod dies, gathered here although they live in different packages (`@leyyo/flow-fsm`, `@leyyo/flow-entity`, `@leyyo/delayed`, `@leyyo/flow-saga`, `@leyyo/flow-saga-temporal`, `@leyyo/util-retry`, `@leyyo/util-circuit`, `@leyyo/flow-engine`, `@leyyo/flow-expression`, `@leyyo/flow-code`, `@leyyo/flow`).',
    pages: [
      { link: '/state-machines/', label: 'State machines' },
      { link: '/delayed-jobs/', label: 'Delayed jobs' },
      { link: '/resilience/', label: 'Retries and circuit breakers' },
      { link: '/outbox/', label: 'Outbox' },
      { link: '/outbox-sagas/', label: 'Outbox and sagas' },
      { link: '/flow-engine/', label: 'Flow engine' },
    ],
    planned: [
      'names made for flows in a blueprint store and for the events of a state machine, as they are for nodes and edges',
    ],
  },
  {
    slug: 'documentation',
    label: 'Document-driven',
    isEstablished: true,
    idea: 'What the code is and what it offers is documented from the code itself, and checked with it: the docs of a declaration, the API and the events are made from what the code says, so they never drift.',
    platform:
      'JSDoc with `@see` to the standards it follows, the manifest of every package, the catalogs of this site, OpenAPI of the routes, AsyncAPI of the events, deprecations that warn, list themselves and send their headers, and the editor that tells while the code is written.',
    pages: [
      { link: '/api-docs/', label: 'OpenAPI and AsyncAPI documents' },
      { link: '/manifest/', label: 'The manifest of a package' },
      { link: '/editor/', label: 'Editor support' },
      { link: '/deprecating-an-api/', label: 'Deprecating an API' },
    ],
    planned: [],
  },
  {
    slug: 'i18n',
    label: 'i18n-driven',
    isEstablished: false,
    idea: 'No text a person reads is written in the code: every text is found by the name of what it belongs to, in every language, and checked to be there.',
    platform:
      'Texts keyed by FQN for the stereotypes that have them (an error, the values of a literal or an enum, the fields and actions of an entity), the language of the call, the editor that warns of a missing text, and the text server that changes them while running.',
    pages: [
      { link: '/i18n-by-fqn/', label: 'i18n by FQN' },
      { link: '/locales/', label: 'Languages and locales' },
      { link: '/i18n-client/', label: 'The i18n client' },
    ],
    planned: ['the text server'],
  },
  {
    slug: 'security',
    label: 'Security by design',
    isEstablished: true,
    idea: 'Security is the default, not a step: a route without security is closed, personal data is masked wherever it goes, and every change from outside is signed.',
    platform:
      'Authentication and permissions, record policies and fields only some may see, personal data and secrets, cookies, sessions, CSRF and limits.',
    pages: [
      { link: '/iam/', label: 'Security' },
      { link: '/personal-data/', label: 'Personal data' },
      { link: '/cookies-sessions-limits/', label: 'Cookies, sessions and limits' },
      { link: '/data-protection/', label: 'Data protection' },
      { link: '/address-guard/', label: 'The address guard' },
    ],
    planned: ['the central IAM'],
  },
  {
    slug: 'configuration',
    label: 'Config-driven',
    isEstablished: false,
    idea: 'What differs per environment or changes while running is not in the code: config and settings are typed, checked at the start, changed from one place, and the parts of the platform are picked and replaced in `main.ts`.',
    platform:
      'Config sections and settings, the hub that changes a running service, overriders that replace a class of a library, and every environment key of the platform.',
    pages: [
      { link: '/config/', label: 'Config' },
      { link: '/settings/', label: 'Settings' },
      { link: '/setup-reasons/', label: 'Setups with a reason' },
    ],
    planned: ['the central config server'],
  },
];

/**
 * The pages that moved: old address -> new address. Every page has a one-segment address (`/sql/`,
 * `/cli-new/`), whatever group of the sidebar lists it, so a page can move to another group without
 * a new address; the folder addresses of 2026-11-22 and before stay here as redirects.
 */
export const MOVED: Readonly<Record<string, string>> = {
  '/platform/logging/': '/logging/',
  '/platform/observability/': '/health-metrics-traces/',
  '/platform/log-manager/': '/log-manager/',
  '/platform/errors/': '/error-classes/',
  '/platform/developer-errors/': '/developer-errors/',
  '/catalog/errors/': '/error-catalog/',
  '/platform/testing/': '/test-kit/',
  '/platform/stereotypes/': '/stereotypes/',
  '/platform/dtos/': '/dtos/',
  '/platform/types/': '/types/',
  '/platform/literals/': '/literals/',
  '/platform/rules/': '/business-rules/',
  '/stereotypes/validator/': '/validators/',
  '/stereotypes/pipe/': '/pipes/',
  '/catalog/literals/': '/literal-catalog/',
  '/http/server/': '/http-server/',
  '/http/remote/': '/remote-client/',
  '/http/together/': '/server-and-remote/',
  '/platform/reading-headers/': '/reading-headers/',
  '/platform/behind-a-gateway/': '/behind-a-gateway/',
  '/platform/editor/': '/editor/',
  '/platform/security/': '/iam/',
  '/platform/cookies-sessions-limits/': '/cookies-sessions-limits/',
  '/platform/config/': '/config/',
  '/platform/settings/': '/settings/',
  '/platform/hub/': '/hub/',
  '/platform/overrider/': '/overrider/',
  '/catalog/env/': '/environment-keys/',
  '/api/behind-a-gateway/': '/behind-a-gateway/',
  '/api/http-server/': '/http-server/',
  '/api/reading-headers/': '/reading-headers/',
  '/api/remote-client/': '/remote-client/',
  '/api/server-and-remote/': '/server-and-remote/',
  '/configuration/config/': '/config/',
  '/configuration/environment-keys/': '/environment-keys/',
  '/configuration/hub/': '/hub/',
  '/configuration/overrider/': '/overrider/',
  '/configuration/settings/': '/settings/',
  '/data/bucket/': '/bucket/',
  '/data/cache/': '/cache/',
  '/data/columnar/': '/columnar/',
  '/data/document/': '/document/',
  '/data/graphdb/': '/graphdb/',
  '/data/migrate/': '/migrate/',
  '/data/newsql/': '/newsql/',
  '/data/orm/': '/orm/',
  '/data/search/': '/search/',
  '/data/sql/': '/sql/',
  '/data/timeseries/': '/timeseries/',
  '/data/vector/': '/vector/',
  '/data/widecolumn/': '/widecolumn/',
  '/documentation/api-docs/': '/api-docs/',
  '/documentation/editor/': '/editor/',
  '/documentation/manifest/': '/manifest/',
  '/documentation/standards/': '/standards/',
  '/domain/dtos/': '/dtos/',
  '/domain/literal-catalog/': '/literal-catalog/',
  '/domain/literals/': '/literals/',
  '/domain/pipes/': '/pipes/',
  '/domain/rules/': '/business-rules/',
  '/domain/stereotypes/': '/stereotypes/',
  '/domain/types/': '/types/',
  '/domain/validators/': '/validators/',
  '/errors/catalog/': '/error-catalog/',
  '/errors/developer-errors/': '/developer-errors/',
  '/errors/error-classes/': '/error-classes/',
  '/events/brokers/': '/brokers/',
  '/events/local-events/': '/local-events/',
  '/events/mqtt/': '/mqtt/',
  '/events/outbox-sagas/': '/outbox-sagas/',
  '/events/pubsub/': '/pubsub/',
  '/events/queues/': '/queues/',
  '/i18n/texts/': '/i18n-by-fqn/',
  '/texts/': '/i18n-by-fqn/',
  '/translations/': '/i18n-client/',
  '/integrations/cloud/': '/cloud/',
  '/integrations/email/': '/email/',
  '/integrations/payments/': '/payments/',
  '/integrations/sms/': '/sms/',
  '/observability/health-metrics-traces/': '/health-metrics-traces/',
  '/observability/log-manager/': '/log-manager/',
  '/observability/logging/': '/logging/',
  '/platform/call-context/': '/call-context/',
  '/platform/carrying-values/': '/carrying-values/',
  '/platform/decorator-utilities/': '/decorator-utilities/',
  '/platform/dependency-injection/': '/dependency-injection/',
  '/platform/handlers/': '/handlers/',
  '/platform/lazy-loading/': '/lazy-loading/',
  '/platform/lifecycle/': '/lifecycle/',
  '/platform/providers/': '/providers/',
  '/rules/class-rules/': '/class-rules/',
  '/security/cookies-sessions-limits/': '/cookies-sessions-limits/',
  '/security/iam/': '/iam/',
  '/security/personal-data/': '/personal-data/',
  '/testing/test-kit/': '/test-kit/',
  '/cli/add/': '/cli-add/',
  '/cli/all-publish/': '/cli-all-publish/',
  '/cli/all/': '/cli-all/',
  '/cli/assets/': '/cli-build/',
  '/cli-assets/': '/cli-build/',
  '/cli/banner/': '/cli-new/',
  '/cli-banner/': '/cli-new/',
  '/cli/bump/': '/cli-bump/',
  '/cli/caches/': '/cli-cache/',
  '/cli-caches/': '/cli-cache/',
  '/cli/clean-check/': '/cli-publish/',
  '/cli-clean-check/': '/cli-publish/',
  '/cli/clear-dist/': '/cli-clean/',
  '/cli-clear-dist/': '/cli-clean/',
  '/cli/codemod/': '/cli-codemod/',
  '/cli/commit/': '/cli-commit/',
  '/cli/convert/': '/cli-convert/',
  '/cli/dev/': '/cli-dev/',
  '/cli/doctor/': '/cli-doctor/',
  '/cli/editor/': '/cli-editor/',
  '/cli/eslint/': '/cli-eslint/',
  '/cli/fill/': '/cli-fill/',
  '/cli/gen/': '/cli-extract/',
  '/cli-gen/': '/cli-extract/',
  '/cli/generate/': '/cli-generate/',
  '/cli/guard/': '/cli-commit/',
  '/cli-guard/': '/cli-commit/',
  '/cli/info/': '/cli-info/',
  '/cli/list/': '/cli-list/',
  '/cli/migrate/': '/cli-migrate/',
  '/cli/minify/': '/cli-build/',
  '/cli-minify/': '/cli-build/',
  '/cli/new/': '/cli-new/',
  '/cli/package-commands/': '/cli-package-commands/',
  '/cli/proto/': '/cli-proto/',
  '/cli/publish/': '/cli-publish/',
  '/cli/reset/': '/cli-reset/',
  '/cli/run/': '/cli-run/',
  '/cli/seed/': '/cli-seed/',
  '/cli/stage/': '/cli-stage/',
  '/cli/start/': '/cli-start/',
  '/cli/status/': '/cli-status/',
  '/cli/texts/': '/cli-sync/',
  '/cli-texts/': '/cli-sync/',
  '/cli/update/': '/cli-update/',
  '/cli/version/': '/cli-version/',
  '/guides/getting-started/': '/getting-started/',
  '/portions-and-pairs/': '/refs-and-lookups/',
};
