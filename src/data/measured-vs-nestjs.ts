/**
 * The page "Measured against NestJS" (`src/pages/measured-vs-nestjs.astro`): the scenarios of the
 * NestJS-vs-leyyo sample (https://github.com/leyyo-dev/nest-vs-leyyo-mono, public since
 * 2026-12-02 and linked from the page), where the same routes of Velo's web shop run on
 * NestJS and on leyyo and one suite sends the same requests to both (samples-t1..t21 and nvl-t1..t5, 2026-11-26;
 * the lazy loading topic is the two runs of 2026-12-02, busy and quiet, in full on `/measured-lazy-loading/`).
 * The code is excerpted from the sample's sources; the answers are what the applications answered
 * (status lines and bodies as they came, with long bodies cut at `…`), or, for the Kafka, cron and
 * shutdown rounds, what the suite recorded and asserted. Nothing here is run by the site's example
 * generator: these are measurements of two running applications, not examples.
 *
 * Plain TypeScript, so the page reads it as it is.
 */

/** How a scenario came out, said plainly. */
export type MeasuredVerdict = 'leyyo' | 'equal' | 'nest' | 'weaker';

/** The words and the colour of a verdict. */
export const MEASURED_VERDICTS: Readonly<
  Record<MeasuredVerdict, { readonly label: string; readonly title: string }>
> = {
  leyyo: { label: 'leyyo ahead', title: 'The reported pitfall held; leyyo answered better' },
  equal: { label: 'equal', title: 'Both handled it alike' },
  nest: { label: 'NestJS ahead', title: 'NestJS answered better; leyyo has a defect here' },
  weaker: {
    label: 'weaker than reported',
    title: 'NestJS did better than the complaint says; what is left is shown as measured',
  },
};

/** A file of one side: its name, its language and the lines that matter. */
export interface MeasuredFile {
  readonly file: string;
  readonly lang: 'ts' | 'sql';
  readonly code: string;
}

/** One request (or one run) and what each application answered. */
export interface MeasuredExchange {
  /** What differs in this run, when a scenario has several. */
  readonly label?: string;
  readonly test: string;
  readonly request: string;
  readonly requestLang: 'http' | 'text' | 'sql';
  readonly nest: string;
  readonly leyyo: string;
  readonly answerLang: 'http' | 'text';
}

/** One scenario: a situation, the code on both sides, what each answered and the honest reading. */
export interface MeasuredScenario {
  readonly id: string;
  readonly title: string;
  /** The moment a developer lives, in one sentence. */
  readonly situation: string;
  readonly verdict: MeasuredVerdict;
  readonly nest: readonly MeasuredFile[];
  readonly leyyo: readonly MeasuredFile[];
  readonly exchanges: readonly MeasuredExchange[];
  /** What the result means, the reason behind it, and where it stops. */
  readonly reading: string;
  readonly versions: { readonly nest: readonly string[]; readonly leyyo: readonly string[] };
}

/** A topic of the page: its scenarios, and the guide that explains the leyyo side. */
export interface MeasuredTopic {
  readonly id: string;
  readonly label: string;
  readonly intro: string;
  readonly scenarios: readonly MeasuredScenario[];
  readonly more?: { readonly href: string; readonly label: string };
}

const NEST_BASE = ['NestJS 12.6.3', 'class-validator 0.15.1', 'class-transformer 0.5.1'];
const LEYYO_BASE = ['@leyyo/core 2.0.103', '@leyyo/server 2.0.36'];

