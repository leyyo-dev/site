/**
 * The texts page (`/texts/`), in four parts: the text files of a package, the stereotypes
 * that have texts, errors in the language of the call; the layers that override, the entries of a
 * root and the checks; the fallback chain and a text source of your own. The examples write the
 * text files of a small package into a temporary folder and read them with `@leyyo/common-i18n`,
 * as they are. Each example's code is shown as it is written here and run as it is by
 * `npm run examples:generate texts` (`commands/examples.cjs`); its outputs go into
 * `texts.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

/** The imports of the stand-ins, hidden on the page. */
const FS = `// hide-start
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { packageGuard } from '@leyyo/core';
// hide-end`;

/**
 * Writes the text files of a package and registers it, as its guard file does; hidden on the page,
 * where each intro says that `packageWith` stands for an installed package with these files.
 */
const PACKAGE = `// hide-start
function packageWith(name: string, files: Record<string, unknown>): string {
  const dir = mkdtempSync(join(tmpdir(), 'velo-'));
  mkdirSync(join(dir, 'assets', 'i18n'), { recursive: true });
  for (const [language, roots] of Object.entries(files)) writeFileSync(join(dir, 'assets', 'i18n', \`\${language}.json\`), JSON.stringify(roots));
  packageGuard.register(name, pathToFileURL(join(dir, 'guard.js')).href); // src/guard.ts: packageGuard.register(name, import.meta.url)
  texts.load();
  return dir;
}
// hide-end`;

