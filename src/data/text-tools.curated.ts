/**
 * The text tools page (`/text-tools/`): slugs and text cases of leyyo/text-mono, with the pipes
 * and validators of DTO fields. The examples need no server; they run one process each
 * (`npm run examples:generate text-tools`, `isolate`) and their outputs go into
 * `text-tools.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const TEXT_TOOLS_SECTIONS: readonly PiiSink[] = [
  {
    id: 'slugs',
    level: 'build',
    label: 'Slugs',
    summary:
      "`slug.create(text, options?)` of `@leyyo/text-slug` gives the URL slug of a text (on `@sindresorhus/slugify`): transliterated to ASCII, lower case, words joined with `-`. Turkish letters are written the Turkish way (`ölçü` → `olcu`, `İstanbul` → `istanbul`), where the library alone follows German rules (`ü` → `ue`); currency symbols and a few signs become words (`$` → `dollar`, `€` → `euro`, `₺` → `lira`, `£`, `¥`, `₹`, `₽` and others, `%` → `percent`, `+` → `plus`, `@` → `at`), where the library alone drops them or keeps one letter. An empty text, or one without letters or digits (`¿?!`), gives `''`. `slug.is(value)` says whether a value is a slug of the default shape: lower-case letters and digits in words joined with single dashes, no dash at either end (`trail--blazer` and `Trail-Blazer` are no slugs, nor is a value that is not a text); a slug made with other options (another separator, `lowercase: false`) is not checked by it.",
    examples: [
      {
        id: 'text-slugs',
        title: 'Shop pages with addresses people can read',
        intro:
          'Marketing wanted the partner shops of Velo to have pages like `/shops/velo-istanbul-kadikoy` instead of `/shops/7f3a…`, and the first try turned `İstanbul` into `i-stanbul` and `9₺` into `9`. The shop service makes the slug once, from the name the shop typed, and checks the slug of a route before it looks anything up.',
        kind: 'run',
        logs: false,
        code: `// src/shops/shop-path.ts
import { slug } from '@leyyo/text-slug';

function pathOf(shopName: string): string {
  return \`/shops/\${slug.create(shopName)}\`;
}

out("pathOf('Velo İstanbul — Kadıköy')", pathOf('Velo İstanbul — Kadıköy'));
out("pathOf('Şehir Bisikleti Ölçü 28')", pathOf('Şehir Bisikleti Ölçü 28'));
out("pathOf('Rent @ 9₺/hour')", pathOf('Rent @ 9₺/hour'));

// src/shops/shops.controller.ts: a path someone typed by hand never reaches the database
out("slug.is('Trail-Blazer')", slug.is('Trail-Blazer'));`,
      },
    ],
    nest: '`slugify` or `@sindresorhus/slugify` installed in each service, with a table of its own for Turkish letters and currency signs.',
  },
  {
    id: 'cases',
    principles: ['ubiquitous-language'],
    level: 'build',
    label: 'Text cases',
    summary:
      '`textCase` of `@leyyo/text-case` (on `change-case`) knows fourteen cases by name, `CaseType` (the table above), with aliases (`underscore`, `screaming`, `dash`, `header`, `label`, `slash`) accepted wherever a name is. `textCase.to(text, type)` splits a text into words, at case changes, spaces and punctuation, and joins them the way the case wants (`Hello world!` → `helloWorld` in `camel`). `textCase.is(value, type)` says whether a value is a non-empty text already in the case, that is, converting it changes nothing; a single word fits several cases (`rental` is camel, snake, kebab, regular, dot, colon and path case). `textCase.detect(value)` gives every case a value is in, by name, in the order of `CaseTypeItems`, empty for none (`Rental ended!`); it and the messages always give the name (`kebab`), never the alias. `CaseType`, `CaseName` (a name or an alias), `CaseAlias` and `CaseAliases` come from `@leyyo/rule-types`, re-exported here; the cases have English names in the texts, under `leyyo.text.CaseType`.',
    examples: [
      {
        id: 'text-cases',
        title: 'Webhook names the way the partner wants them',
        intro:
          'The insurance partner of Velo wants our webhooks with their headers in header case and the event in screaming snake case, and their docs say so in those words. The aliases are taken where a case name is, so the code reads like their docs.',
        kind: 'run',
        logs: false,
        code: `// src/insurance/insurance-webhook.ts
import { textCase } from '@leyyo/text-case';

function webhookOf(event: string, contentType: string) {
  return {
    header: textCase.to('content type', 'header'), // the header's name, as HTTP writes it
    value: contentType,
    event: textCase.to(event, 'screaming'), // the event, as their docs write it
  };
}

const webhook = webhookOf('rentalEndedLate', 'application/json');
out('webhook', webhook);`,
      },
      {
        id: 'text-cases-detect',
        title: 'What case did the partner send?',
        intro:
          'A partner sends event names as their developers felt like that day. Before they reach the topic names, which are kebab case, the listener checks the case and logs what came instead.',
        kind: 'run',
        logs: false,
        code: `// src/partners/partner-events.ts
import { textCase } from '@leyyo/text-case';

out("textCase.is('rental-ended', 'kebab')", textCase.is('rental-ended', 'kebab'));
out("textCase.is('rentalEnded', 'kebab')", textCase.is('rentalEnded', 'kebab'));
out("textCase.detect('RENTAL_ENDED')", textCase.detect('RENTAL_ENDED')); // for the log line`,
      },
    ],
    nest: '`change-case` to convert; a regular expression written per case to check one, and every team names the cases its own way.',
  },
  {
    id: 'dto-fields',
    principles: ['fail-fast'],
    level: 'build',
    label: 'DTO fields: pipes and validators',
    summary:
      "Each package gives a pipe and a validator for DTO fields. `@ToSlug(options?)` and `@ToCase(type)` are pipes of the `beforeValidate` mode: they turn a text field into its slug or its case before the validators run, and leave any other value as it is. `@IsSlug()` (`leyyo.text.IsSlug`, `Must be a slug`) and `@IsCase(type)` (`leyyo.text.IsCase`, `Must be in {{caseType}} case`, the case by its name even for an alias) only check: they fail every value that is not such a text; a failed input is a `ValidationError` (422) like every rule. `@IsSlug` gives `pattern: '^[a-z0-9]+(?:-[a-z0-9]+)*$'` as its `json-schema` property, so the API documents show the shape. On a type, the same rules are written as types of `@leyyo/rule-types` (`string & leyyo.ToSlug`, `Cased<'kebab'>`, which only checks); the catalogs of every pipe and validator, with both forms, are on Pipes and Validators.",
    examples: [
      {
        id: 'text-dto-fields',
        title: 'A new bike model, from the back office form',
        intro:
          'The back office form sends a model as people type it. The slug and the code are turned into shape by the pipes; the family is checked only, since it names a topic that already exists and must not be changed quietly. A second model comes with its family in the wrong case, and the message names the case by its name, though the field says `dash`.',
        kind: 'run',
        logs: false,
        code: `// src/catalog/bike-model.dto.ts
import { Field, parseInput, type ValidationError } from '@leyyo/core';
import { IsCase, ToCase } from '@leyyo/text-case';
import { IsSlug, ToSlug } from '@leyyo/text-slug';

class BikeModelDto {
  @Field('leyyo.core.PlainText')
  @ToSlug()
  @IsSlug()
  slug!: string;

  @Field('leyyo.core.PlainText')
  @ToCase('kebab')
  code!: string; // turned

  @Field('leyyo.core.PlainText')
  @IsCase('dash')
  family!: string; // only checked
}

const model = parseInput<BikeModelDto>({ slug: 'Trail Blazer Pro', code: 'TrailBlazer_PRO', family: 'mountain-bikes' }, BikeModelDto);
out('model', model);

try {
  parseInput<BikeModelDto>({ slug: 'cargo', code: 'cargo', family: 'MountainBikes' }, BikeModelDto);
} catch (e) {
  out('refused', (e as ValidationError).items.map((item) => \`\${item.path}: \${item.message}\`));
}`,
      },
    ],
    nest: 'A `@Transform` of class-transformer written per service, and a class-validator `@Matches` with a regular expression per case.',
  },
  {
    id: 'unknown-case',
    principles: ['fail-fast'],
    level: 'scale',
    label: 'A case that does not exist',
    summary:
      "TypeScript keeps a wrong case out of typed code; a value from untyped code (a config, JavaScript, a cast) may still be none of the cases. `textCase.to`, `is` and `detect` then throw a `DeveloperError` with the key `leyyo.text.case.unknown-type`, naming the value and listing the cases in its `fix`; `@ToCase` and `@IsCase` throw it when the decorator is made, so the class fails as it is defined, not on the first request, and their `fix` shows the decorator (`@ToCase('kebab') or @ToCase('dash')`). The texts of both packages ship in `dist/assets/i18n/en.json`: the English names of the cases under `leyyo.text.CaseType` (`kebab`: `Kebab case`) and the messages of the validators under `leyyo.text.error` (`IsCase`, `IsSlug`), so an application words them in its own languages like any text.",
    examples: [
      {
        id: 'text-unknown-case',
        title: 'A case someone wrote into the config',
        intro:
          'The export job writes its file names in a case read from the config, and someone set it to `dotted`, which sounded right. The config is plain text, so TypeScript never saw it; the first file name fails with a developer error that says what to write instead.',
        kind: 'run',
        logs: false,
        code: `// src/exports/export-names.ts
import type { DeveloperError } from '@leyyo/core';
import { textCase, type CaseType } from '@leyyo/text-case';

const fileCase = 'dotted' as CaseType; // from the config, so TypeScript can't check it

try {
  textCase.to('rentals of november', fileCase);
} catch (e) {
  const error = e as DeveloperError;
  out('error.code', error.code);
  out('error.message', error.message);
  out("error.params['fix']", error.params['fix']);
}`,
      },
    ],
    nest: 'A wrong case name is found when the regular expression or the converter is missing at runtime.',
  },
  {
    id: 'options',
    level: 'scale',
    label: 'The options of the libraries',
    summary:
      "The options of each library pass through as they are. `SlugOptions` are those of `@sindresorhus/slugify`: `separator`, `lowercase`, `decamelize`, `preserveLeadingUnderscore`, `preserveTrailingDash`, `preserveCharacters`, `transliterate`, `locale` and `customReplacements`, which adds to the Turkish letters and the symbols and wins over them (`[['ü', 'ue'], ['ö', 'oe']]` for German slugs). `{ lowercase: false, decamelize: false }` keeps capitals (`Trail-Blazer-PRO`), `preserveCharacters: ['#']` keeps a sign (`size-#28-m`). `locale: 'tr'` is better left out: with it the library drops `İ` and `I`. `@ToSlug(options)` takes them too. `CaseOptions` are those of `change-case` (`locale`, `split`, `separateNumbers`, `delimiter`, `prefixCharacters`, `suffixCharacters`, `mergeAmbiguousCharacters`, the last for camel and pascal case only), taken by `textCase.to`, `is` and `detect`: `separateNumbers: true` makes `bike28inch` `bike-28-inch` in kebab case.",
    examples: [
      {
        id: 'text-options',
        title: 'Slugs the Berlin shop can live with',
        intro:
          'The Berlin shop complained that its street came out as `grune-strasse`: the Turkish rule writes `ü` as `u`, and in German that is a different word. Its slugs take the German letters on top; and the old file share, which wants underscores, gets those, though `slug.is` then says no, since it checks the default shape only.',
        kind: 'run',
        logs: false,
        code: `// src/shops/berlin-shop.ts
import { slug } from '@leyyo/text-slug';

const german = { customReplacements: [['ü', 'ue'], ['ö', 'oe'], ['ß', 'ss']] as [string, string][] };
out("slug.create('Grüne Straße Fahrräder', german)", slug.create('Grüne Straße Fahrräder', german));
out("slug.create('Grüne Straße Fahrräder')", slug.create('Grüne Straße Fahrräder')); // what they complained about

const fileName = slug.create('Trail Blazer Pro', { separator: '_' }); // for the old file share
out('fileName', fileName);
out('slug.is(fileName)', slug.is(fileName));`,
      },
    ],
    nest: 'The options of each library set in each service, and the replacements copied from service to service.',
  },
  {
    id: 'libraries',
    level: 'extend',
    label: 'The libraries underneath',
    summary:
      "Each package installs its library and re-exports it, so an application never installs it itself and every service writes the same slug and the same case: `slugify` and `slugifyWithCounter` from `@leyyo/text-slug`, `changeCase` (the whole of `change-case`) from `@leyyo/text-case`. They are the libraries as they are: `slugify` and the counter know nothing of the Turkish letters and the symbols of `slug.create` (`slugify('Ölçü 5 €')` is `oelcue-5-e`, `slug.create` gives `olcu-5-euro`). `slugifyWithCounter()` gives a function that numbers a slug it has seen before (`bike`, `bike-2`), for unique slugs in one run. `changeCase.split('rentalEnded2026')` is `['rental', 'Ended2026']`. `@leyyo/core` is a peer dependency, so the process holds one copy of it; a second copy of either package fails at its import (`packageGuard`).",
    examples: [
      {
        id: 'text-libraries',
        title: 'Unique paths for a whole import of models',
        intro:
          'A supplier’s catalog came with three models all named some form of “City Bike”, and the import must give each its own path. The counter of the library numbers what it has seen in this run; it is the library as it is, so its names keep plain ASCII rules.',
        kind: 'run',
        logs: false,
        code: `// src/catalog/supplier-import.ts
import { slugifyWithCounter } from '@leyyo/text-slug';

const unique = slugifyWithCounter(); // one per import run
const paths = ['City Bike', 'City Bike', 'city-bike', 'Cargo'].map((name) => unique(name));
out('paths', paths);`,
      },
    ],
    nest: 'Each service installs the libraries it needs and wraps them in its own helpers; versions drift between services.',
  },
];

/** The cases of `CaseType`, with an example and the function of `change-case` behind each. */
export const TEXT_TOOLS_CASES = [
  { type: 'camel', example: 'fooBar', aliases: '', library: 'camelCase' },
  { type: 'pascal', example: 'FooBar', aliases: '', library: 'pascalCase' },
  { type: 'snake', example: 'foo_bar', aliases: 'underscore', library: 'snakeCase' },
  { type: 'const', example: 'FOO_BAR', aliases: 'screaming', library: 'constantCase' },
  { type: 'kebab', example: 'foo-bar', aliases: 'dash', library: 'kebabCase' },
  { type: 'cobol', example: 'FOO-BAR', aliases: '', library: 'constantCase with -' },
  { type: 'train', example: 'Foo-Bar', aliases: 'header', library: 'trainCase' },
  { type: 'ada', example: 'Foo_Bar', aliases: '', library: 'pascalSnakeCase' },
  { type: 'title', example: 'Foo Bar', aliases: 'label', library: 'capitalCase' },
  { type: 'sentence', example: 'Foo bar', aliases: '', library: 'sentenceCase' },
  { type: 'regular', example: 'foo bar', aliases: '', library: 'noCase' },
  { type: 'dot', example: 'foo.bar', aliases: '', library: 'dotCase' },
  { type: 'colon', example: 'foo:bar', aliases: '', library: 'noCase with :' },
  { type: 'path', example: 'foo/bar', aliases: 'slash', library: 'pathCase' },
] as const;

