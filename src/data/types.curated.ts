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
      "A field says its type in the syntax of TypeScript: a union (`or`), a literal, a list, a map, a tuple, `null`. The input pipeline checks a value against it and casts what JSON can not carry (a number sent as text, a map sent as an object), and a wrong value names its path. A union also says when a text may be empty: `PlainText` refuses `''` on purpose (`leyyo.rule.NotEmpty`), since an empty name or title is nearly always a mistake, so a field that may be empty is `PlainText | ''` (the expression `\"leyyo.core.PlainText | ''\"`), or `PlainText | undefined` to leave the field out.",
    examples: [
      {
        id: 'types-expressions',
        title: 'A rental plan, as JSON sends it',
        intro: '`parseInput` is the input pipeline every transport runs on a body.',
        kind: 'run',
        code: `import { Field, parseInput, ValidationError } from '@leyyo/core';

class RentalPlan {
  @Field("'hourly' | 'daily'") kind!: 'hourly' | 'daily';
  @Field('leyyo.core.Integer | null') maxHours!: number | null;
  @Field('List<leyyo.core.PlainText>') extras!: string[];
  @Field('Map<leyyo.core.PlainText, leyyo.core.Integer>') stock!: Map<string, number>;
  @Field('[leyyo.core.Integer, leyyo.core.Integer]') openHours!: [number, number];
  @Field("leyyo.core.PlainText | ''") note!: string;
}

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
out('cast', {
  maxHours: plan.maxHours,
  stock: { isMap: plan.stock instanceof Map, izmir: plan.stock.get('izmir') },
  openHours: plan.openHours,
  note: plan.note,
});

try {
  parseInput({ kind: 'weekly', maxHours: 1.5, extras: [''], stock: {}, openHours: ['9'], note: '' }, RentalPlan);
} catch (e) {
  out(
    'refused',
    (e as ValidationError).items.map((i) => (i as { params: { path: string } }).params.path),
  );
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
        intro: 'The validators of the item type run at their path in the page.',
        kind: 'run',
        code: `import { Dto, Field, generic, parseInput, ValidationError } from '@leyyo/core';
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

const page = parseInput<PageDto<BikeDto>>(
  { items: [{ model: 'Trail Blazer' }], total: '1' },
  generic(PageDto, BikeDto),
);
out('a page of bikes', {
  isBike: page.items[0] instanceof BikeDto,
  total: page.total,
});
try {
  parseInput({ items: [{ model: 'TB' }] }, BikePage);
} catch (e) {
  out('refused', (e as ValidationError).items.map((i) => (i as { params: unknown }).params));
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
        intro: 'The value of `type` picks the class; a value of neither fails at its path.',
        kind: 'run',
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

const request = parseInput<RentalRequest>({ bike: { type: 'cargo', loadKg: '80' } }, RentalRequest);
out('picked', {
  isCargoBike: request.bike instanceof CargoBike,
  loadKg: (request.bike as CargoBike).loadKg,
});
for (const bike of [{ type: 'cargo' }, { type: 'tandem' }]) {
  try {
    parseInput({ bike }, RentalRequest);
  } catch (e) {
    out(
      \`refused: \${bike.type}\`,
      (e as ValidationError).items.map((i) => (i as { params: { path: string } }).params.path),
    );
  }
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
        title: 'Two mistakes, and the names that are always there',
        intro: '`parseType` is what `@Field` runs on its expression.',
        kind: 'run',
        logs: false,
        code: `import { BUILTIN_TYPES, DeveloperError, formatPrimitiveOf, formatType, parseType, resolveType, unionMembers } from '@leyyo/core';

const codeOf = (run: () => unknown) => {
  try {
    run();
    return 'accepted';
  } catch (e) {
    return { name: (e as Error).name, code: (e as DeveloperError).code, message: (e as Error).message };
  }
};
out('a syntax error', codeOf(() => parseType('List<leyyo.core.Integer')));
out('a name nobody defines', codeOf(() => resolveType('velo.shop.FrameSise')));
out('printed back', formatType(parseType("Map<string, 'city' | 'cargo'>[] | null")));
out(
  'a member inside another',
  unionMembers.heldOf(parseType('string | leyyo.core.Email | leyyo.core.Url'), formatPrimitiveOf),
);
out('the built-in names', BUILTIN_TYPES);`,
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
        title: 'A rental imported from a spreadsheet',
        intro: 'Each cell arrives as text; the same expressions as on a field.',
        kind: 'run',
        logs: false,
        code: `import { assertType, cast, FALSE_WORDS, isType, parseBoolean, parseNumber, TRUE_WORDS, tryCast, type TypeCheckError } from '@leyyo/core';

const extras = cast<Map<string, boolean>>({ helmet: 'yes', lock: 'Off', basket: '1' }, 'Map<leyyo.core.PlainText, boolean>');
out('cast', { isMap: extras instanceof Map, extras: Object.fromEntries(extras) });

const row = tryCast<[number, number]>(['9', 'noon'], '[leyyo.core.Integer, leyyo.core.Integer]');
out('tryCast', row.ok ? row.value : row.error.items.map((i) => i.message));
const exact = tryCast('12', 'leyyo.core.Integer', { strict: true });
out('strict', exact.ok ? exact.value : exact.error.items.map((i) => i.message));

out('isType', { 'the number 12': isType(12, 'leyyo.core.Integer'), "the text '12'": isType('12', 'leyyo.core.Integer') });
try {
  assertType({ izmir: 7, berlin: '3' }, 'Record<leyyo.core.PlainText, leyyo.core.Integer>');
} catch (e) {
  out('assertType', (e as TypeCheckError).items.map((i) => i.message));
}

out('the words', { TRUE_WORDS, FALSE_WORDS });
const read = (parse: (v: unknown) => unknown, values: unknown[]) =>
  Object.fromEntries(values.map((v) => [typeof v === 'string' ? \`'\${v}'\` : String(v), String(parse(v))]));
out('parseBoolean', read(parseBoolean, [' YES ', 'off', -1, '2', '']));
out('parseNumber', read(parseNumber, [' 42 ', '1e3', '0x10', '', true]));`,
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
        intro: 'Three letters, a dash, six digits; written upper-case whatever came.',
        kind: 'run',
        logs: false,
        code: `import { defineType, Field, parseInput, redact, resolveType, ValidationError, type WalkContext } from '@leyyo/core';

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
  @Field('velo.shop.FrameNumber') frame!: string; // masked in logs by its type, no @Pii needed
  @Field('List<velo.shop.FrameNumber>') spares!: string[];
}

const bike = parseInput<BikeDto>({ frame: ' trk-004217', spares: ['TRK-000001'] }, BikeDto);
out('read', bike);
out('in a log line', redact(bike));
try {
  parseInput({ frame: 'TRK-42', spares: ['x'] }, BikeDto);
} catch (e) {
  out('refused', (e as ValidationError).items.map((i) => i.params['path']));
}
out('its schema', resolveType('velo.shop.FrameNumber').properties?.['json-schema']);`,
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
        code: `import { asType, cast, classNode, classOfNode, cloneTagged, defineNamespace, formatPath, formatType, Fqn, getTypeTag, intersectionType, isPlainObject, kindOf, literalType, parseType, refType, substituteType, tagType, tupleType, TYPE_TAG, unionType } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

const status = unionType(literalType('open'), literalType('closed'));
const hours = refType('Map', refType('string'), tupleType(refType('leyyo.core.Integer'), status));
out('built', formatType(hours));
out('parsed back the same', JSON.stringify(parseType(formatType(hours))) === JSON.stringify(hours));
out('one member', formatType(unionType(refType('string'))));
out('both', formatType(intersectionType(refType('velo.shop.Bike'), refType('velo.shop.Insured'))));
out('T filled', formatType(substituteType(parseType('Map<string, T[]> | T'), new Map([['T', refType('velo.shop.Bike')]]))));

@Fqn(FQN)
class Dock {}
out('a class as a node', { node: formatType(classNode(Dock)), back: classOfNode(classNode(Dock)) === Dock });

const tags = cast<string[]>(['a', 'b', 'a'], 'List<leyyo.core.PlainText>');
out('a cast list', { json: JSON.stringify(tags), tag: formatType(getTypeTag(tags) ?? refType('none')), shown: Object.keys(tags), hasTag: TYPE_TAG in tags });
out('a copy', { cloned: formatType(getTypeTag(cloneTagged(tags)) ?? refType('none')), spread: getTypeTag([...tags]) ?? 'no tag' });
const frozen = Object.freeze({ izmir: 7 });
tagType(frozen, parseType('Record<string, leyyo.core.Integer>'));
out('frozen, tagged aside', formatType(getTypeTag(frozen) ?? refType('none')));
out('asType', formatType(getTypeTag(asType([], parseType('Set<string>'))) ?? refType('none')));

out('for messages', {
  path: formatPath(['docks', 2, 'slots', { key: 0 }, 'bike id']),
  kinds: [null, [], {}, new Date(0), Number.NaN, 'x'].map(kindOf),
  isPlainObject: { literal: isPlainObject({}), noProto: isPlainObject(Object.create(null)), date: isPlainObject(new Date(0)) },
});`,
      },
    ],
    nest: 'Types are erased: `Reflect.getMetadata("design:type")` gives `Array` or `Object` for a field, without its items, and a generator reads the TypeScript sources instead.',
  },
];
