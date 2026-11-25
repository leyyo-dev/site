/**
 * The literals page (`/literals/`), in four parts: how a literal is defined (`leyyo
 * generate literal`, the list, its type and its FQN with `defineLiteral`, its texts) and how it
 * behaves as the type of a field; a value outside the list and the texts of the values; an enum you
 * do not own. The generated files are quoted as `leyyo generate literal BikeKind --values
 * city,cargo,electric` wrote them in an empty package; the rest runs as it is written here by
 * `npm run examples:generate literals` (`commands/examples.cjs`); its outputs go into
 * `literals.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const LITERALS_SECTIONS: readonly PiiSink[] = [
  {
    id: 'define',
    level: 'beginner',
    label: 'A literal of your own',
    summary:
      'A literal is a list of allowed values with an FQN, used instead of an enum: the list is written once, the type is derived from it, and `{Name}Items` is the list to iterate and to check. `defineLiteral` gives it its FQN, so a field can name it as a type and its texts are found under it. `leyyo generate literal` writes all of it, with the texts of each value and a test that keeps the texts and the values together.',
    examples: [
      {
        id: 'literals-define',
        title: 'Five files from one command',
        intro: 'In a package whose `src/namespace.ts` says `velo.shop`.',
        kind: 'code',
        source: 'leyyo generate literal BikeKind --values city,cargo,electric',
        result:
          'src/bike-kind.ts, src/literals.ts, src/assets/i18n/en.json, src/index.ts (the export) and test/bike-kind.test.ts (the FQN and a text per value)',
        code: `// src/bike-kind.ts
// leyyo-define:literal
const ITEMS = ['city', 'cargo', 'electric'] as const;
/** Bike kind. */
export type BikeKind = (typeof ITEMS)[number];
/** Every value of \`BikeKind\`. */
export const BikeKindItems: readonly [BikeKind, ...BikeKind[]] = ITEMS;

// src/literals.ts
import { defineLiteral } from '@leyyo/core';
import { FQN } from './namespace.ts';
import { BikeKindItems } from './bike-kind.ts';

defineLiteral(BikeKindItems, FQN.of('BikeKind'));

// src/assets/i18n/en.json
{
  "velo.shop.BikeKind": {
    "city": "City",
    "cargo": "Cargo",
    "electric": "Electric"
  }
}`,
      },
    ],
    nest: 'A TypeScript `enum` or a union written by hand next to a list for `@IsIn([...])`; the two can drift apart, and the texts of the values are kept somewhere else.',
  },
  {
    id: 'use',
    level: 'beginner',
    label: 'A literal as the type of a field',
    summary:
      "A field that names the literal’s FQN takes only its values: any case is read as the value, extra spellings given with `alt` are taken too, and anything else is refused at its path, naming the values it takes (the first ten). Code writes the plain string (`'cargo'`), and checks an outside value against `{Name}Items`.",
    examples: [
      {
        id: 'literals-use',
        title: 'Kinds as people write them',
        intro: '`e-bike` is an extra spelling of `electric`.',
        kind: 'run',
        logs: false,
        code: `import { defineLiteral, defineNamespace, Field, parseInput, ValidationError } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

// leyyo-define:literal
const ITEMS = ['city', 'cargo', 'electric'] as const;
type BikeKind = (typeof ITEMS)[number];
const BikeKindItems: readonly [BikeKind, ...BikeKind[]] = ITEMS;
defineLiteral(BikeKindItems, FQN.of('BikeKind'), { alt: { 'e-bike': 'electric' } });

class BikeDto {
  @Field('velo.shop.BikeKind') kind!: BikeKind;
}

const read: Record<string, unknown> = {};
for (const sent of ['cargo', 'CARGO', 'e-bike', 'tandem']) {
  try {
    read[sent] = parseInput<BikeDto>({ kind: sent }, BikeDto).kind;
  } catch (e) {
    read[sent] = (e as ValidationError).items.map((i) => i.message);
  }
}
out('sent → read', read);

