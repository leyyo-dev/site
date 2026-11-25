/**
 * The utilities page (`/utilities/`): the small packages of leyyo/util-mono beside the retry and
 * the circuit, one section each: UUIDs, dates, collections (with item keys, order and deep
 * comparison), the builder, `Either`, HTML, utility types, masked ids (cloak), error envelopes,
 * remote services and the classification of node-redis errors. The examples run as they are
 * shown, one process each (`npm run examples:generate utilities`, `isolate`); their outputs go
 * into `utilities.generated.json`. Random values (UUIDs, shuffled patterns) are printed only by
 * what is always true of them.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const UTILITIES_SECTIONS: readonly PiiSink[] = [
  {
    id: 'uuid',
    level: 'beginner',
    label: 'UUIDs',
    summary:
      '`uuidTool` of `@leyyo/util-uuid` creates and reads UUIDs (RFC 9562) on the `uuid` library: `v4()` is random, `v7()` starts with the current time, so later ones sort after earlier ones and make compact database keys. `isValid(x)` accepts a UUID of any version, the nil and the max UUID included, in any case, and is a type guard; anything that is not a string is `false`. `versionOf(x)` answers the version, `undefined` for anything that is not a UUID. `nil` and `max` are the two special UUIDs. Validating a field of a request is the job of `@IsUuid` of the validators, not of this tool.',
    examples: [
      {
        id: 'utilities-uuid',
        title: 'Keys of rentals',
        intro:
          'The UUIDs are new on every run, so the example prints only what is always true of them.',
        kind: 'run',
        logs: false,
        code: `import { uuidTool } from '@leyyo/util-uuid';

const keys = [uuidTool.v7(), uuidTool.v7(), uuidTool.v7()];
out('v7', {
  versions: keys.map((k) => uuidTool.versionOf(k)),
  sortedAsCreated: [...keys].sort().join() === keys.join(),
  length: keys[0]?.length,
});
out('v4', uuidTool.versionOf(uuidTool.v4()));
out('isValid', {
  upperCase: uuidTool.isValid('019A3B1E-7C2F-7D41-9E0A-5B6C7D8E9F10'),
  nil: uuidTool.isValid(uuidTool.nil),
  max: uuidTool.isValid(uuidTool.max),
  text: uuidTool.isValid('b-17'),
  number: uuidTool.isValid(17),
});
out('versionOf a text', String(uuidTool.versionOf('b-17')));
out('nil and max', { nil: uuidTool.nil, max: uuidTool.max });`,
      },
    ],
    nest: 'The `uuid` package or `crypto.randomUUID()` (v4 only) in each service.',
  },
  {
    id: 'dates',
    level: 'beginner',
    label: 'Dates in UTC',
    summary:
      "`dateTool` of `@leyyo/util-date` does date arithmetic in UTC, whatever the time zone of the process, on `date-fns`. A date is a `Date`, milliseconds since the epoch or a text `new Date` reads (ISO 8601); an ISO text without an offset (`2026-01-31T10:00`) is UTC, not local time. Every answer is a new `Date`. `add` and `subtract` move by a whole `amount` of a `TimeUnit` (`year` … `millisecond`; a week is an ISO week, Monday first), and a month keeps its day inside the month: Jan 31 plus a month is Feb 28 (or 29). `startOf` and `endOf` give the first and the last millisecond of the unit that holds a date. `part` reads a `DatePart`: months, quarters and days count from 1, `day-of-week` is ISO (1 Monday … 7 Sunday), `week` the ISO week (1–53), `week-of-month` the day of the month divided by 7, rounded up. A `RelativeTime` (`{ amount, unit, edge? }`) points at a time measured from now or from `from`: `resolve` gives it, `isAfter` and `isBefore` compare a date with it; `edge: ['start', 'day']` moves the moment to the start of its day first (`['end', 'day']` to its last millisecond); an edge other than `start` or `end` fails instead of being taken as `end`. The names are those of the date validators (`@After`, `@Before`, `@InRange`). A date that cannot be read, an amount that is not a whole number, an unknown unit, part or edge, or an answer past the range of a `Date` is a `DeveloperError`.",
    examples: [
      {
        id: 'utilities-dates',
        title: 'A monthly rental pass',
        intro: 'Every date is fixed, so the answers are the same on every run.',
        kind: 'run',
        logs: false,
        code: `import { dateTool, DatePartItems, TimeEdgeItems, TimeUnitItems, type RelativeTime } from '@leyyo/util-date';

const iso = (d: Date): string => d.toISOString();
out('a month after Jan 31', iso(dateTool.add('2026-01-31T10:00:00Z', 1, 'month')));
out('without an offset it is UTC', iso(dateTool.add('2026-01-31T10:00', 2, 'hour')));
out('two days back', iso(dateTool.subtract(Date.UTC(2026, 2, 1), 2, 'day')));
const thursday = '2026-05-14T15:42:17Z';
out('the week and the month of a Thursday', {
  weekStarts: iso(dateTool.startOf(thursday, 'week')),
  monthEnds: iso(dateTool.endOf(thursday, 'month')),
});
out('its parts', {
  dayOfWeek: dateTool.part(thursday, 'day-of-week'),
  week: dateTool.part(thursday, 'week'),
  weekOfMonth: dateTool.part(thursday, 'week-of-month'),
  monthOfQuarter: dateTool.part(thursday, 'month-of-quarter'),
  dayOfYear: dateTool.part(thursday, 'day-of-year'),
});
const tomorrow = { amount: 1, unit: 'day', edge: ['start', 'day'] } as const;
out('tomorrow at 00:00, from that Thursday', iso(dateTool.resolve(tomorrow, thursday)));
const thirtyDaysAgo = { amount: -30, unit: 'day' } as const;
out('a pass bought on Apr 1, older than 30 days?', dateTool.isBefore('2026-04-01T09:00:00Z', thirtyDaysAgo, thursday));
out('the lists', { units: TimeUnitItems, parts: DatePartItems.length, edges: TimeEdgeItems });

const middle = { amount: 1, unit: 'day', edge: ['middle', 'day'] } as unknown as RelativeTime; // e.g. read from a file
for (const wrong of [() => dateTool.add(thursday, 1.5, 'day'), () => dateTool.add('next week', 1, 'day'), () => dateTool.add(thursday, 1e9, 'year'), () => dateTool.resolve(middle, thursday)]) {
  try {
    wrong();
  } catch (e) {
    out('refused', (e as Error & { code: string }).code);
  }
}`,
      },
    ],
    nest: 'date-fns, Day.js or Luxon used directly, in the time zone of the process unless each call says otherwise.',
  },
  {
    id: 'collections',
    level: 'beginner',
    label: 'Collections',
    summary:
      "`collection` of `@leyyo/util-collection` works on arrays and objects, on `es-toolkit`; answers are new arrays and objects, inputs are never changed. The set operations (`unique`, `isDuplicated`, `intersection`, `difference`, `union`, `includesAny`, `includesEvery`, `toMap`) take an optional `by`, the key that makes two items the same; without it an item is compared by itself (`SameValueZero`). `unique` keeps the first of each key, `toMap` the last. `orderByKeys(items, keys)` puts records loaded by ids back in the order of the ids, the others after them. `sort` orders naturally without a compare function: numbers and bigints first, then texts, dates, booleans and any other value, then `NaN` and invalid dates, `undefined` last; texts by code point (`B` before `a`) unless a collator is given. `get(value, path)` reads `'a.b[0].c'` or `['a', 'b', 0, 'c']`, `undefined` when it is not there; `sortKeys` sorts the keys of plain objects, deep by default (`isDeep: false` for the top only); `shuffle` gives a random order. For what JavaScript already does (`items.at(-1)`, `Object.groupBy`), it is used as it is.",
    examples: [
      {
        id: 'utilities-collections',
        title: 'Bikes of a station',
        intro: 'Plain objects, compared by a `by`.',
        kind: 'run',
        logs: false,
        code: `import { collection } from '@leyyo/util-collection';

const byId = (b: { id: string }): string => b.id;
const docked = [{ id: 'b-17' }, { id: 'b-03' }, { id: 'b-17' }, { id: 'b-42' }];
const reserved = [{ id: 'b-42' }];
out('unique', collection.unique(docked, byId));
out('isDuplicated', collection.isDuplicated(docked, byId));
out('free', collection.difference(collection.unique(docked, byId), reserved, byId));
out('union', collection.union([[1, 2], [2, 3], [3, 4]]));
out('includesAny / includesEvery', {
  any: collection.includesAny(['b-17', 'b-03'], ['b-03', 'b-99']),
  every: collection.includesEvery(['b-17', 'b-03'], ['b-03', 'b-99']),
});
const loaded = [{ id: 'b-42', km: 120 }, { id: 'b-03', km: 8 }, { id: 'b-17', km: 64 }];
out('orderByKeys', collection.orderByKeys(loaded, ['b-17', 'b-03', 'b-42'], byId).map(byId));
out('toMap', [...collection.toMap(loaded, byId).keys()]);
out('sort, naturally', collection.sort([undefined, 'b', 10, 'B', 2n, Number.NaN, 'a', 1]).map(String));
out('sort, Turkish', collection.sort(['Zeynep', 'Çağla', 'Can', 'Ömer', 'Oya'], { collator: new Intl.Collator('tr') }));
const ride = { bike: { id: 'b-17', parts: [{ name: 'chain', km: 900 }] } };
out('get', { chain: collection.get(ride, 'bike.parts[0].name'), missing: String(collection.get(ride, 'bike.parts[3].name')) });
out('sortKeys', collection.sortKeys({ station: 'kadikoy', bike: { id: 'b-17', battery: 80 } }));
out('shuffle keeps the items', collection.sort(collection.shuffle([3, 1, 2])));
out('the input stays', docked.length);`,
      },
    ],
    nest: 'lodash or es-toolkit called directly, the key and the order written at every call.',
  },
  {
    id: 'item-keys',
    level: 'expert',
    label: 'Item keys, order and deep comparison',
    summary:
      "`@ItemKey(source)` gives a class the key that makes two of its instances the same, a property name (`@ItemKey('id')`) or a function of the item; every method that takes `by` uses it when no `by` is given, and `isEqual` compares such instances by their key. `@ItemOrder(source)` gives it its order, a property in natural order (which follows a collator too) or a compare function `(a, b) => number`; `sort` uses it when no compare function is given: two items of one class by that class’s order, two items of one class tree (a class and its subclass, or two subclasses) by the order of their nearest common class, so a mixed list keeps one order; a subclass with an `@ItemOrder` of its own keeps it among its own instances. Items with no common class that has an order keep their natural order. Both are decorators of the registry of `@leyyo/core`: a subclass inherits them or overrides them with its own, and a key that is neither a non-empty property name nor a function, or an order that is neither a non-empty property name nor a compare function of two items, is the `DeveloperError` `leyyo.util.collection.invalid-item-key` / `invalid-item-order` as the class is defined. `isEqual` compares plain objects, arrays, maps, sets, dates, typed arrays and class instances field by field; `shouldMatchBigint` makes `5` equal `5n`, `shouldCompareInstancesByReference` makes objects other than plain objects, arrays, dates, regular expressions, maps and sets equal only when they are the same object, and `compare` decides two values first (nested ones too), `undefined` leaving them to the rules. `deepKey(options)` is a `by` that compares deeply with the same rules (without `compare`), one pass per call.",
    examples: [
      {
        id: 'utilities-item-keys',
        title: 'Bikes by their frame number',
        intro:
          'No `by` anywhere: the class says what makes two bikes the same and how they are ordered.',
        kind: 'run',
        logs: false,
        code: `import { collection, ItemKey, ItemOrder } from '@leyyo/util-collection';

@ItemKey('frameNo')
@ItemOrder('model')
class Bike {
  constructor(readonly frameNo: string, readonly model: string, readonly battery: number) {}
}
class EBike extends Bike {}

const fleet = [new Bike('VX-1', 'Trail', 80), new Bike('VX-2', 'City', 60), new Bike('VX-1', 'Trail', 15)];
out('unique', collection.unique(fleet).map((b) => b.frameNo));
out('sort', collection.sort(fleet).map((b) => b.model));
out('isEqual by the key', collection.isEqual(new Bike('VX-1', 'Trail', 80), new Bike('VX-1', 'Trail', 15)));
out('a subclass inherits the key', collection.unique([new EBike('VX-9', 'Cargo', 90), new EBike('VX-9', 'Cargo', 10)]).length);
out('bikes and e-bikes sort together', collection.sort([new EBike('VX-9', 'Cargo', 90), ...fleet, new EBike('VX-7', 'Alpine', 50)]).map((b) => b.model));

@ItemOrder((a: Bike, b: Bike) => b.battery - a.battery)
class RentalBike extends Bike {}
const rentals = [new RentalBike('VX-4', 'Urban', 30), new RentalBike('VX-5', 'Urban', 95)];
out('a subclass with its own order', {
  amongItsOwn: collection.sort(rentals).map((b) => b.battery),
  withOtherBikes: collection.sort([...rentals, new Bike('VX-6', 'Mountain', 70)]).map((b) => \`\${b.model} \${b.battery}\`),
});

class Station {
  constructor(readonly name: string) {}
}
out('isEqual', {
  fieldByField: collection.isEqual(new Station('kadikoy'), new Station('kadikoy')),
  byReference: collection.isEqual(new Station('kadikoy'), new Station('kadikoy'), { shouldCompareInstancesByReference: true }),
  bigint: collection.isEqual({ km: 5 }, { km: 5n }, { shouldMatchBigint: true }),
  compare: collection.isEqual({ at: 'kadikoy ' }, { at: 'kadikoy' }, {
    compare: (a, b) => (typeof a === 'string' && typeof b === 'string' ? a.trim() === b.trim() : undefined),
  }),
});
out('deepKey', collection.unique([{ a: 1, b: [1] }, { b: [1], a: 1 }, { a: 2 }], collection.deepKey()));

try {
  @ItemKey('')
  class Wrong {}
  out('defined', Wrong.name);
} catch (e) {
  out('refused', (e as Error & { code: string }).code);
}`,
      },
    ],
    nest: 'A key function passed to every call (`uniqBy`, `sortBy` of lodash); nothing on the class says what makes two instances the same.',
  },
  {
    id: 'builder',
    level: 'beginner',
    label: 'Builders',
    summary:
      '`builder` of `@leyyo/util-builder` builds a value of a class or an interface with a fluent chain: one setter per property, then `$finalize()`. `builder.build<T>()` starts from an empty plain object, `build<T>(defaults)` from defaults (an object, or `[key, value]` pairs), `build(Cls)` from `new Cls()`, `build(Cls, args)` from `new Cls(...args)` when `args` is an array, `build(Cls, instance)` from that instance as it is, `build(Cls, defaults)` from `new Cls()` with the defaults. The controls start with `$`, so they never clash with a property: `$finalize()` ends the chain and returns the value, `$callback(fn)` is called with the value when the chain is finalized, `$setItem(fn)` after every setter. `builder.retrieve(lambda, ...)` runs the lambda on a new chain and returns the value, finalizing a chain the lambda returns. A finalized chain takes no more calls (`leyyo.util.builder.finalized`). Symbols, `then`, `toJSON` and the members of `Object.prototype` are not setters, so a chain is never taken for a promise, `JSON.stringify` never calls a setter and no key replaces the prototype. The defaults are copied by assignment, so the setters of a class run for them; a `__proto__` key among them (as `JSON.parse` makes it from a request body), for a plain object, pairs or a class, stays a plain property and never replaces the prototype either.',
    examples: [
      {
        id: 'utilities-builder',
        title: 'A rental, set field by field',
        intro: 'An interface and a class, a callback and a chain used after it ended.',
        kind: 'run',
        logs: false,
        code: `import { builder } from '@leyyo/util-builder';

interface Rider {
  name: string;
  city: string;
}
out('an interface', builder.build<Rider>({ city: 'Istanbul' }).name('Emma').$finalize());

class Rental {
  bikeId = '';
  hours = 1;
  status = 'open';
}
const set: string[] = [];
let finished: Rental | undefined;
const chain = builder
  .build(Rental, { status: 'paid' })
  .$setItem((key) => set.push(String(key)))
  .$callback((value) => (finished = value))
  .bikeId('b-17')
  .hours(3);
const rental = chain.$finalize();
out('a class', { isRental: rental instanceof Rental, ...rental, set, isCallbackCalled: finished === rental });
out('retrieve', builder.retrieve<Rider>((b) => b.name('Kerem').city('Izmir')));
out('from pairs', builder.build<Rider>([['name', 'Lena']]).$finalize());
out('JSON.stringify of a chain calls no setter', JSON.stringify(builder.build<Rider>().name('Ada')));
const posted = JSON.parse('{"__proto__": {"isAdmin": true}, "bikeId": "b-03"}') as Partial<Rental>;
const fromBody = builder.build(Rental, posted).hours(2).$finalize();
out('a __proto__ key of the defaults', {
  isRental: fromBody instanceof Rental,
  isAdmin: String((fromBody as Rental & { isAdmin?: boolean }).isAdmin),
  isOwnKey: Object.hasOwn(fromBody, '__proto__'),
  bikeId: fromBody.bikeId,
});
try {
  chain.hours(5);
} catch (e) {
  out('after $finalize', (e as Error & { code: string }).code);
}`,
      },
    ],
    nest: 'A builder class written by hand per DTO, or a library such as builder-pattern.',
  },
  {
    id: 'either',
    level: 'beginner',
    label: 'Either',
    summary:
      "`Either` of `@leyyo/util-either` holds one of two choices, often a result or the error that stopped it, so a caller gets an answer without a `try` / `catch`. It is made only through `Either.first(value)` and `Either.second(value)`; the constructor is private. `status` is `'first'` or `'second'` (`EitherStatus`), `isFirst` and `isSecond` say which, `first` and `second` give the value of that choice and `undefined` for the other, and `fold()` gives the plain form (`EitherFold`): `{ status, first }` or `{ status, second }`. `enveloper.either` of `@leyyo/util-enveloper` makes one from a callback.",
    examples: [
      {
        id: 'utilities-either',
        title: 'A bike that is found, and one that is not',
        intro: 'The second choice holds the error, as a value.',
        kind: 'run',
        logs: false,
        code: `import { NotFoundError } from '@leyyo/core';
import { Either } from '@leyyo/util-either';

const find = (id: string): Either<{ id: string }, NotFoundError> =>
  id === 'b-17' ? Either.first({ id }) : Either.second(new NotFoundError('no such bike', { id }));

const found = find('b-17');
const missing = find('b-99');
out('found', { status: found.status, isFirst: found.isFirst, first: found.first, second: String(found.second) });
out('missing', { status: missing.status, isSecond: missing.isSecond, error: missing.second?.name });
out('fold', { found: found.fold(), missing: Object.keys(missing.fold()) });`,
      },
    ],
    nest: 'No such type in the framework; fp-ts, neverthrow or a union written by hand.',
  },
  {
    id: 'html',
    level: 'beginner',
    label: 'HTML in texts',
    summary:
      '`htmlTool` of `@leyyo/util-html` finds and strips HTML tags in texts, such as what users write, on the `sanitize-html` library. `hasTags(text)` finds opening, closing and self-closing tags; comments, doctypes and a lone `1 < 2` are not tags. `strip(text, options)` removes every tag except `allowedTags` and every attribute except `allowedAttributes` (per tag), both empty by default; the content of `script`, `style` and similar tags goes too. The answer is still HTML: `&`, `<` and `>` of the text are escaped, so it can be shown as the content of an element; quotes are not, so inside an attribute value it is escaped for the attribute.',
    examples: [
      {
        id: 'utilities-html',
        title: 'A review of a ride',
        intro: 'What a rider wrote, before it is stored.',
        kind: 'run',
        logs: false,
        code: `import { htmlTool } from '@leyyo/util-html';

const review = '<p onclick="steal()">Great <b class="x">bike</b> &amp; route</p><script>alert(1)</script>';
out('hasTags', {
  review: htmlTool.hasTags(review),
  comparison: htmlTool.hasTags('battery < 20 %'),
  comment: htmlTool.hasTags('<!-- none -->'),
});
out('strip', htmlTool.strip(review));
out('strip, b allowed', htmlTool.strip(review, { allowedTags: ['b'] }));
out('strip, a with href', htmlTool.strip('<a href="https://velo.example" target="_blank">map</a>', { allowedTags: ['a'], allowedAttributes: { a: ['href'] } }));
out('escaped', htmlTool.strip('Tom & Jerry <3 "fast" bikes'));`,
      },
    ],
    nest: 'sanitize-html or DOMPurify called directly, with its options at each call.',
  },
  {
    id: 'types',
    level: 'beginner',
    label: 'Utility types',
    summary:
      '`@leyyo/util-types` holds types only, no code and no dependencies, so a service and a front end use it alike; it needs no `@leyyo/core`. Objects: `Mutable<T>` (`readonly` removed), `OneOrMore<T>`, `ValueOf<T>`, `StrKey<T>` (the string keys), `KeysOfType<T, M>` / `KeysNotOfType<T, M>`, `PickByType<T, M>` / `OmitByType<T, M>` (an optional property counts by its type and stays optional) and `ReplaceType<T, O, N>`. Choices: `Xor<A, B>`, `ExactlyOne<T>` and `AtMostOne<T>`; the other properties are `?: never`, so even `{ id: 1, slug: undefined }` is refused. JSON: `JsonValue` is `JsonPrimitive` (`string`, `number`, `boolean`, `null`), `JsonArray` or `JsonObject`; dates, functions and bigints are refused. Key cases: `CamelToSnake`, `SnakeToCamel`, `CamelToConst`, `ConstToCamel`, where a run of capitals is one word (`userID` becomes `user_id`). Lazy values: `ValueOrCallback<T>` is a value, a `ValueCallback<T>` or a `ValueCallbackAsync<T>`; `T` should not be a function itself.',
    examples: [
      {
        id: 'utilities-types',
        title: 'The types of a rental lookup',
        intro: 'Types only: the compiler refuses the wrong forms, nothing runs.',
        kind: 'code',
        code: `import type { CamelToSnake, ExactlyOne, JsonValue, KeysOfType, Mutable, ValueOrCallback } from '@leyyo/util-types';

interface Rental {
  readonly id: number;
  readonly bikeId: string;
  readonly riderName: string;
  readonly hours: number;
}

type RentalLookup = ExactlyOne<{ id: number; code: string }>;
const byId: RentalLookup = { id: 42 };
// const both: RentalLookup = { id: 42, code: 'R-42' };   // refused: two of them
// const none: RentalLookup = {};                         // refused: none

type TextFields = KeysOfType<Rental, string>;            // 'bikeId' | 'riderName'
type Row = CamelToSnake<Rental>;                          // { readonly id; bike_id; rider_name; hours }
type Draft = Mutable<Rental>;                             // every field writable
const payload: JsonValue = { id: 42, tags: ['city', null] };
// const wrong: JsonValue = { at: new Date() };           // refused: a Date is no JSON

interface PricingOptions {
  perHourEur: ValueOrCallback<number>;                    // 4, () => 4 or async () => 4
}`,
        result:
          "The commented lines do not compile; `TextFields` is `'bikeId' | 'riderName'`, and `Row` has the keys `id`, `bike_id`, `rider_name`, `hours`.",
      },
    ],
    nest: 'type-fest or ts-essentials, or the same types written again in each project.',
  },
  {
    id: 'cloak',
    level: 'expert',
    label: 'Masked ids',
    summary:
      "`cloak` of `@leyyo/util-cloak` shows the incremental integer ids a service uses inside (database sequences) in another form outside, so they cannot be counted or guessed. Each kind takes its alphabet in a shuffled order, the pattern: `integer` (`0-9`), `hex`, `lower`, `upper`, `letter` (`a-zA-Z`), `base36`, `base62`, `uuid` (`0-9a-f`, always 32 digits, with hyphens unless `hasHyphens: false`; id 0 is the nil UUID) and `custom` (2 to 62 distinct characters of `0-9a-zA-Z`); the kinds are `CloakKindItems`, their type `CloakKind`. Every kind but `uuid` takes `minLength` (1 to 32, 1 by default) and pads shorter ids. The pattern is the secret: anyone who knows it reads the ids, so this is obfuscation, not encryption. `cloak.random(kind)` (`random('custom', length)`) makes one, once, to be kept in a `@Secret` field of the config; one made at start would change the ids on every start and every pod. Each entity gets its own pattern, and the codecs are made after the config is loaded. `encode(id)` takes a non-negative integer up to `Number.MAX_SAFE_INTEGER` or a `bigint` whose masked form fits 64 characters (below 2^128 for a UUID). `decode(text)` answers a `number`, `decodeBigint(text)` a `bigint`; both answer `undefined` for a text this codec did not write (an unknown character, another spelling of the same id, over 64 characters, and for `decode` an id above the safe range), so a caller answers it like a missing record. A codec logged, inspected or serialized shows only `kind`, `base` and `minLength`; the pattern never goes into the params of its errors either. The masked ids are those of the legacy `@leyyo/mask-id` for the same pattern and minimum length.",
    examples: [
      {
        id: 'utilities-cloak',
        title: 'Order numbers a rider cannot count',
        intro:
          'The pattern is written here to make the output fixed; a service reads it from its config. `random` is printed only by what is always true of it.',
        kind: 'run',
        logs: false,
        code: `import { NotFoundError } from '@leyyo/core';
import { cloak, CloakKindItems } from '@leyyo/util-cloak';

const orders = cloak.base62('FrEJBMHLo90QGuzv7RsCYf2qSWkOex4yw8Uita1PhgX3K6d5ZDIVcpAlmTnjNb', { minLength: 10 });
const masked = orders.encode(567);
out('encode and decode', { masked, decoded: orders.decode(masked), big: orders.decodeBigint(masked)?.toString() });
out('a text it did not write', { typo: String(orders.decode('9CfSe8PdAx')), padded: String(orders.decode(\`F\${masked}\`)) });

const findOrder = (orderId: string): number => {
  const id = orders.decode(orderId);
  if (id === undefined) throw new NotFoundError('no such order', { entity: 'order' });
  return id;
};
try {
  findOrder('not-an-order');
} catch (e) {
  out('answered like a missing record', (e as Error).name);
}

const receipts = cloak.uuid(cloak.random('uuid'));
out('uuid kind', { zero: receipts.encode(0), roundTrip: receipts.decode(receipts.encode(99)) });
const pattern = cloak.random('base62');
out('random base62', { length: pattern.length, distinct: new Set(pattern).size });
out('a codec shows', JSON.stringify(orders));
out('the kinds', CloakKindItems);

for (const wrong of [() => cloak.integer('0123'), () => cloak.integer('0123456788'), () => orders.encode(-1), () => cloak.random('custom', 99)]) {
  try {
    wrong();
  } catch (e) {
    out('refused', (e as Error & { code: string }).code);
  }
}`,
      },
    ],
    nest: 'hashids or sqids called directly, with the salt or alphabet passed around by hand.',
  },
  {
    id: 'enveloper',
    level: 'expert',
    label: 'Error envelopes',
    summary:
      '`enveloper` of `@leyyo/util-enveloper` runs a callback and decides what its error becomes. `swallow(fn, { fallback, log })` answers the fallback (`undefined` without one); `handle(fn, onError, { fallback })` answers `onError(e)`, and the fallback when `onError` throws too; `ignore(fn)` drops the error and the answer; these three log the caught error (`error` lines of `leyyo.util.Enveloper`), and a callback that returns a promise is caught the same way when it rejects. `propagate(fn, { fallback, onOther })` answers the fallback for an `ignored` error, throws a `known` one as it is and any other as `onOther(e)` (`BaseError.cast` by default); `either(fn)` answers `Either.second(e)` with the error cast to a `BaseError`. These two never log: the error is logged once, where it is handled. Each method has an `...Async` twin. `configure` changes the given settings of the shared `enveloper` (`log`, `ignored`, `known`, `onOther`), `fork` makes a new one with them changed, `options` shows the current ones; an ignored error is never logged. A callback (or `onError`) that is not a function is `leyyo.util.enveloper.not-function`, and so is an `onOther` given to `configure`, `fork` or a single `propagate` call (checked before the callback runs); an `onOther` that returns a promise or another thenable in a synchronous `propagate` is `async-on-other`, a promise (or another thenable) in a synchronous `either` is `async-callback` (use `eitherAsync`).',
    examples: [
      {
        id: 'utilities-enveloper',
        title: 'Optional work around a rental',
        intro:
          'A forked enveloper, so the shared one keeps its settings; `log: false` keeps the example quiet.',
        kind: 'run',
        logs: false,
        code: `import { BaseError, ConflictError, NotFoundError, ServiceUnavailableError } from '@leyyo/core';
import { enveloper } from '@leyyo/util-enveloper';

const rentals = enveloper.fork({ log: false, ignored: [NotFoundError], known: [ConflictError], onOther: (e) => ServiceUnavailableError.from(e) });
const fail = (error: unknown) => (): never => { throw error; };

out('swallow', rentals.swallow(fail(new TypeError('rates are down')), { fallback: 1 }));
out('handle', rentals.handle(fail(new TypeError('no price')), () => 4));
out('ignore', String(rentals.ignore(fail(new TypeError('cache is down')))));
out('swallowAsync', await rentals.swallowAsync(async () => { throw new TypeError('slow'); }, { fallback: 'later' }));

for (const error of [new NotFoundError('no rental'), new ConflictError('already returned'), new TypeError('a bug')]) {
  try {
    out(\`propagate \${error.name}\`, rentals.propagate(fail(error), { fallback: 'none' }));
  } catch (e) {
    out(\`propagate \${error.name}\`, { thrown: (e as Error).name });
  }
}

const parsed = rentals.either(() => JSON.parse('{"bikeId":"b-17"}') as unknown);
const broken = rentals.either(() => JSON.parse('{bikeId') as unknown);
out('either', { parsed: parsed.first, broken: broken.status, isBaseError: broken.second instanceof BaseError });
out('the shared one keeps its settings', { log: enveloper.options.log, ignored: enveloper.options.ignored.length });

try {
  rentals.either(async () => 'later');
} catch (e) {
  out('either with a promise', (e as Error & { code: string }).code);
}`,
      },
    ],
    nest: 'try / catch at each call, or an exception filter for handlers only.',
  },
  {
    id: 'remote',
    level: 'expert',
    principles: ['single-source', 'timeouts'],
    label: 'Remote services, defined once',
    summary:
      '`@RemoteService(options)` of `@leyyo/util-remote` defines a service this one calls, once, on an empty class named after it; the class’s FQN names the service everywhere (logs, the hub, its circuit). Every client of it takes these values unless it gives its own: `@Remote(Cls)` and `new HttpClient({ service: Cls })` of `@leyyo/http`. `baseUrl` is the HTTP address, a string or a function read when the first client is made (after the config is loaded); `remote` is its name on the hub, lowercase kebab-case; `token` a `TokenProvider` (`() => string | undefined | Promise<…>`) for every call, none for a third party; `timeoutMs` the time limit of every call, a whole number above 0; `retry` the options of `@leyyo/util-retry` (each transport decides which calls may repeat) and `circuit` those of `@leyyo/util-circuit`, one circuit named after the FQN whatever client calls it. `remoteServices.get(cls)` gives the definition (`RemoteServiceDef`: the options, `fqn` and `cls`) and throws `leyyo.util.remote.not-a-service` for a class without it; `find(cls)` answers `undefined` instead; `baseUrlOf(cls)` reads the address. Wrong options fail as the class is defined: `leyyo.util.remote.invalid-options`, and the checks of the retry and circuit packages.',
    examples: [
      {
        id: 'utilities-remote',
        title: 'The stock service of Velo',
        intro: 'The address is read when it is asked for, as a client does at its creation.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, DeveloperError, Fqn } from '@leyyo/core';
import { RemoteService, remoteServices } from '@leyyo/util-remote';

const FQN = defineNamespace('velo.stock');

let reads = 0;
@Fqn(FQN)
@RemoteService({
  baseUrl: () => {
    reads++;
    return 'http://stock-service:8040/stock-service';
  },
  remote: 'stock-service',
  token: async () => 'a-token-of-the-identity-provider',
  timeoutMs: 3000,
  retry: { times: 2, delayMs: 200 },
  circuit: { failureRate: 0.5, openMs: 10_000 },
})
class StockService {}

const def = remoteServices.get(StockService);
out('the definition', { fqn: def.fqn, isClass: def.cls === StockService, remote: def.remote, timeoutMs: def.timeoutMs, retry: def.retry, circuit: def.circuit, reads });
out('baseUrlOf', { url: remoteServices.baseUrlOf(StockService), reads });

class NotAService {}
out('find', String(remoteServices.find(NotAService)));
const codeOf = (work: () => unknown): unknown => {
  try {
    return work();
  } catch (e) {
    return (e as DeveloperError).code;
  }
};
out('get', codeOf(() => remoteServices.get(NotAService)));
out('remote: Stock_Service', codeOf(() => remoteServices.check({ remote: 'Stock_Service' })));
out('timeoutMs: 0', codeOf(() => remoteServices.check({ timeoutMs: 0 })));
out('retry: { times: -1 }', codeOf(() => remoteServices.check({ retry: { times: -1 } })));
out('circuit: { failureRate: 2 }', codeOf(() => remoteServices.check({ circuit: { failureRate: 2 } })));`,
      },
    ],
    nest: 'Each module registers its own HttpModule with the address, the timeout and the token; nothing ties the clients of one service together.',
  },
  {
    id: 'redis',
    level: 'guru',
    label: 'Errors of node-redis',
    summary:
      '`redisErrors.classOf(e, classes)` of `@leyyo/util-redis` tells what kind of failure an error of node-redis is, once for every Leyyo driver on Redis (the vector, search and time series drivers); each driver maps the kind to its own error class (`RedisErrorClasses`). It reads only the class name, the message and the network code of an error, so it depends on no Redis library. `authentication`: a reply `WRONGPASS`, `NOAUTH` or `NOPERM`; `quota`: a reply `OOM`; `query`: any other error reply (`ErrorReply`, `SimpleError`, `BlobError`, `MultiErrorReply`) or a message starting with `ERR`, `WRONGTYPE` or `TSDB`; `timeout`: `TimeoutError` or `CommandTimeoutDuringMaintenanceError`, a command that ran out of time while the connection stayed; `unavailable`: a closed or offline client, a socket error, a network code in the error or its causes. A transaction (`MultiErrorReply`) is read by its first failed reply. A kind the driver leaves out, anything that is not an `Error` and any other failure give `undefined`, so the driver’s own default applies.',
    examples: [
      {
        id: 'utilities-redis',
        title: 'The classes of a Redis driver of Velo',
        intro:
          'Stand-ins named like node-redis’s error classes; a driver passes the real ones through as they are.',
        kind: 'run',
        logs: false,
        code: `import { BaseError, ServiceUnavailableError } from '@leyyo/core';
import { redisErrors } from '@leyyo/util-redis';

class StoreAuthenticationError extends BaseError {}
class StoreQueryError extends BaseError {}
class StoreTimeoutError extends BaseError {}
class StoreUnavailableError extends ServiceUnavailableError {}
const classes = { authentication: StoreAuthenticationError, query: StoreQueryError, timeout: StoreTimeoutError, unavailable: StoreUnavailableError };

class ErrorReply extends Error {}
class TimeoutError extends Error {}
class ClientClosedError extends Error {}
class MultiErrorReply extends Error {
  constructor(readonly replies: unknown[]) {
    super('EXECABORT');
  }
}
const refused = Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:6379'), { code: 'ECONNREFUSED' });

const cases: Record<string, unknown> = {
  'WRONGPASS': new ErrorReply('WRONGPASS invalid username-password pair'),
  'OOM, no quota class': new ErrorReply('OOM command not allowed'),
  'WRONGTYPE': new ErrorReply('WRONGTYPE Operation against a key'),
  'a transaction': new MultiErrorReply(['OK', new ErrorReply('NOPERM no rights')]),
  'a command timeout': new TimeoutError('Command timeout'),
  'a closed client': new ClientClosedError('The client is closed'),
  'ECONNREFUSED': refused,
  'a plain error': new Error('something else'),
  'not an error': 'oops',
};
const kinds: Record<string, string> = {};
for (const [name, e] of Object.entries(cases)) {
  kinds[name] = redisErrors.classOf(e, classes)?.name ?? 'undefined';
}
out('classOf', kinds);`,
      },
    ],
    nest: 'Each module reads the errors of its Redis client by hand, or leaves them as they are.',
  },
];

/** The packages of the page, by what they are for. */
export const UTILITY_PACKAGES = [
  {
    pkg: '@leyyo/util-uuid',
    what: '`uuidTool`: v4, v7, validation, versions',
    on: '`uuid`',
    section: 'uuid',
  },
  {
    pkg: '@leyyo/util-date',
    what: '`dateTool`: date arithmetic in UTC, parts, relative times',
    on: '`date-fns`',
    section: 'dates',
  },
  {
    pkg: '@leyyo/util-collection',
    what: '`collection`, `@ItemKey`, `@ItemOrder`: set operations, order, deep equality, paths',
    on: '`es-toolkit`',
    section: 'collections',
  },
  {
    pkg: '@leyyo/util-builder',
    what: '`builder`: fluent chains of setters',
    on: '-',
    section: 'builder',
  },
  { pkg: '@leyyo/util-either', what: '`Either`: one of two choices', on: '-', section: 'either' },
  {
    pkg: '@leyyo/util-html',
    what: '`htmlTool`: finds and strips tags',
    on: '`sanitize-html`',
    section: 'html',
  },
  {
    pkg: '@leyyo/util-types',
    what: 'utility types only, for services and front ends',
    on: '-, and no `@leyyo/core`',
    section: 'types',
  },
  { pkg: '@leyyo/util-cloak', what: '`cloak`: masked ids', on: '-', section: 'cloak' },
  {
    pkg: '@leyyo/util-enveloper',
    what: '`enveloper`: what an error of a callback becomes',
    on: '`@leyyo/util-either` (peer)',
    section: 'enveloper',
  },
  {
    pkg: '@leyyo/util-remote',
    what: '`@RemoteService`, `remoteServices`: called services defined once',
    on: '`@leyyo/util-retry`, `@leyyo/util-circuit` (peers)',
    section: 'remote',
  },
  {
    pkg: '@leyyo/util-redis',
    what: '`redisErrors`: the kind of a node-redis failure',
    on: '-',
    section: 'redis',
  },
] as const;

