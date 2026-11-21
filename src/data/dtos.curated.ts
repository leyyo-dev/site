/**
 * The DTOs page (`/platform/dtos/`): views of one DTO for different callers, DTOs made from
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
    id: 'views',
    label: 'One DTO, a view per caller',
    summary:
      'A view set names the ways a DTO is shown (`public`, `staff`); `@Expose` lists the views a field leaves in, and a field without it leaves in every view. `@Output` gives the view of a route; a middleware picks another for a call (`ctx.set(VIEW, ...)`), for example from the caller’s role, so one DTO and one handler serve everyone. A view name outside its set fails as the class is defined; `@Exclude` never leaves.',
    examples: [
      {
        id: 'dtos-views',
        title: 'A bike for riders and for the staff',
        intro:
          'The enricher stands for the security of the application: a staff token picks the `staff` view.',
        kind: 'run',
        logs: false,
        code: `import { defineEnricher, defineView, Expose, Field, Output, VIEW } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HTTP_REQUEST, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test';
import { Public } from '@leyyo/security';

const BikeViews = defineView('velo.shop.BikeViews', 'public', 'staff');

class BikeView {
  @Field('leyyo.core.PlainText') model!: string;
  @Field('leyyo.core.Integer') hourlyEur!: number;
  @Field('leyyo.core.Integer') @Expose(BikeViews, 'staff') kmSinceService!: number;
  @Field('leyyo.core.PlainText') @Expose(BikeViews, 'staff') lastRider!: string;
}

const roleDef = defineEnricher({ fqn: 'velo.shop.StaffView', contexts: ['http'] });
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
    label: 'DTOs made from others',
    summary:
      '`PartialType`, `PickType`, `OmitType` and `IntersectionType` make a DTO from others, with their fields’ types, rules, defaults and markers (`@Pii` included): the update DTO is the create DTO with every field optional, the public one leaves out what it must not take. A field name that is not in the base fails as the class is defined.',
    examples: [
      {
        id: 'dtos-mapped',
        title: 'Create, update and a public sign-up',
        intro: 'The rules of `CreateRiderDto` hold in the DTOs made from it.',
        kind: 'run',
        logs: false,
        code: `import { DeveloperError, Field, OmitType, parseInput, PartialType, Pii, PickType, redact, ValidationError } from '@leyyo/core';
import { MinLength } from '@leyyo/rule-validator';

class CreateRiderDto {
  @Field('leyyo.core.PlainText') @MinLength(2) name!: string;
  @Field('leyyo.core.Email') @Pii() email!: string;
  @Field("'rider' | 'staff'") role: 'rider' | 'staff' = 'rider';
}
class UpdateRiderDto extends PartialType(CreateRiderDto) {}
class SignUpDto extends OmitType(CreateRiderDto, ['role']) {}

const update = parseInput<UpdateRiderDto>({ email: 'ADA@Velo.Example' }, UpdateRiderDto);
out('an update with one field', { read: update, logged: redact(update) });
try {
  parseInput({ name: 'A' }, UpdateRiderDto);
} catch (e) {
  out('the rule of name still holds', (e as ValidationError).items.map((i) => i.params['path']));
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
    label: 'Fields the DTO does not declare',
    summary:
      'A field the DTO does not declare is dropped by default (`strip`), so a client can never write what the DTO does not offer (mass assignment). `@Strict` refuses such a call at the field’s path instead, for APIs where a typo must be seen; `@AllowExtraProperties` keeps them as they came, only for data passed on. A field marked `@ServerSet` (an id, a time of creation) ignores its input, so one DTO serves both the input and the answer.',
    examples: [
      {
        id: 'dtos-extra',
        title: 'A client that sends more than it should',
        intro: 'The same body to three DTOs.',
        kind: 'run',
        logs: false,
        code: `import { AllowExtraProperties, Field, parseInput, ServerSet, Strict, ValidationError } from '@leyyo/core';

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
out('@AllowExtraProperties: kept', parseInput({ stars: 5, isVerified: true }, ForwardedReviewDto));`,
      },
    ],
    nest: '`ValidationPipe({ whitelist: true })` drops them, `forbidNonWhitelisted: true` refuses them, per application; a field the server sets is a second DTO without it.',
  },
];
