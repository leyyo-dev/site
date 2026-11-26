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
    level: 'beginner',
    label: 'Slugs',
    summary:
      "`slug.create(text, options?)` of `@leyyo/text-slug` gives the URL slug of a text (on `@sindresorhus/slugify`): transliterated to ASCII, lower case, words joined with `-`. Turkish letters are written the Turkish way (`ölçü` → `olcu`, `İstanbul` → `istanbul`), where the library alone follows German rules (`ü` → `ue`); currency symbols and a few signs become words (`$` → `dollar`, `€` → `euro`, `₺` → `lira`, `£`, `¥`, `₹`, `₽` and others, `%` → `percent`, `+` → `plus`, `@` → `at`), where the library alone drops them or keeps one letter. An empty text, or one without letters or digits, gives `''`. `slug.is(value)` says whether a value is a slug of the default shape: lower-case letters and digits in words joined with single dashes, no dash at either end; a slug made with other options (another separator, `lowercase: false`) is not checked by it.",
    examples: [
      {
        id: 'text-slugs',
        title: 'The paths of bike models and shops',
        intro: 'Names as people type them, and the slugs a URL gets.',
        kind: 'run',
        logs: false,
        code: `import { slug } from '@leyyo/text-slug';

out('model', slug.create('Trail Blazer Pro'));
out('Turkish', slug.create('Şehir Bisikleti Ölçü 28"'));
out('shop', slug.create('Velo İstanbul — Kadıköy'));
out('plus', slug.create('Cargo 2 + Kids Seat'));
out('price', slug.create('Rent @ 9₺/hour'));
out('symbols only', slug.create('¿?!'));`,
      },
      {
        id: 'text-slugs-is',
        title: 'A slug from a route',
        intro:
          'Checked before the shop looks it up; a dash at either end, an underscore and a value that is not a text are no slug either.',
        kind: 'run',
        logs: false,
        code: `import { slug } from '@leyyo/text-slug';

out('trail-blazer-pro', slug.is('trail-blazer-pro'));
out('Trail-Blazer', slug.is('Trail-Blazer'));
out('trail--blazer', slug.is('trail--blazer'));`,
      },
    ],
    nest: '`slugify` or `@sindresorhus/slugify` installed in each service, with a table of its own for Turkish letters and currency signs.',
  },
  {
    id: 'cases',
    principles: ['ubiquitous-language'],
    level: 'beginner',
    label: 'Text cases',
    summary:
      '`textCase` of `@leyyo/text-case` (on `change-case`) knows fourteen cases by name, `CaseType` (the table above), with aliases (`underscore`, `screaming`, `dash`, `header`, `label`, `slash`) accepted wherever a name is. `textCase.to(text, type)` splits a text into words, at case changes, spaces and punctuation, and joins them the way the case wants (`Hello world!` → `helloWorld` in `camel`). `textCase.is(value, type)` says whether a value is a non-empty text already in the case, that is, converting it changes nothing; a single word fits several cases (`foo` is camel, kebab, snake and regular case). `textCase.detect(value)` gives every case a value is in, by name, in the order of `CaseTypeItems`, empty for none; it and the messages always give the name (`kebab`), never the alias. `CaseType`, `CaseName` (a name or an alias), `CaseAlias` and `CaseAliases` come from `@leyyo/rule-types`, re-exported here; the cases have English names in the texts, under `leyyo.text.CaseType`.',
    examples: [
      {
        id: 'text-cases',
        title: 'One name in every case',
        intro: 'An event name of the rentals service, in each of the fourteen cases.',
        kind: 'run',
        logs: false,
        code: `import { CaseTypeItems, textCase } from '@leyyo/text-case';

const cases = Object.fromEntries(CaseTypeItems.map((type) => [type, textCase.to('rental ended late', type)]));
out('cases', cases);`,
      },
      {
        id: 'text-cases-aliases',
        title: 'Aliases of the cases',
        intro: 'An alias is taken wherever a name is.',
        kind: 'run',
        logs: false,
        code: `import { textCase } from '@leyyo/text-case';

out('header', textCase.to('content type', 'header'));
out('dash', textCase.to('Rental Ended', 'dash'));
out('screaming', textCase.to('maxRetryCount', 'screaming'));`,
      },
      {
        id: 'text-cases-detect',
        title: 'The case of a name already written',
        intro:
          '`is` and `detect` on event names a partner sent; an empty text is in no case, and `rental` is in seven.',
        kind: 'run',
        logs: false,
        code: `import { textCase } from '@leyyo/text-case';

out('rental-ended is kebab', textCase.is('rental-ended', 'kebab'));
out('rentalEnded is kebab', textCase.is('rentalEnded', 'kebab'));
out('RENTAL_ENDED', textCase.detect('RENTAL_ENDED'));
out('rental', textCase.detect('rental'));
out('Rental ended!', textCase.detect('Rental ended!'));`,
      },
    ],
    nest: '`change-case` to convert; a regular expression written per case to check one, and every team names the cases its own way.',
  },
  {
    id: 'dto-fields',
    principles: ['fail-fast'],
    level: 'beginner',
    label: 'DTO fields: pipes and validators',
    summary:
      "Each package gives a pipe and a validator for DTO fields. `@ToSlug(options?)` and `@ToCase(type)` are pipes of the `beforeValidate` mode: they turn a text field into its slug or its case before the validators run, and leave any other value as it is. `@IsSlug()` (`leyyo.text.IsSlug`, `Must be a slug`) and `@IsCase(type)` (`leyyo.text.IsCase`, `Must be in {{caseType}} case`, the case by its name even for an alias) fail every value that is not such a text; a failed input is a `ValidationError` (422) like every rule. `@IsSlug` gives `pattern: '^[a-z0-9]+(?:-[a-z0-9]+)*$'` as its `json-schema` property, so the API documents show the shape. On a type, the same rules are written as types of `@leyyo/rule-types` (`string & leyyo.ToSlug`, `Cased<'kebab'>`, which only checks); the catalogs of every pipe and validator, with both forms, are on Pipes and Validators.",
    examples: [
      {
        id: 'text-dto-fields',
        title: 'A bike model, as a form sends it',
        intro: 'The pipes turn the fields; the validators check what is left.',
        kind: 'run',
        logs: false,
        code: `import { Field, parseInput } from '@leyyo/core';
import { IsCase, ToCase } from '@leyyo/text-case';
import { IsSlug, ToSlug } from '@leyyo/text-slug';

class BikeModelDto {
  @Field('leyyo.core.PlainText') @ToSlug() @IsSlug() slug!: string;
  @Field('leyyo.core.PlainText') @ToCase('kebab') code!: string;
  @Field('leyyo.core.PlainText') @IsCase('dash') family!: string;
}

const model = parseInput<BikeModelDto>({ slug: 'Trail Blazer Pro', code: 'TrailBlazer_PRO', family: 'mountain-bikes' }, BikeModelDto);
out('model', model);`,
      },
      {
        id: 'text-dto-fields-refused',
        title: 'A family name in the wrong case',
        intro:
          '`@IsCase` only checks; the message names the case by its name, though the field says `dash`.',
        kind: 'run',
        logs: false,
        code: `import { Field, parseInput, ValidationError } from '@leyyo/core';
import { IsCase } from '@leyyo/text-case';

class BikeFamilyDto {
  @Field('leyyo.core.PlainText') @IsCase('dash') family!: string;
}

try {
  parseInput<BikeFamilyDto>({ family: 'MountainBikes' }, BikeFamilyDto);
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
    level: 'expert',
    label: 'A case that does not exist',
    summary:
      'TypeScript keeps a wrong case out of typed code; a value from untyped code (a config, JavaScript, a cast) may still be none of the cases. `textCase.to`, `is` and `detect` then throw a `DeveloperError` with the key `leyyo.text.case.unknown-type`, naming the value and listing the cases; `@ToCase` and `@IsCase` throw it when the decorator is made, so the class fails as it is defined, not on the first request. The texts of both packages ship in `dist/assets/i18n/en.json`: the English names of the cases under `leyyo.text.CaseType` (`kebab`: `Kebab case`) and the messages of the validators under `leyyo.text.error` (`IsCase`, `IsSlug`), so an application words them in its own languages like any text.',
    examples: [
      {
        id: 'text-unknown-case',
        title: 'A case read from a config',
        intro: 'The value came from outside the types.',
        kind: 'run',
        logs: false,
        code: `import { DeveloperError } from '@leyyo/core';
import { textCase, type CaseType } from '@leyyo/text-case';

const fromConfig = 'dotted' as CaseType;
try {
  textCase.to('rental ended', fromConfig);
} catch (e) {
  const error = e as DeveloperError;
  out('code', error.code);
  out('message', error.message);
  out('fix', error.params['fix']);
}`,
      },
      {
        id: 'text-unknown-case-pipe',
        title: 'The same case on a field',
        intro: 'The decorator fails when it is made, so the class fails as it is defined.',
        kind: 'run',
        logs: false,
        code: `import { DeveloperError } from '@leyyo/core';
import { ToCase, type CaseType } from '@leyyo/text-case';

const fromConfig = 'dotted' as CaseType;
try {
  ToCase(fromConfig);
} catch (e) {
  out('fix', (e as DeveloperError).params['fix']);
}`,
      },
    ],
    nest: 'A wrong case name is found when the regular expression or the converter is missing at runtime.',
  },
  {
    id: 'options',
    level: 'expert',
    label: 'The options of the libraries',
    summary:
      "The options of each library pass through as they are. `SlugOptions` are those of `@sindresorhus/slugify`: `separator`, `lowercase`, `decamelize`, `preserveLeadingUnderscore`, `preserveTrailingDash`, `preserveCharacters`, `transliterate`, `locale` and `customReplacements`, which adds to the Turkish letters and the symbols and wins over them (`[['ü', 'ue'], ['ö', 'oe']]` for German slugs). `locale: 'tr'` is better left out: with it the library drops `İ` and `I`. `@ToSlug(options)` takes them too. `CaseOptions` are those of `change-case` (`locale`, `split`, `separateNumbers`, `delimiter`, `prefixCharacters`, `suffixCharacters`, `mergeAmbiguousCharacters`, the last for camel and pascal case only), taken by `textCase.to`, `is` and `detect`.",
    examples: [
      {
        id: 'text-options',
        title: 'Slugs for a German shop, and other shapes',
        intro:
          'What a slug of other options gives. `slug.is` checks the default shape only, so it says `false` of the underscored one.',
        kind: 'run',
        logs: false,
        code: `import { textCase } from '@leyyo/text-case';
import { slug } from '@leyyo/text-slug';

const german = { customReplacements: [['ü', 'ue'], ['ö', 'oe'], ['ß', 'ss']] as [string, string][] };
out('German', slug.create('Grüne Straße Fahrräder', german));
out('default', slug.create('Grüne Straße Fahrräder'));

const underscored = slug.create('Trail Blazer Pro', { separator: '_' });
out('underscored', underscored);
out('is a slug', slug.is(underscored));

out('capitals kept', slug.create('Trail Blazer PRO', { lowercase: false, decamelize: false }));
out('# kept', slug.create('size #28 / M', { preserveCharacters: ['#'] }));
out('numbers apart', textCase.to('bike28inch', 'kebab', { separateNumbers: true }));`,
      },
    ],
    nest: 'The options of each library set in each service, and the replacements copied from service to service.',
  },
  {
    id: 'libraries',
    level: 'guru',
    label: 'The libraries underneath',
    summary:
      'Each package installs its library and re-exports it, so an application never installs it itself and every service writes the same slug and the same case: `slugify` and `slugifyWithCounter` from `@leyyo/text-slug`, `changeCase` (the whole of `change-case`) from `@leyyo/text-case`. They are the libraries as they are: `slugify` and the counter know nothing of the Turkish letters and the symbols of `slug.create`. `slugifyWithCounter()` gives a function that numbers a slug it has seen before (`bike`, `bike-2`), for unique slugs in one run. `@leyyo/core` is a peer dependency, so the process holds one copy of it; a second copy of either package fails at its import (`packageGuard`).',
    examples: [
      {
        id: 'text-libraries',
        title: 'The libraries, and what Leyyo adds',
        intro:
          'The same name through the library and through `slug.create`, unique slugs in one run, and `change-case` as it is.',
        kind: 'run',
        logs: false,
        code: `import { changeCase } from '@leyyo/text-case';
import { slug, slugify, slugifyWithCounter } from '@leyyo/text-slug';

out('slugify', slugify('Ölçü 5 €'));
out('slug.create', slug.create('Ölçü 5 €'));

const unique = slugifyWithCounter();
out('unique', ['City Bike', 'City Bike', 'city-bike', 'Cargo'].map((name) => unique(name)));

out('dotCase', changeCase.dotCase('rentalEnded'));
out('split', changeCase.split('rentalEnded2026'));`,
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
