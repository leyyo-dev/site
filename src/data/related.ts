/**
 * Which pages of the site are related, and why. A relation is written once and shown on both of
 * its pages (`RelatedPages`), so a link from A to B always has its way back from B to A. A page
 * that links another one in its text needs the relation here too: the build stops otherwise
 * (`relatedTool.check`).
 *
 * Plain TypeScript, so the build and the commands read it as it is.
 */

/** The pages that take part, by their address, with the title the links show. */
export const RELATED_PAGES: Readonly<Record<string, string>> = {
  '/platform/call-context/': 'Call context',
  '/platform/carrying-values/': 'Carrying values',
  '/api/reading-headers/': 'Reading headers',
  '/security/cookies-sessions-limits/': 'Cookies, sessions and limits',
  '/security/iam/': 'Security',
  '/api/behind-a-gateway/': 'Behind a gateway',
  '/platform/dependency-injection/': 'Dependency injection',
  '/platform/decorator-utilities/': 'Decorator utilities',
  '/platform/lazy-loading/': 'Lazy loading',
  '/errors/error-classes/': 'Errors',
  '/errors/developer-errors/': 'Developer errors and warnings',
  '/domain/dtos/': 'DTOs',
  '/domain/types/': 'Types',
  '/domain/literals/': 'Literals',
  '/observability/logging/': 'Logging',
  '/observability/log-manager/': 'Log manager',
  '/platform/handlers/': 'Handlers and middleware',
  '/platform/lifecycle/': 'Lifecycle and shutdown',
  '/platform/providers/': 'Providers and connections',
  '/configuration/hub/': 'The hub',
  '/observability/health-metrics-traces/': 'Health, metrics and traces',
  '/domain/stereotypes/': 'Stereotypes and FQNs',
  '/documentation/editor/': 'Editor support',
  '/testing/test-kit/': 'Testing',
  '/domain/rules/': 'Rules',
  '/configuration/overrider/': 'Overrider',
  '/configuration/config/': 'Config',
  '/configuration/settings/': 'Settings',
  '/security/personal-data/': 'Personal data',
  '/api/http-server/': 'HTTP server',
  '/api/remote-client/': 'Remote client',
  '/api/server-and-remote/': 'Server and remote together',
  '/errors/catalog/': 'Error catalog',
  '/configuration/environment-keys/': 'Environment keys',
  '/domain/literal-catalog/': 'Literal catalog',
  '/domain/validators/': 'Validators',
  '/domain/pipes/': 'Pipes',
  '/data/sql/': 'SQL',
  '/data/document/': 'Document stores',
  '/rules/class-rules/': 'Class rules and presets',
};

/** Two related pages and what joins them, in words that read from either side. */
export interface Relation {
  readonly a: string;
  readonly b: string;
  readonly about: string;
}

