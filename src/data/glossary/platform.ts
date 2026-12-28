import type { GlossaryTerm } from '../glossary.terms';

/** The core of a service: types, DI, the call, the lifecycle, config, errors, and TypeScript. */
export const PLATFORM_TERMS: readonly GlossaryTerm[] = [
  {
    term: 'DI container',
    meaning: 'The object that creates classes and hands each the dependencies it asks for.',
    href: '/dependency-injection/#basics',
    aliases: ['container', 'dependency injection', 'DI'],
  },
  {
    term: 'token',
    meaning:
      "In leyyo DI, a typed key with an FQN for what is not a class (`token<string>(FQN.of('TimeZone'))`); never a bare string.",
    href: '/dependency-injection/#keys',
  },
  {
    term: 'accessor injection',
    meaning:
      'Injecting into a field (`@Inject(X) accessor x`), read on first use, since standard decorators have no parameter decorators.',
    href: '/dependency-injection/#basics',
  },
  {
    term: 'DI scope',
    meaning:
      'How long an instance lives: `singleton` (the process), `transient` (each injection), `call` (one call).',
    href: '/dependency-injection/#scopes',
  },
  {
    term: 'circular dependency',
    meaning:
      'Two classes that need each other; leyyo reads a dependency on first use, and `lazyRef` breaks a cycle of imports.',
    href: '/dependency-injection/#cycles',
    aliases: ['lazyRef'],
  },
  {
    term: 'lock stage',
    meaning:
      'The moment the container closes: everything is registered and checked, a missing provider stops the start.',
    href: '/dependency-injection/#mistakes',
  },
  {
    term: 'call context',
    meaning:
      'The values of one call (its correlation id, the caller, the locale), reachable anywhere in its work without passing them.',
    href: '/call-context/#fields',
  },
  {
    term: 'call scope',
    meaning: 'Data that lives for one call only and must not leak into another.',
    href: '/call-context/#call-scope',
  },
  {
    term: 'propagate',
    meaning:
      'A context field marked to travel to the services and events a call reaches, in `baggage`.',
    href: '/carrying-values/#out',
  },
  {
    term: 'pipeline',
    meaning:
      'The steps every call goes through: enrichers, request checks, the input pipeline, input checks, interceptors, the handler.',
    href: '/handlers/#middleware',
  },
  {
    term: 'transport',
    meaning:
      'How a call reaches a service: HTTP, WebSocket, gRPC, GraphQL, a broker message, a job.',
    href: '/handlers/#transport',
  },
  {
    term: 'HandlerContext',
    meaning:
      'The `ctx` every handler and middleware gets: the call, its input, its request on any transport.',
    href: '/handlers/#middleware',
  },
  {
    term: 'lifecycle',
    meaning:
      'The stages an application goes through: config, bootstrap, lock, ready, drain, shutdown.',
    href: '/lifecycle/#hooks',
  },
  {
    term: 'bootstrap',
    meaning: 'The stage that opens what the classes need: connections, caches (`@OnBootstrap`).',
    href: '/lifecycle/#hooks',
  },
  {
    term: 'ready',
    meaning:
      'The stage that starts the work (`@OnReady`): listeners subscribe, the server listens.',
    href: '/lifecycle/#hooks',
  },
  {
    term: 'drain',
    meaning: 'The stage that takes no new work and lets the running one end (`@OnDrain`).',
    href: '/lifecycle/#hooks',
  },
  {
    term: 'shutdown',
    meaning: 'The stage that closes what is open (`@OnShutdown`), in reverse dependency order.',
    href: '/lifecycle/#shutdown',
  },
  {
    term: 'graceful shutdown',
    meaning:
      'Stopping without cutting work: take no new calls, finish the running ones, close, exit.',
    href: '/lifecycle/#shutdown',
  },
  {
    term: 'SIGTERM',
    meaning: 'The signal Kubernetes sends a pod to stop; leyyo answers it itself.',
    href: '/lifecycle/#shutdown',
    aliases: ['SIGINT', 'signal'],
  },
  {
    term: 'task',
    meaning:
      'In leyyo, a job that runs with the application’s config and ends (`leyyo run`), not a server.',
    href: '/lifecycle/#tasks',
  },
  {
    term: 'config',
    meaning:
      'Values that differ per environment and are fixed while the service runs, read from the environment.',
    href: '/configuration/',
  },
  {
    term: 'settings',
    meaning: 'Values that may change while the service runs, sent from a central application.',
    href: '/settings/',
  },
  {
    term: 'environment variable',
    meaning: 'A name and a value given to a process by its environment (`DATABASE_URL`).',
    href: '/environment-keys/',
    aliases: ['env', '.env'],
  },
  {
    term: 'config section',
    meaning: 'A typed class of related config keys with a common prefix.',
    href: '/configuration/',
  },
  {
    term: 'hub',
    meaning:
      'leyyo’s downstream channels from a central application to the pods (logger levels, settings, pauses).',
    href: '/hub/',
  },
  {
    term: 'error class',
    meaning: 'One class per kind of error; errors are told apart by class, never by a code.',
    href: '/error-classes/#define',
  },
  {
    term: 'error params',
    meaning:
      'The values an error carries (`{ entity, id }`); they travel, the message is built from them.',
    href: '/error-classes/#define',
  },
  {
    term: 'error text',
    meaning: 'The message of an error class in the caller’s language, found by the error’s name.',
    href: '/error-classes/#texts',
  },
  {
    term: 'hidden error',
    meaning:
      'A 5xx sent to the caller as `leyyo.core.InternalError` with a generic message, its details only in the log.',
    href: '/error-classes/#hidden',
  },
  {
    term: 'error group',
    meaning: 'What kind of error it is for those who watch: developer, client, server, ...',
    href: '/error-classes/#groups',
  },
  {
    term: 'cause',
    meaning: 'The error that led to another, kept on it as its cause.',
    href: '/error-classes/#wrap',
    aliases: ['error chain'],
  },
  {
    term: 'developer warning',
    meaning:
      'Something that works but will cost later, said once at start; can be silenced with a reason.',
    href: '/developer-errors/#warnings',
  },
  {
    term: 'fail fast',
    meaning: 'A mistake stops the start, not the first request in production.',
    href: '/principles/#fail-fast',
  },
  {
    term: 'decorator',
    meaning:
      'A function written as `@Name` on a class, method or field that adds to it; leyyo uses only the standard (TC39) ones.',
    href: '/decorator-utilities/',
  },
  {
    term: 'TC39 decorators',
    meaning:
      'The decorators of the JavaScript standard, without `experimentalDecorators` or `reflect-metadata`.',
    href: '/decorator-utilities/',
    aliases: ['standard decorators'],
  },
  {
    term: 'reflect-metadata',
    meaning: 'The library legacy decorators use to keep types at run time; leyyo needs none.',
    href: '/decorator-utilities/',
  },
  {
    term: 'Symbol.metadata',
    meaning:
      'Where standard decorators keep their data on a class; `@leyyo/core` loads its polyfill.',
    href: '/decorator-utilities/',
  },
  {
    term: 'type erasure',
    meaning:
      'TypeScript types are gone at run time; a type the runtime needs is spelled in a decorator or kept by `leyyo extract`.',
    href: '/types/',
  },
  {
    term: 'type expression',
    meaning: 'The type of a field as text (`List<velo.shop.FrameNumber>`), what the runtime reads.',
    href: '/types/',
  },
  {
    term: 'types.json',
    meaning:
      'What `leyyo extract` writes: the shapes of interfaces and handler signatures, so interfaces are checked like classes.',
    href: '/types/',
  },
  {
    term: 'generic',
    meaning: 'A type with type parameters (`Page<T>`); leyyo keeps its arguments at run time.',
    href: '/types/#generics',
  },
  {
    term: 'union type',
    meaning:
      "A type of several options (`'EUR' | 'TRY'`); leyyo picks the option by a field or a key.",
    href: '/types/#checks',
    aliases: ['discriminated union'],
  },
  {
    term: 'interface DTO',
    meaning: 'A DTO written as an interface, the rules in its types; `leyyo extract` records it.',
    href: '/dtos/#basics',
  },
  {
    term: 'DTO',
    meaning:
      'Data transfer object: the shape of what comes in or goes out, with types and rules on its fields.',
    href: '/dtos/#basics',
  },
  {
    term: 'field rule',
    meaning: 'A rule on one field: a validator or a pipe; synchronous and pure.',
    href: '/validators/',
  },
  {
    term: 'validator',
    meaning: 'A field rule that answers whether a value is allowed (`MinLength`, `IsCountry`).',
    href: '/validators/',
  },
  {
    term: 'pipe',
    meaning:
      'A field rule that changes a value (trim, lower case, mask), at a stage of the pipeline.',
    href: '/pipes/',
  },
  {
    term: 'format',
    meaning: 'A named type with its rules (`leyyo.core.Email`, `Integer<{ min: 1 }>`).',
    href: '/types/',
  },
  {
    term: 'cross-field rule',
    meaning: 'A rule over several fields of one DTO (one of two required, two never together).',
    href: '/class-rules/',
  },
  {
    term: 'class rule',
    meaning: 'A rule that builds a base class for every class that names it (`defineRule`).',
    href: '/class-rules/',
  },
  {
    term: 'preset',
    meaning: 'A named set of rules or options applied together.',
    href: '/class-rules/',
  },
  {
    term: 'extra fields',
    meaning: 'Fields a DTO does not declare: stripped, allowed or refused (`ExtraMode`).',
    href: '/dtos/#extra',
  },
  {
    term: 'output whitelist',
    meaning: 'Only the fields an output declares are sent; nothing slips out by accident.',
    href: '/personal-data/#response',
  },
  {
    term: 'mapped type',
    meaning: 'A DTO made from another: partial, required, pick, omit.',
    href: '/dtos/#mapped',
  },
  {
    term: 'literal',
    meaning:
      'A list of allowed values with its type derived from it (`BikeKindItems`), preferred over an enum.',
    href: '/literals/#define',
  },
  {
    term: 'enum',
    meaning:
      'A TypeScript list of named values; leyyo suggests a literal: no imports in JavaScript, one name per value.',
    href: '/literals/#enum',
  },
  {
    term: 'FQN',
    meaning:
      'Fully qualified name: namespace and name (`velo.shop.Order`), set once; what errors, texts and the registry find by.',
    href: '/stereotypes/#fqn',
  },
  {
    term: 'registry',
    meaning:
      'Where every class with an FQN is known with its stereotype, so tools and code can list them.',
    href: '/stereotypes/#roles',
  },
  {
    term: 'manifest',
    meaning:
      'What a package declares about itself (its objects, configs, errors), written at build.',
    href: '/manifest/',
  },
  {
    term: 'unit (catalog)',
    meaning: 'Code loaded on demand by name, the first time it is needed.',
    href: '/lazy-loading/#unit',
  },
  {
    term: 'overridable',
    meaning: 'A class or member a library allows an application to replace (`@Overridable`).',
    href: '/overrider/',
  },
  {
    term: 'fork',
    meaning: 'A copy of a library class under a new FQN, not a replacement.',
    href: '/overrider/',
  },
  {
    term: 'package guard',
    meaning: 'Keeps one copy of a package in a process; a second copy is a developer error.',
    href: '/developer-errors/',
  },
  {
    term: 'ESM',
    meaning: 'ECMAScript modules, JavaScript’s own `import`/`export`; leyyo ships only them.',
    href: '/getting-started/',
    aliases: ['ES modules'],
  },
  {
    term: 'CommonJS',
    meaning: 'Node’s older module form (`require`); not leyyo’s audience.',
    href: '/getting-started/',
    aliases: ['CJS'],
  },
  {
    term: 'polyfill',
    meaning: 'Code that adds a feature the runtime lacks yet.',
    href: '/decorator-utilities/',
  },
  {
    term: 'strict mode (TypeScript)',
    meaning: 'TypeScript’s strict checks; leyyo projects turn them on.',
    href: '/getting-started/',
  },
  {
    term: 'monorepo',
    meaning: 'One repository with several packages (workspaces) built and versioned together.',
    href: '/packages/',
  },
  { term: 'workspace', meaning: 'One package of a monorepo.', href: '/packages/' },
  {
    term: 'semver',
    meaning: 'Semantic versioning: major.minor.patch; a major breaks, a minor adds, a patch fixes.',
    href: '/package-status/',
    aliases: ['semantic versioning'],
  },
  {
    term: 'peer dependency',
    meaning:
      'A package a library needs but leaves to the application to install, so one copy is shared.',
    href: '/packages/',
  },
  {
    term: 'Twelve-Factor',
    meaning:
      'A method for cloud services: config in the environment, logs as streams, disposable processes, ...',
    href: '/principles/#twelve-factor',
  },
  {
    term: 'SOLID',
    meaning:
      'Five principles of object design: single responsibility, open/closed, Liskov, interface segregation, dependency inversion.',
    href: '/principles/#solid',
  },
  {
    term: 'DDD',
    meaning:
      'Domain-driven design: the code speaks the language of the business and keeps its contexts apart.',
    href: '/principles/#ddd',
  },
  {
    term: 'bounded context',
    meaning: 'In DDD, a part of the business with its own model and words.',
    href: '/principles/#bounded-context',
  },
  {
    term: 'ubiquitous language',
    meaning: 'In DDD, one set of words used by the business and the code alike.',
    href: '/principles/#ubiquitous-language',
  },
  {
    term: 'microservice',
    meaning: 'A small service that owns its data and talks to others over the network.',
    href: '/carrying-values/',
  },
  {
    term: 'NestJS',
    meaning: 'The Node.js framework leyyo is measured against on this site.',
    href: '/measured-vs-nestjs/',
  },
];
