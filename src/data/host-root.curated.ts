/**
 * The host-root files page (`/host-root-files/`): `@leyyo/app-web` answers the files a host is
 * asked for at its root (`/favicon.ico`, `/robots.txt`, `/llms.txt`, `/llms-full.txt`,
 * `/.well-known/security.txt`, `/.well-known/api-catalog`). Each example's code is shown as it is
 * written here and run as it is by `npm run examples:generate host-root` (`commands/examples.cjs`),
 * each in a process of its own, on `MemoryHttpProvider` below the context path `orders-api`, as the
 * tests app-t169 and app-t170 of leyyo/app-mono do; its outputs go into
 * `host-root.generated.json`. The small application each one starts (its container and lifecycle,
 * the config) is hidden (`// hide`).
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

const SOURCE = 'app-mono workspaces/web/README.md; use case app-u171';

/** The hidden start of every example: a server below `orders-api` with the WebHost. */
const START = (values: string): string => `// hide-start
config.load({ sources: [testTool.source(${values})] });
const memory = MemoryHttpProvider.create().http({ contextPath: 'orders-api' }).attach();
const container = new Container({ classes: [WebHost, HttpServerHost] });
const lifecycle = new Lifecycle({ container, registry: new Registry() });
// hide-end`;

const IMPORTS = `import { Container, config, Lifecycle, Registry } from '@leyyo/core'; // hide
import { testTool } from '@leyyo/core/testing'; // hide
import { HttpServerHost, MemoryHttpProvider } from '@leyyo/server';
import { WebHost } from '@leyyo/app-web';`;

/** Two providers of the `api-doc` area in place of leyyo/doc-mono: one served, one not. */
const DOCS = `// hide-start
abstract class DocProvider extends Provider<undefined> {
  readonly area = 'api-doc';
}
class FakeOpenApi extends DocProvider {
  readonly native = undefined;
  readonly title = 'orders';
  readonly version = '1.4.0';
  readonly mediaType = 'application/json';
  constructor(name: string, readonly path: string) {
    super('openapi', name);
  }
  document(): Readonly<Record<string, unknown>> {
    return { openapi: '3.1.1', info: { title: this.title, version: this.version } };
  }
}
provider.defineArea({ area: 'api-doc', base: DocProvider, multiple: true });
provider.$leyyo.attach(new FakeOpenApi('openapi', '/infra/openapi.json'));
provider.$leyyo.attach(new FakeOpenApi('internal', '/infra/internal.json'));
// leyyo/doc-mono adds the GET route of a document it serves; the internal one is only built
httpServer.addRoute({ method: 'GET', path: '/orders-api/infra/openapi.json', handle: () => Promise.resolve({ status: 200, headers: {}, body: {} }) });
// hide-end`;

