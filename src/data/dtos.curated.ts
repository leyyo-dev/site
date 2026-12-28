/**
 * The DTOs page (`/dtos/`), in four parts: a DTO and DTOs made from others; views and
 * undeclared fields; reading the fields of a DTO. Views of one DTO for different callers, DTOs made from
 * others (mapped types), and what happens to fields a DTO does not declare or the server sets.
 * Each example starts from a moment of a Velo developer told in its intro and shows the code where
 * it lives in the app, with its file name; the test kit that runs a controller in memory is
 * hidden (`// hide`). Each example's code is run as it is by `npm run examples:generate dtos`
 * (`commands/examples.cjs`); its outputs go into `dtos.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const DTOS_SECTIONS: readonly PiiSink[] = [
  {
    id: 'basics',
    level: 'build',
    label: 'A DTO: fields with types and rules',
    summary:
      "A DTO is a class whose fields say their type with `@Field` and their rules with validators: the type is cast on the way in (a `\"5\"` from a query becomes `5`, a date text a `Date`; a text source such as the path, the query, a header or the environment is read leniently, while a JSON body has types of its own and is read strictly: `\"yes\"` for a boolean or `\"22\"` for a number in it is a `ValidationError`, 422, and a number is no text there; a JSON string is still trimmed into `PlainText`, so `\"  Old \"` reads as `Old`), the rules checked after, and every problem is collected with its path, never just the first, so a form shows all its red fields at once. A field with `| undefined` is optional; a field with a value in the class has a default. An optional field the caller leaves out, or sends as `null`, is absent from the input, never a key holding `undefined`: `{ ...stored, ...input }` keeps the stored value. A nested DTO (`@Field(LineDto)`, or by its FQN inside a type expression: `List<velo.shop.RentalLine>`) or a list of them is checked to the bottom in the same pass. A type expression is a string, so it finds a class by a name, not by a reference: the DTO gets that name from its namespace with `@Fqn(FQN)`, or `@Fqn(FQN.of('RentalLine'))` for a name other than the class’s, and only the expression that finds it writes the string. On the way out, only the declared fields leave: whatever else the handler’s object holds (a password hash, an internal score) never reaches the answer. Why do we suggest an interface over a class? An interface leaves nothing in JavaScript (the boxes under the examples show the TypeScript and what it becomes side by side), so a file that uses it imports nothing when the code runs and can never be part of an import cycle; the same type goes to the front end in the service's types package as it is, with no decorators, no class to build and no metadata library in the browser bundle; a body stays the plain object it came as, with no `new` to forget; and its rules live in the type (`Integer<{ min: 1; max: 72 }>`), which `leyyo extract` records in `types.json`, so a rule has one place to change. What a decorator marks on a class field, a type of `@leyyo/rule-types` marks in an interface: `ServerSet<T>` is a field the server sets (its input value is ignored, and it is read-only in documents), `Secret<T>` is masked in logs and error params and never sent in answers, and `InHeader<T, 'Name'>` and `InCookie<T, 'name'>` read an input field from a request header or a cookie (by the field’s own name without one), while the other fields of an interface input come from the path, the query or the body. A class is still the right tool where it does something an interface can not: a default value (`currency = 'EUR'`), methods and getters, config and settings sections (`port = 3000`, changes while running), errors (told apart by `instanceof`), whole-object rules of your own, and entities and commands that read their fields with `@Infer`.",
    examples: [
      {
        id: 'dtos-basics',
        title: 'Book a bike from a form that sends everything as text',
        intro:
          'The booking form of the Velo app sends every value as text, and the old handler was half `parseInt` and half `if`. Here the DTO says what a booking is: the start becomes a `Date`, the hours a number, the currency takes its default, and the risk score the handler adds for itself stays in the service. The second booking has three mistakes, and the rider sees all three. `app` stands for the running service.',
        kind: 'run',
        logs: false,
        compiled: 'rental',
        code: `// src/rentals/rental.dto.ts
import { defineNamespace, Field, Fqn, Input, Output } from '@leyyo/core';
import { Max, Min, MinLength } from '@leyyo/rule-validator';

const FQN = defineNamespace('velo.shop');

@Fqn(FQN.of('RentalLine')) // the name a type expression finds it by
export class LineDto {
  @Field('leyyo.core.PlainText')
  @MinLength(2)
  bikeId!: string;

  @Field('leyyo.core.Integer')
  @Min(1)
  @Max(72)
  hours!: number; // three days at most
}

export class RentalDto {
  @Field('date')
  startsAt!: Date;

  @Field('List<velo.shop.RentalLine>')
  lines!: LineDto[];

  @Field('leyyo.core.PlainText | undefined')
  note?: string;

  @Field("'EUR' | 'TRY'")
  currency: 'EUR' | 'TRY' = 'EUR';
}
// compiled-end

// src/rentals/rentals.controller.ts
import { Post } from '@leyyo/common-http';
import { Public } from '@leyyo/security';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test'; // hide

@Controller({ path: '/rentals' })
@Public()
class RentalsController {
  @Post()
  @Input(RentalDto)
  @Output(RentalDto)
  create(rental: RentalDto): RentalDto {
    const riskScore = 0.82; // for the fraud team, not for the rider
    return Object.assign(rental, { riskScore });
  }
}

const app = await testKit.app({ classes: [RentalsController, HttpServerHost] }); // hide
const booked = await app.inject({
  method: 'POST',
  path: '/rentals',
  body: { startsAt: '2026-11-21T10:00:00Z', lines: [{ bikeId: 'b-17', hours: '3' }] },
});
out('booked.body', booked.body);

const refused = await app.inject({
  method: 'POST',
  path: '/rentals',
  body: { startsAt: 'tomorrow', lines: [{ bikeId: 'b', hours: '100' }] },
});
out('refused.status', refused.status);
// the app puts each message next to its field
const { items } = refused.body as { items: { message: string; params: { path: string } }[] };
out('items', items.map((item) => \`\${item.params.path}: \${item.message}\`));
await app.stop(); // hide`,
      },
      {
        id: 'dtos-basics-interface',
        title: 'The same booking as an interface (suggested)',
        intro:
          'A partner hotel sends bookings for its guests in a nightly file, with the same text values. No class and no decorator this time: the rules are in the types (`Integer<{ min: 1; max: 72 }>`), `leyyo extract` records them, and the booking stays a plain object. An interface has no defaults, so the currency is optional here; a default lives in a class field, or in the `default` option of a format (`PlainText<{ default: \'none\' }>`). In an application `leyyo extract` records only the interfaces that a handler or an `@Infer` class reaches, so one that only `parseInput` reads, like this one, is named in package.json: `"leyyo": { "gen": { "shapes": ["Rental"] } }`, or `"all"` for every exported interface.',
        kind: 'run',
        logs: false,
        compiled: 'rental',
        code: `// src/partners/partner-booking.ts
import { defineNamespace, parseInput } from '@leyyo/core';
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

// parseInput is what every transport runs on a body; the import job runs it on each row
function readBooking(row: unknown): Rental {
  return parseInput<Rental>(row, FQN.of('Rental'));
}

const booking = readBooking({ startsAt: '2026-11-21T10:00:00Z', lines: [{ bikeId: 'b-17', hours: '3' }] });
out('booking', booking);`,
      },
    ],
    nest: 'A class with class-validator decorators and class-transformer `@Type` for nested ones, under a `ValidationPipe({ transform: true })`; the answer sends the whole object unless a serializer and `@Exclude` say otherwise.',
  },
  {
    id: 'views',
    principles: ['least-privilege'],
    level: 'scale',
    label: 'One DTO, a view per caller',
    summary:
      'A view set names the ways a DTO is shown (`public`, `staff`); `@Expose` lists the views a field leaves in, and a field without it leaves in every view. `@Output` gives the view of a route; a middleware picks another for a call (`ctx.set(VIEW, ...)`), for example from the caller’s role, so one DTO and one handler serve everyone. A view name outside its set fails as the class is defined, so a typo never quietly shows nothing; `@Exclude` never leaves. `@Output` is a whitelist: a handler whose result has no known type (no `@Output`, no return type recorded by `leyyo extract`) is refused at the start, and one that relays an answer as it came on purpose (a proxy) says so with `@RawOutput()`, so nothing is dropped from it. An answer is cast to its type only: the formats in it neither reshape it nor check it, and the rules of a whole object check what a caller sends, never an answer, so one stored row that breaks a rule of today does not turn the whole list into a 500.',
    examples: [
      {
        id: 'dtos-views',
        title: 'Mechanics see the service kilometres, riders don’t',
        intro:
          'The workshop asked for the kilometres since the last service on the bike page, and the privacy review said riders must never see who rode a bike before them. One DTO and one handler; the view decides. The middleware here stands in for the security of the app: a staff token picks the `staff` view.',
        kind: 'run',
        logs: false,
        code: `// src/bikes/bike.view.ts
import { defineEnricher, defineNamespace, defineView, Expose, Field, Output, VIEW } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HTTP_REQUEST, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test'; // hide
import { Public } from '@leyyo/security';

const FQN = defineNamespace('velo.shop');

const BikeViews = defineView(FQN.of('BikeViews'), 'public', 'staff');

class BikeView {
  @Field('leyyo.core.PlainText')
  model!: string;

  @Field('leyyo.core.Integer')
  hourlyEur!: number;

  @Field('leyyo.core.Integer')
  @Expose(BikeViews, 'staff')
  kmSinceService!: number;

  @Field('leyyo.core.PlainText')
  @Expose(BikeViews, 'staff')
  lastRider!: string;
}

// src/security/staff-view.ts: staff get the staff view, everyone else the route's own
const staffDef = defineEnricher({ fqn: FQN.of('StaffView'), contexts: ['http'] });
const StaffView = staffDef.factory(() => staffDef.decorate());
staffDef.setCallback((ctx) => {
  if (ctx.get(HTTP_REQUEST).headers['role'] === 'staff') ctx.set(VIEW, 'staff');
});

// src/bikes/bikes.controller.ts
@Controller({ path: '/bikes' })
@Public()
@StaffView()
class BikesController {
  @Get('/b-17')
  @Output(BikeView, { view: 'public', viewSet: BikeViews })
  read(): BikeView {
    return Object.assign(new BikeView(), { model: 'Trail Blazer 29', hourlyEur: 9, kmSinceService: 412, lastRider: 'ada' });
  }
}

const app = await testKit.app({ classes: [BikesController, HttpServerHost] }); // hide
const rider = await app.inject({ method: 'GET', path: '/bikes/b-17' });
out('rider.body', rider.body);

const mechanic = await app.inject({ method: 'GET', path: '/bikes/b-17', headers: { role: 'staff' } });
out('mechanic.body', mechanic.body);
await app.stop(); // hide`,
      },
    ],
    nest: "class-transformer `@Expose({ groups: ['staff'] })` with the groups passed to `ClassSerializerInterceptor` by code of your own; a group name with a typo exposes nothing and says nothing.",
  },
  {
    id: 'mapped',
    level: 'build',
    label: 'DTOs made from others',
    summary:
      '`PartialType`, `PickType`, `OmitType`, `IntersectionType` and `RequiredType` make a DTO from others, with their fields’ types, rules, pipes and markers (`@Pii` included), so a rule is written once: the update DTO is the create DTO with every field optional, the public one leaves out what it must not take, and `RequiredType` takes `undefined` out of every field, for a replace (`PUT`) that must send the whole record. A partial keeps no defaults, neither field initializers nor default pipes (`@Default` of `@leyyo/rule-pipe`, the `default` of a format such as `Integer<{ default: 2 }>` in an interface): a PATCH that leaves a field out never writes its default over the stored value, and a `RequiredType` of it asks for a field that had one. `MergePatchType(Base)` (in a type expression, `MergePatch<velo.OrderDto>`) is the DTO of a JSON Merge Patch (RFC 7396): every field optional and nullable (`null` clears it), a nested DTO a merge patch of its own, so `{ address: { city } }` passes though the nested class requires other fields, while arrays and other values keep their type, since a merge patch replaces them whole; like a partial it keeps no defaults, and whether a `null` may clear a field is for the code that merges it (`Repo.merge` of `@leyyo/entity`). A field name that is not in the base fails as the class is defined (`leyyo.core.dto.unknown-field`). Used directly (`@Input(PartialType(OrderDto))`), such a class is named in the OpenAPI document and the GraphQL schema after its base, `velo.orders.PartialOrderDto`, the same on every run; two `PartialType(OrderDto)` are one type, while two `PickType`s of other fields would clash under one name (`leyyo.core.contract.name-clash`): name them with subclasses of your own (`class OrderSummaryDto extends PickType(...)`).',
    examples: [
      {
        id: 'dtos-mapped',
        title: 'Sign up, then change one field of the profile',
        intro:
          'A curious rider once sent `"role": "staff"` with the sign-up form; with one DTO for everything, it worked. The sign-up now leaves `role` out, and the profile edit takes any one field, with the rules and the masking of the create DTO. The e-mail keeps its type (the domain is written in lower case), and `@Pii` still masks it in the log line. An edit once set every rider’s bike limit back to two, its `@Default`; a partial fills no default, so the limit the edit did not send stays as it is.',
        kind: 'run',
        logs: false,
        code: `// src/riders/rider.dto.ts
import { Field, OmitType, parseInput, PartialType, Pii, redact } from '@leyyo/core';
import { Default } from '@leyyo/rule-pipe';
import { MinLength } from '@leyyo/rule-validator';

class CreateRiderDto {
  @Field('leyyo.core.PlainText')
  @MinLength(2)
  name!: string;

  @Field('leyyo.core.Email')
  @Pii()
  email!: string;

  @Field("'rider' | 'staff'")
  role: 'rider' | 'staff' = 'rider';

  @Field('leyyo.core.Integer')
  @Default(2)
  maxBikes!: number; // raised by support for a family
}

class SignUpDto extends OmitType(CreateRiderDto, ['role']) {} // nobody signs up as staff
class UpdateRiderDto extends PartialType(CreateRiderDto) {} // one field or all of them

const signUp = parseInput<SignUpDto>({ name: 'Ada', email: 'ada@velo.example', role: 'staff' }, SignUpDto);
out('signUp', signUp);

const update = parseInput<UpdateRiderDto>({ email: 'ADA@Velo.Example' }, UpdateRiderDto);
out('update', update);
out('redact(update)', redact(update)); // what the log line of the change shows`,
      },
      {
        id: 'dtos-mapped-replace',
        title: 'A replace that forgot half the record',
        intro:
          'The admin tool replaces a rider with `PUT`, and one release sent only the e-mail: the name was wiped. A replace now asks for every field, and the default of `role` does not count, since a partial keeps no defaults.',
        kind: 'run',
        logs: false,
        code: `// src/riders/rider.dto.ts
import { Field, parseInput, PartialType, Pii, RequiredType, type ValidationError } from '@leyyo/core';
import { MinLength } from '@leyyo/rule-validator';

class CreateRiderDto {
  @Field('leyyo.core.PlainText')
  @MinLength(2)
  name!: string;

  @Field('leyyo.core.Email')
  @Pii()
  email!: string;

  @Field("'rider' | 'staff'")
  role: 'rider' | 'staff' = 'rider';
}
class ReplaceRiderDto extends RequiredType(PartialType(CreateRiderDto)) {}

try {
  parseInput({ email: 'ada@velo.example' }, ReplaceRiderDto);
} catch (e) {
  const missing = (e as ValidationError).items.map((item) => item.params['path']);
  out('missing', missing);
}`,
      },
    ],
    nest: '`PartialType`, `PickType`, `OmitType` and `IntersectionType` of `@nestjs/mapped-types` (or `@nestjs/swagger`), with the decorators of class-validator carried over.',
  },
  {
    id: 'extra',
    principles: ['secure-by-default'],
    level: 'scale',
    label: 'Fields the DTO does not declare',
    summary:
      'A field the DTO does not declare is dropped by default (`strip`), so a client can never write what the DTO does not offer (mass assignment). `@Strict` refuses such a call at the field’s path instead, for APIs where a typo must be seen; `@AllowExtraProperties` keeps them as they came, only for data passed on to another service. A field marked `@ServerSet` (an id, a time of creation) ignores its input, so one DTO serves both the input and the answer. The modes are `ExtraModeItems` (`strip`, `allow`, `reject`); a DTO that says none takes the application’s. `extraModeOf(Dto)` answers what the DTO itself says, for a tool that writes its schema (`additionalProperties`): `undefined` for a DTO that says nothing, `reject` for a `@Strict` one. On the way out `reject` drops the fields as `strip` does: a new column of a row must not break an answer. A drop is logged as a warning with the names of the dropped keys, never their values, at most once a minute per DTO and side; the line carries a key to find it by, `leyyo.core.dto.input.dropped` or `leyyo.core.dto.output.dropped`.',
    examples: [
      {
        id: 'dtos-extra',
        title: 'A review that tries to verify itself',
        intro:
          'Someone found out that the review API took `isVerified` and an `id` of their choosing. The DTO never declared `isVerified`, so it is dropped, and the `id` is the server’s to set, so the forged one is ignored. No `@Strict` here: a web form that sends one field too many should still work.',
        kind: 'run',
        logs: false,
        code: `// src/reviews/review.dto.ts
import { Field, parseInput, ServerSet } from '@leyyo/core';

class ReviewDto {
  @Field('leyyo.core.PlainText | undefined')
  @ServerSet()
  id?: string; // given by the database

  @Field('leyyo.core.Integer')
  stars!: number;
}

const review = parseInput({ id: 'rev-forged', stars: '5', isVerified: true }, ReviewDto);
out('review', review);`,
      },
      {
        id: 'dtos-extra-strict',
        title: 'The partner API, where a typo must be seen',
        intro:
          'A partner sent `starz` for a month, and every review arrived without stars. On the partner API a field nobody declared is refused, so their developers see the mistake on their first call.',
        kind: 'run',
        logs: false,
        code: `// src/partners/partner-review.dto.ts
import { Field, parseInput, Strict, type ValidationError } from '@leyyo/core';

@Strict() // the reject mode: an unknown field is an error at its path
class PartnerReviewDto {
  @Field('leyyo.core.Integer | undefined')
  stars?: number;
}

try {
  parseInput({ starz: 5 }, PartnerReviewDto);
} catch (e) {
  const refused = (e as ValidationError).items.map((item) => item.message);
  out('refused', refused);
}`,
      },
    ],
    nest: '`ValidationPipe({ whitelist: true })` drops them, `forbidNonWhitelisted: true` refuses them, per application; a field the server sets is a second DTO without it.',
  },
  {
    id: 'reflection',
    level: 'extend',
    label: 'Reading the fields of a DTO',
    summary:
      "A library that builds something from a DTO (a CSV export, a form, a schema of another language) reads its fields with `fieldsOf(Dto)`: each with its name, its type as a node (`formatType` prints it), its validators, its views, and whether it is excluded or set by the server; inherited and mapped fields included, in the order they were declared. `fieldsOfNode` does the same for a type expression, and `defineShape` gives a plain interface the decorators its type can not carry, so an interface is a DTO too. `genericsOf(Dto)` gives the type parameters a use must still give (`params`) and the ones a subclass fixed (`bound`): for `@Dto({ bind: { M: 'leyyo.core.PlainText' } }) class RiderPage<T> extends PageDto<T, string>`, `params` is `['T']` and `bound` maps `M` to `leyyo.core.PlainText`. A shape and an `@Infer` class have no decorators to read: their fields come from the records `leyyo extract` writes into `assets/leyyo/types.json` of each package, read once at the first lookup (the application’s last, so its records win) through `typeRecords` (`find`, `get`, `signatureOf`); a file of another layout than `TYPE_RECORDS_VERSION` fails as `leyyo.core.types.version`. `shapeClassOf(fqn)` makes the class that stands for a shape at its first use, and `isShape(cls)` tells it apart (`false` for a class written by hand): its values stay plain objects.",
    examples: [
      {
        id: 'dtos-reflection',
        title: 'A rider export with no password hash in it',
        intro:
          'Finance wants a CSV of riders every Monday. Writing the columns by hand meant that the day someone added a field, the export either missed it or, worse, would have carried a field marked `@Exclude`. The columns come from the DTO itself.',
        kind: 'run',
        logs: false,
        code: `// src/exports/rider-export.ts
import { Exclude, Field, fieldsOf, ServerSet } from '@leyyo/core';

class RiderDto {
  @Field('leyyo.core.PlainText | undefined')
  @ServerSet()
  id?: string;

  @Field('leyyo.core.PlainText')
  name!: string;

  @Field('leyyo.core.Integer')
  rentals!: number;

  @Field('leyyo.core.PlainText')
  @Exclude()
  passwordHash!: string;
}

function toCsvLines(riders: RiderDto[]): string[] {
  const columns = fieldsOf(RiderDto)
    .filter((field) => !field.exclude) // what never leaves the API never leaves in a file either
    .map((field) => field.name as keyof RiderDto);
  const rows = riders.map((rider) => columns.map((column) => String(rider[column] ?? '')).join(','));
  return [columns.join(','), ...rows];
}

const lines = toCsvLines([Object.assign(new RiderDto(), { id: 'r-1', name: 'Ada', rentals: 12, passwordHash: '$argon2id$...' })]);
out('lines', lines);`,
      },
      {
        id: 'dtos-reflection-fields',
        title: 'A JSON Schema for the partner portal',
        intro:
          'The partner portal validates forms in the browser with JSON Schema, and nobody wanted to write it twice. A few lines read each field’s type and whether the server sets it, so the id comes out read-only.',
        kind: 'run',
        logs: false,
        code: `// src/partners/return-schema.ts
import { Field, fieldsOf, formatType, ServerSet } from '@leyyo/core';

class ReturnDto {
  @Field('leyyo.core.PlainText | undefined')
  @ServerSet()
  id?: string;

  @Field('leyyo.core.Integer')
  lateMinutes!: number;
}

const schema = Object.fromEntries(
  fieldsOf(ReturnDto).map((field) => [field.name, { type: formatType(field.node), readOnly: field.serverSet }]),
);
out('schema', schema);`,
      },
    ],
    nest: 'The metadata of class-validator (`getMetadataStorage`) and of `@nestjs/swagger`, two stores to read, neither public API.',
  },
];
