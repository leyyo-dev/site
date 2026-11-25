/**
 * The rules page (`/business-rules/`): how the validators and pipes of a field are defined and
 * run: a validator and a pipe of your own, a format made of both, rules that run only in a group
 * or under a condition, rules of a whole class and options read while running. Each example's code
 * is shown as it is written here and run as it is by `npm run examples:generate rules`
 * (`commands/examples.cjs`); its outputs go into `rules.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const RULES_SECTIONS: readonly PiiSink[] = [
  {
    id: 'validator',
    label: 'A validator of your own',
    summary:
      'A validator is an FQN, a message and a `check` that returns the params of a violation, or nothing when the value passes. `validate` checks its options when the decorator is written, so a wrong use fails as the class is defined. The same validator checks every item of a list (`.items`), or every key or value of a map (`.keys`, `.values`).',
    examples: [
      {
        id: 'rules-validator',
        title: 'A frame size between two bounds',
        intro:
          'The FQN is also the key of the message in other languages; its params fill `{{min}}` and `{{max}}`.',
        kind: 'run',
        code: `import { defineNamespace, DeveloperError, defineValidator, Field, parseInput, ValidationError } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

const FrameSize = defineValidator<{ min: number; max: number }>({
  fqn: FQN.of('FrameSize'),
  message: 'Must be a frame size from {{min}} to {{max}} cm',
  validate(options) {
    if (options.min > options.max) {
      throw new DeveloperError('velo.shop.frame-size.invalid-range', 'min is above max', options);
    }
  },
  check: (value, { min, max }) =>
    typeof value === 'number' && value >= min && value <= max ? undefined : { min, max },
});

class BikeDto {
  @Field('leyyo.core.Integer') @FrameSize({ min: 44, max: 62 }) frameCm!: number;
  @Field('List<leyyo.core.Integer>') @FrameSize.items({ min: 44, max: 62 }) sizesInStock!: number[];
}

try {
  parseInput({ frameCm: 70, sizesInStock: [52, 40] }, BikeDto);
} catch (e) {
  out(
    'refused',
    (e as ValidationError).items.map((i) => ({ path: i.params['path'], message: i.message })),
  );
}
try {
  FrameSize({ min: 62, max: 44 });
} catch (e) {
  out('a wrong use', (e as DeveloperError).code);
}`,
      },
    ],
    nest: 'class-validator: `registerDecorator` with a `ValidatorConstraint` class, or `@Validate(Constraint, [min, max])`; its options are checked when a value is, and `{ each: true }` checks the items of a list.',
  },
  {
    id: 'outside',
    label: 'A rule on a value outside a DTO',
    summary:
      'A value that is no field (a query parameter read by hand, a cell of an import, an argument of a CLI command) is checked by the same validator: `checkRule(MinLength(3), value, { path })` answers the violations, none when it passes, one per broken item for a scoped rule (`MinLength.items(3)`); empty values pass unless the validator runs on them, and `dynamic(...)` options are read now. Only a validator’s decorator is taken; a pipe fails as `leyyo.core.rule.not-validator`. `ruleOf(decorator)` tells a tool what any rule decorator applies (`validator` or `pipe`, its spec, options and scope), and `scopeNodeOf(type, scope)` the type a scoped rule sees: the item of a list, the key or the value of a map, `undefined` when the field has no such part.',
    examples: [
      {
        id: 'rules-outside',
        title: 'A search term and the tags of a query',
        intro: 'The paths are the ones a DTO would report.',
        kind: 'run',
        logs: false,
        code: `import { checkRule, DeveloperError, formatType, parseType, ruleOf, scopeNodeOf } from '@leyyo/core';
import { MaxLength, MinLength } from '@leyyo/rule-validator';
import { Lowercase } from '@leyyo/rule-pipe';

out('a term', checkRule(MinLength(3), 'ab', { path: '$.query' }).map((v) => ({ message: v.message, path: v.params['path'] })));
out('the tags', checkRule(MaxLength.items(8), ['city', 'electric-cargo'], { path: '$.tags' }).map((v) => v.params['path']));
out('empty passes', checkRule(MinLength(3), undefined).length);
try {
  checkRule(Lowercase(), 'X');
} catch (e) {
  out('a pipe', (e as DeveloperError).code);
}

const rule = ruleOf(MaxLength.items(8));
out('ruleOf', { kind: rule?.kind, fqn: rule?.spec.fqn, options: rule?.options, scope: rule?.scope });
const field = parseType('Map<leyyo.core.PlainText, leyyo.core.Integer[]> | undefined');
out('scopeNodeOf', {
  keys: formatType(scopeNodeOf(field, 'keys') ?? parseType('never')),
  values: formatType(scopeNodeOf(field, 'values') ?? parseType('never')),
  items: scopeNodeOf(field, 'items') ?? 'no items: a map is no list',
});`,
      },
    ],
    nest: 'class-validator validates objects only; a single value needs `isLength`, `isEmail`... of `validator.js` called by hand, with messages of your own.',
  },
  {
    id: 'pipe',
    label: 'A pipe of your own',
    summary:
      'A pipe changes a value and says when it runs: on the raw input (`beforeCast`), before or after the validators, on the way out (`response`) or on the copy written to logs (`log`). It never throws and gives the same value when it runs twice; the handler gets the input as the input pipes left it, the caller the answer as the response pipes left it. A pipe that returns `REMOVE` drops the field from what it writes: a `log` pipe that returns it keeps a free-text note out of every log line and error.',
    examples: [
      {
        id: 'rules-pipe',
        title: 'A plate written any way, a price rounded on the way out',
        intro: '`transform(value, "response")` is what a transport runs on an answer.',
        kind: 'run',
        code: `import { defineNamespace, definePipe, Field, parseInput, redact, REMOVE, transform } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

const ToPlate = definePipe({
  fqn: FQN.of('ToPlate'),
  mode: 'beforeValidate',
  transform: (value) =>
    typeof value === 'string' ? value.toUpperCase().replaceAll(/[\\s-]/g, '') : value,
});
const ToCents = definePipe({
  fqn: FQN.of('ToCents'),
  mode: 'response',
  transform: (value) => (typeof value === 'number' ? Math.round(value * 100) / 100 : value),
});

const NotInLogs = definePipe({ fqn: FQN.of('NotInLogs'), mode: 'log', transform: () => REMOVE });

class RentalDto {
  @Field('leyyo.core.PlainText') @ToPlate() plate!: string;
  @Field('number') @ToCents() total!: number;
  @Field('leyyo.core.PlainText | undefined') @NotInLogs() note?: string;
}

const rental = parseInput<RentalDto>({ plate: '35 vl-1042', total: 0, note: 'Rider said the lock code is 4711' }, RentalDto);
rental.total = 27 / 7;
out('the handler gets', { plate: rental.plate, total: rental.total, note: rental.note });
out('the caller gets', transform(rental, 'response'));
out('a log line gets', redact(rental));`,
      },
    ],
    nest: 'class-transformer `@Transform(({ value }) => ...)` on the way in, and on the way out after `ClassSerializerInterceptor`, the two told apart by `toClassOnly` / `toPlainOnly`; nothing for log copies.',
  },
  {
    id: 'format',
    label: 'A format: a type of its own',
    summary:
      'A validator with a primitive and a canonical pipe is a format: its FQN is a type a field can name, which casts to the primitive, writes the value in its one form and checks it. `defineFormat` makes the same values in code (`parse` for outside values, `of` for constants, `is`), so a frame number read from a file goes through what a request goes through. `formatOf(fqn)` tells a tool (a schema writer, a GraphQL server) what a format is: its primitive and its own scalar; `formatPrimitiveOf` the primitive alone, `listFormats()` every format of the process in the order they were defined. A name that is no format answers `undefined`.',
    examples: [
      {
        id: 'rules-format',
        title: 'Frame numbers',
        intro:
          'The field names the format by its FQN; the pipe runs before the validator, as on every field of it.',
        kind: 'run',
        code: `import { defineFormat, defineNamespace, definePipe, defineValidator, Field, formatOf, formatPrimitiveOf, listFormats, parseInput, ValidationError } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

const ToFrameNo = definePipe({
  fqn: FQN.of('ToFrameNo'),
  mode: 'beforeValidate',
  transform: (value) => (typeof value === 'string' ? value.trim().toUpperCase() : value),
});
const IsFrameNo = defineValidator({
  fqn: FQN.of('FrameNo'),
  message: 'Must be a frame number: two letters and seven digits',
  primitive: 'string',
  canonical: 'velo.shop.ToFrameNo',
  check: (value) => (typeof value === 'string' && /^[A-Z]{2}\\d{7}$/.test(value) ? undefined : {}),
});
const frameNo = defineFormat<string>({ validator: IsFrameNo, pipe: ToFrameNo });

class BikeDto {
  @Field('velo.shop.FrameNo') frameNo!: string;
}

out('from a request', parseInput<BikeDto>({ frameNo: ' wb1042337 ' }, BikeDto).frameNo);
out('from a file', frameNo.parse('kc0007711'));
out('is it one?', { canonical: frameNo.is('KC0007711'), lowerCase: frameNo.is('kc0007711') });
try {
  frameNo.parse('WB-1042');
} catch (e) {
  out('refused', (e as ValidationError).items.map((i) => i.message));
}
out('what a tool reads', {
  frameNo: formatOf('velo.shop.FrameNo'),
  integer: formatPrimitiveOf('leyyo.core.Integer'),
  notAFormat: formatPrimitiveOf('velo.shop.Bike') ?? 'undefined',
  'the newest format': listFormats().at(-1)?.fqn,
});`,
      },
    ],
    nest: 'A custom class-validator decorator checks the value; its one form is a `@Transform` written next to it on every field, and code that reads a file calls neither.',
  },
  {
    id: 'when',
    label: 'Rules that run only sometimes',
    summary:
      'A group set names the steps a DTO is checked in; `@Groups` runs a field’s validators only in some of them, and a handler names the group it checks (`@Input(Dto, { groups })`), against the set, so a typo fails the start. `@ValidateIf` runs them only when the whole input says so. The cast always runs. `defineGroup` (and `defineView` for the views of an answer) returns a `RuleSet`: its `keys`, `has(key)`, and an FQN for each key (`keyFqn`) for documents and texts. `ruleSets` holds every set of the process; `ruleSets.unboundUses` lists the places that use keys bound to no set (`false`), which nothing checks.',
    examples: [
      {
        id: 'rules-when',
        title: 'A tax number when a company signs up',
        intro: 'One DTO for both steps; the groups say which rules a step adds.',
        kind: 'run',
        code: `import { defineGroup, defineNamespace, Field, Groups, parseInput, RuleSet, ruleSets, ValidateIf, ValidationError } from '@leyyo/core';
import { MinLength } from '@leyyo/rule-validator';

const FQN = defineNamespace('velo.shop');

const Step = defineGroup(FQN.of('Step'), 'create', 'update');

class CustomerDto {
  @Field("'person' | 'company'") kind!: 'person' | 'company';
  @Field('leyyo.core.PlainText | undefined') @Groups(Step, 'create') @MinLength(3) name?: string;
  @Field('leyyo.core.PlainText | undefined')
  @ValidateIf((input) => input['kind'] === 'company')
  @MinLength(10)
  taxNo?: string;
}

const pathsOf = (input: object, groups?: string[]) => {
  try {
    parseInput(input, CustomerDto, { groups });
    return 'passed';
  } catch (e) {
    return (e as ValidationError).items.map((i) => i.params['path']);
  }
};
out('checked', {
  'person, update': pathsOf({ kind: 'person', name: 'Al' }, ['update']),
  'person, create': pathsOf({ kind: 'person', name: 'Al' }, ['create']),
  'company, update': pathsOf({ kind: 'company', taxNo: '123' }, ['update']),
});
out('the set', { isRuleSet: Step instanceof RuleSet, keys: Step.keys, create: Step.keyFqn('create'), unbound: ruleSets.unboundUses });`,
      },
    ],
    nest: 'class-validator `groups: [...]` on each decorator, unchecked strings, and `@ValidateIf((o) => ...)`; a group name with a typo matches nothing and checks nothing.',
  },
  {
    id: 'class',
    label: 'Rules of a whole object',
    summary:
      'A validator with `targets: ["class"]` is written on the DTO and checks the input object after its fields: one of two fields, both or neither, a sum of parts. `@RequiresAny` and `@RequiresEvery` of `@leyyo/rule-validator` are such rules. `classRulesOf(Dto)` lists them, with those an interface brings from its record (`leyyo.RequiresAny<[...]>`), for a tool that writes the schema of the DTO.',
    examples: [
      {
        id: 'rules-class',
        title: 'An email or a phone, and a return after the pick-up',
        intro: 'The violation of a class rule has the path of the object itself.',
        kind: 'run',
        code: `import { classRulesOf, defineNamespace, defineValidator, Field, parseInput, ValidationError } from '@leyyo/core';
import { RequiresAny } from '@leyyo/rule-validator';

const FQN = defineNamespace('velo.shop');

const ReturnAfterPickUp = defineValidator({
  fqn: FQN.of('ReturnAfterPickUp'),
  message: 'The return must be after the pick-up',
  targets: ['class'],
  check: (value) => {
    const { pickUpAt, returnAt } = value as { pickUpAt?: Date; returnAt?: Date };
    return pickUpAt && returnAt && returnAt <= pickUpAt ? {} : undefined;
  },
});

@RequiresAny(['email', 'phone'])
@ReturnAfterPickUp()
class BookingDto {
  @Field('leyyo.core.Email | undefined') email?: string;
  @Field('leyyo.core.PlainText | undefined') phone?: string;
  @Field('date') pickUpAt!: Date;
  @Field('date') returnAt!: Date;
}

try {
  parseInput({ pickUpAt: '2026-11-21T10:00:00Z', returnAt: '2026-11-21T09:00:00Z' }, BookingDto);
} catch (e) {
  out(
    'refused',
    (e as ValidationError).items.map((i) => ({ rule: i.params['rule'], path: i.params['path'] })),
  );
}
out('classRulesOf(BookingDto)', classRulesOf(BookingDto).map((r) => r.spec.fqn));`,
      },
    ],
    nest: 'class-validator has no rule on a class: a decorator on one field reads the others through `args.object`, so the error lands on that field.',
  },
  {
    id: 'dynamic',
    label: 'Options read while running',
    summary:
      'An option wrapped in `dynamic(...)` is read when the rule runs, not when the class is defined: a limit from config or settings changes without a restart. Within one call it is read once, and its value goes through the rule’s own option check.',
    examples: [
      {
        id: 'rules-dynamic',
        title: 'The longest rental, from the settings',
        intro: 'The object stands for a settings section that the hub changes on every pod.',
        kind: 'run',
        code: `import { dynamic, Field, parseInput, ValidationError } from '@leyyo/core';
import { Max } from '@leyyo/rule-validator';

const rentalSettings = { maxHours: 48 };

class RentalDto {
  @Field('leyyo.core.Integer') @Max(dynamic(() => rentalSettings.maxHours)) hours!: number;
}

const check = () => {
  try {
    return parseInput<RentalDto>({ hours: 60 }, RentalDto).hours;
  } catch (e) {
    return (e as ValidationError).items.map((i) => i.message);
  }
};
out('48 hours at most', check());
rentalSettings.maxHours = 72;
out('72 hours at most', check());`,
      },
    ],
    nest: 'The options of a class-validator decorator are fixed when the class is defined; a limit that changes is checked by hand in the service.',
  },
];