/** The developer error keys of the packages. */
export const UTILITY_ERRORS = [
  { key: 'leyyo.util.builder.finalized', when: 'a setter or a control on a finalized chain' },
  { key: 'leyyo.util.cloak.invalid-pattern', when: 'the pattern is not a string' },
  {
    key: 'leyyo.util.cloak.pattern-length',
    when: 'the pattern does not have the length of the alphabet',
  },
  { key: 'leyyo.util.cloak.duplicate-chars', when: 'a character of the pattern repeats' },
  {
    key: 'leyyo.util.cloak.unknown-chars',
    when: 'a character of the pattern is not in the alphabet',
  },
  {
    key: 'leyyo.util.cloak.invalid-min-length',
    when: '`minLength` is not an integer from 1 to 32',
  },
  {
    key: 'leyyo.util.cloak.invalid-id',
    when: '`encode` gets a negative, fractional, unsafe or too large id',
  },
  {
    key: 'leyyo.util.cloak.custom-length',
    when: "`random('custom', length)` with a length not from 2 to 62",
  },
  { key: 'leyyo.util.cloak.invalid-kind', when: '`random` with an unknown kind' },
  {
    key: 'leyyo.util.collection.invalid-item-key',
    when: '`@ItemKey` with neither a property name nor a function',
  },
  {
    key: 'leyyo.util.collection.invalid-item-order',
    when: '`@ItemOrder` with neither a property name nor a compare function of two items',
  },
  { key: 'leyyo.util.date.invalid-date', when: 'a date that cannot be read' },
  { key: 'leyyo.util.date.invalid-amount', when: 'an amount that is not a safe integer' },
  { key: 'leyyo.util.date.invalid-unit', when: 'an unknown unit' },
  { key: 'leyyo.util.date.invalid-part', when: 'an unknown part' },
  { key: 'leyyo.util.date.invalid-edge', when: 'an edge other than `start` or `end` in `resolve`' },
  { key: 'leyyo.util.date.out-of-range', when: 'the answer would be past the range of a `Date`' },
  {
    key: 'leyyo.util.enveloper.not-function',
    when: 'a callback, `onError` of `handle` or `onOther` of the settings is not a function',
  },
  {
    key: 'leyyo.util.enveloper.async-on-other',
    when: '`onOther` returns a promise in a synchronous `propagate`',
  },
  {
    key: 'leyyo.util.enveloper.async-callback',
    when: 'the callback of `either` returns a promise (or another thenable)',
  },
  {
    key: 'leyyo.util.remote.invalid-options',
    when: '`timeoutMs`, `remote`, `baseUrl` or `token` of `@RemoteService` is wrong',
  },
  {
    key: 'leyyo.util.remote.not-a-service',
    when: '`remoteServices.get` of a class without `@RemoteService`',
  },
] as const;

