/**
 * The utilities page (`/utilities/`): the small packages of leyyo/util-mono beside the retry and
 * the circuit, one section each: UUIDs, dates, collections (with item keys, order and deep
 * comparison), the builder, `Either`, HTML, utility types, masked ids (cloak), error envelopes,
 * remote services and the classification of node-redis errors. The examples run as they are
 * shown, one process each (`npm run examples:generate utilities`, `isolate`); their outputs go
 * into `utilities.generated.json`. The page draws them `natural` (`src/components/natural.ts`): each
 * `out('label', expr);` is shown as `console.log(expr);` with a short value in a `// →` comment, so
 * an example is written as an application's code, one scenario each, never printing a random value.
 * Edge cases and misuse errors are told in the summary, not printed.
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
        intro: 'A v7 key for a new rental, and a key a caller sent checked before it is used.',
        kind: 'run',
        logs: false,
        code: `import { uuidTool } from '@leyyo/util-uuid';

const rentalId = uuidTool.v7();
out('version', uuidTool.versionOf(rentalId));

out('valid', uuidTool.isValid('019A3B1E-7C2F-7D41-9E0A-5B6C7D8E9F10'));
out('not a UUID', uuidTool.isValid('b-17'));
out('nil', uuidTool.nil);`,
      },
    ],
    nest: 'The `uuid` package or `crypto.randomUUID()` (v4 only) in each service.',
  },
  {
    id: 'dates',
    level: 'beginner',
    label: 'Dates in UTC',
    summary:
      "`dateTool` of `@leyyo/util-date` does date arithmetic in UTC, whatever the time zone of the process, on `date-fns`. A date is a `Date`, milliseconds since the epoch or a text `new Date` reads (ISO 8601); an ISO text without an offset (`2026-01-31T10:00`) is UTC, not local time. Every answer is a new `Date`. `add` and `subtract` move by a whole `amount` of a `TimeUnit` (`year` … `millisecond`; a week is an ISO week, Monday first), and a month keeps its day inside the month: Jan 31 plus a month is Feb 28 (or 29). `startOf` and `endOf` give the first and the last millisecond of the unit that holds a date. `part` reads a `DatePart`: months, quarters and days count from 1, `day-of-week` is ISO (1 Monday … 7 Sunday), `week` the ISO week (1–53), `week-of-month` the day of the month divided by 7, rounded up. A `RelativeTime` (`{ amount, unit, edge? }`) points at a time measured from now or from `from`: `resolve` gives it, `isAfter` and `isBefore` compare a date with it; `edge: ['start', 'day']` moves the moment to the start of its day first (`['end', 'day']` to its last millisecond); an edge other than `start` or `end` fails instead of being taken as `end`. The names are those of the date validators (`@After`, `@Before`, `@InRange`); the values are listed in `TimeUnitItems`, `DatePartItems` and `TimeEdgeItems`. A date that cannot be read, an amount that is not a whole number, an unknown unit, part or edge, or an answer past the range of a `Date` is a `DeveloperError`.",
    examples: [
      {
        id: 'utilities-dates',
        title: 'A monthly rental pass',
        intro: 'A pass bought on the last day of January.',
        kind: 'run',
        logs: false,
        code: `import { dateTool } from '@leyyo/util-date';

const bought = '2026-01-31T10:00:00Z';
out('expires', dateTool.add(bought, 1, 'month'));
out('month starts', dateTool.startOf(bought, 'month'));
out('month ends', dateTool.endOf(bought, 'month'));
out('day of week', dateTool.part(bought, 'day-of-week'));

const pickup = '2026-01-31T10:00'; // no offset: read as UTC
out('due back', dateTool.add(pickup, 2, 'hour'));`,
      },
      {
        id: 'utilities-dates-relative',
        title: 'Passes older than 30 days',
        intro:
          'The same `RelativeTime` a date validator takes. The moment is fixed here; a service leaves `from` out and gets the current time.',
        kind: 'run',
        logs: false,
        code: `import { dateTool, type RelativeTime } from '@leyyo/util-date';

const now = '2026-05-14T15:42:17Z';
const thirtyDaysAgo: RelativeTime = { amount: -30, unit: 'day' };
const startOfTomorrow: RelativeTime = { amount: 1, unit: 'day', edge: ['start', 'day'] };

out('expired', dateTool.isBefore('2026-04-01T09:00:00Z', thirtyDaysAgo, now));
out('next pickup slot', dateTool.resolve(startOfTomorrow, now));`,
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
        title: 'Free bikes of a station',
        intro: 'The docked bikes, without the double reading and without the reserved ones.',
        kind: 'run',
        logs: false,
        code: `import { collection } from '@leyyo/util-collection';

const byId = (bike: { id: string }): string => bike.id;
const docked = [{ id: 'b-17' }, { id: 'b-03' }, { id: 'b-17' }, { id: 'b-42' }];
const reserved = [{ id: 'b-42' }];

const free = collection.difference(collection.unique(docked, byId), reserved, byId);
out('free', free);`,
      },
      {
        id: 'utilities-collections-order',
        title: 'Bikes loaded by their ids',
        intro: 'The database answers in its own order; the page wants the order it asked for.',
        kind: 'run',
        logs: false,
        code: `import { collection } from '@leyyo/util-collection';

const ids = ['b-17', 'b-03', 'b-42'];
const rows = [{ id: 'b-42', km: 120 }, { id: 'b-03', km: 8 }, { id: 'b-17', km: 64 }];

const bikes = collection.orderByKeys(rows, ids, (row) => row.id);
out('bikes', bikes);`,
      },
      {
        id: 'utilities-collections-sort',
        title: 'Riders in Turkish order',
        intro: 'A collator for the language of the list; without one, texts sort by code point.',
        kind: 'run',
        logs: false,
        code: `import { collection } from '@leyyo/util-collection';

const riders = ['Zeynep', 'Çağla', 'Can', 'Ömer', 'Oya'];
out('sorted', collection.sort(riders, { collator: new Intl.Collator('tr') }));`,
      },
      {
        id: 'utilities-collections-get',
        title: 'A value deep in a ride',
        intro: 'A path, as a config or a filter names it.',
        kind: 'run',
        logs: false,
        code: `import { collection } from '@leyyo/util-collection';

const ride = { bike: { id: 'b-17', parts: [{ name: 'chain', km: 900 }] } };
out('first part', collection.get(ride, 'bike.parts[0].name'));`,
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

const fleet = [new Bike('VX-1', 'Trail', 80), new Bike('VX-2', 'City', 60), new Bike('VX-1', 'Trail', 15)];

out('frame numbers', collection.unique(fleet).map((bike) => bike.frameNo));
out('models', collection.sort(fleet).map((bike) => bike.model));
out('same bike', collection.isEqual(fleet[0], fleet[2]));`,
      },
      {
        id: 'utilities-item-keys-subclass',
        title: 'Rental bikes, fullest battery first',
        intro: 'A subclass keeps the key of its parent and brings an order of its own.',
        kind: 'run',
        logs: false,
        code: `import { collection, ItemKey, ItemOrder } from '@leyyo/util-collection';

@ItemKey('frameNo')
@ItemOrder('model')
class Bike {
  constructor(readonly frameNo: string, readonly model: string, readonly battery: number) {}
}

@ItemOrder((a: Bike, b: Bike) => b.battery - a.battery)
class RentalBike extends Bike {}

const rentals = [new RentalBike('VX-4', 'Urban', 30), new RentalBike('VX-5', 'Urban', 95)];
out('batteries', collection.sort(rentals).map((bike) => bike.battery));`,
      },
      {
        id: 'utilities-item-keys-deep',
        title: 'Search filters sent twice',
        intro: 'The same filter with its keys in another order is the same filter.',
        kind: 'run',
        logs: false,
        code: `import { collection } from '@leyyo/util-collection';

const filters = [
  { city: 'Istanbul', tags: ['e-bike'] },
  { tags: ['e-bike'], city: 'Istanbul' },
  { city: 'Izmir' },
];
out('distinct', collection.unique(filters, collection.deepKey()));`,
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
        intro: 'A class with its defaults; the chain sets the rest.',
        kind: 'run',
        logs: false,
        code: `import { builder } from '@leyyo/util-builder';

class Rental {
  bikeId = '';
  hours = 1;
  status = 'open';
}

const rental = builder.build(Rental, { status: 'paid' }).bikeId('b-17').hours(3).$finalize();
out('rental', rental);`,
      },
      {
        id: 'utilities-builder-interface',
        title: 'A rider, for an interface',
        intro: 'No class: the chain fills a plain object.',
        kind: 'run',
        logs: false,
        code: `import { builder } from '@leyyo/util-builder';

interface Rider {
  name: string;
  city: string;
}

const rider = builder.build<Rider>({ city: 'Istanbul' }).name('Emma').$finalize();
out('rider', rider);

const guest = builder.retrieve<Rider>((chain) => chain.name('Kerem').city('Izmir'));
out('guest', guest);`,
      },
      {
        id: 'utilities-builder-callback',
        title: 'Saved when the chain ends',
        intro: '`$callback` runs once, with the finished value.',
        kind: 'run',
        logs: false,
        code: `import { builder } from '@leyyo/util-builder';

class Rental {
  bikeId = '';
  hours = 1;
}

const saved: Rental[] = [];
builder
  .build(Rental)
  .$callback((rental) => saved.push(rental))
  .bikeId('b-03')
  .hours(2)
  .$finalize();
out('saved', saved);`,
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

interface Bike {
  id: string;
}

function findBike(id: string): Either<Bike, NotFoundError> {
  return id === 'b-17' ? Either.first({ id }) : Either.second(new NotFoundError('no such bike', { id }));
}

const found = findBike('b-17');
out('found', found.first);
out('fold', found.fold());

const missing = findBike('b-99');
out('status', missing.status);
out('error', missing.second?.name);`,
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

out('has tags', htmlTool.hasTags(review));
out('stored', htmlTool.strip(review));
out('bold kept', htmlTool.strip(review, { allowedTags: ['b'] }));`,
      },
      {
        id: 'utilities-html-link',
        title: 'A link in a station note',
        intro: 'A link stays, with its address only.',
        kind: 'run',
        logs: false,
        code: `import { htmlTool } from '@leyyo/util-html';

const note = '<a href="https://velo.example/map" target="_blank" onclick="track()">map</a>';
out('stored', htmlTool.strip(note, { allowedTags: ['a'], allowedAttributes: { a: ['href'] } }));`,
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
      "`cloak` of `@leyyo/util-cloak` shows the incremental integer ids a service uses inside (database sequences) in another form outside, so they cannot be counted or guessed. Each kind takes its alphabet in a shuffled order, the pattern: `integer` (`0-9`), `hex`, `lower`, `upper`, `letter` (`a-zA-Z`), `base36`, `base62`, `uuid` (`0-9a-f`, always 32 digits, with hyphens unless `hasHyphens: false`; id 0 is the nil UUID) and `custom` (2 to 62 distinct characters of `0-9a-zA-Z`); the kinds are `CloakKindItems`, their type `CloakKind`. Every kind but `uuid` takes `minLength` (1 to 32, 1 by default) and pads shorter ids. The pattern is the secret: anyone who knows it reads the ids, so this is obfuscation, not encryption. `cloak.random(kind)` (`random('custom', length)`) makes one, once, to be kept in a `@Secret` field of the config; one made at start would change the ids on every start and every pod. Each entity gets its own pattern, and the codecs are made after the config is loaded. `encode(id)` takes a non-negative integer up to `Number.MAX_SAFE_INTEGER` or a `bigint` whose masked form fits 64 characters (below 2^128 for a UUID). `decode(text)` answers a `number`, `decodeBigint(text)` a `bigint`; both answer `undefined` for a text this codec did not write (an unknown character, another spelling of the same id, over 64 characters, and for `decode` an id above the safe range), so a caller answers it like a missing record (a `NotFoundError`, as `orderIdOf` below does). A codec logged, inspected or serialized shows only `kind`, `base` and `minLength`; the pattern never goes into the params of its errors either. The masked ids are those of the legacy `@leyyo/mask-id` for the same pattern and minimum length.",
    examples: [
      {
        id: 'utilities-cloak',
        title: 'Order numbers a rider cannot count',
        intro:
          'The pattern is written here to keep the output fixed; a service reads it from a `@Secret` field of its config.',
        kind: 'run',
        logs: false,
        code: `import { NotFoundError } from '@leyyo/core';
import { cloak } from '@leyyo/util-cloak';

const orderIds = cloak.base62('FrEJBMHLo90QGuzv7RsCYf2qSWkOex4yw8Uita1PhgX3K6d5ZDIVcpAlmTnjNb', { minLength: 10 });

out('in the response', orderIds.encode(567));
out('logged', orderIds);

function orderIdOf(param: string): number {
  const id = orderIds.decode(param);
  if (id === undefined) throw new NotFoundError('no such order', { entity: 'order' });
  return id;
}
out('from the path', orderIdOf('9CfSe8PdAr'));`,
      },
      {
        id: 'utilities-cloak-uuid',
        title: 'Receipt numbers as UUIDs',
        intro: 'The `uuid` kind writes an id in the shape of a UUID.',
        kind: 'run',
        logs: false,
        code: `import { cloak } from '@leyyo/util-cloak';

const receiptIds = cloak.uuid('3f9a0c7e1b52d846');
out('receipt', receiptIds.encode(99));`,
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
        title: 'A discount that may not load',
        intro:
          'The rental goes on without the discount; the error is logged once, where it was swallowed.',
        kind: 'run',
        code: `import { ServiceUnavailableError } from '@leyyo/core';
import { enveloper } from '@leyyo/util-enveloper';

function loadDiscount(riderId: string): number {
  throw new ServiceUnavailableError('the pricing service is down', { riderId });
}

const discount = enveloper.swallow(() => loadDiscount('r-7'), { fallback: 0 });
out('discount', discount);`,
      },
      {
        id: 'utilities-enveloper-propagate',
        title: 'What a repository lets through',
        intro:
          'A forked enveloper for the rentals: a missing record is no error, a conflict goes up as it is, anything else becomes a `ServiceUnavailableError`.',
        kind: 'run',
        logs: false,
        code: `import { BaseError, ConflictError, NotFoundError, ServiceUnavailableError } from '@leyyo/core';
import { enveloper } from '@leyyo/util-enveloper';

const rentals = enveloper.fork({
  ignored: [NotFoundError],
  known: [ConflictError],
  onOther: (e) => ServiceUnavailableError.from(e),
});

function findLastRide(riderId: string): string {
  throw new NotFoundError('no ride yet', { riderId });
}
function chargeRide(rideId: string): number {
  throw new TypeError(\`no price for \${rideId}\`);
}

out('last ride', rentals.propagate(() => findLastRide('r-7'), { fallback: 'none' }));

try {
  rentals.propagate(() => chargeRide('ride-42'));
} catch (e) {
  out('error', (e as BaseError).name);
}`,
      },
      {
        id: 'utilities-enveloper-either',
        title: 'A body that may not parse',
        intro: 'The answer or the error, as a value; the error is cast to a `BaseError`.',
        kind: 'run',
        logs: false,
        code: `import { enveloper } from '@leyyo/util-enveloper';

const body = enveloper.either(() => JSON.parse('{bikeId') as { bikeId: string });
out('status', body.status);
out('error', body.second?.name);`,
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
      '`@RemoteService(options)` of `@leyyo/util-remote` defines a service this one calls, once, on an empty class named after it; the class’s FQN names the service everywhere (logs, the hub, its circuit). Every client of it takes these values unless it gives its own: `@Remote(Cls)` and `new HttpClient({ service: Cls })` of `@leyyo/http`. `baseUrl` is the HTTP address, a string or a function read when the first client is made (after the config is loaded); `remote` is its name on the hub, lowercase kebab-case; `token` a `TokenProvider` (`() => string | undefined | Promise<…>`) for every call, none for a third party; `timeoutMs` the time limit of every call, a whole number above 0; `retry` the options of `@leyyo/util-retry` (each transport decides which calls may repeat) and `circuit` those of `@leyyo/util-circuit`, one circuit named after the FQN whatever client calls it. `remoteServices.get(cls)` gives the definition (`RemoteServiceDef`: the options, `fqn` and `cls`) and throws `leyyo.util.remote.not-a-service` for a class without it; `find(cls)` answers `undefined` instead; `baseUrlOf(cls)` reads the address. Wrong options fail as the class is defined: `leyyo.util.remote.invalid-options` (a `remote` that is not kebab-case, a `timeoutMs` of 0, ...), and the checks of the retry and circuit packages (`leyyo.util.retry.invalid-options`, `leyyo.util.circuit.invalid-options`); `remoteServices.check(options)` runs the same checks on options without a class.',
    examples: [
      {
        id: 'utilities-remote',
        title: 'The stock service of Velo',
        intro: 'Defined once; every client of the stock service takes these values.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Fqn } from '@leyyo/core';
import { RemoteService, remoteServices } from '@leyyo/util-remote';

const FQN = defineNamespace('velo.stock');
const config = { stockUrl: 'http://stock-service:8040/stock-service' }; // loaded at start

@Fqn(FQN)
@RemoteService({
  baseUrl: () => config.stockUrl,
  remote: 'stock-service',
  token: async () => 'a-token-of-the-identity-provider',
  timeoutMs: 3000,
  retry: { times: 2, delayMs: 200 },
  circuit: { failureRate: 0.5, openMs: 10_000 },
})
class StockService {}

const stock = remoteServices.get(StockService);
out('fqn', stock.fqn);
out('timeoutMs', stock.timeoutMs);
out('retry', stock.retry);
out('baseUrl', remoteServices.baseUrlOf(StockService));`,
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
        title: 'The errors of a Redis driver of Velo',
        intro:
          'The driver maps each kind to its own class. `ErrorReply` and `TimeoutError` stand in for the classes of node-redis, which a driver gets as they are.',
        kind: 'run',
        logs: false,
        code: `import { BaseError, ServiceUnavailableError } from '@leyyo/core';
import { redisErrors } from '@leyyo/util-redis';

class StoreAuthenticationError extends BaseError {}
class StoreQueryError extends BaseError {}
class StoreTimeoutError extends BaseError {}
class StoreUnavailableError extends ServiceUnavailableError {}
const classes = { authentication: StoreAuthenticationError, query: StoreQueryError, timeout: StoreTimeoutError, unavailable: StoreUnavailableError };

class ErrorReply extends Error {} // hide
class TimeoutError extends Error {} // hide

const wrongPassword = new ErrorReply('WRONGPASS invalid username-password pair');
const wrongType = new ErrorReply('WRONGTYPE Operation against a key');
const slow = new TimeoutError('Command timeout');
const refused = Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:6379'), { code: 'ECONNREFUSED' });

out('wrong password', redisErrors.classOf(wrongPassword, classes)?.name);
out('wrong type', redisErrors.classOf(wrongType, classes)?.name);
out('timeout', redisErrors.classOf(slow, classes)?.name);
out('refused', redisErrors.classOf(refused, classes)?.name);`,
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
