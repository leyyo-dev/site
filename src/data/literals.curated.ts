/**
 * The literals page (`/literals/`), in four parts: how a literal is defined (`leyyo
 * generate literal`, the list, its type and its FQN with `defineLiteral`, its texts) and how it
 * behaves as the type of a field; a value outside the list and the texts of the values; an enum you
 * do not own. The generated files are quoted as `leyyo generate literal BikeKind --values
 * city,cargo,electric` wrote them in an empty package; the rest runs as it is written here by
 * `npm run examples:generate literals` (`commands/examples.cjs`); its outputs go into
 * `literals.generated.json`. Each example starts from a moment of a Velo developer told in its
 * intro and shows the code where it lives in the app, with its file name.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const LITERALS_SECTIONS: readonly PiiSink[] = [
  {
    id: 'define',
    level: 'build',
    label: 'A literal of your own',
    summary:
      "A literal is a list of allowed values with an FQN, used instead of an enum: the list is written once, the type is derived from it, and `{Name}Items` is the list to iterate and to check. Why not an enum? Three reasons. First, zero imports: a literal is a type only, callers write the plain string (`'paid'`) and `import type` it, and TypeScript erases that, so in JavaScript the file that uses a literal imports nothing; an enum is an object at run time, so every file that writes `OrderStatus.Paid` imports the enum's module, one more module at the start and a common way into an import cycle. Second, one name per value: an enum has a key and a value (`BikeKind.Cargo` for `cargo`), a literal only `cargo`, which is also what the wire sends and the key of its text. Third, no second list: the type comes from the list, so a check and the type never drift apart. Only the few places that need the list itself (a select box, a check of an outside value) import `{Name}Items`. That is why `leyyo generate` writes literals only, the ESLint config of `leyyo new` refuses enum declarations (`leyyo/no-enum`), and `leyyo doctor` reports an enum it finds with the `leyyo generate literal` command that replaces it. Why `{Name}Items` is typed `readonly [BikeKind, ...BikeKind[]]`: a list that is never empty is what `z.enum(...)` and the env field `f.literal(...)` ask for, and it still shows as plain `BikeKind` in hovers. `ITEMS` stays unexported, so nobody reads around the typed list. `defineLiteral` gives the list its FQN, the name a field writes in its type expression and the key its texts are found under. `leyyo generate literal` writes all of it with the texts of each value. The `// leyyo-define:literal` comment tells people and tools that it is a literal, not just any constant array.\n\n**Values are kebab-case.** `leyyo/value-form` of `@leyyo/cli-eslint` warns about a value of another form; a list that must keep one (the codes of a standard) says why, with `// leyyo-define:value-form -- <reason>` above it or a `@see ISO 4217` in its JSDoc, and `leyyo generate literal --reason <text>` writes that line.",
    examples: [
      {
        id: 'literals-define',
        title: 'Cargo and electric bikes join the fleet',
        intro:
          'The fleet grew past city bikes, and the product owner wants riders to filter by kind. One command in the package of the fleet (its `src/leyyo/namespace.ts` says `velo.shop`) writes the list, its type, its FQN, its English texts and a test.',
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
import { FQN } from './leyyo/namespace.ts';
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
      {
        id: 'literals-define-js',
        title: 'What the code that uses it imports, after tsc',
        intro:
          'The order service asks one question of a status: can it be refunded? Written once with a literal and once with an enum, then compiled by tsc with the options of `leyyo new`. The file that uses the literal has no import left at all; the file that uses the enum imports the enum’s module, because `OrderStatus.Paid` is a property of an object that must exist when the code runs. (A quote: these files import each other, which the runner of this page can not do, so the JavaScript is tsc’s output pasted as it is.)',
        kind: 'code',
        source: 'tsc 6.0.3, module nodenext, target ES2025, verbatimModuleSyntax',
        code: `// src/orders/order-status.ts: a literal
// leyyo-define:literal
const ITEMS = ['pending', 'paid', 'shipped'] as const;
export type OrderStatus = (typeof ITEMS)[number];
export const OrderStatusItems: readonly [OrderStatus, ...OrderStatus[]] = ITEMS;

// src/orders/order-refund.ts
import type { OrderStatus } from './order-status.ts';

export function canRefund(status: OrderStatus): boolean {
  return status === 'paid';
}

// dist/orders/order-refund.js: nothing imported
export function canRefund(status) {
    return status === 'paid';
}

// src/orders/order-status.enum.ts: the same status as an enum
export enum OrderStatus {
  Pending = 'pending',
  Paid = 'paid',
  Shipped = 'shipped',
}

// src/orders/order-refund.enum.ts
import { OrderStatus } from './order-status.enum.ts';

export function canRefund(status: OrderStatus): boolean {
  return status === OrderStatus.Paid;
}

// dist/orders/order-refund.enum.js: the enum's module is loaded with it
import { OrderStatus } from "./order-status.enum.js";
export function canRefund(status) {
    return status === OrderStatus.Paid;
}`,
        result:
          'The literal’s user imports nothing in JavaScript; the enum’s user imports `order-status.enum.js`, which runs and builds the `OrderStatus` object before `canRefund` can be called.',
      },
    ],
    nest: 'A TypeScript `enum` or a union written by hand next to a list for `@IsIn([...])`; the two can drift apart, and the texts of the values are kept somewhere else.',
  },
  {
    id: 'use',
    level: 'build',
    label: 'A literal as the type of a field',
    summary:
      "A field that names the literal’s FQN takes only its values: any case is read as the value, extra spellings given with `alt` are taken too, and anything else is refused at its path, naming the values it takes (the first ten). Code writes the plain string (`'cargo'`), and checks an outside value against `{Name}Items`.",
    examples: [
      {
        id: 'literals-use',
        title: 'Bike kinds as the partner shops type them',
        intro:
          'Partner shops register their bikes in the Velo portal, and they type the kind as they like: `CARGO`, or `e-bike` because that is what the sticker says. Any case is the value, `e-bike` is an extra spelling of `electric`, and a tandem, which Velo does not rent, is refused with the kinds it does.',
        kind: 'run',
        logs: false,
        code: `// src/fleet/bike-kind.ts
import { defineLiteral, defineNamespace, Field, parseInput, type ValidationError } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

// leyyo-define:literal
const ITEMS = ['city', 'cargo', 'electric'] as const;
type BikeKind = (typeof ITEMS)[number];
const BikeKindItems: readonly [BikeKind, ...BikeKind[]] = ITEMS;
defineLiteral(BikeKindItems, FQN.of('BikeKind'), { alt: { 'e-bike': 'electric' } }); // what the stickers say

// src/fleet/bike.dto.ts
class BikeDto {
  @Field('velo.shop.BikeKind')
  kind!: BikeKind;
}

const cargo = parseInput<BikeDto>({ kind: 'CARGO' }, BikeDto);
out('cargo.kind', cargo.kind);
const ebike = parseInput<BikeDto>({ kind: 'e-bike' }, BikeDto);
out('ebike.kind', ebike.kind);

try {
  parseInput<BikeDto>({ kind: 'tandem' }, BikeDto);
} catch (e) {
  out('refused', (e as ValidationError).items.map((item) => item.message));
}`,
      },
    ],
    nest: 'class-validator `@IsEnum(BikeKind)` or `@IsIn([...])`: the case must match, and another spelling is a transform of your own.',
  },
  {
    id: 'checks',
    level: 'scale',
    label: 'A value that is not in the list',
    summary:
      'A value outside the list is refused before the handler runs, as a `ChoiceMismatchError` at its path inside the `ValidationError` (422) of the call: its params name the type, the kind of what came (never the value itself, which may be personal) and the values it takes, the first ten followed by `…`, so a long list never floods an answer or a log line. A caller tells it apart by its class, not by its message. Code that reads a value from outside a DTO (a file, a header, a row of another system) narrows it with `{Name}Items`, so it never casts a string to the type unchecked.',
    examples: [
      {
        id: 'literals-checks',
        title: 'A rider asks for a city Velo doesn’t serve yet',
        intro:
          'Velo runs in twelve cities, and the growth team wants to know where riders ask for it next. The branch search catches the `ChoiceMismatchError` by its class and keeps the answer short: ten cities and a `…`, and never the city the rider typed, which the log has no business keeping.',
        kind: 'run',
        logs: false,
        code: `// src/branches/branch-search.ts
import { ChoiceMismatchError, defineLiteral, defineNamespace, Field, parseInput, type ValidationError } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

// leyyo-define:literal
const ITEMS = ['izmir', 'istanbul', 'ankara', 'berlin', 'hamburg', 'munich', 'paris', 'lyon', 'madrid', 'lisbon', 'porto', 'rome'] as const;
type ShopCity = (typeof ITEMS)[number];
const ShopCityItems: readonly [ShopCity, ...ShopCity[]] = ITEMS;
defineLiteral(ShopCityItems, FQN.of('ShopCity'));

class BranchSearchDto {
  @Field('velo.shop.ShopCity')
  city!: ShopCity;
}

try {
  parseInput({ city: 'oslo' }, BranchSearchDto);
} catch (e) {
  const [item] = (e as ValidationError).items;
  if (item instanceof ChoiceMismatchError) out('item.params', item.params); // a city we don't serve yet
}`,
      },
      {
        id: 'literals-checks-narrow',
        title: 'The city the mobile app sends in a header',
        intro:
          'The mobile app sends the rider’s city in a header, as `Porto` or `porto`. A header is no DTO, so the value is narrowed with the list before it is used as a `ShopCity`; a plain `as ShopCity` would let anything through.',
        kind: 'run',
        logs: false,
        code: `// src/branches/city-header.ts
import { defineLiteral, defineNamespace } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

// leyyo-define:literal
const ITEMS = ['izmir', 'istanbul', 'ankara', 'berlin', 'hamburg', 'munich', 'paris', 'lyon', 'madrid', 'lisbon', 'porto', 'rome'] as const;
type ShopCity = (typeof ITEMS)[number];
const ShopCityItems: readonly [ShopCity, ...ShopCity[]] = ITEMS;
defineLiteral(ShopCityItems, FQN.of('ShopCity'));

function cityOf(header: string | undefined): ShopCity | undefined {
  const city = header?.trim().toLowerCase();
  // the list holds ShopCity values, so it is widened to ask about any string
  return city !== undefined && (ShopCityItems as readonly string[]).includes(city) ? (city as ShopCity) : undefined;
}

const city = cityOf('Porto');
out('city', city);`,
      },
    ],
    nest: '`@IsIn(cities)` answers 400 with the sentence `city must be one of the following values: ...`, every value listed, in a message the client has to parse.',
  },
  {
    id: 'texts',
    level: 'scale',
    label: 'The texts of the values',
    summary:
      'A value is shown to people in their language: `cargo` is “Cargo” and “Kargo”. The texts live in the language files of the package, one entity per literal under its FQN, a text per value (`assets/i18n/en.json`, `tr.json`); the text server of the platform serves them, and a front end reads them by the FQN and the value. `getFqn(BikeKindItems)` gives that FQN back from the list. Here a literal is simpler than an enum: its value is one kebab-case string that is at once what the wire carries, what the code compares with and the key of its text (`cargo` under `velo.shop.BikeKind`). An enum member has two names, the key the code reads (`PaymentStatus.Paid`) and the value the wire sends (`paid`); its texts are keyed by the value, so a translator and a developer talk about two different words, and a numeric enum sends `1`, which no text file can say anything useful about. (GraphQL is the same for both: an enum value there must be a name, so the GraphQL packages publish `in-progress` as `IN_PROGRESS` and map it back, for literals and enums alike.) English is required for every value of every literal; the test `leyyo generate literal` writes keeps the values and the texts together, so a value added without its text fails the tests, not a screen.',
    examples: [
      {
        id: 'literals-texts',
        title: 'Electric bikes, and a filter that said “undefined”',
        intro:
          'The day `electric` was added, the English filter of the app showed an empty chip: the value went in, its text did not. The generated test checks just this; here is the same check as the release script of the fleet team runs it over the language files.',
        kind: 'run',
        logs: false,
        code: `// tools/check-texts.ts
import { defineLiteral, defineNamespace, getFqn } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

// leyyo-define:literal
const ITEMS = ['city', 'cargo', 'electric'] as const;
type BikeKind = (typeof ITEMS)[number];
const BikeKindItems: readonly [BikeKind, ...BikeKind[]] = ITEMS;
defineLiteral(BikeKindItems, FQN.of('BikeKind'));

// src/assets/i18n/en.json and tr.json, as they were that day
const en: Record<string, Record<string, string>> = { 'velo.shop.BikeKind': { city: 'City', cargo: 'Cargo' } };
const tr: Record<string, Record<string, string>> = { 'velo.shop.BikeKind': { city: 'Şehir', cargo: 'Kargo', electric: 'Elektrikli' } };

const fqn = getFqn(BikeKindItems) ?? ''; // the texts live under the literal's FQN
const missingIn = (file: typeof en) => BikeKindItems.filter((kind) => file[fqn]?.[kind] === undefined);

out("tr[fqn]?.['cargo']", tr[fqn]?.['cargo']); // the chip a Turkish rider reads: the value is the key
out('missingIn(en)', missingIn(en));
out('missingIn(tr)', missingIn(tr));`,
      },
    ],
    nest: 'The texts of an enum are a map of your own, in code or in a translation file, with nothing that keeps them next to the values.',
  },
  {
    id: 'display',
    level: 'scale',
    label: 'An icon and a colour per value',
    summary:
      'What a menu, a combo or a badge shows next to the text of a value is given once, with the list: `defineLiteral(Items, fqn, { display: { value: { icon, color, bgColor, url } } })`, each field optional, each value optional; `defineEnum` takes the same, by value (its text for a number). `valueDisplays.of(Items)` gives the fields of every value and `valueDisplays.find(Items, value)` those of one, both by the FQN too; a value without an entry has none, and a list without `display` gives `undefined`. The fields change nothing of the type: cast, schema and texts stay as they are. Such a list is shown with a `DisplayLookup` (`{ id, name, icon?, color?, bgColor?, url? }`): an entity’s view fills the fields next to the name of a stored value, its GraphQL type implements `DisplayLookup`, and `leyyo extract` writes `type BikeKindLookup = DisplayLookup<BikeKind>`, which is why `display` is written in place in the call (`/refs-and-lookups/#display`). The definition is checked before anything is registered: a key that is not a value is `leyyo.core.display.unknown-value`, a field other than the four `leyyo.core.display.unknown-field`, an entry that is not an object or a field that is not a non-empty text `leyyo.core.display.invalid-field`, each a developer error where the list is defined.',
    examples: [
      {
        id: 'literals-display',
        title: 'The same bolt icon in the app, the kiosk and the report',
        intro:
          'Electric bikes had a bolt in the app, a plug at the kiosk and nothing in the weekly report. The icons moved next to the values, so every screen asks one place. A week later someone added a display entry for `tandem`, a kind Velo does not have: the service did not start.',
        kind: 'run',
        logs: false,
        code: `// src/fleet/bike-kind.ts
import { defineLiteral, defineNamespace, valueDisplays } from '@leyyo/core';
import type { DeveloperError } from '@leyyo/core'; // hide

const FQN = defineNamespace('velo.shop');

// leyyo-define:literal
const ITEMS = ['city', 'cargo', 'electric'] as const;
type BikeKind = (typeof ITEMS)[number];
const BikeKindItems: readonly [BikeKind, ...BikeKind[]] = ITEMS;
defineLiteral(BikeKindItems, FQN.of('BikeKind'), {
  display: {
    cargo: { icon: 'box' },
    electric: { icon: 'bolt', color: '#f9a825' },
  },
});

// src/fleet/kind-badge.ts
out("find(BikeKindItems, 'electric')", valueDisplays.find(BikeKindItems, 'electric'));
out("find('velo.shop.BikeKind', 'cargo')", valueDisplays.find('velo.shop.BikeKind', 'cargo')); // by the FQN too
out("find(BikeKindItems, 'city')", valueDisplays.find(BikeKindItems, 'city')); // no entry, no fields

// src/fleet/tandem.ts: an entry for a value the list does not have
const TANDEM = ['solo', 'duo'] as const;
try {
  defineLiteral(TANDEM, FQN.of('Seats'), { display: { tandem: { icon: 'users' } } } as never);
} catch (e) {
  out('(e as DeveloperError).code', (e as DeveloperError).code);
}`,
      },
    ],
    nest: 'An enum has no place for it: a `Record<BikeKind, string>` of icons in every front end, checked by nobody.',
  },
  {
    id: 'platform',
    level: 'scale',
    label: 'The literals the platform defines',
    summary:
      'The core and the packages use literals of their own, each with its FQN, so a field of yours can name them and a front end finds their texts: `EnvironmentItems` (`leyyo.core.Environment`: `production`, `development`, `staging`, `test`, the values of `NODE_ENV` and `DEPLOY_ENV`), `ExtraModeItems` (`strip`, `allow`, `reject`: what a DTO does with fields it does not declare), `ConfigKeyCaseItems` (`as-is`, `kebab`, `snake`, `upper-snake`: how `@ConfigKey` spells a key), `LanguageCodeItems` (`leyyo.core.LanguageCode`: the 183 two-letter codes of ISO 639-1, without the withdrawn `iw`, `in`, `ji`, `mo` and `sh`) and `ConfigChangeOutcomeItems` of `@leyyo/app-config` (`leyyo.config.CHANGEOUTCOME_TODO`: how a change while running ended). A language code is not a language tag: `tr` is one, `tr-TR` is a tag of BCP 47, and `languageTags` reads tags the way the core, the rule packages and the locales do: `canonical(tag)` writes one in its canonical form (`TR-tr` is `tr-TR`, `en-latn-us` is `en-Latn-US`; `undefined` when it is not well formed, as `tr_TR`), `rangesOf(header)` reads an `Accept-Language` value, best first, without `*`, `q=0` and weights that are no weight.',
    examples: [
      {
        id: 'literals-platform-language',
        title: 'The language a rider picks in the profile',
        intro:
          'The profile screen sends the language the rider picked, sometimes as `TR`. A field names the language codes of the core by their FQN, like a literal of your own; an old Android sends `iw` for Hebrew, a code ISO withdrew long ago, and it is refused with a `ChoiceMismatchError`.',
        kind: 'run',
        logs: false,
        code: `// src/riders/profile.dto.ts
import { Field, parseInput, type ValidationError } from '@leyyo/core';

class ProfileDto {
  @Field('leyyo.core.LanguageCode')
  language!: string;
}

const profile = parseInput<ProfileDto>({ language: 'TR' }, ProfileDto);
out('profile.language', profile.language);

try {
  parseInput<ProfileDto>({ language: 'iw' }, ProfileDto);
} catch (e) {
  out('refused', (e as ValidationError).items.map((item) => item.name));
}`,
      },
      {
        id: 'literals-platform-tags',
        title: 'The languages a browser asks for',
        intro:
          'The web shop picks the language of a first visit from `Accept-Language`, and one browser plugin sends `fr;q=2`, a weight that is no weight. `rangesOf` reads the header best first and leaves out `*`, `q=0` and the broken weight.',
        kind: 'run',
        logs: false,
        code: `// src/web/language.middleware.ts
import { languageTags } from '@leyyo/core';

const accepted = languageTags.rangesOf('de;q=0, en-GB;q=0.8, tr-TR, *;q=0.5, fr;q=2, en;q=0.8');
out('accepted', accepted);

const saved = languageTags.canonical('TR-tr'); // what the rider's profile keeps
out('saved', saved);`,
      },
    ],
    nest: 'No such lists: an environment is a string read from `process.env`, a language code a string checked by `@IsISO6391` of class-validator, and `Accept-Language` is read by a library of your choice.',
  },
  {
    id: 'enum',
    level: 'extend',
    label: 'An enum you do not own',
    summary:
      'A library that ships a TypeScript enum (a payment provider’s statuses, a cloud SDK’s regions) can not be turned into a literal, but it can still be a type with an FQN: `defineEnum(Enum, fqn, { alt })` registers it, and a field names it like any literal. Its values, its keys and the extra spellings are taken, all in any case, so `PAID`, `Paid` and `paid` are one value; a value it does not have is refused with a `ChoiceMismatchError`, as outside a literal. New code of your own writes literals; numeric enums are never written (their values say nothing in a log or an answer).',
    examples: [
      {
        id: 'literals-enum',
        title: 'The statuses of a payment provider’s webhook',
        intro:
          'The payment provider’s SDK ships its statuses as an enum, and its webhook sends them in capitals; their older API still says `settled`. The enum is theirs; only its FQN and that one extra spelling are Velo’s.',
        kind: 'run',
        logs: false,
        code: `// src/payments/payment-status.ts
import { defineEnum, defineNamespace, Field, parseInput } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

// from the provider's SDK: not ours to change
enum PaymentStatus {
  Pending = 'pending',
  Paid = 'paid',
  Refunded = 'refunded',
}
defineEnum(PaymentStatus, FQN.of('PaymentStatus'), { alt: { settled: PaymentStatus.Paid } });

// src/payments/payment-webhook.dto.ts
class PaymentWebhookDto {
  @Field('velo.shop.PaymentStatus')
  status!: PaymentStatus;
}

const loud = parseInput<PaymentWebhookDto>({ status: 'PAID' }, PaymentWebhookDto);
out('loud.status', loud.status);
const legacy = parseInput<PaymentWebhookDto>({ status: 'settled' }, PaymentWebhookDto);
out('legacy.status', legacy.status);`,
      },
    ],
    nest: '`@IsEnum(PaymentStatus)` takes the values only, in their exact case; a key or another spelling is a transform of your own.',
  },
];
