/**
 * The templates page (`/templates/`): the template area of leyyo/template-mono, its engines
 * (Mustache, Handlebars, Liquid, Nunjucks) and the custom sources. The examples write their templates and texts into a folder of
 * their own and make it the application's assets (`packageAssets.useAppDir`), as `dist/assets`
 * is in a service; they run one process each (`npm run examples:generate templates`, `isolate`),
 * and their outputs go into `templates.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

const FS = `import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'; // hide
import { tmpdir } from 'node:os'; // hide
import { dirname, join } from 'node:path'; // hide`;

/**
 * Writes the files of the application's assets and makes the folder its assets: the build copies
 * `src/assets` to `dist/assets` in a service. Hidden in the natural display; the call
 * `assetsWith({...})` stays, as the files of `src/assets`.
 */
const ASSETS = `// hide-start
function assetsWith(files: Record<string, string>): void {
  const dir = mkdtempSync(join(tmpdir(), 'velo-'));
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), text);
  }
  packageAssets.useAppDir(dir);
}
// hide-end`;

export const TEMPLATES_SECTIONS: readonly PiiSink[] = [
  {
    id: 'engine',
    principles: ['convention-over-configuration'],
    level: 'build',
    label: 'An engine and its templates',
    summary:
      "The template area is a provider area: an engine is attached once in `main.ts`, `TemplateMustache.create().attach()`, and `provider.get(TemplateProvider)` gives it anywhere (`provider.get(TemplateProvider, name)` with several). A template is a file of the assets, `src/assets/templates/<name>.mustache`, copied to `dist/assets` by the build and found by its name without the extension (`rental-receipt`, `emails/welcome`): the application’s files over the packages’, so an application replaces a template of a package by writing one of the same name. The files are read through the asset source of `@leyyo/core` (`packageAssets.source`), never with `node:fs`: the disk on Node.js, and on an edge runtime the bundled files of `packageAssets.useSource(new BundledAssetSource(files))`, under the keys `app/templates/<name><extension>` for the application’s templates (`app/templates/emails/welcome.mustache`) and `<package>/templates/<name><extension>` for a package’s; partials are read the same way, and a name no layer has is the developer error `leyyo.template.not-found`, whose `folders` lists the locations of the source (absolute paths on Node.js, keys such as `app/templates` on the edge; the edge runtimes page, /edge-runtimes/). `render(name, data)` gives the text; `renderSync` gives the same text at once, for a caller that cannot wait (an error filter); `renderText(source, data)` renders a template given as text, from a database say, and its partials (`{{> bike-line}}`) are files like any template. Every engine escapes values as HTML by default (`{{value}}`; `{{{value}}}` writes one as it is); `.template({ escape: 'none' })` is for texts that are not HTML, the plain body of an e-mail or a generated file. The area holds several engines, each named after its technology unless `.named(...)` gives another name; an engine tells its `name`, `tech`, `escape` (`html` or `none`), `extension` (`.mustache`), `isCached` (`true`) and `maxCached` (1000). Through the HTML engine the plain e-mail above would read `Hi Zofia &amp; Ali`. Why an area with engines instead of one template library: the same receipt is a web page, an e-mail body and a PDF, a team may want another syntax later, and the code that renders by name never changes when the engine does; the templates live in the assets, so the build ships them with the code and a package can bring its own that an application overrides.",
    examples: [
      {
        id: 'templates-engine',
        title: 'A rental receipt in the browser and in an e-mail',
        intro:
          'A rider wrote “Helmet <size M> & lock” in the note of a rental, and the receipt page showed a broken layout; the plain-text e-mail, meanwhile, greeted “Zofia &amp; Ali”. HTML needs escaping and plain text must not have it, so there are two engines: one escaping HTML and one writing values as they are. A small helper writes the files of `src/assets` for this page, as the build copies them to `dist/assets` in a service.',
        kind: 'run',
        logs: false,
        code: `${FS}
import { provider } from '@leyyo/core';
import { packageAssets } from '@leyyo/core'; // hide
import { TemplateProvider } from '@leyyo/template';
import { TemplateMustache } from '@leyyo/template-mustache';

${ASSETS}
// src/main.ts
assetsWith({ // the files of src/assets/templates, each shown with its text
  'templates/rental-receipt.mustache': '<h1>Rental {{rental.id}}</h1>\\n{{> bike-line}}\\n<p>{{rental.note}}</p>',
  'templates/bike-line.mustache': '<p>{{rental.bike}}, {{rental.hours}} hours</p>', // a partial: a template like any other
  'templates/emails/rental-ready.mustache': 'Hi {{name}}, bike {{bike}} is ready.',
});
TemplateMustache.create().attach(); // escapes HTML: the first engine, the one provider.get gives
TemplateMustache.named('plain').template({ escape: 'none' }).attach(); // for text that is not HTML

// src/rentals/receipt.service.ts
function receiptPage(rental: { id: string; bike: string; hours: number; note: string }) {
  return provider.get(TemplateProvider).render('rental-receipt', { rental }); // by name, without .mustache
}

// src/rentals/rental-mailer.service.ts
function readyMailBody(name: string, bike: string) {
  return provider.get(TemplateProvider, 'plain').render('emails/rental-ready', { name, bike });
}

// GET /rentals/r-1001/receipt, and the mail when the bike is ready
out('page', await receiptPage({ id: 'r-1001', bike: 'b-17', hours: 3, note: 'Helmet <size M> & lock' }));
out('body', await readyMailBody('Zofia & Ali', 'b-21'));`,
      },
      {
        id: 'templates-engine-text',
        title: 'A message kept in the database',
        intro:
          'Support wants to change the “your bike is ready” message without asking a developer, so it lives in the messages table of the back office, as a text, not a file. `{{name}}` is escaped, since a rider chose it; `{{{badge}}}` is written as it is, since the service made the HTML itself.',
        kind: 'run',
        logs: false,
        code: `import { provider } from '@leyyo/core';
import { TemplateProvider } from '@leyyo/template';
import { TemplateMustache } from '@leyyo/template-mustache';

// src/main.ts
TemplateMustache.create().attach();

// src/notify/ready-message.service.ts
function readyMessage(template: string, rider: { name: string; badge: string }) {
  return provider.get(TemplateProvider).renderText(template, rider); // the text is the template
}

// the text as support saved it in the messages table
out('text', await readyMessage('Hi {{name}}: {{{badge}}}', { name: '<Emma>', badge: '<b>gold</b>' }));`,
      },
    ],
    nest: "MVC through an Express view engine (`app.setBaseViewsDir`, `@Render('index')`) for pages; an e-mail body rendered by hand with the engine of each team, its folder and escaping set per project.",
  },
  {
    id: 'engines',
    level: 'build',
    label: 'Four engines: Mustache, Handlebars, Liquid, Nunjucks',
    summary:
      "The engine is a choice per project, and the area is the same behind each: the files in layers, the name checks, the caches, the escaping, the helpers and the errors.\n\n**Mustache** (`@leyyo/template-mustache`) has no logic in the template; the examples of this page use it.\n\n**Handlebars** (`@leyyo/template-handlebars`, `TemplateHandlebars`) is for a project that already has `.hbs` files: the templates of a NestJS project move as they are, into `src/assets/templates/<name>.hbs`. Partials (`{{> header}}`) are files of the same folder, read through the area; a partial whose name is computed (`{{> (whichPartial)}}`) is refused, so choose between named partials with `{{#if}}`. `{{value}}` is escaped with the escaping of the area, so it writes the same text as Mustache (`/` too, which Handlebars alone leaves as it is); `{{{value}}}` is written as it is. The helpers of Leyyo are helpers of Handlebars: `{{t \"velo.orders.Order:status\"}}`, `{{date at \"long\"}}`, `{{ago at}}`, `{{number total}}`, `{{money total currency}}`, `{{config ...}}`, `{{context ...}}`. A template reads the data only: `{{constructor}}` is empty and `{{log}}` is removed. Every engine has an environment of its own, so the global `Handlebars` keeps no helper or partial of Leyyo.\n\n**Liquid** (`@leyyo/template-liquid`, `TemplateLiquid`, on `liquidjs`) is for templates that people who are not developers edit (marketing, support), with no code in them: `src/assets/templates/<name>.liquid`, partials with `{% render 'header' %}`. `{{ value }}` is escaped the same way and `{{ value | raw }}` written as it is. The helpers of Leyyo are filters: `{{ 'velo.Mail:hello' | t: name: user.name }}`, `{{ at | date: 'long' }}`, `{{ total | money: currency }}`. `date` replaces Liquid’s `strftime` filter: a date is written in the caller’s language, never in a format fixed in the template. A template reads the own properties of the data only (`{{ order.constructor }}` is empty). Rendering is synchronous, so a template that loops too long would hold every other request of the process: each render has limits, set for the engine with `.limits({ renderMs, memorySize, sourceLength })` (since `@leyyo/template-liquid` 2.0.2): `renderMs` 1000, the time of a render with its partials; `memorySize` 10,000,000, the characters and list items a render writes and makes; `sourceLength` 1,000,000, the characters of one template or partial. One past them fails with `TemplateLimitError`, a `TemplateRenderError` whose `limit` says `time`, `memory` or `source` and `max` how much there was. A limit can be raised, never turned off; the time is checked between the parts of a template, so one filter on a long text may end a little after it.\n\n**Nunjucks** (`@leyyo/template-nunjucks`, `TemplateNunjucks`, on `nunjucks`) is for Jinja templates with what Mustache and Handlebars lack: a page that extends a layout and fills its blocks (`{% extends 'layouts/page' %}`, `{% block %}`), and macros for the repeated parts. Templates are `src/assets/templates/<name>.njk`; layouts, includes and imports are files of the same folder, read through the area only (the engine has no loader of the file system and no relative names), and a computed name (`{% extends layout %}`) is checked like a written one. `{{ value }}` is escaped the same way and `{{ value | safe }}` written as it is. The helpers of Leyyo are filters: `{{ 'velo.Mail:hello' | t(name=user.name) }}`, `{{ at | date('long') }}`, `{{ total | money(currency) }}`; the filters of Nunjucks stay. Rendering is synchronous, so the engine takes no asynchronous filters or helpers. A missing include fails the render also with `ignore missing`: a page with a part silently left out is worse than an error. Nunjucks has no sandbox, so this engine is only for the templates of developers and of people the team trusts; templates that users or tenants write stay with Liquid (the next section).\n\nIn each, a template the engine refuses (an unclosed block or tag) is `leyyo.template.invalid-template`, a value that fails while it renders `TemplateRenderError`, and a missing or refused partial (`..`, an absolute path) `TemplateRenderError` with `partial`. Each package re-exports its library, so an application never installs `handlebars`, `liquidjs` or `nunjucks` itself. All three are experimental.",
    examples: [
      {
        id: 'templates-engines',
        title: 'The same receipt in Handlebars and in Liquid',
        intro:
          'The receipt pages came from the old NestJS service as `.hbs` files; the campaign mails are edited by the marketing team, in Liquid. Both read the same data and escape the rider’s note the same way.',
        kind: 'run',
        logs: false,
        code: `${FS}
import { packageAssets } from '@leyyo/core'; // hide
import { TemplateHandlebars } from '@leyyo/template-handlebars';
import { TemplateLiquid } from '@leyyo/template-liquid';

${ASSETS}
// src/main.ts
assetsWith({ // the files of src/assets/templates, each shown with its text
  'templates/receipt.hbs': '<h1>Rental {{rental.id}}</h1>{{#if rental.note}}<p>{{rental.note}}</p>{{/if}}',
  'templates/campaign.liquid': '<p>Hi {{ name }}, {{ bikes | size }} bikes wait near you: {{ bikes | join: ", " }}</p>',
});
const pages = TemplateHandlebars.create('pages').attach();
const mails = TemplateLiquid.create('mails').attach();

out('receipt', await pages.render('receipt', { rental: { id: 'r-1001', note: 'Helmet <size M> & lock' } }));
out('campaign', await mails.render('campaign', { name: 'Zofia & Ali', bikes: ['b-17', 'b-21'] }));`,
      },
      {
        id: 'templates-nunjucks',
        title: 'An order page that extends a layout, in Nunjucks',
        intro:
          'The back office team brought its Jinja pages from a Python service. The pages share one layout; the engine reads it through the area, like the page itself.',
        source: 'template-mono workspaces/nunjucks/README.md; docs/use-cases.md template-u115',
        kind: 'code',
        code: `// src/main.ts
import { TemplateNunjucks } from '@leyyo/template-nunjucks';

const pages = TemplateNunjucks.create().attach();

// src/orders/order-page.service.ts
await pages.render('order-detail', { order }); // src/assets/templates/order-detail.njk

// src/assets/templates/order-detail.njk
// {% extends 'layouts/page' %}
// {% block body %}<p>{{ order.total | money(order.currency) }}</p>{% endblock %}`,
      },
    ],
    nest: "`app.setViewEngine('hbs')` for pages and a second setup inside the mailer module for mails, each with its own helpers and its own escaping; Nunjucks as an Express view engine with a loader of the file system, relative paths included.",
  },
  {
    id: 'helpers',
    principles: ['single-source'],
    level: 'build',
    label: 'Texts, dates and money in the caller’s language',
    summary:
      'A template reads only its data and the helpers of Leyyo, which every engine gives in its own syntax (Mustache: sections). `{{#t}}root:key{{/t}}` is a text of the language files (`texts` of `@leyyo/common-i18n`) in the caller’s language, the key itself when there is none; its `{{name}}` placeholders are filled once from the data where it stands and the whole text is escaped once: a text is plain text, never rendered as a template. `{{#date}}`, `{{#number}}` and `{{#money}}{{total}} {{currency}}{{/money}}` format in the call’s locale (`callLanguage.locale`: the full tag a locale package set, `pt-BR`, else the language); the currency comes with the data, never from the language. `{{#ago}}` says how long ago, from the moment of rendering, so a text read later (an e-mail) takes `date`. `{{#config}}Section:field{{/config}}` writes a config value by the section’s FQN, never a `@Secret()` or `@Pii()` field, and an object as the log copies it, its `@Pii` and `@Secret` values masked; `{{#context}}` writes `correlationId`, `language`, `locale` or a context field declared with `render: true` (the CSRF token of `@leyyo/caller-csrf` is one); `{{#app}}` writes `name`, `serviceName`, `version`, `description` of the package.json and the values of `templateHelpers.setApp(...)`; `{{#user}}name{{/user}}` writes the caller’s own name from the claims of the call (`name`, then `preferred_username`; others with `templateHelpers.setUserNameClaims([...])`), nothing for an anonymous call. The names of the helpers are taken in the view, so the data never names a root key so. Why a text of `t` is plain text and not a template: translators write the language files, and a text rendered as a template could read any data of the view; filled once and escaped once, it can only say what it says. Why a helper and not values the controller formats: the template knows where a date stands, and the call knows the rider’s language, so no controller formats anything for a view.',
    examples: [
      {
        id: 'templates-helpers',
        title: 'One receipt in English and in Turkish',
        intro:
          'Velo’s riders in İstanbul asked why their receipt was in English with dots where commas belong. Now a rider in İstanbul and one in London get the same template and the same data; the language of the call decides the texts, the date and the number formats. `inCall` stands for a request with that `Accept-Language`; a small helper writes the files of `src/assets`.',
        kind: 'run',
        logs: false,
        code: `${FS}
import { asl, callLanguage, packageAssets } from '@leyyo/core'; // hide
import { texts } from '@leyyo/common-i18n';
import { templateHelpers } from '@leyyo/template';
import { TemplateMustache } from '@leyyo/template-mustache';

${ASSETS}
// src/main.ts
assetsWith({ // the files of src/assets: the language files and the template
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
const inCall = <T>(language: string, work: () => Promise<T>): Promise<T> => asl.run('http', () => { callLanguage.set(language); return work(); }); // hide
texts.load(); // the language files of the app and its packages
templateHelpers.setApp({ environment: 'staging' }); // what {{#app}}environment{{/app}} writes
const engine = TemplateMustache.create().attach();

// src/rentals/receipt.service.ts: the currency travels with the data, never from the language
const rental = { id: 'r-1001', endedAt: '2026-11-24T16:30:00Z', km: 12345.6, total: 1240.5, currency: 'TRY' };

// GET /rentals/r-1001/receipt, once with Accept-Language: en and once with tr
out('english', await inCall('en', () => engine.render('receipt', { rental })));
out('turkish', await inCall('tr', () => engine.render('receipt', { rental })));`,
      },
    ],
    nest: 'Helpers registered per engine by each team (`hbs.registerHelper`), the language from nestjs-i18n if at all, dates and money formatted in the controller before the view gets them.',
  },
  {
    id: 'data-map',
    principles: ['fail-fast'],
    level: 'build',
    label: 'Template data checked when the code compiles',
    summary:
      'The application writes the data of each template by its name in `TemplateDataMap`, next to the templates; `render` and `renderSync` then require that type for that name, so a renamed field of a DTO is a compile error, not an empty line in a customer’s e-mail. A name not written in the map takes any `TemplateData` (an object), or none, so the map grows template by template.',
    examples: [
      {
        id: 'templates-data-map',
        title: 'A renamed field that would have left a line of the e-mail empty',
        intro:
          'A refactor renamed `bike` to `bikeId` in the ready e-mail’s data, and the template went on reading `{{bike}}`: riders got “bike  is ready”. With the data of each template written by its name, the build stops instead. The map is a declaration merged into `@leyyo/template`, next to the templates.',
        kind: 'code',
        code: `// src/templates/template-data.ts
import type { RentalView } from '../rentals/rental.dto';

declare module '@leyyo/template' {
  interface TemplateDataMap {
    'rental-receipt': { rental: RentalView };
    'emails/rental-ready': { name: string; bike: string };
  }
}

// src/rentals/rental-mailer.service.ts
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
    level: 'scale',
    label: 'Templates that cannot run code',
    summary:
      "Templates are edited by people who are not developers, and some come from a database (`renderText`), so a template reaches only its data and the helpers. There is no engine whose templates run any JavaScript: no EJS, Eta or Pug. The Mustache engine reads data only: a name or a segment of a dotted name that is `constructor`, `prototype` or starts with `__` is empty. A partial is a kebab-case name of the templates folder, never `..`, an absolute path or a backslash; a refused or missing one (`{{> shop-footer}}` that nobody wrote) fails the rendering with `TemplateRenderError` (`partial` names it; a refused name is never read; a text given to `renderText` is the template `(text)` in the message), never renders empty. A template name follows the same rule (`leyyo.template.invalid-name`), so a render never leaves the folder. The engine parses with a `Mustache.Writer` of its own, never the global one of `mustache`, whose cache keeps every text it ever parsed. Why no EJS, Eta or Pug: their templates run any JavaScript, and a template pasted into a CMS should never be able to read a secret or call the database; the price is that a template cannot compute, so the data comes ready from the code.\n\n**Nunjucks, for developers only.** Nunjucks has no sandbox, and its own documentation calls templates of users unsafe. The Nunjucks engine renders every template, a layout or an include too, with a lookup of its own: a template reads the own properties of the data only (`order.total`, `lines[0]`, `lines.length`); a name that is `constructor`, `prototype` or starts with `__` is empty, and so is every member of a prototype (`order.toString`, `lines.push`), so `{{ order.constructor.constructor('return process')() }}` fails the render instead of running. A filter or a test is found by its own name only, and the filters of Leyyo refuse to run in the native `Environment` (`engine.native`), which renders without the lookup. That is a guard around an engine that was not built for it, and a template can still loop without a limit (`range(100000000)`): use Nunjucks for the templates of developers and of people the team trusts; templates that users or tenants write stay with Liquid.",
    examples: [
      {
        id: 'templates-safety',
        title: 'A template from the CMS that reaches too far',
        intro:
          'Marketing pastes banner templates into the CMS, and a security review asked what a pasted template could reach. Here are two that try: one reads the machinery of the order object, another includes a file outside the templates folder. Neither gets anything.',
        kind: 'run',
        logs: false,
        code: `import type { BaseError } from '@leyyo/core';
import { TemplateMustache } from '@leyyo/template-mustache';

// src/main.ts
const engine = TemplateMustache.create().attach();

// src/shop/banner.service.ts
function bannerOf(template: string, order: { id: string }) {
  return engine.renderText(template, { order }); // the template comes from the CMS, as someone pasted it
}

out('banner', await bannerOf('[{{order.id}}] [{{order.constructor}}] [{{order.__proto__}}] [{{#order}}{{constructor.name}}{{/order}}]', { id: 'o-1001' }));

try {
  await bannerOf('{{> ../../etc/passwd}}', { id: 'o-1001' });
} catch (e) {
  out('error', (e as BaseError).message);
  out('partial', (e as BaseError).params['partial']);
}`,
      },
    ],
    nest: 'Any Express view engine, EJS and Eta among them, whose templates run any JavaScript; partial names and the global cache of the `mustache` library are the team’s own concern.',
  },
  {
    id: 'caches',
    principles: ['timeouts'],
    level: 'scale',
    label: 'Caches with a limit',
    summary:
      'An engine keeps what it read, so a template is compiled and a partial read once: `isCached` (`true` by default) keeps the compiled templates and the texts of the partials until `clear()`; without it a template is compiled for every render, and a partial is still read only once per render, however often it stands there (`{{#items}}{{> row}}{{/items}}`). Every cache has a limit, `maxCached` (`TEMPLATE_MAX_CACHED`, 1000 by default): the compiled templates, the partials and the texts the engine’s library parsed, `renderText` included, whose texts may come from a database. Past it the least recently used entry is evicted; the first eviction of a cache is a warning with the engine, the cache and the limit, each one a debug line; the key is never logged, since it may be the whole text of a template. `clear()` forgets them all, so the next render reads the files again. `.template({ extension })` changes the file extension (`.mustache` by default); a wrong option stops the setup (`leyyo.template.invalid-options`).',
    examples: [
      {
        id: 'templates-caches',
        title: 'Thousands of messages from a database',
        intro:
          'Every tenant edits its own messages, so the notifications pod parses texts it has never seen, and its memory grew a little every day until it restarted. A limit keeps the parsed texts from growing forever; it is two here so the warning shows, and it comes once.',
        kind: 'run',
        code: `import { TemplateMustache } from '@leyyo/template-mustache';

// src/main.ts
const engine = TemplateMustache.named('messages').template({ maxCached: 2 }).attach(); // TEMPLATE_MAX_CACHED=2 in the environment does the same

// src/notify/notifications.job.ts
async function sendAll(messages: string[], bike: string) {
  for (const message of messages) {
    await engine.renderText(message, { bike }); // each tenant's own text
  }
}

await sendAll(['Bike {{bike}} is ready', 'Bike {{bike}} is late', 'Bike {{bike}} is back', 'Bike {{bike}} is lost'], 'b-17');`,
      },
    ],
    nest: 'The global writer of `mustache` and the caches of most view engines keep every text they ever parsed.',
  },
  {
    id: 'errors',
    principles: ['fail-fast'],
    level: 'scale',
    label: 'Errors',
    summary:
      'A mistake of the template or the code is a `DeveloperError` with a key, thrown where it shows: a name that is not kebab-case segments (`leyyo.template.invalid-name`), a template nobody wrote (`leyyo.template.not-found`, with the folders searched), a template the engine cannot read, an unclosed section (`leyyo.template.invalid-template`, when it is first rendered), and the helpers’ own: a money without a currency code (`leyyo.template.invalid-currency`), a config reference that names no field (`leyyo.template.invalid-config`), a secret one (`leyyo.template.secret-config`) or one of personal data (`leyyo.template.pii-config`), a context field not marked `render` (`leyyo.template.invalid-context`), an `app` or `user` field that does not exist (`leyyo.template.invalid-app`, `leyyo.template.invalid-user`). A template that compiled but cannot be rendered with its data (a helper failed, a partial refused or missing) is `TemplateRenderError` (500), with `engine` and `template`, and `partial` when a partial failed; its message never holds the data. `render` and `renderText` reject with them; `renderSync` throws.',
    examples: [
      {
        id: 'templates-errors',
        title: 'A template renamed in a refactor',
        intro:
          'Someone renamed `rental-receipt.mustache` to `receipt.mustache` and missed a caller; the error filter, which renders its page synchronously, was that caller. The error names the template and the engine (and, in its params, the folders it searched), so the log says what to fix.',
        kind: 'run',
        logs: false,
        code: `import type { DeveloperError } from '@leyyo/core';
import { TemplateMustache } from '@leyyo/template-mustache';

// src/main.ts
const engine = TemplateMustache.create().attach();

// src/errors/error-page.filter.ts: an error filter cannot wait, so it renders synchronously
try {
  engine.renderSync('rental-receipt');
} catch (e) {
  out('code', (e as DeveloperError).code);
  out('message', (e as DeveloperError).message);
}`,
      },
    ],
    nest: 'The errors of the view engine reach the caller as they are; a missing view or a failed helper is a 500 without a name.',
  },
  {
    id: 'sources',
    principles: ['separation-of-concerns'],
    level: 'scale',
    label: 'Values of the application’s own objects',
    summary:
      "`@leyyo/template-sources` adds the `source` helper to every engine when it is imported (an application that has no such values never installs it): `templateSources.register(key, source)` at startup, and a template reads `{{#source}}key:field{{/source}}` (the memory engine `{{source key:field}}`). A source is an object, whose own properties and the getters of its class it answers (never `constructor`, `__proto__` or what every object has), or a function of the field. It runs while the template renders, in the call’s context, so a service that reads the current tenant from the call answers for that tenant; it answers at once, a promise is refused (`leyyo.template.invalid-source`). A field it lacks is an empty text, objects and lists are JSON, and the output is escaped like any value. A key is kebab-case and never the name of a helper; it is registered once (`leyyo.template.duplicate-source`) and only before a template has rendered (`leyyo.template.late-source`); a key nothing registered is `leyyo.template.unknown-source`. `templateSources.keys` lists them, `read('key:field')` reads one outside a template, `$testReset()` forgets them in tests.",
    examples: [
      {
        id: 'templates-sources',
        title: 'The shop and the tenant on every page',
        intro:
          'Every page shows the tenant’s name and the shop’s phone, and three controllers already forgot to pass them in the data. An object and a function are registered at startup; the function runs in the call, so it answers for the call’s tenant. The field nobody set (`shop:email`) is an empty text, and an object is JSON.',
        kind: 'run',
        logs: false,
        code: `import { TemplateMustache } from '@leyyo/template-mustache';
import { templateSources } from '@leyyo/template-sources';

// src/main.ts
const tenants: Record<string, Record<string, unknown>> = { 'velo-istanbul': { name: 'Velo İstanbul', theme: { color: '#0a7f5a' } } }; // before the first render
templateSources.register('shop', { name: 'Velo Kadıköy', phone: '+90 216 555 0100' });
templateSources.register('tenant', (field) => tenants['velo-istanbul']?.[field]); // a service reading the call's tenant
const engine = TemplateMustache.create().attach();

// src/shop/header.template.ts: the header text, as the shop's designer wrote it
const header = '<h1>{{#source}}tenant:name{{/source}}</h1> {{#source}}shop:name{{/source}}, {{#source}}shop:phone{{/source}} [{{#source}}shop:email{{/source}}] {{#source}}tenant:theme{{/source}}';
out('header', await engine.renderText(header));`,
      },
    ],
    nest: 'Each controller adds the tenant to its view data, or a middleware writes it into `res.locals`.',
  },
  {
    id: 'testing',
    level: 'scale',
    label: 'Tests: the memory engine',
    summary:
      '`TemplateMemory` of `@leyyo/template/testing` is an engine for tests: templates given in code (`.templates({ name: text })`, over the files of the assets), a small syntax (`{{path}}` escaped, `{{{path}}}` as it is, `{{t root:key}}`, `{{config Section:field}}`, `{{context name}}`, `{{app field}}`, `{{user name}}`, `{{name argument}}` for an added helper) and the same escaping as Mustache, so it writes the same text. It keeps every render in `rendered` (`template`, `data`, `text`), so a test checks the data a page or an e-mail got. It has no sections, loops or partials (`leyyo.template.invalid-template`); a template that needs them is tested with its real engine. `templateHelpers.$testReset()` forgets the values of `setApp` and the name claims and takes extensions again; the added helpers stay.',
    examples: [
      {
        id: 'templates-testing',
        title: 'What the e-mail of a ready bike got',
        intro:
          'A bug report said the ready e-mail named the wrong shop. The test renders through the mailer, as the app does, and reads `rendered` to see the data the template got, without starting a real engine or reading files.',
        kind: 'run',
        logs: false,
        code: `import { provider } from '@leyyo/core';
import { TemplateProvider } from '@leyyo/template';
import { TemplateMemory } from '@leyyo/template/testing';

// test/rental-mailer.test.ts
const memory = TemplateMemory.create() // the memory engine instead of Mustache, the template in code
  .templates({ 'emails/rental-ready': 'Hi {{name}}, bike {{bike}} waits at {{shop.name}} & co.' })
  .attach();

// the code under test renders by name, as in the app
await provider.get(TemplateProvider).render('emails/rental-ready', { name: 'Zofia', bike: 'b-21', shop: { name: 'Kadıköy' } });

out('rendered', memory.rendered);`,
      },
    ],
    nest: 'The view engine mocked, or the rendered HTML compared as a whole; the data a view got is not kept.',
  },
  {
    id: 'preview',
    level: 'scale',
    label: 'Previewing a template from the command line',
    summary:
      '`leyyo template preview <name> [--data <file.json>] [--lang <code>] [--engine <tech>] [--out <file>]` renders a template of the project from `src/assets` (else `dist/assets`), with the engine package the project has and the texts of the project and its packages, in the language given; nothing of the application starts and no build is needed. With one engine package (`@leyyo/template-*`) in the project it is used; with several, `--engine` names one (`leyyo.template.cli.which-engine`); with none it fails (`leyyo.template.cli.no-engine`). The text goes to standard output, or to `--out`. `templateCli` of `@leyyo/template` is the entry the leyyo CLI runs in the project (`request`, `engineOf`, `run`, `flag`).',
    examples: [
      {
        id: 'templates-preview',
        title: 'A receipt in Turkish, with sample data',
        intro:
          'The designer changed the receipt and wants to see it in Turkish before anyone deploys. In the folder of the service, without starting it:',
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
    level: 'extend',
    label: 'A helper of your own',
    summary:
      'A package adds a helper with `templateHelpers.extend(name, (argument) => text)`, once when it loads; every engine gives it like the built-in ones (Mustache `{{#name}}argument{{/name}}`, the memory engine `{{name argument}}`): the values inside the section reach it as they are, and the engine escapes what it answers. The name is kebab-case or camelCase (`leyyo.template.invalid-helper`), never a built-in name (`templateHelpers.names`) nor one already added (`leyyo.template.duplicate-helper`), and no helper comes after a template has rendered (`leyyo.template.late-helper`; `templateHelpers.hasRendered` tells). `extras` holds the added helpers, which an engine reads when it renders; `MUSTACHE_HELPER_NAMES` of `@leyyo/template-mustache` are the names the built-in helpers take in a Mustache view. A helper that writes a value uses `templateHelpers.write(value)`: strings as they are, numbers and booleans as text (`3` becomes the text `3`), objects as JSON (`{"id":"b-17"}`), nothing for `null` and `undefined`, so every helper writes values alike. The built-in names are `t`, `text`, `date`, `ago`, `number`, `money`, `config`, `context`, `app` and `user`; a Mustache view takes the same without `text`. `extend` of `date` is `leyyo.template.duplicate-helper`, and a helper added once a template has rendered is `leyyo.template.late-helper`. `templateHelpers.t(root, key, params)`, `date`, `ago`, `number` and `money` are there for code too.',
    examples: [
      {
        id: 'templates-extend',
        title: 'The initials of a rider in the avatar',
        intro:
          'The rider list shows a round badge with initials instead of a photo, and three templates computed them three ways. A helper added at startup does it once for every template; the engine escapes what it answers. Why helpers must come before the first render: every template sees the same helpers, and one added while templates render would answer some of them and not others.',
        kind: 'run',
        logs: false,
        code: `import { templateHelpers } from '@leyyo/template';
import { TemplateMustache } from '@leyyo/template-mustache';

// src/main.ts
templateHelpers.extend('initials', (name) => name.split(/\\s+/).map((word) => word.charAt(0).toUpperCase()).join('')); // before the first render
const engine = TemplateMustache.create().attach();

// src/riders/rider-avatar.template.ts: a template of the rider list
const avatar = '<span title="{{name}}">{{#initials}}{{name}}{{/initials}}</span>';
out('avatar', await engine.renderText(avatar, { name: 'zofia nowak' }));`,
      },
    ],
    nest: '`hbs.registerHelper` per engine, the escaping of the answer left to each helper.',
  },
  {
    id: 'own-engine',
    principles: ['solid-o', 'solid-l'],
    level: 'extend',
    label: 'An engine of your own',
    summary:
      "An engine extends `TemplateProvider<N>` (`N` the library on `native`) and gives `compile(source, name)`: a `CompiledTemplate`, a function of the data and the helpers to a text, every engine rendering synchronously. The base does the rest: finding the files in layers (`sourceOf(name)`), the name checks, the caches and their limit, `render`, `renderSync`, `renderText` and the errors. The engine escapes through `escapeValue(text)` (the escaping of Mustache: `&`, `<`, `>`, quotes, `/`, `` ` ``, `=`, or nothing with `escape: 'none'`), reads partials only through `partialOf(name)`, and keeps what its library parses in `createCache(name)` (a `TemplateCacheStore` with the limit), clearing it in `clear()`. Its setup extends `TemplateSetup`, which brings `.template(options)`; `TemplateSetupOptions` holds what the setup collects. The CLI finds an engine package’s class as the export that extends `TemplateProvider` and has `create()` (`TemplateEngineClass`).",
    examples: [
      {
        id: 'templates-own-engine',
        title: 'The shape of an engine',
        intro:
          'A team that already has its pages in another logic-less syntax wants to keep them. The engine is a small class; the base does the files, the caches and the errors. `TemplateMustache` of `@leyyo/template-mustache` is a complete one to read.',
        kind: 'code',
        code: `// packages/template-acme/src/acme.ts
import { type ProviderFactory } from '@leyyo/core';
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
    pkg: '@leyyo/template-handlebars',
    what: '`TemplateHandlebars`, the engine on `handlebars`; files `*.hbs` (experimental)',
  },
  {
    pkg: '@leyyo/template-liquid',
    what: '`TemplateLiquid`, the engine on `liquidjs`, for templates that users or tenants write; files `*.liquid` (experimental)',
  },
  {
    pkg: '@leyyo/template-nunjucks',
    what: '`TemplateNunjucks`, the engine on `nunjucks` (re-exported), for templates of developers only; files `*.njk` (experimental)',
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
    writes:
      'a config value, by the section’s FQN; never a `@Secret()` or `@Pii()` field, an object with its private values masked',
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
  { key: 'leyyo.template.pii-config', when: 'a `config` reference to a `@Pii()` field' },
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
