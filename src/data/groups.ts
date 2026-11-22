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
      { link: '/observability/logging/', label: 'Logging' },
      { link: '/observability/health-metrics-traces/', label: 'Health, metrics and traces' },
      { link: '/observability/log-manager/', label: 'Log manager' },
    ],
    planned: [],
  },
  {
    slug: 'errors',
    label: 'Error-driven',
    isEstablished: false,
    idea: 'Errors are designed like the rest of the code: every kind is a class with a status and params, every mistake of the code or its setup tells where, why and how to fix it, and a failure can be heard and watched from outside.',
    platform:
      'Error classes told apart by name across services, texts in the caller’s language, developer errors and warnings that guide, the error catalog of every package, groups for alerts, watched errors on the hub.',
    pages: [
      { link: '/errors/error-classes/', label: 'Errors' },
      { link: '/errors/developer-errors/', label: 'Developer errors and warnings' },
      { link: '/errors/catalog/', label: 'Error catalog' },
    ],
    planned: ['hearing every error as it is created: hooks and the error watcher'],
  },
  {
    slug: 'testing',
    label: 'Test-driven',
    isEstablished: true,
    idea: 'Tests are written with the code and run it as production does: the whole pipeline, the real config, the real error classes, with only the outside world replaced.',
    platform:
      'An application for a test, calls with and without HTTP, failures checked by class, model factories, a fake server, resets of every state, and the shared suites every driver and provider passes.',
    pages: [{ link: '/testing/test-kit/', label: 'Testing' }],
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
      { link: '/domain/stereotypes/', label: 'Stereotypes and FQNs' },
      { link: '/domain/dtos/', label: 'DTOs' },
      { link: '/domain/types/', label: 'Types' },
      { link: '/domain/literals/', label: 'Literals' },
      { link: '/domain/rules/', label: 'Rules' },
      { link: '/domain/validators/', label: 'Validators' },
      { link: '/domain/pipes/', label: 'Pipes' },
      { link: '/domain/literal-catalog/', label: 'Literal catalog' },
    ],
    planned: ['entities and their repositories', 'CQRS'],
  },
  {
    slug: 'rules',
    label: 'Rule-driven',
    isEstablished: false,
    idea: 'What a team writes again and again (the same routes under every record, the same five decorators on every title, the same CRUD in every controller) is written once as a rule, and every place takes it in one line; a decision is changed in one place and reaches all of them.',
    platform:
      'Presets that make many decorators one, class rules that are base classes with parameters (routes, fields, injections, hooks), rules stacked with `rules(...)`, what a class is built on with `rulesOf`, and `leyyo generate rule` and `preset`.',
    pages: [{ link: '/rules/class-rules/', label: 'Class rules and presets' }],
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
      { link: '/api/http-server/', label: 'HTTP server' },
      { link: '/api/remote-client/', label: 'Remote client' },
      { link: '/api/server-and-remote/', label: 'Server and remote together' },
      { link: '/api/reading-headers/', label: 'Reading headers' },
      { link: '/api/behind-a-gateway/', label: 'Behind a gateway' },
    ],
    planned: ['GraphQL', 'gRPC', 'WebSocket'],
  },
  {
    slug: 'events',
    label: 'Event-driven',
    isEstablished: true,
    idea: 'Services tell each other what happened instead of calling each other: a message is produced once and handled by whoever listens, with the same pipeline, errors and context as a call.',
    platform:
      'Brokers, pub/sub, queues and MQTT behind one shape per area, listeners and producers with the correlation id carried, local events inside the process, outboxes and sagas.',
    pages: [
      { link: '/events/brokers/', label: 'Message brokers' },
      { link: '/events/pubsub/', label: 'Pub/sub' },
      { link: '/events/queues/', label: 'Job queues' },
      { link: '/events/mqtt/', label: 'MQTT' },
      { link: '/events/local-events/', label: 'Local events' },
      { link: '/events/outbox-sagas/', label: 'Outbox and sagas' },
    ],
    planned: [],
  },
  {
    slug: 'documentation',
    label: 'Document-driven',
    isEstablished: true,
    idea: 'What the code is and what it offers is documented from the code itself, and checked with it: the docs of a declaration, the API and the events are made from what the code says, so they never drift.',
    platform:
      'JSDoc with `@see` to the standards it follows, the manifest of every package, the catalogs of this site, OpenAPI of the routes, AsyncAPI of the events, and the editor that tells while the code is written.',
    pages: [{ link: '/documentation/editor/', label: 'Editor support' }],
    planned: [
      'the standards the code follows, by group',
      'OpenAPI and AsyncAPI documents',
      'the manifest of a package',
    ],
  },
  {
    slug: 'i18n',
    label: 'i18n-driven',
    isEstablished: false,
    idea: 'No text a person reads is written in the code: every text is found by the name of what it belongs to, in every language, and checked to be there.',
    platform:
      'Texts keyed by FQN for the stereotypes that have them (an error, the values of a literal or an enum, the fields and actions of an entity), the language of the call, the editor that warns of a missing text, and the text server that changes them while running.',
    pages: [],
    planned: ['texts by FQN and their stereotypes', 'the language of a call', 'the text server'],
  },
  {
    slug: 'security',
    label: 'Security by design',
    isEstablished: true,
    idea: 'Security is the default, not a step: a route without security is closed, personal data is masked wherever it goes, and every change from outside is signed.',
    platform:
      'Authentication and permissions, record policies and fields only some may see, personal data and secrets, cookies, sessions, CSRF and limits.',
    pages: [
      { link: '/security/iam/', label: 'Security' },
      { link: '/security/personal-data/', label: 'Personal data' },
      { link: '/security/cookies-sessions-limits/', label: 'Cookies, sessions and limits' },
    ],
    planned: ['IAM of the Impala products'],
  },
  {
    slug: 'configuration',
    label: 'Config-driven',
    isEstablished: false,
    idea: 'What differs per environment or changes while running is not in the code: config and settings are typed, checked at the start, changed from one place, and the parts of the platform are picked and replaced in `main.ts`.',
    platform:
      'Config sections and settings, the hub that changes a running service, overriders that replace a class of a library, and every environment key of the platform.',
    pages: [
      { link: '/configuration/config/', label: 'Config' },
      { link: '/configuration/settings/', label: 'Settings' },
      { link: '/configuration/hub/', label: 'The hub' },
      { link: '/configuration/overrider/', label: 'Overrider' },
      { link: '/configuration/environment-keys/', label: 'Environment keys' },
    ],
    planned: ['the config server of the Impala products'],
  },
];

