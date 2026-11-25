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
      'A DTO is a class whose fields say their type with `@Field` and their rules with validators: the type is cast on the way in (a `"5"` from a query becomes `5`, a date text a `Date`), the rules checked after, every problem collected with its path, never just the first. A field with `| undefined` is optional; a field with a value in the class has a default; a nested DTO (`@Field(LineDto)`, or by its FQN inside a type expression: `List<velo.shop.RentalLine>`; the DTO gets its FQN from the namespace, `@Fqn(FQN)`, or `@Fqn(FQN.of(\'RentalLine\'))` for a name other than the class’s, and only the type expression that finds it writes the string) or a list of them is checked to the bottom in the same pass. On the way out, only the declared fields leave: whatever else the handler’s object holds (a password hash, an internal flag) never reaches the answer.',
    examples: [
      {
        id: 'dtos-basics',
        title: 'A rental, read from a form and answered',
        intro:
          'Everything came as text, as a form or a query sends it; the handler’s record has one field too many.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field, Fqn, Input, Output, parseInput, ValidationError } from '@leyyo/core';
import { Post } from '@leyyo/common-http';
import { Max, Min, MinLength } from '@leyyo/rule-validator';
import { Public } from '@leyyo/security';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test';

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

const read = parseInput<RentalDto>({ startsAt: '2026-11-21T10:00:00Z', lines: [{ bikeId: 'b-17', hours: '3' }] }, RentalDto);
out('read', { startsAtIsDate: read.startsAt instanceof Date, hours: read.lines[0]?.hours, currency: read.currency, isLineDto: read.lines[0] instanceof LineDto });

try {
  parseInput({ startsAt: 'tomorrow', lines: [{ bikeId: 'b', hours: '100' }] }, RentalDto);
} catch (e) {
  out('every problem, with its path', (e as ValidationError).items.map((i) => \`\${String(i.params['path'])}: \${i.message}\`));
}

@Controller({ path: '/rentals' })
@Public()
class RentalsController {
  @Post()
  @Input(RentalDto)
  @Output(RentalDto)
  create(input: RentalDto): RentalDto {
    return Object.assign(input, { internalRiskScore: 0.82 }); // never leaves
  }
}
const app = await testKit.app({ classes: [RentalsController, HttpServerHost] });
const answer = await app.inject({ method: 'POST', path: '/rentals', body: { startsAt: '2026-11-21T10:00:00Z', lines: [{ bikeId: 'b-17', hours: 3 }] } });
out('the answer', answer.body);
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
out('a rider gets', (await app.inject({ method: 'GET', path: '/bikes/b-17' })).body);
out('the staff gets', (await app.inject({ method: 'GET', path: '/bikes/b-17', headers: { role: 'staff' } })).body);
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
      '`PartialType`, `PickType`, `OmitType`, `IntersectionType` and `RequiredType` make a DTO from others, with their fields’ types, rules, defaults and markers (`@Pii` included): the update DTO is the create DTO with every field optional, the public one leaves out what it must not take, and `RequiredType` takes `undefined` out of every field, for a replace (`PUT`) that must send the whole record. A field name that is not in the base fails as the class is defined.',
    examples: [
      {
        id: 'dtos-mapped',
        title: 'Create, update and a public sign-up',
        intro: 'The rules of `CreateRiderDto` hold in the DTOs made from it.',
        kind: 'run',
        logs: false,
        code: `import { DeveloperError, Field, OmitType, parseInput, PartialType, Pii, PickType, redact, RequiredType, ValidationError } from '@leyyo/core';
import { MinLength } from '@leyyo/rule-validator';

class CreateRiderDto {
  @Field('leyyo.core.PlainText') @MinLength(2) name!: string;
  @Field('leyyo.core.Email') @Pii() email!: string;
  @Field("'rider' | 'staff'") role: 'rider' | 'staff' = 'rider';
}
class UpdateRiderDto extends PartialType(CreateRiderDto) {}
class SignUpDto extends OmitType(CreateRiderDto, ['role']) {}
class ReplaceRiderDto extends RequiredType(UpdateRiderDto) {} // a partial keeps no defaults, so role is asked too

const update = parseInput<UpdateRiderDto>({ email: 'ADA@Velo.Example' }, UpdateRiderDto);
out('an update with one field', { read: update, logged: redact(update) });
try {
  parseInput({ name: 'A' }, UpdateRiderDto);
} catch (e) {
  out('the rule of name still holds', (e as ValidationError).items.map((i) => i.params['path']));
}
try {
  parseInput({ email: 'ada@velo.example' }, ReplaceRiderDto);
} catch (e) {
  out('a replace sends every field', (e as ValidationError).items.map((i) => i.params['path']));
}
out('a sign-up cannot choose its role', Object.keys(parseInput<SignUpDto>({ name: 'Ada', email: 'ada@velo.example', role: 'staff' }, SignUpDto)));
try {
  PickType(CreateRiderDto, ['nickname' as 'name']);
} catch (e) {
  out('a field that is not there', (e as DeveloperError).code);
}`,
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
        intro: 'The same body to three DTOs.',
        kind: 'run',
        logs: false,
        code: `import { AllowExtraProperties, ExtraModeItems, extraModeOf, Field, parseInput, ServerSet, Strict, ValidationError } from '@leyyo/core';

class ReviewDto {
  @Field('leyyo.core.PlainText | undefined') @ServerSet() id?: string;
  @Field('leyyo.core.Integer') stars!: number;
}
@Strict()
class StrictReviewDto {
  @Field('leyyo.core.Integer') stars!: number;
}
@AllowExtraProperties()
class ForwardedReviewDto {
  @Field('leyyo.core.Integer') stars!: number;
}

const body = { id: 'rev-forged', stars: '5', isVerified: true };
out('default: dropped, id ignored', parseInput(body, ReviewDto));
try {
  parseInput({ stars: 5, isVerified: true }, StrictReviewDto);
} catch (e) {
  out('@Strict: refused', (e as ValidationError).items.map((i) => i.message));
}
out('@AllowExtraProperties: kept', parseInput({ stars: 5, isVerified: true }, ForwardedReviewDto));
out('what each DTO says', {
  modes: ExtraModeItems,
  ReviewDto: extraModeOf(ReviewDto) ?? 'nothing: the application decides',
  StrictReviewDto: extraModeOf(StrictReviewDto),
  ForwardedReviewDto: extraModeOf(ForwardedReviewDto),
});`,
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
        code: `import { Dto, Exclude, Field, fieldsOf, formatType, genericsOf, isShape, ServerSet } from '@leyyo/core';

class RiderDto {
  @Field('leyyo.core.PlainText | undefined') @ServerSet() id?: string;
  @Field('leyyo.core.PlainText') name!: string;
  @Field('leyyo.core.Integer') rentals!: number;
  @Field('leyyo.core.PlainText') @Exclude() passwordHash!: string;
}

const fields = fieldsOf(RiderDto);
out('what fieldsOf says', fields.map((f) => ({ name: f.name, type: formatType(f.node), exclude: f.exclude, serverSet: f.serverSet })));

const written = fields.filter((f) => !f.exclude);
const toCsv = (rows: readonly RiderDto[]) =>
  [written.map((f) => f.name).join(','), ...rows.map((r) => written.map((f) => String(r[f.name as keyof RiderDto] ?? '')).join(','))].join('\\n');
@Dto({ params: ['T', 'M'] })
class PageDto<T, M> {
  @Field('T[]') items!: T[];
  @Field('M') meta!: M;
}
@Dto({ bind: { M: 'leyyo.core.PlainText' } })
class RiderPage<T> extends PageDto<T, string> {}
const generics = genericsOf(RiderPage);
out('genericsOf(RiderPage)', { params: generics.params, bound: Object.fromEntries([...generics.bound].map(([k, v]) => [k, formatType(v)])), isShape: isShape(RiderPage) });
out('the export', toCsv([Object.assign(new RiderDto(), { id: 'r-1', name: 'Ada', rentals: 12, passwordHash: '$argon2id$...' })]).split('\\n'));`,
      },
    ],
    nest: 'The metadata of class-validator (`getMetadataStorage`) and of `@nestjs/swagger`, two stores to read, neither public API.',
  },
];
