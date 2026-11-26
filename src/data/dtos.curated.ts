/**
 * The DTOs page (`/dtos/`), in four parts: a DTO and DTOs made from others; views and
 * undeclared fields; reading the fields of a DTO. Views of one DTO for different callers, DTOs made from
 * others (mapped types), and what happens to fields a DTO does not declare or the server sets.
 * Each example's code is shown as it is written here and run as it is by
 * `npm run examples:generate dtos` (`commands/examples.cjs`); its outputs go into
 * `dtos.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const DTOS_SECTIONS: readonly PiiSink[] = [
  {
    id: 'basics',
    level: 'beginner',
    label: 'A DTO: fields with types and rules',
    summary:
      "A DTO is a class whose fields say their type with `@Field` and their rules with validators: the type is cast on the way in (a `\"5\"` from a query becomes `5`, a date text a `Date`), the rules checked after, every problem collected with its path, never just the first. A field with `| undefined` is optional; a field with a value in the class has a default; a nested DTO (`@Field(LineDto)`, or by its FQN inside a type expression: `List<velo.shop.RentalLine>`; the DTO gets its FQN from the namespace, `@Fqn(FQN)`, or `@Fqn(FQN.of('RentalLine'))` for a name other than the class’s, and only the type expression that finds it writes the string) or a list of them is checked to the bottom in the same pass. On the way out, only the declared fields leave: whatever else the handler’s object holds (a password hash, an internal flag) never reaches the answer. The interface form is the suggested one: no class and no decorator to keep in step with the type, the TypeScript type is the contract that `leyyo gen` records, and an interface in the service's types package is the very type a front end imports, so both sides check one shape. Under the example the TypeScript and the JavaScript it becomes stand side by side: the interface leaves no trace at run time, and `types.json` keeps its shape.",
    examples: [
      {
        id: 'dtos-basics',
        title: 'A rental, read from a form',
        intro:
          'Everything came as text, as a form or a query sends it: the start becomes a `Date`, the hours a number, each line a `LineDto`, and the currency takes its default.',
        kind: 'run',
        logs: false,
        compiled: 'rental',
        code: `import { defineNamespace, Field, Fqn, parseInput } from '@leyyo/core';
import { Max, Min, MinLength } from '@leyyo/rule-validator';

const FQN = defineNamespace('velo.shop');

@Fqn(FQN.of('RentalLine')) // a name other than the class's; a type expression finds it by this FQN
class LineDto {
  @Field('leyyo.core.PlainText') @MinLength(2) bikeId!: string;
  @Field('leyyo.core.Integer') @Min(1) @Max(72) hours!: number;
}
class RentalDto {
  @Field('date') startsAt!: Date;
  @Field('List<velo.shop.RentalLine>') lines!: LineDto[];
  @Field('leyyo.core.PlainText | undefined') note?: string;
  @Field("'EUR' | 'TRY'") currency: 'EUR' | 'TRY' = 'EUR';
}
// compiled-end

const rental = parseInput<RentalDto>(
  { startsAt: '2026-11-21T10:00:00Z', lines: [{ bikeId: 'b-17', hours: '3' }] },
  RentalDto,
);
out('rental', rental);`,
      },
      {
        id: 'dtos-basics-interface',
        title: 'The same rental as an interface (suggested)',
        intro:
          "No class and no decorator: the rules are in the types (`Integer<{ min: 1; max: 72 }>`), `leyyo gen` records them, and the value stays a plain object. An interface has no defaults, so the currency is optional here; a default lives in a class field, or in the `default` option of a format (`PlainText<{ default: 'none' }>`).",
        kind: 'run',
        logs: false,
        compiled: 'rental',
        code: `import { defineNamespace, parseInput } from '@leyyo/core';
import type { Integer, PlainText } from '@leyyo/rule-types';

const FQN = defineNamespace('velo.shop');

export interface RentalLine {
  bikeId: PlainText<{ min: 2 }>;
  hours: Integer<{ min: 1; max: 72 }>;
}
export interface Rental {
  startsAt: Date;
  lines: RentalLine[];
  note?: PlainText;
  currency?: 'EUR' | 'TRY';
}
// compiled-end

const rental = parseInput<Rental>(
  { startsAt: '2026-11-21T10:00:00Z', lines: [{ bikeId: 'b-17', hours: '3' }] },
  FQN.of('Rental'),
);
out('rental', rental);`,
      },
      {
        id: 'dtos-basics-refused',
        title: 'A form with three mistakes',
        intro: 'Every problem is collected with its path, down to the lines.',
        kind: 'run',
        logs: false,
        code: `import { Field, parseInput, ValidationError } from '@leyyo/core';

class BookingDto {
  @Field('date') startsAt!: Date;
  @Field('List<velo.shop.RentalLine>') lines!: unknown[];
}

try {
  parseInput({ startsAt: 'tomorrow', lines: [{ bikeId: 'b', hours: '100' }] }, BookingDto);
} catch (e) {
  out('refused', (e as ValidationError).items.map((item) => \`\${String(item.params['path'])}: \${item.message}\`));
}`,
      },
      {
        id: 'dtos-basics-answer',
        title: 'An answer with one field too many',
        intro: 'The handler’s record carries a risk score; only the declared fields leave.',
        kind: 'run',
        logs: false,
        code: `import { Field, Input, Output } from '@leyyo/core';
import { Post } from '@leyyo/common-http';
import { Public } from '@leyyo/security';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test';

class BookingDto {
  @Field('date') startsAt!: Date;
  @Field('List<velo.shop.RentalLine>') lines!: unknown[];
}

@Controller({ path: '/rentals' })
@Public()
class RentalsController {
  @Post()
  @Input(BookingDto)
  @Output(BookingDto)
  create(input: BookingDto): BookingDto {
    return Object.assign(input, { internalRiskScore: 0.82 }); // never leaves
  }
}

const app = await testKit.app({ classes: [RentalsController, HttpServerHost] });
const answer = await app.inject({
  method: 'POST',
  path: '/rentals',
  body: { startsAt: '2026-11-21T10:00:00Z', lines: [{ bikeId: 'b-17', hours: 3 }] },
});
out('body', answer.body);
await app.stop();`,
      },
    ],
    nest: 'A class with class-validator decorators and class-transformer `@Type` for nested ones, under a `ValidationPipe({ transform: true })`; the answer sends the whole object unless a serializer and `@Exclude` say otherwise.',
  },
  {
    id: 'views',
    principles: ['least-privilege'],
    level: 'expert',
    label: 'One DTO, a view per caller',
    summary:
      'A view set names the ways a DTO is shown (`public`, `staff`); `@Expose` lists the views a field leaves in, and a field without it leaves in every view. `@Output` gives the view of a route; a middleware picks another for a call (`ctx.set(VIEW, ...)`), for example from the caller’s role, so one DTO and one handler serve everyone. A view name outside its set fails as the class is defined; `@Exclude` never leaves. `@Output` is a whitelist: a handler whose result has no known type (no `@Output`, no return type recorded by `leyyo gen`) is refused at the start, and one that relays an answer as it came on purpose (a proxy) says so with `@RawOutput()`, so nothing is dropped from it.',
    examples: [
      {
        id: 'dtos-views',
        title: 'A bike for riders and for the staff',
        intro:
          'The enricher stands for the security of the application: a staff token picks the `staff` view.',
        kind: 'run',
        logs: false,
        code: `import { defineEnricher, defineNamespace, defineView, Expose, Field, Output, VIEW } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HTTP_REQUEST, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test';
import { Public } from '@leyyo/security';

const FQN = defineNamespace('velo.shop');

const BikeViews = defineView(FQN.of('BikeViews'), 'public', 'staff');

class BikeView {
  @Field('leyyo.core.PlainText') model!: string;
  @Field('leyyo.core.Integer') hourlyEur!: number;
  @Field('leyyo.core.Integer') @Expose(BikeViews, 'staff') kmSinceService!: number;
  @Field('leyyo.core.PlainText') @Expose(BikeViews, 'staff') lastRider!: string;
}

const roleDef = defineEnricher({ fqn: FQN.of('StaffView'), contexts: ['http'] });
const StaffView = roleDef.factory(() => roleDef.decorate());
roleDef.setCallback((ctx) => {
  if (ctx.get(HTTP_REQUEST).headers['role'] === 'staff') {
    ctx.set(VIEW, 'staff');
  }
});

@Controller({ path: '/bikes' })
@Public()
@StaffView()
class BikesController {
  @Get('/b-17')
  @Output(BikeView, { view: 'public', viewSet: BikeViews })
  read(): BikeView {
    return Object.assign(new BikeView(), {
      model: 'Trail Blazer 29',
      hourlyEur: 9,
      kmSinceService: 412,
      lastRider: 'ada',
    });
  }
}

const app = await testKit.app({ classes: [BikesController, HttpServerHost] });
const rider = await app.inject({ method: 'GET', path: '/bikes/b-17' });
out('rider', rider.body);

const staff = await app.inject({ method: 'GET', path: '/bikes/b-17', headers: { role: 'staff' } });
out('staff', staff.body);
await app.stop();`,
      },
    ],
    nest: "class-transformer `@Expose({ groups: ['staff'] })` with the groups passed to `ClassSerializerInterceptor` by code of your own; a group name with a typo exposes nothing and says nothing.",
  },
  {
    id: 'mapped',
    level: 'beginner',
    label: 'DTOs made from others',
    summary:
      '`PartialType`, `PickType`, `OmitType`, `IntersectionType` and `RequiredType` make a DTO from others, with their fields’ types, rules, defaults and markers (`@Pii` included): the update DTO is the create DTO with every field optional, the public one leaves out what it must not take, and `RequiredType` takes `undefined` out of every field, for a replace (`PUT`) that must send the whole record. A field name that is not in the base fails as the class is defined (`leyyo.core.dto.unknown-field`). Used directly (`@Input(PartialType(OrderDto))`), such a class is named in the OpenAPI document and the GraphQL schema after its base, `velo.orders.PartialOrderDto`, the same on every run; two `PartialType(OrderDto)` are one type, while two `PickType`s of other fields would clash under one name (`leyyo.core.contract.name-clash`): name them with subclasses of your own (`class OrderSummaryDto extends PickType(...)`).',
    examples: [
      {
        id: 'dtos-mapped',
        title: 'An update with one field',
        intro:
          "The e-mail keeps its type (its domain written in lower case) and its `@Pii` mask; the rule of `name` still holds, so `{ name: 'A' }` is refused at `$.name`.",
        kind: 'run',
        logs: false,
        code: `import { Field, parseInput, PartialType, Pii, redact } from '@leyyo/core';
import { MinLength } from '@leyyo/rule-validator';

class CreateRiderDto {
  @Field('leyyo.core.PlainText') @MinLength(2) name!: string;
  @Field('leyyo.core.Email') @Pii() email!: string;
  @Field("'rider' | 'staff'") role: 'rider' | 'staff' = 'rider';
}
class UpdateRiderDto extends PartialType(CreateRiderDto) {}

const update = parseInput<UpdateRiderDto>({ email: 'ADA@Velo.Example' }, UpdateRiderDto);
out('update', update);
out('in a log line', redact(update));`,
      },
      {
        id: 'dtos-mapped-replace',
        title: 'A replace that sends one field',
        intro: 'A partial keeps no defaults, so `RequiredType` asks for `role` too.',
        kind: 'run',
        logs: false,
        code: `import { Field, parseInput, PartialType, Pii, RequiredType, ValidationError } from '@leyyo/core';
import { MinLength } from '@leyyo/rule-validator';

class CreateRiderDto {
  @Field('leyyo.core.PlainText') @MinLength(2) name!: string;
  @Field('leyyo.core.Email') @Pii() email!: string;
  @Field("'rider' | 'staff'") role: 'rider' | 'staff' = 'rider';
}
class ReplaceRiderDto extends RequiredType(PartialType(CreateRiderDto)) {}

try {
  parseInput({ email: 'ada@velo.example' }, ReplaceRiderDto);
} catch (e) {
  out('missing', (e as ValidationError).items.map((item) => item.params['path']));
}`,
      },
      {
        id: 'dtos-mapped-signup',
        title: 'A public sign-up',
        intro: 'The sign-up leaves out `role`, so a caller cannot choose it.',
        kind: 'run',
        logs: false,
        code: `import { Field, OmitType, parseInput, Pii } from '@leyyo/core';
import { MinLength } from '@leyyo/rule-validator';

class CreateRiderDto {
  @Field('leyyo.core.PlainText') @MinLength(2) name!: string;
  @Field('leyyo.core.Email') @Pii() email!: string;
  @Field("'rider' | 'staff'") role: 'rider' | 'staff' = 'rider';
}
class SignUpDto extends OmitType(CreateRiderDto, ['role']) {}

const signUp = parseInput<SignUpDto>({ name: 'Ada', email: 'ada@velo.example', role: 'staff' }, SignUpDto);
out('signUp', signUp);`,
      },
    ],
    nest: '`PartialType`, `PickType`, `OmitType` and `IntersectionType` of `@nestjs/mapped-types` (or `@nestjs/swagger`), with the decorators of class-validator carried over.',
  },
  {
    id: 'extra',
    principles: ['secure-by-default'],
    level: 'expert',
    label: 'Fields the DTO does not declare',
    summary:
      'A field the DTO does not declare is dropped by default (`strip`), so a client can never write what the DTO does not offer (mass assignment). `@Strict` refuses such a call at the field’s path instead, for APIs where a typo must be seen; `@AllowExtraProperties` keeps them as they came, only for data passed on. A field marked `@ServerSet` (an id, a time of creation) ignores its input, so one DTO serves both the input and the answer. The modes are `ExtraModeItems` (`strip`, `allow`, `reject`); a DTO that says none takes the application’s, and `extraModeOf(Dto)` answers what the DTO itself says, for a tool that writes its schema (`additionalProperties`). On the way out `reject` drops the fields as `strip` does: a new column of a row must not break an answer.',
    examples: [
      {
        id: 'dtos-extra',
        title: 'A client that sends more than it should',
        intro:
          'The unknown field is dropped and the forged id ignored; the DTO says no mode of its own, so the application’s applies.',
        kind: 'run',
        logs: false,
        code: `import { extraModeOf, Field, parseInput, ServerSet } from '@leyyo/core';

class ReviewDto {
  @Field('leyyo.core.PlainText | undefined') @ServerSet() id?: string;
  @Field('leyyo.core.Integer') stars!: number;
}

const review = parseInput({ id: 'rev-forged', stars: '5', isVerified: true }, ReviewDto);
out('review', review);
out('mode', extraModeOf(ReviewDto));`,
      },
      {
        id: 'dtos-extra-strict',
        title: 'An API where a typo must be seen',
        intro: '`@Strict` is the `reject` mode.',
        kind: 'run',
        logs: false,
        code: `import { extraModeOf, Field, parseInput, Strict, ValidationError } from '@leyyo/core';

@Strict()
class StrictReviewDto {
  @Field('leyyo.core.Integer') stars!: number;
}

try {
  parseInput({ stars: 5, isVerified: true }, StrictReviewDto);
} catch (e) {
  out('refused', (e as ValidationError).items.map((item) => item.message));
}
out('mode', extraModeOf(StrictReviewDto));`,
      },
      {
        id: 'dtos-extra-allow',
        title: 'A review passed on to another service',
        intro: '`@AllowExtraProperties` is the `allow` mode.',
        kind: 'run',
        logs: false,
        code: `import { AllowExtraProperties, Field, parseInput } from '@leyyo/core';

@AllowExtraProperties()
class ForwardedReviewDto {
  @Field('leyyo.core.Integer') stars!: number;
}

const forwarded = parseInput({ stars: 5, isVerified: true }, ForwardedReviewDto);
out('forwarded', forwarded);`,
      },
    ],
    nest: '`ValidationPipe({ whitelist: true })` drops them, `forbidNonWhitelisted: true` refuses them, per application; a field the server sets is a second DTO without it.',
  },
  {
    id: 'reflection',
    level: 'guru',
    label: 'Reading the fields of a DTO',
    summary:
      'A library that builds something from a DTO (a CSV export, a form, a schema of another language) reads its fields with `fieldsOf(Dto)`: each with its name, its type as a node (`formatType` prints it), its validators, its views, and whether it is excluded or set by the server; inherited and mapped fields included, in the order they were declared. `fieldsOfNode` does the same for a type expression, and `defineShape` gives a plain interface the decorators its type can not carry, so an interface is a DTO too. `genericsOf(Dto)` gives the type parameters a use must still give (`params`) and the ones a subclass fixed (`bound`). A shape and an `@Infer` class have no decorators to read: their fields come from the records `leyyo gen` writes into `assets/leyyo/types.json` of each package, read once at the first lookup (the application’s last, so its records win) through `typeRecords` (`find`, `get`, `signatureOf`); a file of another layout than `TYPE_RECORDS_VERSION` fails as `leyyo.core.types.version`. `shapeClassOf(fqn)` makes the class that stands for a shape at its first use, and `isShape(cls)` tells it apart: its values stay plain objects.',
    examples: [
      {
        id: 'dtos-reflection',
        title: 'A CSV export that only writes what may leave',
        intro: 'The header and a row, from the fields themselves; the excluded field never shows.',
        kind: 'run',
        logs: false,
        code: `import { Exclude, Field, fieldsOf, ServerSet } from '@leyyo/core';

class RiderDto {
  @Field('leyyo.core.PlainText | undefined') @ServerSet() id?: string;
  @Field('leyyo.core.PlainText') name!: string;
  @Field('leyyo.core.Integer') rentals!: number;
  @Field('leyyo.core.PlainText') @Exclude() passwordHash!: string;
}

const columns = fieldsOf(RiderDto)
  .filter((field) => !field.exclude)
  .map((field) => field.name as keyof RiderDto);
const rider = Object.assign(new RiderDto(), { id: 'r-1', name: 'Ada', rentals: 12, passwordHash: '$argon2id$...' });

out('header', columns.join(','));
out('row', columns.map((column) => String(rider[column] ?? '')).join(','));`,
      },
      {
        id: 'dtos-reflection-fields',
        title: 'What a schema writer reads of a field',
        intro: 'The type of each field as a node, and whether the server sets it.',
        kind: 'run',
        logs: false,
        code: `import { Field, fieldsOf, formatType, ServerSet } from '@leyyo/core';

class ReturnDto {
  @Field('leyyo.core.PlainText | undefined') @ServerSet() id?: string;
  @Field('leyyo.core.Integer') lateMinutes!: number;
}

const [id, lateMinutes] = fieldsOf(ReturnDto);
out('id', id === undefined ? undefined : formatType(id.node));
out('set by the server', id?.serverSet);
out('lateMinutes', lateMinutes === undefined ? undefined : formatType(lateMinutes.node));`,
      },
      {
        id: 'dtos-reflection-generics',
        title: 'The parameters of a page',
        intro: '`RiderPage` fixed `M`; a use must still give `T`.',
        kind: 'run',
        logs: false,
        code: `import { Dto, Field, formatType, genericsOf, isShape } from '@leyyo/core';

@Dto({ params: ['T', 'M'] })
class PageDto<T, M> {
  @Field('T[]') items!: T[];
  @Field('M') meta!: M;
}
@Dto({ bind: { M: 'leyyo.core.PlainText' } })
class RiderPage<T> extends PageDto<T, string> {}

const generics = genericsOf(RiderPage);
out('params', generics.params);
const meta = generics.bound.get('M');
out('M', meta === undefined ? undefined : formatType(meta));
out('shape', isShape(RiderPage));`,
      },
    ],
    nest: 'The metadata of class-validator (`getMetadataStorage`) and of `@nestjs/swagger`, two stores to read, neither public API.',
  },
];