export const RELATIONS: readonly Relation[] = [
  {
    a: '/platform/call-context/#across',
    b: '/platform/carrying-values/#out',
    about: 'context fields carried to other calls and services',
  },
  {
    a: '/platform/call-context/#fields',
    b: '/api/reading-headers/#caller',
    about: 'headers that fill context fields',
  },
  {
    a: '/platform/call-context/#follows',
    b: '/observability/logging/#lines',
    about: 'every log line carries its call',
  },
  {
    a: '/platform/call-context/#follows',
    b: '/observability/health-metrics-traces/#traces',
    about: 'the trace of a call',
  },
  {
    a: '/platform/call-context/#fields',
    b: '/platform/handlers/#middleware',
    about: 'enrichers that write into the context',
  },
  {
    a: '/platform/call-context/#rules',
    b: '/security/personal-data/#context',
    about: 'context fields marked as personal data',
  },
  {
    a: '/platform/carrying-values/#out',
    b: '/api/remote-client/#client',
    about: 'propagated fields in `baggage` of outgoing requests',
  },
  {
    a: '/platform/carrying-values/#back',
    b: '/observability/logging/#lines',
    about: 'the correlation id on every line',
  },
  {
    a: '/platform/carrying-values/#messages',
    b: '/security/personal-data/#events',
    about: 'what a message carries',
  },
  {
    a: '/api/reading-headers/#caller',
    b: '/platform/carrying-values/#caller',
    about: 'values read from headers and passed on',
  },
  {
    a: '/api/reading-headers/#caller',
    b: '/security/cookies-sessions-limits/#cookie',
    about: 'the caller middleware',
  },
  {
    a: '/api/reading-headers/#ip',
    b: '/api/behind-a-gateway/',
    about: 'addresses and headers forwarded by a gateway',
  },
  {
    a: '/api/reading-headers/#own',
    b: '/platform/handlers/#middleware',
    about: 'middleware in the pipeline of a call',
  },
  {
    a: '/api/reading-headers/#query',
    b: '/configuration/environment-keys/',
    about: 'the keys of the header middleware',
  },
  {
    a: '/security/cookies-sessions-limits/#csrf',
    b: '/security/iam/#schemes',
    about: 'CSRF and origins beside authentication',
  },
  {
    a: '/security/cookies-sessions-limits/#limit',
    b: '/configuration/environment-keys/',
    about: 'the keys of the caller middleware',
  },
  {
    a: '/security/iam/#jwt',
    b: '/platform/handlers/#middleware',
    about: 'checks are middleware',
  },
  {
    a: '/security/iam/#fields',
    b: '/security/personal-data/#response',
    about: 'fields only some may see',
  },
  {
    a: '/security/iam/#fields',
    b: '/domain/dtos/#views',
    about: 'a view of a DTO per caller',
  },
  {
    a: '/api/behind-a-gateway/',
    b: '/api/http-server/#lists',
    about: 'the server behind a gateway',
  },
  {
    a: '/platform/dependency-injection/#keys',
    b: '/configuration/overrider/#replace',
    about: 'replacing an injectable',
  },
  {
    a: '/platform/dependency-injection/#scopes',
    b: '/platform/lazy-loading/#unit',
    about: 'injectables loaded on demand',
  },
  {
    a: '/platform/dependency-injection/#keys',
    b: '/platform/providers/#providers',
    about: 'providers are attached, injectables injected',
  },
  {
    a: '/platform/dependency-injection/#keys',
    b: '/testing/test-kit/#app',
    about: 'providers replaced in a test',
  },
  {
    a: '/platform/dependency-injection/#mistakes',
    b: '/platform/lifecycle/#hooks',
    about: 'what is checked at the start',
  },
  {
    a: '/platform/decorator-utilities/#define',
    b: '/domain/stereotypes/#roles',
    about: 'decorators that give a class its role',
  },
  {
    a: '/platform/decorator-utilities/#define',
    b: '/domain/rules/#validator',
    about: 'decorators of fields',
  },
  {
    a: '/domain/stereotypes/#fqn',
    b: '/documentation/editor/#fqn',
    about: 'FQNs checked in the editor',
  },
  {
    a: '/domain/stereotypes/#roles',
    b: '/domain/validators/',
    about: 'the validator stereotype',
  },
  { a: '/domain/stereotypes/#roles', b: '/domain/pipes/', about: 'the pipe stereotype' },
  { a: '/domain/dtos/#views', b: '/domain/types/#generics', about: 'the types of DTO fields' },
  { a: '/domain/dtos/#extra', b: '/domain/rules/#class', about: 'rules of a whole object' },
  {
    a: '/domain/dtos/#views',
    b: '/api/http-server/#lists',
    about: 'the input and output of a route',
  },
  { a: '/domain/rules/#validator', b: '/domain/validators/', about: 'every validator' },
  { a: '/domain/rules/#pipe', b: '/domain/pipes/', about: 'every pipe' },
  {
    a: '/domain/rules/#format',
    b: '/domain/types/#expressions',
    about: 'a format is a type of its own',
  },
  { a: '/domain/types/#unions', b: '/domain/literals/#use', about: 'literals used as types' },
  {
    a: '/domain/literals/#define',
    b: '/domain/literal-catalog/',
    about: 'every literal of the platform',
  },
  {
    a: '/domain/literals/#define',
    b: '/documentation/editor/#context',
    about: 'literals named in context schemas',
  },
  {
    a: '/errors/error-classes/#define',
    b: '/errors/catalog/',
    about: 'every error class of the platform',
  },
  {
    a: '/errors/error-classes/#developer',
    b: '/observability/logging/#warnings',
    about: 'developer errors and warnings',
  },
  {
    a: '/errors/error-classes/#services',
    b: '/api/remote-client/#errors',
    about: 'errors that come back as their class',
  },
  {
    a: '/errors/error-classes/#services',
    b: '/api/server-and-remote/#one-contract',
    about: 'one error class at both ends',
  },
  {
    a: '/errors/error-classes/#define',
    b: '/testing/test-kit/#app',
    about: 'failures checked by their class',
  },
  {
    a: '/errors/error-classes/#wrap',
    b: '/platform/providers/#network',
    about: 'network errors of a driver',
  },
  {
    a: '/errors/error-classes/#texts',
    b: '/security/personal-data/#errors',
    about: 'what an error answer leaves out',
  },
  {
    a: '/errors/catalog/',
    b: '/security/personal-data/#errors',
    about: 'what an error sends masked',
  },
  {
    a: '/observability/logging/#masked',
    b: '/security/personal-data/#log',
    about: 'what a log line masks',
  },
  {
    a: '/observability/logging/#writers',
    b: '/platform/providers/#providers',
    about: 'log writers and schemas are providers',
  },
  {
    a: '/observability/logging/#ecs',
    b: '/observability/health-metrics-traces/#traces',
    about: 'trace ids on log lines',
  },
  {
    a: '/observability/logging/#levels',
    b: '/configuration/hub/#change',
    about: 'levels set over the air',
  },
  {
    a: '/observability/logging/#writers',
    b: '/configuration/environment-keys/',
    about: 'the `LOG_*` variables',
  },
  {
    a: '/platform/lifecycle/#tasks',
    b: '/platform/providers/#connections',
    about: 'connections opened at start, closed at stop',
  },
  {
    a: '/platform/lifecycle/#failures',
    b: '/observability/health-metrics-traces/#health',
    about: 'readiness while starting and stopping',
  },
  {
    a: '/platform/providers/#connections',
    b: '/observability/health-metrics-traces/#health',
    about: 'connections in the readiness report',
  },
  {
    a: '/platform/providers/#providers',
    b: '/api/remote-client/#client',
    about: 'the HTTP client provider',
  },
  {
    a: '/platform/providers/#providers',
    b: '/api/http-server/#lists',
    about: 'the HTTP server provider',
  },
  {
    a: '/configuration/hub/#change',
    b: '/configuration/settings/#changes',
    about: 'settings changed from the hub',
  },
  {
    a: '/configuration/hub/#signatures',
    b: '/security/iam/#schemes',
    about: 'signed hub messages',
  },
  {
    a: '/configuration/config/#define',
    b: '/configuration/settings/#define',
    about: 'values from the environment, and tuning values while running',
  },
  {
    a: '/configuration/config/#sources',
    b: '/configuration/environment-keys/',
    about: 'every environment key',
  },
  {
    a: '/configuration/config/#sources',
    b: '/testing/test-kit/#app',
    about: 'the config of a test',
  },
  {
    a: '/configuration/config/#mistakes',
    b: '/documentation/editor/#env',
    about: 'missing keys shown in the editor',
  },
  {
    a: '/configuration/config/#secrets',
    b: '/security/personal-data/#log',
    about: 'secrets never logged',
  },
  {
    a: '/configuration/settings/#define',
    b: '/configuration/environment-keys/',
    about: 'every settings class',
  },
  { a: '/platform/handlers/#route', b: '/api/http-server/#lists', about: 'routes are handlers' },
  {
    a: '/platform/handlers/#time',
    b: '/api/remote-client/#contract',
    about: 'time limits of a route',
  },
  {
    a: '/api/http-server/#lists',
    b: '/api/server-and-remote/#one-contract',
    about: 'the controller of a contract',
  },
  {
    a: '/api/remote-client/#contract',
    b: '/api/server-and-remote/#one-contract',
    about: 'the client of a contract',
  },
  {
    a: '/api/http-server/#files',
    b: '/api/remote-client/#contract',
    about: 'a file sent by the typed client',
  },
  {
    a: '/testing/test-kit/#app',
    b: '/api/server-and-remote/#one-contract',
    about: 'a remote sent to the application’s own server',
  },
  {
    a: '/security/personal-data/#openapi',
    b: '/api/http-server/#versions',
    about: 'the OpenAPI document of the routes',
  },
  {
    a: '/platform/providers/#native',
    b: '/api/remote-client/#client',
    about: 'the HTTP client on the technology picked',
  },
  {
    a: '/platform/providers/#refused',
    b: '/platform/dependency-injection/#mistakes',
    about: 'mistakes stopped at the line that made them',
  },
  {
    a: '/platform/providers/#own-area',
    b: '/observability/logging/#own-writer',
    about: 'a log writer is a provider of an area',
  },
  {
    a: '/platform/providers/#own-connection',
    b: '/observability/health-metrics-traces/#health',
    about: 'the users of a connection in the readiness report',
  },
  {
    a: '/configuration/hub/#watched',
    b: '/errors/error-classes/#services',
    about: 'errors as they leave the service',
  },
  {
    a: '/configuration/hub/#transports',
    b: '/api/remote-client/#client',
    about: 'the HTTP transport of the hub',
  },
  {
    a: '/configuration/hub/#own-area',
    b: '/platform/providers/#own-area',
    about: 'an area of the hub and an area of providers',
  },
  {
    a: '/platform/lifecycle/#failed-start',
    b: '/platform/providers/#connections',
    about: 'a required connection that does not open fails the start',
  },
  {
    a: '/platform/lifecycle/#extensions',
    b: '/platform/decorator-utilities/#define',
    about: 'a decorator of your own, found at start',
  },
  {
    a: '/platform/lifecycle/#order',
    b: '/api/http-server/#lists',
    about: 'routes added before the server listens',
  },
  {
    a: '/domain/literals/#checks',
    b: '/errors/error-classes/#define',
    about: 'an error told apart by its class',
  },
  {
    a: '/domain/literals/#texts',
    b: '/errors/error-classes/#texts',
    about: 'texts in the language files',
  },
  {
    a: '/domain/literals/#enum',
    b: '/domain/types/#expressions',
    about: 'a type named by its FQN',
  },
  {
    a: '/api/server-and-remote/#versions',
    b: '/api/http-server/#versions',
    about: 'versions by media type',
  },
  {
    a: '/api/server-and-remote/#limits',
    b: '/platform/handlers/#time',
    about: 'the time limit of a handler',
  },
  {
    a: '/api/server-and-remote/#limits',
    b: '/api/remote-client/#errors',
    about: 'a call that times out',
  },
  {
    a: '/api/server-and-remote/#types-package',
    b: '/errors/error-classes/#services',
    about: 'errors known at both ends',
  },
  {
    a: '/api/remote-client/#retry',
    b: '/platform/providers/#network',
    about: 'what counts as a server that can not be reached',
  },
  {
    a: '/api/remote-client/#limits',
    b: '/security/iam/#jwt',
    about: 'the token never reaches another host',
  },
  {
    a: '/api/remote-client/#own-provider',
    b: '/platform/providers/#own-area',
    about: 'a provider of an area',
  },
  {
    a: '/api/http-server/#route-checks',
    b: '/security/iam/#permissions',
    about: '`@Public` and routes without security',
  },
  {
    a: '/api/http-server/#error-answers',
    b: '/errors/error-classes/#texts',
    about: 'the message in the caller’s language',
  },
  {
    a: '/api/http-server/#add-route',
    b: '/platform/lifecycle/#order',
    about: 'a route added before the server listens',
  },
  {
    a: '/configuration/settings/#audit',
    b: '/configuration/hub/#change',
    about: 'the config area of the hub declares the schema',
  },
  {
    a: '/configuration/settings/#remote',
    b: '/platform/lifecycle/#hooks',
    about: 'loaded at the bootstrap stage',
  },
  {
    a: '/configuration/settings/#in-a-service',
    b: '/platform/dependency-injection/#scopes',
    about: 'a service lives long; a setting is read where it is used',
  },
  {
    a: '/domain/dtos/#basics',
    b: '/api/http-server/#lists',
    about: 'a DTO as the input and output of a route',
  },
  {
    a: '/domain/dtos/#basics',
    b: '/domain/literals/#use',
    about: 'a literal as the type of a field',
  },
  {
    a: '/domain/dtos/#reflection',
    b: '/domain/types/#generics',
    about: 'the types of the fields',
  },
  {
    a: '/testing/test-kit/#calls',
    b: '/observability/logging/#masked',
    about: 'what a log line masks',
  },
  {
    a: '/testing/test-kit/#fake-server',
    b: '/api/remote-client/#third-party',
    about: 'a client of a third party',
  },
  {
    a: '/testing/test-kit/#shared-suites',
    b: '/api/remote-client/#own-provider',
    about: 'the shared tests of a provider',
  },
  {
    a: '/platform/decorator-utilities/#rules-of-use',
    b: '/platform/lifecycle/#hooks',
    about: 'checked at the lock stage',
  },
  {
    a: '/platform/decorator-utilities/#own-work',
    b: '/platform/handlers/#middleware',
    about: 'middleware are decorators that do work in a call',
  },
  {
    a: '/domain/types/#own-type',
    b: '/security/personal-data/#log',
    about: 'a type that masks its values',
  },
  {
    a: '/domain/types/#checks',
    b: '/documentation/editor/#context',
    about: 'unknown type names warned in the editor',
  },
  {
    a: '/observability/health-metrics-traces/#kubernetes',
    b: '/platform/lifecycle/#shutdown',
    about: 'probes and the shutdown in Kubernetes',
  },
  {
    a: '/observability/health-metrics-traces/#access',
    b: '/configuration/config/#secrets',
    about: 'the metrics token is a secret',
  },
  {
    a: '/documentation/editor/#contracts',
    b: '/api/server-and-remote/#one-contract',
    about: 'a controller and its contract',
  },
  {
    a: '/documentation/editor/#areas',
    b: '/errors/error-classes/#texts',
    about: 'the texts of errors',
  },
  {
    a: '/domain/stereotypes/#own-stereotype',
    b: '/platform/decorator-utilities/#own-work',
    about: 'a decorator that gives a role',
  },
  {
    a: '/domain/stereotypes/#manifest',
    b: '/errors/catalog/',
    about: 'a catalog built from the manifests',
  },
  {
    a: '/errors/error-classes/#groups',
    b: '/observability/logging/#ecs',
    about: 'the group in a log line',
  },
  {
    a: '/errors/error-classes/#multiple',
    b: '/domain/dtos/#basics',
    about: 'every problem of an input, collected',
  },
  {
    a: '/platform/handlers/#transport',
    b: '/platform/decorator-utilities/#rules-of-use',
    about: 'contexts a decorator takes part in',
  },
  {
    a: '/platform/handlers/#transport',
    b: '/api/http-server/#add-route',
    about: 'a route without a contract',
  },
  {
    a: '/configuration/config/#mounted-secrets',
    b: '/observability/health-metrics-traces/#kubernetes',
    about: 'what a pod is given in Kubernetes',
  },
  {
    a: '/data/document/#connect',
    b: '/data/sql/#connect',
    about: 'a data source set up in main.ts, the same on every driver',
  },
  {
    a: '/data/document/#transactions',
    b: '/data/sql/#transactions',
    about: 'all writes or none',
  },
  {
    a: '/data/document/#errors',
    b: '/data/sql/#errors',
    about: 'the errors of a database, by class',
  },
  {
    a: '/data/document/#errors',
    b: '/platform/providers/#connections',
    about: 'required and optional connections',
  },
  {
    a: '/data/document/#own-driver',
    b: '/testing/test-kit/#shared-suites',
    about: 'the shared suite every driver passes',
  },
  {
    a: '/data/document/#own-driver',
    b: '/data/sql/#own-driver',
    about: 'a driver of your own',
  },
  {
    a: '/data/sql/#connect',
    b: '/platform/dependency-injection/#keys',
    about: 'a connection injected by name',
  },
  {
    a: '/data/sql/#named',
    b: '/configuration/config/#copies',
    about: 'a copy of the driver’s config per name',
  },
  {
    a: '/data/sql/#transactions',
    b: '/errors/error-classes/#define',
    about: 'an error of the work rolls it back',
  },
  {
    a: '/data/sql/#errors',
    b: '/errors/error-classes/#wrap',
    about: 'an error of a library, wrapped',
  },
  {
    a: '/data/sql/#operations',
    b: '/platform/providers/#connections',
    about: 'required and optional connections',
  },
  {
    a: '/data/sql/#operations',
    b: '/observability/health-metrics-traces/#package-parts',
    about: 'checks and metrics of a package',
  },
  {
    a: '/data/sql/#own-driver',
    b: '/testing/test-kit/#shared-suites',
    about: 'the shared suite of a data source',
  },
  {
    a: '/errors/developer-errors/#reading',
    b: '/errors/error-classes/#developer',
    about: 'developer errors among the errors',
  },
  {
    a: '/errors/developer-errors/#warnings',
    b: '/observability/logging/#warnings',
    about: 'warnings in the log',
  },
  {
    a: '/errors/developer-errors/#warnings',
    b: '/configuration/overrider/#replace',
    about: 'an overrider that changes nothing',
  },
  {
    a: '/errors/developer-errors/#answered',
    b: '/api/http-server/#error-answers',
    about: 'the answer of a 5xx',
  },
  {
    a: '/errors/developer-errors/#late',
    b: '/platform/lazy-loading/#unit',
    about: 'code loaded after the start',
  },
  {
    a: '/errors/developer-errors/#late',
    b: '/platform/decorator-utilities/#rules-of-use',
    about: 'checks of the start',
  },
  {
    a: '/errors/developer-errors/#todo',
    b: '/configuration/config/#define',
    about: '`IS_LOCAL` of the common keys',
  },
  {
    a: '/errors/developer-errors/#own',
    b: '/documentation/editor/#own-entry',
    about: 'guiding developers in the editor too',
  },
  {
    a: '/observability/log-manager/',
    b: '/observability/logging/#levels',
    about: 'levels set from a central application',
  },
  {
    a: '/observability/log-manager/',
    b: '/configuration/hub/#watched',
    about: 'errors watched from one place',
  },
  {
    a: '/observability/log-manager/',
    b: '/configuration/hub/#change',
    about: 'the logger area of the hub',
  },
  {
    a: '/observability/logging/#correlation',
    b: '/platform/carrying-values/#out',
    about: 'what an outgoing call carries',
  },
  {
    a: '/observability/logging/#correlation',
    b: '/api/server-and-remote/#one-contract',
    about: 'one contract at both ends',
  },
  {
    a: '/rules/class-rules/#presets',
    b: '/domain/rules/#validator',
    about: 'the validators and pipes a preset bundles',
  },
  { a: '/rules/class-rules/#crud', b: '/api/http-server/#lists', about: 'the routes a rule adds' },
  {
    a: '/rules/class-rules/#child-controller',
    b: '/api/server-and-remote/#one-contract',
    about: 'routes under a contract',
  },
  {
    a: '/rules/class-rules/#stacking',
    b: '/platform/decorator-utilities/#clear',
    about: 'what a class inherits',
  },
  {
    a: '/rules/class-rules/#package',
    b: '/errors/developer-errors/#own',
    about: 'a wrong use, refused with its fix',
  },
];

