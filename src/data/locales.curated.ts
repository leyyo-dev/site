/**
 * The locales page (`/locales/`): `@leyyo/i18n-locale` of leyyo/i18n-mono, regions, scripts and
 * custom locales over the ISO 639-1 languages of leyyo/core: canonical tags, custom locales in the
 * private-use form, aliases, the language policy of the core, `Accept-Language` negotiation, the
 * fallback chain of texts, the language of a call and formatting. The examples run in memory, one
 * process each (`npm run examples:generate locales`, `isolate`): the locales are set once at
 * startup, so every example starts a process of its own, as every application does. Their outputs
 * go into `locales.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

const FS = `import { mkdirSync, mkdtempSync, renameSync, writeFileSync } from 'node:fs'; // hide
import { tmpdir } from 'node:os'; // hide
import { join } from 'node:path'; // hide
import { pathToFileURL } from 'node:url'; // hide`;

/** Writes the text files of a package and registers it, as its guard file does. */
const PACKAGE = `function packageWith(name: string, files: Record<string, unknown>): string {
  const dir = mkdtempSync(join(tmpdir(), 'velo-'));
  mkdirSync(join(dir, 'assets', 'i18n'), { recursive: true });
  for (const [language, roots] of Object.entries(files)) writeFileSync(join(dir, 'assets', 'i18n', \`\${language}.json\`), JSON.stringify(roots));
  packageGuard.register(name, pathToFileURL(join(dir, 'guard.js')).href); // src/guard.ts: packageGuard.register(name, import.meta.url)
  texts.load();
  return dir;
}`;

