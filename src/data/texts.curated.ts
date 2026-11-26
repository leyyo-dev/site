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
    level: 'beginner',
    label: 'The text files of a package',
    summary:
      'No text a person reads is written in the code. Every package ships its texts in `src/assets/i18n/{language}.json` (the build copies them to `dist/assets/i18n`), one root per thing they belong to, named by its FQN: `velo.rentals.BikeKind` for the values of a literal, `velo.rentals.error` for the errors of the package. A package gives the URL of its guard file when it registers (`packageGuard.register(name, import.meta.url)`), so its folder is found wherever it is installed. `texts.find(root, key, { language })` of `@leyyo/common-i18n` reads one; a language falls back to its base language (`tr-TR` → `tr`) and nothing further, so a missing text is `undefined`, never a text of another language.',
    examples: [
      {
        id: 'texts-files',
        title: 'English and Turkish texts of a literal',
        intro:
          'The Turkish file holds only what is translated; `tr-TR` finds the `tr` texts, and German has no file. `packageWith` stands for an installed package whose `src/assets/i18n` holds these files.',
        kind: 'run',
        logs: false,
        code: `${FS}
import { texts } from '@leyyo/common-i18n';

${PACKAGE}

packageWith('@velo/rentals-texts', {
  en: { 'velo.rentals.BikeKind': { city: 'City bike', cargo: 'Cargo bike', 'e-bike': 'E-bike' } },
  tr: { 'velo.rentals.BikeKind': { city: 'Şehir bisikleti', cargo: 'Yük bisikleti' } },
});
out('en', texts.find('velo.rentals.BikeKind', 'cargo', { language: 'en' }));
out('tr-TR', texts.find('velo.rentals.BikeKind', 'cargo', { language: 'tr-TR' }));
out('tr, not translated yet', texts.find('velo.rentals.BikeKind', 'e-bike', { language: 'tr' }));
out('de', texts.find('velo.rentals.BikeKind', 'city', { language: 'de' }));`,
      },
    ],
    nest: "`nestjs-i18n` with JSON files per language and keys chosen by hand (`t('bikes.cargo')`); nothing ties a key to the class or value it belongs to.",
  },
  {
    id: 'stereotypes',
    principles: ['single-source'],
    level: 'beginner',
    label: 'What has texts, and under which name',
    summary:
      'The name of a text is never made up: it is the FQN of what it belongs to, so the stereotypes that have texts find their own. An error class is the key `BikeLockedError` under `<package FQN>.error`; the values of a literal or an enum are keys under the literal’s FQN; the fields and actions of an entity, and its meta (`meta.title`), are under the entity’s FQN, nested objects being dotted keys. A text takes params (`{{bikeId}}`), and a variation is a key of its own (`city#hint`, `city#short`) that never falls back to the plain text, so a missing hint shows as missing instead of repeating the label.',
    examples: [
      {
        id: 'texts-stereotypes',
        title: 'A literal with a hint, an entity and an error',
        intro:
          'Each root is an FQN; params are filled, a nested key is dotted, and a hint nobody wrote does not fall back to the label. `packageWith` stands for an installed package whose `src/assets/i18n` holds these files.',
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
const en = { language: 'en' };
out('parked', texts.find('velo.fleet.BikeState', 'parked', en));
out('parked hint', texts.find('velo.fleet.BikeState', 'parked#hint', en));
out('repair hint', texts.find('velo.fleet.BikeState', 'repair#hint', en));
out('station', texts.find('velo.fleet.Bike', 'station', en));
out('plural', texts.find('velo.fleet.Bike', 'meta.plural', en));
out(
  'error',
  texts.find('velo.fleet.error', 'BikeLockedError', { language: 'en', params: { bikeId: 'b-17', lockedBy: 'r-41' } }),
);`,
      },
    ],
    nest: 'Keys are strings chosen per call site; an error carries its message in code, translated (if at all) by a filter written for it.',
  },
  {
    id: 'errors',
    level: 'beginner',
    label: 'Errors in the language of the call',
    summary:
      'Importing `@leyyo/common-i18n` makes it the source of error texts of `@leyyo/core`: an error is written with the text of its class, in the language of the call (`callLanguage`, set from `Accept-Language` by the caller packages and carried to the services it calls). The class is the key and the params fill the text; without a text in that language the message of `@ErrorDef` is used, so an answer is never empty. The same error answers in Turkish to one caller and in English to another.',
    examples: [
      {
        id: 'texts-errors',
        title: 'One error, two callers',
        intro:
          'The application has a Turkish text for the error; the English one is the message of `@ErrorDef`. `packageWith` stands for an installed package whose `src/assets/i18n` holds these files.',
        kind: 'run',
        logs: false,
        code: `${FS}
import { callLanguage, ConflictError, defineNamespace, ErrorDef, errorTexts, runInScope } from '@leyyo/core';
import { texts } from '@leyyo/common-i18n';

const FQN = defineNamespace('velo.locks');

${PACKAGE}

packageWith('@velo/locks-texts', { tr: { 'velo.locks.error': { BikeHeldError: '{{bikeId}} başka bir kiralamada' } } });

@ErrorDef(FQN, { message: 'Bike {{bikeId}} is in another rental' })
class BikeHeldError extends ConflictError {}

const error = new BikeHeldError({ bikeId: 'b-17' });
await runInScope('test', async () => {
  callLanguage.set('tr-TR'); // the caller packages set it from Accept-Language
  out('tr-TR', errorTexts.localize(error));
});
await runInScope('test', async () => {
  callLanguage.set('en-GB');
  out('en-GB', errorTexts.localize(error));
});`,
      },
    ],
    nest: 'An exception filter per project that looks up `nestjs-i18n` keys for the exceptions it knows.',
  },
  {
    id: 'layers',
    principles: ['12f-3'],
    level: 'expert',
    label: 'Layers: the application, a text server, a change while running',
    summary:
      'Texts are read in layers, a later one winning: the packages in the order they registered, the application’s own `assets/i18n`, text servers (`texts.useRemote(source)`, `texts.loadRemote()`), and changes applied while running (`texts.ota.apply(language, entries, { actor })`). So an application words a platform text its own way without forking the package, a translator fixes a text on the server without a deploy, and an operator corrects a typo at once. `texts.watch()` reads the files again when one changes, as when Kubernetes updates a ConfigMap.',
    examples: [
      {
        id: 'texts-layers',
        title: 'One text, four layers',
        intro:
          'The package, the application, a text server, then a change while running; each layer overrides only the texts it has. `packageWith` stands for an installed package whose `src/assets/i18n` holds these files. A temporary folder (`app`) stands for the application’s `dist/assets`.',
        kind: 'run',
        logs: false,
        code: `${FS}
import { packageAssets } from '@leyyo/core';
import { texts } from '@leyyo/common-i18n';

${PACKAGE}

packageWith('@velo/stations-texts', { en: { 'velo.stations.State': { full: 'Full', closed: 'Closed', open: 'Open' } } });
const stateText = (key: string) => texts.find('velo.stations.State', key, { language: 'en' });
out('package', stateText('full'));

// hide-start
const app = mkdtempSync(join(tmpdir(), 'velo-app-'));
mkdirSync(join(app, 'i18n'));
writeFileSync(join(app, 'i18n', 'en.json'), JSON.stringify({ 'velo.stations.State': { full: 'No free dock' } }));
// hide-end
packageAssets.useAppDir(app); // the application's dist/assets: i18n/en.json has "full"
texts.load();
out('application', stateText('full'));

texts.useRemote({ name: 'text-server', load: async () => ({ en: { 'velo.stations.State': { closed: 'Closed for the night' } } }) });
await texts.loadRemote();
out('text server', stateText('closed'));

texts.ota.apply('en', { 'velo.stations.State': { open: 'Open, docks free' } }, { actor: 'ops' });
out('while running', stateText('open'));
out('untouched', stateText('full'));`,
      },
    ],
    nest: 'Translations are files of the application; a change needs a deploy, or a custom loader written for it.',
  },
  {
    id: 'entries',
    level: 'expert',
    label: 'Every text of a root',
    summary:
      '`texts.entries(root)` lists every text of a root in the language of the call: the labels of a literal’s values for a select box, the texts of an entity for a form. Each comes from the best language of the fallback chain, so with a chain that ends in the default language (`texts.useFallback`, which `@leyyo/i18n-locale` sets) a list stays complete while a translation is in progress; without one it holds only what is translated. `texts.languages` tells which languages have files.',
    examples: [
      {
        id: 'texts-entries',
        title: 'A select box of bike kinds, half translated',
        intro:
          'Without a chain the Turkish list lacks the value nobody translated; with one ending in English it is complete. `packageWith` stands for an installed package whose `src/assets/i18n` holds these files.',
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
out('languages', texts.languages);
await runInScope('test', async () => {
  callLanguage.set('tr');
  out('Turkish', texts.entries('velo.catalog.Frame'));
  texts.useFallback((language) => [language, 'en']);
  out('Turkish, then English', texts.entries('velo.catalog.Frame'));
  texts.useFallback(undefined); // hide
});`,
      },
    ],
    nest: 'No counterpart; the keys of a list are repeated in the template.',
  },
  {
    id: 'checks',
    principles: ['fail-fast'],
    level: 'expert',
    label: 'A missing text is found before it is missed',
    summary:
      'An exported error class with an FQN and no English text is warned about in the editor (`leyyo.i18n.error-text` of `@leyyo/cli-ts`), with a fix that writes the message of `@ErrorDef` into `en.json` in the order of the keys; `leyyo doctor` finds the same from the manifest (`txt.1.5`), with literals and enums whose values lack a text. A broken text file (a value that is not a text) stops the start of the application with a developer error, not the first lookup in production. A key that is in no file is not warned about, since a text server may bring it.',
    examples: [
      {
        id: 'texts-checks',
        title: 'A text file that is not texts',
        intro:
          'A package whose `en.json` has a number where a text belongs; it is refused when the files are read, at the start of the application, which stops there (the folder of the package is shown as `<package>`). Once the file is fixed, the load passes.',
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
try {
  texts.load();
} catch (e) {
  const error = e as DeveloperError;
  out('name', error.name);
  out('message', error.message.replace(dir, '<package>')); // hide
}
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
    level: 'guru',
    label: 'Regions, scripts and the fallback chain',
    summary:
      'By default a language falls back to its base and stops. `texts.useFallback((language) => [...])` gives the languages to look in, best first; `@leyyo/i18n-locale` of leyyo/i18n-mono sets it for regions, scripts and custom locales (`pt-BR-x-legal` → `pt-BR` → `pt` → the default language), each a file of its own holding only what differs from its parent. A Brazilian legal wording overrides two texts and inherits the rest.',
    examples: [
      {
        id: 'texts-fallback',
        title: 'A legal wording over Brazilian over Portuguese',
        intro:
          'Without a chain the legal wording falls back to its base language `pt`, past `pt-BR`; the chain finds each text where it is. `packageWith` stands for an installed package whose `src/assets/i18n` holds these files.',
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
const termsIn = (language: string) => ['deposit', 'fee', 'damage'].map((key) => texts.find('velo.terms.Rental', key, { language }));
out('without a chain', termsIn('pt-BR-x-legal'));

texts.useFallback((language) => (language === 'pt-BR-x-legal' ? ['pt-BR-x-legal', 'pt-BR', 'pt', 'en'] : [language, 'en']));
out('with the chain', termsIn('pt-BR-x-legal'));
texts.useFallback(undefined); // hide`,
      },
    ],
    nest: '`nestjs-i18n` falls back to one configured language.',
  },
];
