/**
 * The templates page (`/templates/`): the template area of leyyo/template-mono, its Mustache
 * engine and the custom sources. The examples write their templates and texts into a folder of
 * their own and make it the application's assets (`packageAssets.useAppDir`), as `dist/assets`
 * is in a service; they run one process each (`npm run examples:generate templates`, `isolate`),
 * and their outputs go into `templates.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

const FS = `import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';`;

/** Writes the files of the application's assets and makes the folder its assets. */
const ASSETS = `function assetsWith(files: Record<string, string>): void {
  const dir = mkdtempSync(join(tmpdir(), 'velo-')); // dist/assets of the service
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), text);
  }
  packageAssets.useAppDir(dir);
}`;

/** Prints the class and the params of a failure. */
const FAILURE = `const failure = async (what: string, call: () => unknown) => {
  try {
    await call();
    out(what, 'done');
  } catch (e) {
    const { hint: _hint, fix: _fix, folders: _folders, ...params } = (e as { params?: Record<string, unknown> }).params ?? {};
    out(what, { error: (e as Error).name, message: (e as Error).message, params });
  }
};`;

export const TEMPLATES_SECTIONS: readonly PiiSink[] = [
  {
    id: 'engine',
    principles: ['convention-over-configuration'],
    level: 'beginner',
    label: 'An engine and its templates',
    summary:
      "The template area is a provider area: an engine is attached once in `main.ts`, `TemplateMustache.create().attach()`, and `provider.get(TemplateProvider)` gives it anywhere (`provider.get(TemplateProvider, name)` with several). A template is a file of the assets, `src/assets/templates/<name>.mustache`, copied to `dist/assets` by the build and found by its name without the extension (`rental-receipt`, `emails/welcome`): the application’s files over the packages’, so an application replaces a template of a package by writing one of the same name. `render(name, data)` gives the text; `renderSync` gives it at once, for a caller that cannot wait (an error filter); `renderText(source, data)` renders a template given as text, from a database say, and its partials (`{{> bike-line}}`) are files like any template. Every engine escapes values as HTML by default (`{{value}}`; `{{{value}}}` writes one as it is); `.template({ escape: 'none' })` is for texts that are not HTML, the plain body of an e-mail or a generated file. The area holds several engines, each named after its technology unless `.named(...)` gives another name.",
    examples: [
      {
        id: 'templates-engine',
        title: 'A rental receipt, as HTML and as plain text',
        intro: 'Two engines: the default one escapes HTML, `plain` writes the values as they are.',
        kind: 'run',
        logs: false,
        code: `${FS}
import { packageAssets, provider } from '@leyyo/core';
import { TemplateProvider } from '@leyyo/template';
import { TemplateMustache } from '@leyyo/template-mustache';

${ASSETS}

assetsWith({
  'templates/rental-receipt.mustache': '<h1>Rental {{rental.id}}</h1>\\n{{> bike-line}}\\n<p>{{rental.note}}</p>',
  'templates/bike-line.mustache': '<p>{{rental.bike}}, {{rental.hours}} hours</p>',
  'templates/emails/rental-ready.mustache': 'Hi {{name}}, bike {{bike}} is ready.',
});

// main.ts
TemplateMustache.create().attach();
TemplateMustache.named('plain').template({ escape: 'none' }).attach();

const html = provider.get(TemplateProvider); // the first one: mustache
const plain = provider.get(TemplateProvider, 'plain');
const rental = { id: 'r-1001', bike: 'b-17', hours: 3, note: 'Helmet <size M> & lock' };
out('render', await html.render('rental-receipt', { rental }));
out('renderSync gives the same', html.renderSync('rental-receipt', { rental }) === (await html.render('rental-receipt', { rental })));
out('an e-mail body, escaped as HTML', await html.render('emails/rental-ready', { name: 'Zofia & Ali', bike: 'b-21' }));
out('the same, with escape: none', await plain.render('emails/rental-ready', { name: 'Zofia & Ali', bike: 'b-21' }));
out('renderText', await html.renderText('Hi {{name}}: {{{badge}}}', { name: '<Emma>', badge: '<b>gold</b>' }));
out('the engines', provider.list().filter((p) => p instanceof TemplateProvider).map((p) => {
  const e = p as TemplateProvider;
  return { name: e.name, tech: e.tech, escape: e.escape, extension: e.extension, isCached: e.isCached, maxCached: e.maxCached };
}));`,
      },
    ],
    nest: "MVC through an Express view engine (`app.setBaseViewsDir`, `@Render('index')`) for pages; an e-mail body rendered by hand with the engine of each team, its folder and escaping set per project.",
  },
  {
    id: 'helpers',
    principles: ['single-source'],
    level: 'beginner',
    label: 'Texts, dates and money in the caller’s language',
    summary:
      'A template reads only its data and the helpers of Leyyo, which every engine gives in its own syntax (Mustache: sections). `{{#t}}root:key{{/t}}` is a text of the language files (`texts` of `@leyyo/common-i18n`) in the caller’s language, the key itself when there is none; its `{{name}}` placeholders are filled once from the data where it stands and the whole text is escaped once: a text is plain text, never rendered as a template. `{{#date}}`, `{{#number}}` and `{{#money}}{{total}} {{currency}}{{/money}}` format in the call’s locale (`callLanguage.locale`: the full tag a locale package set, `pt-BR`, else the language); the currency comes with the data, never from the language. `{{#ago}}` says how long ago, from the moment of rendering, so a text read later (an e-mail) takes `date`. `{{#config}}Section:field{{/config}}` writes a config value by the section’s FQN, never a `@Secret()` field; `{{#context}}` writes `correlationId`, `language`, `locale` or a context field declared with `render: true` (the CSRF token of `@leyyo/caller-csrf` is one); `{{#app}}` writes `name`, `serviceName`, `version`, `description` of the package.json and the values of `templateHelpers.setApp(...)`; `{{#user}}name{{/user}}` writes the caller’s own name from the claims of the call (`name`, then `preferred_username`; others with `templateHelpers.setUserNameClaims([...])`), nothing for an anonymous call. The names of the helpers are taken in the view, so the data never names a root key so.',
    examples: [
      {
        id: 'templates-helpers',
        title: 'One receipt in English and in Turkish',
        intro: 'The same template and data in two calls; only the language of the call differs.',
        kind: 'run',
        logs: false,
        code: `${FS}
import { asl, callLanguage, packageAssets } from '@leyyo/core';
import { texts } from '@leyyo/common-i18n';
import { templateHelpers } from '@leyyo/template';
import { TemplateMustache } from '@leyyo/template-mustache';

${ASSETS}

assetsWith({
  'i18n/en.json': JSON.stringify({ 'velo.rentals.Receipt': { title: 'Receipt of {{rental.id}}', distance: 'Distance' } }),
  'i18n/tr.json': JSON.stringify({ 'velo.rentals.Receipt': { title: '{{rental.id}} fişi', distance: 'Mesafe' } }),
  'templates/receipt.mustache': [
    '<h1>{{#t}}velo.rentals.Receipt:title{{/t}}</h1>',
    '<p>{{#date}}{{rental.endedAt}}{{/date}}</p>',
    '<p>{{#t}}velo.rentals.Receipt:distance{{/t}}: {{#number}}{{rental.km}}{{/number}} km</p>',
    '<p>{{#money}}{{rental.total}} {{rental.currency}}{{/money}}</p>',
    '<p>{{#t}}velo.rentals.Receipt:not-written{{/t}}</p>',
    '<small>{{#context}}locale{{/context}} · {{#app}}environment{{/app}}</small>',
  ].join('\\n'),
});
texts.load();
templateHelpers.setApp({ environment: 'staging' }); // once at startup
const engine = TemplateMustache.create().attach();

const rental = { id: 'r-1001', endedAt: '2026-11-24T16:30:00Z', km: 12345.6, total: 1240.5, currency: 'TRY' };
for (const language of ['en', 'tr']) {
  out(language, await asl.run('http', () => {
    callLanguage.set(language); // a transport sets it from Accept-Language
    return engine.render('receipt', { rental });
  }));
}`,
      },
    ],
    nest: 'Helpers registered per engine by each team (`hbs.registerHelper`), the language from nestjs-i18n if at all, dates and money formatted in the controller before the view gets them.',
  },
  {
    id: 'data-map',
    principles: ['fail-fast'],
    level: 'beginner',
    label: 'Template data checked when the code compiles',
    summary:
      'The application writes the data of each template by its name in `TemplateDataMap`, next to the templates; `render` and `renderSync` then require that type for that name, so a renamed field of a DTO is a compile error, not an empty line in a customer’s e-mail. A name not written in the map takes any `TemplateData` (an object), or none, so the map grows template by template.',
    examples: [
      {
        id: 'templates-data-map',
        title: 'The data of a template, by its name',
        intro: 'A declaration merged into `@leyyo/template`.',
        kind: 'code',
        code: `import type { RentalView } from './rental.dto';

declare module '@leyyo/template' {
  interface TemplateDataMap {
    'rental-receipt': { rental: RentalView };
    'emails/rental-ready': { name: string; bike: string };
  }
}

await engine.render('rental-receipt', { rental });          // checked
await engine.render('emails/rental-ready', { name: 'Zofia' }); // does not compile: bike is missing
await engine.render('shop-banner', { anything: true });       // not in the map: any data`,
        result: 'A wrong or missing field of a mapped template stops the build, not a customer.',
      },
    ],
    nest: "`res.render('order', data)` takes any object; the view engine finds a missing field at runtime, if ever.",
  },
  {
    id: 'safety',
    principles: ['secure-by-default'],
    level: 'expert',
    label: 'Templates that cannot run code',
    summary:
      'Templates are edited by people who are not developers, and some come from a database (`renderText`), so a template reaches only its data and the helpers. The engines of the area are logic-less: there is no engine whose templates run JavaScript (EJS, Eta). The Mustache engine reads data only: a name or a segment of a dotted name that is `constructor`, `prototype` or starts with `__` is empty. A partial is a kebab-case name of the templates folder, never `..`, an absolute path or a backslash; a refused or missing one fails the rendering with `TemplateRenderError` (`partial` names it; a refused name is never read), never renders empty. A template name follows the same rule (`leyyo.template.invalid-name`), so a render never leaves the folder. The engine parses with a `Mustache.Writer` of its own, never the global one of `mustache`, whose cache keeps every text it ever parsed.',
    examples: [
      {
        id: 'templates-safety',
        title: 'A template from the database that reaches too far',
        intro: 'Each line asks for what a template must not get.',
        kind: 'run',
        logs: false,
        code: `import { TemplateMustache } from '@leyyo/template-mustache';

${FAILURE}

const engine = TemplateMustache.create().attach();
const order = { id: 'o-1001' };
out('the machinery of objects is empty', await engine.renderText('[{{order.id}}] [{{order.constructor}}] [{{order.__proto__}}] [{{#order}}{{constructor.name}}{{/order}}]', { order }));
await failure('a partial outside the folder', () => engine.renderText('{{> ../../etc/passwd}}'));
await failure('a partial nobody wrote', () => engine.renderText('<footer>{{> shop-footer}}</footer>'));
await failure('a template name that is no name', () => engine.render('../secrets'));`,
      },
    ],
    nest: 'Any Express view engine, EJS and Eta among them, whose templates run any JavaScript; partial names and the global cache of the `mustache` library are the team’s own concern.',
  },
  {
    id: 'caches',
    principles: ['timeouts'],
    level: 'expert',
    label: 'Caches with a limit',
    summary:
      'An engine keeps what it read, so a template is compiled and a partial read once: `isCached` (`true` by default) keeps the compiled templates and the texts of the partials until `clear()`; without it a template is compiled for every render, and a partial is still read only once per render, however often it stands there (`{{#items}}{{> row}}{{/items}}`). Every cache has a limit, `maxCached` (`TEMPLATE_MAX_CACHED`, 1000 by default): the compiled templates, the partials and the texts the engine’s library parsed, `renderText` included, whose texts may come from a database. Past it the least recently used entry is evicted; the first eviction of a cache is a warning with the engine, the cache and the limit, each one a debug line; the key is never logged, since it may be the whole text of a template. `clear()` forgets them all, so the next render reads the files again. `.template({ extension })` changes the file extension (`.mustache` by default); a wrong option stops the setup (`leyyo.template.invalid-options`).',
    examples: [
      {
        id: 'templates-caches',
        title: 'Messages from a database, with a small limit',
        intro:
          'A limit of two parsed texts; the third text evicts the first, and the warning comes once.',
        kind: 'run',
        code: `import { TEMPLATE_MAX_CACHED } from '@leyyo/template';
import { TemplateMustache } from '@leyyo/template-mustache';

out('the default limit', TEMPLATE_MAX_CACHED);
const engine = TemplateMustache.named('messages').template({ maxCached: 2 }).attach();
const rows = ['Bike {{bike}} is ready', 'Bike {{bike}} is late', 'Bike {{bike}} is back', 'Bike {{bike}} is lost'];
for (const row of rows) await engine.renderText(row, { bike: 'b-17' });
out('rendered', rows.length);`,
      },
    ],
    nest: 'The global writer of `mustache` and the caches of most view engines keep every text they ever parsed.',
  },
  {
    id: 'errors',
    principles: ['fail-fast'],
    level: 'expert',
    label: 'Errors',
    summary:
      'A mistake of the template or the code is a `DeveloperError` with a key, thrown where it shows: a name that is not kebab-case segments (`leyyo.template.invalid-name`), a template nobody wrote (`leyyo.template.not-found`, with the folders searched), a template the engine cannot read, an unclosed section (`leyyo.template.invalid-template`, when it is first rendered), and the helpers’ own: a money without a currency code (`leyyo.template.invalid-currency`), a config reference that names no field (`leyyo.template.invalid-config`) or a secret one (`leyyo.template.secret-config`), a context field not marked `render` (`leyyo.template.invalid-context`), an `app` or `user` field that does not exist (`leyyo.template.invalid-app`, `leyyo.template.invalid-user`). A template that compiled but cannot be rendered with its data (a helper failed, a partial refused or missing) is `TemplateRenderError` (500), with `engine` and `template`, and `partial` when a partial failed; its message never holds the data. `render` and `renderText` reject with them; `renderSync` throws.',
    examples: [
      {
        id: 'templates-errors',
        title: 'Four mistakes, four keys',
        intro:
          'The params tell which template and engine; the hint, the fix and the folders searched are left out here.',
        kind: 'run',
        logs: false,
        code: `import { TemplateMustache } from '@leyyo/template-mustache';

${FAILURE}

const engine = TemplateMustache.create().attach();
await failure('a name in capitals', () => engine.render('RentalReceipt'));
await failure('a template nobody wrote', () => engine.renderSync('rental-receipt'));
await failure('an unclosed section', () => engine.renderText('{{#rental}}{{id}}'));
await failure('money without a currency', () => engine.renderText('{{#money}}{{total}}{{/money}}', { total: 12 }));`,
      },
    ],
    nest: 'The errors of the view engine reach the caller as they are; a missing view or a failed helper is a 500 without a name.',
  },
  {
    id: 'sources',
    principles: ['separation-of-concerns'],
    level: 'expert',
    label: 'Values of the application’s own objects',
    summary:
      "`@leyyo/template-sources` adds the `source` helper to every engine when it is imported (an application that has no such values never installs it): `templateSources.register(key, source)` at startup, and a template reads `{{#source}}key:field{{/source}}` (the memory engine `{{source key:field}}`). A source is an object, whose own properties and the getters of its class it answers (never `constructor`, `__proto__` or what every object has), or a function of the field. It runs while the template renders, in the call’s context, so a service that reads the current tenant from the call answers for that tenant; it answers at once, a promise is refused (`leyyo.template.invalid-source`). A field it lacks is an empty text, objects and lists are JSON, and the output is escaped like any value. A key is kebab-case and never the name of a helper; it is registered once (`leyyo.template.duplicate-source`) and only before a template has rendered (`leyyo.template.late-source`); a key nothing registered is `leyyo.template.unknown-source`. `templateSources.keys` lists them, `read('key:field')` reads one outside a template, `$testReset()` forgets them in tests.",
    examples: [
      {
        id: 'templates-sources',
        title: 'The shop and the tenant in every page',
        intro:
          'An object and a function, registered at startup; then a key that is not there, and one registered too late.',
        kind: 'run',
        logs: false,
        code: `import { TemplateMustache } from '@leyyo/template-mustache';
import { templateSources } from '@leyyo/template-sources';

${FAILURE}

// main.ts, before the first render
templateSources.register('shop', { name: 'Velo Kadıköy', phone: '+90 216 555 0100' });
const tenants: Record<string, Record<string, unknown>> = { 'velo-istanbul': { name: 'Velo İstanbul', theme: { color: '#0a7f5a' } } };
templateSources.register('tenant', (field) => tenants['velo-istanbul']?.[field]); // a service reading the call's tenant

const engine = TemplateMustache.create().attach();
out('rendered', await engine.renderText('<h1>{{#source}}tenant:name{{/source}}</h1> {{#source}}shop:name{{/source}}, {{#source}}shop:phone{{/source}} [{{#source}}shop:email{{/source}}] {{#source}}tenant:theme{{/source}}'));
out('keys', templateSources.keys);
await failure('a key nobody registered', () => engine.renderText('{{#source}}brand:logo{{/source}}'));
await failure('a source after the first render', () => templateSources.register('brand', { logo: 'velo.svg' }));`,
      },
    ],
    nest: 'Each controller adds the tenant to its view data, or a middleware writes it into `res.locals`.',
  },
  {
    id: 'testing',
    level: 'expert',
    label: 'Tests: the memory engine',
    summary:
      '`TemplateMemory` of `@leyyo/template/testing` is an engine for tests: templates given in code (`.templates({ name: text })`, over the files of the assets), a small syntax (`{{path}}` escaped, `{{{path}}}` as it is, `{{t root:key}}`, `{{config Section:field}}`, `{{context name}}`, `{{app field}}`, `{{user name}}`, `{{name argument}}` for an added helper) and the same escaping as Mustache, so it writes the same text. It keeps every render in `rendered` (`template`, `data`, `text`), so a test checks the data a page or an e-mail got. It has no sections, loops or partials (`leyyo.template.invalid-template`); a template that needs them is tested with its real engine. `templateHelpers.$testReset()` forgets the values of `setApp` and the name claims and takes extensions again; the added helpers stay.',
    examples: [
      {
        id: 'templates-testing',
        title: 'What the e-mail of a ready bike got',
        intro: 'The code under test renders by name; the test reads `rendered`.',
        kind: 'run',
        logs: false,
        code: `import { provider } from '@leyyo/core';
import { TemplateProvider } from '@leyyo/template';
import { TemplateMemory } from '@leyyo/template/testing';

${FAILURE}

const memory = TemplateMemory.create()
  .templates({ 'emails/rental-ready': 'Hi {{name}}, bike {{bike}} waits at {{shop.name}} & co.' })
  .attach();

// the code under test
await provider.get(TemplateProvider).render('emails/rental-ready', { name: 'Zofia', bike: 'b-21', shop: { name: 'Kadıköy' } });

out('rendered', memory.rendered);
await failure('a section', () => memory.renderText('{{#items}}{{id}}{{/items}}'));`,
      },
    ],
    nest: 'The view engine mocked, or the rendered HTML compared as a whole; the data a view got is not kept.',
  },
  {
    id: 'preview',
    level: 'expert',
    label: 'Previewing a template from the command line',
    summary:
      '`leyyo template preview <name> [--data <file.json>] [--lang <code>] [--engine <tech>] [--out <file>]` renders a template of the project from `src/assets` (else `dist/assets`), with the engine package the project has and the texts of the project and its packages, in the language given; nothing of the application starts and no build is needed. With one engine package (`@leyyo/template-*`) in the project it is used; with several, `--engine` names one (`leyyo.template.cli.which-engine`); with none it fails (`leyyo.template.cli.no-engine`). The text goes to standard output, or to `--out`. `templateCli` of `@leyyo/template` is the entry the leyyo CLI runs in the project (`request`, `engineOf`, `run`, `flag`).',
    examples: [
      {
        id: 'templates-preview',
        title: 'A receipt in Turkish, with sample data',
        intro: 'In the folder of the service.',
        kind: 'code',
        code: `leyyo template preview rental-receipt --data samples/rental.json --lang tr --out receipt.html
leyyo template preview emails/rental-ready --data samples/ready.json --engine mustache`,
        result:
          'The first writes `receipt.html`, the second prints the text; a wrong action or a missing name is `leyyo.template.cli.invalid-args`.',
      },
    ],
    nest: 'The service is started and the e-mail triggered, or a script renders the view by hand.',
  },
  {
    id: 'extend',
    principles: ['solid-o'],
    level: 'guru',
    label: 'A helper of your own',
    summary:
      'A package adds a helper with `templateHelpers.extend(name, (argument) => text)`, once when it loads; every engine gives it like the built-in ones (Mustache `{{#name}}argument{{/name}}`, the memory engine `{{name argument}}`): the values inside the section reach it as they are, and the engine escapes what it answers. The name is kebab-case or camelCase (`leyyo.template.invalid-helper`), never a built-in name (`templateHelpers.names`) nor one already added (`leyyo.template.duplicate-helper`), and no helper comes after a template has rendered (`leyyo.template.late-helper`; `templateHelpers.hasRendered` tells). `extras` holds the added helpers, which an engine reads when it renders; `MUSTACHE_HELPER_NAMES` of `@leyyo/template-mustache` are the names the built-in helpers take in a Mustache view. A helper that writes a value uses `templateHelpers.write(value)`: strings as they are, numbers and booleans as text, objects as JSON, nothing for `null` and `undefined`, so every helper writes values alike. `templateHelpers.t(root, key, params)`, `date`, `ago`, `number` and `money` are there for code too.',
    examples: [
      {
        id: 'templates-extend',
        title: 'The initials of a rider',
        intro: 'Added at startup; then two names it may not take.',
        kind: 'run',
        logs: false,
        code: `import { templateHelpers } from '@leyyo/template';
import { MUSTACHE_HELPER_NAMES, TemplateMustache } from '@leyyo/template-mustache';

${FAILURE}

templateHelpers.extend('initials', (name) => name.split(/\\s+/).map((w) => w.charAt(0).toUpperCase()).join(''));
out('the built-in names', templateHelpers.names);
out('in a Mustache view', MUSTACHE_HELPER_NAMES);
out('written alike', [templateHelpers.write('b-17'), templateHelpers.write(3), templateHelpers.write({ id: 'b-17' }), templateHelpers.write(null)]);

const engine = TemplateMustache.create().attach();
out('rendered', await engine.renderText('<span title="{{name}}">{{#initials}}{{name}}{{/initials}}</span>', { name: 'zofia nowak' }));
out('hasRendered', templateHelpers.hasRendered);
await failure('a built-in name', () => templateHelpers.extend('date', (v) => v));
await failure('after the first render', () => templateHelpers.extend('stars', (v) => '*'.repeat(Number(v))));`,
      },
    ],
    nest: '`hbs.registerHelper` per engine, the escaping of the answer left to each helper.',
  },
  {
    id: 'own-engine',
    principles: ['solid-o', 'solid-l'],
    level: 'guru',
    label: 'An engine of your own',
    summary:
      "An engine extends `TemplateProvider<N>` (`N` the library on `native`) and gives `compile(source, name)`: a `CompiledTemplate`, a function of the data and the helpers to a text, every engine rendering synchronously. The base does the rest: finding the files in layers (`sourceOf(name)`), the name checks, the caches and their limit, `render`, `renderSync`, `renderText` and the errors. The engine escapes through `escapeValue(text)` (the escaping of Mustache: `&`, `<`, `>`, quotes, `/`, `` ` ``, `=`, or nothing with `escape: 'none'`), reads partials only through `partialOf(name)`, and keeps what its library parses in `createCache(name)` (a `TemplateCacheStore` with the limit), clearing it in `clear()`. Its setup extends `TemplateSetup`, which brings `.template(options)`; `TemplateSetupOptions` holds what the setup collects. The CLI finds an engine package’s class as the export that extends `TemplateProvider` and has `create()` (`TemplateEngineClass`).",
    examples: [
      {
        id: 'templates-own-engine',
        title: 'The shape of an engine',
        intro: '`TemplateMustache` of `@leyyo/template-mustache` is a complete one to read.',
        kind: 'code',
        code: `import { type ProviderFactory } from '@leyyo/core';
import { TemplateProvider, TemplateSetup, type CompiledTemplate, type TemplateSetupOptions } from '@leyyo/template';
import Acme from 'acme-templates';

export class TemplateAcmeSetup extends TemplateSetup<TemplateAcme> {}

export class TemplateAcme extends TemplateProvider<typeof Acme> {
  readonly native = Acme;

  static create(name?: string): TemplateAcmeSetup {
    const factory: ProviderFactory<TemplateAcme, TemplateSetupOptions> = (o, n) => new TemplateAcme(n, o);
    return new TemplateAcmeSetup(name, factory);
  }

  protected constructor(name: string | undefined, options: Readonly<TemplateSetupOptions>) {
    super('acme', name, options.template, '.acme');
  }

  protected compile(source: string, name: string): CompiledTemplate {
    const parsed = Acme.parse(source); // throw DeveloperError 'leyyo.template.invalid-template' when it fails
    return (data, helpers) =>
      parsed.render(data, {
        escape: (value: unknown) => this.escapeValue(String(value)),
        partial: (partial: string) => this.partialOf(partial),
        helpers: { t: (ref: string) => helpers.text(ref), date: (v: unknown) => helpers.date(v) /* ... */ },
      });
  }
}`,
        result:
          "`TemplateAcme.create().attach()` joins the template area next to Mustache; `provider.get(TemplateProvider, 'acme')` gives it.",
      },
    ],
    nest: 'A view engine registered with Express (`app.engine(...)`), its helpers, caches and escaping its own.',
  },
];

