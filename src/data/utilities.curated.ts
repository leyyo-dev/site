/**
 * The utilities page (`/utilities/`): the small packages of leyyo/util-mono beside the retry and
 * the circuit, one section each: UUIDs, dates, collections (with item keys, order and deep
 * comparison), the builder, `Either`, HTML, utility types, masked ids (cloak), error envelopes,
 * remote services and the classification of node-redis errors. The examples run as they are
 * shown, one process each (`npm run examples:generate utilities`, `isolate`); their outputs go
 * into `utilities.generated.json`. The page draws them `natural` (`src/components/natural.ts`): each
 * `out('label', expr);` is shown as `console.log(expr);` with a short value in a `// →` comment.
 * Each example starts from a moment of a Velo developer (a bug, a request) told in its intro, and
 * shows the code where it lives in the app, with its file name, never printing a random value.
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
        title: 'Rental keys that keep the index tidy, and URLs nobody can break',
        intro:
          'The rentals table had random v4 keys, and by the millionth row every insert landed somewhere in the middle of the index. v7 keys start with the time, so a new rental goes to the end. And since support kept pasting bike ids into rental URLs, an id that is no UUID stops before the database.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/rental.service.ts
import { uuidTool } from '@leyyo/util-uuid';

interface Rental {
  id: string;
  bikeId: string;
}

const table = new Map<string, Rental>(); // the rentals table, in memory for this page

function startRental(bikeId: string): Rental {
  const rental = { id: uuidTool.v7(), bikeId }; // later rentals sort after earlier ones
  table.set(rental.id, rental);
  return rental;
}

function findRental(id: string): Rental | undefined {
  if (!uuidTool.isValid(id)) return undefined; // no query for something that can't be a key
  return table.get(id);
}

const rental = startRental('b-17');
const found = findRental(rental.id);
out('found?.bikeId', found?.bikeId);

const pasted = findRental('b-17'); // a bike id, pasted into the rental URL
out('pasted', pasted);`,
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
        title: 'A monthly pass bought on 31 January',
        intro:
          'Support forwarded a polite but confused mail: a rider bought a monthly pass on 31 January and the app said it ran until 3 March. The old code did `setMonth(getMonth() + 1)`, and February has no 31st. Now the day stays inside the month.',
        kind: 'run',
        logs: false,
        code: `// src/passes/pass.service.ts
import { dateTool } from '@leyyo/util-date';

function monthlyPass(riderId: string, boughtAt: string) {
  // One calendar month, in UTC, whatever time zone the pod runs in
  return { riderId, boughtAt, expiresAt: dateTool.add(boughtAt, 1, 'month') };
}

const pass = monthlyPass('r-7', '2026-01-31T10:00:00Z');
out('pass.expiresAt', pass.expiresAt);`,
      },
      {
        id: 'utilities-dates-relative',
        title: 'The nightly job that tidies up passes',
        intro:
          'Every night at two the job hides passes that ended more than 30 days ago and tells finance which range last month was. The scheduler hands the job the time it started, which also keeps this page the same on every run.',
        kind: 'run',
        code: `// src/passes/pass-housekeeping.job.ts
import { logger } from '@leyyo/core';
import { dateTool } from '@leyyo/util-date';
import type { RelativeTime } from '@leyyo/util-date';

const log = logger.named('velo.passes');
const thirtyDaysAgo: RelativeTime = { amount: -30, unit: 'day' };

const passes = [
  { id: 'p-311', expiresAt: '2025-12-20T10:00:00Z' },
  { id: 'p-412', expiresAt: '2026-01-25T10:00:00Z' },
];

function runHousekeeping(startedAt: string): void {
  // Ended more than 30 days before this run: gone from the rider's app
  const archived = passes
    .filter((pass) => dateTool.isBefore(pass.expiresAt, thirtyDaysAgo, startedAt))
    .map((pass) => pass.id);

  // Last month, from its first millisecond to its last, so finance never loses the 31st at 23:59
  const lastMonth = dateTool.subtract(startedAt, 1, 'month');
  log.info('passes tidied', {
    archived,
    reportFrom: dateTool.startOf(lastMonth, 'month').toISOString(),
    reportTo: dateTool.endOf(lastMonth, 'month').toISOString(),
  });
}

runHousekeeping('2026-02-01T02:00:00Z');`,
      },
    ],
    nest: 'date-fns, Day.js or Luxon used directly, in the time zone of the process unless each call says otherwise.',
  },
  {
    id: 'collections',
    level: 'beginner',
    label: 'Collections',
    summary:
      "`collection` of `@leyyo/util-collection` works on arrays and objects, on `es-toolkit`; answers are new arrays and objects, inputs are never changed. The set operations (`unique`, `isDuplicated`, `intersection`, `difference`, `union`, `includesAny`, `includesEvery`, `toMap`) take an optional `by`, the key that makes two items the same; without it an item is compared by itself (`SameValueZero`). `unique` keeps the first of each key, `toMap` the last. `orderByKeys(items, keys)` puts records loaded by ids back in the order of the ids, the others after them. `sort` orders naturally without a compare function: numbers and bigints first, then texts, dates, booleans and any other value, then `NaN` and invalid dates, `undefined` last; texts by code point (`B` before `a`, and `Ömer` after `Zeynep`) unless a collator is given: `collection.sort(riders, { collator: new Intl.Collator('tr') })` puts `Çağla` after `Can` and `Ömer` after `Oya`. `get(value, path)` reads `'a.b[0].c'` or `['a', 'b', 0, 'c']`, `undefined` when it is not there; `sortKeys` sorts the keys of plain objects, deep by default (`isDeep: false` for the top only); `shuffle` gives a random order. For what JavaScript already does (`items.at(-1)`, `Object.groupBy`), it is used as it is.",
    examples: [
      {
        id: 'utilities-collections',
        title: 'A station screen that shows each free bike once',
        intro:
          'A rider walked to a station the app said had two free bikes and found one, already reserved. The dock reports a bike twice when it wobbles in its lock, and the screen never looked at reservations.',
        kind: 'run',
        logs: false,
        code: `// src/stations/station.service.ts
import { collection } from '@leyyo/util-collection';

interface DockedBike {
  id: string;
}

const byId = (bike: DockedBike): string => bike.id;

function freeBikes(docked: DockedBike[], reserved: DockedBike[]): DockedBike[] {
  // A wobbly bike reports twice; a reserved one is not free, whatever the dock says
  return collection.difference(collection.unique(docked, byId), reserved, byId);
}

const free = freeBikes([{ id: 'b-17' }, { id: 'b-03' }, { id: 'b-17' }, { id: 'b-42' }], [{ id: 'b-42' }]);
out('free', free);`,
      },
      {
        id: 'utilities-collections-order',
        title: 'Favourites that stay where the rider put them',
        intro:
          'Riders pin their favourite bikes, and on every refresh the list came back in a different order, because the database answers `WHERE id IN (...)` in whatever order suits it.',
        kind: 'run',
        logs: false,
        code: `// src/favourites/favourite.service.ts
import { collection } from '@leyyo/util-collection';

interface BikeRow {
  id: string;
  km: number;
}

function favouritesOf(pinned: string[], rows: BikeRow[]): BikeRow[] {
  return collection.orderByKeys(rows, pinned, (row) => row.id); // the order the rider chose
}

const rowsFromDb = [{ id: 'b-42', km: 120 }, { id: 'b-03', km: 8 }, { id: 'b-17', km: 64 }];
const favourites = favouritesOf(['b-17', 'b-03', 'b-42'], rowsFromDb);
out('favourites', favourites);`,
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
        title: 'Say once what makes two bikes the same',
        intro:
          'The supplier’s fleet file lists a bike again every time it comes back from repair, with a fresh battery reading. Three places deduplicated bikes, two by frame number and one by object, and the fleet page counted one bike twice. Now the class says it, and every call follows.',
        kind: 'run',
        logs: false,
        code: `// src/fleet/bike.ts
import { collection, ItemKey, ItemOrder } from '@leyyo/util-collection';

@ItemKey('frameNo') // the frame number is the bike; the battery reading is just today
@ItemOrder('model') // the fleet page lists bikes by model
class Bike {
  constructor(readonly frameNo: string, readonly model: string, readonly battery: number) {}
}

// src/fleet/fleet-import.service.ts
function importFleet(rows: Bike[]): Bike[] {
  return collection.sort(collection.unique(rows)); // no key and no compare function at the call
}

const fleet = importFleet([
  new Bike('VX-1', 'Trail', 80),
  new Bike('VX-2', 'City', 60),
  new Bike('VX-1', 'Trail', 15), // back from repair
]);
out('fleet', fleet);`,
      },
      {
        id: 'utilities-item-keys-deep',
        title: 'A saved search that is saved only once',
        intro:
          'A rider saved the same search twice, once from the map and once from the list. The two screens build the filter with its keys in a different order, so the plain comparison said they differed.',
        kind: 'run',
        logs: false,
        code: `// src/searches/saved-search.service.ts
import { collection } from '@leyyo/util-collection';

interface SearchFilter {
  city?: string;
  tags?: string[];
}

function savedSearchesOf(filters: SearchFilter[]): SearchFilter[] {
  return collection.unique(filters, collection.deepKey()); // same content, same search
}

const saved = savedSearchesOf([
  { city: 'Istanbul', tags: ['e-bike'] }, // from the map
  { tags: ['e-bike'], city: 'Istanbul' }, // from the list
  { city: 'Izmir' },
]);
out('saved', saved);`,
      },
    ],
    nest: 'A key function passed to every call (`uniqBy`, `sortBy` of lodash); nothing on the class says what makes two instances the same.',
  },
  {
    id: 'builder',
    level: 'beginner',
    label: 'Builders',
    summary:
      '`builder` of `@leyyo/util-builder` builds a value of a class or an interface with a fluent chain: one setter per property, then `$finalize()`. `builder.build<T>()` starts from an empty plain object, `build<T>(defaults)` from defaults (an object, or `[key, value]` pairs), `build(Cls)` from `new Cls()`, `build(Cls, args)` from `new Cls(...args)` when `args` is an array, `build(Cls, instance)` from that instance as it is, `build(Cls, defaults)` from `new Cls()` with the defaults. Why `$finalize()` at the end: until then you hold a Proxy, not your object. Every property you read on it is a setter (`chain.hours` is a function, not 3), so passing the chain on, saving it or comparing it gives the wrong thing. `$finalize()` hands back the object itself, the instance of the class you gave (or the plain object of the interface), typed as `T`, and closes the chain. Why the `$`: every other name on the chain is one of your fields, and your class may well have a field called `callback` or `status`. A `$` never starts a field name you would write, so `$finalize`, `$callback` and `$setItem` can never be mistaken for a setter, and no field is ever hidden behind a control. The controls: `$finalize()` ends the chain and returns the value, `$callback(fn)` is called with the value when the chain is finalized, `$setItem(fn)` after every setter. `builder.retrieve(lambda, ...)` runs the lambda on a new chain and returns the value, finalizing a chain the lambda returns. A finalized chain takes no more calls (`leyyo.util.builder.finalized`). Symbols, `then`, `toJSON` and the members of `Object.prototype` are not setters, so a chain is never taken for a promise, `JSON.stringify` never calls a setter and no key replaces the prototype. The defaults are copied by assignment, so the setters of a class run for them; a `__proto__` key among them (as `JSON.parse` makes it from a request body), for a plain object, pairs or a class, stays a plain property and never replaces the prototype either.',
    examples: [
      {
        id: 'utilities-builder',
        title: 'A receipt you can read without counting arguments',
        intro:
          "The receipt used to be made with `new Receipt('rn-1042', 3, true, 18)`, and in review someone asked which of those was the price. Nobody answered at once. Now every value says what it is.",
        kind: 'run',
        logs: false,
        code: `// src/receipts/receipt.service.ts
import { builder } from '@leyyo/util-builder';

class Receipt {
  rentalId = '';
  hours = 1;
  isElectric = false;
  totalEur = 0;
}

interface FinishedRental {
  id: string;
  hours: number;
  isElectric: boolean;
}

function receiptOf(rental: FinishedRental): Receipt {
  return builder
    .build(Receipt)
    .rentalId(rental.id)
    .hours(rental.hours)
    .isElectric(rental.isElectric)
    .totalEur(rental.hours * (rental.isElectric ? 6 : 4)) // e-bikes cost 6 an hour, the rest 4
    .$finalize();
}

const receipt = receiptOf({ id: 'rn-1042', hours: 3, isElectric: true });
out('receipt', receipt);`,
      },
      {
        id: 'utilities-builder-callback',
        title: 'A seed script that saves a station once it is finished',
        intro:
          'After every fresh database the app had no stations, so someone wrote a seed script. The first version saved each station right after `new`, before its fields were set, and the local database filled up with stations called `undefined`. Now a station is saved when its chain ends, with what the chain set; a chain that never ends saves nothing.',
        kind: 'run',
        code: `// commands/seed-stations.ts
import { logger } from '@leyyo/core';
import { builder } from '@leyyo/util-builder';

interface Station {
  name: string;
  city: string;
  docks: number;
}

const log = logger.named('velo.seed');

// Saved once, when the chain ends; until $finalize() nothing reaches the store.
function newStation() {
  return builder
    .build<Station>({ city: 'Istanbul' })
    .$callback((station) => log.info('station seeded', { ...station }));
}

newStation().name('Kadıköy Pier').docks(24).$finalize();
newStation().name('Alsancak').city('Izmir').docks(16).$finalize();`,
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
        title: 'A battery check that skips a missing bike and keeps going',
        intro:
          'The nightly battery check stopped at the first bike that had been taken out of the fleet, and the 200 bikes after it went unchecked until morning. A missing bike is not a reason to stop, so the finder now hands the caller either the bike or the reason, and the job decides.',
        kind: 'run',
        code: `// src/bikes/bike.finder.ts
import { logger, NotFoundError } from '@leyyo/core';
import { Either } from '@leyyo/util-either';

interface Bike {
  id: string;
  battery: number;
}

const fleet = new Map<string, Bike>([['b-17', { id: 'b-17', battery: 82 }]]);

function findBike(id: string): Either<Bike, NotFoundError> {
  const bike = fleet.get(id);
  return bike ? Either.first(bike) : Either.second(new NotFoundError('bike left the fleet', { id }));
}

// src/bikes/battery-check.job.ts
const log = logger.named('velo.battery-check');

for (const id of ['b-99', 'b-17']) {
  const found = findBike(id);
  if (found.isSecond) {
    log.warn('bike skipped', { id, reason: found.second?.message }); // and on to the next one
    continue;
  }
  log.info('battery checked', { id, battery: found.first?.battery });
}`,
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
        title: 'Ride reviews with bold, and nothing else',
        intro:
          'Somebody wrote a ride review with a `<script>` in it. The web page escaped it and nothing happened, but the new mobile widget renders reviews as HTML. So reviews are cleaned once, on the way in, and riders keep their bold.',
        kind: 'run',
        logs: false,
        code: `// src/reviews/review.service.ts
import { htmlTool } from '@leyyo/util-html';

function reviewToStore(riderId: string, text: string) {
  return {
    riderId,
    text: htmlTool.strip(text, { allowedTags: ['b'] }), // bold is how riders shout; everything else goes
    needsModeration: htmlTool.hasTags(text), // someone tried markup: a person takes a look
  };
}

const review = reviewToStore(
  'r-7',
  '<p onclick="steal()">Great <b class="x">bike</b> &amp; route</p><script>alert(1)</script>',
);
out('review', review);`,
      },
      {
        id: 'utilities-html-link',
        title: 'Station notes that keep their links',
        intro:
          'The operations team writes notes for each station and links to the map, but their editor pastes tracking attributes too. A link stays, with its address only.',
        kind: 'run',
        logs: false,
        code: `// src/stations/station-note.service.ts
import { htmlTool } from '@leyyo/util-html';

const NOTE_HTML = { allowedTags: ['a'], allowedAttributes: { a: ['href'] } };

const note = htmlTool.strip(
  '<a href="https://velo.example/map" target="_blank" onclick="track()">map</a>',
  NOTE_HTML,
);
out('note', note);`,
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
        title: 'A rental lookup that takes an id or a code, never both',
        intro:
          'The lookup took `{ id?, code? }`. One day a partner sent both, they pointed at different rentals, and the handler quietly picked the id. Nobody had a bug report for a week, just an unhappy partner. Now the compiler refuses the request before it is ever sent.',
        kind: 'code',
        code: `// src/rentals/rental.types.ts
import type { CamelToSnake, ExactlyOne, JsonValue, KeysOfType, Mutable, ValueOrCallback } from '@leyyo/util-types';

interface Rental {
  readonly id: number;
  readonly bikeId: string;
  readonly riderName: string;
  readonly hours: number;
}

// One of them, and only one
type RentalLookup = ExactlyOne<{ id: number; code: string }>;
const byId: RentalLookup = { id: 42 };
// const both: RentalLookup = { id: 42, code: 'R-42' }; // the partner's request: refused
// const none: RentalLookup = {};                       // refused too

// The rest of the file, where the same types save us from writing them again
type SearchableFields = KeysOfType<Rental, string>;     // 'bikeId' | 'riderName'
type RentalRow = CamelToSnake<Rental>;                  // the columns: id, bike_id, rider_name, hours
type RentalDraft = Mutable<Rental>;                     // the edit form may change every field
const auditPayload: JsonValue = { id: 42, tags: ['city', null] };
// const wrong: JsonValue = { at: new Date() };         // a Date is not JSON; send its ISO text

interface PricingOptions {
  perHourEur: ValueOrCallback<number>;                  // 4, () => 4, or async () => readFromConfig()
}`,
        result:
          "The commented lines do not compile; `SearchableFields` is `'bikeId' | 'riderName'`, and `RentalRow` has the keys `id`, `bike_id`, `rider_name`, `hours`.",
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
        title: 'Order numbers a competitor cannot count',
        intro:
          'A rider ordered a helmet in the morning and another in the evening, got order 567 and order 612, and posted that Velo sells about 45 helmets a day. He was right. The database still counts up; the outside world now sees something else.',
        kind: 'run',
        logs: false,
        code: `// src/orders/order-ids.ts
import { NotFoundError } from '@leyyo/core';
import { cloak } from '@leyyo/util-cloak';

// In the app this pattern comes from a @Secret field of the config; made once, never at start.
const orderIds = cloak.base62('FrEJBMHLo90QGuzv7RsCYf2qSWkOex4yw8Uita1PhgX3K6d5ZDIVcpAlmTnjNb', { minLength: 10 });

// src/orders/orders.controller.ts
function orderResponse(order: { id: number; item: string }) {
  return { orderNo: orderIds.encode(order.id), item: order.item };
}

function orderIdFromPath(orderNo: string): number {
  const id = orderIds.decode(orderNo);
  // Not one of ours: answer as if the order did not exist, which it doesn't
  if (id === undefined) throw new NotFoundError('no such order', { entity: 'order' });
  return id;
}

const response = orderResponse({ id: 567, item: 'helmet' });
out('response', response);

const id = orderIdFromPath('9CfSe8PdAr');
out('id', id);`,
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
        title: 'Let riders ride when the discount service is down',
        intro:
          'A Friday evening, the pricing service went down, and for forty minutes nobody could start a ride: the discount lookup threw and took the whole rental with it. A discount is nice to have. A ride is the business. Now the ride starts at full price, and the error is in the log, once.',
        kind: 'run',
        code: `// src/rentals/rental.service.ts
import { ServiceUnavailableError } from '@leyyo/core';
import { enveloper } from '@leyyo/util-enveloper';

// The pricing client, failing the way it did that Friday.
const pricing = {
  discountOf(riderId: string): number {
    throw new ServiceUnavailableError('the pricing service is down', { riderId });
  },
};

class RentalService {
  start(riderId: string, bikeId: string) {
    // No discount is better than no ride. The log line tells us it happened.
    const discount = enveloper.swallow(() => pricing.discountOf(riderId), { fallback: 0 });
    return { riderId, bikeId, pricePerHourEur: 4 - discount };
  }
}

const rental = new RentalService().start('r-7', 'b-17');
out('rental', rental);`,
      },
      {
        id: 'utilities-enveloper-propagate',
        title: 'Keep driver errors out of your controllers',
        intro:
          'A reviewer asked why the rentals controller caught `TypeError`. Fair question: the repository let whatever the database driver threw walk straight up to the HTTP layer. Now the repository decides at its own door what may leave it, once for all its methods.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/rental.repository.ts
import { ConflictError, NotFoundError, ServiceUnavailableError } from '@leyyo/core';
import { enveloper } from '@leyyo/util-enveloper';

const door = enveloper.fork({
  ignored: [NotFoundError], // "no ride yet" is an answer, not a failure
  known: [ConflictError], // the caller knows what to do with a conflict
  onOther: (e) => ServiceUnavailableError.from(e), // anything else: 503, try again later
});

// The database driver, behaving the way it did in production.
const db = {
  lastRideOf(riderId: string): string {
    throw new NotFoundError('no ride yet', { riderId });
  },
  totalOf(rideId: string): number {
    throw new TypeError(\`Cannot read properties of undefined (reading 'price') in \${rideId}\`);
  },
};

class RentalRepository {
  lastRide(riderId: string): string | undefined {
    return door.propagate(() => db.lastRideOf(riderId));
  }

  total(rideId: string): number | undefined {
    return door.propagate(() => db.totalOf(rideId));
  }
}

const rentals = new RentalRepository();
const lastRide = rentals.lastRide('r-7');
out('lastRide', lastRide);

try {
  rentals.total('ride-42');
} catch (e) {
  // The controller answers a 503 now, and the driver's message stays in our logs
  if (e instanceof ServiceUnavailableError) out('e.message', e.message);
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
      '`@RemoteService(options)` of `@leyyo/util-remote` defines a service this one calls, once, on an empty class named after it; the class’s FQN names the service everywhere (logs, the hub, its circuit). Every client of it takes these values unless it gives its own: `@Remote(Cls)` and `new HttpClient({ service: Cls })` of `@leyyo/http`. `baseUrl` is the HTTP address, a string or a function read when the first client is made (after the config is loaded); `remote` is its name on the hub, lowercase kebab-case; `token` a `TokenProvider` (`() => string | undefined | Promise<…>`) for every call, none for a third party; `timeoutMs` the time limit of every call, a whole number above 0; `retry` the options of `@leyyo/util-retry` (each transport decides which calls may repeat) and `circuit` those of `@leyyo/util-circuit`, one circuit named after the FQN whatever client calls it. `remoteServices.get(cls)` gives the definition (`RemoteServiceDef`: the options, `fqn` and `cls`) and throws `leyyo.util.remote.not-a-service` for a class without it; `find(cls)` answers `undefined` instead; `baseUrlOf(cls)` reads the address. Wrong options fail as the class is defined: `leyyo.util.remote.invalid-options` (a `remote` that is not kebab-case, a `timeoutMs` of 0, ...), and the checks of the retry and circuit packages (`leyyo.util.retry.invalid-options`, `leyyo.util.circuit.invalid-options`); `remoteServices.check(options)` runs the same checks on options without a class.',
    examples: [
      {
        id: 'utilities-remote',
        title: 'One stock service, one timeout',
        intro:
          'Three modules called the stock service: one with a 2-second timeout, one with 5, and one with none at all. When stock got slow one afternoon, that third one held its requests for a full minute and the rental screen froze. Now the service is described once, and every client takes the same values.',
        kind: 'run',
        code: `// src/remotes/stock.service.ts
import { defineNamespace, Fqn, logger } from '@leyyo/core';
import { RemoteService, remoteServices } from '@leyyo/util-remote';

const FQN = defineNamespace('velo.stock');
const config = { stockUrl: 'http://stock-service:8040/stock-service' }; // loaded at start

@Fqn(FQN)
@RemoteService({
  baseUrl: () => config.stockUrl, // read when the first client is made, after the config
  remote: 'stock-service',
  token: async () => 'a-token-of-the-identity-provider',
  timeoutMs: 3000, // for every client, including the one that had none
  retry: { times: 2, delayMs: 200 },
  circuit: { failureRate: 0.5, openMs: 10_000 },
})
class StockService {}

// src/main.ts, once the app is up: what every client of stock will use
const stock = remoteServices.get(StockService);
logger.named('velo.main').info('remote ready', {
  service: stock.fqn,
  baseUrl: remoteServices.baseUrlOf(StockService),
  timeoutMs: stock.timeoutMs,
  retry: stock.retry,
});`,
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
        title: 'A wrong password that no longer looks like a bad query',
        intro:
          'At two in the morning the bike-search driver started failing, and every failure was the same 500 with the same class. It took an hour to see that a rotated password was the cause. Now the driver tells the kinds apart. On this page `ErrorReply` and `TimeoutError` are small stand-ins for the classes of node-redis, which a real driver receives as they are.',
        kind: 'run',
        logs: false,
        code: `// src/search/redis-search.errors.ts
import { BaseError, ServiceUnavailableError } from '@leyyo/core';
import { redisErrors } from '@leyyo/util-redis';

class StoreAuthenticationError extends BaseError {} // page someone: the credentials are wrong
class StoreQueryError extends BaseError {} // our bug: the query or the key is wrong
class StoreTimeoutError extends BaseError {} // slow, but the connection is fine
class StoreUnavailableError extends ServiceUnavailableError {} // gone: retry later

const classes = { authentication: StoreAuthenticationError, query: StoreQueryError, timeout: StoreTimeoutError, unavailable: StoreUnavailableError };

class ErrorReply extends Error {} // hide
class TimeoutError extends Error {} // hide

// In the driver's catch: our class for what node-redis threw; undefined means "use the default"
function kindOf(e: unknown): string | undefined {
  return redisErrors.classOf(e, classes)?.name;
}

const rotatedPassword = kindOf(new ErrorReply('WRONGPASS invalid username-password pair'));
out('rotatedPassword', rotatedPassword);

const wrongKey = kindOf(new ErrorReply('WRONGTYPE Operation against a key'));
out('wrongKey', wrongKey);

const slowQuery = kindOf(new TimeoutError('Command timeout'));
out('slowQuery', slowQuery);

const redisDown = kindOf(Object.assign(new Error('connect ECONNREFUSED 10.0.4.12:6379'), { code: 'ECONNREFUSED' }));
out('redisDown', redisDown);`,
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