/** The pages that moved into a group: old address -> new address. */
export const MOVED: Readonly<Record<string, string>> = {
  '/platform/logging/': '/observability/logging/',
  '/platform/observability/': '/observability/health-metrics-traces/',
  '/platform/log-manager/': '/observability/log-manager/',
  '/platform/errors/': '/errors/error-classes/',
  '/platform/developer-errors/': '/errors/developer-errors/',
  '/catalog/errors/': '/errors/catalog/',
  '/platform/testing/': '/testing/test-kit/',
  '/platform/stereotypes/': '/domain/stereotypes/',
  '/platform/dtos/': '/domain/dtos/',
  '/platform/types/': '/domain/types/',
  '/platform/literals/': '/domain/literals/',
  '/platform/rules/': '/domain/rules/',
  '/stereotypes/validator/': '/domain/validators/',
  '/stereotypes/pipe/': '/domain/pipes/',
  '/catalog/literals/': '/domain/literal-catalog/',
  '/http/server/': '/api/http-server/',
  '/http/remote/': '/api/remote-client/',
  '/http/together/': '/api/server-and-remote/',
  '/platform/reading-headers/': '/api/reading-headers/',
  '/platform/behind-a-gateway/': '/api/behind-a-gateway/',
  '/platform/editor/': '/documentation/editor/',
  '/platform/security/': '/security/iam/',
  '/personal-data/': '/security/personal-data/',
  '/platform/cookies-sessions-limits/': '/security/cookies-sessions-limits/',
  '/platform/config/': '/configuration/config/',
  '/platform/settings/': '/configuration/settings/',
  '/platform/hub/': '/configuration/hub/',
  '/platform/overrider/': '/configuration/overrider/',
  '/catalog/env/': '/configuration/environment-keys/',
};