export const HOST_ROOT_SECTIONS: readonly PiiSink[] = [
  {
    id: 'why',
    level: 'build',
    label: 'Why: the files a host is asked for at its root',
    summary:
      'Browsers, crawlers, security researchers and language-model tools ask every host for a few files at its root: `/favicon.ico`, `/robots.txt`, `/llms.txt`, `/.well-known/security.txt`, `/.well-known/api-catalog`. A service without them answers a 404 and writes a line of noise in its logs for each. `@leyyo/app-web` answers them with sensible defaults (an API is not indexed, no security contact is invented) and names only what the service really shows: its name, text and version, and the API documents the server serves. A file of the application in `src/assets/web/` wins over the default, so a hand-written `llms.txt` or a signed `security.txt` ships as it is. The paths are fixed by their standards (RFC 9309, RFC 9116, RFC 9727 with RFC 9264, RFC 8615, llms.txt), so they sit at the root of the host, outside the context path.',
    examples: [
      {
        id: 'host-root-robots',
        title: 'The crawler asks for robots.txt, twice',
        intro:
          'The orders service runs below `orders-api`. A crawler asks the host for `/robots.txt`, then asks again with the tag it got; under the context path there is no such file.',
        source: SOURCE,
        kind: 'run',
        logs: false,
        code: `${IMPORTS}

// src/main.ts: WebHost in the container, next to HttpServerHost
${START('{}')}
await lifecycle.start();

const robots = await memory.inject({ method: 'GET', path: '/robots.txt' });
out('robots', { status: robots.status, contentType: robots.contentType, cacheControl: robots.headers['Cache-Control'], body: robots.body });

// the same crawler, with the tag of its copy
const again = await memory.inject({ method: 'GET', path: '/robots.txt', headers: { 'If-None-Match': String(robots.headers['ETag']) } });
out('again', { status: again.status, body: again.body });

// the standards fix the path: not below the context path
const below = await memory.inject({ method: 'GET', path: '/orders-api/robots.txt' });
out('below.status', below.status);
await lifecycle.stop(); // hide`,
      },
    ],
    nest: 'No such package: each file is a route or a static folder of your own, and a crawler’s request for one is a 404 in the logs until someone writes it.',
  },
  {
    id: 'setup',
    level: 'build',
    label: 'Setup: `WebHost` next to `HttpServerHost`',
    summary:
      'Install `@leyyo/app-web` and put `WebHost` into the container next to `HttpServerHost` (and the hosts of the API documents, if any). `WebHost` adds the routes when the application gets ready (`@OnReady`), after the bootstrap hooks attached the HTTP server and before `HttpServerHost` mounts the controllers and listens; without an HTTP server it does nothing. The routes run none of the application’s middleware, so they need no authentication. The package registers itself with `packageGuard`, so a second copy of it in one process fails at import.',
    examples: [
      {
        id: 'host-root-setup',
        title: 'Two lines in the service',
        intro: 'The orders service adds the package and its host; nothing else is set.',
        source: SOURCE,
        kind: 'code',
        result:
          'the six paths answer at the root of the host (four of them by default: `/favicon.ico`, `/robots.txt`, `/llms.txt`, `/.well-known/api-catalog`); `security.txt` and `llms-full.txt` stay 404 until their settings turn them on.',
        code: `// npm install @leyyo/app-web
// src/main.ts
import { HttpServerHost } from '@leyyo/server';
import { WebHost } from '@leyyo/app-web';

// in the container of the application: HttpServerHost, WebHost (and OpenApiHost, AsyncApiHost)`,
      },
    ],
    nest: 'A `ServeStaticModule` and a controller per file, written by hand; nothing knows which API documents are served.',
  },
  {
    id: 'files',
    level: 'build',
    label: 'The six files',
    summary:
      'All six sit at the root of the host, outside the context path: `/robots.txt`, never `/orders-api/robots.txt` (a 404). `/favicon.ico` (`image/x-icon`) is Leyyo’s icon. `/robots.txt` (`text/plain; charset=utf-8`) is `User-agent: *` and `Disallow: /`: an API is not indexed. `/llms.txt` (`text/markdown; charset=utf-8`) is a Markdown summary for language models: `# <name>` (the package name without its scope, else the package name, else `service`), `> <text>` (`TITLE` of `CommonConfig`, else the package description), `Version: <version>`, and `## API documents` with one line per document the server serves, `- [openapi](/orders-api/infra/openapi.json): orders 1.4.0`. `/llms-full.txt`, only with `WEB_LLMS_FULL=true`, adds one section per document with the document itself as JSON. `/.well-known/security.txt`, only with `WEB_SECURITY_CONTACT`, has one `Contact:` line per contact, `Expires:` and, with `WEB_SECURITY_POLICY`, `Policy:`. `/.well-known/api-catalog` (`application/linkset+json; profile="https://www.rfc-editor.org/info/rfc9727"`) is a linkset whose first entry names the API (`item`: the context path, `/` without one) and whose second names the served documents (`service-desc`, each with its media type); its answer, `HEAD` included, carries `Link: </.well-known/api-catalog>; rel="api-catalog"`. The links are root-relative paths of this host, so the files never depend on a `Host` header a client can forge.',
    examples: [
      {
        id: 'host-root-api-catalog',
        title: 'A client finds the API from the host alone',
        intro:
          'A partner’s integration tool knows only the host. It reads `/.well-known/api-catalog`, finds the API below `orders-api` and its OpenAPI document, and follows the `Link` header of the answer.',
        source: SOURCE,
        kind: 'run',
        logs: false,
        code: `import { httpServer } from '@leyyo/server';
import { Provider, provider } from '@leyyo/core'; // hide
${IMPORTS}

// src/main.ts
${START('{}')}
${DOCS}
await lifecycle.start();

const catalog = await memory.inject({ method: 'GET', path: '/.well-known/api-catalog' });
out('contentType', catalog.contentType);
out('link', catalog.headers['Link']);
out('linkset', JSON.parse(String(catalog.body)));
await lifecycle.stop(); // hide`,
      },
    ],
    nest: 'Nothing built in: an API catalog, a linkset and its media type are written by hand.',
  },
  {
    id: 'documents',
    level: 'build',
    label: 'The API documents named: only those served',
    summary:
      'A document is named only when the HTTP server really serves it: a provider of the `api-doc` area (leyyo/doc-mono: OpenAPI, AsyncAPI) whose path is a `GET` route of the server. A document that is only built, or not served in this environment (`API_DOC_IS_SERVED` of `@leyyo/doc`, by default only on a developer machine or in `development`), is left out, so these files tell no more than the server shows. Without leyyo/doc-mono, `llms.txt` has no document section and the API catalog only its first entry. `llms.txt`, `llms-full.txt` and the API catalog name the documents served at their first read.',
    examples: [
      {
        id: 'host-root-llms',
        title: 'llms.txt names the public document, not the internal one',
        intro:
          'The orders service builds two OpenAPI documents: the public one, served, and an internal one that is only built. A language-model tool reads `/llms.txt`; the two providers stand for leyyo/doc-mono’s (hidden).',
        source: SOURCE,
        kind: 'run',
        logs: false,
        code: `import { httpServer } from '@leyyo/server';
import { Provider, provider } from '@leyyo/core'; // hide
${IMPORTS}

// src/main.ts
${START("{ TITLE: 'Orders of the shop' }")}
${DOCS}
await lifecycle.start();

const llms = await memory.inject({ method: 'GET', path: '/llms.txt' });
out('contentType', llms.contentType);
out('documents', String(llms.body).split('\\n').filter((line) => line.startsWith('- [')));
out('names the internal one', String(llms.body).includes('internal'));
await lifecycle.stop(); // hide`,
      },
    ],
    nest: 'Swagger’s document is served or not by a flag of your own; nothing ties another file to it.',
  },
  {
    id: 'own-files',
    level: 'build',
    label: 'Your own files in `src/assets/web/`',
    summary:
      'A file of the application with the same path below `src/assets/web/` (copied to `dist/assets/web/` by the build) wins over the default: `favicon.ico`, `robots.txt`, `llms.txt`, `llms-full.txt`, `.well-known/security.txt`, `.well-known/api-catalog`. It is served as it is, with the media type of its path, and even when the default is off: a `security.txt` without `WEB_SECURITY_CONTACT`, an `llms-full.txt` without `WEB_LLMS_FULL`. That is how a signed `security.txt` (RFC 9116 allows an OpenPGP signature) or a hand-written `llms.txt` ships. Only these six paths are served; another file there (a `sitemap.xml`) is not, since the files of a web application (`manifest.webmanifest`, `sitemap.xml`, `/.well-known/change-password`) belong to that application. The files are read through the asset source of `@leyyo/core` (`packageAssets.source`): the disk on Node.js, the bundled files on an edge runtime.',
    examples: [
      {
        id: 'host-root-own-robots',
        title: 'The public catalog service wants to be indexed',
        intro:
          'Unlike the orders API, the catalog service publishes pages that search engines should find. It ships its own `robots.txt`; the asset folder is a temporary one here (hidden).',
        source: SOURCE,
        kind: 'run',
        logs: false,
        code: `import { packageAssets } from '@leyyo/core'; // hide
import { webFiles } from '@leyyo/app-web';
${IMPORTS}

// hide-start
const fs = await import('node:fs');
const os = await import('node:os');
const path = await import('node:path');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'leyyo-site-web-'));
packageAssets.useAppDir(path.join(root, 'assets'));
fs.mkdirSync(path.join(root, 'assets', 'web'), { recursive: true });
// hide-end
// src/assets/web/robots.txt
fs.writeFileSync(path.join(root, 'assets', 'web', 'robots.txt'), 'User-agent: *\\nAllow: /\\n'); // hide

// src/main.ts
${START('{}')}
await lifecycle.start();

const robots = await memory.inject({ method: 'GET', path: '/robots.txt' });
out('body', new TextDecoder().decode(robots.body as Uint8Array));
out('origin', webFiles.read('/robots.txt')?.origin);
await lifecycle.stop(); // hide
fs.rmSync(root, { recursive: true, force: true }); // hide`,
      },
    ],
    nest: 'A static folder serves whatever is in it; the defaults and the rule of which file wins are your own.',
  },
  {
    id: 'caching',
    level: 'build',
    label: 'Caching: `ETag`, 304 and `HEAD`',
    summary:
      'Every answer is public and cached: `Cache-Control: public, max-age=<WEB_MAX_AGE_SECONDS>` (300 by default) and a strong `ETag`, the length and an FNV-1a hash of the body (`"1a-9f3c0b12"`). A request whose `If-None-Match` names the tag (compared weakly, as RFC 9110 does for `GET`, so `W/"..."` matches) or is `*` gets `304` without a body. `HEAD` is answered by the same routes, without the body. A path without a file (`security.txt` without a contact) is a `404` with `Cache-Control: no-store`, so a CDN never keeps the absence. The first example above shows the 304.',
    examples: [],
    nest: 'Express’s static middleware gives a weak ETag from the file’s size and time; routes of your own give none.',
  },
  {
    id: 'settings',
    level: 'build',
    principles: ['12f-3'],
    label: 'Settings: the `WEB_*` keys',
    summary:
      'The keys are the fields of `WebConfig` (`leyyo.web.WebConfig`, prefix `WEB`), listed in the table below; `TITLE` of the core gives the text of `llms.txt`. A contact is a `mailto:`, `https:` or `tel:` URI, comma-separated; a bare e-mail address gets `mailto:`. `Expires` is the start of today (UTC) plus `WEB_SECURITY_EXPIRES_DAYS`, so the file and its tag change once a day; RFC 9116 asks for less than a year.',
    examples: [
      {
        id: 'host-root-security',
        title: 'A researcher finds where to report',
        intro:
          'A researcher found a hole in the orders API and looks for whom to tell. The service sets its contacts and its disclosure policy; the default `security.txt` turns on with them.',
        source: SOURCE,
        kind: 'run',
        logs: false,
        code: `${IMPORTS}

// .env of the service (hidden: given to the config)
${START("{ WEB_SECURITY_CONTACT: 'security@example.com, https://example.com/report', WEB_SECURITY_POLICY: 'https://example.com/policy' }")}
await lifecycle.start();

const security = await memory.inject({ method: 'GET', path: '/.well-known/security.txt' });
const lines = String(security.body).trimEnd().split('\\n');
out('status', security.status);
out('lines', lines.map((line) => (line.startsWith('Expires: ') ? 'Expires: <today + 180 days>' : line)));
await lifecycle.stop(); // hide`,
      },
      {
        id: 'host-root-llms-full',
        title: 'The full llms.txt, with the document in it',
        intro:
          'An internal assistant should read the whole API at once. With `WEB_LLMS_FULL=true` the service serves `/llms-full.txt`: `llms.txt` with each served document after it.',
        source: SOURCE,
        kind: 'run',
        logs: false,
        code: `import { httpServer } from '@leyyo/server';
import { Provider, provider } from '@leyyo/core'; // hide
${IMPORTS}

// .env: WEB_LLMS_FULL=true
${START("{ WEB_LLMS_FULL: 'true' }")}
${DOCS}
await lifecycle.start();

const full = await memory.inject({ method: 'GET', path: '/llms-full.txt' });
const text = String(full.body);
out('status', full.status);
out('sections', text.split('\\n').filter((line) => line.startsWith('## ')));
out('has the document', text.includes('"openapi": "3.1.1"'));
await lifecycle.stop(); // hide`,
      },
    ],
    nest: 'Values read with `ConfigService` in each controller of your own.',
  },
  {
    id: 'tests',
    level: 'build',
    label: '`webFiles` in tests',
    summary:
      '`webFiles` gives the files themselves, for a test or a handler of the application’s own: `paths()` the paths that have a file, `read(path)` a `WebFile` (`path`, `contentType`, `body` as text or bytes, `etag`, `origin`: `app` or `default`), `undefined` for none. `$testReset()` forgets what was read; `testResets.$testRun()` of `@leyyo/core` resets it too.',
    examples: [
      {
        id: 'host-root-web-files',
        title: 'A test that the service ships its own robots.txt',
        intro:
          'The catalog service must stay indexable; a test checks that its own file, not the default, is the one served.',
        source: SOURCE,
        kind: 'code',
        result:
          "`webFiles.paths()` lists `/favicon.ico`, `/robots.txt`, `/llms.txt` and `/.well-known/api-catalog` by default; `read('/robots.txt')` gives `origin: 'app'` once `src/assets/web/robots.txt` exists.",
        code: `// test/web.test.ts
import { afterEach, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { testResets } from '@leyyo/core';
import { webFiles } from '@leyyo/app-web';

afterEach(async () => {
  await testResets.$testRun(); // resets webFiles too
});

test('[catalog-t3] the service ships its own robots.txt', () => {
  assert.equal(webFiles.read('/robots.txt')?.origin, 'app');
});`,
      },
    ],
    nest: 'A supertest call per file against the whole application.',
  },
  {
    id: 'edge-cases',
    level: 'scale',
    label: 'Edge cases',
    summary:
      'A file is read once, at its first request, and kept until the process ends; a file of `src/assets/web/` changed after that is served at the next start. The default `security.txt` is the exception: it is made on every request, since its `Expires` moves. Which paths are served is decided when the application gets ready: a file added to `src/assets/web/` later is not mounted until the next start. An application file that is gone at its first request falls back to the default; where there is none (`security.txt` without a contact, `llms-full.txt` without `WEB_LLMS_FULL`) the answer is a `404` with `Cache-Control: no-store`. With an empty context path, a controller route at one of these paths loses to the file: it is the developer warning `leyyo.server.route.duplicate` of `@leyyo/server` and is not added.',
    examples: [],
    nest: 'Whatever the static folder and the routes do in the order they were added.',
  },
  {
    id: 'production',
    level: 'scale',
    label: 'Behind a gateway, and in production',
    summary:
      'The files count only where the service is the root of its own host. Behind the path of a gateway (`https://gateway/orders-api/robots.txt`) a crawler never reads them; the root of the gateway answers for its own host (the behind-a-gateway page). `robots.txt` keeps every crawler out by default; ship `src/assets/web/robots.txt` for a service that should be indexed. Set `WEB_SECURITY_CONTACT` (and `WEB_SECURITY_POLICY`) so researchers find the right address: no contact, no `security.txt`. The API documents are off in production by default, so `llms.txt` and the API catalog name none there unless `API_DOC_IS_SERVED=true`. The answers can sit behind a CDN: they are public, have a `max-age` and an `ETag`.',
    examples: [],
    nest: 'The same questions, answered per service by hand.',
  },
  {
    id: 'nestjs',
    level: 'build',
    label: 'Against NestJS',
    summary:
      'NestJS has no package for these files. A service adds `@nestjs/serve-static` for a folder or a controller per file, writes `robots.txt` and `security.txt` by hand, and keeps a list of its API documents in sync with what Swagger serves; a crawler’s request for a missing file is a 404 in the logs until then. With `@leyyo/app-web` one host answers the six files with defaults that name only what the server serves, and a file of the application wins over each.',
    examples: [],
    nest: '`ServeStaticModule.forRoot({ rootPath })` and a controller per generated file.',
  },
  {
    id: 'standards',
    level: 'scale',
    label: 'Standards',
    summary:
      'RFC 9309 (Robots Exclusion Protocol) for `robots.txt`; RFC 9116 for `security.txt` (`Contact`, `Expires`, `Policy`, an optional OpenPGP signature); RFC 9727 (the API catalog) with RFC 9264 (linkset) for `/.well-known/api-catalog`; RFC 8615 for the `/.well-known/` prefix; llms.txt (llmstxt.org) for `llms.txt` and `llms-full.txt`; RFC 9110 for the entity tags and `If-None-Match` (a weak comparison for `GET`). They are listed on the standards page with the rest the code follows.',
    examples: [],
    nest: 'Each followed, or not, by the code of each service.',
  },
];