/** The exported types of each package, for the code that names them. */
export const UTILITY_TYPES = [
  {
    pkg: '@leyyo/util-uuid',
    types: '`UuidTool` (the interface of `uuidTool`)',
  },
  {
    pkg: '@leyyo/util-date',
    types:
      '`DateTool`, `DateInput` (a `Date`, milliseconds or an ISO text), `RelativeTime`, `TimeUnit`, `DatePart`, `TimeEdge`',
  },
  {
    pkg: '@leyyo/util-collection',
    types:
      '`Collection`; `ItemKeyFn` (a `by`), `ItemCompareFn`, `ItemKeySource` and `ItemOrderSource` (what the decorators take); the options `EqualOptions`, `DeepKeyOptions`, `SortOptions`, `SortKeysOptions`',
  },
  {
    pkg: '@leyyo/util-builder',
    types:
      '`Builder`, `BuilderChain` (`BuilderSetters` and `BuilderControls`), `BuilderClass`, `BuilderTuples`, `BuilderLambda`, `BuilderCallback`, `BuilderItemCallback`',
  },
  { pkg: '@leyyo/util-either', types: '`EitherStatus`, `EitherFold`' },
  { pkg: '@leyyo/util-html', types: '`HtmlTool`, `HtmlStripOptions`' },
  {
    pkg: '@leyyo/util-cloak',
    types:
      '`Cloak`, `CloakCodec`, `CloakCodecInfo` (what a codec shows), `CloakOptions`, `CloakUuidOptions`, `CloakKind`',
  },
  {
    pkg: '@leyyo/util-enveloper',
    types:
      '`Enveloper`, `EnveloperOptions` (the settings), `EnvelopeOptions` and `EnvelopeOptionsWithFallback` (of one call), `PropagateOptions`, `OtherErrorMapper`',
  },
  {
    pkg: '@leyyo/util-remote',
    types: '`RemoteServices`, `RemoteServiceOptions`, `RemoteServiceDef`, `TokenProvider`',
  },
  { pkg: '@leyyo/util-redis', types: '`RedisErrors`, `RedisErrorClasses`' },
] as const;