const fromAFile = 'tandem';
out('a value from a file', {
  isBikeKind: (BikeKindItems as readonly string[]).includes(fromAFile),
  every: BikeKindItems,
});`,
      },
    ],
    nest: 'class-validator `@IsEnum(BikeKind)` or `@IsIn([...])`: the case must match, and another spelling is a transform of your own.',
  },
  {
    id: 'checks',
    level: 'expert',
    label: 'A value that is not in the list',
    summary:
      'A value outside the list is refused before the handler runs, as a `ChoiceMismatchError` at its path inside the `ValidationError` (422) of the call: its params name the type, the kind of what came (never the value itself, which may be personal) and the values it takes, the first ten, so a long list never floods an answer or a log line. A caller tells it apart by its class, not by its message. Code that reads a value from outside a DTO (a file, a header, a row of another system) narrows it with `{Name}Items`, so it never casts a string to the type unchecked.',
    examples: [
      {
        id: 'literals-checks',
        title: 'A city the shop does not serve',
        intro: 'Twelve cities; the error names ten and ends with `…`.',
        kind: 'run',
        logs: false,
        code: `import { ChoiceMismatchError, defineLiteral, defineNamespace, Field, parseInput, ValidationError } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

// leyyo-define:literal
const ITEMS = ['izmir', 'istanbul', 'ankara', 'berlin', 'hamburg', 'munich', 'paris', 'lyon', 'madrid', 'lisbon', 'porto', 'rome'] as const;
type ShopCity = (typeof ITEMS)[number];
const ShopCityItems: readonly [ShopCity, ...ShopCity[]] = ITEMS;
defineLiteral(ShopCityItems, FQN.of('ShopCity'));

class BranchDto {
  @Field('velo.shop.ShopCity') city!: ShopCity;
}

try {
  parseInput({ city: 'oslo' }, BranchDto);
} catch (e) {
  const [item] = (e as ValidationError).items;
  out('the error of the call', {
    error: (e as ValidationError).name,
    status: (e as ValidationError).params['$status'],
    item: item?.name,
    isChoiceMismatch: item instanceof ChoiceMismatchError,
    params: item?.params,
  });
}

// A value from outside a DTO: narrowed, never cast.
const isShopCity = (value: string): value is ShopCity => (ShopCityItems as readonly string[]).includes(value);
const fromAHeader = 'Porto'.toLowerCase();
out('a header narrowed', { value: fromAHeader, isShopCity: isShopCity(fromAHeader) });`,
      },
    ],
    nest: '`@IsIn(cities)` answers 400 with the sentence `city must be one of the following values: ...`, every value listed, in a message the client has to parse.',
  },
  {
    id: 'texts',
    level: 'expert',
    label: 'The texts of the values',
    summary:
      'A value is shown to people in their language: `cargo` is “Cargo” and “Kargo”. The texts live in the language files of the package, one entity per literal under its FQN, a text per value (`assets/i18n/en.json`, `tr.json`); the text server of the platform serves them, and a front end reads them by the FQN and the value. English is required for every value of every literal; the test `leyyo generate literal` writes keeps the values and the texts together, so a value added without its text fails the tests, not a screen.',
    examples: [
      {
        id: 'literals-texts',
        title: 'A value added without its text',
        intro:
          'What the generated test checks, run against a language file that missed `electric`.',
        kind: 'run',
        logs: false,
        code: `import { defineLiteral, defineNamespace, getFqn } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

// leyyo-define:literal
const ITEMS = ['city', 'cargo', 'electric'] as const;
type BikeKind = (typeof ITEMS)[number];
const BikeKindItems: readonly [BikeKind, ...BikeKind[]] = ITEMS;
defineLiteral(BikeKindItems, FQN.of('BikeKind'));

// src/assets/i18n/en.json and tr.json
const en: Record<string, Record<string, string>> = { 'velo.shop.BikeKind': { city: 'City', cargo: 'Cargo' } };
const tr: Record<string, Record<string, string>> = { 'velo.shop.BikeKind': { city: 'Şehir', cargo: 'Kargo', electric: 'Elektrikli' } };