/** The six files. */
export const HOST_ROOT_FILES: readonly { path: string; standard: string; fallback: string }[] = [
  { path: '`/favicon.ico`', standard: '', fallback: 'Leyyo’s icon' },
  { path: '`/robots.txt`', standard: 'RFC 9309', fallback: '`User-agent: *` and `Disallow: /`' },
  {
    path: '`/llms.txt`',
    standard: 'llmstxt.org',
    fallback: 'the service’s name, text and version, and the API documents served',
  },
  {
    path: '`/llms-full.txt`',
    standard: 'llmstxt.org',
    fallback: 'with `WEB_LLMS_FULL=true`: the same with the documents’ text',
  },
  {
    path: '`/.well-known/security.txt`',
    standard: 'RFC 9116',
    fallback: 'with `WEB_SECURITY_CONTACT`: `Contact`, `Expires`, the optional `Policy`',
  },
  {
    path: '`/.well-known/api-catalog`',
    standard: 'RFC 9727 (RFC 9264)',
    fallback: 'a linkset: the API and its served documents',
  },
];

/** The settings of `WebConfig`. */
export const HOST_ROOT_SETTINGS: readonly { key: string; fallback: string; meaning: string }[] = [
  {
    key: '`WEB_MAX_AGE_SECONDS`',
    fallback: '`300`',
    meaning: '`max-age` of every answer, in seconds',
  },
  {
    key: '`WEB_SECURITY_CONTACT`',
    fallback: '',
    meaning:
      'where security problems are reported: `mailto:`, `https:` or `tel:` URIs, comma-separated; a bare e-mail address gets `mailto:`',
  },
  {
    key: '`WEB_SECURITY_POLICY`',
    fallback: '',
    meaning: 'the page of the disclosure policy, `Policy` of security.txt',
  },
  {
    key: '`WEB_SECURITY_EXPIRES_DAYS`',
    fallback: '`180`',
    meaning: 'how many days after today `Expires` lies; RFC 9116 asks for less than a year',
  },
  { key: '`WEB_LLMS_FULL`', fallback: '`false`', meaning: 'serves `/llms-full.txt` too' },
];
