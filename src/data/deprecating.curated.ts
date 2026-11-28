/**
 * The deprecating an API page (`/deprecating-an-api/`): `@Deprecated` of `@leyyo/core`, which
 * marks a class or a public member that will be removed, warns once about each use, lists what is
 * deprecated (`deprecations`) and gives the headers a route sends (RFC 9745, RFC 8594, RFC 5829).
 * Each example's code is shown as it is written here and run as it is by
 * `npm run examples:generate deprecating` (`commands/examples.cjs`), each in a process of its own
 * (`isolate`: a warning is written once per process), adapted from the tests common-t1546,
 * common-t1547, common-t1551 and common-t1552 of leyyo/common-mono
 * (`workspaces/core/test/deprecated.test.ts`); its outputs go into `deprecating.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

const SOURCE = 'common-mono workspaces/core/README.md "Deprecating an API"; use case common-u1560';

export const DEPRECATING_SECTIONS: readonly PiiSink[] = [
  {
    id: 'decorator',
    level: 'build',
    label: 'The decorator and its options',
    summary:
      "`@Deprecated({ since, removeIn, use?, deprecatedAt?, sunset? })` marks a class or a public member that will be removed: the version that deprecated it, the first version without it, and what to use instead. Keep the JSDoc `@deprecated` tag next to it: only the tag makes the editor strike a use through, while the decorator is what the running code, the API document and the tools read. It goes on a class, a method, a getter, a setter, an accessor or a field, once per target. A subclass of a deprecated class is not deprecated itself; a deprecated member stays deprecated in a subclass. `since` and `removeIn` are `major.minor` or `major.minor.patch` (`2.4`, `2.6.1`), and `removeIn` comes after `since` (`3.0` and `3.0.0` are the same version). `use` names the replacement: a class or member (`OrderService.place`), an FQN, or the path of a route (`/v2/orders`); leave it out when nothing replaces it. `deprecatedAt` and `sunset` are days, `YYYY-MM-DD` in UTC, that a route sends as headers (below); `sunset` comes after `deprecatedAt`. Both are optional: an object deprecated by versions only still warns and is still marked in the API document, it sends no header. `@leyyo/doc` has an older decorator of the same name for the OpenAPI document, `Deprecated(reason?)`, deprecated itself since 2.0.17 (below); a file that still imports both gives one of them another name (`import { Deprecated as DocDeprecated } from '@leyyo/doc'`).",
    examples: [
      {
        id: 'deprecating-decorator',
        title: 'The old way to start a rental',
        intro:
          'The rentals service of Velo renames `create` to `start` in 2.4 and removes `create` in 3.0; the first version of its list route goes away on 1 June 2027.',
        source: SOURCE,
        kind: 'code',
        result:
          'a call of `create` still works and warns once, naming `RentalService.start`; the list route of `RentalsV1` sends `Deprecation`, `Sunset` and `Link` headers; both are listed by `deprecations.list()`.',
        code: `// src/rentals/rental.service.ts
import { Deprecated, Fqn, Injectable } from '@leyyo/core';

@Fqn(FQN.of('RentalService'))
@Injectable()
export class RentalService {
  /** @deprecated Use start; removed in 3.0. */
  @Deprecated({ since: '2.4', removeIn: '3.0', use: 'RentalService.start' })
  create(input: RentalInput): Promise<Rental> {
    return this.start(input);
  }

  start(input: RentalInput): Promise<Rental> { /* ... */ }
}