const fqn = getFqn(BikeKindItems) ?? '';
const missing = (file: typeof en) => BikeKindItems.filter((v) => file[fqn]?.[v] === undefined);
out('the check', { fqn, missingInEn: missing(en), missingInTr: missing(tr) });
out('what a screen shows for cargo', { en: en[fqn]?.['cargo'], tr: tr[fqn]?.['cargo'] });`,
      },
    ],
    nest: 'The texts of an enum are a map of your own, in code or in a translation file, with nothing that keeps them next to the values.',
  },
  {
    id: 'platform',
    level: 'expert',
    label: 'The literals the platform defines',
    summary:
      'The core and the packages use literals of their own, each with its FQN, so a field of yours can name them and a front end finds their texts: `EnvironmentItems` (`leyyo.core.Environment`, the values of `NODE_ENV` and `DEPLOY_ENV`), `ExtraModeItems` (what a DTO does with fields it does not declare), `ConfigKeyCaseItems` (how `@ConfigKey` spells a key), `LanguageCodeItems` (`leyyo.core.LanguageCode`: the two-letter codes of ISO 639-1, without the withdrawn `iw`, `in`, `ji`, `mo` and `sh`) and `ChangeOutcomeItems` of `@leyyo/app-config` (how a change while running ended). A language code is not a language tag: `tr` is one, `tr-TR` is a tag of BCP 47, and `languageTags` reads tags the way the core, the rule packages and the locales do: `canonical(tag)` writes one in its canonical form (`undefined` when it is not well formed), `rangesOf(header)` reads an `Accept-Language` value, best first, without `*`, `q=0` and weights that are no weight.',
    examples: [
      {
        id: 'literals-platform',
        title: 'The language of a rider, and what the platform lists',
        intro: 'A field names a literal of the core by its FQN, like one of your own.',
        kind: 'run',
        logs: false,
        code: `import { ConfigKeyCaseItems, EnvironmentItems, ExtraModeItems, Field, getFqn, LanguageCodeItems, languageTags, parseInput, ValidationError } from '@leyyo/core';
import { ChangeOutcomeItems } from '@leyyo/app-config';

out('the lists', {
  [getFqn(EnvironmentItems) ?? '']: EnvironmentItems,
  [getFqn(ExtraModeItems) ?? '']: ExtraModeItems,
  [getFqn(ConfigKeyCaseItems) ?? '']: ConfigKeyCaseItems,
  [getFqn(ChangeOutcomeItems) ?? '']: ChangeOutcomeItems,
  [getFqn(LanguageCodeItems) ?? '']: \`\${LanguageCodeItems.length} codes, \${LanguageCodeItems.slice(0, 4).join(', ')}, ...\`,
});

class RiderDto {
  @Field('leyyo.core.LanguageCode') language!: string;
}
for (const language of ['TR', 'iw']) {
  try {
    out(\`language \${language}\`, parseInput<RiderDto>({ language }, RiderDto).language);
  } catch (e) {
    out(\`language \${language}\`, (e as ValidationError).items.map((i) => i.name));
  }
}

out('canonical', Object.fromEntries(['TR-tr', 'en-latn-us', 'tr_TR'].map((t) => [t, languageTags.canonical(t) ?? 'undefined'])));
out('rangesOf', languageTags.rangesOf('de;q=0, en-GB;q=0.8, tr-TR, *;q=0.5, fr;q=2, en;q=0.8'));`,
      },
    ],
    nest: 'No such lists: an environment is a string read from `process.env`, a language code a string checked by `@IsISO6391` of class-validator, and `Accept-Language` is read by a library of your choice.',
  },
  {
    id: 'enum',
    level: 'guru',
    label: 'An enum you do not own',
    summary:
      'A library that ships a TypeScript enum (a payment provider’s statuses, a cloud SDK’s regions) can not be turned into a literal, but it can still be a type with an FQN: `defineEnum(Enum, fqn, { alt })` registers it, and a field names it like any literal. Its values, its keys and the extra spellings are taken, all in any case, so `PAID`, `Paid` and `paid` are one value. New code of your own writes literals; numeric enums are never written (their values say nothing in a log or an answer).',
    examples: [
      {
        id: 'literals-enum',
        title: 'The statuses of a payment provider',
        intro: 'The enum is the provider’s; only its FQN and one extra spelling are yours.',
        kind: 'run',
        logs: false,
        code: `import { defineEnum, defineNamespace, Field, parseInput, ValidationError } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

// From the provider's SDK: not yours to change.
enum PaymentStatus {
  Pending = 'pending',
  Paid = 'paid',
  Refunded = 'refunded',
}
defineEnum(PaymentStatus, FQN.of('PaymentStatus'), { alt: { settled: PaymentStatus.Paid } });

class PaymentDto {
  @Field('velo.shop.PaymentStatus') status!: PaymentStatus;
}

const read: Record<string, unknown> = {};
for (const sent of ['paid', 'Paid', 'PAID', 'settled', 'charged']) {
  try {
    read[sent] = parseInput<PaymentDto>({ status: sent }, PaymentDto).status;
  } catch (e) {
    read[sent] = (e as ValidationError).items.map((i) => i.name);
  }
}
out('sent → read', read);`,
      },
    ],
    nest: '`@IsEnum(PaymentStatus)` takes the values only, in their exact case; a key or another spelling is a transform of your own.',
  },
];