export const LOCALES_SECTIONS: readonly PiiSink[] = [
  {
    id: 'tags',
    level: 'beginner',
    principles: ['single-source'],
    label: 'Standard tags, written one way',
    summary:
      'leyyo/core knows languages only: the 183 two-letter codes of ISO 639-1 (`LanguageCode`), so `tr-TR` is `tr` for it. `@leyyo/i18n-locale` adds locales on top: a standard BCP 47 tag (`pt-BR`, `zh-Hant`, `sr-Latn-RS`) is taken without registering and written canonical with `Intl.Locale`: the language lower case, the script title case, the region upper case, a private-use part lower case, `_` read as `-`. `locales.find(tag)` gives the canonical tag a caller’s tag stands for, `undefined` for one that is no tag at all; the deprecated ISO 639 codes (`iw`, `in`, `ji`) come out as their current ones (`he`, `id`, `yi`) without an alias. A custom tag nobody registered stands for its standard part (`en-x-foo-bar` is `en`). Without `allowed`, `locales.negotiate` takes the caller’s first choice as it is, and answers `undefined` when nothing was sent. Why locales are a package of their own: leyyo/core stays on the languages of ISO 639-1 (thin core, growing edges), and only an application that installs and attaches this package gets locales.',
    examples: [
      {
        id: 'locales-tags',
        title: 'One Brazil in the analytics, not three',
        intro:
          'The product owner asked why the rider dashboard shows `pt-br`, `pt_BR` and `PT-BR` as three languages. Each app wrote the tag the way its platform spells it. The profile service now stores the canonical tag, and nothing has to be registered for the standard ones.',
        kind: 'run',
        logs: false,
        code: `// src/riders/rider-profile.service.ts
import { locales } from '@leyyo/i18n-locale';

function languageToStore(sentByApp: string): string {
  return locales.find(sentByApp) ?? 'en'; // a value that is no tag at all keeps the default
}

out('pt_br', languageToStore('pt_br'));
out('ZH-hant-tw', languageToStore('ZH-hant-tw'));
out('iw', languageToStore('iw')); // an old Android still sends the retired code for Hebrew
out('garbage', languageToStore('not a tag'));`,
      },
    ],
    nest: '`nestjs-i18n` takes the language names of its folders as they are and compares them as strings; `pt-br` and `pt-BR` are two languages.',
  },
  {
    id: 'custom',
    level: 'beginner',
    principles: ['fail-fast'],
    label: 'Custom locales: en-x-foo-bar',
    summary:
      "A locale that no standard names (the wording of one customer, a legal register, a kiosk) is a custom locale, written with a private-use part after `-x-`, so no standard tag can ever mean it: `locales.register('en-x-foo-bar', { parent, aliases })` at startup, answering the canonical tag. `parent` is the locale its texts and its formatting fall back to (a standard tag or a custom one registered before), else its own standard part; `aliases` are the other spellings callers send (`en-Foo-Bar`). Any other form is refused with `leyyo.i18n.invalid-locale`, whose fix gives the `-x-` form; a standard tag is refused the same way, since it needs no registration. A tag is registered once, in any spelling (`leyyo.i18n.duplicate-locale`, never a silent replace), and a parent that is neither standard nor registered is `leyyo.i18n.unknown-locale`.",
    examples: [
      {
        id: 'locales-custom',
        title: 'A partner’s own words, under a tag no standard can take',
        intro:
          'A city partner wants its riders to read “dock” where Velo says “station”, and its app sends `en-Velo-Partner`. The first try registered exactly that spelling, and startup refused it: `en-Velo-Partner` is a well-formed standard tag (script `Velo`, variant `partner`), so it would mean something else one day. The fix in the error says what to do instead.',
        kind: 'run',
        logs: false,
        code: `// src/main.ts
import { DeveloperError } from '@leyyo/core';
import { locales } from '@leyyo/i18n-locale';

try {
  locales.register('en-Velo-Partner'); // the first try
} catch (e) {
  out('fix', (e as DeveloperError).params['fix']);
}

// The -x- part is private use: no standard will ever give it a meaning.
// The spelling the app sends stays as an alias, and British English fills the gaps.
const partner = locales.register('en-x-velo-partner', { parent: 'en-GB', aliases: ['en-Velo-Partner'] });
out('partner', partner);
out('fromApp', locales.find('EN-VELO-PARTNER'));`,
      },
    ],
    nest: 'A custom locale is a folder with a made-up name (`en-partner`); nothing checks that it is a tag, and a standard tag of the same name would clash with it.',
  },
  {
    id: 'attach',
    level: 'beginner',
    principles: ['inversion-of-control'],
    label: 'Attaching: every transport speaks the locales',
    summary:
      '`locales.attach()`, once at startup after the registrations, puts two things in place. It makes the locales the language policy of leyyo/core (`languagePolicy.use`), the one contract every transport asks: the caller middleware (`@CallerLanguage()` of `@leyyo/caller-language`) negotiates `Accept-Language` with it and sets the call’s language with `callLanguage.set`, so HTTP, GraphQL, gRPC and WebSocket take the locales without knowing this package. And it gives `texts` of `@leyyo/common-i18n` the fallback chain of each locale (`texts.useFallback`). `locales.configure({ allowed })` lists the locales the service speaks; a caller gets the closest of them. A caller’s `pt-PT` gets `pt-BR`, and the partner app’s `en-Velo-Partner` gets `en-x-velo-partner`. When the caller asks for nothing the service speaks, the call sets no language (`callLanguage.given` is `undefined`): it runs in the default one and its success answer carries no `Content-Language`. Why one locale per call, set once by the caller middleware: the error texts, the texts, the templates and `Content-Language` all read the same `callLanguage.locale`, so one answer never mixes languages; and there is no second matcher, as every transport asks the same language policy.',
    examples: [
      {
        id: 'locales-attach',
        title: 'The rider in Taipei who got Simplified Chinese',
        intro:
          'A rider in Taipei wrote in, politely, that the station names were in the wrong script. Her phone sends `zh-TW`, and the old service matched languages by their first two letters. Now `main.ts` says which locales Velo speaks and attaches them, and every transport negotiates with them. `request` stands for a client calling the running service (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/main.ts
import { callLanguage, Field, Output } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { CallerLanguage } from '@leyyo/caller-language';
import { Public } from '@leyyo/security';
import { testKit } from '@leyyo/test'; // hide
import { locales } from '@leyyo/i18n-locale';

locales.alias('zh-TW', 'zh-Hant-TW'); // Taiwan writes Traditional Chinese
locales.configure({ allowed: ['en', 'tr', 'pt-BR', 'zh-Hant'] });
locales.attach(); // before the server starts

// src/stations/station.controller.ts
const NAMES: Record<string, string> = { en: 'Kadıköy Pier', tr: 'Kadıköy İskelesi', 'zh-Hant': '卡德柯伊碼頭' };

class StationDto {
  @Field('leyyo.core.PlainText') name!: string;
}

@Controller({ path: '/stations' })
@Public()
@CallerLanguage() // reads Accept-Language and sets the language of the call
class StationController {
  @Get('/kadikoy')
  @Output(StationDto)
  kadikoy(): StationDto {
    return { name: NAMES[callLanguage.locale] ?? NAMES['en']! };
  }
}
// hide-start
const app = await testKit.app({ classes: [StationController, HttpServerHost] });
const request = async (acceptLanguage: string) => {
  const answer = await app.inject({ method: 'GET', path: '/stations/kadikoy', headers: { 'accept-language': acceptLanguage } });
  return { 'content-language': answer.headers['Content-Language'], body: answer.body };
};
// hide-end

const taipei = await request('zh-TW');
out('taipei', taipei);

const istanbul = await request('tr-TR,en;q=0.8');
out('istanbul', istanbul);

// Nothing Velo speaks: the default language, and no Content-Language a cache could take for a choice
const zurich = await request('de-CH, fr;q=0.5');
out('zurich', zurich);
await app.stop(); // hide`,
      },
    ],
    nest: '`I18nModule.forRoot({ resolvers: [AcceptLanguageResolver] })` resolves a language for its own texts only; errors, other transports and outgoing calls never see it.',
  },
  {
    id: 'negotiate',
    level: 'expert',
    principles: ['graceful-degradation'],
    label: 'Accept-Language, negotiated',
    summary:
      '`locales.negotiate(header)` answers `{ locale, language }` for the closest allowed locale, or `undefined` (since 2.0.2 it no longer falls back to the default language: a caller that needs a locale applies it, `locales.negotiate(h)?.locale ?? callLanguage.defaultLocale`; a call whose header matches nothing sets no language and runs in the default one). It reads the header as RFC 9110 writes it: choices by `q`, then by their order; `q=0` excludes a tag; an entry whose weight is no `qvalue` (`q=2`, `q=abc`, `q=`, more than three decimals), `*` and malformed tags are left out (`tr;q=2, en;q=0.2` is `en`, `*` alone is `undefined`); tags and `q` match in any case (`TR;Q=0.9` is `tr`). Extensions are dropped (`en-US-u-ca-buddhist` is `en-US`, here `en`: a calendar is no locale of texts), the private-use part of a registered locale is kept. Each choice is looked up as RFC 4647 does: the tag, then its shorter forms (`pt-BR-x-legal` → `pt-BR` → `pt`), then an allowed locale of the same language. A locale written in another script is never taken: `zh-TW` is `zh-Hant`, so `zh` and `zh-Hans` never answer it, and `sr` (Cyrillic) never gets `sr-Latn`, as the parent locales of CLDR never cross a script; the next choice is tried instead.',
    examples: [
      {
        id: 'locales-negotiate',
        title: 'Seven headers from the logs, and the locale each rider got',
        intro:
          'Support pasted seven `Accept-Language` headers from a week of complaints and asked which language each rider was answered in. Velo speaks English, Turkish, Brazilian Portuguese, Traditional Chinese and Serbian in Latin script.',
        kind: 'run',
        logs: false,
        code: `// scripts/which-locale.ts
import { locales } from '@leyyo/i18n-locale';

locales.configure({ allowed: ['en', 'tr', 'pt-BR', 'zh-Hant', 'sr-Latn'] });
const localeFor = (header: string) => locales.negotiate(header)?.locale;

out('a', localeFor('tr-TR,en;q=0.8'));
out('b', localeFor('en;q=0.5, tr')); // the weight decides, not the order
out('c', localeFor('pt-PT')); // the same language, the region Velo has
out('d', localeFor('zh-CN, en;q=0.1')); // Simplified is never answered with Traditional
out('e', localeFor('sr, sr-Latn-RS;q=0.3')); // nor Cyrillic Serbian with Latin: the next choice wins
out('f', localeFor('tr;q=0, en;q=0.2')); // q=0 means “not this one”
out('g', localeFor('de-CH, fr;q=0.5')); // nothing: the call runs in the default language`,
      },
    ],
    nest: '`AcceptLanguageResolver` takes the first language it has a folder for, matched by its prefix; weights, scripts and extensions are not read.',
  },
  {
    id: 'aliases',
    level: 'expert',
    label: 'Aliases: a caller’s tag for another one',
    summary:
      'An alias is a spelling callers send that stands for another locale. `register(tag, { aliases })` gives the spellings of a custom locale; `locales.alias(alias, target)` maps any tag to a standard or registered one: `zh-TW` to `zh-Hant-TW`, `en-Velo-Partner` to a custom locale. Both fill one table, matched in any case, on incoming tags only (`Accept-Language`, `accept`); texts, the call and `Content-Language` carry only the target. `alias` answers the target, canonical. An alias is unique in any case (`ZH-tw` after `zh-TW` is taken), never a registered tag and never its own target (`leyyo.i18n.duplicate-locale-alias`), made of subtags of 1 to 8 letters or digits (`leyyo.i18n.invalid-locale-alias`), and its target must exist (`leyyo.i18n.unknown-locale`). The package lists no aliases of its own. `locales.accept(tag)` is the `accept` of the language policy: the tag `find` gives, cut to its closest allowed form.',
    examples: [
      {
        id: 'locales-aliases',
        title: 'The spellings callers really send',
        intro:
          'Older Velo apps send `zh-TW`, and the partner’s kiosk sends a made-up `Velo-Partner`. Neither is a locale of their own; each is another spelling of one Velo speaks.',
        kind: 'run',
        logs: false,
        code: `// src/main.ts
import { locales } from '@leyyo/i18n-locale';

locales.alias('zh-TW', 'zh-Hant-TW');
locales.register('en-x-velo-partner', { parent: 'en' });
locales.alias('velo-partner', 'en-x-velo-partner');
locales.configure({ allowed: ['en', 'zh-Hant', 'en-x-velo-partner'] });

// accept() is what the language policy asks for one tag: the closest allowed form
out('zh-tw', locales.accept('zh-tw'));
out('kiosk', locales.accept('Velo-Partner'));
out('en-AU', locales.accept('en-AU'));
out('de', locales.accept('de'));`,
      },
    ],
    nest: "A map of `fallbacks` in the module options (`{ 'zh-*': 'zh' }`), matched by patterns on the language name only.",
  },
  {
    id: 'chain',
    level: 'expert',
    principles: ['dry'],
    label: 'Texts per locale and the fallback chain',
    summary:
      'A locale’s texts are a layer over its language, never a copy of it: a file next to the language files, named after the canonical tag (`assets/i18n/pt-BR.json`, `assets/i18n/en-x-velo-partner.json`), holding only the texts that differ. `locales.chain(locale)` lists where a text of a locale is looked for, best first: the locale, its parent’s chain when it has a registered parent, else its shorter forms, then the default locale of the application (`callLanguage.defaultLocale`) with its own shorter forms: `zh-Hant-TW` → `zh-Hant` → `zh` → `en`. `attach()` checks every text file first: a name that is not the canonical tag of a known locale (`pt-br.json`, an unregistered custom tag) would never be found, so it fails with `leyyo.i18n.locale-file` and a fix that names the file. Texts that change after a deploy come from a text server, a separate service (leyyo has none of its own), as further keys of a text’s languages (`{ "pt": "Código", "pt-BR": "Cód." }`), and the text client keeps them as they come; the chain reads them the same way. The files themselves and `texts.find` are the business of the texts page (Texts by FQN).',
    examples: [
      {
        id: 'locales-chain',
        title: 'Legal Brazilian over Brazilian over Portuguese',
        intro:
          'Legal wanted “Avaria” in the rental terms for Brazil, and only there. The translator had saved the Brazilian file as `pt-br.json`, which would never be found; `attach` names the fix at startup instead of a missing text weeks later. The text files are written to a temporary folder and registered as a package’s guard file does (hidden).',
        kind: 'run',
        logs: false,
        code: `${FS}
import { DeveloperError, callLanguage, packageGuard, runInScope } from '@leyyo/core';
import { texts } from '@leyyo/common-i18n';
import { locales } from '@leyyo/i18n-locale';

// hide-start
${PACKAGE}
// hide-end
// packages/terms-texts/assets/i18n: each locale holds only the texts that differ
const dir = packageWith('@velo/terms-texts', {
  en: { 'velo.terms.Rental': { deposit: 'Deposit', fee: 'Fee', damage: 'Damage' } },
  pt: { 'velo.terms.Rental': { deposit: 'Depósito', fee: 'Taxa', damage: 'Dano' } },
  'pt-br': { 'velo.terms.Rental': { deposit: 'Caução' } },
  'pt-BR-x-legal': { 'velo.terms.Rental': { damage: 'Avaria' } },
});

// src/main.ts
locales.register('pt-BR-x-legal');
try {
  locales.attach();
} catch (e) {
  out('fix', (e as DeveloperError).params['fix']);
}
renameSync(join(dir, 'assets', 'i18n', 'pt-br.json'), join(dir, 'assets', 'i18n', 'pt-BR.json')); // hide
texts.load(); // hide
locales.attach(); // after the rename

out('chain', locales.chain('pt-BR-x-legal'));

// src/rentals/rental-terms.ts, during a call in pt-BR-x-legal
await runInScope('rental', async () => {
  callLanguage.set('pt-BR-x-legal'); // hide
  const terms = {
    deposit: texts.find('velo.terms.Rental', 'deposit'),
    fee: texts.find('velo.terms.Rental', 'fee'),
    damage: texts.find('velo.terms.Rental', 'damage'),
  };
  out('terms', terms);
});`,
      },
    ],
    nest: 'One `fallbackLanguage`, or a pattern map of `fallbacks`; a regional file repeats every text of its language or the missing ones show as keys.',
  },
  {
    id: 'parent',
    level: 'expert',
    label: 'A parent replaces the shorter forms',
    summary:
      'Without a parent, a custom locale falls back to its own standard part: `tr-x-kiosk` → `tr` → the default. With `parent`, its chain is its parent’s chain instead, so a custom locale may sit under a region or under another custom locale: `en-x-velo-partner` with parent `en-GB` looks in `en-GB`, then `en`. The default locale ends every chain; `callLanguage.setDefault(tag)` at startup sets it through the language policy, so with the locales attached the default may be a full locale (`en-GB`), its language (`en`) the `callLanguage.default`.',
    examples: [
      {
        id: 'locales-parent',
        title: 'Where a kiosk and a partner look for a missing text',
        intro:
          'Velo’s default is British English. The Turkish kiosk has no parent, so it falls back through Turkish; the partner’s legal wording sits under the partner, which sits under British English.',
        kind: 'run',
        logs: false,
        code: `// src/main.ts
import { callLanguage } from '@leyyo/core';
import { locales } from '@leyyo/i18n-locale';

locales.register('tr-x-kiosk');
locales.register('en-x-velo-partner', { parent: 'en-GB' });
locales.register('en-x-velo-partner-legal', { parent: 'en-x-velo-partner' });
locales.attach();
callLanguage.setDefault('en-GB'); // a full locale; code that knows only languages reads 'en'

out('kiosk', locales.chain('tr-x-kiosk'));
out('partnerLegal', locales.chain('en-x-velo-partner-legal'));`,
      },
    ],
    nest: 'Fallbacks are a flat map of patterns to one language; a chain of three is written by hand.',
  },
  {
    id: 'call',
    level: 'expert',
    label: 'The language of a call',
    summary:
      'A call holds both: `callLanguage.set(tag)` of leyyo/core takes the tag the language policy accepts as the call’s locale and its language subtag as its language. Code that knows only languages keeps reading `callLanguage.value` (`zh`); texts (`texts.find`), error texts, the template helpers and `Content-Language` read `callLanguage.locale` (`zh-Hant-TW`), which is the language when no locale was set. Without this package the default policy takes ISO 639-1 languages only, so `pt-BR` becomes `pt` (its locale too). A call that set nothing reads the default language as both. With it a tag the policy does not accept (not allowed, malformed) fails `set` with `leyyo.core.language.invalid`; a middleware passes only what `negotiate` answered. `callLanguage.given` is the language the call set, `undefined` when it set none.',
    examples: [
      {
        id: 'locales-call',
        title: 'Old code reads the language, new code the locale',
        intro:
          'The rental receipts were written when Velo knew only languages, and they read `callLanguage.value`. The new station screens need the script too. A call from Taipei answers both, so nothing old has to change. `runInScope` stands for the call a transport opens.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/receipt.service.ts
import { callLanguage, runInScope } from '@leyyo/core';
import { locales } from '@leyyo/i18n-locale';

locales.alias('zh-TW', 'zh-Hant-TW'); // hide
locales.configure({ allowed: ['en', 'pt-BR', 'zh-Hant-TW'] }); // hide
locales.attach(); // hide

await runInScope('rental', async () => {
  callLanguage.set('zh-TW'); // what @CallerLanguage() does with the header
  const receipt = { language: callLanguage.value, textsIn: callLanguage.locale };
  out('receipt', receipt);
});`,
      },
    ],
    nest: '`I18nContext.current().lang` holds one string for the texts of nestjs-i18n; nothing else in the request knows it.',
  },
  {
    id: 'content-language',
    level: 'expert',
    label: 'Content-Language',
    summary:
      'One rule for every transport (2026-11-16): `Content-Language` names the locale of the texts an answer carries, `callLanguage.locale`, and is written only when there are such texts: an error whose message the error texts wrote (the process has error texts and the error is public, not a hidden 5xx), or a success answer of a call that has a language of its own (`callLanguage.given`; `/bikes/ok` with `tr` answers 204 with `tr-TR`). A call that set none answers in the default language and writes no header, so a cache never stores a default answer as if a caller had asked for it. leyyo/server-mono, graphql-mono, grpc-mono and websocket-mono each write it in their own place.',
    examples: [
      {
        id: 'locales-content-language',
        title: 'A bike in repair, in Turkish and in German',
        intro:
          'Velo speaks `en` and `tr-TR`. A Turkish rider who asks for a bike in repair reads why in Turkish, and the answer says so in `Content-Language`; a German rider reads English, and the header says that too. The Turkish error text comes from the `tr` file, written as in the chain example (hidden), and `request` stands for a client.',
        kind: 'run',
        logs: false,
        code: `${FS}
import { ConflictError, defineNamespace, ErrorDef, packageGuard } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { texts } from '@leyyo/common-i18n';
import { Controller, HttpServerHost } from '@leyyo/server';
import { CallerLanguage } from '@leyyo/caller-language';
import { Public } from '@leyyo/security';
import { testKit } from '@leyyo/test'; // hide
import { locales } from '@leyyo/i18n-locale';

const FQN = defineNamespace('velo.fleet');

// hide-start
${PACKAGE}
// hide-end
// src/fleet/bike-in-repair.error.ts
// The message is the default (English) text; the tr file below translates it, errorTexts.localize
// picks the caller's locale, and {{bikeId}} is filled in every language (see /error-classes/)
@ErrorDef(FQN, { message: 'Bike {{bikeId}} is in repair' })
class BikeInRepairError extends ConflictError {}

// assets/i18n/tr.json: { "velo.fleet.error": { "BikeInRepairError": "{{bikeId}} tamirde" } }
packageWith('@velo/fleet-texts', { tr: { 'velo.fleet.error': { BikeInRepairError: '{{bikeId}} tamirde' } } }); // hide
locales.configure({ allowed: ['en', 'tr-TR'] });
locales.attach();

// src/fleet/bike.controller.ts
@Controller({ path: '/bikes' })
@Public()
@CallerLanguage()
class BikeController {
  @Get('/b-17/unlock')
  unlock(): void {
    throw new BikeInRepairError({ bikeId: 'b-17' });
  }
}
// hide-start
const app = await testKit.app({ classes: [BikeController, HttpServerHost] });
const request = async (acceptLanguage: string) => {
  const answer = await app.inject({ method: 'GET', path: '/bikes/b-17/unlock', headers: { 'accept-language': acceptLanguage } });
  const body = answer.body as { message: string };
  return { status: answer.status, 'content-language': answer.headers['Content-Language'], message: body.message };
};
// hide-end

const turkish = await request('tr');
out('turkish', turkish);

const german = await request('de');
out('german', german);
await app.stop(); // hide`,
      },
    ],
    nest: 'Set by hand in an interceptor when at all; nothing ties it to the texts the answer carries.',
  },
  {
    id: 'format',
    level: 'guru',
    label: 'Formatting a custom locale',
    summary:
      '`Intl` takes the full locale of a call and ignores its private-use part: `pt-BR-x-legal` formats as `pt-BR`. A custom locale that should format like another one says so with its `parent`: `locales.format(tag)` gives the locale `Intl` formats it with, the registered parent’s (followed up the chain), else the tag’s standard part. The template helpers (`{{#date}}`, `{{#number}}`, `{{#money}}`) format in `callLanguage.locale`; code that formats by hand passes `locales.format(callLanguage.locale)`.',
    examples: [
      {
        id: 'locales-format',
        title: 'Prices for a Swiss partner who writes in English',
        intro:
          'The Swiss partner’s riders read English texts but expect prices and dates written the Swiss way. `Intl` knows nothing of a private-use tag, so the partner’s parent says how it formats.',
        kind: 'run',
        logs: false,
        code: `// src/billing/price-label.ts
import { locales } from '@leyyo/i18n-locale';

locales.register('en-x-velo-partner', { parent: 'de-CH' }); // in main.ts

function invoiceLine(locale: string, amount: number, endedAt: Date): string {
  const formatAs = locales.format(locale); // the parent's locale, which Intl knows
  const price = new Intl.NumberFormat(formatAs, { style: 'currency', currency: 'EUR' }).format(amount);
  const day = new Intl.DateTimeFormat(formatAs, { dateStyle: 'medium', timeZone: 'UTC' }).format(endedAt);
  return day + '  ' + price;
}

const line = invoiceLine('en-x-velo-partner', 1234.5, new Date('2026-11-25T14:30:00Z'));
out('line', line);`,
      },
    ],
    nest: 'Formatting is outside nestjs-i18n; each service passes the language to `Intl` and a custom name breaks it.',
  },
  {
    id: 'startup',
    level: 'guru',
    principles: ['fail-fast'],
    label: 'Set at startup, sealed at the first call',
    summary:
      'Locales are set once, before the server listens: the first negotiation, `accept`, `chain` or text lookup seals them, and a later `register`, `alias` or `configure` fails with `leyyo.i18n.locale-late`, since calls already answered with the locales of that time and a change would make calls disagree. `configure` replaces its settings as a whole; an allowed locale must be standard or registered first (`leyyo.i18n.unknown-locale`). `attach` is one language policy per process: a second policy is `leyyo.core.language-policy.repeated`. In tests, `testResets.$testRun()` of `@leyyo/core` brings the locales back to the start (`locales.$testReset()`: every locale, alias and setting, the policy and the fallback chain), so each test sets its own.',
    examples: [
      {
        id: 'locales-startup',
        title: 'A kiosk locale registered too late',
        intro:
          'Someone added the kiosk locale in the kiosk module’s first request, so it appeared on one pod and not on the others. leyyo seals the locales at the first call, so the mistake shows up on the first try instead.',
        kind: 'run',
        logs: false,
        code: `// src/kiosk/kiosk.service.ts
import { DeveloperError } from '@leyyo/core';
import { locales } from '@leyyo/i18n-locale';

locales.configure({ allowed: ['en', 'tr'] }); // main.ts
locales.negotiate('tr-TR'); // the first call of the service; the locales are sealed now

try {
  locales.register('tr-x-kiosk');
} catch (e) {
  out('fix', (e as DeveloperError).params['fix']);
}`,
      },
    ],
    nest: 'The module options are read once at bootstrap; nothing stops code from changing them later.',
  },
];