/** The members of the two packages. */
export const TEXT_TOOLS_MEMBERS = [
  {
    member: 'slug.create(text, options?)',
    pkg: '@leyyo/text-slug',
    does: 'the slug of a text; `SlugOptions` pass through',
  },
  {
    member: 'slug.is(value)',
    pkg: '@leyyo/text-slug',
    does: 'whether a value is a slug of the default shape',
  },
  {
    member: '@ToSlug(options?)',
    pkg: '@leyyo/text-slug',
    does: 'pipe (`leyyo.text.ToSlug`, `beforeValidate`): a text field into its slug',
  },
  {
    member: '@IsSlug()',
    pkg: '@leyyo/text-slug',
    does: 'validator (`leyyo.text.IsSlug`): `Must be a slug`',
  },
  {
    member: 'slugify, slugifyWithCounter',
    pkg: '@leyyo/text-slug',
    does: 'the library, re-exported',
  },
  {
    member: 'textCase.to(text, type, options?)',
    pkg: '@leyyo/text-case',
    does: 'the text in a case; `CaseOptions` pass through',
  },
  {
    member: 'textCase.is(value, type, options?)',
    pkg: '@leyyo/text-case',
    does: 'whether a value is a non-empty text already in the case',
  },
  {
    member: 'textCase.detect(value, options?)',
    pkg: '@leyyo/text-case',
    does: 'every case a value is in, by name',
  },
  {
    member: 'CaseTypeItems',
    pkg: '@leyyo/text-case',
    does: 'every `CaseType`, to iterate or validate (literal `leyyo.text.CaseType`)',
  },
  {
    member: '@ToCase(type)',
    pkg: '@leyyo/text-case',
    does: 'pipe (`leyyo.text.ToCase`, `beforeValidate`): a text field into the case',
  },
  {
    member: '@IsCase(type)',
    pkg: '@leyyo/text-case',
    does: 'validator (`leyyo.text.IsCase`): `Must be in {{caseType}} case`',
  },
  { member: 'changeCase', pkg: '@leyyo/text-case', does: 'the library, re-exported' },
] as const;
