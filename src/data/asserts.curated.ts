/**
 * The asserts page (`/asserts/`): `@leyyo/rule-assert` of leyyo/rule-mono, the chained asserts for
 * values that no DTO covers. The examples run one process each
 * (`npm run examples:generate asserts`, `isolate`, since `assert.onError` is set once per process),
 * and their outputs go into `asserts.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

/** Prints what a failed step threw: the error and each problem with its path (hidden on the page). */
const PROBLEMS = `const problemsOf = (e: unknown) => ({ // hide
  error: (e as Error).name, // hide
  status: (e as { params?: { $status?: number } }).params?.$status, // hide
  problems: ((e as { leaves?: readonly { name: string; params?: { path?: string } }[] }).leaves ?? []).map((p) => \`\${p.params?.path ?? '$'}: \${p.name}\`), // hide
}); // hide`;

export const ASSERTS_SECTIONS: readonly PiiSink[] = [
  {
    id: 'chain',
    principles: ['single-source', 'fail-fast'],
    level: 'build',
    label: 'A chain for a value no DTO covers',
    summary:
      "A route’s input is checked by its DTO. But a service also takes values that never were an input: a line of an imported file, a setting read at start, an argument of a function another team calls, a message of a queue. `assert(value, name)` of `@leyyo/rule-assert` checks such a value with a chain of steps, and a failed step throws the same `ValidationError` (422) as DTO validation, with one `TypeMismatchError` or `RuleViolationError` per problem at its path. So the messages, the texts of the translations and the shape a client sees are the same whether a DTO or an assert refused the value.\n\n**Type steps narrow.** `text()`, `integer()`, `number()`, `boolean()`, `bigint()`, `date()`, `array(item?)`, `object()`, `function()` and `class()` check what the value is, and the type of `.value` follows: after `.integer()` it is a `number`. Nothing is converted: `'12'` is not an `integer`.\n\n**Rule steps check.** There is one step per validator of `@leyyo/rule-validator` and `@leyyo/rule-format`, named like the validator without `Is`, in camelCase, with the same options: `minLength(3)`, `between({ min, max })`, `positive()`, `uuid()`, `email()`, `iban()`, `hexColor()`, `semVer()`, and the name formats `kafkaTopic()`, `consumerGroup()`, `redisKey()`, `metricName()`, `fqn()` and `dotParts()`. `rule(decorator)` runs any validator with its scope, the application’s own too: `rule(MinLength.items(3))`.\n\n**Each step checks at once** and the first failure ends the chain, so a later step never runs on a value an earlier one refused. The name given to `assert` is where the problem is reported (`$.limit`).",
    examples: [
      {
        id: 'asserts-chain',
        title: 'A page size from a file line, checked like a DTO field',
        intro:
          'The nightly import of Velo reads its options from the first line of the file, and a `limit` of `"500"` once reached the database as a text. The three lines below check the options where they are read; the failures are the errors a DTO would give, at the same kind of path.',
        kind: 'run',
        logs: false,
        code: `import { assert } from '@leyyo/rule-assert';
${PROBLEMS}

const options = { limit: 50, contact: 'ops@velo.example', topic: 'fleet.bike-imported' };

// .value is a number after integer(), a string after text()
const limit = assert(options.limit, 'limit').integer().between({ min: 1, max: 100 }).value;
const contact = assert(options.contact, 'contact').text().email().value;
const topic = assert(options.topic, 'topic').text().kafkaTopic().value;
out('read', { limit, contact, topic });

try {
  assert('500', 'limit').integer(); // a text is not an integer; nothing is converted
} catch (e) {
  out('a text', problemsOf(e));
}

try {
  assert(500, 'limit').integer().between({ min: 1, max: 100 });
} catch (e) {
  out('out of range', problemsOf(e));
}`,
      },
    ],
    nest: 'Nothing for a value outside a DTO: `class-validator`’s functions (`isEmail(value)`) answer a boolean and the caller writes the `throw` and its message, so the error of a hand check never looks like the one of the validation pipe.',
  },
  {
    id: 'types',
    principles: ['single-source'],
    level: 'build',
    label: 'A whole type, by its name',
    summary:
      "`type(expression)` takes every type expression `@Field` takes: a built-in, a literal or an enum by its FQN or its unique short name, a DTO by its FQN or its class, and generics (`List<velo.shop.OrderLine>`, `Record<leyyo.core.PlainText, leyyo.core.Integer>`). Nothing is imported for it; the module that defines the type must be loaded.\n\n**A DTO runs the whole input pipeline.** A type that holds a DTO goes through what a route’s input goes through: pipes, the casts of JSON values, validators, `@ValidateIf`, groups (`type(OrderDto, { groups: ['create'] })`, `AssertTypeOptions`) and nested DTOs. Every problem is reported below the name (`$.order.lines[0].qty`), all of them at once as for a route, and `.value` is the instance of the class. So a message of a queue or a row of a file is checked by the same class as the route that takes the same thing, without a second list of rules.\n\n**Any other type is checked as it is.** A literal, an enum or a built-in is not converted.\n\n**A type of a unit that is not loaded yet** fails with the developer error `leyyo.rule.assert.unit-not-loaded`, which names the unit; `await catalog.resolve(fqn)` loads it first.",
    examples: [
      {
        id: 'asserts-types',
        title: 'A queue message checked by the DTO of the route',
        intro:
          'Orders reach Velo’s shop through a route and, from the partner’s system, through a queue. The route was checked and the queue was not, until a message with a quantity of zero made an invoice of nothing. The consumer now names the same DTO; the two problems of the bad message come back together, each at its path.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field, Fqn } from '@leyyo/core';
import { assert } from '@leyyo/rule-assert';
import { IsPositive, MinLength } from '@leyyo/rule-validator';
${PROBLEMS}

const FQN = defineNamespace('velo.shop');

@Fqn(FQN.of('OrderLine'))
class OrderLineDto {
  @Field('leyyo.core.PlainText')
  @MinLength(3)
  sku!: string;

  @Field('leyyo.core.Integer')
  @IsPositive()
  qty!: number;
}

@Fqn(FQN.of('Order'))
class OrderDto {
  @Field('leyyo.core.PlainText')
  customerId!: string;

  @Field('List<velo.shop.OrderLine>')
  lines!: OrderLineDto[];
}

// what the queue handed over: plain JSON
const message: unknown = { customerId: 'c-17', lines: [{ sku: 'helmet-m', qty: 2 }] };

const order = assert(message, 'order').type<OrderDto>(OrderDto).value;
out('an instance', order instanceof OrderDto);
out('first line', order.lines[0]);

try {
  assert({ customerId: 'c-17', lines: [{ sku: 'h', qty: 0 }] }, 'order').type<OrderDto>('velo.shop.Order');
} catch (e) {
  out('refused', problemsOf(e));
}`,
      },
    ],
    nest: '`plainToInstance` and `validate` of `class-transformer` and `class-validator` called by hand in the consumer, with the pipe’s options (`whitelist`, `transform`, groups) repeated there, and an own mapping of the `ValidationError[]` to an answer.',
  },
  {
    id: 'collections',
    level: 'build',
    label: 'Optional values, items and alternatives',
    summary:
      'Three steps shape a chain instead of checking a value.\n\n**`optional()`** lets `undefined` pass and skips every step after it, so one chain reads "absent, or a valid port". A `null` is not `undefined`; it goes on to the next step.\n\n**`each(steps)`** checks every item of an array or a set and every value of a map, each at its own path (`$.tags[1]`). The callback gets a chain for the item, so everything a chain can do is there, `each` and `oneOf` included.\n\n**`oneOf(...branches)`** passes when one branch passes, for an id that is a number in the old system and a UUID in the new one. When none passes, the value is refused with the problem of every branch, each at the value’s path.',
    examples: [
      {
        id: 'asserts-collections',
        title: 'A port that may be absent, tags checked one by one, an id of two shapes',
        intro:
          'The station service of Velo takes its settings from a file an operator edits. A missing port is fine, a list of tags is checked per tag so the operator hears which one is wrong, and a station id is still a number at the old depots.',
        kind: 'run',
        logs: false,
        code: `import { assert } from '@leyyo/rule-assert';
${PROBLEMS}

const settings: { port?: number; tags: string[]; stationId: number | string } = {
  tags: ['kadikoy', 'x'],
  stationId: 4012,
};

// absent, or a valid port
out('port', assert(settings.port, 'port').optional().integer().port().value ?? 'absent');

try {
  assert(settings.tags, 'tags')
    .array()
    .each((i) => i.text().minLength(2));
} catch (e) {
  out('one tag', problemsOf(e)); // the path names the item
}

// a number at the old depots, a UUID at the new ones
const idOf = (value: unknown) =>
  assert(value, 'stationId').oneOf(
    (i) => i.integer().positive(),
    (i) => i.text().uuid(),
  ).value;
out('old id', idOf(settings.stationId));
out('new id', idOf('0190b5a4-3c1e-7b6f-9d2a-5f4e3c2b1a09'));

try {
  idOf('depot-4');
} catch (e) {
  out('neither', problemsOf(e));
}`,
      },
    ],
    nest: '`@IsOptional()` and `{ each: true }` exist only as decorators on a DTO; outside one, a loop and an `if` per case.',
  },
  {
    id: 'modes',
    principles: ['fail-fast'],
    level: 'scale',
    label: 'A caller’s mistake, a developer’s mistake, or only a question',
    summary:
      'The same chain answers three different questions; the call that starts it says which (`AssertMode`).\n\n**`assert(value, name?)`** is for a value that came from outside: a failed step throws the `ValidationError`, a 422 the caller can read and fix.\n\n**`assert.dev(key, value, name?)`** is for a value only a developer can get wrong: an option of a function, a setting of a module, an argument one package gives another. A failed step throws a `DeveloperError` with the given key (`sales.import.invalid-batch-size`) and leyyo’s error as its cause, so it is a 500 in the logs with the reason attached, never a 422 that would tell a client to fix what it did not send. The key comes first and is a non-empty text.\n\n**`assert.check(value, name?)`** throws nothing: `.ok` answers whether every step passed. It is for a branch, not for a refusal: "is this a UUID, or should I look it up by its code?".',
    examples: [
      {
        id: 'asserts-modes',
        title: 'One rule, three callers',
        intro:
          'Velo’s importer takes a batch size from the request, from its own module’s options and, in one place, only wants to know which kind of id it holds. The rule is one chain; who is told what differs.',
        kind: 'run',
        logs: false,
        code: `import { assert } from '@leyyo/rule-assert';

const batch = (chain: ReturnType<typeof assert>) => chain.integer().between({ min: 1, max: 500 });

// from a request: the caller is told, as a 422
try {
  batch(assert(5000, 'batchSize'));
} catch (e) {
  out('caller', { error: (e as Error).name, status: (e as { params?: { $status?: number } }).params?.$status });
}

// from the module's own options: a developer is told, with the reason as the cause
try {
  batch(assert.dev('velo.import.invalid-batch-size', 5000, 'batchSize'));
} catch (e) {
  const error = e as Error & { code?: string; $causes?: readonly Error[] };
  out('developer', { error: error.name, key: error.code, message: error.message, cause: error.$causes?.[0]?.name });
}

// only a question: nothing is thrown
out('is a uuid', assert.check('b-17').text().uuid().ok);
out('is a code', assert.check('b-17').text().minLength(3).ok);`,
      },
    ],
    nest: 'No such split: `BadRequestException` for the first, a bare `Error` or `assert` of Node.js for the second, and `isUUID(value)` of another library for the third, three ways to write one rule.',
  },
  {
    id: 'own-errors',
    level: 'extend',
    label: 'An error of your own for a failed assert',
    summary:
      'An application that answers failed checks with an error class of its own sets a handler once, at start: `assert.onError((error, failure) => { throw new OrderInputError({ field: failure.name }); })` (`AssertErrorHandler`).\n\n**What the handler gets.** Leyyo’s error, and what failed as an `AssertFailure`: the `name` given to `assert`, the `path`, the `kind` (`type`, `rule` or `dto`), the `rule` or the `type` that failed and its `params`. It never gets the value: a handler that logs or answers with what it got can not leak a password or a card number that failed a check.\n\n**What it may do.** Throw an error of the application, a `BaseError` subclass. When it returns without throwing, leyyo’s error is thrown as if there were no handler. A native error thrown from it becomes the developer error `leyyo.rule.assert.native-error`, since a bare `Error` would be a 500 without a name.\n\n**Once.** A second `assert.onError` is the developer error `leyyo.rule.assert.handler-set`: two packages can not each decide what a failed assert is. `assert.dev` and `assert.check` never call the handler; a developer error stays one, and a question stays a question. Tests remove the handler with `assert.$testReset()`.',
    examples: [
      {
        id: 'asserts-own-errors',
        title: 'The shop’s own error, with the field and never the value',
        intro:
          'Velo’s front end shows input problems by the name of a field, from one error class it already knows. The handler turns every failed assert into that class. The failed value is a card number here, and it reaches neither the handler nor the error.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, ErrorDef, UnprocessableContentError } from '@leyyo/core';
import { assert } from '@leyyo/rule-assert';

const FQN = defineNamespace('velo.shop');

@ErrorDef(FQN, { message: 'A field of the order is not valid' })
class OrderInputError extends UnprocessableContentError {}

// src/main.ts, once
assert.onError((error, failure) => {
  out('the handler got', failure);
  throw new OrderInputError({ field: failure.name, rule: failure.rule });
});

try {
  assert('4111 1111 1111 1112', 'cardNumber').text().cardNumber();
} catch (e) {
  const error = e as Error & { params?: Record<string, unknown> };
  out('thrown', { error: error.name, status: error.params?.$status, field: error.params?.field, rule: error.params?.rule });
}

// a question never calls the handler
out('check', assert.check('4111 1111 1111 1112').text().cardNumber().ok);`,
      },
    ],
    nest: 'An `exceptionFactory` on the `ValidationPipe`, which covers only DTOs of routes and receives the whole `ValidationError`, the refused value in it.',
  },
  {
    id: 'api',
    level: 'extend',
    label: 'What the package exports',
    summary:
      '`@leyyo/rule-assert` installs with its peers: `npm install @leyyo/rule-assert @leyyo/rule-format @leyyo/rule-validator @leyyo/rule-zod @leyyo/util-date @leyyo/util-collection @leyyo/core`.\n\n**`assert`** (its type is `Assert`): `assert(value, name?)`, `assert.dev(key, value, name?)`, `assert.check(value, name?)`, `assert.onError(handler)` and, for tests only, `assert.$testReset()`.\n\n**`AssertChain<T>`** is what they return: `.value` (typed by the type steps), `.ok` (of `assert.check`), the shaping steps `optional()`, `each(steps)` and `oneOf(...branches)`, `type<U>(expression, options?)` with `AssertTypeOptions` (`groups`), `rule(decorator)`, the ten type steps and one rule step per validator. The validators page lists every validator with its options; the step of `IsHexColor` is `hexColor()`, of `MinLength` `minLength()`.\n\n**Types.** `AssertMode` (how a chain was started), `AssertErrorHandler` and `AssertFailure` (`name`, `path`, `kind`, `rule`, `type`, `params`).\n\n**Developer errors.** `leyyo.rule.assert.unit-not-loaded` (a type of a unit not loaded yet), `leyyo.rule.assert.handler-set` (a second `onError`) and `leyyo.rule.assert.native-error` (a native error thrown from the handler).\n\n**What it leaves out on purpose.** Checks that convert (`boolean-like`, `true-like`): a chain checks, a pipe converts. And one error class per check: a failure is an error of DTO validation, so one set of texts covers both.',
    examples: [],
    nest: 'No package of the framework; `class-validator`’s loose functions and Node’s `assert` are the usual pair.',
  },
];