/** The members of `locales`. */
export const LOCALE_MEMBERS = [
  {
    member: 'register(tag, options?)',
    what: 'registers a custom locale (`-x-` form) with its `parent` and `aliases`; answers its canonical tag',
  },
  {
    member: 'alias(alias, target)',
    what: 'a tag callers send for a standard or registered locale; answers the target, canonical',
  },
  {
    member: 'configure({ allowed })',
    what: 'the locales the service speaks; replaces the settings',
  },
  {
    member: 'attach()',
    what: 'checks the text file names, then makes the locales the language policy and the fallback chain of `texts`',
  },
  {
    member: 'find(tag)',
    what: 'the canonical tag a caller’s tag stands for; `undefined` when malformed',
  },
  { member: 'accept(tag)', what: '`find`, cut to the closest allowed form; the policy’s `accept`' },
  {
    member: 'negotiate(header)',
    what: '`{ locale, language }` for an `Accept-Language` value, or `undefined`',
  },
  { member: 'chain(locale)', what: 'where a text of the locale is looked for, best first' },
  { member: 'format(locale)', what: 'the locale `Intl` formats it with' },
  { member: 'registered', what: 'the custom locales, canonical, in the order of registration' },
  {
    member: 'allowed',
    what: 'the allowed locales, canonical; `undefined` when every locale is taken',
  },
  { member: '$testReset()', what: 'only for tests: forgets every locale and setting' },
] as const;

