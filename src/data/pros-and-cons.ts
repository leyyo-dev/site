/**
 * The page "Advantages and disadvantages" (`/pros-and-cons/`, the user, 2026-11-27): leyyo next to
 * NestJS 12, advantage by advantage, then the disadvantages in the same layout (prd.10.5). Every
 * advantage says what NestJS has for it: a measured scenario of `/measured-vs-nestjs/`, nothing, or
 * a community package. Ecosystem, recognition and "not yet published" are left out (prd.10); the
 * design choices are on `/trade-offs/`, and the questions a NestJS developer asks first are
 * answered at the top of the page from the same items.
 *
 * Checked against the code on 2026-11-27. Written as the code is where the notes said otherwise: a
 * route or a handler without security is a warning everywhere and closed (answering 500) in
 * production and staging, not refused at the start; the ORM adapters are six, not five. Left out
 * as not shipped or not confirmed: tus, a magic-byte check at the server and virus scanning;
 * concurrency per partition; consumer liveness and lag health; async checks against the loaded
 * record and the 409 of a unique field; and of the GraphQL item all but the field rules
 * (graphql 2.0.30); the CLI as a transport of the pipeline; a wrong
 * payment or e-mail key caught at the start.
 *
 * Plain TypeScript, so the page reads it as it is.
 */

import { MEASURED_TOPICS, type MeasuredVerdict } from './measured-vs-nestjs';

/** What NestJS has for an item. */
export type ProsNest =
  /** Run against NestJS 12.6.3: the scenario of `/measured-vs-nestjs/`. */
  | { readonly kind: 'measured'; readonly scenario: string }
  /** NestJS and its official packages have nothing for it. */
  | { readonly kind: 'none' }
  /** A community package does it; `name` names it. */
  | { readonly kind: 'community'; readonly name: string }
  /** NestJS or an official package of it does it. */
  | { readonly kind: 'built-in'; readonly name: string };

export interface ProsItem {
  readonly id: string;
  readonly title: string;
  /** One or two sentences. */
  readonly text: string;
  readonly nest: ProsNest;
  /** The section of the site that shows the leyyo side. */
  readonly href: string;
}

export interface ProsGroup {
  readonly id: string;
  readonly label: string;
  readonly items: readonly ProsItem[];
}

/** A question a NestJS developer asks first, answered from `/trade-offs/`. */
export interface ProsQuestion {
  readonly question: string;
  /** Two or three sentences, plain text with `code` in backticks. */
  readonly answer: string;
  /** The id of the item on `/trade-offs/`. */
  readonly tradeOff: string;
}

const MEASURED = { kind: 'measured' } as const;
const NONE: ProsNest = { kind: 'none' };

/** The verdict of a measured scenario, read from `/measured-vs-nestjs/`. */
export const verdictOf = (scenario: string): MeasuredVerdict | undefined =>
  MEASURED_TOPICS.flatMap((t) => t.scenarios).find((s) => s.id === scenario)?.verdict;