/** The packages of template-mono, by what they add. */
export const TEMPLATES_PACKAGES = [
  {
    pkg: '@leyyo/template',
    what: 'the area: `TemplateProvider`, `TemplateSetup`, the helpers (`templateHelpers`), `TemplateDataMap`, `TemplateRenderError`, `templateCli`',
  },
  {
    pkg: '@leyyo/template/testing',
    what: '`TemplateMemory`, an engine in memory that keeps what it rendered',
  },
  {
    pkg: '@leyyo/template-mustache',
    what: '`TemplateMustache`, the engine on `mustache` (re-exported as `Mustache`); files `*.mustache`',
  },
  {
    pkg: '@leyyo/template-sources',
    what: '`templateSources` and the `source` helper: values of the application’s own objects',
  },
] as const;

/** The helpers of every engine, as Mustache writes them. */
export const TEMPLATES_HELPERS = [
  {
    helper: '{{#t}}root:key{{/t}}',
    writes:
      'a text of the language files in the caller’s language, its placeholders filled from the data',
  },
  {
    helper: '{{#date}}{{at}}{{/date}}',
    writes: 'a date (`medium`) in the caller’s locale; the value as given when it is not a date',
  },
  {
    helper: '{{#ago}}{{at}}{{/ago}}',
    writes: 'how long ago or how soon, from the moment of rendering: `3 days ago`, `yesterday`',
  },
  { helper: '{{#number}}{{n}}{{/number}}', writes: 'a number in the caller’s locale' },
  {
    helper: '{{#money}}{{total}} {{currency}}{{/money}}',
    writes: 'an amount in the currency given with it (ISO 4217)',
  },
  {
    helper: '{{#config}}Section:field{{/config}}',
    writes: 'a config value, by the section’s FQN; never a `@Secret()` field',
  },
  {
    helper: '{{#context}}name{{/context}}',
    writes: '`correlationId`, `language`, `locale`, or a context field marked `render: true`',
  },
  {
    helper: '{{#app}}field{{/app}}',
    writes: '`name`, `serviceName`, `version`, `description`, or a value of `setApp`',
  },
  {
    helper: '{{#user}}name{{/user}}',
    writes: 'the caller’s own name from the claims of the call; nothing when anonymous',
  },
  {
    helper: '{{#source}}key:field{{/source}}',
    writes: 'a field of a registered source (`@leyyo/template-sources`)',
  },
] as const;

