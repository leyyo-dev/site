/**
 * The types page (`/types/`), in four parts: the type expressions of a field (unions, literals,
 * collections, maps, tuples), generic DTOs and unions of DTOs told apart by a field, all checked
 * and cast at run time. Each example's code is shown as it is written here and run as it is by
 * `npm run examples:generate types` (`commands/examples.cjs`); its outputs go into
 * `types.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const TYPES_SECTIONS: readonly PiiSink[] = [
  {
    id: 'expressions',
    level: 'beginner',
    label: 'A type written as TypeScript writes it',
    summary:
      "A field says its type in the syntax of TypeScript: a union (`or`), a literal, a list, a map, a tuple, `null`. The input pipeline checks a value against it and casts what JSON can not carry (a number sent as text, a map sent as an object), and a wrong value names its path. A union also says when a text may be empty: `PlainText` refuses `''` on purpose (`leyyo.rule.NotEmpty`), since an empty name or title is nearly always a mistake, so a field that may be empty is `PlainText | ''` (the expression `\"leyyo.core.PlainText | ''\"`), or `PlainText | undefined` to leave the field out. The interface form is the suggested one: no class and no decorator to keep in step with the type, the TypeScript type is the contract that `leyyo gen` records, and an interface in the service's types package is the very type a front end imports, so both sides check one shape. Under the example the TypeScript and the JavaScript it becomes stand side by side: the interface leaves no trace at run time, and `types.json` keeps its shape.",
    examples: [
      {
        id: 'types-expressions',
        title: 'A rental plan, as JSON sends it',
        intro:
          '`parseInput` is the input pipeline every transport runs on a body. Numbers sent as text are cast, the object of `stock` becomes a `Map`, and the empty note is taken.',
        kind: 'run',
        logs: false,
        compiled: 'rental-plan',
        code: `import { Field, parseInput } from '@leyyo/core';

class RentalPlan {
  @Field("'hourly' | 'daily'") kind!: 'hourly' | 'daily';
  @Field('leyyo.core.Integer | null') maxHours!: number | null;
  @Field('List<leyyo.core.PlainText>') extras!: string[];
  @Field('Map<leyyo.core.PlainText, leyyo.core.Integer>') stock!: Map<string, number>;
  @Field('[leyyo.core.Integer, leyyo.core.Integer]') openHours!: [number, number];
  @Field("leyyo.core.PlainText | ''") note!: string;
}
// compiled-end

const plan = parseInput<RentalPlan>(
  {
    kind: 'hourly',
    maxHours: '12',
    extras: ['helmet', 'lock'],
    stock: { izmir: '7', berlin: 3 },
    openHours: ['9', '18'],
    note: '',
  },
  RentalPlan,
);
out('maxHours', plan.maxHours);
out('izmir', plan.stock.get('izmir'));
out('openHours', plan.openHours);
out('note', plan.note);`,
      },
      {
        id: 'types-expressions-interface',
        title: 'The same plan as an interface (suggested)',
        intro:
          'The TypeScript type is the type expression: `leyyo gen` writes `Integer | null` as `leyyo.core.Integer | null` and the tuple as a tuple, so the cast is the same with nothing written twice.',
        kind: 'run',
        logs: false,
        compiled: 'rental-plan',
        code: `import { defineNamespace, parseInput } from '@leyyo/core';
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
  {
    kind: 'hourly',
    maxHours: '12',
    extras: ['helmet', 'lock'],
    stock: { izmir: '7', berlin: 3 },
    openHours: ['9', '18'],
    note: '',
  },
  FQN.of('RentalPlan'),
);
out('maxHours', plan.maxHours);
out('izmir', plan.stock.get('izmir'));
out('openHours', plan.openHours);
out('note', plan.note);`,
      },
      {
        id: 'types-expressions-refused',
        title: 'A plan with four wrong values',
        intro: 'Every wrong place is named at once.',
        kind: 'run',
        logs: false,
        code: `import { Field, parseInput, ValidationError } from '@leyyo/core';

class RentalPlan {
  @Field("'hourly' | 'daily'") kind!: 'hourly' | 'daily';
  @Field('leyyo.core.Integer | null') maxHours!: number | null;
  @Field('List<leyyo.core.PlainText>') extras!: string[];
  @Field('Map<leyyo.core.PlainText, leyyo.core.Integer>') stock!: Map<string, number>;
  @Field('[leyyo.core.Integer, leyyo.core.Integer]') openHours!: [number, number];
  @Field("leyyo.core.PlainText | ''") note!: string;
}

try {
  parseInput({ kind: 'weekly', maxHours: 1.5, extras: [''], stock: {}, openHours: ['9'], note: '' }, RentalPlan);
} catch (e) {
  out('refused', (e as ValidationError).items.map((item) => item.message));
}`,
      },
    ],
    nest: 'class-validator checks a field with a decorator per rule (`@IsIn`, `@IsInt`, `@IsArray`, `@ValidateNested`) and class-transformer casts with `@Type`; a union of types or a tuple has no decorator of its own. With zod the schema says it (`z.union`, `z.tuple`, `z.map`), apart from the TypeScript type.',
  },
  {
    id: 'generics',
    level: 'expert',
    label: 'Generic DTOs',
    summary:
      "A DTO can take type parameters (`@Dto({ params: ['T'] })`) and use them in its fields (`T[]`, `Map<string, T>`). A use gives the arguments, `generic(Page, Bike)`; every level is cast and checked with them, and a subclass can fix a parameter once (`bind`).",
    examples: [
      {
        id: 'types-generics',
        title: 'One page DTO for every list',
        intro: 'The items become `BikeDto`s and the total a number.',
        kind: 'run',
        logs: false,
        compiled: 'page',
        code: `import { Dto, Field, generic, parseInput } from '@leyyo/core';

class BikeDto {
  @Field('leyyo.core.PlainText') model!: string;
}

@Dto({ params: ['T'] })
class PageDto<T> {
  @Field('T[]') items!: T[];
  @Field('leyyo.core.Integer') total = 0;
}
// compiled-end

const page = parseInput<PageDto<BikeDto>>(
  { items: [{ model: 'Trail Blazer' }], total: '1' },
  generic(PageDto, BikeDto),
);
out('items', page.items);
out('total', page.total);`,
      },
      {
        id: 'types-generics-interface',
        title: 'The same page as a generic interface (suggested)',
        intro:
          'The type parameter is TypeScript’s own; a use names the arguments in the type expression, by FQN. The items stay plain objects. An interface has no default, so `total` is sent.',
        kind: 'run',
        logs: false,
        compiled: 'page',
        code: `import { defineNamespace, parseInput } from '@leyyo/core';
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

const page = parseInput<Page<Bike>>(
  { items: [{ model: 'Trail Blazer' }], total: '1' },
  'velo.lists.Page<velo.lists.Bike>',
);
out('items', page.items);
out('total', page.total);`,
      },
      {
        id: 'types-generics-bound',
        title: 'A page bound to bikes once',
        intro: 'The validators of the item type run at their path in the page.',
        kind: 'run',
        logs: false,
        code: `import { Dto, Field, parseInput, ValidationError } from '@leyyo/core';
import { MinLength } from '@leyyo/rule-validator';

class BikeDto {
  @Field('leyyo.core.PlainText') @MinLength(3) model!: string;
}

@Dto({ params: ['T'] })
class PageDto<T> {
  @Field('T[]') items!: T[];
  @Field('leyyo.core.Integer') total = 0;
}

@Dto({ bind: { T: BikeDto } })
class BikePage extends PageDto<BikeDto> {}

try {
  parseInput({ items: [{ model: 'TB' }] }, BikePage);
} catch (e) {
  out('refused', (e as ValidationError).items.map((item) => item.params));
}`,
      },
    ],
    nest: 'A generic class is erased at run time: `ValidateNested` with `@Type(() => ...)` needs a concrete class, so each page of each item type is a class of its own (`OrderPage extends Page`), and `@nestjs/swagger` needs `ApiExtraModels` and `getSchemaPath` for it.',
  },
  {
    id: 'unions',
    level: 'expert',
    label: 'A union of DTOs',
    summary:
      "A field can hold one of several DTOs (`Car | Truck`). The members’ own literal fields tell them apart (`type: 'truck'`), so the value becomes an instance of the right class and only its rules run; `@Discriminator` or `@DiscriminatorKeys` name the field or the keys where the members do not say it themselves. A union that can not be told apart fails the start. The core and `leyyo gen` pick the member by the same rules, through `variantResolver.resolve(union, members, rules, declaration)`: a package that reads unions itself (a schema writer, a code generator) asks it too, rather than guessing from the fields.",
    examples: [
      {
        id: 'types-unions',
        title: 'A bike or a cargo bike',
        intro:
          'The value of `type` picks the class, so the bike is a `CargoBike` with its load cast. A cargo bike without its load fails at `$.bike.loadKg`, and a type of neither at `$.bike.type`.',
        kind: 'run',
        logs: false,
        compiled: 'bikes',
        code: `import { defineNamespace, Field, Fqn, parseInput, ValidationError } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

@Fqn(FQN)
class CityBike {
  @Field("'city'") type = 'city' as const;
  @Field('leyyo.core.Integer') gears!: number;
}

@Fqn(FQN)
class CargoBike {
  @Field("'cargo'") type = 'cargo' as const;
  @Field('leyyo.core.Integer') loadKg!: number;
}

class RentalRequest {
  @Field('velo.shop.CityBike | velo.shop.CargoBike') bike!: CityBike | CargoBike;
}
// compiled-end

const request = parseInput<RentalRequest>({ bike: { type: 'cargo', loadKg: '80' } }, RentalRequest);
if (request.bike instanceof CargoBike) {
  out('loadKg', request.bike.loadKg);
}

try {
  parseInput({ bike: { type: 'tandem' } }, RentalRequest);
} catch (e) {
  out('refused', (e as ValidationError).items.map((item) => item.message));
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
        code: `import { defineNamespace, parseInput, ValidationError } from '@leyyo/core';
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
if (request.bike.type === 'cargo') out('loadKg', request.bike.loadKg);

try {
  parseInput({ bike: { type: 'tandem' } }, FQN.of('RentalRequest'));
} catch (e) {
  out('refused', (e as ValidationError).items.map((item) => item.message));
}`,
      },
    ],
    nest: 'class-transformer picks a class with `@Type(() => Base, { discriminator: { property, subTypes } })`; class-validator then checks it with `@ValidateNested`. zod has `z.discriminatedUnion`.',
  },
  {
    id: 'checks',
    level: 'expert',
    label: 'The names a type expression may use',
    summary:
      'A type expression is parsed once, when its field is defined, and a mistake in its syntax fails there with the place it is at. Its names are the built-in types (`string`, `number`, `boolean`, `date`, `List`, `Map`, ...), the types the packages define by FQN (`leyyo.core.Integer`, `leyyo.core.Email`, the formats of `@leyyo/rule-types`), the literals and enums, and the DTOs by their FQN. A name nobody defines fails at its first use with `Unknown type`, and the editor plugin warns of it while the field is written. A union with a member inside another member fails too (`leyyo.core.type.held-member`): `string | leyyo.core.Email` never picks the email, since every email is a string first, and `List<T> | T[]` names one type twice. `unionMembers.heldOf(node, primitiveOf)` finds such a member; the core asks it with the primitives of its formats, `leyyo gen` with the formats it knows.',
    examples: [
      {
        id: 'types-checks',
        title: 'A type with a missing bracket',
        intro: '`parseType` is what `@Field` runs on its expression; the error says where.',
        kind: 'run',
        logs: false,
        code: `import { parseType } from '@leyyo/core';

try {
  parseType('List<leyyo.core.Integer');
} catch (e) {
  const error = e as Error;
  out('name', error.name);
  out('message', error.message);
}`,
      },
      {
        id: 'types-checks-unknown',
        title: 'A name nobody defines',
        intro: 'A typo in an FQN, found at its first use.',
        kind: 'run',
        logs: false,
        code: `import { DeveloperError, resolveType } from '@leyyo/core';

try {
  resolveType('velo.shop.FrameSise');
} catch (e) {
  const error = e as DeveloperError;
  out('code', error.code);
  out('message', error.message);
}`,
      },
      {
        id: 'types-checks-held',
        title: 'A member inside another',
        intro:
          'What a schema writer asks before it writes a union: every email is a string first, so the email member would never be picked.',
        kind: 'run',
        logs: false,
        code: `import { formatPrimitiveOf, parseType, unionMembers } from '@leyyo/core';

const contact = parseType('string | leyyo.core.Email | leyyo.core.Url');
const held = unionMembers.heldOf(contact, formatPrimitiveOf);
out('held', held);`,
      },
      {
        id: 'types-checks-builtin',
        title: 'The names that are always there',
        intro: 'What a type expression may name before any package defines more.',
        kind: 'run',
        logs: false,
        code: `import { BUILTIN_TYPES } from '@leyyo/core';

out('built in', BUILTIN_TYPES);`,
      },
    ],
    nest: 'Types are TypeScript only; at run time a decorator per rule says what to check, and a misspelt `@Type(() => ...)` is a reference error at load.',
  },
  {
    id: 'in-code',
    level: 'expert',
    label: 'Casting and checking a value in code',
    summary:
      "What a field does to its value, code does with `cast(value, type)`: the type is an expression, a parsed node or a class, the input is never changed, and every wrong place is one `TypeMismatchError` in the `TypeCheckError` it throws. `tryCast` gives the error back instead of throwing it, for a value that may be wrong (a row of an import file); `assertType` and `isType` only check, nothing is converted. A cast is lenient by default, as a query string or an environment needs: numeric text, one-item arrays and the boolean words of `TRUE_WORDS` and `FALSE_WORDS` (trimmed, in any case); `strict: true` takes exact types only. `parseBoolean` and `parseNumber` are those lenient readings alone: anything they do not know (`'2'`, `''`, `'0x10'`) is `undefined`, never a guess.",
    examples: [
      {
        id: 'types-in-code',
        title: 'Extras of a rental, from a spreadsheet',
        intro: 'Each cell arrives as text; the same expressions as on a field.',
        kind: 'run',
        logs: false,
        code: `import { cast } from '@leyyo/core';

const cells = { helmet: 'yes', lock: 'Off', basket: '1' };
const extras = cast<Map<string, boolean>>(cells, 'Map<leyyo.core.PlainText, boolean>');
out('helmet', extras.get('helmet'));
out('extras', Object.fromEntries(extras));`,
      },
      {
        id: 'types-in-code-try',
        title: 'Opening hours from a row that may be wrong',
        intro: '`tryCast` gives the error back; the import goes on with the next row.',
        kind: 'run',
        logs: false,
        code: `import { tryCast } from '@leyyo/core';

const row = tryCast<[number, number]>(['9', 'noon'], '[leyyo.core.Integer, leyyo.core.Integer]');
if (!row.ok) {
  out('skipped', row.error.items.map((item) => item.message));
}`,
      },
      {
        id: 'types-in-code-strict',
        title: 'Exact types only',
        intro: 'With `strict: true` a numeric text is no integer.',
        kind: 'run',
        logs: false,
        code: `import { tryCast } from '@leyyo/core';

const hours = tryCast('12', 'leyyo.core.Integer', { strict: true });
if (!hours.ok) {
  out('refused', hours.error.items.map((item) => item.message));
}`,
      },
      {
        id: 'types-in-code-check',
        title: 'Checking without converting',
        intro: 'A stock count that a cache gave back.',
        kind: 'run',
        logs: false,
        code: `import { assertType, isType, type TypeCheckError } from '@leyyo/core';

out('12', isType(12, 'leyyo.core.Integer'));
out("'12'", isType('12', 'leyyo.core.Integer'));

try {
  assertType({ izmir: 7, berlin: '3' }, 'Record<leyyo.core.PlainText, leyyo.core.Integer>');
} catch (e) {
  out('stock', (e as TypeCheckError).items.map((item) => item.message));
}`,
      },
      {
        id: 'types-in-code-words',
        title: 'Yes, no and numbers, as people type them',
        intro: 'What they do not know is `undefined`, never a guess.',
        kind: 'run',
        logs: false,
        code: `import { parseBoolean, parseNumber } from '@leyyo/core';

out("' YES '", parseBoolean(' YES '));
out("'off'", parseBoolean('off'));
out("'2'", parseBoolean('2'));
out("' 42 '", parseNumber(' 42 '));
out("'1e3'", parseNumber('1e3'));
out("'0x10'", parseNumber('0x10'));`,
      },
    ],
    nest: 'class-transformer `plainToInstance` and class-validator `validate`, on a class written for the purpose; a single value or a tuple has no class. `@Transform` writes the boolean words by hand.',
  },
  {
    id: 'own-type',
    level: 'guru',
    label: 'A type of your own',
    summary:
      "A value with a form of its own (a frame number, an IBAN, a SKU) becomes a type with `defineType({ name, apply, mask, properties })`: `apply` casts or refuses a value (`ctx.fail(...)` names the path), `mask` says how its values are shown in logs (the last four characters, not nothing): a type with a mask is personal data on its own, so every field of it is masked without `@Pii`, in lists too, and `properties['json-schema']` gives the schema the API document writes for it. Its FQN is a name every field of every package may use, one definition for the whole platform; the formats of `@leyyo/rule-types` are defined this way.",
    examples: [
      {
        id: 'types-own-type',
        title: 'The frame number of a bike',
        intro:
          'Three letters, a dash, six digits; written upper-case whatever came, and masked in logs by its type, with no `@Pii`.',
        kind: 'run',
        logs: false,
        code: `import { defineType, Field, parseInput, redact, resolveType, type WalkContext } from '@leyyo/core';

const PATTERN = /^[A-Z]{3}-\\d{6}$/;
defineType({
  name: 'velo.shop.FrameNumber',
  apply: (value: unknown, _args, ctx: WalkContext) => {
    const text = typeof value === 'string' ? value.trim().toUpperCase() : '';
    return PATTERN.test(text) ? text : ctx.fail('velo.shop.FrameNumber', value);
  },
  mask: (value: unknown) => \`***-**\${String(value).slice(-4)}\`,
  properties: { 'json-schema': { type: 'string', pattern: PATTERN.source } },
});

class BikeDto {
  @Field('velo.shop.FrameNumber') frame!: string;
  @Field('List<velo.shop.FrameNumber>') spares!: string[];
}

const bike = parseInput<BikeDto>({ frame: ' trk-004217', spares: ['TRK-000001'] }, BikeDto);
out('bike', bike);
out('in a log line', redact(bike));
out('schema', resolveType('velo.shop.FrameNumber').properties?.['json-schema']);`,
      },
      {
        id: 'types-own-type-refused',
        title: 'Frame numbers that do not fit',
        intro: 'The type of the example above, on another DTO.',
        kind: 'run',
        logs: false,
        code: `import { Field, parseInput, ValidationError } from '@leyyo/core';

class RepairDto {
  @Field('velo.shop.FrameNumber') frame!: string;
  @Field('List<velo.shop.FrameNumber>') parts!: string[];
}

try {
  parseInput({ frame: 'TRK-42', parts: ['x'] }, RepairDto);
} catch (e) {
  out('refused', (e as ValidationError).items.map((item) => item.params['path']));
}`,
      },
    ],
    nest: 'A class-validator constraint (`registerDecorator`) checks it; masking and the OpenAPI schema are written apart, by hand, per use.',
  },
  {
    id: 'trees',
    level: 'guru',
    label: 'Type trees, for package authors',
    summary:
      'A package that writes types instead of reading them (a schema reader, a code generator, a remote client) builds the tree an expression parses into: `refType(name, ...args)`, `tupleType`, `unionType` and `intersectionType` (one member is that member), `literalType`; `formatType` prints it back, and `parseType(formatType(node))` gives the same tree. `substituteType(node, bindings)` fills the parameters of a generic type. A class is a node too: `classNode(Cls)` names it by its FQN (a class without one gets a name only this process knows), `classOfNode(node)` finds the class again, or the class made for a shape. A cast tags the lists, sets and records it makes with their type, as a non-enumerable `TYPE_TAG` that JSON, spreading and logs never show: `getTypeTag` reads it, `tagType` and `asType` set it (a frozen object keeps it aside), `cloneTagged` copies a value with its tag, as the pipes do. A `defineType` of your own reports with `ctx.fail(...)`, which returns `FAILED`; its messages say `kindOf(value)` (never the value) at `formatPath(segments)`; `isPlainObject` tells a plain object from an instance or an array.',
    examples: [
      {
        id: 'types-trees',
        title: 'The types of a generated client',
        intro: 'Built in code, printed as a field would write them.',
        kind: 'run',
        logs: false,
        code: `import { formatType, literalType, parseType, refType, substituteType, tupleType, unionType } from '@leyyo/core';

const status = unionType(literalType('open'), literalType('closed'));
const hours = refType('Map', refType('string'), tupleType(refType('leyyo.core.Integer'), status));
out('hours', formatType(hours));

const page = parseType('Map<string, T[]> | T');
const bikes = substituteType(page, new Map([['T', refType('velo.shop.Bike')]]));
out('bikes', formatType(bikes));`,
      },
      {
        id: 'types-trees-class',
        title: 'A class as a node',
        intro: 'Named by its FQN, and found again from the node.',
        kind: 'run',
        logs: false,
        code: `import { classNode, classOfNode, defineNamespace, formatType, Fqn } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

@Fqn(FQN)
class Dock {}

const node = classNode(Dock);
out('node', formatType(node));
out('class', classOfNode(node)?.name);`,
      },
      {
        id: 'types-trees-tags',
        title: 'The tag a cast leaves on a list',
        intro: 'JSON never shows it; a copy made with `cloneTagged` keeps it, a spread loses it.',
        kind: 'run',
        logs: false,
        code: `import { cast, cloneTagged, formatType, getTypeTag } from '@leyyo/core';

const tags = cast<string[]>(['a', 'b', 'a'], 'List<leyyo.core.PlainText>');
out('json', JSON.stringify(tags));

const tag = getTypeTag(tags);
out('tag', tag === undefined ? undefined : formatType(tag));

const copy = getTypeTag(cloneTagged(tags));
out('copy', copy === undefined ? undefined : formatType(copy));
out('spread', getTypeTag([...tags]));`,
      },
      {
        id: 'types-trees-messages',
        title: 'The parts of a message of your own type',
        intro: 'A path, and the kind of a value instead of the value itself.',
        kind: 'run',
        logs: false,
        code: `import { formatPath, isPlainObject, kindOf } from '@leyyo/core';

out('path', formatPath(['docks', 2, 'slots', { key: 0 }, 'bike id']));
out('kinds', [null, [], {}, new Date(0), Number.NaN, 'x'].map(kindOf));
out('plain', isPlainObject(Object.create(null)));
out('date', isPlainObject(new Date(0)));`,
      },
    ],
    nest: 'Types are erased: `Reflect.getMetadata("design:type")` gives `Array` or `Object` for a field, without its items, and a generator reads the TypeScript sources instead.',
  },
];