// src/rentals/rentals-v1.controller.ts
@Fqn(FQN.of('RentalsV1'))
@Injectable()
export class RentalsV1 {
  @Deprecated({ since: '2.4', removeIn: '3.0', use: '/v2/rentals', deprecatedAt: '2026-12-01', sunset: '2027-06-01' })
  list(): Promise<RentalList> { /* ... */ }
}`,
      },
    ],
    nest: 'Only the JSDoc `@deprecated` tag, which the editor reads; nothing warns at run time, and `@ApiOperation({ deprecated: true })` of `@nestjs/swagger` marks a route in the document by hand.',
  },
  {
    id: 'checks',
    level: 'build',
    principles: ['fail-fast'],
    label: 'The six checks',
    summary:
      'The options are checked when the class is defined, as developer errors, so a wrong deprecation never ships: `leyyo.core.deprecated.invalid-version` (`since` or `removeIn` is not `major.minor[.patch]`: `v2`, `latest`), `leyyo.core.deprecated.removal-not-after` (`removeIn` is not after `since`), `leyyo.core.deprecated.invalid-date` (`deprecatedAt` or `sunset` is not a day `YYYY-MM-DD`, or not on the calendar: `2026-02-30`), `leyyo.core.deprecated.sunset-not-after` (`sunset` is not after `deprecatedAt`), `leyyo.core.deprecated.empty-use` (`use` is empty or blank) and `leyyo.core.deprecated.private-member` (the decorator is on a private member, which is removed without a notice). Versions are compared as numbers (`2.10` is after `2.9`).',
    examples: [
      {
        id: 'deprecating-checks',
        title: 'Deprecations that would mislead',
        intro:
          'Each class below is defined with a deprecation that is wrong; the definition throws, and the key of each developer error is printed. The last one, a leap day, passes.',
        source: SOURCE,
        kind: 'run',
        logs: false,
        code: `import { Deprecated } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';

