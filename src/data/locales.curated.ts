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

const FS = `import { mkdirSync, mkdtempSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';`;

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
      'leyyo/core knows languages only: the 183 two-letter codes of ISO 639-1 (`LanguageCode`), so `tr-TR` is `tr` for it. `@leyyo/i18n-locale` adds locales on top: a standard BCP 47 tag (`pt-BR`, `zh-Hant`, `sr-Latn-RS`) is taken without registering and written canonical with `Intl.Locale`: the language lower case, the script title case, the region upper case, a private-use part lower case, `_` read as `-`. `locales.find(tag)` gives the canonical tag a caller’s tag stands for, `undefined` for one that is no tag at all; the deprecated ISO 639 codes (`iw`, `in`, `ji`) come out as their current ones (`he`, `id`, `yi`) without an alias. A custom tag nobody registered stands for its standard part (`en-x-foo-bar` is `en`). Without `allowed`, `locales.negotiate` takes the caller’s first choice as it is, and answers `undefined` when nothing was sent.',
    examples: [
      {
        id: 'locales-tags',
        title: 'What callers send, and what the service keeps',
        intro: 'Nothing is registered or configured: only the standard tags are known.',
        kind: 'run',
        logs: false,
        code: `import { locales } from '@leyyo/i18n-locale';

out('pt-br', locales.find('pt-br'));
out('ZH-hant-tw', locales.find('ZH-hant-tw'));
out('sr_latn_rs', locales.find('sr_latn_rs'));
out('iw', locales.find('iw'));
out('not a tag', locales.find('not a tag'));

const choice = locales.negotiate('zh-hant-tw, en;q=0.5');
out('choice', choice);`,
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
        title: 'The wording of a bike-sharing partner',
        intro:
          'Velo shows a partner’s own words to its riders; the partner’s app sends `en-Velo-Partner`.',
        kind: 'run',
        logs: false,
        code: `import { locales } from '@leyyo/i18n-locale';

const tag = locales.register('en-x-velo-partner', { parent: 'en-GB', aliases: ['en-Velo-Partner'] });
out('tag', tag);
out('registered', locales.registered);
out('EN-VELO-PARTNER', locales.find('EN-VELO-PARTNER'));`,
      },

      {
        id: 'locales-custom-refused',
        title: 'Registering the spelling the app sends',
        intro:
          '`en-Velo-Partner` is well-formed BCP 47 (the script `Velo`, the variant `partner`), so it is a standard tag and needs no registration; the custom locale is the `-x-` form, with this spelling as its alias.',
        kind: 'run',
        logs: false,
        code: `import { DeveloperError } from '@leyyo/core';
import { locales } from '@leyyo/i18n-locale';

try {
  locales.register('en-Velo-Partner');
} catch (e) {
  const error = e as DeveloperError;
  out('message', error.message);
  out('fix', error.params['fix']);
}`,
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
      '`locales.attach()`, once at startup after the registrations, puts two things in place. It makes the locales the language policy of leyyo/core (`languagePolicy.use`), the one contract every transport asks: the caller middleware (`@CallerLanguage()` of `@leyyo/caller-language`) negotiates `Accept-Language` with it and sets the call’s language with `callLanguage.set`, so HTTP, GraphQL, gRPC and WebSocket take the locales without knowing this package. And it gives `texts` of `@leyyo/common-i18n` the fallback chain of each locale (`texts.useFallback`). `locales.configure({ allowed })` lists the locales the service speaks; a caller gets the closest of them. A caller’s `pt-PT` gets `pt-BR`, and the partner app’s `en-Velo-Partner` gets `en-x-velo-partner`. When the caller asks for nothing the service speaks, the call sets no language (`callLanguage.given` is `undefined`): it runs in the default one and its success answer carries no `Content-Language`.',
    examples: [
      {
        id: 'locales-attach',
        title: 'A rider in Istanbul and one in Taipei',
        intro:
          'The handler answers the language and the locale of its call; the answer’s `Content-Language` names the locale of the texts it carries.',
        kind: 'run',
        logs: false,
        code: `import { callLanguage, Field, Output } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { CallerLanguage } from '@leyyo/caller-language';
import { Public } from '@leyyo/security';
import { testKit } from '@leyyo/test';
import { locales } from '@leyyo/i18n-locale';

// main.ts, before the application starts
locales.register('en-x-velo-partner', { parent: 'en', aliases: ['en-Velo-Partner'] });
locales.alias('zh-TW', 'zh-Hant-TW');
locales.configure({ allowed: ['en', 'tr', 'pt-BR', 'zh-Hant', 'en-x-velo-partner'] });
locales.attach();

class CallLanguageDto {
  @Field('leyyo.core.PlainText') language!: string;
  @Field('leyyo.core.PlainText') locale!: string;
}

@Controller({ path: '/stations' })
@Public()
@CallerLanguage()
class StationController {
  @Get()
  @Output(CallLanguageDto)
  language(): CallLanguageDto {
    return { language: callLanguage.value, locale: callLanguage.locale };
  }
}

const app = await testKit.app({ classes: [StationController, HttpServerHost] });

const istanbul = await app.inject({ method: 'GET', path: '/stations', headers: { 'accept-language': 'tr-TR,en;q=0.8' } });
out('istanbul', istanbul.body);

const taipei = await app.inject({ method: 'GET', path: '/stations', headers: { 'accept-language': 'zh-TW' } });
out('taipei', taipei.body);
out('Content-Language', taipei.headers['Content-Language']);

const zurich = await app.inject({ method: 'GET', path: '/stations', headers: { 'accept-language': 'de-CH, fr;q=0.5' } });
out('zurich', zurich.body);
out('Content-Language', zurich.headers['Content-Language']);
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
        title: 'Headers against five locales',
        intro:
          'The service speaks English, Turkish, Brazilian Portuguese, Traditional Chinese and Serbian in Latin script.',
        kind: 'run',
        logs: false,
        code: `import { locales } from '@leyyo/i18n-locale';

locales.configure({ allowed: ['en', 'tr', 'pt-BR', 'zh-Hant', 'sr-Latn'] });

out('tr-TR,en;q=0.8', locales.negotiate('tr-TR,en;q=0.8')?.locale);
out('en;q=0.5, tr', locales.negotiate('en;q=0.5, tr')?.locale);
out('pt-PT', locales.negotiate('pt-PT')?.locale);
out('zh-CN, en;q=0.1', locales.negotiate('zh-CN, en;q=0.1')?.locale);
out('sr, sr-Latn-RS;q=0.3', locales.negotiate('sr, sr-Latn-RS;q=0.3')?.locale);
out('tr;q=0, en;q=0.2', locales.negotiate('tr;q=0, en;q=0.2')?.locale);
out('de-CH, fr;q=0.5', locales.negotiate('de-CH, fr;q=0.5')?.locale);`,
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
        title: 'Taiwan and a partner’s spelling',
        intro: 'With an allowed list, `accept` cuts a tag to the closest allowed form.',
        kind: 'run',
        logs: false,
        code: `import { locales } from '@leyyo/i18n-locale';

locales.alias('zh-TW', 'zh-Hant-TW');
locales.register('en-x-velo-partner', { parent: 'en' });
locales.alias('velo-partner', 'en-x-velo-partner');
locales.configure({ allowed: ['en', 'zh-Hant', 'en-x-velo-partner'] });

out('zh-tw', locales.accept('zh-tw'));
out('Velo-Partner', locales.accept('Velo-Partner'));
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
        title: 'A legal wording over Brazilian over Portuguese',
        intro:
          'The text files of a package are written to a temporary folder and registered as its guard file does (hidden). The Brazilian file was saved as `pt-br.json`; `attach` names the fix, and after the rename each text comes from the first locale of its chain.',
        kind: 'run',
        logs: false,
        code: `${FS}
import { DeveloperError, callLanguage, packageGuard, runInScope } from '@leyyo/core';
import { texts } from '@leyyo/common-i18n';
import { locales } from '@leyyo/i18n-locale';

// hide-start
${PACKAGE}
// hide-end
const dir = packageWith('@velo/terms-texts', {
  en: { 'velo.terms.Rental': { deposit: 'Deposit', fee: 'Fee', damage: 'Damage' } },
  pt: { 'velo.terms.Rental': { deposit: 'Depósito', fee: 'Taxa', damage: 'Dano' } },
  'pt-br': { 'velo.terms.Rental': { deposit: 'Caução' } },
  'pt-BR-x-legal': { 'velo.terms.Rental': { damage: 'Avaria' } },
});
locales.register('pt-BR-x-legal');
try {
  locales.attach();
} catch (e) {
  out('fix', (e as DeveloperError).params['fix']);
}

renameSync(join(dir, 'assets', 'i18n', 'pt-br.json'), join(dir, 'assets', 'i18n', 'pt-BR.json'));
texts.load();
locales.attach();

out('chain', locales.chain('pt-BR-x-legal'));
await runInScope('rental', async () => {
  callLanguage.set('pt-BR-x-legal');
  out('deposit', texts.find('velo.terms.Rental', 'deposit'));
  out('fee', texts.find('velo.terms.Rental', 'fee'));
  out('damage', texts.find('velo.terms.Rental', 'damage'));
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
        title: 'Chains, with and without a parent',
        intro: 'The default of the application is British English.',
        kind: 'run',
        logs: false,
        code: `import { callLanguage } from '@leyyo/core';
import { locales } from '@leyyo/i18n-locale';

locales.register('tr-x-kiosk');
locales.register('en-x-velo-partner', { parent: 'en-GB' });
locales.register('en-x-velo-partner-legal', { parent: 'en-x-velo-partner' });
locales.attach();
callLanguage.setDefault('en-GB');

out('default', callLanguage.default);
out('defaultLocale', callLanguage.defaultLocale);
out('tr-x-kiosk', locales.chain('tr-x-kiosk'));
out('en-x-velo-partner-legal', locales.chain('en-x-velo-partner-legal'));`,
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
        title: 'The language of a call from Taipei',
        intro: '`runInScope` stands for a call; a transport sets the language from the header.',
        kind: 'run',
        logs: false,
        code: `import { callLanguage, runInScope } from '@leyyo/core';
import { locales } from '@leyyo/i18n-locale';

locales.alias('zh-TW', 'zh-Hant-TW');
locales.configure({ allowed: ['en', 'pt-BR', 'zh-Hant-TW'] });
locales.attach();

await runInScope('rental', async () => {
  callLanguage.set('zh-TW');
  out('language', callLanguage.value);
  out('locale', callLanguage.locale);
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
          'The service speaks `en` and `tr-TR`, so a caller’s `tr` is `tr-TR`; the Turkish text of the error comes from the `tr` file through the chain. The text file is written as in the chain example (hidden).',
        kind: 'run',
        logs: false,
        code: `${FS}
import { ConflictError, defineNamespace, ErrorDef, packageGuard } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { texts } from '@leyyo/common-i18n';
import { Controller, HttpServerHost } from '@leyyo/server';
import { CallerLanguage } from '@leyyo/caller-language';
import { Public } from '@leyyo/security';
import { testKit } from '@leyyo/test';
import { locales } from '@leyyo/i18n-locale';

const FQN = defineNamespace('velo.fleet');

// hide-start
${PACKAGE}
// hide-end
@ErrorDef(FQN, { message: 'Bike {{bikeId}} is in repair' })
class BikeInRepairError extends ConflictError {}

packageWith('@velo/fleet-texts', { tr: { 'velo.fleet.error': { BikeInRepairError: '{{bikeId}} tamirde' } } });
locales.configure({ allowed: ['en', 'tr-TR'] });
locales.attach();

@Controller({ path: '/bikes' })
@Public()
@CallerLanguage()
class BikeController {
  @Get('/ok')
  ok(): void {}
  @Get('/repair')
  repair(): void {
    throw new BikeInRepairError({ bikeId: 'b-17' });
  }
}

const app = await testKit.app({ classes: [BikeController, HttpServerHost] });

const turkish = await app.inject({ method: 'GET', path: '/bikes/repair', headers: { 'accept-language': 'tr' } });
out('status', turkish.status);
out('Content-Language', turkish.headers['Content-Language']);
out('message', (turkish.body as { message: string }).message);

const german = await app.inject({ method: 'GET', path: '/bikes/repair', headers: { 'accept-language': 'de' } });
out('Content-Language', german.headers['Content-Language']);
out('message', (german.body as { message: string }).message);

const plain = await app.inject({ method: 'GET', path: '/bikes/ok' });
out('Content-Language', plain.headers['Content-Language']);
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
        title: 'A price and a date for a partner',
        intro: 'The date is fixed and in UTC, so the output is the same everywhere.',
        kind: 'run',
        logs: false,
        code: `import { locales } from '@leyyo/i18n-locale';

locales.register('pt-BR-x-legal');
locales.register('en-x-velo-partner', { parent: 'de-CH' });
const endedAt = new Date(Date.UTC(2026, 10, 25, 14, 30));

const legal = locales.format('pt-BR-x-legal');
out('legal', legal);
out('price', new Intl.NumberFormat(legal, { style: 'currency', currency: 'EUR' }).format(1234.5));

const partner = locales.format('en-x-velo-partner');
out('partner', partner);
out('price', new Intl.NumberFormat(partner, { style: 'currency', currency: 'EUR' }).format(1234.5));
out('date', new Intl.DateTimeFormat(partner, { dateStyle: 'medium', timeZone: 'UTC' }).format(endedAt));`,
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
        title: 'A registration after the first call',
        intro: 'A negotiation is the first call; nothing is registered after it.',
        kind: 'run',
        logs: false,
        code: `import { DeveloperError } from '@leyyo/core';
import { locales } from '@leyyo/i18n-locale';

locales.configure({ allowed: ['en', 'tr'] });
out('first call', locales.negotiate('tr-TR'));

try {
  locales.register('tr-x-kiosk');
} catch (e) {
  const error = e as DeveloperError;
  out('message', error.message);
  out('fix', error.params['fix']);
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