export const PROS_QUESTIONS: readonly ProsQuestion[] = [
  {
    question: 'Why are there no modules?',
    answer:
      'JavaScript already has modules: `import` and `export` decide what a file shares, and leyyo adds no second access layer over them. A class registers itself by its decorators, so an imported `@Injectable` is known; what must stay private is not exported. The boundary leyyo draws is the service.',
    tradeOff: 'modules',
  },
  {
    question: 'Why can I not inject through the constructor?',
    answer:
      'Standard (TC39) decorators have no parameter decorators, and leyyo uses only standard decorators. A dependency is a field, `@Inject(PriceList) accessor prices!: PriceList`, read on first use, so a test can set the field directly; two classes in two files that inject each other still need a `lazyRef` for the import cycle.',
    tradeOff: 'constructor-injection',
  },
  {
    question: 'Where is @MessagePattern, request-reply over Kafka or RabbitMQ?',
    answer:
      'Events are publish/subscribe and fire-and-forget; a message that waits for its answer ties two services together in time. A call that needs an answer goes over HTTP with a typed `@Remote` client, and a command that needs its handler’s result goes through a queue with a reply queue, so the sender never waits in memory.',
    tradeOff: 'request-reply',
  },
  {
    question: 'Can I run leyyo next to my NestJS code and move one module at a time?',
    answer:
      'No: NestJS needs experimental decorators with `reflect-metadata`, leyyo standard decorators, and the compiler flag applies to the whole project. A service moves at once; `leyyo convert nest` writes a report first (`--dry-run`) and marks what it can not convert, and a NestJS service and a leyyo service talk over HTTP like any two services.',
    tradeOff: 'side-by-side',
  },
  {
    question: 'Why only ES modules and Node.js 24 or later?',
    answer:
      'leyyo is written for new services; carrying a CommonJS build and old runtimes would cost every user for the few who need them. An old CommonJS code base moves to ES modules first, or stays where it is.',
    tradeOff: 'esm-node',
  },
  {
    question: 'Why is there a build step, leyyo extract?',
    answer:
      'TypeScript erases types. `leyyo extract` records interfaces, type aliases, generics and handler signatures once, which is what lets an interface be a DTO and a generic reach the API documents without a hand-written schema. Classes with `@Field(type)` need no generated record at all.',
    tradeOff: 'build-step',
  },
  {
    question: 'How do I write an async validator such as "email already taken"?',
    answer:
      'You do not: field rules are synchronous and pure. A check before the write races (two requests both pass it) and tells strangers which accounts exist; the database’s unique constraint is the guard, and the drivers’ `SqlDuplicateError` and `DocumentExistsError` (409, with `fields`) become the error of the field.',
    tradeOff: 'async-rules',
  },
  {
    question: 'Why can I not inject by a string token?',
    answer:
      'Two packages can pick the same string, and nothing checks the type behind it. A key is a class or a typed `token<T>(fqn)` that carries its type and the FQN of its package; a string key is a developer error, and declaring a token is one line.',
    tradeOff: 'string-tokens',
  },
  {
    question: 'Why is the token never read from the URL, not even for WebSockets?',
    answer:
      'URLs end up in access logs, proxies and browser history. A credential comes in a header, a cookie, or the first `auth` message of a WebSocket.',
    tradeOff: 'url-credentials',
  },
  {
    question: 'Does leyyo have a GraphQL gateway or federation?',
    answer:
      'A service can be an Apollo Federation subgraph, opt-in through `@leyyo/graphql-federation`. leyyo builds no router: Apollo Router, WunderGraph Cosmo or Hive Gateway runs the supergraph in front of the subgraphs.',
    tradeOff: 'graphql-router',
  },
  {
    question: 'Where are the repeatable jobs of the queue?',
    answer:
      "A queue runs jobs; the scheduler runs patterns. The scheduler gives one run per tick across all pods, a record of every run, a takeover when a pod dies for a job that may run twice (`delivery: 'at-least-once'`; by default the run of a dead pod is closed as `abandoned` with a warning), and pause and trigger from a central application; a scheduled job that adds work to the queue does what a repeatable job does.",
    tradeOff: 'repeating-jobs',
  },
  {
    question: 'Is the entity layer an ORM like TypeORM or Prisma?',
    answer:
      'No: entities are documents with refs and lookups, an outbox, lifecycle events for a history of your own and a trash, on SQL or a document store; a ref stores what a record needs of its relation, so a read needs no join. Relational models with joins use Prisma, Drizzle, MikroORM, TypeORM and the others through the ORM adapters.',
    tradeOff: 'document-entities',
  },
  {
    question: 'Can I start two applications in one process, as in a NestJS test?',
    answer:
      'No: the core’s registries and singletons are process-wide, so one process runs one application, as one pod does. Vitest runs each test file in its own context, so tests stay apart.',
    tradeOff: 'one-app',
  },
];