/** One end of a relation, split: `/observability/logging/#ecs` -> page and section. */
export interface RelationEnd {
  readonly page: string;
  /** The section the line goes at the end of; none for a page without sections. */
  readonly section: string | undefined;
}

/** A line of "See also": where it goes and why. */
export interface RelatedLink {
  /** The other end, with its section: `/observability/health-metrics-traces/#traces`. */
  readonly href: string;
  readonly page: string;
  readonly section: string | undefined;
  readonly about: string;
}

/** Reads the relations, both ways, and checks them against the pages and the links in them. */
class RelatedTool {
  /** Splits an end of a relation. */
  endOf(end: string): RelationEnd {
    const [page = end, section] = end.split('#');
    return { page, section: section === '' ? undefined : section };
  }

  /**
   * The lines of "See also" at the end of one section of a page, or at the end of a page without
   * sections (`section` left out), in the order of the relations.
   */
  of(page: string, section?: string): readonly RelatedLink[] {
    return RELATIONS.flatMap((r) => {
      const [here, there] = this._isAt(r.a, page, section)
        ? [r.a, r.b]
        : this._isAt(r.b, page, section)
          ? [r.b, r.a]
          : [undefined, undefined];
      if (here === undefined || there === undefined) return [];
      return [{ href: there, ...this.endOf(there), about: r.about }];
    });
  }

