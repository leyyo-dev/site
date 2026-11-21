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
  '/platform/reading-headers/': 'Reading headers',
  '/platform/cookies-sessions-limits/': 'Cookies, sessions and limits',
  '/platform/security/': 'Security',
  '/platform/behind-a-gateway/': 'Behind a gateway',
  '/platform/dependency-injection/': 'Dependency injection',
  '/platform/decorator-utilities/': 'Decorator utilities',
  '/platform/lazy-loading/': 'Lazy loading',
  '/platform/errors/': 'Errors',
  '/platform/developer-errors/': 'Developer errors and warnings',
  '/platform/dtos/': 'DTOs',
  '/platform/types/': 'Types',
  '/platform/literals/': 'Literals',
  '/platform/logging/': 'Logging',
  '/platform/handlers/': 'Handlers and middleware',
  '/platform/lifecycle/': 'Lifecycle and shutdown',
  '/platform/providers/': 'Providers and connections',
  '/platform/hub/': 'The hub',
  '/platform/observability/': 'Health, metrics and traces',
  '/platform/stereotypes/': 'Stereotypes and FQNs',
  '/platform/editor/': 'Editor support',
  '/platform/testing/': 'Testing',
  '/platform/rules/': 'Rules',
  '/platform/overrider/': 'Overrider',
  '/platform/config/': 'Config',
  '/platform/settings/': 'Settings',
  '/personal-data/': 'Personal data',
  '/http/server/': 'HTTP server',
  '/http/remote/': 'Remote client',
  '/http/together/': 'Server and remote together',
  '/catalog/errors/': 'Error catalog',
  '/catalog/env/': 'Environment keys',
  '/catalog/literals/': 'Literal catalog',
  '/stereotypes/validator/': 'Validators',
  '/stereotypes/pipe/': 'Pipes',
  '/data/sql/': 'SQL',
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
    b: '/platform/reading-headers/#caller',
    about: 'headers that fill context fields',
  },
  {
    a: '/platform/call-context/#follows',
    b: '/platform/logging/#lines',
    about: 'every log line carries its call',
  },
  {
    a: '/platform/call-context/#follows',
    b: '/platform/observability/#traces',
    about: 'the trace of a call',
  },
  {
    a: '/platform/call-context/#fields',
    b: '/platform/handlers/#middleware',
    about: 'enrichers that write into the context',
  },
  {
    a: '/platform/call-context/#rules',
    b: '/personal-data/#context',
    about: 'context fields marked as personal data',
  },
  {
    a: '/platform/carrying-values/#out',
    b: '/http/remote/#client',
    about: 'propagated fields in `baggage` of outgoing requests',
  },
  {
    a: '/platform/carrying-values/#back',
    b: '/platform/logging/#lines',
    about: 'the correlation id on every line',
  },
  {
    a: '/platform/carrying-values/#messages',
    b: '/personal-data/#events',
    about: 'what a message carries',
  },
  {
    a: '/platform/reading-headers/#caller',
    b: '/platform/carrying-values/#caller',
    about: 'values read from headers and passed on',
  },
  {
    a: '/platform/reading-headers/#caller',
    b: '/platform/cookies-sessions-limits/#cookie',
    about: 'the caller middleware',
  },
  {
    a: '/platform/reading-headers/#ip',
    b: '/platform/behind-a-gateway/',
    about: 'addresses and headers forwarded by a gateway',
  },
  {
    a: '/platform/reading-headers/#own',
    b: '/platform/handlers/#middleware',
    about: 'middleware in the pipeline of a call',
  },
  {
    a: '/platform/reading-headers/#query',
    b: '/catalog/env/',
    about: 'the keys of the header middleware',
  },
  {
    a: '/platform/cookies-sessions-limits/#csrf',
    b: '/platform/security/#schemes',
    about: 'CSRF and origins beside authentication',
  },
  {
    a: '/platform/cookies-sessions-limits/#limit',
    b: '/catalog/env/',
    about: 'the keys of the caller middleware',
  },
  {
    a: '/platform/security/#jwt',
    b: '/platform/handlers/#middleware',
    about: 'checks are middleware',
  },
  {
    a: '/platform/security/#fields',
    b: '/personal-data/#response',
    about: 'fields only some may see',
  },
  {
    a: '/platform/security/#fields',
    b: '/platform/dtos/#views',
    about: 'a view of a DTO per caller',
  },
  {
    a: '/platform/behind-a-gateway/',
    b: '/http/server/#lists',
    about: 'the server behind a gateway',
  },
  {
    a: '/platform/dependency-injection/#keys',
    b: '/platform/overrider/#replace',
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
    b: '/platform/testing/#app',
    about: 'providers replaced in a test',
  },
  {
    a: '/platform/dependency-injection/#mistakes',
    b: '/platform/lifecycle/#hooks',
    about: 'what is checked at the start',
  },
  {
    a: '/platform/decorator-utilities/#define',
    b: '/platform/stereotypes/#roles',
    about: 'decorators that give a class its role',
  },
  {
    a: '/platform/decorator-utilities/#define',
    b: '/platform/rules/#validator',
    about: 'decorators of fields',
  },
  {
    a: '/platform/stereotypes/#fqn',
    b: '/platform/editor/#fqn',
    about: 'FQNs checked in the editor',
  },
  {
    a: '/platform/stereotypes/#roles',
    b: '/stereotypes/validator/',
    about: 'the validator stereotype',
  },
  { a: '/platform/stereotypes/#roles', b: '/stereotypes/pipe/', about: 'the pipe stereotype' },
  { a: '/platform/dtos/#views', b: '/platform/types/#generics', about: 'the types of DTO fields' },
  { a: '/platform/dtos/#extra', b: '/platform/rules/#class', about: 'rules of a whole object' },
  {
    a: '/platform/dtos/#views',
    b: '/http/server/#lists',
    about: 'the input and output of a route',
  },
  { a: '/platform/rules/#validator', b: '/stereotypes/validator/', about: 'every validator' },
  { a: '/platform/rules/#pipe', b: '/stereotypes/pipe/', about: 'every pipe' },
  {
    a: '/platform/rules/#format',
    b: '/platform/types/#expressions',
    about: 'a format is a type of its own',
  },
  { a: '/platform/types/#unions', b: '/platform/literals/#use', about: 'literals used as types' },
  {
    a: '/platform/literals/#define',
    b: '/catalog/literals/',
    about: 'every literal of the platform',
  },
  {
    a: '/platform/literals/#define',
    b: '/platform/editor/#context',
    about: 'literals named in context schemas',
  },
  {
    a: '/platform/errors/#define',
    b: '/catalog/errors/',
    about: 'every error class of the platform',
  },
  {
    a: '/platform/errors/#developer',
    b: '/platform/logging/#warnings',
    about: 'developer errors and warnings',
  },
  {
    a: '/platform/errors/#services',
    b: '/http/remote/#errors',
    about: 'errors that come back as their class',
  },
  {
    a: '/platform/errors/#services',
    b: '/http/together/#one-contract',
    about: 'one error class at both ends',
  },
  {
    a: '/platform/errors/#define',
    b: '/platform/testing/#app',
    about: 'failures checked by their class',
  },
  {
    a: '/platform/errors/#wrap',
    b: '/platform/providers/#network',
    about: 'network errors of a driver',
  },
  {
    a: '/platform/errors/#texts',
    b: '/personal-data/#errors',
    about: 'what an error answer leaves out',
  },
  { a: '/catalog/errors/', b: '/personal-data/#errors', about: 'what an error sends masked' },
  { a: '/platform/logging/#masked', b: '/personal-data/#log', about: 'what a log line masks' },
  {
    a: '/platform/logging/#writers',
    b: '/platform/providers/#providers',
    about: 'log writers and schemas are providers',
  },
  {
    a: '/platform/logging/#ecs',
    b: '/platform/observability/#traces',
    about: 'trace ids on log lines',
  },
  { a: '/platform/logging/#levels', b: '/platform/hub/#change', about: 'levels set over the air' },
  { a: '/platform/logging/#writers', b: '/catalog/env/', about: 'the `LOG_*` variables' },
  {
    a: '/platform/lifecycle/#tasks',
    b: '/platform/providers/#connections',
    about: 'connections opened at start, closed at stop',
  },
  {
    a: '/platform/lifecycle/#failures',
    b: '/platform/observability/#health',
    about: 'readiness while starting and stopping',
  },
  {
    a: '/platform/providers/#connections',
    b: '/platform/observability/#health',
    about: 'connections in the readiness report',
  },
  {
    a: '/platform/providers/#providers',
    b: '/http/remote/#client',
    about: 'the HTTP client provider',
  },
  {
    a: '/platform/providers/#providers',
    b: '/http/server/#lists',
    about: 'the HTTP server provider',
  },
  {
    a: '/platform/hub/#change',
    b: '/platform/settings/#changes',
    about: 'settings changed from the hub',
  },
  {
    a: '/platform/hub/#signatures',
    b: '/platform/security/#schemes',
    about: 'signed hub messages',
  },
  {
    a: '/platform/config/#define',
    b: '/platform/settings/#define',
    about: 'values from the environment, and tuning values while running',
  },
  { a: '/platform/config/#sources', b: '/catalog/env/', about: 'every environment key' },
  { a: '/platform/config/#sources', b: '/platform/testing/#app', about: 'the config of a test' },
  {
    a: '/platform/config/#mistakes',
    b: '/platform/editor/#env',
    about: 'missing keys shown in the editor',
  },
  { a: '/platform/config/#secrets', b: '/personal-data/#log', about: 'secrets never logged' },
  { a: '/platform/settings/#define', b: '/catalog/env/', about: 'every settings class' },
  { a: '/platform/handlers/#route', b: '/http/server/#lists', about: 'routes are handlers' },
  { a: '/platform/handlers/#time', b: '/http/remote/#contract', about: 'time limits of a route' },
  {
    a: '/http/server/#lists',
    b: '/http/together/#one-contract',
    about: 'the controller of a contract',
  },
  {
    a: '/http/remote/#contract',
    b: '/http/together/#one-contract',
    about: 'the client of a contract',
  },
  {
    a: '/http/server/#files',
    b: '/http/remote/#contract',
    about: 'a file sent by the typed client',
  },
  {
    a: '/platform/testing/#app',
    b: '/http/together/#one-contract',
    about: 'a remote sent to the application’s own server',
  },
  {
    a: '/personal-data/#openapi',
    b: '/http/server/#versions',
    about: 'the OpenAPI document of the routes',
  },
  {
    a: '/platform/providers/#native',
    b: '/http/remote/#client',
    about: 'the HTTP client on the technology picked',
  },
  {
    a: '/platform/providers/#refused',
    b: '/platform/dependency-injection/#mistakes',
    about: 'mistakes stopped at the line that made them',
  },
  {
    a: '/platform/providers/#own-area',
    b: '/platform/logging/#own-writer',
    about: 'a log writer is a provider of an area',
  },
  {
    a: '/platform/providers/#own-connection',
    b: '/platform/observability/#health',
    about: 'the users of a connection in the readiness report',
  },
  {
    a: '/platform/hub/#watched',
    b: '/platform/errors/#services',
    about: 'errors as they leave the service',
  },
  {
    a: '/platform/hub/#transports',
    b: '/http/remote/#client',
    about: 'the HTTP transport of the hub',
  },
  {
    a: '/platform/hub/#own-area',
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
    b: '/http/server/#lists',
    about: 'routes added before the server listens',
  },
  {
    a: '/platform/literals/#checks',
    b: '/platform/errors/#define',
    about: 'an error told apart by its class',
  },
  {
    a: '/platform/literals/#texts',
    b: '/platform/errors/#texts',
    about: 'texts in the language files',
  },
  {
    a: '/platform/literals/#enum',
    b: '/platform/types/#expressions',
    about: 'a type named by its FQN',
  },
  { a: '/http/together/#versions', b: '/http/server/#versions', about: 'versions by media type' },
  {
    a: '/http/together/#limits',
    b: '/platform/handlers/#time',
    about: 'the time limit of a handler',
  },
  { a: '/http/together/#limits', b: '/http/remote/#errors', about: 'a call that times out' },
  {
    a: '/http/together/#types-package',
    b: '/platform/errors/#services',
    about: 'errors known at both ends',
  },
  {
    a: '/http/remote/#retry',
    b: '/platform/providers/#network',
    about: 'what counts as a server that can not be reached',
  },
  {
    a: '/http/remote/#limits',
    b: '/platform/security/#jwt',
    about: 'the token never reaches another host',
  },
  {
    a: '/http/remote/#own-provider',
    b: '/platform/providers/#own-area',
    about: 'a provider of an area',
  },
  {
    a: '/http/server/#route-checks',
    b: '/platform/security/#permissions',
    about: '`@Public` and routes without security',
  },
  {
    a: '/http/server/#error-answers',
    b: '/platform/errors/#texts',
    about: 'the message in the caller’s language',
  },
  {
    a: '/http/server/#add-route',
    b: '/platform/lifecycle/#order',
    about: 'a route added before the server listens',
  },
  {
    a: '/platform/settings/#audit',
    b: '/platform/hub/#change',
    about: 'the config area of the hub declares the schema',
  },
  {
    a: '/platform/settings/#remote',
    b: '/platform/lifecycle/#hooks',
    about: 'loaded at the bootstrap stage',
  },
  {
    a: '/platform/settings/#in-a-service',
    b: '/platform/dependency-injection/#scopes',
    about: 'a service lives long; a setting is read where it is used',
  },
  {
    a: '/platform/dtos/#basics',
    b: '/http/server/#lists',
    about: 'a DTO as the input and output of a route',
  },
  {
    a: '/platform/dtos/#basics',
    b: '/platform/literals/#use',
    about: 'a literal as the type of a field',
  },
  {
    a: '/platform/dtos/#reflection',
    b: '/platform/types/#generics',
    about: 'the types of the fields',
  },
  { a: '/platform/testing/#calls', b: '/platform/logging/#masked', about: 'what a log line masks' },
  {
    a: '/platform/testing/#fake-server',
    b: '/http/remote/#third-party',
    about: 'a client of a third party',
  },
  {
    a: '/platform/testing/#shared-suites',
    b: '/http/remote/#own-provider',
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
    a: '/platform/types/#own-type',
    b: '/personal-data/#log',
    about: 'a type that masks its values',
  },
  {
    a: '/platform/types/#checks',
    b: '/platform/editor/#context',
    about: 'unknown type names warned in the editor',
  },
  {
    a: '/platform/observability/#kubernetes',
    b: '/platform/lifecycle/#shutdown',
    about: 'probes and the shutdown in Kubernetes',
  },
  {
    a: '/platform/observability/#access',
    b: '/platform/config/#secrets',
    about: 'the metrics token is a secret',
  },
  {
    a: '/platform/editor/#contracts',
    b: '/http/together/#one-contract',
    about: 'a controller and its contract',
  },
  { a: '/platform/editor/#areas', b: '/platform/errors/#texts', about: 'the texts of errors' },
  {
    a: '/platform/stereotypes/#own-stereotype',
    b: '/platform/decorator-utilities/#own-work',
    about: 'a decorator that gives a role',
  },
  {
    a: '/platform/stereotypes/#manifest',
    b: '/catalog/errors/',
    about: 'a catalog built from the manifests',
  },
  { a: '/platform/errors/#groups', b: '/platform/logging/#ecs', about: 'the group in a log line' },
  {
    a: '/platform/errors/#multiple',
    b: '/platform/dtos/#basics',
    about: 'every problem of an input, collected',
  },
  {
    a: '/platform/handlers/#transport',
    b: '/platform/decorator-utilities/#rules-of-use',
    about: 'contexts a decorator takes part in',
  },
  {
    a: '/platform/handlers/#transport',
    b: '/http/server/#add-route',
    about: 'a route without a contract',
  },
  {
    a: '/platform/config/#mounted-secrets',
    b: '/platform/observability/#kubernetes',
    about: 'what a pod is given in Kubernetes',
  },
  {
    a: '/data/sql/#connect',
    b: '/platform/dependency-injection/#keys',
    about: 'a connection injected by name',
  },
  {
    a: '/data/sql/#named',
    b: '/platform/config/#copies',
    about: 'a copy of the driver’s config per name',
  },
  {
    a: '/data/sql/#transactions',
    b: '/platform/errors/#define',
    about: 'an error of the work rolls it back',
  },
  { a: '/data/sql/#errors', b: '/platform/errors/#wrap', about: 'an error of a library, wrapped' },
  {
    a: '/data/sql/#operations',
    b: '/platform/providers/#connections',
    about: 'required and optional connections',
  },
  {
    a: '/data/sql/#operations',
    b: '/platform/observability/#package-parts',
    about: 'checks and metrics of a package',
  },
  {
    a: '/data/sql/#own-driver',
    b: '/platform/testing/#shared-suites',
    about: 'the shared suite of a data source',
  },
  {
    a: '/platform/developer-errors/#reading',
    b: '/platform/errors/#developer',
    about: 'developer errors among the errors',
  },
  {
    a: '/platform/developer-errors/#warnings',
    b: '/platform/logging/#warnings',
    about: 'warnings in the log',
  },
  {
    a: '/platform/developer-errors/#warnings',
    b: '/platform/overrider/#replace',
    about: 'an overrider that changes nothing',
  },
  {
    a: '/platform/developer-errors/#answered',
    b: '/http/server/#error-answers',
    about: 'the answer of a 5xx',
  },
  {
    a: '/platform/developer-errors/#late',
    b: '/platform/lazy-loading/#unit',
    about: 'code loaded after the start',
  },
  {
    a: '/platform/developer-errors/#late',
    b: '/platform/decorator-utilities/#rules-of-use',
    about: 'checks of the start',
  },
  {
    a: '/platform/developer-errors/#todo',
    b: '/platform/config/#define',
    about: '`IS_LOCAL` of the common keys',
  },
  {
    a: '/platform/developer-errors/#own',
    b: '/platform/editor/#own-entry',
    about: 'guiding developers in the editor too',
  },
];

/** One end of a relation, split: `/platform/logging/#ecs` -> page and section. */
export interface RelationEnd {
  readonly page: string;
  /** The section the line goes at the end of; none for a page without sections. */
  readonly section: string | undefined;
}

/** A line of "See also": where it goes and why. */
export interface RelatedLink {
  /** The other end, with its section: `/platform/observability/#traces`. */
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
      for (const match of text.matchAll(
        /["'(`](\/(?:platform|http|catalog|stereotypes|personal-data)[a-z0-9/-]*\/)/g,
      )) {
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