export const PROS_GROUPS: readonly ProsGroup[] = [
  {
    id: 'loud-errors',
    label: 'A loud error instead of a silent one',
    items: [
      {
        id: 'nested-dtos',
        title: 'Nested DTOs and lists checked without extra decorators',
        text: 'A field names its type by FQN (`velo.shop.OrderLine[]`), so a DTO inside a DTO is checked with nothing more, and a problem is reported at its path, `$.lines[0].quantity`.',
        nest: { ...MEASURED, scenario: 'nested-lines' },
        href: '/dtos/#basics',
      },
      {
        id: 'output-whitelist',
        title: 'The output is a whitelist; a `@Secret` never leaves',
        text: '`@Output` is a whitelist on every handler, without a serializer to add: a field added to the record later never leaks on its own. Measured, NestJS sent the `passwordHash`.',
        nest: { ...MEASURED, scenario: 'output-leak' },
        href: '/personal-data/#response',
      },
      {
        id: 'undefined-null',
        title: '`T | undefined` and `T | null` are different types',
        text: 'A `null` sent for a field typed `T | undefined` is read as not sent, so the handler never gets a `null` its type says can not be there.',
        nest: { ...MEASURED, scenario: 'optional-null' },
        href: '/types/#expressions',
      },
      {
        id: 'false-is-false',
        title: '`"false"` is never `true`',
        text: 'A boolean in the query reads `false` as false, with no `@Type(() => Boolean)` and no implicit conversion to set up.',
        nest: { ...MEASURED, scenario: 'query-boolean' },
        href: '/http-server/#input-shapes',
      },
      {
        id: 'route-order',
        title: 'A fixed segment beats a `:param`, in any order, on every provider',
        text: 'leyyo builds one route table, so `/bikes/featured` wins over `/bikes/:id` wherever the routes are declared, the same on every server provider.',
        nest: { ...MEASURED, scenario: 'route-order' },
        href: '/http-server/#route-checks',
      },
      {
        id: 'decorator-misuse',
        title: 'A decorator in the wrong place fails the start',
        text: 'Every decorator is a definition with its targets, its repeats and its conflicts, checked when a class is linked and again before running; NestJS ignores a decorator on the wrong target or written twice.',
        nest: NONE,
        href: '/decorator-utilities/#rules-of-use',
      },
      {
        id: 'missing-provider',
        title: 'A missing provider stops the start, naming the key and the accessor',
        text: 'Both frameworks fail the start; leyyo moves the mistake to the compiler where it can (`@Inject` takes a value) and names the key and the accessor where it can not, where NestJS names the index of the argument.',
        nest: { ...MEASURED, scenario: 'missing-provider' },
        href: '/dependency-injection/#mistakes',
      },
      {
        id: 'second-copy',
        title: 'A second copy of a package is caught at once',
        text: 'Every package registers itself with `packageGuard`, so two copies of one package in a process are a developer error at once instead of two registries that disagree.',
        nest: NONE,
        href: '/test-kit/#package-state',
      },
      {
        id: 'developer-errors',
        title: 'Developer errors that say where, why and the fix',
        text: 'A `DeveloperError` carries the line of the application’s code (`where`), the rule (`hint`) and the code to write (`fix`); 1,494 keys of developer errors and warnings each have a page of their own.',
        nest: {
          kind: 'built-in',
          name: 'its “can’t resolve dependencies” error names the class, the index and the module, with a hint; other mistakes are plain errors',
        },
        href: '/developer-errors/#reading',
      },
      {
        id: 'unsecured',
        title: 'A route, resolver or socket handler without security is flagged',
        text: 'A route, a GraphQL resolver or a WebSocket handler with neither security nor `@Public` is a developer warning in every environment, and is closed in production and staging (it answers a developer error) unless that is turned off.',
        nest: {
          kind: 'built-in',
          name: '@nestjs/authorization (an HTTP route without a check denied and named at the start)',
        },
        href: '/iam/#unsecured',
      },
      {
        id: 'two-credentials',
        title: 'Two credentials are an error, not a fall-through',
        text: "With `@Authenticate('jwt', 'api-key')`, credentials of two schemes fail with `MultipleCredentialsError`, and an invalid credential never falls through to the next scheme as it does with Passport.",
        nest: NONE,
        href: '/iam/#schemes',
      },
      {
        id: 'circular-output',
        title: 'A circular answer names the handler and the fix',
        text: 'Through an `@Output` DTO the back reference is never declared and the answer is 200; without one, the log names the developer error, the handler and a fix instead of a `TypeError` of `JSON.stringify`.',
        nest: { ...MEASURED, scenario: 'circular-output' },
        href: '/developer-errors/#reading',
      },
    ],
  },
  {
    id: 'decorators-types',
    label: 'Decorators and types',
    items: [
      {
        id: 'standard-decorators',
        title: 'Standard decorators, no `reflect-metadata`',
        text: 'leyyo runs on TC39 decorators and `Symbol.metadata`; metadata does not depend on the emitted source, so it survives esbuild, SWC and minification.',
        nest: {
          kind: 'built-in',
          name: 'the SWC builder of the Nest CLI keeps the metadata (decoratorMetadata); reflect-metadata stays, and esbuild drops it',
        },
        href: '/decorator-utilities/#a-definition',
      },
      {
        id: 'decorator-registry',
        title: 'Every decorator is a definition in the registry',
        text: 'A definition has its targets, repeats, inheritance, category, tags and contexts; aliases, `ClearProto`, `@IgnoreRules`, `ClosedForAssign` and a registry that locks with the lifecycle build on it.',
        nest: NONE,
        href: '/decorator-utilities/#clear',
      },
      {
        id: 'interface-dtos',
        title: 'Interfaces and type aliases are DTOs',
        text: '`interface A { email: Email }` is cast, validated and documented like a class with `@Field`s, from the record `leyyo extract` writes, and the value stays a plain object.',
        nest: { kind: 'community', name: 'typia (nestia)' },
        href: '/types/#expressions',
      },
      {
        id: 'generic-dtos',
        title: 'Generic DTOs from end to end',
        text: '`Page<OrderDto>` is checked item by item in both directions, and cast, validation, `@Output`, OpenAPI and the remote client read the same type arguments.',
        nest: {
          kind: 'built-in',
          name: '@nestjs/swagger ApiExtraModels and getSchemaPath written by hand; no check at run time',
        },
        href: '/types/#generics',
      },
      {
        id: 'type-expressions',
        title: 'Type expressions at run time',
        text: 'A field takes a type written as TypeScript writes it, with utility types (`Partial`, `Pick`, `Omit`) and unions that pick their member by a field or a key, never by trying each one.',
        nest: {
          kind: 'built-in',
          name: 'PartialType, PickType, OmitType, IntersectionType of @nestjs/mapped-types; unions by the discriminator of class-transformer',
        },
        href: '/types/#unions',
      },
      {
        id: 'enums-by-fqn',
        title: 'Enums and literals by name, without an import',
        text: "An enum or a literal registered with an FQN is named by it (`@Field('leyyo.playbook.orders.OrderStatus')`), with no import and no load order, and each value has a text in the language files.",
        nest: NONE,
        href: '/literals/#use',
      },
      {
        id: 'input-limits',
        title: 'Limits on the size of an input',
        text: 'The items, keys and depth of an input are capped before anything else runs (10,000, 1,000 and 64 by default).',
        nest: {
          kind: 'built-in',
          name: 'the body parser’s limit and the depth and array limit of qs; no cap on the items or the depth of a JSON body',
        },
        href: '/dtos/#extra',
      },
      {
        id: 'class-rules',
        title: 'Parametric base classes',
        text: '`class OrderController extends Crud({ entity: Order }) {}` inherits the routes, fields and injections of the rule, and `rules(A(), B())` combines several.',
        nest: { kind: 'community', name: '@nestjsx/crud, unmaintained' },
        href: '/class-rules/#crud',
      },
      {
        id: 'rule-options',
        title: 'Pipe modes, scopes and options read while running',
        text: 'Pipes run in modes (before cast, before and after validation, the response, the log); `.items`, `.keys` and `.values` scope a rule, and `dynamic()` reads an option from config when the rule runs.',
        nest: {
          kind: 'built-in',
          name: 'pipes before the handler, ClassSerializerInterceptor after; no scope per item',
        },
        href: '/business-rules/#dynamic',
      },
      {
        id: 'orm-schemas',
        title: 'Six ORM schemas from one `@Field` class',
        text: 'The ORM adapters build the schemas of Prisma, TypeORM, Mongoose, MikroORM, Drizzle and Sequelize from one class.',
        nest: NONE,
        href: '/orm/#fields',
      },
    ],
  },
  {
    id: 'di-lifecycle',
    label: 'Dependency injection and the lifecycle',
    items: [
      {
        id: 'graceful-shutdown',
        title: 'A pod stops in the order Kubernetes needs, with nothing added',
        text: 'The core answers SIGTERM itself, and `@leyyo/app-infra` fails the readiness probe first, waits for the load balancer, drains the hooks in order with their time limits and forces the exit of a stop that hangs. Measured on a running request, both frameworks drain it and exit 0 (`@leyyo/server` 2.0.39); the times differ by settings, so this is no claim of speed.',
        nest: { ...MEASURED, scenario: 'sigterm-drain' },
        href: '/lifecycle/#shutdown',
      },
      {
        id: 'no-forward-ref',
        title: 'A cycle of two files is fixed with one call',
        text: 'Two services that need each other run with one `lazyRef(() => X)` in one file (+2 −2 lines) against `forwardRef()` and a wrapper type on both sides on NestJS ES modules (+12 −4). The single call fixes one import order; one on both sides holds after a move, as NestJS’s fix does. Measured on the circular dependencies page, with the rows where NestJS is ahead.',
        nest: { kind: 'built-in', name: 'forwardRef() on both sides' },
        href: '/dependency-injection/#cycles',
      },
      {
        id: 'call-scope',
        title: 'The call scope does not spread',
        text: 'A singleton that reads a call-scoped accessor gets the current call’s instance each time, so the chain above it is not rebuilt per request as with `REQUEST` scope.',
        nest: {
          kind: 'built-in',
          name: 'the REQUEST scope, which rebuilds the chain, and durable providers; nestjs-cls in the community',
        },
        href: '/call-context/#call-scope',
      },
      {
        id: 'no-modules',
        title: 'No module boilerplate',
        text: 'Classes register themselves by their decorators: no `imports`, `exports` and `providers` to keep in step, and no forgotten export.',
        nest: NONE,
        href: '/dependency-injection/#basics',
      },
      {
        id: 'async-factories',
        title: 'Async factories in parallel, cycles found first',
        text: 'Async factories resolve in parallel once their dependencies are ready, and a cycle between factories is found before any of them runs.',
        nest: { kind: 'built-in', name: 'a cycle fails the start; factories resolve one by one' },
        href: '/dependency-injection/#keys',
      },
      {
        id: 'fork-overrider',
        title: '`fork`, overriders and units that load all or nothing',
        text: '`fork(Base, fqn)` makes a second instance with its own FQN, `@Overridable` and `@Overrider` replace a library class everywhere, and a lazy unit that fails drops its providers.',
        nest: { kind: 'built-in', name: 'overrideProvider of @nestjs/testing, in tests only' },
        href: '/overrider/#fork',
      },
      {
        id: 'hook-order',
        title: 'Hooks in order, each with a time limit and a report',
        text: 'Hooks run in dependency order (reverse at the stop), each with its time limit, and a stuck hook is named in the report.',
        nest: {
          kind: 'built-in',
          name: 'lifecycle hooks in module order, with no time limit and no report',
        },
        href: '/lifecycle/#order',
      },
      {
        id: 'optional-connections',
        title: 'Optional connections',
        text: 'A connection set up with `.optional()` that can not open does not stop the start; it is tried again in the background, and its operations fail at once with the area’s unavailable error.',
        nest: NONE,
        href: '/data-sources/#setup',
      },
    ],
  },
  {
    id: 'pipeline',
    label: 'The pipeline and the call context',
    items: [
      {
        id: 'one-pipeline',
        title: 'One pipeline on every transport',
        text: 'HTTP, WebSocket, gRPC, GraphQL, brokers, queues, pub/sub, MQTT, scheduled and delayed jobs run their handlers through the same pipeline, so one `@Authenticate` works on all of them.',
        nest: {
          kind: 'built-in',
          name: 'guards, pipes and interceptors on HTTP, WebSocket, microservices and GraphQL; not on scheduled jobs or queue processors',
        },
        href: '/handlers/#the-transports',
      },
      {
        id: 'interceptors',
        title: 'Interceptors without RxJS, also around the checks',
        text: "An interceptor is an `around(call, next)` function; with `wraps: 'call'` it wraps the request checks too, so an audit sees the 401s and 403s.",
        nest: { ...MEASURED, scenario: 'audit-refused' },
        href: '/handlers/#middleware',
      },
      {
        id: 'method-decorators',
        title: 'Time limits, retries, circuits, transactions and caching as decorators',
        text: '`@Timeout` answers 504; `@Retryable`, `@CircuitBreaker`, `@Transactional` and `@Cacheable` work on any service method.',
        nest: {
          kind: 'built-in',
          name: '@nestjs/resilience (time limit, retry, breaker); typeorm-transactional for transactions',
        },
        href: '/resilience/#retryable',
      },
      {
        id: 'call-context',
        title: 'A call context on every call',
        text: 'Every call has its context with typed fields and their rules, personal data, W3C baggage and the correlation id, carried on to the next service and through a broker.',
        nest: { ...MEASURED, scenario: 'event-correlation' },
        href: '/call-context/#across',
      },
      {
        id: 'pii-masking',
        title: 'Personal data masked everywhere',
        text: 'A value marked `@Pii` or `@Secret` is masked in logs, errors, their cause chains and spans, and also where it shows up bare later in the call.',
        nest: {
          kind: 'built-in',
          name: 'the redact option of ConsoleLogger (by key name, in the log only)',
        },
        href: '/personal-data/#log',
      },
    ],
  },
  {
    id: 'errors-i18n',
    label: 'Errors and languages',
    items: [
      {
        id: 'revived-errors',
        title: 'An error of another service comes back as its class',
        text: 'The remote client and the gRPC client revive an error answer by its FQN, so the caller tests `instanceof OrderLockedError`.',
        nest: NONE,
        href: '/error-classes/#services',
      },
      {
        id: 'error-texts',
        title: 'Error texts in the caller’s language',
        text: 'Error texts live in the language files, by error class, and are written in the call’s language; texts can come from a text server and change while running, and `Content-Language` follows the same language.',
        nest: { kind: 'community', name: 'nestjs-i18n' },
        href: '/error-classes/#texts',
      },
      {
        id: 'problem-details',
        title: 'RFC 9457, and 5xx details hidden',
        text: 'A ready filter answers `application/problem+json`, and a 5xx answer hides its details unless its class is marked shown.',
        nest: {
          kind: 'built-in',
          name: 'the default filter answers Internal server error for an unknown error; no problem+json',
        },
        href: '/http-server/#error-answers',
      },
    ],
  },
  {
    id: 'services-http',
    label: 'Calls between services and HTTP',
    items: [
      {
        id: 'upload-storage',
        title: 'Uploads spill to disk past a size, and clean up after the call',
        text: 'A file of a form stays in memory, goes to a temp file, or stays in memory up to `spillBytes` and then moves to disk, for the whole service or per route (`@UploadStorage`). NestJS’s multer writes to disk with `diskStorage` too; what it leaves to you is the spill threshold and the cleanup: a leyyo temp file is removed when the call ends, also after an error, and `moveTo` keeps it.',
        nest: {
          kind: 'built-in',
          name: 'multer of @nestjs/platform-express (diskStorage, no spill, no cleanup)',
        },
        href: '/uploads/',
      },
      {
        id: 'contract',
        title: 'One contract, a controller and a typed client',
        text: 'A controller and a `@Remote` client extend the same `@HttpApi` class, with no generation step; `remote: true` in a test calls the service’s own in-memory server through its client.',
        nest: { kind: 'community', name: 'ts-rest' },
        href: '/server-and-remote/#one-contract',
      },
      {
        id: 'http-client',
        title: 'One HTTP client over six libraries',
        text: 'One `HttpClient` over undici, fetch, axios, got, ky and superagent, with a time limit per try, jitter and `Retry-After`; the correlation id, the token and the baggage go along on their own to a service of the same system, and none of the context to a third party.',
        nest: {
          kind: 'built-in',
          name: '@nestjs/axios, axios only; retries by rxjs or @nestjs/resilience',
        },
        href: '/remote-client/#retry',
      },
      {
        id: 'same-routes',
        title: 'The same routes on every server provider',
        text: 'Routes, body limits and normalization are the same on node:http, Express, Fastify, AWS Lambda, Azure Functions and Google Cloud Run functions.',
        nest: {
          kind: 'built-in',
          name: 'the Express, Fastify and node:http adapters; functions as a documented recipe',
        },
        href: '/http-server/#providers',
      },
      {
        id: 'server-timeouts',
        title: 'Slow clients timed out, and work aborted when the client goes',
        text: 'Request, header and keep-alive time limits are set on every provider, so a client that sends a byte now and then can not hold a connection, and a request whose client has gone is aborted.',
        nest: { kind: 'built-in', name: 'Node’s own server limits on both adapters' },
        href: '/http-server/#bodies',
      },
      {
        id: 'streams',
        title: 'Streams with backpressure, `Server-Timing` and safe redirects',
        text: 'NDJSON and SSE answers wait for a slow reader, an event stream reconnects with `Last-Event-ID`, `Server-Timing` is one option, and `@Redirect` refuses an address that would lead to another site.',
        nest: {
          kind: 'built-in',
          name: '@Sse(); no Last-Event-ID and no back-pressure of the reader',
        },
        href: '/http-server/#streams',
      },
      {
        id: 'signed-links',
        title: 'Signed and one-time links, bulk and live calls',
        text: 'Routes give signed links, also for one use; bulk runs several routes in one call, and live calls run the routes over a WebSocket.',
        nest: NONE,
        href: '/data-protection/#sign',
      },
    ],
  },
  {
    id: 'realtime-grpc',
    label: 'WebSocket, GraphQL and gRPC',
    items: [
      {
        id: 'socket-auth',
        title: 'A socket authenticates before it gets anything',
        text: 'A server with `isAuthRequired` sends nothing to a socket before its `auth` message, closes it with 1008 when `authTimeoutMs` runs out, and closes it when its token expires.',
        nest: { ...MEASURED, scenario: 'socket-auth' },
        href: '/websocket/#authentication',
      },
      {
        id: 'socket-pods',
        title: 'Broadcasts across pods, bounded buffers, a drain with 1001',
        text: 'Broadcasts and room messages reach every pod; a client that reads slower than it is sent to is closed (1013) instead of being buffered, and the stop closes every connection with 1001.',
        nest: { kind: 'community', name: '@socket.io/redis-adapter' },
        href: '/websocket/#relay',
      },
      {
        id: 'graphql-field-rules',
        title: 'A GraphQL field guarded on the DTO, also under a public root',
        text: 'Under a public query, the field rule of the DTO hides a staff-only note from a caller without the role, who reads `null` instead of an error; the same rule holds in every answer that carries the record, GraphQL or HTTP.',
        nest: { ...MEASURED, scenario: 'field-guard' },
        href: '/graphql/#field-rules',
      },
      {
        id: 'grpc',
        title: 'gRPC with deadlines, Connect, gRPC-Web and rich errors',
        text: 'A service’s `.proto` can be written from its TypeScript; Connect and gRPC-Web serve browsers, a call never gets a later deadline than its caller and is cancelled with it, and `google.rpc.Status` details come back as error classes.',
        nest: NONE,
        href: '/grpc/#deadlines',
      },
    ],
  },
  {
    id: 'messaging-jobs',
    label: 'Messaging and background work',
    items: [
      {
        id: 'event-input',
        title: 'A message is checked by its DTO',
        text: 'A listener has the `@Input` of a route; a message that fails it goes to `<topic>.dlq` at once, since retrying can not fix it.',
        nest: { ...MEASURED, scenario: 'event-validation' },
        href: '/brokers/#listeners',
      },
      {
        id: 'event-retries',
        title: 'Retries with backoff, dead letters on every driver, replay',
        text: 'A failing message is tried again with a growing wait, then moved to `<topic>.dlq` with its reason, and the consumer goes on with the next one; dead letters can be replayed.',
        nest: { ...MEASURED, scenario: 'event-retries' },
        href: '/brokers/#retries',
      },
      {
        id: 'handler-time',
        title: 'Time limits and abort for message handlers',
        text: 'A handler has a time limit and a grace, gets an `AbortSignal` that a stop, a pause or the shutdown aborts, and readers can be paused from the hub.',
        nest: {
          kind: 'built-in',
          name: '@Timeout() of @nestjs/resilience; no AbortSignal for the handler',
        },
        href: '/brokers/#timeouts',
      },
      {
        id: 'one-api',
        title: 'One API per kind of messaging',
        text: 'Kafka, RabbitMQ, NATS, Pub/Sub, SNS with SQS and Service Bus share one broker API; BullMQ, pg-boss and SQS one queue API; pub/sub and MQTT have theirs, and each has a memory driver for tests.',
        nest: {
          kind: 'built-in',
          name: '@nestjs/microservices (Kafka, RabbitMQ, NATS, Redis, MQTT, gRPC) and @nestjs/bullmq; no SNS/SQS, Service Bus or pg-boss',
        },
        href: '/brokers/#drivers',
      },
      {
        id: 'group-concurrency',
        title: 'Concurrency per group, such as a tenant',
        text: '`group` on a job and `groupConcurrency` on a worker let at most that many jobs of one group run at a time, over every worker (on pg-boss).',
        nest: { kind: 'community', name: 'BullMQ Pro, paid' },
        href: '/queues/#features',
      },
      {
        id: 'cron',
        title: 'One run per tick, not one per replica',
        text: 'A scheduled time has the same run id on every pod and runs once; takeover when a pod dies, a misfire policy, a shared history, remote triggers and a Kubernetes CronJob mode come with it.',
        nest: { ...MEASURED, scenario: 'cron-replicas' },
        href: '/scheduler/#delivery',
      },
      {
        id: 'cqrs',
        title: 'Commands that are checked, logged, counted and transactional',
        text: 'Every command is validated, logged, counted and can run in a transaction; a command without a handler fails the start, and commands can go over a queue or HTTP, with a reply queue.',
        nest: {
          kind: 'built-in',
          name: '@nestjs/cqrs; a missing handler fails at execute, not at the start',
        },
        href: '/cqrs/#start-checks',
      },
      {
        id: 'sagas',
        title: 'Sagas with compensation, state machines, flows and delayed jobs',
        text: 'Sagas across services undo their completed steps when one is refused and survive the pod; state machines, a flow engine and delayed jobs come with them.',
        nest: { kind: 'built-in', name: '@nestjs/workflows 1.0.1, not measured' },
        href: '/outbox-sagas/#saga',
      },
      {
        id: 'webhooks',
        title: 'Sending and signing webhooks',
        text: 'Webhooks are sent to the URLs users register and signed; a change emitted from a record’s outbox event with its key is delivered at least once and never added twice.',
        nest: {
          kind: 'built-in',
          name: '@nestjs/webhooks (sent from its outbox, signed, retried)',
        },
        href: '/webhooks/#emit',
      },
    ],
  },
  {
    id: 'data',
    label: 'Data',
    items: [
      {
        id: 'data-sources',
        title: 'Thirteen kinds of data store, one pattern',
        text: 'SQL, NewSQL, document, cache, bucket, graph, vector, search, wide column, columnar, time series, LLM and legacy systems share named connections, health, metrics, common errors, `native`, a memory driver and a shared suite.',
        nest: {
          kind: 'built-in',
          name: 'one official module per store: @nestjs/typeorm, @nestjs/mongoose, @nestjs/sequelize',
        },
        href: '/data-sources/#the-areas',
      },
      {
        id: 'entities',
        title: 'Entities with what a service needs around a record',
        text: 'Isolation that fails closed, views, lookups and refs, trash, schema upgrades, an outbox, a search or ClickHouse replica, revision-guarded cache-aside, record rules as query conditions and standard HTTP and GraphQL endpoints.',
        nest: { kind: 'built-in', name: 'the soft delete of TypeORM, @nestjs/outbox' },
        href: '/entity/#isolation',
      },
      {
        id: 'migrations',
        title: 'One migration engine, lifecycle events and a key ring',
        text: 'Migrations run on every data area under a lock or a lease, one pod at a time; records tell a history of your own what changed, and a key ring protects data.',
        nest: NONE,
        href: '/migrate/#one-pod',
      },
    ],
  },
  {
    id: 'operations',
    label: 'Config, operations and observability',
    items: [
      {
        id: 'config',
        title: 'Config as DTOs, checked at once, changed while running',
        text: 'Config classes are checked with the `@Field` rules and report every problem at once, mark `@Secret` values, and take changes while running, checked first and rolled back when a listener fails.',
        nest: {
          kind: 'built-in',
          name: 'validate and validationSchema of @nestjs/config (Joi with abortEarly: false); no change while running',
        },
        href: '/config/#changes',
      },
      {
        id: 'hub',
        title: 'The hub: control from a central application',
        text: 'Logger levels, routes off for maintenance, paused readers and watched errors are set from a central application, over signed messages.',
        nest: NONE,
        href: '/hub/#the-areas',
      },
      {
        id: 'logging',
        title: 'Logging with levels per logger, short stacks and ECS',
        text: 'Levels per logger, an error logged once, long values cut to a limit, shortened stacks and ECS lines.',
        nest: { kind: 'community', name: 'nestjs-pino' },
        href: '/logging/#levels',
      },
      {
        id: 'health',
        title: 'Probes, a ready report per connection, protected metrics',
        text: 'Probes come ready, `/infra/ready` reports each connection, `/metrics` is protected by a token, and logs and spans share the OpenTelemetry attribute names.',
        nest: {
          kind: 'built-in',
          name: '@nestjs/terminus health checks; metrics from a community package',
        },
        href: '/health-metrics-traces/#statuses',
      },
      {
        id: 'credentials',
        title: 'Cloud credentials in one config; named e-mail, SMS, chat and payment connections',
        text: 'One config and resolver per cloud serves every driver that calls it, and e-mail, SMS, chat messages (experimental) and payments use named connections whose requests are checked before anything is sent.',
        nest: NONE,
        href: '/cloud/#fields',
      },
      {
        id: 'wrong-key-at-start',
        title:
          'A wrong key is found at the start (eager) or at the first send, never deep in a flow',
        text: 'Every e-mail, SMS and payment driver checks its config at the start and its credentials when it connects: a missing or malformed one, a payment key of the wrong kind, or a key an e-mail provider refuses (`EmailAuthenticationError`) fails the open. A connection opens on its first use, so the check meets the first send; with `eager: true` (or `EMAIL_EAGER`, `SMS_EAGER`, `PAYMENT_EAGER`) it opens at the start and a wrong key stops the start, before the first customer. The Turkish SMS operators report their balance in the health check.',
        nest: {
          kind: 'built-in',
          name: '@nestjs/mail checks its transport config; nothing for the others',
        },
        href: '/email/#checks',
      },
    ],
  },
  {
    id: 'tests-tools',
    label: 'Tests and tools',
    items: [
      {
        id: 'test-kit',
        title: 'Handlers tested through the pipeline, without a port',
        text: 'An override is three lines; `app.call` runs a handler through the whole pipeline, `app.inject` sends to an in-memory server, `errorOf` revives the error, logs are captured, and every package registers its reset.',
        nest: {
          kind: 'built-in',
          name: 'overrideProvider and overrideGuard of @nestjs/testing; Fastify’s inject',
        },
        href: '/test-kit/#calls',
      },
      {
        id: 'cli',
        title: 'A CLI that writes running code and fixes what it finds',
        text: '`leyyo generate` writes code that runs, a remote client among it; `leyyo doctor --fix`, `leyyo openapi`, `leyyo convert nest` and the codemods of `leyyo update` come with it.',
        nest: { kind: 'built-in', name: 'nest generate (schematics); no doctor and no codemods' },
        href: '/cli/#code',
      },
      {
        id: 'api-docs',
        title: 'OpenAPI 3.1 and AsyncAPI 3.0 from the same metadata',
        text: 'Error answers come from `@Throws`, and the AsyncAPI document of brokers, queues, pub/sub, MQTT and WebSocket messages from the metadata that already exists.',
        nest: { kind: 'community', name: 'nestjs-asyncapi' },
        href: '/api-docs/#errors',
      },
    ],
  },
];