/** The developer error keys of the area. */
export const TEMPLATES_DEV_ERRORS = [
  {
    key: 'leyyo.template.invalid-options',
    when: '`escape` other than `html` or `none`, an extension without a dot, `maxCached` below 1',
  },
  {
    key: 'leyyo.template.invalid-name',
    when: 'a template name that is not kebab-case segments joined with `/`',
  },
  { key: 'leyyo.template.not-found', when: 'no file of the name in the templates folders' },
  {
    key: 'leyyo.template.invalid-template',
    when: 'a template the engine cannot read (an unclosed section; a section in the memory engine)',
  },
  { key: 'leyyo.template.invalid-currency', when: '`money` without a three-letter currency code' },
  {
    key: 'leyyo.template.invalid-config',
    when: 'a `config` reference that names no field of a section',
  },
  { key: 'leyyo.template.secret-config', when: 'a `config` reference to a `@Secret()` field' },
  {
    key: 'leyyo.template.invalid-context',
    when: 'a `context` name that is no field marked `render`',
  },
  {
    key: 'leyyo.template.invalid-app',
    when: 'an `app` field it has not, or a `setApp` value that is not plain',
  },
  {
    key: 'leyyo.template.invalid-user',
    when: 'a `user` field other than `name`, or an empty list of name claims',
  },
  {
    key: 'leyyo.template.invalid-helper',
    when: 'a helper name that is not kebab-case or camelCase',
  },
  { key: 'leyyo.template.duplicate-helper', when: 'a built-in helper name, or one already added' },
  { key: 'leyyo.template.late-helper', when: 'a helper added after a template rendered' },
  {
    key: 'leyyo.template.invalid-source',
    when: 'a source key that is not kebab-case or names a helper, a source that is no object or function, a reference that is not `key:field`, a source that answers a promise',
  },
  { key: 'leyyo.template.duplicate-source', when: 'a source key registered twice' },
  { key: 'leyyo.template.late-source', when: 'a source registered after a template rendered' },
  { key: 'leyyo.template.unknown-source', when: 'a source key nobody registered' },
  { key: 'leyyo.template.cli.no-request', when: 'the CLI entry run without the leyyo CLI' },
  { key: 'leyyo.template.cli.invalid-args', when: '`leyyo template` without `preview <name>`' },
  {
    key: 'leyyo.template.cli.no-engine',
    when: 'the project has no engine package, or not the one named',
  },
  { key: 'leyyo.template.cli.which-engine', when: 'several engine packages and no `--engine`' },
] as const;
