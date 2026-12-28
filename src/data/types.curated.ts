/**
 * The types page (`/types/`), in four parts: the type expressions of a field (unions, literals,
 * collections, maps, tuples), generic DTOs and unions of DTOs told apart by a field, all checked
 * and cast at run time. Each example starts from a moment of a Velo developer told in its intro and
 * shows the code where it lives in the app, with its file name; what only makes the page run (a
 * `try` around a class that fails as it is defined) is hidden (`// hide`). Each example's code is
 * run as it is by `npm run examples:generate types` (`commands/examples.cjs`); its outputs go into
 * `types.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const TYPES_SECTIONS: readonly PiiSink[] = [
  {
    id: 'expressions',
    level: 'build',
    label: 'A type written as TypeScript writes it',
    summary:
      "A field says its type in the syntax of TypeScript: a union (`or`), a literal, a list, a map, a tuple, `null`. The input pipeline (`parseInput`, which every transport runs on a body) checks a value against it and casts what JSON can not carry (a number sent as text, a map sent as an object), and every wrong value is named with its path, all at once. A union also says when a text may be empty: `PlainText` refuses `''` on purpose (`leyyo.rule.NotEmpty`), since an empty name or title is nearly always a mistake, so a field that may be empty is `PlainText | ''` (the expression `\"leyyo.core.PlainText | ''\"`), or `PlainText | undefined` to leave the field out. Why do we suggest an interface over a class? An interface leaves nothing in JavaScript (the boxes under the examples show the TypeScript and what it becomes side by side), so a file that uses it imports nothing when the code runs and can never be part of an import cycle; the same type goes to the front end in the service's types package as it is, with no decorators, no class to build and no metadata library in the browser bundle; a body stays the plain object it came as, with no `new` to forget; and its rules live in the type (`Integer<{ min: 1; max: 72 }>`), which `leyyo extract` records in `types.json`, so a rule has one place to change. A class is still the right tool where it does something an interface can not: a default value (`currency = 'EUR'`), methods and getters, config and settings sections (`port = 3000`, changes while running), errors (told apart by `instanceof`), whole-object rules of your own, and entities and commands that read their fields with `@Infer`.",
    examples: [
      {
        id: 'types-expressions',
        title: 'Rental plans from the back office, as JSON sends them',
        intro:
          'The back office edits rental plans in a form that sends numbers as text and the stock per city as an object. The handler used to fix each field by hand and still let `"weekly"` through. The plan says its types once; the second plan, typed in a hurry, is refused with all four mistakes.',
        kind: 'run',
        logs: false,
        compiled: 'rental-plan',
        code: `// src/plans/rental-plan.dto.ts
import { Field, parseInput, type ValidationError } from '@leyyo/core';

class RentalPlan {
  @Field("'hourly' | 'daily'")
  kind!: 'hourly' | 'daily';

  @Field('leyyo.core.Integer | null')
  maxHours!: number | null; // null: no limit

  @Field('List<leyyo.core.PlainText>')
  extras!: string[];

  @Field('Map<leyyo.core.PlainText, leyyo.core.Integer>')
  stock!: Map<string, number>;

  @Field('[leyyo.core.Integer, leyyo.core.Integer]')
  openHours!: [number, number]; // from, to

  @Field("leyyo.core.PlainText | ''")
  note!: string; // may be left empty
}
// compiled-end

const plan = parseInput<RentalPlan>(
  { kind: 'hourly', maxHours: '12', extras: ['helmet', 'lock'], stock: { izmir: '7', berlin: 3 }, openHours: ['9', '18'], note: '' },
  RentalPlan,
);
out('plan.maxHours', plan.maxHours);
out("plan.stock.get('izmir')", plan.stock.get('izmir')); // a Map, not an object
out('plan.openHours', plan.openHours);

try {
  parseInput({ kind: 'weekly', maxHours: 1.5, extras: [''], stock: {}, openHours: ['9'], note: '' }, RentalPlan);
} catch (e) {
  const mistakes = (e as ValidationError).items.map((item) => item.message);
  out('mistakes', mistakes);
}`,
      },
      {
        id: 'types-expressions-interface',
        title: 'The same plan as an interface (suggested)',
        intro:
          'The TypeScript type is the type expression: `leyyo extract` writes `Integer | null` as `leyyo.core.Integer | null` and the tuple as a tuple, so the cast is the same with nothing written twice, and the back office front end imports this very interface.',
        kind: 'run',
        logs: false,
        compiled: 'rental-plan',
        code: `// src/plans/rental-plan.ts
import { defineNamespace, parseInput } from '@leyyo/core';
import type { Integer, PlainText } from '@leyyo/rule-types';

const FQN = defineNamespace('velo.plans');

export interface RentalPlan {
  kind: 'hourly' | 'daily';
  maxHours: Integer | null;
  extras: PlainText[];
  stock: Map<PlainText, Integer>;
  openHours: [Integer, Integer];
  note: PlainText | '';
}
// compiled-end

const plan = parseInput<RentalPlan>(
  { kind: 'hourly', maxHours: '12', extras: ['helmet', 'lock'], stock: { izmir: '7', berlin: 3 }, openHours: ['9', '18'], note: '' },
  FQN.of('RentalPlan'),
);
out('plan.maxHours', plan.maxHours);
out("plan.stock.get('izmir')", plan.stock.get('izmir'));
out('plan.openHours', plan.openHours);`,
      },
    ],
    nest: 'class-validator checks a field with a decorator per rule (`@IsIn`, `@IsInt`, `@IsArray`, `@ValidateNested`) and class-transformer casts with `@Type`; a union of types or a tuple has no decorator of its own. With zod the schema says it (`z.union`, `z.tuple`, `z.map`), apart from the TypeScript type.',
  },
  {
    id: 'generics',
    level: 'scale',
    label: 'Generic DTOs',
    summary:
      "A DTO can take type parameters (`@Dto({ params: ['T'] })`) and use them in its fields (`T[]`, `Map<string, T>`). TypeScript erases them when the code runs, so `@Dto` keeps their names for the cast. A use gives the arguments, `generic(Page, Bike)`; every level is cast and checked with them, the validators of the item type running at their path in the page, and a subclass can fix a parameter once (`bind`).",
    examples: [
      {
        id: 'types-generics',
        title: 'One generic DTO for the pages of another service',
        intro:
          'The app’s own list endpoints need no page class: they answer `HttpList<T>` of `@leyyo/common-http`. The fleet service of a partner answers its pages in a shape of its own, `items` and `total`, for bikes, stations and rentals alike, and the gateway had five classes that differed only in their items. One generic page reads them all, and the bike page binds it once, so a short model name fails at its place inside the page.',
        kind: 'run',
        logs: false,
        compiled: 'page',
        code: `// src/shared/page.dto.ts
import { Dto, Field, generic, parseInput, type ValidationError } from '@leyyo/core';
import { MinLength } from '@leyyo/rule-validator';

class BikeDto {
  @Field('leyyo.core.PlainText')
  @MinLength(3)
  model!: string;
}

@Dto({ params: ['T'] }) // the parameter's name, kept for the cast
class PageDto<T> {
  @Field('T[]')
  items!: T[];

  @Field('leyyo.core.Integer')
  total = 0;
}

@Dto({ bind: { T: BikeDto } })
class BikePage extends PageDto<BikeDto> {}
// compiled-end

// what the fleet service answered, read by the app's gateway
const page = parseInput<PageDto<BikeDto>>({ items: [{ model: 'Trail Blazer' }], total: '1' }, generic(PageDto, BikeDto));
out('page', page);

try {
  parseInput({ items: [{ model: 'TB' }] }, BikePage);
} catch (e) {
  const paths = (e as ValidationError).items.map((item) => item.params['path']);
  out('paths', paths);
}`,
      },
      {
        id: 'types-generics-interface',
        title: 'The same page as a generic interface (suggested)',
        intro:
          'The type parameter is TypeScript’s own; a use names the arguments in the type expression, by FQN. The items stay plain objects. An interface has no default, so `total` is sent.',
        kind: 'run',
        logs: false,
        compiled: 'page',
        code: `// src/shared/page.ts
import { defineNamespace, parseInput } from '@leyyo/core';
import type { Integer, PlainText } from '@leyyo/rule-types';

const FQN = defineNamespace('velo.lists');

export interface Bike {
  model: PlainText;
}
export interface Page<T> {
  items: T[];
  total: Integer;
}
// compiled-end

const page = parseInput<Page<Bike>>({ items: [{ model: 'Trail Blazer' }], total: '1' }, 'velo.lists.Page<velo.lists.Bike>');
out('page', page);`,
      },
    ],
    nest: 'A generic class is erased at run time: `ValidateNested` with `@Type(() => ...)` needs a concrete class, so each page of each item type is a class of its own (`OrderPage extends Page`), and `@nestjs/swagger` needs `ApiExtraModels` and `getSchemaPath` for it.',
  },
  {
    id: 'unions',
    level: 'scale',
    label: 'A union of DTOs',
    summary:
      "A field can hold one of several DTOs (`Car | Truck`). The members’ own literal fields tell them apart (`type: 'truck'`), so the value becomes an instance of the right class and only its rules run; `@Discriminator` or `@DiscriminatorKeys` name the field or the keys where the members do not say it themselves. A union that can not be told apart fails the start. A member without its own fields fails at their path (a cargo bike without its load at `$.bike.loadKg`), a value of no member at the telling field (`$.bike.type`). The core and `leyyo extract` pick the member by the same rules, through `variantResolver.resolve(union, members, rules, declaration)`: a package that reads unions itself (a schema writer, a code generator) asks it too, rather than guessing from the fields.",
    examples: [
      {
        id: 'types-unions',
        title: 'A city bike or a cargo bike, in one rental request',
        intro:
          'Cargo bikes came to Velo with a weight limit, and the rental request had to carry either kind. The `type` of the bike picks its class, so a cargo bike arrives as a `CargoBike` with its load cast, and only its rules run. Somebody’s tandem is refused.',
        kind: 'run',
        logs: false,
        compiled: 'bikes',
        code: `// src/rentals/rental-request.dto.ts
import { defineNamespace, Field, Fqn, parseInput, type ValidationError } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

@Fqn(FQN) // the union below finds the class by this name
class CityBike {
  @Field("'city'")
  type = 'city' as const;

  @Field('leyyo.core.Integer')
  gears!: number;
}

@Fqn(FQN)
class CargoBike {
  @Field("'cargo'")
  type = 'cargo' as const;

  @Field('leyyo.core.Integer')
  loadKg!: number;
}

class RentalRequest {
  @Field('velo.shop.CityBike | velo.shop.CargoBike')
  bike!: CityBike | CargoBike;
}
// compiled-end

const request = parseInput<RentalRequest>({ bike: { type: 'cargo', loadKg: '80' } }, RentalRequest);
if (request.bike instanceof CargoBike) out('request.bike.loadKg', request.bike.loadKg);

try {
  parseInput({ bike: { type: 'tandem' } }, RentalRequest);
} catch (e) {
  const refused = (e as ValidationError).items.map((item) => item.message);
  out('refused', refused);
}`,
      },
      {
        id: 'types-unions-interface',
        title: 'The same union of interfaces (suggested)',
        intro:
          'The literal `type` of each interface tells them apart, as the classes’ did; the bike stays a plain object, so the code asks its `type` instead of `instanceof`.',
        kind: 'run',
        logs: false,
        compiled: 'bikes',
        code: `// src/rentals/rental-request.ts
import { defineNamespace, parseInput } from '@leyyo/core';
import type { Integer } from '@leyyo/rule-types';

const FQN = defineNamespace('velo.catalog');

export interface CityBike {
  type: 'city';
  gears: Integer;
}
export interface CargoBike {
  type: 'cargo';
  loadKg: Integer;
}
export interface RentalRequest {
  bike: CityBike | CargoBike;
}
// compiled-end

const request = parseInput<RentalRequest>({ bike: { type: 'cargo', loadKg: '80' } }, FQN.of('RentalRequest'));
if (request.bike.type === 'cargo') out('request.bike.loadKg', request.bike.loadKg);`,
      },
    ],
    nest: 'class-transformer picks a class with `@Type(() => Base, { discriminator: { property, subTypes } })`; class-validator then checks it with `@ValidateNested`. zod has `z.discriminatedUnion`.',
  },
  {
    id: 'checks',
    level: 'scale',
    label: 'The names a type expression may use',
    summary:
      'A type expression is parsed once, when its field is defined, and a mistake in its syntax fails there, as a `TypeSyntaxError` with the column it is at: the service never starts with a broken type. Its names are the built-in types (`BUILTIN_TYPES`: `unknown`, `any`, `undefined`, `string`, `leyyo.core.PlainText`, `number`, `leyyo.core.Integer`, `boolean`, `bigint`, `date`, `symbol`, `object`, `Array`, `List`, `Set`, `Map`, `Record`), the types the packages define by FQN (`leyyo.core.Email`, the formats of `@leyyo/rule-types`), the literals and enums, and the DTOs by their FQN. `unknown` and `any` keep a value as it came, but not at any depth: in what a caller sends, a value nested deeper than the input limit (`INPUT_MAX_DEPTH`, 64 levels) is refused at the path of its field; a value the service made itself (an answer) is not measured. A name nobody defines fails at its first use as the `DeveloperError` `leyyo.core.type.unknown`, and the editor plugin warns of it while the field is written. A union with a member inside another member fails too (`leyyo.core.type.held-member`): `string | leyyo.core.Email` never picks the email, since every email is a string first, and `List<T> | T[]` names one type twice. `unionMembers.heldOf(node, primitiveOf)` finds such a member: for `string | leyyo.core.Email | leyyo.core.Url` with `formatPrimitiveOf` it answers the member `leyyo.core.Email`, its holder `string`, the reason `format` and the rest of the union; the core asks it with the primitives of its formats, `leyyo extract` with the formats it knows.',
    examples: [
      {
        id: 'types-checks',
        title: 'A bracket lost in a rebase',
        intro:
          'A rebase ate the closing `>` of a type, and nobody saw it in the diff. The service does not start; the message says the column, so the fix takes a second instead of a deploy.',
        kind: 'run',
        logs: false,
        code: `// src/stations/opening-hours.dto.ts
import { Field } from '@leyyo/core';

try { // hide
class OpeningHoursDto {
  @Field('List<leyyo.core.Integer')
  hours!: number[];
}
} catch (e) { out('the start stops with', (e as Error).message); } // hide`,
      },
      {
        id: 'types-checks-unknown',
        title: 'A name nobody defines',
        intro:
          'A misspelt FQN is syntax all right, so it passes the start; the first return that uses it fails with a developer error that names it, before any rider’s data is touched.',
        kind: 'run',
        logs: false,
        code: `// src/returns/return.dto.ts
import { type DeveloperError, Field, parseInput } from '@leyyo/core';

class ReturnDto {
  @Field('velo.shop.FrameSise')
  frame!: string; // FrameSize, with a typo
}

try { // hide
parseInput({ frame: 'TRK-004217' }, ReturnDto);
} catch (e) { out('the first return fails with', \`\${(e as DeveloperError).code}: \${(e as DeveloperError).message}\`); } // hide`,
      },
    ],
    nest: 'Types are TypeScript only; at run time a decorator per rule says what to check, and a misspelt `@Type(() => ...)` is a reference error at load.',
  },
  {
    id: 'in-code',
    level: 'scale',
    label: 'Casting and checking a value in code',
    summary:
      "What a field does to its value, code does with `cast(value, type)`: the type is an expression, a parsed node or a class, the input is never changed, and every wrong place is one `TypeMismatchError` in the `TypeCheckError` it throws, and every broken rule of a format inside it (an address of an `Email[]`) one `RuleViolationError`, each with its path. An answer is cast too, but only to its type: the formats in it neither reshape it nor check it, so a stored row that breaks a rule of today does not turn a whole list into a 500. `tryCast` gives the error back instead of throwing it, for a value that may be wrong (a row of an import file); `assertType` and `isType` only check, nothing is converted: `isType(12, 'leyyo.core.Integer')` is `true`, `isType('12', ...)` `false`. A cast is lenient by default, as a query string or an environment needs: numeric text, one-item arrays and the boolean words of `TRUE_WORDS` and `FALSE_WORDS` (trimmed, in any case); `strict: true` takes exact types only, so `tryCast('12', 'leyyo.core.Integer', { strict: true })` fails with `Expected leyyo.core.Integer at $, got string`. `parseBoolean` and `parseNumber` are those lenient readings alone: `' YES '` is `true`, `'off'` `false`, `' 42 '` `42`, `'1e3'` `1000`, and anything they do not know (`'2'` as a boolean, `''`, `'0x10'`) is `undefined`, never a guess.",
    examples: [
      {
        id: 'types-in-code',
        title: 'The extras of each station, from the operations spreadsheet',
        intro:
          'Operations keeps the extras of each station in a spreadsheet, where people type `yes`, `Off` or `1` as they like. The import reads each row with the same type expressions a field uses, and a row that is wrong is skipped, not the whole file.',
        kind: 'run',
        logs: false,
        code: `// src/stations/extras-import.ts
import { cast, tryCast } from '@leyyo/core';

const extras = cast<Map<string, boolean>>({ helmet: 'yes', lock: 'Off', basket: '1' }, 'Map<leyyo.core.PlainText, boolean>');
out('Object.fromEntries(extras)', Object.fromEntries(extras));

// the opening hours of the next row: one cell says "noon"
const hours = tryCast<[number, number]>(['9', 'noon'], '[leyyo.core.Integer, leyyo.core.Integer]');
if (!hours.ok) out('skipped', hours.error.items.map((item) => item.message));`,
      },
      {
        id: 'types-in-code-check',
        title: 'Trust, but check what the cache gives back',
        intro:
          'An old release wrote the stock of Berlin as text into the cache, and the station screen added `"3" + 1`. Values that come back from somewhere you don’t control are checked, not converted: the check either passes or says where it broke.',
        kind: 'run',
        logs: false,
        code: `// src/stations/stock.cache.ts
import { assertType, type TypeCheckError } from '@leyyo/core';

function readStock(cached: unknown): Record<string, number> {
  assertType(cached, 'Record<leyyo.core.PlainText, leyyo.core.Integer>'); // nothing is cast here
  return cached as Record<string, number>;
}

try {
  readStock({ izmir: 7, berlin: '3' });
} catch (e) {
  out('broken', (e as TypeCheckError).items.map((item) => item.message));
}`,
      },
    ],
    nest: 'class-transformer `plainToInstance` and class-validator `validate`, on a class written for the purpose; a single value or a tuple has no class. `@Transform` writes the boolean words by hand.',
  },
  {
    id: 'own-type',
    level: 'extend',
    label: 'A type of your own',
    summary:
      "A value with a form of its own (a frame number, an IBAN, a SKU) becomes a type with `defineType({ name, apply, mask, properties })`: `apply` casts or refuses a value (`ctx.fail(...)` names the path), `mask` says how its values are shown in logs (the last four characters, not nothing): a type with a mask is personal data on its own, so every field of it is masked without `@Pii`, in lists too, and `properties['json-schema']` gives the schema the API document writes for it, as it is. Its FQN is a name every field of every package may use, one definition for the whole platform; the formats of `@leyyo/rule-types` are defined this way.",
    examples: [
      {
        id: 'types-own-type',
        title: 'The frame number, written once for the whole platform',
        intro:
          'The frame number of a bike (three letters, a dash, six digits) was checked by a regular expression copied into four services, two of them without the trim. Now it is a type: written upper-case whatever came, masked in every log line by its type alone, and refused at its path when it does not fit.',
        kind: 'run',
        code: `// src/fleet/frame-number.type.ts
import { defineNamespace, defineType, Field, Fqn, logger, parseInput, type ValidationError, type WalkContext } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');
const PATTERN = /^[A-Z]{3}-\\d{6}$/;
defineType({
  name: 'velo.shop.FrameNumber',
  apply: (value: unknown, _args, ctx: WalkContext) => {
    const text = typeof value === 'string' ? value.trim().toUpperCase() : '';
    return PATTERN.test(text) ? text : ctx.fail('velo.shop.FrameNumber', value);
  },
  mask: (value: unknown) => \`***-**\${String(value).slice(-4)}\`, // enough for support to find the bike
  properties: { 'json-schema': { type: 'string', pattern: PATTERN.source } },
});

// src/fleet/bike.dto.ts
@Fqn(FQN)
class BikeDto {
  @Field('velo.shop.FrameNumber')
  frame!: string;

  @Field('List<velo.shop.FrameNumber>')
  spares!: string[];
}

const log = logger.named('velo.fleet');
const bike = parseInput<BikeDto>({ frame: ' trk-004217', spares: ['TRK-000001'] }, BikeDto);
log.info('bike registered', { bike });

try {
  parseInput({ frame: 'TRK-42', spares: ['x'] }, BikeDto);
} catch (e) {
  out('refused', (e as ValidationError).items.map((item) => item.params['path']));
}`,
      },
    ],
    nest: 'A class-validator constraint (`registerDecorator`) checks it; masking and the OpenAPI schema are written apart, by hand, per use.',
  },
  {
    id: 'trees',
    level: 'extend',
    label: 'Type trees, for package authors',
    summary:
      "A package that writes types instead of reading them (a schema reader, a code generator, a remote client) builds the tree an expression parses into: `refType(name, ...args)`, `tupleType`, `unionType` and `intersectionType` (one member is that member), `literalType`; `formatType` prints it back, and `parseType(formatType(node))` gives the same tree. `substituteType(node, bindings)` fills the parameters of a generic type. A class is a node too: `classNode(Cls)` names it by its FQN (a class without one gets a name only this process knows), `classOfNode(node)` finds the class again, or the class made for a shape. A cast tags the lists, sets and records it makes with their type, as a non-enumerable `TYPE_TAG` that JSON, spreading and logs never show: `getTypeTag` reads it, `tagType` and `asType` set it (a frozen object keeps it aside), `cloneTagged` copies a value with its tag, as the pipes do, while a spread (`[...list]`) loses it. A `defineType` of your own reports with `ctx.fail(...)`, which returns `FAILED`; its messages say `kindOf(value)` (never the value: `null`, `array`, `object`, `Date`, `NaN`, `string`, ...) at `formatPath(segments)` (`['docks', 2, 'slots', { key: 0 }, 'bike id']` is `$.docks[2].slots(k:0)[\"bike id\"]`); `isPlainObject` tells a plain object (one made by `Object.create(null)` too) from an instance such as a `Date`, or an array.",
    examples: [
      {
        id: 'types-trees',
        title: 'The types of a generated client',
        intro:
          'Velo’s partner SDK is generated from the API, and its generator builds the types in code instead of gluing strings together: a map of opening hours, a generic page filled with bikes, and a class named by its FQN.',
        kind: 'run',
        logs: false,
        code: `// tools/sdk-generator/types.ts
import { classNode, classOfNode, defineNamespace, formatType, Fqn, parseType, refType, literalType, substituteType, tupleType, unionType } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

const status = unionType(literalType('open'), literalType('closed'));
const hours = refType('Map', refType('string'), tupleType(refType('leyyo.core.Integer'), status));
out('formatType(hours)', formatType(hours));

const page = parseType('Map<string, T[]> | T');
const bikes = substituteType(page, new Map([['T', refType('velo.shop.Bike')]]));
out('formatType(bikes)', formatType(bikes));

@Fqn(FQN)
class Dock {}
const dock = classNode(Dock);
out('formatType(dock)', formatType(dock));
out('classOfNode(dock)?.name', classOfNode(dock)?.name); // back to the class`,
      },
      {
        id: 'types-trees-tags',
        title: 'A pipe that copies a list without losing its type',
        intro:
          'A pipe of the platform team sorted the tags of a bike with `[...tags].sort()`, and the OpenAPI writer downstream no longer knew what the list held. A cast leaves its type on the list as a tag JSON never shows; `cloneTagged` copies it along, a spread does not.',
        kind: 'run',
        logs: false,
        code: `// src/platform/sort-tags.pipe.ts
import { cast, cloneTagged, formatType, getTypeTag } from '@leyyo/core';

const tags = cast<string[]>(['lock', 'basket', 'lock'], 'List<leyyo.core.PlainText>');
out('JSON.stringify(tags)', JSON.stringify(tags)); // the tag never shows

const sorted = cloneTagged(tags).sort(); // keeps the tag
const tag = getTypeTag(sorted);
if (tag) out('formatType(tag)', formatType(tag));`,
      },
    ],
    nest: 'Types are erased: `Reflect.getMetadata("design:type")` gives `Array` or `Object` for a field, without its items, and a generator reads the TypeScript sources instead.',
  },
];