// the key of the developer error a definition throws
const keyOf = (define: () => unknown): string => testTool.codeOf(define) ?? 'no error';
out('since v2', keyOf(() => {
  @Deprecated({ since: 'v2', removeIn: '3.0' }) class A {}
  return A;
}));
out('3.0 removed in 3.0.0', keyOf(() => {
  @Deprecated({ since: '3.0', removeIn: '3.0.0' }) class B {}
  return B;
}));
out('2.10 removed in 2.9', keyOf(() => {
  @Deprecated({ since: '2.10', removeIn: '2.9' }) class C {}
  return C;
}));
out('a blank use', keyOf(() => {
  @Deprecated({ since: '2.0', removeIn: '3.0', use: ' ' }) class D {}
  return D;
}));
out('a private member', keyOf(() => {
  class E {
    @Deprecated({ since: '2.0', removeIn: '3.0' }) #run(): number {
      return 1;
    }
    go(): number {
      return this.#run();
    }
  }
  return E;
}));
for (const day of ['2026-1-01', '01.12.2026', '2026-02-30', '2026-13-01']) {
  out(\`deprecatedAt \${day}\`, keyOf(() => {
    @Deprecated({ since: '2.0', removeIn: '3.0', deprecatedAt: day }) class F {}
    return F;
  }));
}
out('a sunset on deprecatedAt', keyOf(() => {
  @Deprecated({ since: '2.0', removeIn: '3.0', deprecatedAt: '2026-12-01', sunset: '2026-12-01' }) class G {}
  return G;
}));
out('29 February 2024, then 1 March', keyOf(() => {
  @Deprecated({ since: '2.0', removeIn: '3.0', deprecatedAt: '2024-02-29', sunset: '2024-03-01' }) class H {}
  return H;
}));`,
      },
    ],
    nest: 'Nothing to check: a JSDoc tag is a comment.',
  },
  {
    id: 'warning',
    level: 'build',
    label: 'The warning of a use',
    summary:
      'A use of a deprecated object is the developer warning `leyyo.core.deprecated.used`, once per object and process, naming the replacement and the line of the use (`where`), with `why`, `fix` and the address of its page. What counts as a use depends on what is deprecated: a method, getter, setter or accessor warns at a call, a read or a write; a class at an instance the container makes (`new` by hand is not seen); an error class at an error of that class made (not of a subclass); a DTO field at an input that carries the field (`parseInput`; the field is still read). Its params are `name` (the FQN, `<class FQN>.<member>` for a member), `since`, `removeIn` and `use`. The warning is written lazily, as deferred work (`backgroundWork.defer`; the work after the answer page, /work-after-the-answer/), so the use itself never waits for the logger. The warning names the deprecated object, not the code that uses it, so `@Suppress(key, reason)` silences it only on the deprecated class or member itself (a class suppression covers its members); to silence it in a whole application, list `leyyo.core.deprecated.used` in `suppress` of `WarningSettings` (the developer errors page, /developer-errors/).',
    examples: [
      {
        id: 'deprecating-warning',
        title: 'The old price API, used four ways',
        intro:
          'The pricing service of Velo deprecated a method, a getter, a service class, an error class and a field of its input. Each is used, some twice; each warns once. The messages of the warnings are printed sorted, and one warning in full.',
        source: SOURCE,
        kind: 'run',
        logs: false,
        code: `import { BaseError, Container, Deprecated, Dto, Field, Fqn, Injectable, logger, parseInput } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing'; // hide

const lines = logger.$testCapture(); // hide
@Fqn('velo.pricing.PriceService')
@Injectable()
class PriceService {
  @Deprecated({ since: '2.4', removeIn: '3.0', use: 'velo.pricing.PriceService.quote' })
  price(amount: number): number {
    return this.quote(amount);
  }
  @Deprecated({ since: '2.4', removeIn: '3.0' })
  get rate(): number {
    return this.quote(1);
  }
  quote(amount: number): number {
    return amount * 2;
  }
}

@Fqn('velo.pricing.OldPriceService')
@Deprecated({ since: '2.5', removeIn: '3.0', use: 'velo.pricing.PriceService' })
@Injectable()
class OldPriceService {}

@Fqn('velo.pricing.LockedError')
@Deprecated({ since: '2.6.1', removeIn: '3.0', use: 'velo.pricing.QuoteLockedError' })
class LockedError extends BaseError {}

@Fqn('velo.pricing.QuoteInput')
@Dto()
class QuoteInput {
  @Field('leyyo.core.PlainText') name!: string;
  @Deprecated({ since: '2.4', removeIn: '3.0', use: 'name' })
  @Field('leyyo.core.PlainText | undefined')
  title: string | undefined;
}

const service = new PriceService();
out('price(2), price(3)', [service.price(2), service.price(3)]);
out('rate', service.rate);
new Container({ classes: [OldPriceService] }).get(OldPriceService);
out('the error is made', new LockedError().name);
out('an input with title', parseInput({ name: 'a', title: 'b' }, QuoteInput));
parseInput({ name: 'c' }, QuoteInput); // no title: no use

// the warnings are written after the uses, as deferred work
const warnings = await testTool.until(() => { // hide
  const found = lines.filter((l) => l.error?.params?.['since'] !== undefined); // hide
  return found.length >= 5 ? found : undefined; // hide
}); // hide
await testTool.settle(10); // hide
out('warnings', lines.filter((l) => l.error?.params?.['since'] !== undefined).map((l) => l.error?.message).sort());
const one = warnings.find((w) => w.error?.params?.['name'] === 'velo.pricing.PriceService.price'); // hide
out('one warning', { level: one?.level, name: one?.error?.name, message: one?.error?.message, params: one?.error?.params });`,
      },
    ],
    nest: 'Nothing at run time; a deprecated method is found by reading the code or the editor’s strike-through.',
  },
  {
    id: 'deprecations',
    level: 'scale',
    label: 'What is deprecated: `deprecations.list` and `of`',
    summary:
      '`deprecations.list()` names every deprecated class and member of the classes loaded, each a `Deprecation`: its `fqn` (`<class FQN>.<member>` for a member, the class name without an FQN), its `kind` (`class`, `method`, `getter`, `field`, ...), and `since`, `removeIn`, `use`, `deprecatedAt` and `sunset` as given. It is meant for the manifest, the site and `leyyo doctor`. `deprecations.of(cls, member?)` gives the `DeprecatedOptions` of a class itself, or of a member declared on it or a parent; `undefined` when it is not deprecated, as for a subclass of a deprecated class.',
    examples: [
      {
        id: 'deprecating-list',
        title: 'What the next major removes',
        intro:
          'Before 3.0 the pricing team lists what is deprecated, to know what callers still have to move. A subclass of the deprecated error is not deprecated itself.',
        source: SOURCE,
        kind: 'run',
        logs: false,
        code: `import { BaseError, Deprecated, deprecations, Fqn, Injectable } from '@leyyo/core';

@Fqn('velo.pricing.PriceService')
@Injectable()
class PriceService {
  @Deprecated({ since: '2.4', removeIn: '3.0', use: 'velo.pricing.PriceService.quote' })
  price(amount: number): number {
    return amount * 2;
  }
  @Deprecated({ since: '2.4', removeIn: '3.0' })
  get rate(): number {
    return 2;
  }
}

@Fqn('velo.pricing.LockedError')
@Deprecated({ since: '2.6.1', removeIn: '3.0', use: 'velo.pricing.QuoteLockedError' })
class LockedError extends BaseError {}
class QuoteLockedError extends LockedError {}

out('list', deprecations.list().filter((d) => d.fqn.startsWith('velo.')).map((d) => [d.fqn, d.kind, d.since, d.removeIn, d.use]).sort());
out('of(PriceService, price)', deprecations.of(PriceService, 'price'));
out('of(PriceService) is undefined', deprecations.of(PriceService) === undefined);
out('of(QuoteLockedError) is undefined', deprecations.of(QuoteLockedError) === undefined);`,
      },
    ],
    nest: 'No list: a search for `@deprecated` in the sources.',
  },
  {
    id: 'headers',
    level: 'scale',
    label: 'The headers of a deprecated route',
    summary:
      '`deprecations.toHeaders(options)` gives the headers a route sends for its deprecation, by header name; a server calls it for a route’s options. `Deprecation` (RFC 9745) comes from `deprecatedAt`, at 00:00 UTC, as a Structured Fields date: `Deprecation: @<seconds>`, the seconds since the epoch (`@1796083200` for `2026-12-01`). `Sunset` (RFC 8594) comes from `sunset`, at 00:00 UTC, as an HTTP date (IMF-fixdate, RFC 9110 5.6.7): `Sunset: Tue, 01 Jun 2027 00:00:00 GMT`. `Link` (RFC 5829) comes from `use`, only when it is a path (starts with `/`): `Link: </v2/orders>; rel="successor-version"`. Only the days given become headers: a `sunset` alone sends `Sunset` alone, and an object deprecated by versions only sends none. A `use` that names a class or member is no address and sends no `Link`; neither does a path with a space, `<`, `>` or `"`. An HTTP server merges the `Link` with a `Link` header of its own (a comma-separated list) rather than replacing it. The three standards are on the standards page (/standards/).',
    examples: [
      {
        id: 'deprecating-headers',
        title: 'The first version of the rentals list, going away',
        intro:
          'Partners still call `GET /v1/rentals`. From 1 December 2026 it is deprecated, on 1 June 2027 it goes away, and `/v2/rentals` replaces it; its `find` names a class as its replacement and has a sunset only.',
        source: SOURCE,
        kind: 'run',
        logs: false,
        code: `import { Deprecated, deprecations, Fqn, Injectable } from '@leyyo/core';

@Fqn('velo.rentals.RentalsV1')
@Injectable()
class RentalsV1 {
  @Deprecated({ since: '2.4', removeIn: '3.0', use: '/v2/rentals', deprecatedAt: '2026-12-01', sunset: '2027-06-01' })
  list(): number {
    return 1;
  }
  @Deprecated({ since: '2.4', removeIn: '3.0', use: 'RentalsV2.find', sunset: '2027-06-01' })
  find(): number {
    return 2;
  }
}

const list = deprecations.of(RentalsV1, 'list');
out('list', deprecations.toHeaders(list!));
out('@1796083200 is', new Date(1796083200 * 1000).toISOString());
// a name is no address: no Link; only the day given becomes a header
out('find', deprecations.toHeaders(deprecations.of(RentalsV1, 'find')!));
out('versions only', deprecations.toHeaders({ since: '2.4', removeIn: '3.0', use: '/v2/rentals' }));`,
      },
    ],
    nest: 'Headers set by hand in each controller, or an interceptor of your own; nothing ties them to the deprecation.',
  },
  {
    id: 'routes',
    level: 'scale',
    label: 'Deprecated routes: the headers of every answer',
    summary:
      "A route whose handler method or controller class carries `@Deprecated` of `@leyyo/core` says so in every answer: `@leyyo/server` sends the headers of `deprecations.toHeaders` with each answer of the route, its errors included (a refused input with its 422, an error of the handler, the answer of an error filter). `Deprecation` (RFC 9745) and `Sunset` (RFC 8594) carry the days; `Link` carries the successor, its relation `successor-version` from RFC 5829 and the header itself from RFC 8288. Only the days given are sent: `deprecatedAt` alone sends `Deprecation` alone, `sunset` alone `Sunset` alone, and a deprecation by versions only sends no header, not even `Link`; the warning `leyyo.core.deprecated.used` and the `deprecated: true` of the OpenAPI document still mark it. A `use` that names a class or a member is no address and sends no `Link`. The method’s `@Deprecated` wins over the class’s as a whole: a method deprecated with `sunset` only, in a class deprecated with `deprecatedAt`, sends `Sunset` and not `Deprecation`; a deprecated class covers every route whose method is not deprecated itself. A controller that extends its contract (`class OrderController extends OrderApi`) takes the deprecation of a method declared on the contract, but not the contract class’s own, since a subclass of a deprecated class is not deprecated: put a class-wide `@Deprecated` on the controller class. A `Link` the handler set itself (`setHeader('link', ...)` of `HTTP_RESPONSE`) is kept: the successor joins it in one `Link` header, a comma-separated list (RFC 9110 5.3), whatever the case of the name the handler used; a `Deprecation` or `Sunset` the handler set is replaced by the route’s own. The headers are read once per route, when it is mounted; a lazy controller’s when its class loads, so its first call carries them already (a lazy load that fails answers the hidden 500 without them). A request no route took (404, 405) carries none. The OpenAPI document of `@leyyo/doc-openapi` marks such an operation `deprecated: true` (the method’s wins over the class’s there too) and, with `deprecatedAt` or `sunset`, describes the headers it sends on every response, its errors included, each a `string` with its value as `example`; only the headers the route sends are described (the API documents page, /api-docs/).",
    examples: [
      {
        id: 'deprecating-routes',
        title: 'The partners who still call the first rentals API',
        intro:
          'Partners still call `GET /v1/rentals/:rentalId` of Velo. It is deprecated from 1 December 2026, goes away on 1 June 2027, and `/v2/rentals` replaces it. Every answer says so: a found rental, a locked one, an id that is not a number, and one whose handler adds a `Link` of its own. The list route is deprecated by versions only, and a legacy controller as a whole, naming a class as its replacement.',
        source: 'server-mono workspaces/base/README.md "Deprecated routes"; test server-t417',
        kind: 'run',
        logs: false,
        code: `import { ConflictError, defineNamespace, Deprecated, ErrorDef, Field, Fqn, Input, Output, type HandlerContext } from '@leyyo/core';
import { config } from '@leyyo/core'; // hide
import { testTool } from '@leyyo/core/testing'; // hide
import { Get, Path } from '@leyyo/common-http';
import { Controller, HTTP_RESPONSE, httpServer, MemoryHttpProvider } from '@leyyo/server';
import { Public } from '@leyyo/security';

const FQN = defineNamespace('velo.rentals');

@ErrorDef(FQN, { message: 'Rental {{rentalId}} is locked' })
class RentalLockedError extends ConflictError {}

class RentalIdDto {
  @Path() @Field('leyyo.core.Integer') rentalId!: number;
}

@Fqn('velo.rentals.RentalsV1Controller')
@Public() // open on purpose; a route without security is closed in production
@Controller({ path: '/v1/rentals' })
class RentalsV1Controller {
  /** @deprecated Use GET /v2/rentals/:rentalId; removed in 3.0. */
  @Get('/:rentalId')
  @Deprecated({ since: '2.4', removeIn: '3.0', use: '/v2/rentals', deprecatedAt: '2026-12-01', sunset: '2027-06-01' })
  @Input(RentalIdDto)
  @Output('number')
  one(input: RentalIdDto, ctx?: HandlerContext): number {
    if (input.rentalId === 9) throw new RentalLockedError({ rentalId: input.rentalId });
    if (input.rentalId === 7) ctx?.find(HTTP_RESPONSE)?.setHeader('link', '</v1/rentals/7/bikes>; rel="bikes"');
    return input.rentalId;
  }

  // deprecated by versions only: the warning and the document mark it, no header goes
  @Get()
  @Deprecated({ since: '2.4', removeIn: '3.0', use: 'RentalsV1Controller.one' })
  @Output('number[]')
  list(): number[] {
    return [1];
  }
}

@Fqn('velo.rentals.LegacyController')
@Deprecated({ since: '2.4', removeIn: '3.0', use: 'RentalsV1Controller', deprecatedAt: '2026-12-01' })
@Public()
@Controller({ path: '/legacy' })
class LegacyController {
  @Get()
  @Output('string')
  list(): string {
    return 'legacy';
  }
}

config.load({ sources: [testTool.source()] }); // hide
const memory = MemoryHttpProvider.create().http({ contextPath: 'rentals-api' }).attach();
httpServer.mount({ controllers: [RentalsV1Controller, LegacyController] });

const headersOf = async (path: string) => {
  const reply = await memory.inject({ method: 'GET', path });
  return { status: reply.status, Deprecation: reply.headers['Deprecation'], Sunset: reply.headers['Sunset'], Link: reply.headers['Link'] };
};
out('a found rental', await headersOf('/rentals-api/v1/rentals/5'));
out('a locked rental', await headersOf('/rentals-api/v1/rentals/9'));
out('an id that is no number', await headersOf('/rentals-api/v1/rentals/x'));
out('the handler’s own Link, joined', await headersOf('/rentals-api/v1/rentals/7'));
out('versions only', await headersOf('/rentals-api/v1/rentals'));
out('a deprecated controller', await headersOf('/rentals-api/legacy'));`,
      },
      {
        id: 'deprecating-openapi',
        title: 'The operation in the OpenAPI document',
        intro:
          'What the OpenAPI document of the rentals service says of `GET /v1/rentals/{rentalId}`.',
        source: 'doc-mono workspaces/openapi/README.md',
        kind: 'code',
        result:
          'every response of the operation, the 422 of its input and the errors of its `@Throws` included, describes the same three headers; `GET /v1/rentals`, deprecated by versions only, is `deprecated: true` with no header.',
        code: `"/v1/rentals/{rentalId}": {
  "get": {
    "deprecated": true,
    "responses": {
      "200": {
        "headers": {
          "Deprecation": { "description": "The operation is deprecated since this time (RFC 9745)", "schema": { "type": "string" }, "example": "@1796083200" },
          "Sunset": { "description": "The operation stops working at this time (RFC 8594)", "schema": { "type": "string" }, "example": "Tue, 01 Jun 2027 00:00:00 GMT" },
          "Link": { "description": "What replaces the operation, rel=\\"successor-version\\" (RFC 8288)", "schema": { "type": "string" }, "example": "</v2/rentals>; rel=\\"successor-version\\"" }
        }
      }
    }
  }
}`,
      },
    ],
    nest: '`@ApiOperation({ deprecated: true })` of `@nestjs/swagger` marks the document by hand; the headers are set in each controller or an interceptor of your own, and the document does not describe them.',
  },
  {
    id: 'next',
    level: 'scale',
    label: 'What comes next',
    summary:
      "The route headers of `@leyyo/server` and the `deprecated: true` of the OpenAPI document are built on `@Deprecated`. The deprecated values of a literal or an enum reach the schemas too: `defineLiteral(Items, fqn, { deprecated: { value: { since, removeIn, use? } } })` (`defineEnum` the same) keeps every value in its `enum` and lists the deprecated ones in `x-deprecated-values`, with a line in the description, and samples never pick them (the README of `@leyyo/doc`; the API documents page). Config keys that are deprecated by other means come later. `@Deprecated(reason?)` of `@leyyo/doc` is deprecated itself (since 2.0.17, removed in 3.0; its first use warns `leyyo.core.deprecated.used`): on a route, `import { Deprecated } from '@leyyo/core'` replaces it; on a DTO class or field it stays until 3.0, since only it marks the schema `deprecated: true` today (core’s warns when an input carries the field, but the schema does not say so yet).",
    examples: [],
    nest: 'No counterpart.',
  },
];
