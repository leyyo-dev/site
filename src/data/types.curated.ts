/**
 * The types page (`/platform/types/`): the type expressions of a field (unions, literals,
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
    label: 'A type written as TypeScript writes it',
    summary:
      'A field says its type in the syntax of TypeScript: a union (`or`), a literal, a list, a map, a tuple, `null`. The input pipeline checks a value against it and casts what JSON can not carry (a number sent as text, a map sent as an object), and a wrong value names its path.',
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
}

const plan = parseInput<RentalPlan>(
  {
    kind: 'hourly',
    maxHours: '12',
    extras: ['helmet', 'lock'],
    stock: { izmir: '7', berlin: 3 },
    openHours: ['9', '18'],
  },
  RentalPlan,
);
out('cast', {
  maxHours: plan.maxHours,
  stock: { isMap: plan.stock instanceof Map, izmir: plan.stock.get('izmir') },
  openHours: plan.openHours,
});

try {
  parseInput({ kind: 'weekly', maxHours: 1.5, extras: [], stock: {}, openHours: ['9'] }, RentalPlan);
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
    label: 'A union of DTOs',
    summary:
      "A field can hold one of several DTOs (`Car | Truck`). The members’ own literal fields tell them apart (`type: 'truck'`), so the value becomes an instance of the right class and only its rules run; `@Discriminator` or `@DiscriminatorKeys` name the field or the keys where the members do not say it themselves. A union that can not be told apart fails the start.",
    examples: [
      {
        id: 'types-unions',
        title: 'A bike or a cargo bike',
        intro: 'The value of `type` picks the class; a value of neither fails at its path.',
        kind: 'run',
        code: `import { Field, Fqn, parseInput, ValidationError } from '@leyyo/core';

@Fqn('velo.shop.CityBike')
class CityBike {
  @Field("'city'") type = 'city' as const;
  @Field('leyyo.core.Integer') gears!: number;
}

@Fqn('velo.shop.CargoBike')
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
];