/** The disadvantages, in the same layout as the advantages (prd.10.5). */
export const CONS_ITEMS: readonly ProsItem[] = [
  {
    id: 'validation-speed',
    title: 'Validation is slower than typia',
    text: 'typia compiles its checks ahead of time and is faster; leyyo walks the rules at run time, and compiling them into one function (common-65) is not built.',
    nest: { kind: 'community', name: 'typia' },
    href: '/dtos/#basics',
  },
  {
    id: 'versioning',
    title: 'Versions only by media type',
    text: 'NestJS versions a route by URI, header, media type or a function of its own; leyyo only by the media type (`Accept: application/json; version=2`), by decision: a client written before versioning never breaks.',
    nest: { kind: 'built-in', name: 'NestJS versioning' },
    href: '/http-server/#versions',
  },
  {
    id: 'relational-orm',
    title: 'No relational ORM of its own',
    text: 'Prisma, Drizzle and MikroORM give type-safe queries and a unit of work; leyyo uses them through its adapters and has no such query layer itself.',
    nest: { kind: 'community', name: 'Prisma, Drizzle, MikroORM' },
    href: '/orm/#connect',
  },
  {
    id: 'learning',
    title: 'More to learn in total',
    text: 'FQNs, the registry and stereotypes, rules, units, the call scope and more: the whole is more to learn than NestJS’s modules, providers, guards, pipes and interceptors.',
    nest: { kind: 'built-in', name: 'fewer concepts' },
    href: '/glossary/',
  },
  {
    id: 'event-wildcards',
    title: 'No wildcards in local events',
    text: 'A local event listener names its event exactly; `@nestjs/event-emitter` takes wildcards such as `order.*`.',
    nest: { kind: 'built-in', name: '@nestjs/event-emitter' },
    href: '/local-events/#listeners',
  },
];
