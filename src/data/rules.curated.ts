/**
 * The rules page (`/business-rules/`): how the validators and pipes of a field are defined and
 * run: a validator and a pipe of your own, a format made of both, rules that run only in a group
 * or under a condition, rules of a whole class and options read while running. Each example
 * starts from a moment of a Velo developer told in its intro, with the file it lives in. Its code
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
      'A validator is an FQN, a message and a `check` that returns the params of a violation, or nothing when the value passes. The FQN is the validator’s name in every language: it is the key of its message in the text files, and the params fill `{{min}}` and `{{max}}`. `validate` checks its options when the decorator is written, so a wrong use (`FrameSize({ min: 62, max: 44 })`) fails as the class is defined, here with `velo.shop.frame-size.invalid-range`, not on a rider’s request. The same validator checks every item of a list (`.items`), or every key or value of a map (`.keys`, `.values`).',
    examples: [
      {
        id: 'rules-validator',
        title: 'Frames between 44 and 62 cm, on a bike and in the stock',
        intro:
          'Velo’s workshop only services frames from 44 to 62 cm, and a supplier kept sending children’s bikes. One validator checks the frame of a bike and, with `.items`, every size in the stock list, each violation at its own path.',
        kind: 'run',
        logs: false,
        code: `// src/fleet/frame-size.validator.ts
import { defineNamespace, DeveloperError, defineValidator, Field, parseInput, type ValidationError } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

const FrameSize = defineValidator<{ min: number; max: number }>({
  fqn: FQN.of('FrameSize'), // also the key of the message in other languages
  message: 'Must be a frame size from {{min}} to {{max}} cm',
  validate(options) {
    // runs when the decorator is written: a wrong use never reaches a request
    if (options.min > options.max) throw new DeveloperError('velo.shop.frame-size.invalid-range', 'min is above max', options);
  },
  check: (value, { min, max }) => (typeof value === 'number' && value >= min && value <= max ? undefined : { min, max }),
});

// src/fleet/bike.dto.ts
class BikeDto {
  @Field('leyyo.core.Integer')
  @FrameSize({ min: 44, max: 62 })
  frameCm!: number;

  @Field('List<leyyo.core.Integer>')
  @FrameSize.items({ min: 44, max: 62 })
  sizesInStock!: number[];
}

try {
  parseInput({ frameCm: 70, sizesInStock: [52, 40] }, BikeDto);
} catch (e) {
  out('refused', (e as ValidationError).items.map((item) => \`\${String(item.params['path'])}: \${item.message}\`));
}`,
      },
    ],
    nest: 'class-validator: `registerDecorator` with a `ValidatorConstraint` class, or `@Validate(Constraint, [min, max])`; its options are checked when a value is, and `{ each: true }` checks the items of a list.',
  },
  {
    id: 'outside',
    label: 'A rule on a value outside a DTO',
    summary:
      'A value that is no field (a query parameter read by hand, a cell of an import, an argument of a CLI command) is checked by the same validator: `checkRule(MinLength(3), value, { path })` answers the violations, none when it passes, one per broken item for a scoped rule (`MinLength.items(3)`); empty values pass unless the validator runs on them, and `dynamic(...)` options are read now. Only a validator’s decorator is taken; a pipe fails as `leyyo.core.rule.not-validator`. `ruleOf(decorator)` tells a tool what any rule decorator applies: its `kind` (`validator` or `pipe`), its `spec` (for `MaxLength.items(8)` the FQN `leyyo.rule.MaxLength`), its `options` (`8`) and its `scope` (`items`). `scopeNodeOf(type, scope)` gives the type a scoped rule sees: the item of a list, the key or the value of a map (for `Map<leyyo.core.PlainText, leyyo.core.Integer[]> | undefined` the values are `leyyo.core.Integer[]`), `undefined` when the field has no such part (a map has no items).',
    examples: [
      {
        id: 'rules-outside',
        title: 'The station search, read by hand',
        intro:
          'The station search reads its query string by hand, since it is three parameters and a DTO felt like too much. It still uses the same rules a DTO would, with the paths a DTO would report, so the app shows the messages it already knows.',
        kind: 'run',
        logs: false,
        code: `// src/stations/station-search.ts
import { checkRule } from '@leyyo/core';
import { MaxLength, MinLength } from '@leyyo/rule-validator';

function searchProblems(query: string, tags: string[]): string[] {
  const violations = [
    ...checkRule(MinLength(3), query, { path: '$.query' }),
    ...checkRule(MaxLength.items(8), tags, { path: '$.tags' }), // one violation per tag that is too long
  ];
  return violations.map((violation) => \`\${String(violation.params['path'])}: \${violation.message}\`);
}

const problems = searchProblems('ab', ['city', 'electric-cargo']);
out('problems', problems);`,
      },
    ],
    nest: 'class-validator validates objects only; a single value needs `isLength`, `isEmail`... of `validator.js` called by hand, with messages of your own.',
  },
  {
    id: 'standard-schema',
    label: 'Standard Schema, in both directions',
    summary:
      "Standard Schema (standardschema.dev) is the one interface the schema libraries agreed on (`~standard.validate`), and `@leyyo/rule-standard` speaks it both ways without installing any of them. **Inward:** `standardValidator.parse(schema, input)` runs a schema of any such library (Valibot, ArkType, zod, ...) and answers its output; a value that does not fit throws one `ValidationError` (422) with a `RuleViolationError` per issue, never the library’s own error: the message is the library’s, the params are the `path` (`$.lines[0].sku`) and the `rule`, `leyyo.rule.standard.<vendor>`, and the rejected value never goes in. `parseAsync` waits for a schema with async checks, which `parse` refuses (`leyyo.rule.standard.async-schema`); `convert(issues, vendor)` gives the `ValidationError` of issues a schema gave elsewhere; `schemaPart(schema)` is its JSON Schema where the library writes one. **Outward:** `standardValidator.schemaOf(OrderDto)` (or a type expression, `schemaOf('List<OrderDto>')`) turns a DTO into a Standard Schema of vendor `leyyo`, so a form library or a typed client that takes one runs the server’s own rules (`parseInput`; its `ParseOptions` go as the second argument) and gets one issue per violation, with its message and its path as segments (`$.lines[0].quantity` becomes `['lines', 0, 'quantity']`). A value without `~standard.validate` is a developer error (`leyyo.rule.standard.not-standard-schema`). `@leyyo/rule-zod` stays the way for zod: it keeps the process on one copy of zod and gives its issues rules and texts of their own.",
    examples: [
      {
        id: 'rules-standard-schema',
        title: 'A partner’s schema coming in, the order DTO going out',
        intro:
          'A partner sends Velo its bookings with a schema of its own library, and Velo’s admin screens are built with a form library that takes a Standard Schema. The partner’s schema is run as it is, with the errors every other input gives; the forms run the rules of the order DTO itself instead of a copy of them. The partner’s schema is written by hand here, as the interface allows.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field, Fqn, type ValidationError } from '@leyyo/core';
import { MinLength } from '@leyyo/rule-validator';
import { standardValidator, type StandardSchema } from '@leyyo/rule-standard';

// the partner's schema: any library that implements Standard Schema gives such an object
const PartnerBooking: StandardSchema<unknown, { bike: string; hours: number }> = {
  '~standard': {
    version: 1,
    vendor: 'acme',
    validate(value) {
      const booking = value as { bike?: unknown; hours?: unknown };
      const issues = [];
      if (typeof booking.bike !== 'string') issues.push({ message: 'a bike id is needed', path: ['bike'] });
      if (typeof booking.hours !== 'number' || booking.hours < 1) issues.push({ message: 'at least one hour', path: ['hours'] });
      return issues.length > 0 ? { issues } : { value: booking as { bike: string; hours: number } };
    },
  },
};

// src/partners/booking-import.service.ts
out('taken', standardValidator.parse(PartnerBooking, { bike: 'b-17', hours: 3 }));
try {
  standardValidator.parse(PartnerBooking, { bike: 17, hours: 0 });
} catch (e) {
  out('refused', (e as ValidationError).items.map((item) => ({ path: item.params['path'], rule: item.params['rule'], message: item.message })));
}

// src/orders/order.dto.ts
const FQN = defineNamespace('velo.shop');

@Fqn(FQN.of('OrderLine')) // the name a type expression finds it by
class OrderLineDto {
  @Field('leyyo.core.PlainText')
  @MinLength(3)
  sku!: string;

  @Field('leyyo.core.Integer')
  quantity!: number;
}

class OrderDto {
  @Field('List<velo.shop.OrderLine>')
  lines!: OrderLineDto[];
}

// what the form library is given: the DTO as a Standard Schema
const schema = standardValidator.schemaOf<OrderDto>(OrderDto);
out('vendor', schema['~standard'].vendor);
const result = await schema['~standard'].validate({ lines: [{ sku: 'b-17-lock', quantity: 1 }, { sku: 'b', quantity: 'two' }] });
out('issues the form shows', 'issues' in result ? result.issues : []);`,
      },
    ],
    nest: 'class-validator and zod (through `nestjs-zod`) each with a pipe and an error shape of their own; a DTO class is not a schema a form library can run, so the client repeats the rules.',
  },
  {
    id: 'pipe',
    label: 'A pipe of your own',
    summary:
      "A pipe changes a value and says when it runs: on the raw input (`beforeCast`), before or after the validators, on the way out (`response`) or on the copy written to logs (`log`). It never throws and gives the same value when it runs twice; the handler gets the input as the input pipes left it, the caller the answer as the response pipes left it. A pipe that returns `REMOVE` drops the field from what it writes: a `log` pipe that returns it keeps a free-text note out of every log line and error. `transform(value, 'response')` is what a transport runs on an answer. A pipe that fills a missing value says so with `isDefault: true` (the `default` of a format and `@Default` of `@leyyo/rule-pipe` do): `PartialType` drops it, as it drops field initializers, so a PATCH that leaves the field out never writes the default over the stored value.",
    examples: [
      {
        id: 'rules-pipe',
        title: 'Plates typed any way, prices in cents, and a note the logs never see',
        intro:
          'Three small complaints of one week: the scooter plates came in as `35 vl-1042` and `35VL1042` and never matched; the invoice showed `3.857142857142857 EUR`; and a rider’s note with a lock code turned up in the logs. Each is one pipe, run at its own moment. The handler computes with the exact price; only the answer is rounded.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/rental.pipes.ts
import { defineNamespace, definePipe, Field, parseInput, redact, REMOVE, transform } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

const ToPlate = definePipe({
  fqn: FQN.of('ToPlate'),
  mode: 'beforeValidate', // so the rules see one spelling
  transform: (value) => (typeof value === 'string' ? value.toUpperCase().replaceAll(/[\\s-]/g, '') : value),
});
const ToCents = definePipe({
  fqn: FQN.of('ToCents'),
  mode: 'response', // the handler keeps the exact number
  transform: (value) => (typeof value === 'number' ? Math.round(value * 100) / 100 : value),
});
const NotInLogs = definePipe({ fqn: FQN.of('NotInLogs'), mode: 'log', transform: () => REMOVE });

// src/rentals/rental.dto.ts
class RentalDto {
  @Field('leyyo.core.PlainText')
  @ToPlate()
  plate!: string;

  @Field('number')
  @ToCents()
  total!: number;

  @Field('leyyo.core.PlainText | undefined')
  @NotInLogs()
  note?: string; // riders write anything here
}

const rental = parseInput<RentalDto>({ plate: '35 vl-1042', total: 0, note: 'Rider said the lock code is 4711' }, RentalDto);
rental.total = 27 / 7; // 27 EUR over 7 days

out("transform(rental, 'response')", transform(rental, 'response')); // what the app receives
out('redact(rental)', redact(rental)); // what a log line shows`,
      },
    ],
    nest: 'class-transformer `@Transform(({ value }) => ...)` on the way in, and on the way out after `ClassSerializerInterceptor`, the two told apart by `toClassOnly` / `toPlainOnly`; nothing for log copies.',
  },
  {
    id: 'format',
    label: 'A format: a type of its own',
    summary:
      'A validator with a primitive and a canonical pipe is a format: its FQN is a type a field can name, which casts to the primitive, writes the value in its one form and checks it. `defineFormat` makes the same values in code (`parse` for outside values, `of` for constants, `is`, which checks the one written form without the pipe), so a frame number read from a file goes through what a request goes through. `formatOf(fqn)` tells a tool (a schema writer, a GraphQL server) what a format is: its FQN, its primitive (`string` for the frame number) and its own scalar; `formatPrimitiveOf` the primitive alone (`number` for `leyyo.core.Integer`), `listFormats()` every format of the process in the order they were defined, the newest last. A name that is no format answers `undefined`.',
    examples: [
      {
        id: 'rules-format',
        title: 'Frame numbers from the app and from the supplier’s file',
        intro:
          'Frame numbers come from two places: riders type them into the app to report a bike, and the supplier sends a file every week, in lower case. Both now go through one format, so `wb1042337` with spaces and `WB1042337` are the same bike everywhere.',
        kind: 'run',
        logs: false,
        code: `// src/fleet/frame-no.format.ts
import { defineFormat, defineNamespace, definePipe, defineValidator, Field, parseInput, type ValidationError } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

const ToFrameNo = definePipe({
  fqn: FQN.of('ToFrameNo'),
  mode: 'beforeValidate',
  transform: (value) => (typeof value === 'string' ? value.trim().toUpperCase() : value),
});
const IsFrameNo = defineValidator({
  fqn: FQN.of('FrameNo'), // the type a field names
  message: 'Must be a frame number: two letters and seven digits',
  primitive: 'string',
  canonical: 'velo.shop.ToFrameNo', // its one written form
  check: (value) => (typeof value === 'string' && /^[A-Z]{2}\\d{7}$/.test(value) ? undefined : {}),
});
const frameNo = defineFormat<string>({ validator: IsFrameNo, pipe: ToFrameNo });

// src/reports/report.dto.ts: what a rider sends
class DamageReportDto {
  @Field('velo.shop.FrameNo')
  frameNo!: string;
}
const report = parseInput<DamageReportDto>({ frameNo: ' wb1042337 ' }, DamageReportDto);
out('report.frameNo', report.frameNo);

// src/fleet/supplier-import.ts: a row of the weekly file
out("frameNo.parse('kc0007711')", frameNo.parse('kc0007711'));
try {
  frameNo.parse('WB-1042');
} catch (e) {
  out('refused', (e as ValidationError).items.map((item) => item.message));
}`,
      },
    ],
    nest: 'A custom class-validator decorator checks the value; its one form is a `@Transform` written next to it on every field, and code that reads a file calls neither.',
  },
  {
    id: 'when',
    label: 'Rules that run only sometimes',
    summary:
      "A group set names the steps a DTO is checked in; `@Groups` runs a field’s validators only in some of them, and a handler names the group it checks (`@Input(Dto, { groups })`), against the set, so a typo fails the start. `@ValidateIf` runs them only when the whole object says so: the object as the handler gets it, cast and piped, never the raw input, so a caller cannot send `' company '` or `\"true\"` to skip a check, and undeclared or server-set fields never steer it. It is asked once every field cast; an object with a wrong field reports that field and skips the conditional ones. The cast always runs. `defineGroup` (and `defineView` for the views of an answer) returns a `RuleSet`: its `keys` (`['create', 'update']`), `has(key)`, and an FQN for each key (`keyFqn('create')` is `velo.shop.Step.create`) for documents and texts. `ruleSets` holds every set of the process; `ruleSets.unboundUses` lists the places that use keys bound to no set (`false`), which nothing checks.",
    examples: [
      {
        id: 'rules-when',
        title: 'A full name to sign up, any name to edit',
        intro:
          'Product wanted a real name of three letters or more at sign-up, but riders who signed up years ago as `Al` could no longer change their e-mail. One DTO for both steps: the rule of the name runs only when a rider is created.',
        kind: 'run',
        logs: false,
        code: `// src/riders/rider.dto.ts
import { defineGroup, defineNamespace, Field, Groups, parseInput, type ValidationError } from '@leyyo/core';
import { MinLength } from '@leyyo/rule-validator';

const FQN = defineNamespace('velo.shop');

const Step = defineGroup(FQN.of('Step'), 'create', 'update'); // a handler naming another step fails the start

class RiderDto {
  @Field('leyyo.core.PlainText | undefined')
  @Groups(Step, 'create')
  @MinLength(3)
  name?: string;
}

const edited = parseInput<RiderDto>({ name: 'Al' }, RiderDto, { groups: ['update'] });
out('edited.name', edited.name);

try {
  parseInput({ name: 'Al' }, RiderDto, { groups: ['create'] });
} catch (e) {
  out('refused', (e as ValidationError).items.map((item) => item.params['path']));
}`,
      },
      {
        id: 'rules-when-company',
        title: 'A tax number only for companies',
        intro:
          "Companies rent fleets of bikes for their staff and need an invoice with their tax number; a person needs none. `@ValidateIf` reads the whole object, cast as the handler gets it, so the rule of the tax number runs only for a company, and a `kind` sent as `' company '` cannot slip past it.",
        kind: 'run',
        logs: false,
        code: `// src/accounts/sign-up.dto.ts
import { Field, parseInput, ValidateIf, type ValidationError } from '@leyyo/core';
import { MinLength } from '@leyyo/rule-validator';

class SignUpDto {
  @Field("'person' | 'company'")
  kind!: 'person' | 'company';
  @Field('leyyo.core.PlainText | undefined')
  @ValidateIf((input) => input['kind'] === 'company')
  @MinLength(10)
  taxNo?: string;
}

const person = parseInput<SignUpDto>({ kind: 'person' }, SignUpDto);
out('person', person);

try {
  parseInput({ kind: 'company', taxNo: '123' }, SignUpDto);
} catch (e) {
  out('refused', (e as ValidationError).items.map((item) => item.params['path']));
}`,
      },
    ],
    nest: 'class-validator `groups: [...]` on each decorator, unchecked strings, and `@ValidateIf((o) => ...)`; a group name with a typo matches nothing and checks nothing.',
  },
  {
    id: 'class',
    label: 'Rules of a whole object',
    summary:
      'A validator with `targets: ["class"]` is written on the DTO and checks the input object after its fields: one of two fields, both or neither, a sum of parts. Its violations have the path of the object itself, `$`. `@RequiresAny` and `@RequiresEvery` of `@leyyo/rule-validator` are such rules. `classRulesOf(Dto)` lists them (for the booking below: `velo.shop.ReturnAfterPickUp` and `leyyo.rule.RequiresAny`), with those an interface brings from its record (`leyyo.RequiresAny<[...]>`), for a tool that writes the schema of the DTO. The interface form is the suggested one: no class and no decorator to keep in step with the type, the TypeScript type is the contract that `leyyo extract` records, and an interface in the service\'s types package is the very type a front end imports, so both sides check one shape. Under the examples the TypeScript and the JavaScript it becomes stand side by side: the interface leaves no trace at run time, and `types.json` keeps its shape.',
    examples: [
      {
        id: 'rules-class',
        title: 'A way to reach the rider, and a return after the pick-up',
        intro:
          'Support needs an e-mail or a phone to reach a rider when a bike goes missing, and a booking once came back with its return an hour before its pick-up. Neither is a rule of one field, so both are written on the class; this booking breaks both.',
        kind: 'run',
        logs: false,
        compiled: 'booking',
        code: `// src/bookings/booking.dto.ts
import { defineNamespace, defineValidator, Field, parseInput, type ValidationError } from '@leyyo/core';
import { RequiresAny } from '@leyyo/rule-validator';

const FQN = defineNamespace('velo.shop');

const ReturnAfterPickUp = defineValidator({
  fqn: FQN.of('ReturnAfterPickUp'),
  message: 'The return must be after the pick-up',
  targets: ['class'], // sees the whole object, after its fields were checked
  check: (value) => {
    const { pickUpAt, returnAt } = value as { pickUpAt?: Date; returnAt?: Date };
    return pickUpAt && returnAt && returnAt <= pickUpAt ? {} : undefined;
  },
});

@RequiresAny(['email', 'phone'])
@ReturnAfterPickUp()
class BookingDto {
  @Field('leyyo.core.Email | undefined')
  email?: string;

  @Field('leyyo.core.PlainText | undefined')
  phone?: string;

  @Field('date')
  pickUpAt!: Date;

  @Field('date')
  returnAt!: Date;
}
// compiled-end

try {
  parseInput({ pickUpAt: '2026-11-21T10:00:00Z', returnAt: '2026-11-21T09:00:00Z' }, BookingDto);
} catch (e) {
  out('refused', (e as ValidationError).items.map((item) => item.message));
}`,
      },
      {
        id: 'rules-class-interface',
        title: 'An e-mail or a phone, on an interface (suggested)',
        intro:
          'The interface extends the rule: `leyyo.RequiresAny<[...]>` of `@leyyo/rule-types` is a marker type that `leyyo extract` records as a rule of the whole object. The four key rules (`RequiresAny`, `RequiresEvery`, `BanKeysAny`, `BanKeysEvery`) work this way; a whole-object rule of your own, like the return after the pick-up above, still needs a class today.',
        kind: 'run',
        logs: false,
        compiled: 'booking',
        code: `// src/bookings/booking.ts
import { defineNamespace, parseInput, type ValidationError } from '@leyyo/core';
import type { Email, leyyo, PlainText } from '@leyyo/rule-types';

const FQN = defineNamespace('velo.shop');

export interface Booking extends leyyo.RequiresAny<['email', 'phone']> {
  email?: Email;
  phone?: PlainText;
  pickUpAt: Date;
  returnAt: Date;
}
// compiled-end

try {
  parseInput({ pickUpAt: '2026-11-21T10:00:00Z', returnAt: '2026-11-21T12:00:00Z' }, FQN.of('Booking'));
} catch (e) {
  out('refused', (e as ValidationError).items.map((item) => item.message));
}`,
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
        title: 'Longer rentals for the summer, without a deploy',
        intro:
          'Every June operations allows rentals of three days instead of two, and it used to be a deploy on a Friday. The limit is read from the settings when the rule runs; the object here stands for the settings section the hub changes on every pod.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/rental.dto.ts
import { dynamic, Field, parseInput, type ValidationError } from '@leyyo/core';
import { Max } from '@leyyo/rule-validator';

const rentalSettings = { maxHours: 48 }; // the settings section of rentals

class RentalDto {
  @Field('leyyo.core.Integer')
  @Max(dynamic(() => rentalSettings.maxHours))
  hours!: number;
}

try {
  parseInput<RentalDto>({ hours: 60 }, RentalDto);
} catch (e) {
  out('refused', (e as ValidationError).items.map((item) => item.message));
}

rentalSettings.maxHours = 72; // June: operations changed the setting
const rental = parseInput<RentalDto>({ hours: 60 }, RentalDto);
out('rental.hours', rental.hours);`,
      },
    ],
    nest: 'The options of a class-validator decorator are fixed when the class is defined; a limit that changes is checked by hand in the service.',
  },
  {
    id: 'taken-values',
    principles: ['single-source', 'privacy-by-design'],
    label: 'This e-mail is taken: the error of a field',
    summary:
      "Whether an e-mail is already taken is no rule of a field: a field rule only looks at the value it is given, never awaits, never reads a database and never gets a service from DI. The write itself is the check. The service inserts; the unique constraint of the database refuses a taken value, and the driver says which fields the constraint keeps (`SqlDuplicateError.fields` of `@leyyo/sql`, `DocumentExistsError.fields` of `@leyyo/document`, both 409, never the value itself); the service turns that into its own error, one class for the kind with the entity and the field in its params (`{ entity: 'user', field: 'email' }`), not a class per field. The front end reads the name and the `field` and shows the message under that field, next to the messages of the validators; the message is the default English text and is translated like any error (`errorI18n` of the core, as the errors page shows). Why it is built this way, and not as an async validator: a check before the write races, since two requests both find the address free and both insert, so the constraint is needed anyway and the check is a second query that guards nothing; field rules that stay synchronous and pure can later run in the browser too, from the same records; and an endpoint or a rule that answers “this e-mail exists” before sign-up tells a stranger which addresses have accounts, while the error of the write only reaches someone who really tried to sign up. The cost: the message comes after the submit, not while the user types. The drivers name the fields on every database: PostgreSQL, SQLite and Oracle 23ai tell them themselves, MySQL and SQL Server need the constraint declared once in the setup (`.uniques(...)`, on the SQL page); the document stores, the ORM adapters and the entity repositories (`UniqueConflictError`, `{ entity, field }`) give the same.",
    examples: [
      {
        id: 'rules-taken-values',
        title: 'Two taps on “Sign up”, one account',
        intro:
          'Ada tapped “Sign up” twice on a slow train connection. The old code asked “is this e-mail free?” and then inserted; both taps got “yes”, and support found two Adas the next morning. Now the service just writes. The unique constraint lets one row in, the other request gets a 409 that names the field, and the app writes “This email is already taken” under the e-mail box. The table is made by a migration in the real app; here it is made in a hidden line, with the same constraint.',
        kind: 'run',
        logs: false,
        source:
          'rule-mono/CONTRIBUTING.md (Field rules are synchronous and pure), sql-mono/docs/use-cases.md (sql-u291)',
        code: `// src/riders/value-taken.error.ts
import { ConflictError, defineNamespace, ErrorDef, Field, Inject, Injectable, Input, Output, type ErrorResponse } from '@leyyo/core';
import { Body, Post, Status } from '@leyyo/common-http';
import { Public } from '@leyyo/security';
import { Controller, HttpServerHost } from '@leyyo/server';
import { InjectSql, SqlDuplicateError, SqlHost, type SqlBase } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test'; // hide

const FQN = defineNamespace('velo.shop');

// one class for the kind "this value is taken"; which entity and which field are params
@ErrorDef(FQN, { message: 'This {{field}} is already taken' }) // the default text; each caller reads it in its own language (errorI18n)
class ValueTakenError extends ConflictError {}

// src/riders/sign-up.service.ts
@Injectable()
class SignUpService {
  @InjectSql()
  accessor db!: SqlBase;

  async signUp(email: string, name: string): Promise<void> {
    try {
      // no "is it free?" query first: it would race, and the constraint answers in the same round trip
      await this.db.execute('INSERT INTO riders (email, name) VALUES (?, ?)', [email, name]);
    } catch (e) {
      // riders has more than one unique key (the id, the e-mail); only this one is the e-mail's error
      if (e instanceof SqlDuplicateError && e.fields.includes('email')) {
        throw new ValueTakenError({ entity: 'user', field: 'email' }); // the field, never the address
      }
      throw e;
    }
  }
}

// src/riders/sign-ups.controller.ts
class SignUpDto {
  @Body()
  @Field('leyyo.core.Email')
  email!: string;

  @Body()
  @Field('leyyo.core.PlainText')
  name!: string;
}

@Controller({ path: '/sign-ups' })
@Public()
class SignUpsController {
  @Inject(SignUpService)
  accessor signUps!: SignUpService;

  @Post()
  @Input(SignUpDto)
  @Output('undefined')
  @Status(201) // a new rider, nothing to answer
  async create(input: SignUpDto): Promise<void> {
    await this.signUps.signUp(input.email, input.name);
  }
}
// hide-start
const app = await testKit.app({
  classes: [SignUpService, SignUpsController, SqlHost, HttpServerHost],
  setup: () => {
    SqlSqlite.create().configure({ file: ':memory:' }).attach();
  },
});
await app.get(SignUpService).db.execute(
  'CREATE TABLE riders (id INTEGER PRIMARY KEY, email TEXT NOT NULL, name TEXT NOT NULL, CONSTRAINT uq_riders_email UNIQUE (email))',
);
const request = (body: object) => app.inject({ method: 'POST', path: '/sign-ups', body });
// hide-end

// the two taps, at the same moment
const [first, second] = await Promise.all([
  request({ email: 'ada@velo.example', name: 'Ada' }),
  request({ email: 'ada@velo.example', name: 'Ada' }),
]);
out('statuses', [first.status, second.status]);

const { name, message, params } = second.body as ErrorResponse; // what the app reads
out('name', name);
out('message', message);
out('params', params);
await app.stop(); // hide`,
      },
    ],
    nest: 'An async class-validator constraint (`@IsEmailUnique()` on a `ValidatorConstraint` with `async validate`) queries the repository before the handler runs. Getting the repository into it takes an `@Injectable()` constraint and `useContainer(app.select(AppModule), { fallbackOnErrors: true })` (nest#528 collects years of workarounds); it still races with a parallel sign-up, costs a query on every validation, and answers strangers which addresses have accounts. Leyyo has no async field rules on purpose: the write is the check.',
  },
];
