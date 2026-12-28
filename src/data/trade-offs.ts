/**
 * The page "Deliberate trade-offs" (`/trade-offs/`, the user, 2026-11-27): what leyyo does not do,
 * or can not do, next to NestJS. Every item answers the same five questions, so a reader can judge
 * it: what NestJS does, what leyyo does instead, why, what it costs, and what to use when you need
 * it. Choices and limits, said plainly (prd.10); where NestJS's way works well, the item says so.
 *
 * Checked against the code on 2026-11-27: GraphQL federation exists as an opt-in subgraph
 * (`@leyyo/graphql-federation`), so the item is about the router; a 401 at the WebSocket upgrade is
 * planned (websocket-167), not built.
 *
 * Plain TypeScript, so the page reads it as it is.
 */

export interface TradeOff {
  readonly id: string;
  readonly title: string;
  /** What NestJS does. */
  readonly nest: string;
  /** What leyyo does instead. */
  readonly leyyo: string;
  readonly why: string;
  readonly cost: string;
  /** What to use when you need it. */
  readonly instead: string;
  /** The section of the site that shows the leyyo side. */
  readonly href: string;
}

export interface TradeOffGroup {
  readonly id: string;
  readonly label: string;
  readonly intro: string;
  readonly items: readonly TradeOff[];
}