export const MEASURED_TOPICS: readonly MeasuredTopic[] = [
  {
    id: 'validation',
    label: 'Validation of the input',
    intro:
      'The most asked NestJS questions are about class-validator and class-transformer. Nest runs here with the global pipe its documentation sets up, `new ValidationPipe({ whitelist: true, transform: true })`, and nothing more.',
    more: { href: '/dtos/#basics', label: 'DTOs: fields with types and rules' },
    scenarios: [
      {
        id: 'nested-lines',
        title: 'Stop an order whose line says "many"',
        situation:
          'A shop page sends an order line with `quantity: "many"`. The line class has `@IsInt()`, so you expect a 400 and move on.',
        verdict: 'leyyo',
        nest: [
          {
            file: 'order.dto.ts',
            lang: 'ts',
            code: `export class OrderLineDto {
  @IsString() bikeId: string;
  @IsInt() @Min(1) quantity: number;
}

export class NewOrderDto {
  @IsString() customerId: string;
  // typed, and the line class has rules, but nothing checks them
  // without @ValidateNested() and @Type(() => OrderLineDto)
  @IsArray() lines: OrderLineDto[];
}`,
          },
        ],
        leyyo: [
          {
            file: 'order.dto.ts',
            lang: 'ts',
            code: `@Fqn(FQN.of('OrderLine'))
export class OrderLineDto {
  @Field('leyyo.core.PlainText') bikeId!: string;
  @Field('leyyo.core.Integer') quantity!: number;
}

export class NewOrderDto {
  @Field('leyyo.core.PlainText') customerId!: string;
  // a field typed with a DTO is checked as that DTO, at its path
  @Field('velo.shop.OrderLine[]') lines!: OrderLineDto[];
}`,
          },
        ],
        exchanges: [
          {
            test: 'samples-t2',
            request: `POST /orders
Content-Type: application/json

{"customerId":"zofia-wojcik","lines":[{"bikeId":"bike-000001","quantity":"many"}]}`,
            requestLang: 'http',
            nest: `HTTP/1.1 201 Created

{"id":"order-1","customerId":"zofia-wojcik","lines":[{"bikeId":"bike-000001","quantity":"many"}],"totalCents":null}`,
            leyyo: `HTTP/1.1 422 leyyo.core.ValidationError

{"name":"leyyo.core.ValidationError","message":"Input is not valid", …,
 "items":[{"name":"leyyo.core.TypeMismatchError",
   "message":"Expected leyyo.core.Integer at $.lines[0].quantity, got string",
   "params":{"path":"$.lines[0].quantity", …}}], …}`,
            answerLang: 'http',
          },
        ],
        reading:
          'The order is placed with a quantity of "many" and a total of `null` (the sum came out `NaN`, which JSON writes as `null`). class-validator checks the elements of an array only with `@ValidateNested()` and `@Type(() => OrderLineDto)`; without them nothing is checked and nothing warns. In leyyo the field names its type, `velo.shop.OrderLine[]`, by the FQN the line class carries: TypeScript types are gone at runtime, so the name is what the check reads, and a DTO inside a DTO needs nothing more.',
        versions: { nest: NEST_BASE, leyyo: LEYYO_BASE },
      },
      {
        id: 'query-boolean',
        title: 'Show the bikes that are out of stock',
        situation:
          'The catalog filter sends `?inStock=false`, and the classic Stack Overflow answer says the text "false" turns into `true`.',
        verdict: 'weaker',
        nest: [
          {
            file: 'bike.dto.ts',
            lang: 'ts',
            code: `export class BikeQuery {
  // the usual fix for "my query boolean is a string"
  @IsOptional() @Type(() => Boolean) @IsBoolean() inStock?: boolean;
  // left as most DTOs are written: no conversion
  @IsOptional() @IsBoolean() isElectric?: boolean;
}`,
          },
        ],
        leyyo: [
          {
            file: 'bike.dto.ts',
            lang: 'ts',
            code: `export class BikeQuery {
  @Field('boolean | undefined') inStock?: boolean;
  @Field('boolean | undefined') isElectric?: boolean;
}`,
          },
        ],
        exchanges: [
          {
            label: 'With `@Type(() => Boolean)`',
            test: 'samples-t3',
            request: 'GET /bikes?inStock=false',
            requestLang: 'http',
            nest: `HTTP/1.1 200 OK

[{"id":"bike-000001", …,"inStock":true, …},
 {"id":"bike-000003", …,"inStock":true, …}]`,
            leyyo: `HTTP/1.1 200 OK

[{"id":"bike-000002", …,"inStock":false, …},
 {"id":"bike-000004", …,"inStock":false, …}]`,
            answerLang: 'http',
          },
          {
            label: 'Without a conversion, the default setup',
            test: 'samples-t4',
            request: 'GET /bikes?isElectric=false',
            requestLang: 'http',
            nest: `HTTP/1.1 400 Bad Request

{"message":["isElectric must be a boolean value"],"error":"Bad Request","statusCode":400}`,
            leyyo: `HTTP/1.1 200 OK

[{"id":"bike-000001", …,"isElectric":false, …},
 {"id":"bike-000002", …,"isElectric":false, …}]`,
            answerLang: 'http',
          },
        ],
        reading:
          'The default setup does not turn "false" into `true`: it refuses the text with a 400. The flip comes with the usual fix, `@Type(() => Boolean)` (`Boolean("false")` is `true`), and with `enableImplicitConversion`, which the default setup leaves out. So the pitfall is real, but it is the pitfall of the fix people copy, not of Nest out of the box. leyyo reads `false` as false in both cases. Written as the validation chapter documents it, with the primitive conversion of `ValidationPipe({ transform: true })` or with `ParseBoolPipe`, NestJS 12.7.6 reads `false` as false too; what stays is a text that is no boolean, `?inStock=maybe`, which leyyo refuses with a 422 and both documented ways read as `false`.',
        versions: { nest: NEST_BASE, leyyo: LEYYO_BASE },
      },
      {
        id: 'optional-null',
        title: 'Keep the nickname when the form sends null',
        situation:
          'The profile form sends `{ "nickname": null }` for a field typed `nickname?: string`, and the handler only changes what was sent.',
        verdict: 'leyyo',
        nest: [
          {
            file: 'customer.dto.ts',
            lang: 'ts',
            code: `export class CustomerPatchDto {
  @IsOptional() @IsString() nickname?: string;
}

// customers.controller.ts
if (input.nickname !== undefined) {
  customer.nickname = input.nickname;
}`,
          },
        ],
        leyyo: [
          {
            file: 'customer.dto.ts',
            lang: 'ts',
            code: `export class CustomerPatchDto {
  @Path() @Field('leyyo.core.PlainText') id!: string;
  // null is no value of string | undefined; a field that may be
  // cleared says so: 'leyyo.core.PlainText | null'
  @Field('leyyo.core.PlainText | undefined') nickname?: string;
}

// customers.controller.ts: the same if as on the left`,
          },
        ],
        exchanges: [
          {
            test: 'samples-t5',
            request: `PATCH /customers/zofia-wojcik
Content-Type: application/json

{"nickname":null}`,
            requestLang: 'http',
            nest: `HTTP/1.1 200 OK

{"id":"zofia-wojcik", …,"nickname":null, …}`,
            leyyo: `HTTP/1.1 200 OK

{"id":"zofia-wojcik", …,"nickname":"Zosia","isAdmin":false}`,
            answerLang: 'http',
          },
        ],
        reading:
          '`@IsOptional()` skips every rule for `null` as well as for `undefined`, so the handler gets a `null` its type says cannot be there, and stores it. In leyyo `T | undefined` and `T | null` are different types: here `null` is read as not sent, and the nickname stays.',
        versions: { nest: NEST_BASE, leyyo: LEYYO_BASE },
      },
      {
        id: 'unknown-fields',
        title: 'Keep a sign-up from making itself admin',
        situation:
          'A curious user adds `"isAdmin": true` to the sign-up, and the handler spreads the body over its defaults, as a quick handler does.',
        verdict: 'equal',
        nest: [
          {
            file: 'customers.controller.ts',
            lang: 'ts',
            code: `@Post()
create(@Body() input: NewCustomerDto): CustomerRecord {
  const { password, ...fields } = input;
  return this._store.addCustomer({
    nickname: undefined,
    isAdmin: false,
    passwordHash: this._store.hashOf(password),
    ...fields,
  });
}

// reviews.controller.ts
return this._store.addReview(Object.assign({ isVerified: false }, input));`,
          },
        ],
        leyyo: [
          {
            file: 'review.dto.ts',
            lang: 'ts',
            code: `// the same two handlers; the sign-up DTO keeps the default
// (unknown fields are dropped), the review refuses them
@Dto({ extra: 'reject' })
export class NewReviewDto {
  @Field('leyyo.core.PlainText') bikeId!: string;
  @Field('leyyo.core.Integer') rating!: number;
  @Field('leyyo.core.PlainText') text!: string;
}`,
          },
        ],
        exchanges: [
          {
            label: 'A sign-up',
            test: 'samples-t6',
            request: `POST /customers
Content-Type: application/json

{"givenName":"Ana","familyName":"Souza","email":"ana.souza@mail.example",
 "password":"pw-123456","isAdmin":true}`,
            requestLang: 'http',
            nest: `HTTP/1.1 201 Created

{"isAdmin":false, …,"id":"ana-souza"}`,
            leyyo: `HTTP/1.1 201 Created

{"id":"ana-souza", …,"isAdmin":false}`,
            answerLang: 'http',
          },
          {
            label: 'A review that claims to be verified',
            test: 'samples-t7',
            request: `POST /reviews
Content-Type: application/json

{"bikeId":"bike-000003","rating":5,"text":"Climbs like a lift","isVerified":true}`,
            requestLang: 'http',
            nest: `HTTP/1.1 201 Created

{"isVerified":false,"bikeId":"bike-000003","rating":5,"text":"Climbs like a lift","id":"review-1"}`,
            leyyo: `HTTP/1.1 422 leyyo.core.ValidationError

{"name":"leyyo.core.ValidationError", …,
 "items":[{ …,"message":"Expected nothing at $.isVerified, got boolean",
   "params":{"path":"$.isVerified", …,"reason":"unknown field", …}}], …}`,
            answerLang: 'http',
          },
        ],
        reading:
          '`whitelist: true` drops a field the DTO does not know, just as leyyo does by default, so the mass assignment is stopped on both. The only difference is where you say "refuse it instead": leyyo per DTO with `@Dto({ extra: "reject" })`, Nest with `forbidNonWhitelisted`, an option of the pipe (global, or a pipe of its own on the route). Silently dropping a field the client meant to send is the case where a refusal helps it find its own bug.',
        versions: { nest: NEST_BASE, leyyo: LEYYO_BASE },
      },
      {
        id: 'body-not-object',
        title: 'Refuse a body that is not an object',
        situation:
          'A client bug sends `[]` (or `null`, or `"x"`) as the body of a PATCH whose fields are all optional.',
        verdict: 'equal',
        nest: [
          {
            file: 'customer.dto.ts',
            lang: 'ts',
            code: `export class CustomerPatchDto {
  @IsOptional() @IsString() nickname?: string;
}`,
          },
        ],
        leyyo: [
          {
            file: 'customer.dto.ts',
            lang: 'ts',
            code: `export class CustomerPatchDto {
  @Path() @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText | undefined') nickname?: string;
}`,
          },
        ],
        exchanges: [
          {
            test: 'samples-t8',
            request: `PATCH /customers/jurgen-weissenborn
Content-Type: application/json

[]          (then null, then "x")`,
            requestLang: 'text',
            nest: `HTTP/1.1 400 Bad Request
{"message":["Validation failed (object is expected)"], …}

HTTP/1.1 400 Bad Request
{"message":"Unexpected token 'n', \\"null\\" is not valid JSON", …}

HTTP/1.1 400 Bad Request
{"message":"Unexpected token '\\"', \\"\\"x\\"\\" is not valid JSON", …}`,
            leyyo: `@leyyo/server 2.0.37 (all three, and 42 or true):
HTTP/1.1 422 leyyo.core.ValidationError
{"name":"leyyo.core.ValidationError", …,
 "items":[{"name":"leyyo.core.TypeMismatchError","params":{"path":"$", …}}]}

@leyyo/server 2.0.36, as the sample measured it:
HTTP/1.1 200 OK      (all three, read as {})`,
            answerLang: 'http',
          },
        ],
        reading:
          'Both refuse it since `@leyyo/server` 2.0.37: Nest with a 400 (the pipe expects an object, and Express’s JSON parser refuses `null` and a string), leyyo with one 422 at `$`, the path of the whole body. Up to 2.0.36 leyyo read such a body as `{}`, so a DTO whose fields are all optional accepted it and the call went through with nothing changed; the sample measured that on 2.0.36, and the 2.0.37 answer comes from the server’s own suite (`server-t367`). No body at all, or an empty one, is still an empty object, so a PATCH with nothing to change stays valid.',
        versions: {
          nest: NEST_BASE,
          leyyo: ['@leyyo/core 2.0.103', '@leyyo/server 2.0.36', '@leyyo/server 2.0.37'],
        },
      },
    ],
  },
  {
    id: 'output-routes',
    label: 'Answers and routes',
    intro:
      'What leaves the service, and which handler a path reaches. In leyyo every route declares its answer with `@Output`: the shape is part of the route, so only what it declares is sent.',
    more: { href: '/handlers/#route', label: 'A route, its input and its output' },
    scenarios: [
      {
        id: 'output-leak',
        title: 'Return a customer without the password hash',
        situation:
          'The handler returns the customer as the store keeps it, password hash included, because that is the object at hand.',
        verdict: 'leyyo',
        nest: [
          {
            file: 'customers.controller.ts',
            lang: 'ts',
            code: `@Get(':id')
one(@Param('id') id: string): CustomerRecord {
  return this._customerOf(id);
}`,
          },
        ],
        leyyo: [
          {
            file: 'customers.controller.ts',
            lang: 'ts',
            code: `@Get('/:id')
@Input(CustomerIdDto)
@Output(CustomerDto) // what is declared there is all that leaves
one(input: CustomerIdDto): CustomerRecord {
  return this._customerOf(input.id);
}`,
          },
        ],
        exchanges: [
          {
            test: 'samples-t10',
            request: 'GET /customers/jurgen-weissenborn',
            requestLang: 'http',
            nest: `HTTP/1.1 200 OK

{"id":"jurgen-weissenborn", …,"nickname":"Jü",
 "passwordHash":"sha256:fe81279c…","isAdmin":false}`,
            leyyo: `HTTP/1.1 200 OK

{"id":"jurgen-weissenborn","givenName":"Jürgen","familyName":"Weißenborn",
 "email":"jurgen.weissenborn@mail.example","nickname":"Jü","isAdmin":false}`,
            answerLang: 'http',
          },
        ],
        reading:
          'Nest sends every field of the object a handler returns, unless the application adds `ClassSerializerInterceptor` and marks the field `@Exclude()`, which the default setup does not. The handler may return the stored record in leyyo too; `@Output(CustomerDto)` is a whitelist, so a field added to the record later never leaks on its own. NestJS 12.7.6 documents a whitelist as well: `StandardSchemaSerializerInterceptor` with `@SerializeOptions({ schema })` sends the same body, with a schema written next to each class a route returns; a route that forgets the option sends the record as it is.',
        versions: { nest: NEST_BASE, leyyo: LEYYO_BASE },
      },
      {
        id: 'circular-output',
        title: 'A branch whose bikes point back to it',
        situation:
          'The store gives each bike a link back to its branch, as ORM relations do, and the branch handler returns it as it is.',
        verdict: 'weaker',
        nest: [
          {
            file: 'branches.controller.ts',
            lang: 'ts',
            code: `@Get(':id')
one(@Param('id') id: string): BranchRecord {
  return this._branchOf(id);
}

// Nest has no answer type: /raw answers alike
@Get(':id/raw')
raw(@Param('id') id: string): BranchRecord {
  return this._branchOf(id);
}`,
          },
        ],
        leyyo: [
          {
            file: 'branches.controller.ts',
            lang: 'ts',
            code: `@Get('/:id')
@Input(BranchIdDto)
@Output(BranchDto) // a bike of BranchDto declares no branch
one(input: BranchIdDto): BranchRecord {
  return this._branchOf(input.id);
}

@Get('/:id/raw')
@Input(BranchIdDto)
@Output('unknown') // an answer of any shape: the cycle reaches JSON
raw(input: BranchIdDto): BranchRecord {
  return this._branchOf(input.id);
}`,
          },
        ],
        exchanges: [
          {
            label: 'Through a declared answer',
            test: 'samples-t11',
            request: 'GET /branches/krakow',
            requestLang: 'http',
            nest: `HTTP/1.1 500 Internal Server Error

{"statusCode":500,"message":"Internal server error"}

log: ERROR [ExceptionsHandler] TypeError: Converting circular structure to JSON
    --> starting at object with constructor 'Object'
    |     property 'bikes' -> object with constructor 'Array'
    |     index 0 -> object with constructor 'Object'
    --- property 'branch' closes the circle`,
            leyyo: `HTTP/1.1 200 OK

{"id":"krakow","city":"Kraków","bikes":[{"id":"bike-000001", …},{"id":"bike-000003", …}]}`,
            answerLang: 'http',
          },
          {
            label: 'With no answer type',
            test: 'samples-t12',
            request: 'GET /branches/krakow/raw',
            requestLang: 'http',
            nest: `HTTP/1.1 500 Internal Server Error

{"statusCode":500,"message":"Internal server error"}

log: the same TypeError, at BranchesController.raw`,
            leyyo: `HTTP/1.1 500 leyyo.core.InternalError

{"name":"leyyo.core.InternalError","message":"Internal error", …}

log: "message":"handler failed","target":"BranchesController.raw",
  "code":"leyyo.core.handler.circular-output",
  "message":"Output has a circular reference",
  "fix":"Return a tree without back references (e.g. an id instead of the
         parent object), or declare an @Output DTO that leaves the back
         reference out."`,
            answerLang: 'http',
          },
        ],
        reading:
          'Reported as a NestJS pitfall; measured, it is the pitfall of an answer with no declared shape. Through a DTO the back reference is never declared, so it never reaches JSON and leyyo answers 200. With no answer type both answer 500, and the difference is the log: Nest’s shows the TypeError of `JSON.stringify` with the property that closes the circle; leyyo’s names the developer error, the handler and a fix. With the documented serializer interceptor and a schema, Nest answers the typed route with 200 too.',
        versions: { nest: NEST_BASE, leyyo: LEYYO_BASE },
      },
      {
        id: 'route-order',
        title: 'Serve /bikes/featured, declared after /bikes/:id',
        situation:
          'A colleague adds the "bike of the week" route at the end of the controller, below the route that reads a bike by its id.',
        verdict: 'leyyo',
        nest: [
          {
            file: 'bikes.controller.ts',
            lang: 'ts',
            code: `@Get(':id')
one(@Param('id') id: string): BikeRecord {
  const bike = this._store.findBike(id);
  if (bike === undefined) throw new NotFoundException(\`Bike \${id} not found\`);
  return bike;
}

@Get('featured')
featured(): BikeRecord[] {
  return this._store.featured();
}`,
          },
        ],
        leyyo: [
          {
            file: 'bikes.controller.ts',
            lang: 'ts',
            code: `@Get('/:id')
@Input(BikeIdDto)
@Output(BikeDto)
one(input: BikeIdDto): BikeRecord { … }

// declared after /:id on purpose: a fixed segment wins in any order
@Get('/featured')
@NoInput()
@Output('velo.shop.Bike[]')
featured(): BikeRecord[] {
  return this._store.featured();
}`,
          },
        ],
        exchanges: [
          {
            test: 'samples-t9',
            request: 'GET /bikes/featured',
            requestLang: 'http',
            nest: `HTTP/1.1 404 Not Found

{"message":"Bike featured not found","error":"Not Found","statusCode":404}`,
            leyyo: `HTTP/1.1 200 OK

[{"id":"bike-000003","model":"volthra-reiger","name":"Reiger", …}]`,
            answerLang: 'http',
          },
        ],
        reading:
          "Express takes the first route that matches, so `featured` is read as the id of a bike. NestJS 12.7.6 has two options of `NestFactory.create` for it: `routeResolutionStrategy: 'specificity'` lets the fixed segment win and answers 200 the same, and `routeConflictPolicy: { shadow: 'error' }` refuses the start and names both handlers. leyyo does it without an option: one route table, where a fixed segment wins over a parameter wherever the routes are declared.",
        versions: { nest: NEST_BASE, leyyo: LEYYO_BASE },
      },
    ],
  },
  {
    id: 'injection',
    label: 'Dependency injection',
    intro:
      '"Nest can’t resolve dependencies of X (?)" is one of the most viewed NestJS questions on Stack Overflow. Measured on NestJS 12, the start fails on both sides; what differs is what the message tells you.',
    more: { href: '/dependency-injection/#mistakes', label: 'A missing provider stops the start' },
    scenarios: [
      {
        id: 'missing-provider',
        title: 'A mailer asked for by its interface',
        situation:
          'The receipts controller wants "a mailer", so you type the parameter with the `Mailer` interface, or your linter turns the class import into `import type`.',
        verdict: 'weaker',
        nest: [
          {
            file: 'interface.module.ts',
            lang: 'ts',
            code: `@Controller('receipts')
class InterfaceReceiptsController {
  // an interface is gone at runtime; the metadata records Object
  constructor(private readonly _mailer: Mailer) {}
  // …
}

// type-only-receipts.controller.ts
import type { SmtpMailer } from './smtp-mailer.ts';

export class TypeOnlyReceiptsController {
  constructor(private readonly _mailer: SmtpMailer) {}
}`,
          },
        ],
        leyyo: [
          {
            file: 'receipts.controller.ts',
            lang: 'ts',
            code: `// an interface is not a value, so the key is one:
// a token, named by an FQN the errors can print
const MAILER = token<Mailer>(FQN.of('Mailer'));

@Controller({ path: '/receipts' })
@Public()
export class ReceiptsController {
  // the mistake: nothing provides MAILER
  @Inject(MAILER) private accessor _mailer!: Mailer;
  // …
}`,
          },
        ],
        exchanges: [
          {
            test: 'samples-t13',
            request: 'npm start',
            requestLang: 'text',
            nest: `By the interface:
Nest can't resolve dependencies of the InterfaceReceiptsController (?).
Please make sure that the argument at index [0] is available in the
current module.
  - This commonly occurs when using 'import type' instead of 'import'
    for injectable classes …

By the type-only import:
Nest can't resolve dependencies of the TypeOnlyReceiptsController (?).
Please make sure that the argument Function at index [0] is available
in the TypeOnlyReceiptsModule module.
  (no hint about import type)

exit code 1`,
            leyyo: `An interface or a type-only import does not compile:
@Inject takes a value.

A key nobody provides:
DeveloperError: No provider for Token(velo.shop.Mailer), required by
the @Inject accessor ReceiptsController._mailer
  code: leyyo.core.di.no-provider
  fix: Mark the class @Injectable(), or provide the key before start:
       container.provide(Token(velo.shop.Mailer), { useValue: ... })
       // or useClass / useFactory …

exit code 1`,
            answerLang: 'text',
          },
        ],
        reading:
          'NestJS 12 fails the start too, as leyyo does, so the bug never waits for the first request. The difference is the message: Nest names the index of the argument (and `Function` for the type-only import), and its hint about `import type` shows on the interface case, not on the type-only import where it would help. leyyo moves the mistake to the compiler where it can (`@Inject` takes a value), and names the key and the accessor where it cannot. The `accessor` keyword is how a standard decorator injects into a field: it reads the key on first use, and the start checks every one of them.',
        versions: { nest: ['NestJS 12.6.3'], leyyo: ['@leyyo/core 2.0.103'] },
      },
    ],
  },
  {
    id: 'websocket',
    label: 'WebSocket',
    intro:
      'A NestJS gateway with `@UseGuards` on its class, as the documentation guards one, next to a leyyo WebSocket server that requires authentication.',
    more: { href: '/websocket/#authentication', label: 'Authentication after the upgrade' },
    scenarios: [
      {
        id: 'socket-auth',
        title: 'Keep the news away from a socket that never signed in',
        situation:
          'The shop pushes live news over WebSocket to signed-in customers, and someone opens a socket without a token.',
        verdict: 'weaker',
        nest: [
          {
            file: 'news.gateway.ts',
            lang: 'ts',
            code: `@WebSocketGateway({ path: '/ws' })
@UseGuards(TokenGuard)
export class NewsGateway implements OnGatewayConnection {
  @WebSocketServer() private readonly _server!: Server;

  // keeps the token of the upgrade request for the guard
  handleConnection(client: WebSocket & TokenClient, request: IncomingMessage): void {
    client.authorization = request.headers.authorization;
  }

  @SubscribeMessage('orders.watch')
  watch(): WsResponse<boolean> {
    return { event: 'orders.watch', data: true };
  }

  broadcast(text: string): void {
    for (const client of this._server.clients) {
      client.send(JSON.stringify({ event: 'news', data: { text } }));
    }
  }
}`,
          },
        ],
        leyyo: [
          {
            file: 'news.gateway.ts',
            lang: 'ts',
            code: `@WsController()
export class NewsGateway {
  // the client sends its token in the auth message;
  // only then does it join the news
  @OnAuthenticate()
  @Authenticate()
  @NoInput()
  authenticated(_input: undefined, ctx: HandlerContext): void {
    ctx.get(WS_CONNECTION).join('news');
  }
}

// ws-setup.service.ts: auth is required by default; no auth within 1 s, and the socket is closed
WsLibProvider.create().ws({ path: '/ws', authTimeoutMs: 1_000 }).attach();`,
          },
        ],
        exchanges: [
          {
            test: 'samples-t14',
            request: `a client without a token connects to /ws
it sends {"event":"orders.watch","data":{}}     (Nest)
POST /news {"text":"Spring service week"}       (the broadcast)`,
            requestLang: 'text',
            nest: `orders.watch is answered:
  {"event":"exception","data":{"message":"Internal server error", …}}
the broadcast arrives:
  {"event":"news","data":{"text":"Spring service week"}}
the socket stays open`,
            leyyo: `nothing arrives, the broadcast neither
closed after 1 s: 1008 "authentication timeout"`,
            answerLang: 'text',
          },
        ],
        reading:
          'The guards of a gateway run for its messages, not for the connection (nestjs/nest#882, open since 2018). So the complaint holds for what a gateway sends, a broadcast, and not for what it answers: the guarded message was refused, though as "Internal server error", because the documentation’s HTTP guard throws an `HttpException` where a gateway expects a `WsException`. In leyyo a browser sends its token in the first message after the upgrade (a browser cannot set headers on a WebSocket, and a token in the URL ends up in access logs); a server with an `@OnAuthenticate` handler requires it by default (since `@leyyo/websocket` 2.0.57; before, a forgotten `isAuthRequired` served every message), sends nothing to a socket before that, and closes it when `authTimeoutMs` runs out (10 s by default). A gateway that must refuse a client is not written with a guard, though: with `verifyClient` in its options, as the `ws` server documents it, NestJS answers the upgrade request with 401, so the socket never connects. That is earlier than leyyo, whose socket connects, receives nothing and is closed with 1008 after one second.',
        versions: {
          nest: ['NestJS 12.6.3', '@nestjs/websockets 12.6.3', '@nestjs/platform-ws 12.6.3'],
          leyyo: [
            '@leyyo/websocket 2.0.58',
            '@leyyo/websocket-ws 2.0.35',
            '@leyyo/security 2.0.58',
          ],
        },
      },
    ],
  },
  {
    id: 'messaging',
    label: 'Messaging on Kafka',
    intro:
      'Nest runs as the documentation’s hybrid application: the HTTP shop plus a Kafka microservice (`connectMicroservice`), with the same global `ValidationPipe`. leyyo runs a broker with listeners. Both on a real Kafka 4.1 broker, each run on topics of its own.',
    more: { href: '/brokers/#retries', label: 'Retries and dead letters' },
    scenarios: [
      {
        id: 'event-validation',
        title: 'Check an order event before it touches the stock',
        situation:
          'Another team’s service publishes an order with `quantity: "many"`, and your handler’s DTO says `@IsInt()`.',
        verdict: 'leyyo',
        nest: [
          {
            file: 'shop.handlers.ts',
            lang: 'ts',
            code: `@EventPattern<string>(ORDER_PLACED)
placed(@Payload() data: OrderPlacedDto, @Ctx() context: KafkaContext): void {
  this._logger.log(\`order placed received: \${data.orderId}\`);
  // … takes the bikes off the shelf
}

// main.ts: no inheritAppConfig, which the hybrid chapter lists as an option
app.connectMicroservice<MicroserviceOptions>({
  transport: Transport.KAFKA,
  options: { client: { clientId: 'shop', brokers }, consumer: { groupId } },
});`,
          },
        ],
        leyyo: [
          {
            file: 'shop.listeners.ts',
            lang: 'ts',
            code: `@Listener({ purpose: 'stock' })
export class StockListener {
  // the data is checked by its DTO, as the input of a route is
  @OnEvent(ORDER_PLACED)
  @Input(OrderPlacedDto)
  @Output('undefined')
  placed(data: OrderPlacedDto): void {
    log.info('order placed received', { orderId: data.orderId });
    // … takes the bikes off the shelf
  }
}`,
          },
        ],
        exchanges: [
          {
            test: 'samples-t15',
            request: `published by another service on shop.order-placed:
{"orderId":"order-bad","bikeId":"bike-000001","quantity":"many"}`,
            requestLang: 'text',
            nest: `the handler took it:
{ orderId: 'order-bad', quantity: 'many', headers: [] }`,
            leyyo: `the handler never ran; the message went to the dead letters:
topic        shop.order-placed.dlq
dlq-error    leyyo.core.ValidationError
dlq-attempts 1`,
            answerLang: 'text',
          },
        ],
        reading:
          'In a hybrid application the global pipes are not applied to the microservice unless it is connected with `inheritAppConfig: true`, so the DTO of `@Payload()` checks nothing and a quantity of "many" reaches the stock. One option fixes it, but nothing tells you it is missing. A leyyo listener has the `@Input` of a route; data that fails it goes to the dead letters at once, since retrying cannot fix it.',
        versions: {
          nest: ['NestJS 12.6.3', '@nestjs/microservices 12.6.3', 'kafkajs 2.2.4', 'Kafka 4.1.0'],
          leyyo: ['@leyyo/broker 2.0.30', '@leyyo/broker-kafka 2.0.13', 'Kafka 4.1.0'],
        },
      },
      {
        id: 'event-correlation',
        title: 'Find the consumer’s log line of a failed checkout',
        situation:
          'Support hands you the `Correlation-Id` of a checkout and asks what the stock consumer did with its event.',
        verdict: 'leyyo',
        nest: [
          {
            file: 'events.controller.ts',
            lang: 'ts',
            code: `@Post('orders')
placed(@Body() input: OrderPlacedDto): void {
  this._client.emit(ORDER_PLACED, { key: input.bikeId, value: input });
}

// shop.handlers.ts
this._logger.log(\`order placed received: \${data.orderId}\`);`,
          },
        ],
        leyyo: [
          {
            file: 'events.controller.ts',
            lang: 'ts',
            code: `@Post('/orders')
@Input(OrderPlacedDto)
@Output('undefined')
async placed(input: OrderPlacedDto): Promise<void> {
  // published in the call of this request, with its correlation id
  await this._producer.placed(input, { key: input.bikeId });
}

// shop.listeners.ts: the listener runs in that call
log.info('order placed received', { orderId: data.orderId });`,
          },
        ],
        exchanges: [
          {
            test: 'samples-t16',
            request: `POST /events/orders
Correlation-Id: corr-a23-…
Content-Type: application/json

{"orderId":"order-000001","bikeId":"bike-000001","quantity":2}`,
            requestLang: 'http',
            nest: `the message carries no headers: []
log: order placed received: order-000001
     (the correlation id appears nowhere in the output)`,
            leyyo: `in the listener: asl.correlationId = "corr-a23-…"
log: {"message":"order placed received", …,
      "correlationId":"corr-a23-…", …}`,
            answerLang: 'text',
          },
        ],
        reading:
          'Nest has no call context of its own to carry the id from the request to the message; the usual answer is the community package nestjs-cls plus code that writes the header, which this sample does not add. In leyyo the producer writes the call’s correlation id into the message, and the listener runs in a call with that id, so its log lines carry it with nothing written by hand.',
        versions: {
          nest: ['NestJS 12.6.3', '@nestjs/microservices 12.6.3', 'kafkajs 2.2.4', 'Kafka 4.1.0'],
          leyyo: ['@leyyo/broker 2.0.30', '@leyyo/broker-kafka 2.0.13', 'Kafka 4.1.0'],
        },
      },
      {
        id: 'event-retries',
        title: 'A repair the planner can never take, with a good one behind it',
        situation:
          'The workshop planner is down for one repair, so its handler throws every time, and the next repair waits behind it on the same partition.',
        verdict: 'weaker',
        nest: [
          {
            file: 'shop.handlers.ts',
            lang: 'ts',
            code: `@EventPattern<Record<string, RepairBookedDto>>(REPAIR_BOOKED)
booked(@Payload() data: RepairBookedDto): void {
  if (data.repairId.startsWith('fail-')) {
    throw new ServiceUnavailableException(\`planner down for \${data.repairId}\`);
  }
  // … plans the repair
}`,
          },
        ],
        leyyo: [
          {
            file: 'shop.listeners.ts',
            lang: 'ts',
            code: `@Listener({ purpose: 'workshop' })
export class WorkshopListener {
  // the retries are leyyo's defaults
  @OnEvent(REPAIR_BOOKED)
  @Input(RepairBookedDto)
  @Output('undefined')
  booked(data: RepairBookedDto): void {
    if (data.repairId.startsWith('fail-')) {
      throw new ServiceUnavailableError({ service: 'planner', repairId: data.repairId });
    }
    // … plans the repair
  }
}`,
          },
        ],
        exchanges: [
          {
            test: 'samples-t17',
            request: `published on shop.repair-booked, same key (same partition):
{"repairId":"fail-000001","bikeId":"bike-000002"}
{"repairId":"repair-000002","bikeId":"bike-000002"}`,
            requestLang: 'text',
            nest: `fail-000001: called 6 times or more (kafkajs retries in the consumer)
then: Crash: KafkaJSNumberOfRetriesExceeded
repair-000002: never handled
dead-letter topic: none`,
            leyyo: `fail-000001: 4 tries (waits of 1 s, 2 s, 4 s), then
  shop.repair-booked.dlq
  dlq-error    leyyo.core.ServiceUnavailableError
  dlq-attempts 4
repair-000002: planned`,
            answerLang: 'text',
          },
        ],
        reading:
          'Reported as "the message is lost"; it is not. Nest hands the error to kafkajs, which retries the message inside the consumer and then crashes the consumer, so the partition stays stuck behind it and the good repair is never planned. A dead-letter topic is the application’s own work. leyyo retries with a growing wait, moves the message to `<topic>.dlq` with the reason in its headers, and goes on with the next one.',
        versions: {
          nest: ['NestJS 12.6.3', '@nestjs/microservices 12.6.3', 'kafkajs 2.2.4', 'Kafka 4.1.0'],
          leyyo: ['@leyyo/broker 2.0.30', '@leyyo/broker-kafka 2.0.13', 'Kafka 4.1.0'],
        },
      },
    ],
  },
  {
    id: 'cron',
    label: 'Cron on several replicas',
    intro:
      'Two replicas of each application run a job every two seconds that writes one row per run into a shared PostgreSQL table; after about ten seconds the rows of each tick are counted.',
    more: { href: '/scheduler/#stores', label: 'One run per time across pods: memory or records' },
    scenarios: [
      {
        id: 'cron-replicas',
        title: 'Count the stock once per tick, not once per pod',
        situation:
          'You scale the shop to two pods for Black Friday, and the nightly stock count starts running twice.',
        verdict: 'leyyo',
        nest: [
          {
            file: 'stock-count.service.ts',
            lang: 'ts',
            code: `@Injectable()
class StockCountService {
  @Cron('*/2 * * * * *')
  async count(): Promise<void> {
    const tick = new Date(Math.floor(Date.now() / 2_000) * 2_000);
    await this._pool.query(
      'INSERT INTO samples_cron_ticks (run, framework, pid, tick) VALUES ($1, $2, $3, $4)',
      [run, 'nest', process.pid, tick],
    );
  }
}`,
          },
        ],
        leyyo: [
          {
            file: 'tick.scheduler.ts',
            lang: 'ts',
            code: `@Scheduler({ pattern: '*/2 * * * * *', description: 'the stock count of the branches' })
export class StockCountScheduler extends BaseScheduler<{ pid: number }> {
  @InjectSql() private accessor _db!: SqlBase;

  override async run(ctx: SchedulerContext): Promise<{ pid: number }> {
    await this._db.execute(
      'INSERT INTO samples_cron_ticks (run, framework, pid, tick) VALUES ($1, $2, $3, $4)',
      [run, 'leyyo', process.pid, ctx.scheduledAt],
    );
    return { pid: process.pid };
  }
}

// a25.main.ts: the store on the same PostgreSQL claims each tick
CronerProvider.create()
  .scheduler({ store: sqlSchedulerStore('main', { shouldCreateTables: true }) })
  .attach();`,
          },
        ],
        exchanges: [
          {
            test: 'samples-t18',
            request: `SELECT framework, tick, count(*)::int AS runs, count(DISTINCT pid)::int AS pids
  FROM samples_cron_ticks WHERE run = $1
 GROUP BY framework, tick ORDER BY tick`,
            requestLang: 'sql',
            nest: `every tick: runs 2, pids 2
(the first tick may find one replica still starting)`,
            leyyo: `every tick: runs 1
(whichever replica claimed it)`,
            answerLang: 'text',
          },
        ],
        reading:
          '`@nestjs/schedule` runs in each process on its own; one run per tick is a lock of your own, or a single scheduler pod. leyyo’s scheduler with a store gives a scheduled time the same run id on every pod, and the pod whose insert of it comes first runs it. Two replicas that created the store’s tables at the same moment could race; `@leyyo/scheduler-sql` 2.0.8 creates them safely side by side. Since 2026-12-02 `@leyyo/scheduler-records` replaces `@leyyo/scheduler-sql`, with the same claim on any entity store; this sample still runs the measured `@leyyo/scheduler-sql` 2.0.7 and is not measured on the records store yet.',
        versions: {
          nest: ['NestJS 12.6.3', '@nestjs/schedule 12.0.4', 'PostgreSQL 16'],
          leyyo: [
            '@leyyo/scheduler 2.0.24',
            '@leyyo/scheduler-sql 2.0.7',
            '@leyyo/scheduler-croner 2.0.6',
            'PostgreSQL 16',
          ],
        },
      },
    ],
  },
  {
    id: 'shutdown',
    label: 'Shutdown',
    intro:
      'A pod gets SIGTERM while a request runs. Nest runs with `enableShutdownHooks()`, as its documentation says; leyyo with nothing added. The client keeps its connection alive after the answer, as a gateway or a load balancer does.',
    more: { href: '/lifecycle/#shutdown', label: 'Shutting down on SIGTERM, in Kubernetes' },
    scenarios: [
      {
        id: 'sigterm-drain',
        title: 'Finish the running report when Kubernetes stops the pod',
        situation:
          'A deploy replaces the pod while a customer waits for a report that takes two seconds.',
        verdict: 'equal',
        nest: [
          {
            file: 'bootstrap.ts',
            lang: 'ts',
            code: `const app = await NestFactory.create(module);
app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
app.enableShutdownHooks();
await app.listen(port, '127.0.0.1');

// slow.controller.ts
@Get()
async report(): Promise<string> {
  await new Promise((resolve) => setTimeout(resolve, 2_000));
  return 'done';
}`,
          },
        ],
        leyyo: [
          {
            file: 'a28.main.ts',
            lang: 'ts',
            code: `// nothing is added for the shutdown
import './index.ts';
import './a28/slow.controller.ts';
import { lifecycle } from '@leyyo/core';

await lifecycle.start();

// slow.controller.ts
@Get()
@NoInput()
@Output('string')
async report(): Promise<string> {
  await new Promise((resolve) => setTimeout(resolve, 2_000));
  return 'done';
}`,
          },
        ],
        exchanges: [
          {
            test: 'samples-t19',
            request: `GET /slow                      (a keep-alive connection)
  300 ms later: SIGTERM
  300 ms later: GET /bikes/bike-000001 on a new connection`,
            requestLang: 'text',
            nest: `GET /slow:   200 done
the late GET: ECONNREFUSED
the process ends by SIGTERM, about 4.7 s after the signal
(the idle connection ends at Node's 5 s keep-alive timeout)`,
            leyyo: `GET /slow:   200 "done"
the late GET: ECONNREFUSED
the kept-alive connection is closed once its answer is sent
exit code 0, about 1.7 s after the signal

@leyyo/server 2.0.36, as the sample first measured it:
  the kept-alive connection held the drain for its 10 s, exit code 1`,
            answerLang: 'text',
          },
        ],
        reading:
          'Reported as "ECONNREFUSED on SIGTERM, hooks off". With `enableShutdownHooks()`, as the documentation says, Nest drains well: the running request completes and new connections are refused. leyyo does the same with nothing added, and since `@leyyo/server` 2.0.39 it closes a kept-alive connection as soon as its answer is sent and exits 0. Up to 2.0.36 that connection held the drain until its time ran out and the process exited 1 (server-370); the first run of the sample measured that. The times differ, but they come from settings such as the keep-alive timeout, not from the design, so this is a tie. What leyyo adds is the order Kubernetes needs, as a design: readiness fails first, then a drain delay lets the endpoints update, then the hooks drain in order, each with its time limit, and a force exit ends a stop that hangs.',
        versions: {
          nest: ['NestJS 12.6.3', '@nestjs/platform-express 12.6.3'],
          leyyo: [
            '@leyyo/core 2.0.105',
            '@leyyo/server 2.0.39',
            '@leyyo/server-node 2.0.11',
            '@leyyo/server 2.0.36 (the first run)',
          ],
        },
      },
    ],
  },
  {
    id: 'interceptors',
    label: 'Interceptors and guards',
    intro:
      'A global audit interceptor, as the documentation’s interceptors chapter writes it with `catchError`, and two guards in front of the staff pages: a bearer token (401) and staff only (403).',
    more: { href: '/handlers/#middleware', label: 'Middleware of your own, in a fixed order' },
    scenarios: [
      {
        id: 'audit-refused',
        title: 'Audit every refused call, the 401s and 403s too',
        situation:
          'Security asks for an audit trail of who tried the staff pages, and the refused tries are exactly the ones they care about.',
        verdict: 'leyyo',
        nest: [
          {
            file: 'audit.interceptor.ts',
            lang: 'ts',
            code: `@Injectable()
export class AuditInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const handler = \`\${context.getClass().name}.\${context.getHandler().name}\`;
    return next.handle().pipe(
      tap(() => this._trail.entries.push({ handler, outcome: 'ok' })),
      catchError((e: unknown) => {
        this._trail.entries.push({ handler, outcome: e instanceof Error ? e.name : 'unknown' });
        return throwError(() => e);
      }),
    );
  }
}

// staff.module.ts
providers: [AuditTrail, { provide: APP_INTERCEPTOR, useClass: AuditInterceptor }],`,
          },
        ],
        leyyo: [
          {
            file: 'audit.ts',
            lang: 'ts',
            code: `const auditOf = (wraps: 'handler' | 'call') => {
  const def = defineInterceptor({ fqn: \`velo.shop.Audit-\${wraps}\`, contexts: ['http'], wraps });
  def.setCallback(async (_ctx, _options, call) => {
    const handler = callHandler.name ?? '?';
    try {
      const result = await call();
      auditTrail.push({ wraps, handler, outcome: 'ok' });
      return result;
    } catch (e) {
      auditTrail.push({ wraps, handler, outcome: BaseError.cast(e).name });
      throw e;
    }
  });
  return def;
};

// a15.main.ts: the default (around the handler) and one around the whole call
pipeline.use(auditOf('handler')).use(auditOf('call'));`,
          },
        ],
        exchanges: [
          {
            test: 'samples-t20',
            request: `GET /staff/orders                              (no token: 401)
GET /staff/reports   Bearer customer-token     (not staff: 403)
GET /staff/orders    Bearer customer-token     (200)
GET /audit`,
            requestLang: 'text',
            nest: `[{"handler":"StaffController.orders","outcome":"ok"}]`,
            leyyo: `[{"wraps":"call","handler":"StaffController.orders","outcome":"UnauthorizedError"},
 {"wraps":"call","handler":"StaffController.reports","outcome":"ForbiddenError"},
 {"wraps":"handler","handler":"StaffController.orders","outcome":"ok"},
 {"wraps":"call","handler":"StaffController.orders","outcome":"ok"}]`,
            answerLang: 'text',
          },
        ],
        reading:
          'Nest runs guards before interceptors, so a global interceptor never sees a 401 or a 403. leyyo’s default interceptor wraps the handler and sees exactly what Nest’s sees; the difference is that leyyo has a place for the other need: an interceptor with `wraps: "call"` wraps the request checks too, so it sees their refusals. `wraps` is a choice because both are right for someone: timing a handler should not count refused calls, an audit must.',
        versions: {
          nest: ['NestJS 12.6.3'],
          leyyo: ['@leyyo/core 2.0.103', '@leyyo/server 2.0.36', '@leyyo/security 2.0.19'],
        },
      },
    ],
  },
  {
    id: 'events',
    label: 'In-process events (CQRS)',
    intro:
      'A booked repair is published in process to two handlers, and one of them always throws: on the event bus of `@nestjs/cqrs`, and on leyyo’s local events.',
    more: { href: '/local-events/#failures', label: 'A listener that fails' },
    scenarios: [
      {
        id: 'handler-throws',
        title: 'One listener fails; the board still gets the repair',
        situation:
          'The mail server is down, so the handler that mails the customer throws, while the one that updates the workshop board should still run.',
        verdict: 'equal',
        nest: [
          {
            file: 'repair.handlers.ts',
            lang: 'ts',
            code: `@EventsHandler(RepairBookedEvent)
export class BoardHandler implements IEventHandler<RepairBookedEvent> {
  handle(event: RepairBookedEvent): void {
    this._board.repairs.push(event.repairId);
  }
}

@EventsHandler(RepairBookedEvent)
export class MailHandler implements IEventHandler<RepairBookedEvent> {
  handle(event: RepairBookedEvent): void {
    throw new ServiceUnavailableException(\`mail server down for \${event.repairId}\`);
  }
}`,
          },
        ],
        leyyo: [
          {
            file: 'repair-handlers.ts',
            lang: 'ts',
            code: `@Injectable()
export class WorkshopBoard {
  readonly repairs: string[] = [];

  @OnLocalEvent(REPAIR_BOOKED)
  add(event: RepairBooked): void {
    this.repairs.push(event.repairId);
  }
}

@Injectable()
export class RepairMailer {
  @OnLocalEvent(REPAIR_BOOKED)
  send(event: RepairBooked): void {
    throw new ServiceUnavailableError({ service: 'mail', repairId: event.repairId });
  }
}`,
          },
        ],
        exchanges: [
          {
            test: 'samples-t21',
            request: `POST /repairs {"repairId":"repair-000001","bikeId":"bike-000002"}
POST /repairs {"repairId":"repair-000002","bikeId":"bike-000002"}
GET /repairs/board`,
            requestLang: 'text',
            nest: `201, 201
board: ["repair-000001","repair-000002"]
log: "MailHandler" has thrown an unhandled exception
the process keeps running`,
            leyyo: `201, 201
board: ["repair-000001","repair-000002"]
log: "message":"a local event listener failed", … ServiceUnavailableError
the process keeps running`,
            answerLang: 'text',
          },
        ],
        reading:
          'The complaint is that a failing event handler brings the process down. It does not on `@nestjs/cqrs` 12: the event bus catches the error, logs it, and the other handler runs. Both behave alike here.',
        versions: {
          nest: ['NestJS 12.6.3', '@nestjs/cqrs 12.1.3'],
          leyyo: ['@leyyo/app-events 2.0.5'],
        },
      },
    ],
  },
  {
    id: 'lazy',
    label: 'Lazy loading',
    intro:
      'One shop with five areas (rentals, billing, reports, notifications, admin), each pulling in a package of its own (luxon, stripe, pdfkit, nodemailer, exceljs), and a second one with twenty areas and four jobs called over a simulated week. Built output, `NODE_ENV=production`, 20 fresh processes per row; modules counted with `module.registerHooks`, heap after a full collection; median with the lowest and highest run in brackets. Lazy is compared with lazy and eager with eager, and a gap whose ranges overlap is equal. Measured on 2026-12-02, twice: once while other builds and tests ran on the machine, and the timings again without them (still under a load of 3 to 6.5 from other processes). The times shown are the quiet run’s; modules, heap and RSS were measured once. In the first run every timing was equal.',
    more: { href: '/lazy-loading/#unit', label: 'Units loaded on first use' },
    scenarios: [
      {
        id: 'lazy-areas',
        title: 'Start without the areas nobody has asked for yet',
        situation:
          'The reports area pulls in a PDF library that nobody needs until the end of the month, yet every pod pays for it at every start.',
        verdict: 'equal',
        nest: [
          {
            file: 'reports.controller.ts',
            lang: 'ts',
            code: `// LazyModuleLoader: the controller must stay in AppModule,
// since a lazily loaded module can not register one
@Controller('reports')
export class ReportsController {
  constructor(private readonly lazyModuleLoader: LazyModuleLoader) {}

  @Get()
  async monthly(): Promise<string> {
    const { ReportsModule } = await import('./reports.module.js');
    const moduleRef = await this.lazyModuleLoader.load(() => ReportsModule);
    const { ReportsService } = await import('../areas/reports.service.js');
    return moduleRef.get(ReportsService).monthly('2026-11');
  }
}`,
          },
        ],
        leyyo: [
          {
            file: 'reports.controller.ts',
            lang: 'ts',
            code: `// @Lazy(): leyyo extract records the routes; the file, its service and
// PDFKit are imported by the first request
@Controller({ path: '/reports' })
@Fqn(FQN)
@Lazy()
@Public()
export class ReportsController {
  private readonly _reports = inject(ReportsService);

  @Get()
  @NoInput()
  @Output('string')
  monthly(): Promise<string> {
    return this._reports.monthly('2026-11');
  }
}`,
          },
        ],
        exchanges: [
          {
            label: 'median (min–max) of 20 fresh processes; times of the quiet run',
            test: 'nvl-9',
            request: `start, then GET /ping (the first 200), then GET /reports (loads the area)`,
            requestLang: 'text',
            nest: `eager modules (as documented):
  modules at start 1,791, area packages loaded: all five
  first 200: 334 ms (304–363), heap 34.8 MB, RSS 163 MB
  first /reports: 5.9 ms (4.5–12.2)

LazyModuleLoader:
  modules at start 849, area packages loaded: none
  first 200: 195 ms (180–217), heap 18.6 MB, RSS 120 MB
  first /reports: 27.9 ms (24.7–30.8), heap after 22.6 MB`,
            leyyo: `eager controllers:
  modules at start 1,125, area packages loaded: all five
  first 200: 282 ms (260–303), heap 32.5 MB, RSS 163 MB
  first /reports: 5.1 ms (4.5–6.1)

@Lazy() controllers:
  modules at start 137, area packages loaded: none
  first 200: 136 ms (124–146), heap 15.8 MB, RSS 118 MB
  first /reports: 32.3 ms (28.1–34.4), heap after 19.9 MB`,
            answerLang: 'text',
          },
        ],
        reading:
          'Lazy against lazy, NestJS’s `LazyModuleLoader` keeps the five area packages out of the start just as leyyo’s `@Lazy()` does. On the quieter machine leyyo answers its first request sooner beyond the spread: 136 against 195 ms lazy (30%), 282 against 334 ms eager (16%; the two ranges miss each other by 1 ms), and so a process whose first request is a report (170 against 225 ms, 24%). In the first run, with other builds on the machine, the same starts were equal: a slow run on either side made the ranges overlap. The first report is equal in both runs, and its median is lower on NestJS (27.9 against 32.3 ms). RSS is equal too. leyyo is lower beyond the spread in modules at start (137 against 849, 84% fewer; eager 1,125 against 1,791, 37% fewer) and heap at start (15.8 against 18.6 MB, 15% less; eager 7% less). That gap is the framework under the areas, Express and its dependencies, not the lazy loading: the first report adds the same 53 modules and about 4 MB on both. The lazy part is one `@Lazy()` per controller on leyyo, against a module per area and a four-line load per handler on NestJS; in total lines leyyo is still longer (95 against 85 lazy, 90 against 60 eager), and it needs `leyyo extract` in its build. Bundled into one file with esbuild every timing is equal in both runs (186 against 200 ms eager, 159 against 166 ms lazy, at the median of the quiet run), so the lead at start does not carry over to a bundle, and leyyo needs `keepNames`. The plain leyyo rows of the quiet run loaded `@leyyo/core` 2.0.141, the first run and the bundles 2.0.140. Not measured: an idle machine, other bundlers and code splitting, serverless platforms, CommonJS, other machines, throughput.',
        versions: {
          nest: ['NestJS 12.6.3', '@nestjs/platform-express 12.6.3', 'Node.js 26.12.1'],
          leyyo: [
            '@leyyo/core 2.0.140 (2.0.141 in the quiet run)',
            '@leyyo/server 2.0.56',
            '@leyyo/server-node 2.0.19',
            'Node.js 26.12.1',
          ],
        },
      },
      {
        id: 'lazy-week',
        title: 'A week of a service: where lazy loading pays, and where it does not',
        situation:
          'Twenty areas are called at their own pace, three every minute, a few hourly or daily, the admin export once a week, eight never, and four jobs run every 10 minutes, hourly, daily and weekly.',
        verdict: 'equal',
        nest: [
          {
            file: 'weekly-export.job.ts',
            lang: 'ts',
            code: `// @Cron of @nestjs/schedule, the module of the area loaded on the run
@Cron('0 3 * * 1', { name: 'weekly-export', waitForCompletion: true })
async export(): Promise<void> {
  const { AdminModule } = await import('../lazy/admin.module.js');
  const moduleRef = await this.lazyModuleLoader.load(() => AdminModule);
  const { AdminService } = await import('../areas/admin.service.js');
  await moduleRef.get(AdminService).bikes();
}`,
          },
        ],
        leyyo: [
          {
            file: 'weekly-export.scheduler.ts',
            lang: 'ts',
            code: `// @Lazy(): timed from the record leyyo extract wrote; the file, its
// service and ExcelJS are imported by the first run
@Fqn(FQN)
@Lazy()
@Scheduler({ pattern: '0 3 * * 1', description: 'the export of the bikes' })
export class WeeklyExportScheduler extends BaseScheduler<{ result: string }> {
  override async run(): Promise<{ result: string }> {
    return { result: await container.get(AdminService).bikes() };
  }
}`,
          },
        ],
        exchanges: [
          {
            label: 'all twenty areas called one by one; times of the quiet run',
            test: 'nvl-68',
            request: `start, then the first call of each area, 1 to 20`,
            requestLang: 'text',
            nest: `eager: start 452 ms (416–496);
  2,579 modules, 48.6 MB at step 20;
  start plus the 20 first calls 496 ms (456–538)
LazyModuleLoader: start 198 ms (186–215);
  2,599 modules, 49.0 MB at step 20;
  start plus the 20 first calls 498 ms (465–533)`,
            leyyo: `eager: start 385 ms (355–400);
  1,913 modules, 47.1 MB at step 20;
  start plus the 20 first calls 455 ms (427–476)
@Lazy(): start 136 ms (124–150);
  1,914 modules, 47.6 MB at step 20;
  start plus the 20 first calls 488 ms (453–523)`,
            answerLang: 'text',
          },
          {
            label: 'a simulated week, eight areas never called',
            test: 'nvl-68',
            request: `per minute: 3 areas; hourly: 4; daily: 4; weekly: 1; never: 8
(a compressed clock; modules and heap after a collection)`,
            requestLang: 'text',
            nest: `eager:            2,579 modules, 49.5 MB after a week
LazyModuleLoader: 2,173 modules, 43.5 MB after a week
the weekly call (busy run): eager 13.8 ms (11.6–34.4),
  lazy 268.0 ms (101.9–573.8)`,
            leyyo: `eager:   1,913 modules, 47.2 MB after a week
@Lazy(): 1,488 modules, 42.3 MB after a week
the weekly call (busy run): eager 14.0 ms (12.1–42.7),
  lazy 282.2 ms (117.8–611.1)`,
            answerLang: 'text',
          },
          {
            label: 'a week of four jobs; times of the quiet run',
            test: 'nvl-68',
            request: `jobs at */10, hourly, daily and weekly, each running a service with its package`,
            requestLang: 'text',
            nest: `@Cron, service imported:
  start 334 ms (319–360), 1,811 modules
@Cron + LazyModuleLoader:
  start 206 ms (190–222), 871 modules;
  first weekly run 86.2 ms (79.8–101.3);
  1,817 modules after the week`,
            leyyo: `job imports its service:
  start 287 ms (270–340), 1,164 modules
@Lazy() jobs:
  start 148 ms (138–153), 179 modules;
  first weekly run 95.3 ms (87.7–101.0);
  1,167 modules after the week`,
            answerLang: 'text',
          },
        ],
        reading:
          'Lazy loading pays for code a process never or seldom calls, the same on both sides; once every area is called, the lazy rows hold what the eager ones hold. On the quieter machine the start is lower on leyyo beyond the spread on every pair but the eager jobs: 15% on the eager areas, 31% on the lazy ones, 28% on the lazy jobs; in the first run, with other builds on the machine, every timing was equal. The twenty first calls go the other way: on the eager rows their sum is lower on NestJS beyond the spread (42.4 against 71.5 ms), and on the lazy rows it is equal with NestJS’s median lower (299 against 356 ms). Start plus the twenty first calls is equal, eager and lazy. The weekly call is equal (268 against 282 ms, first run), and so are the first runs of the lazy jobs, with NestJS’s median lower by 6 to 18%. leyyo is lower beyond the spread in modules and heap: 84% fewer modules and 16% less heap at start on the lazy pair, 26% and 7% on the eager one, closing to 26% and 3% once all twenty areas are loaded; on the jobs 79% and 16% lazy, 36% and 8% eager. RSS is equal almost everywhere. NestJS is ahead beyond the spread in four places: the sum of the twenty first calls on the eager rows (42.4 against 71.5 ms), the first run of the reminders job with `scheduler.lazy` (13.9 against 16.1 ms), the first run of the synchronous payouts job on the eager rows (0.0 against 2.1 ms, since a leyyo run writes its run records) and the RSS after a day of the areas on the row of leyyo’s units (161 against 181 MB, first run). Neither side unloads loaded code on the main thread. A worker per heavy call (`@Isolated()` on leyyo, a `worker_threads` worker written by hand or Piscina on NestJS) gives the main thread its heap and module cache back on both sides, and the RSS of the process comes back on both too, though not at once: 10 to 30 s after the last call on Linux (glibc and musl, in Docker under a 512 MB and a 1 GB limit) and about 60 s on macOS, once the process is idle, through V8’s memory reducer (an earlier reading, one second after the call, said it does not come back); the difference there is the code, 13 lines for an isolated job against 35 and 19. The jobs are driven by the measure: the NestJS rows load `@nestjs/schedule` with its timer library at start, the leyyo rows no timer library. Not measured: an idle machine, real time, several pods, bundled output of this application, serverless platforms, the peak of several calls in workers at once, a pod that is never idle.',
        versions: {
          nest: ['NestJS 12.6.3', '@nestjs/schedule 12.0.4', 'Piscina 5.3.2', 'Node.js 26.12.1'],
          leyyo: [
            '@leyyo/core 2.0.140 (2.0.141 in the quiet run)',
            '@leyyo/server 2.0.56',
            '@leyyo/scheduler 2.0.42',
            'Node.js 26.12.1',
          ],
        },
      },
    ],
  },
  {
    id: 'graphql',
    label: 'GraphQL',
    intro:
      'The shop lists 50 orders over GraphQL, each with its customer and a note only the staff may read; one query asks for a missing order and one for a report whose warehouse service is down. Nest on `@nestjs/graphql` 14 with Apollo 5, code first; leyyo on `@leyyo/graphql`.',
    more: { href: '/graphql/#batch', label: 'Batch fields instead of DataLoader' },
    scenarios: [
      {
        id: 'n-plus-one',
        title: 'Load 50 customers with one read, not 50',
        situation:
          'The order list page is slow, and the database log shows one customer query per order: the N+1 every GraphQL server starts with.',
        verdict: 'leyyo',
        nest: [
          {
            file: 'customer.resolver.ts',
            lang: 'ts',
            code: `@Resolver(() => Order)
export class CustomerFieldResolver {
  constructor(private readonly _store: OrderStore) {}

  @ResolveField(() => Customer)
  customer(@Parent() order: BookOrder): CustomerRecord | undefined {
    return this._store.readCustomer(order.customerId); // once per order
  }
}`,
          },
          {
            file: 'customer.loader.ts',
            lang: 'ts',
            code: `// The DataLoader recipe: one loader per request, so no cache is shared between callers
export interface Loaders {
  readonly customer: DataLoader<string, CustomerRecord | undefined>;
}

export function createLoaders(store: OrderStore): Loaders {
  return {
    customer: new DataLoader((ids) => Promise.resolve(store.readCustomers(ids))),
  };
}`,
          },
          {
            file: 'loaded-customer.resolver.ts',
            lang: 'ts',
            code: `@ResolveField(() => Customer)
customer(
  @Parent() order: BookOrder,
  @Context('loaders') loaders: Loaders,
): Promise<CustomerRecord | undefined> {
  return loaders.customer.load(order.customerId);
}`,
          },
          {
            file: 'app.module.ts',
            lang: 'ts',
            code: `// The context factory makes the loaders of every request
GraphQLModule.forRootAsync<ApolloDriverConfig>({
  driver: ApolloDriver,
  imports: [StoreModule],
  inject: [OrderStore],
  useFactory: (store: OrderStore) => ({
    autoSchemaFile: true,
    context: ({ req }) => ({ req, loaders: createLoaders(store) }),
  }),
}),`,
          },
        ],
        leyyo: [
          {
            file: 'order.resolver.ts',
            lang: 'ts',
            code: `// Called once for all the orders of the answer; returns their customers in the same order
@GraphqlField({ isBatch: true })
@Public()
@NoInput()
@Output('velo.shop.Customer[]')
customer(_input: undefined, ctx: HandlerContext): (CustomerRecord | undefined)[] {
  const orders = graphqlEngine.parentsOf(ctx) as BookOrder[];
  return this._store.readCustomers(orders.map((o) => o.customerId));
}`,
          },
        ],
        exchanges: [
          {
            label: 'as documented',
            test: 'nvl-t1',
            request: `query { orders { id customer { givenName familyName } } }   (50 orders)`,
            requestLang: 'text',
            nest: `same data
resolver calls: 50, reads: 1 order list + 50 customers`,
            leyyo: `same data
batch field calls: 1, reads: 1 order list + 1 customers`,
            answerLang: 'text',
          },
          {
            label: 'Nest with the DataLoader recipe',
            test: 'nvl-t2',
            request: `the same query`,
            requestLang: 'text',
            nest: `resolver calls: 50, reads: 1 + 1`,
            leyyo: `(no recipe needed; as above: 1 call, 1 + 1 reads)`,
            answerLang: 'text',
          },
        ],
        reading:
          'Nest gets to 1 + 1 with the DataLoader its documentation recommends: about 20 lines over three files, a loader created per request in the context factory (one shared across requests would leak one caller’s cache to the next). leyyo’s batch field is one method of about four lines: the engine hands it every parent of the answer at once, so there is no loader to create, cache or wire. The parents are the answers as their DTO shapes them, so the field the batch reads (`customerId`) is declared on the order; a field it does not declare is one developer error that names it.',
        versions: {
          nest: [
            '@nestjs/graphql 14.2.2',
            '@nestjs/apollo 14.2.2',
            '@apollo/server 5.5.2',
            'dataloader',
          ],
          leyyo: ['@leyyo/graphql 2.0.30', '@leyyo/graphql-http 2.0.16'],
        },
      },
      {
        id: 'field-guard',
        title: 'Keep a staff-only note from customers',
        situation:
          'Every order carries a margin note for the staff. The orders query is public, so the note must be guarded on the field itself.',
        verdict: 'weaker',
        nest: [
          {
            file: 'orders.resolver.ts',
            lang: 'ts',
            code: `@ResolveField(() => String, { nullable: true })
@UseGuards(StaffGuard) // the roles guard of the GraphQL chapter
internalNote(@Parent() order: BookOrder): string {
  return order.internalNote;
}`,
          },
        ],
        leyyo: [
          {
            file: 'order.dto.ts',
            lang: 'ts',
            code: `@Fqn(FQN.of('Order'))
export class OrderDto {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') customerId!: string;
  @Field('leyyo.core.Integer') totalCents!: number;
  @CanView({ role: ['staff'] }) // others read null, wherever the order is answered
  @Field('leyyo.core.PlainText | undefined')
  internalNote?: string;
}`,
          },
        ],
        exchanges: [
          {
            label: 'the default setup',
            test: 'nvl-t3',
            request: `query { orders { id internalNote } }        (a customer's token, or none)
query { signedOrders { id internalNote } }  (leyyo: an operation that signs the caller in)`,
            requestLang: 'text',
            nest: `orders: every note, to anyone (the field guard never ran)`,
            leyyo: `orders: the staff reads the notes; a customer, no token or a bad
token reads internalNote null, with no error
signedOrders: the same, and no token is a 401`,
            answerLang: 'text',
          },
          {
            label: "Nest with fieldResolverEnhancers: ['guards']",
            test: 'nvl-t4',
            request: `query { orders { id internalNote } }`,
            requestLang: 'text',
            nest: `a customer: 50 FORBIDDEN errors, one per order, notes null
the staff: the notes`,
            leyyo: `(no switch; as above)`,
            answerLang: 'text',
          },
        ],
        reading:
          "On Nest’s default the guard on a field resolver does not run at all, so every caller reads the note and nothing warns; it runs once `fieldResolverEnhancers: ['guards']` is set, and then a customer gets one FORBIDDEN error per order. leyyo puts the rule on the DTO field, so it holds in every answer that carries an order, GraphQL or HTTP, and a caller without the role reads `null` instead of an error. A public root still reads the caller when a credential comes with the call (`ReadCaller` of `@leyyo/security` 2.0.20), so the staff reads the note there too, and a caller with no token or a bad one gets `null`, never a 401. With that one option both sides give the note to the staff alone; Nest adds one error per order to the answer.",
        versions: {
          nest: ['@nestjs/graphql 14.2.2', '@nestjs/apollo 14.2.2', '@apollo/server 5.5.2'],
          leyyo: ['@leyyo/graphql 2.0.30', '@leyyo/graphql-http 2.0.16', '@leyyo/security 2.0.20'],
        },
      },
      {
        id: 'expected-errors',
        title: 'Tell a missing order from an outage',
        situation:
          'A customer opens an order that does not exist, and a few seconds later the warehouse service goes down: one is the caller’s mistake, the other is your night.',
        verdict: 'leyyo',
        nest: [
          {
            file: 'orders.resolver.ts',
            lang: 'ts',
            code: `@Query(() => Order)
order(@Args('id') id: string): BookOrder {
  const order = this._store.findOrder(id);
  if (order === undefined) throw new NotFoundException(\`Order \${id} not found\`);
  return order;
}

@Query(() => String)
stockReport(): string {
  throw new ServiceUnavailableException('warehouse down');
}`,
          },
        ],
        leyyo: [
          {
            file: 'order.resolver.ts',
            lang: 'ts',
            code: `@GraphqlQuery()
@Public()
@Input(OrderIdDto)
@Output(OrderDto)
order(input: OrderIdDto): BookOrder {
  const order = this._store.findOrder(input.id);
  if (order === undefined) throw new NotFoundError({ entity: 'order', id: input.id });
  return order;
}

@GraphqlQuery()
@Public()
@NoInput()
@Output('leyyo.core.PlainText')
stockReport(): string {
  throw new ServiceUnavailableError({ service: 'warehouse' });
}`,
          },
        ],
        exchanges: [
          {
            test: 'nvl-t5',
            request: `query { order(id: "missing") { id } }
query { stockReport }`,
            requestLang: 'text',
            nest: `both: extensions.code INTERNAL_SERVER_ERROR
the log: nothing, for either`,
            leyyo: `order: NotFoundError, status 404
stockReport: "Internal error", status 503
the log:
{"level":"debug","message":"handler refused the call","fields":{"target":"OrderResolver.order","status":404}}
{"level":"error","message":"handler failed","fields":{"target":"OrderResolver.stockReport","status":503}}`,
            answerLang: 'text',
          },
        ],
        reading:
          'The complaint is that expected errors are logged as errors. On `@nestjs/graphql` 14 it is the other way round for these two: `NotFoundException` and `ServiceUnavailableException` are exceptions NestJS does not log, and both answer INTERNAL_SERVER_ERROR, so a client cannot tell a missing order from a server error. An outage thrown as an error of its own, as the client of a service that is down throws it, is logged at `error` with its stack, so the alert is there on both sides; what stays leyyo’s is the answer. leyyo keeps the class and the status of each error: the 404 is a debug line, the 503 an error line, and the client reads the error by its name.',
        versions: {
          nest: ['@nestjs/graphql 14.2.2', '@nestjs/apollo 14.2.2', '@apollo/server 5.5.2'],
          leyyo: ['@leyyo/graphql 2.0.28', '@leyyo/graphql-http 2.0.16'],
        },
      },
    ],
  },
];