/** The developer errors of `@leyyo/i18n-locale` and the one of the core it meets. */
export const LOCALE_DEV_ERRORS = [
  {
    key: 'leyyo.i18n.invalid-locale',
    when: '`register` of a tag without a private-use part: malformed (`en-Foo-Bar`; the fix gives `en-x-foo-bar`) or standard (`pt-BR`)',
  },
  {
    key: 'leyyo.i18n.duplicate-locale',
    when: 'a tag registered before, in any spelling, or one that is an alias already',
  },
  {
    key: 'leyyo.i18n.invalid-locale-alias',
    when: 'an alias that is not made of subtags of 1 to 8 letters or digits',
  },
  {
    key: 'leyyo.i18n.duplicate-locale-alias',
    when: 'an alias that is taken, a registered tag or its own target',
  },
  {
    key: 'leyyo.i18n.unknown-locale',
    when: 'a parent, an allowed locale or an alias target that is neither standard nor registered',
  },
  {
    key: 'leyyo.i18n.locale-late',
    when: '`register`, `alias` or `configure` after the first negotiation, `accept`, `chain` or text lookup',
  },
  {
    key: 'leyyo.i18n.locale-file',
    when: '`attach` with a text file not named after the canonical tag of a known locale',
  },
  {
    key: 'leyyo.core.language-policy.repeated',
    when: '`attach` when another language policy is in use',
  },
  {
    key: 'leyyo.core.language.invalid',
    when: '`callLanguage.set` of a tag the policy does not accept',
  },
] as const;