export const TRADE_OFF_GROUPS: readonly TradeOffGroup[] = [
  {
    id: 'platform',
    label: 'Not possible on the platform',
    intro:
      'Consequences of the JavaScript standard, of TypeScript or of the browser: no choice of leyyo’s could change them.',
    items: [
      {
        id: 'constructor-injection',
        title: 'No constructor parameter injection',
        nest: 'Dependencies are constructor parameters, resolved from the types TypeScript emits with `emitDecoratorMetadata`.',
        leyyo:
          'Dependencies are fields: `@Inject(PriceList) accessor prices!: PriceList`, read on first use. What is not a class is a typed `token<T>(fqn)`. A middleware callback asks the container: `container.get(token)`.',
        why: 'Standard (TC39) decorators have no parameter decorators, and leyyo uses only standard decorators. Reading on first use also means the container needs no `forwardRef` for a cycle; two files that import each other still need a `lazyRef`.',
        cost: 'A field per dependency instead of a parameter; a constructor is a little shorter to read.',
        instead:
          'Write the dependencies as fields; a test then sets one directly (`service.prices = fake`), with no container in the test.',
        href: '/dependency-injection/#basics',
      },
      {
        id: 'side-by-side',
        title: 'No NestJS code in the same project',
        nest: 'Experimental decorators with `reflect-metadata` (`experimentalDecorators`, `emitDecoratorMetadata`).',
        leyyo: 'Standard decorators with `Symbol.metadata`.',
        why: 'The decorator flag of the TypeScript compiler applies to the whole project; the two kinds can not be compiled together.',
        cost: 'A NestJS service moves at once, not class by class.',
        instead:
          '`leyyo convert nest` reads a NestJS project, writes a report first (`--dry-run`) and marks what it can not convert. Two services, one of each, talk over HTTP as any two services do.',
        href: '/from-nestjs/',
      },
      {
        id: 'build-step',
        title: 'Types at run time need a build step',
        nest: 'Types are known at run time only where decorators repeat them (`@ApiProperty({ type })`, `@Type(() => X)`); interfaces are invisible.',
        leyyo:
          '`leyyo extract` records interfaces, type aliases, generics and handler signatures in `types.json`; `leyyo fill` writes the type of an empty `@Field()`. They run before dev, build and test.',
        why: 'TypeScript erases types. Recording them once is what lets an interface be a DTO, and generics reach the API documents without hand-written schemas; nothing depends on `emitDecoratorMetadata`, which esbuild and Vite do not emit.',
        cost: 'One more step in the toolchain, and its output to keep in step (`npm run check` fails when it is stale).',
        instead: 'Classes with `@Field(type)` need no generated record at all.',
        href: '/types/#expressions',
      },
      {
        id: 'websocket-refusal',
        title: 'A browser learns of a refused WebSocket only by its close',
        nest: 'The same limit: a gateway refuses after the upgrade, or drops the socket.',
        leyyo:
          'A connection that fails its authentication is closed with 1008 (or a code of 3000–4999 such as 4401, `WS_AUTH_CLOSE_CODE`) and a reason.',
        why: 'A browser can not set headers on the upgrade request or read its status: whatever the server answers there, the page sees only a failed connection.',
        cost: 'A browser client reads the close code, not an HTTP status.',
        instead:
          'A 401 at the upgrade for clients that send a header or a cookie is planned (websocket-167); browsers keep the close.',
        href: '/websocket/#authentication',
      },
    ],
  },
  {
    id: 'choices',
    label: 'Left out by choice',
    intro:
      'What leyyo could do and decided not to, with the reason and the way to the same result.',
    items: [
      {
        id: 'request-reply',
        title: 'No request-reply over a broker',
        nest: '`@MessagePattern` sends a message and waits for its answer over the broker.',
        leyyo:
          'Events are publish/subscribe and fire-and-forget. A call that needs an answer goes over HTTP with `@Remote`, typed from one contract.',
        why: 'A message that waits for its answer ties two services together in time, which many consider an anti-pattern in event-driven systems; HTTP already has the time limit, the retry, the circuit and the errors by class.',
        cost: 'A service that only has a broker has no request-reply.',
        instead:
          'A command that needs the handler’s result sends it through a queue with a reply queue (`reply` of cqrs), so the sender never waits in memory.',
        href: '/cqrs/#queue-replies',
      },
      {
        id: 'modules',
        title: 'No modules',
        nest: '`@Module` with `imports`, `exports` and `providers`; a provider is visible only where its module is imported.',
        leyyo:
          'Classes register themselves by their decorators; an imported `@Injectable` is known.',
        why: 'JavaScript already has modules: `import` and `export` decide what a file shares. leyyo adds no second access layer over them; the boundary it draws is the service.',
        cost: 'Every `@Injectable` can be asked for; what must stay private is kept private by not exporting it.',
        instead: 'Plain ES modules, and one service per bounded context.',
        href: '/dependency-injection/#basics',
      },
      {
        id: 'one-app',
        title: 'One application per process',
        nest: 'Several application instances can be created in one process.',
        leyyo:
          'The core’s registries and singletons are process-wide: one process runs one application, as one pod does.',
        why: 'It keeps the core simple and fast, and it is how services run in production anyway.',
        cost: 'Two applications in one test file are not possible; a risk taken on purpose.',
        instead: 'Vitest runs each test file in its own context, so tests stay apart.',
        href: '/test-kit/#vitest',
      },
      {
        id: 'esm-node',
        title: 'ES modules only, Node.js 24 or later',
        nest: 'CommonJS and ES modules; older Node.js versions.',
        leyyo: 'Packages are ES modules only, on a current Node.js.',
        why: 'leyyo is written for new services; carrying a CommonJS build and old runtimes would cost every user for the few who need them.',
        cost: 'An old CommonJS code base or an old Node.js is not its audience.',
        instead: 'Move the service to ES modules first, or keep it where it is.',
        href: '/getting-started/',
      },
      {
        id: 'async-rules',
        title: 'No asynchronous field rules',
        nest: 'class-validator constraints can be async and query the database, with awkward dependency injection (nest#528).',
        leyyo: 'Field rules are synchronous and pure.',
        why: 'A check before the write races: two requests both pass it. An async "exists" check tells strangers which accounts exist. Pure rules can later run in the browser too.',
        cost: 'A taken value is reported after the write, not while the field is filled in.',
        instead:
          'The database’s unique constraint is the guard: the drivers’ `SqlDuplicateError` and `DocumentExistsError` (409, with `fields`) become the service’s error of the field. Checks against a loaded record go in the entity hooks with field-path errors; values from the call’s context come from enrichers.',
        href: '/business-rules/#taken-values',
      },
      {
        id: 'url-credentials',
        title: 'Credentials never travel in a URL',
        nest: 'Left to the application; a token in the query is common for WebSockets.',
        leyyo: 'No credential is read from a URL, also not for WebSockets.',
        why: 'URLs end up in access logs, proxies and browser history.',
        cost: 'A client that can only put a token in the URL must send it another way.',
        instead: 'A header, a cookie, or the first `auth` message of a WebSocket.',
        href: '/websocket/#authentication',
      },
      {
        id: 'string-tokens',
        title: 'No string DI tokens',
        nest: "A provider can be registered and injected under a string (`@Inject('CONFIG')`).",
        leyyo: 'A key is a class or a typed `token<T>(fqn)`; a string key is a developer error.',
        why: 'Two packages can pick the same string, and nothing checks the type behind it; a token carries its type and an FQN of its package.',
        cost: 'One line to declare a token.',
        instead: "`token<TimeZone>(FQN.of('TimeZone'))`.",
        href: '/dependency-injection/#keys',
      },
      {
        id: 'graphql-router',
        title: 'No GraphQL router of its own',
        nest: 'Apollo Federation through `@nestjs/graphql`, as a subgraph or a gateway.',
        leyyo:
          'Each service serves its own schema; federation is opt-in as a subgraph (`@leyyo/graphql-federation`). leyyo builds no router.',
        why: 'Routers exist and are good at it; a service that is a correct subgraph is what leyyo has to give.',
        cost: 'A supergraph needs a router you run.',
        instead:
          'Apollo Router, WunderGraph Cosmo or Hive Gateway in front of the subgraphs; or the gateway’s bulk for several services.',
        href: '/graphql/#federation',
      },
      {
        id: 'repeating-jobs',
        title: 'Repeating jobs live in the scheduler, not in the queue',
        nest: 'BullMQ’s repeatable jobs through `@nestjs/bullmq`, or `@nestjs/schedule` in each process.',
        leyyo: 'A queue runs jobs; the scheduler runs patterns.',
        why: "The scheduler gives one run per tick across all pods, a record of every run, a takeover when a pod dies for a job that may run twice (`delivery: 'at-least-once'`; by default the run of a dead pod is closed as `abandoned` with a warning), and pause and trigger from a central application.",
        cost: 'Two packages where one queue feature would do for a small service.',
        instead: 'A scheduled job that adds work to the queue when it runs.',
        href: '/scheduler/#stores',
      },
      {
        id: 'document-entities',
        title: 'The entity layer is document-oriented, not a relational ORM',
        nest: 'TypeORM, Prisma or MikroORM through their Nest modules, with joins and relations of the database.',
        leyyo:
          'Entities are documents with refs and lookups, an outbox, lifecycle events for a history of your own and a trash, on SQL or a document store.',
        why: 'A ref stores what a record needs of its relation, so a read needs no join, and every store behaves the same.',
        cost: 'Relational modelling with joins is not what the entity layer does.',
        instead:
          'Prisma, Drizzle, MikroORM, TypeORM and the others through the ORM adapters, with their own migrations and relations.',
        href: '/orm/#connect',
      },
    ],
  },
  {
    id: 'costs',
    label: 'Costs that come with the design',
    intro: 'Not missing features, but what the choices above ask of a team.',
    items: [
      {
        id: 'concepts',
        title: 'More concepts in total',
        nest: 'Modules, providers, guards, pipes and interceptors; the rest from community packages or hand-written code.',
        leyyo: 'FQNs, the registry and stereotypes, rules, units, the call scope, and more.',
        why: 'Each concept replaces something NestJS leaves to a package or to the team.',
        cost: 'More words to learn over time; the first steps are about the same.',
        instead: 'The glossary has every word, and each guide starts with the everyday use.',
        href: '/glossary/',
      },
      {
        id: 'toolchain',
        title: 'A longer toolchain',
        nest: '`tsc` or the Nest CLI.',
        leyyo: '`leyyo extract` and `leyyo fill` before dev, build and test.',
        why: 'See "Types at run time need a build step".',
        cost: 'One more step to wire into scripts and CI.',
        instead: '`leyyo new` sets the scripts up.',
        href: '/cli/',
      },
    ],
  },
];