  /** Whether two pages are related, in any of their sections, either way. */
  has(a: string, b: string): boolean {
    return RELATIONS.some((r) => {
      const [x, y] = [this.endOf(r.a).page, this.endOf(r.b).page];
      return (x === a && y === b) || (x === b && y === a);
    });
  }

  /**
   * Checks the relations against the pages: every end names a known page; a page with sections is
   * named with one of them (`#id`), and the section exists; no relation is written twice; and every
   * link of a page to another page in its text has a relation.
   * @param sources The source of each page by its address, the data files it imports included.
   * @param sectioned The section ids of each page that has sections.
   * @throws {TypeError} naming every problem.
   */
  check(
    sources: Readonly<Record<string, string>>,
    sectioned: Readonly<Record<string, readonly string[]>>,
  ): void {
    const problems: string[] = [];
    const seen = new Set<string>();
    for (const r of RELATIONS) {
      const key = [r.a, r.b].sort().join(' ');
      if (r.a === r.b || seen.has(key)) problems.push(`${r.a} and ${r.b} twice`);
      seen.add(key);
      for (const end of [r.a, r.b]) {
        const { page, section } = this.endOf(end);
        const ids = sectioned[page];
        if (RELATED_PAGES[page] === undefined) problems.push(`unknown page ${page}`);
        else if (ids !== undefined && section === undefined)
          problems.push(`${end}: name its section (#id)`);
        else if (ids !== undefined && section !== undefined && !ids.includes(section))
          problems.push(`${end}: no such section`);
        else if (ids === undefined && section !== undefined)
          problems.push(`${end}: the page has no sections`);
      }
    }
    for (const [page, text] of Object.entries(sources)) {
      for (const match of text.matchAll(/["'(`](\/[a-z][a-z0-9-]*\/(?:[a-z0-9-]+\/)*)/g)) {
        const target = match[1] ?? '';
        if (target === page || RELATED_PAGES[target] === undefined) continue;
        if (!this.has(page, target))
          problems.push(`a link ${page} -> ${target} without a relation`);
      }
    }
    if (problems.length > 0) {
      throw new TypeError(`src/data/related.ts: ${[...new Set(problems)].join('; ')}`);
    }
  }

  private _isAt(end: string, page: string, section: string | undefined): boolean {
    const at = this.endOf(end);
    return at.page === page && at.section === section;
  }
}

/** The relations of the pages: `relatedTool.of(page, section)`. */
export const relatedTool = new RelatedTool();