export const TEXTS_SECTIONS: readonly PiiSink[] = [
  {
    id: 'files',
    principles: ['separation-of-concerns'],
    level: 'build',
    label: 'The text files of a package',
    summary:
      "No text a person reads is written in the code. Every package ships its texts in `src/assets/i18n/{language}.json` (the build copies them to `dist/assets/i18n`), one root per thing they belong to, named by its FQN: `velo.rentals.BikeKind` for the values of a literal, `velo.rentals.error` for the errors of the package. A package gives the URL of its guard file when it registers (`packageGuard.register(name, import.meta.url)`), so its folder is found wherever it is installed. `texts.find(root, key, { language })` of `@leyyo/common-i18n` reads one; a language falls back to its base language (`tr-TR` → `tr`) and nothing further, so a missing text is `undefined`, never a text of another language. A text that goes to a person (the subject of a mail, a label) is read with `texts.show(root, key)` instead: the text of the default language when the call's has none, and one warning per text and language (`a text is missing in the language of the call`), so nothing goes out untranslated without a line in the logs (since `@leyyo/common-i18n` 2.0.63). An application with text files of its own serves only their languages and the default one: a caller asking for another language (`Accept-Language: de-DE` with no `de.json`) gets the default language, its texts, its formats and its `Content-Language`, instead of English texts in German formats (since 2.0.64). A number in `params.count` picks the plural form: `left#one`, `left#few`, `left#many`, ... by `Intl.PluralRules` of the language, else `left#other`, else the key itself, so `texts.show('velo.shop.Stock', 'left', { params: { count: 5 } })` gives `5 bikes left` with no plural code in the application (since 2.0.65). Turkish needs only `#other`; Polish takes all four.",
    examples: [
      {
        id: 'texts-files',
        title: 'The bike filter, in the rider’s language',
        intro:
          'Velo opened in Izmir, and the bike filter had to speak Turkish. The translator did the city and cargo bikes first, so the Turkish file holds only those; a phone set to `tr-TR` finds them under `tr`, and what is not translated yet is `undefined`, never an English text slipped in, so the screen decides what to show. `packageWith` stands for an installed package whose `src/assets/i18n` holds these files.',
        kind: 'run',
        logs: false,
        code: `${FS}
import { texts } from '@leyyo/common-i18n';

${PACKAGE}

packageWith('@velo/rentals-texts', {
  en: { 'velo.rentals.BikeKind': { city: 'City bike', cargo: 'Cargo bike', 'e-bike': 'E-bike' } },
  tr: { 'velo.rentals.BikeKind': { city: 'Şehir bisikleti', cargo: 'Yük bisikleti' } },
});

// src/bikes/bike-filter.ts: the label of each chip, in the language of the phone
const label = (kind: string, language: string) => texts.find('velo.rentals.BikeKind', kind, { language });

out("label('cargo', 'tr-TR')", label('cargo', 'tr-TR')); // tr-TR falls back to tr
out("label('e-bike', 'tr')", label('e-bike', 'tr')); // not translated yet
out("label('city', 'de')", label('city', 'de')); // no German file at all`,
      },
    ],
    nest: "`nestjs-i18n` with JSON files per language and keys chosen by hand (`t('bikes.cargo')`); nothing ties a key to the class or value it belongs to.",
  },
  {
    id: 'stereotypes',
    principles: ['single-source'],
    level: 'build',
    label: 'What has texts, and under which name',
    summary:
      'The name of a text is never made up: it is the FQN of what it belongs to, so the stereotypes that have texts find their own. An error class is the key `BikeLockedError` under `<package FQN>.error`; the values of a literal or an enum are keys under the literal’s FQN; the fields and actions of an entity, and its meta (`meta.title`), are under the entity’s FQN, nested objects being dotted keys. A text takes params (`{{bikeId}}`), and a variation is a key of its own (`city#hint`, `city#short`) that never falls back to the plain text, so a missing hint shows as missing instead of repeating the label.',
    examples: [
      {
        id: 'texts-stereotypes',
        title: 'The station screen: a state, its hint, and an error',
        intro:
          'The station screen shows the state of each bike with a hint under it, the title of the page, and the error when a bike is locked by someone else. Nobody had to invent a key: each root is the FQN of what the text belongs to. The `repair` state has no hint yet, and it stays missing instead of repeating the label under itself. `packageWith` stands for an installed package whose `src/assets/i18n` holds these files.',
        kind: 'run',
        logs: false,
        code: `${FS}
import { texts } from '@leyyo/common-i18n';

${PACKAGE}

packageWith('@velo/fleet-texts', {
  en: {
    'velo.fleet.BikeState': { parked: 'Parked', 'parked#hint': 'Locked at a station, free to rent', repair: 'In repair' },
    'velo.fleet.Bike': { station: 'Station', meta: { title: 'Bike', plural: 'Bikes' } },
    'velo.fleet.error': { BikeLockedError: 'Bike {{bikeId}} is locked by {{lockedBy}}' },
  },
});

// src/stations/station-screen.ts
const en = { language: 'en' };
const parked = { label: texts.find('velo.fleet.BikeState', 'parked', en), hint: texts.find('velo.fleet.BikeState', 'parked#hint', en) };
out('parked', parked);
out("texts.find('velo.fleet.BikeState', 'repair#hint', en)", texts.find('velo.fleet.BikeState', 'repair#hint', en)); // nobody wrote it yet
out("texts.find('velo.fleet.Bike', 'meta.plural', en)", texts.find('velo.fleet.Bike', 'meta.plural', en)); // the page title

const locked = texts.find('velo.fleet.error', 'BikeLockedError', { language: 'en', params: { bikeId: 'b-17', lockedBy: 'r-41' } });
out('locked', locked);`,
      },
    ],
    nest: 'Keys are strings chosen per call site; an error carries its message in code, translated (if at all) by a filter written for it.',
  },
  {
    id: 'errors',
    level: 'build',
    label: 'Errors in the language of the call',
    summary:
      'Importing `@leyyo/common-i18n` makes it the source of error texts of `@leyyo/core`: an error is written with the text of its class, in the language of the call (`callLanguage`, set from `Accept-Language` by the caller packages and carried to the services it calls). The class is the key and the params fill the text; without a text in that language the message of `@ErrorDef` is used, so an answer is never empty. The same error answers in Turkish to one caller and in English to another. An error told in another language than the call’s is warned about once per text and language (`@leyyo/common-i18n` 2.0.60): when another language of the chain has its text, or when a file has it but no language of the chain does. An error whose text is in no file stays quiet, since the message of its class is its text.',
    examples: [
      {
        id: 'texts-errors',
        title: 'One locked bike, explained to two riders',
        intro:
          'Two riders tap the same bike: one from a phone in Turkish, one from a tourist’s phone in English. The service throws one error; each rider reads it in their own language. The application has a Turkish text for it, and English falls back to the message of `@ErrorDef`, so no answer is ever empty. `runInScope` stands for one call each, and `packageWith` for an installed package whose `src/assets/i18n` holds these files.',
        kind: 'run',
        logs: false,
        code: `${FS}
import { callLanguage, ConflictError, defineNamespace, ErrorDef, errorTexts, runInScope } from '@leyyo/core';
import { texts } from '@leyyo/common-i18n';

const FQN = defineNamespace('velo.locks');

${PACKAGE}

packageWith('@velo/locks-texts', { tr: { 'velo.locks.error': { BikeHeldError: '{{bikeId}} başka bir kiralamada' } } });

@ErrorDef(FQN, { message: 'Bike {{bikeId}} is in another rental' }) // the default text; the Turkish one comes from velo.locks.error in tr.json
class BikeHeldError extends ConflictError {}

const error = new BikeHeldError({ bikeId: 'b-17' });
await runInScope('test', async () => {
  callLanguage.set('tr-TR'); // done by the caller packages, from Accept-Language
  out('errorTexts.localize(error)', errorTexts.localize(error)); // the Turkish rider
});
await runInScope('test', async () => {
  callLanguage.set('en-GB');
  out('errorTexts.localize(error)', errorTexts.localize(error)); // the tourist
});`,
      },
    ],
    nest: 'An exception filter per project that looks up `nestjs-i18n` keys for the exceptions it knows.',
  },
  {
    id: 'layers',
    principles: ['12f-3'],
    level: 'scale',
    label: 'Layers: the application, a text server, a change while running',
    summary:
      'Texts are read in layers, a later one winning: the packages in the order they registered, the application’s own `assets/i18n`, text servers (`texts.useRemote(source)`, `texts.loadRemote()`), and changes applied while running (`texts.ota.apply(language, entries, { actor })`). So an application words a platform text its own way without forking the package, a translator fixes a text on the server without a deploy, and an operator corrects a typo at once. `texts.watch()` reads the files again when one changes, as when Kubernetes updates a ConfigMap.',
    examples: [
      {
        id: 'texts-layers',
        title: 'Who gets to change the words on the station screen',
        intro:
          'The platform package says a station is “Full”. Velo’s product owner wanted “No free dock”, without forking the package; the translator fixed the night text on the text server, no deploy; and on launch day an operator reworded “Open” while the service ran. Each layer overrides only the texts it has, so “No free dock” survives the later ones. `packageWith` stands for an installed package whose `src/assets/i18n` holds these files, and a temporary folder (`app`) for the application’s `dist/assets`.',
        kind: 'run',
        logs: false,
        code: `${FS}
import { packageAssets } from '@leyyo/core';
import { texts } from '@leyyo/common-i18n';

${PACKAGE}

packageWith('@velo/stations-texts', { en: { 'velo.stations.State': { full: 'Full', closed: 'Closed', open: 'Open' } } });
const stateText = (key: string) => texts.find('velo.stations.State', key, { language: 'en' });
out("stateText('full')", stateText('full')); // the package's own wording

// hide-start
const app = mkdtempSync(join(tmpdir(), 'velo-app-'));
mkdirSync(join(app, 'i18n'));
writeFileSync(join(app, 'i18n', 'en.json'), JSON.stringify({ 'velo.stations.State': { full: 'No free dock' } }));
// hide-end
packageAssets.useAppDir(app); // the application's dist/assets: its i18n/en.json words "full" its own way
texts.load();
out("stateText('full')", stateText('full'));

texts.useRemote({ name: 'text-server', load: async () => ({ en: { 'velo.stations.State': { closed: 'Closed for the night' } } }) });
await texts.loadRemote();
out("stateText('closed')", stateText('closed')); // the translator's fix

texts.ota.apply('en', { 'velo.stations.State': { open: 'Open, docks free' } }, { actor: 'ops' }); // launch day
out("stateText('open')", stateText('open'));
out("stateText('full')", stateText('full')); // still the application's`,
      },
    ],
    nest: 'Translations are files of the application; a change needs a deploy, or a custom loader written for it.',
  },
  {
    id: 'entries',
    level: 'scale',
    label: 'Every text of a root',
    summary:
      '`texts.entries(root)` lists every text of a root in the language of the call: the labels of a literal’s values for a select box, the texts of an entity for a form. Each comes from the best language of the fallback chain, so with a chain that ends in the default language (`texts.useFallback`, which `@leyyo/i18n-locale` sets) a list stays complete while a translation is in progress; without one it holds only what is translated. `texts.languages` tells which languages have files. A text value is always a string: there are no plural texts in this phase, neither ICU MessageFormat nor an object of forms per plural category. A text that differs by a count is written as Mustache conditions over the count (`{{#isOne}}...{{/isOne}}`), with the count’s cases given by the caller.',
    examples: [
      {
        id: 'texts-entries',
        title: 'A frame size picker that is only half translated',
        intro:
          'The frame size picker of the rental form lists every size, and the Turkish file had only two of three. Without a fallback chain the Turkish rider could not pick a large frame at all; with a chain that ends in English the list is complete while the translation catches up. `runInScope` stands for a call, and `packageWith` for an installed package whose `src/assets/i18n` holds these files.',
        kind: 'run',
        logs: false,
        code: `${FS}
import { callLanguage, runInScope } from '@leyyo/core';
import { texts } from '@leyyo/common-i18n';

${PACKAGE}

packageWith('@velo/catalog-texts', {
  en: { 'velo.catalog.Frame': { small: 'Small', medium: 'Medium', large: 'Large' } },
  tr: { 'velo.catalog.Frame': { small: 'Küçük', medium: 'Orta' } },
});
out('texts.languages', texts.languages);
await runInScope('test', async () => {
  callLanguage.set('tr'); // a Turkish rider
  out("texts.entries('velo.catalog.Frame')", texts.entries('velo.catalog.Frame')); // no large frame to pick

  texts.useFallback((language) => [language, 'en']); // set once at the start, normally by @leyyo/i18n-locale
  out("texts.entries('velo.catalog.Frame')", texts.entries('velo.catalog.Frame'));
  texts.useFallback(undefined); // hide
});`,
      },
    ],
    nest: 'No counterpart; the keys of a list are repeated in the template.',
  },
  {
    id: 'checks',
    principles: ['fail-fast'],
    level: 'scale',
    label: 'A missing text is found before it is missed',
    summary:
      'An exported error class with an FQN and no English text is warned about in the editor (`leyyo.i18n.error-text` of `@leyyo/cli-ts`), with a fix that writes the message of `@ErrorDef` into `en.json` in the order of the keys; `leyyo doctor` finds the same from the manifest (`txt.1.5`), with literals and enums whose values lack a text. A broken text file (a value that is not a text) stops the start of the application with a developer error, not the first lookup in production. A key that is in no file is not warned about, since a text server may bring it.',
    examples: [
      {
        id: 'texts-checks',
        title: 'A size that became a number in a merge',
        intro:
          'A merge of the sizes package left `7` where the text “Large” belonged. Nobody noticed in review, but the application did not start: the files are read at the start, and the error names the file and the key, so the fix is one line, not a blank label in production. The folder of the package is shown as `<package>`.',
        kind: 'run',
        logs: false,
        code: `${FS}
import { DeveloperError } from '@leyyo/core';
import { texts } from '@leyyo/common-i18n';

// hide-start
const dir = mkdtempSync(join(tmpdir(), 'velo-'));
const file = join(dir, 'assets', 'i18n', 'en.json');
mkdirSync(join(dir, 'assets', 'i18n'), { recursive: true });
writeFileSync(file, JSON.stringify({ 'velo.sizes.Size': { small: 'Small', large: 7 } }));
packageGuard.register('@velo/sizes-texts', pathToFileURL(join(dir, 'guard.js')).href);
// hide-end
// src/main.ts: part of what the start runs
try { // hide
texts.load(); // reads the files of every package; a broken one stops the start here
} catch (e) { out('the start stops with', \`\${(e as DeveloperError).name}: \${(e as DeveloperError).message.replace(dir, '<package>')}\`); } // hide
// hide-start
writeFileSync(file, JSON.stringify({ 'velo.sizes.Size': { small: 'Small', large: 'Large' } }));
texts.load();
// hide-end`,
      },
    ],
    nest: 'A missing key shows as the key itself in production.',
  },
  {
    id: 'fallback',
    level: 'extend',
    label: 'Regions, scripts and the fallback chain',
    summary:
      'By default a language falls back to its base and stops. `texts.useFallback((language) => [...])` gives the languages to look in, best first; `@leyyo/i18n-locale` of leyyo/i18n-mono sets it for regions, scripts and custom locales (`pt-BR-x-legal` → `pt-BR` → `pt` → the default language), each a file of its own holding only what differs from its parent. A Brazilian legal wording overrides two texts and inherits the rest.',
    examples: [
      {
        id: 'texts-fallback',
        title: 'The rental terms in Brazil, as the lawyers want them',
        intro:
          'Velo’s lawyers in São Paulo asked for one word of the rental terms to be theirs (`Avaria` for damage), and Brazilian riders say `Caução` for the deposit. Without a chain the legal wording falls back to its base language `pt`, skipping `pt-BR` and its `Caução`; the chain finds each text where it is. `packageWith` stands for an installed package whose `src/assets/i18n` holds these files.',
        kind: 'run',
        logs: false,
        code: `${FS}
import { texts } from '@leyyo/common-i18n';

${PACKAGE}

packageWith('@velo/terms-texts', {
  en: { 'velo.terms.Rental': { deposit: 'Deposit', fee: 'Fee', damage: 'Damage' } },
  pt: { 'velo.terms.Rental': { deposit: 'Depósito', fee: 'Taxa', damage: 'Dano' } },
  'pt-BR': { 'velo.terms.Rental': { deposit: 'Caução' } },
  'pt-BR-x-legal': { 'velo.terms.Rental': { damage: 'Avaria' } },
});

// src/terms/rental-terms.ts
const termsIn = (language: string) => ['deposit', 'fee', 'damage'].map((key) => texts.find('velo.terms.Rental', key, { language }));
out("termsIn('pt-BR-x-legal')", termsIn('pt-BR-x-legal')); // Depósito: pt-BR was skipped

// at the start; @leyyo/i18n-locale sets such a chain for every locale
texts.useFallback((language) => (language === 'pt-BR-x-legal' ? ['pt-BR-x-legal', 'pt-BR', 'pt', 'en'] : [language, 'en']));
out("termsIn('pt-BR-x-legal')", termsIn('pt-BR-x-legal'));
texts.useFallback(undefined); // hide`,
      },
    ],
    nest: '`nestjs-i18n` falls back to one configured language.',
  },
];
