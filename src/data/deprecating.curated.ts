/**
 * The deprecating an API page (`/deprecating-an-api/`): everything that marks what will be removed
 * and what reads the marks. `@Deprecated` of `@leyyo/core` on a class or a public member (methods,
 * getters, setters, accessors, DTO fields, config fields), the deprecated values of `defineLiteral`
 * and `defineEnum`, the old config keys of `@Alias(old, { deprecated })`; their checks and the
 * warning of a use; `deprecations`; the headers of a deprecated route (RFC 9745, RFC 8594, RFC
 * 8288 with RFC 5829); the OpenAPI and AsyncAPI documents of leyyo/doc-mono; the `deprecations`
 * list of the manifest, the build's warning where the decorator and the JSDoc tag disagree, the
 * `## Deprecated` section of `llms.md` and the ledger of removed objects, `leyyo.removed.json`
 * (leyyo/cli-mono). Each example's code is shown as it is
 * written here and run as it is by `npm run examples:generate deprecating`
 * (`commands/examples.cjs`), each in a process of its own (`isolate`: a warning is written once
 * per process), adapted from the tests common-t1546, common-t1547, common-t1551, common-t1552,
 * common-t1562 to common-t1565 (leyyo/common-mono), server-t417 (leyyo/server-mono), doc-t161,
 * doc-t162 (leyyo/doc-mono) and cli-t570 to cli-t574, cli-t577 (leyyo/cli-mono); its outputs go into
 * `deprecating.generated.json`. The objects the packages deprecate are listed by `/deprecations/`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

const SOURCE = 'common-mono workspaces/core/README.md "Deprecating an API"; use case common-u1560';

/** Writes the files of a package into a new temporary folder and answers it (hidden lines). */
const PACKAGE = `// hide-start
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
function packageOf(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'velo-'));
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), text);
  }
  return dir;
}
// hide-end`;

/** Every place a deprecation goes: what counts as its use, and what the API documents say. */
export const DEPRECATION_PLACES: readonly {
  readonly where: string;
  readonly mark: string;
  readonly use: string;
  readonly documents: string;
  readonly section: string;
}[] = [
  {
    where: 'a method, getter, setter or accessor',
    mark: '`@Deprecated`',
    use: 'a call, a read or a write',
    documents: 'a handler: its operation is `deprecated: true` (OpenAPI and AsyncAPI)',
    section: 'warning',
  },
  {
    where: 'a class: a service, a controller, any class the container makes',
    mark: '`@Deprecated`',
    use: 'an instance the container makes (`new` by hand is not seen)',
    documents: 'a controller: every route whose method is not deprecated itself',
    section: 'warning',
  },
  {
    where: 'an error class',
    mark: '`@Deprecated`',
    use: 'an error of that class made (not of a subclass)',
    documents: '–',
    section: 'warning',
  },
  {
    where: 'a DTO class',
    mark: '`@Deprecated`',
    use: '–',
    documents: 'its schema is `deprecated: true`',
    section: 'documents',
  },
  {
    where: 'a DTO field',
    mark: '`@Deprecated`',
    use: 'an input that carries the field (it is still read)',
    documents: 'the field’s schema is `deprecated: true`',
    section: 'documents',
  },
  {
    where: 'a field of a `@Config` section',
    mark: '`@Deprecated`',
    use: 'a config key that sets it (it is still read)',
    documents: '–',
    section: 'config',
  },
  {
    where: 'a value of a literal or an enum',
    mark: '`defineLiteral(..., { deprecated })`, `defineEnum` the same',
    use: 'an input or a config value that carries it (it is still taken)',
    documents: '`x-deprecated-values` next to the `enum`',
    section: 'values',
  },
  {
    where: 'an old name of a config key',
    mark: '`@Alias(old, { deprecated })`',
    use: 'the old key, when it is the one that gives the value',
    documents: '–',
    section: 'config',
  },
  {
    where: 'a route (a handler method or its controller)',
    mark: '`@Deprecated` with `deprecatedAt` / `sunset`',
    use: 'every answer carries `Deprecation`, `Sunset`, `Link`',
    documents: 'every response describes the headers',
    section: 'routes',
  },
];

export const DEPRECATING_SECTIONS: readonly PiiSink[] = [
  {
    id: 'decorator',
    level: 'build',
    label: 'The decorator and its options',
    summary:
      "`@Deprecated({ since, removeIn, use?, deprecatedAt?, sunset? })` marks a class or a public member that will be removed: the version that deprecated it, the first version without it, and what to use instead. Keep the JSDoc `@deprecated` tag next to it: only the tag makes the editor strike a use through, while the decorator is what the running code, the API document and the tools read. It goes on a class, a method, a getter, a setter, an accessor or a field, once per target: a service or a controller and their methods, an error class, a DTO class or field, a field of a `@Config` section. A subclass of a deprecated class is not deprecated itself; a deprecated member stays deprecated in a subclass. Two more marks take the same options: a value of a literal or an enum (`defineLiteral(..., { deprecated })`, below) and an old name of a config key (`@Alias(old, { deprecated })`, below). `since` and `removeIn` are `major.minor` or `major.minor.patch` (`2.4`, `2.6.1`), and `removeIn` comes after `since` (`3.0` and `3.0.0` are the same version). `use` names the replacement: a class or member (`OrderService.place`), an FQN, or the path of a route (`/v2/orders`); leave it out when nothing replaces it. `deprecatedAt` and `sunset` are days, `YYYY-MM-DD` in UTC, that a route sends as headers (below); `sunset` comes after `deprecatedAt`. Both are optional: an object deprecated by versions only still warns and is still marked in the API document, it sends no header. `@leyyo/doc` has an older decorator of the same name for the API documents, `Deprecated(reason?)`, deprecated itself since 2.0.17 (below); a file that still imports both gives one of them another name (`import { Deprecated as DocDeprecated } from '@leyyo/doc'`). The table at the top of the page lists every place and what reads it.",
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
      'The options are checked when the class is defined, as developer errors, so a wrong deprecation never ships: `leyyo.core.deprecated.invalid-version` (`since` or `removeIn` is not `major.minor[.patch]`: `v2`, `latest`), `leyyo.core.deprecated.removal-not-after` (`removeIn` is not after `since`), `leyyo.core.deprecated.invalid-date` (`deprecatedAt` or `sunset` is not a day `YYYY-MM-DD`, or not on the calendar: `2026-02-30`), `leyyo.core.deprecated.sunset-not-after` (`sunset` is not after `deprecatedAt`), `leyyo.core.deprecated.empty-use` (`use` is empty or blank) and `leyyo.core.deprecated.private-member` (the decorator is on a private member, which is removed without a notice). Versions are compared as numbers (`2.10` is after `2.9`). The deprecated values of a literal or an enum and the options of `@Alias` are checked the same way, and a deprecated value that is not one of the values of its literal is `leyyo.core.deprecated.unknown-value` (the values section below).',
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
  @Deprecated({ since: 'v2', removeIn: '3.0' })
  class A {}
  return A;
}));
out('3.0 removed in 3.0.0', keyOf(() => {
  @Deprecated({ since: '3.0', removeIn: '3.0.0' })
  class B {}
  return B;
}));
out('2.10 removed in 2.9', keyOf(() => {
  @Deprecated({ since: '2.10', removeIn: '2.9' })
  class C {}
  return C;
}));
out('a blank use', keyOf(() => {
  @Deprecated({ since: '2.0', removeIn: '3.0', use: ' ' })
  class D {}
  return D;
}));
out('a private member', keyOf(() => {
  class E {
    @Deprecated({ since: '2.0', removeIn: '3.0' })
    #run(): number {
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
    @Deprecated({ since: '2.0', removeIn: '3.0', deprecatedAt: day })
    class F {}
    return F;
  }));
}
out('a sunset on deprecatedAt', keyOf(() => {
  @Deprecated({ since: '2.0', removeIn: '3.0', deprecatedAt: '2026-12-01', sunset: '2026-12-01' })
  class G {}
  return G;
}));
out('29 February 2024, then 1 March', keyOf(() => {
  @Deprecated({ since: '2.0', removeIn: '3.0', deprecatedAt: '2024-02-29', sunset: '2024-03-01' })
  class H {}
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
      'A use of a deprecated object is the developer warning `leyyo.core.deprecated.used`, once per object and process, naming the replacement and the line of the use (`where`), with `why`, `fix` and the address of its page. What counts as a use depends on what is deprecated: a method, getter, setter or accessor warns at a call, a read or a write; a class at an instance the container makes (`new` by hand is not seen); an error class at an error of that class made (not of a subclass); a DTO field at an input that carries the field (`parseInput`; the field is still read); a config field at a config key that sets it; a value of a literal or an enum at an input or a config value that carries it; an old config key of `@Alias` when it is the one read (the sections below). Its params are `name` (the FQN, `<class FQN>.<member>` for a member), `since`, `removeIn` and `use`. The warning is written lazily, as deferred work (`backgroundWork.defer`; the work after the answer page, /work-after-the-answer/), so the use itself never waits for the logger. The warning names the deprecated object, not the code that uses it, so `@Suppress(key, reason)` silences it only on the deprecated class or member itself (a class suppression covers its members); to silence it in a whole application, list `leyyo.core.deprecated.used` in `suppress` of `WarningSettings` (the developer errors page, /developer-errors/).',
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
  @Field('leyyo.core.PlainText')
  name!: string;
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
    id: 'values',
    level: 'build',
    label: 'Values of a literal or an enum',
    summary:
      "`defineLiteral(values, fqn, { deprecated })` and `defineEnum(target, fqn, { deprecated })` name the values that still work but are going away, by value (its text for a number), each with the options of `@Deprecated`: `{ deprecated: { 'legacy-hold': { since: '2.4', removeIn: '3.0', use: 'on-hold' } } }`. A deprecated value stays in the list of values until `removeIn` and is still taken. An input that carries it (a call through `parseInput`, a config value) warns once per value and process with `leyyo.core.deprecated.used`, naming `<literal FQN>#<value>` and what to send instead; a key or an `alt` spelling that reaches the value warns the same, and an output never warns. Each value’s options are checked like those of `@Deprecated`, and a deprecated value that is not one of the values (a typo, or a value removed already) is the developer error `leyyo.core.deprecated.unknown-value`. `deprecations.list()` names each value `<literal FQN>#<value>` (kind `literal-value`); the API documents list them in `x-deprecated-values` (below), and their samples never pick them.",
    examples: [
      {
        id: 'deprecating-values',
        title: 'A rental on hold, the old way',
        intro:
          'Velo replaces the hold status `legacy-hold` by `on-hold` in 2.4 and removes it in 3.0; `held` is an old spelling of it. The fax channel of its notices goes too, with nothing in its place. Old clients still send both.',
        source:
          'common-mono workspaces/core/test/deprecated-input.test.ts; tests common-t1562, common-t1563',
        kind: 'run',
        logs: false,
        code: `import { cast, defineEnum, defineLiteral, deprecations, Dto, Field, logger, parseInput } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';

const lines = logger.$testCapture(); // hide
// leyyo-define:literal
const ITEMS = ['active', 'on-hold', 'legacy-hold'] as const;
type RentalHold = (typeof ITEMS)[number];
const RentalHoldItems: readonly [RentalHold, ...RentalHold[]] = ITEMS;
defineLiteral(RentalHoldItems, 'velo.rentals.RentalHold', {
  alt: { held: 'legacy-hold' },
  deprecated: { 'legacy-hold': { since: '2.4', removeIn: '3.0', use: 'on-hold' } },
});

// from the SDK of the notice provider: not ours to turn into a literal
enum NoticeChannel {
  Mail = 'mail',
  Fax = 'fax',
}
defineEnum(NoticeChannel, 'velo.rentals.NoticeChannel', { deprecated: { fax: { since: '2.1', removeIn: '3.0' } } });

@Dto()
class HoldInput {
  @Field('velo.rentals.RentalHold')
  status!: RentalHold;

  @Field('velo.rentals.NoticeChannel | undefined')
  channel: NoticeChannel | undefined;
}

out('legacy-hold', parseInput({ status: 'legacy-hold' }, HoldInput));
out('held and fax', parseInput({ status: 'held', channel: 'fax' }, HoldInput));
parseInput({ status: 'active', channel: 'mail' }, HoldInput); // current values: no warning
cast('legacy-hold', 'velo.rentals.RentalHold', { side: 'output' }); // an output: no warning

// one warning per value, however often it came
await testTool.until(() => lines.filter((l) => l.error?.params?.['since'] !== undefined).length >= 2 || undefined); // hide
await testTool.settle(10); // hide
out('warnings', lines.filter((l) => l.error?.params?.['since'] !== undefined).map((l) => l.error?.message).sort());
out('list', deprecations.list().filter((d) => d.kind === 'literal-value' && d.fqn.startsWith('velo.')).map((d) => [d.fqn, d.since, d.removeIn, d.use]));

// a deprecated value must be one of the values
out('a typo', testTool.codeOf(() => {
  defineLiteral(['city', 'cargo'], 'velo.rentals.BikeKind', { deprecated: { cargoo: { since: '2.0', removeIn: '3.0' } } as never });
}));`,
      },
    ],
    nest: '`@IsEnum` of class-validator takes every value or none; a value going away is a comment, and nothing warns when a client still sends it. `@ApiProperty({ deprecated: true })` marks the whole property, never one value.',
  },
  {
    id: 'config',
    level: 'build',
    label: 'Config fields and renamed keys',
    summary:
      '`@Deprecated` on a field of a `@Config` section warns once when the config sets it, naming the key and what to set instead (`The config key MAIL_SERVER sets velo.mail.MailConfig.server, which is deprecated since 2.4 and removed in 3.0; use host`); an unset key does not warn, and the value is still read. A renamed key keeps its old name with `@Alias(old, { deprecated })`, the options last (`ConfigAliasOptions`): the old key is still read, and when it is the one that gives the field its value it warns once, naming the field’s own key (or `use`) as the new name; the new key never warns. A deprecated value of a literal in the config warns as an input does. The options of `@Alias` are checked like those of `@Deprecated` when the class is defined. `deprecations.list()` names the field `<config FQN>.<field>` (kind `field`) and each old key `<config FQN>.<field>#<KEY>` (kind `config-alias`). The warnings are written at the load of the config, so a service that still runs with old keys says so at its start (the config page, /config/#define).',
    examples: [
      {
        id: 'deprecating-config',
        title: 'The mail settings of an old deployment',
        intro:
          'Velo’s mail section renamed `MAIL_SERVER` to `MAIL_HOST` (a new field, `host`) and `MAIL_TIMEOUT` to `MAIL_TIMEOUT_MS` in 2.4 and 2.5. A new deployment sets the new keys; an old one still sets the old ones.',
        source:
          'common-mono workspaces/core/test/deprecated-input.test.ts; tests common-t1564, common-t1565',
        kind: 'run',
        logs: false,
        code: `import { Alias, Config, config, Deprecated, deprecations, Field, logger } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';

const lines = logger.$testCapture(); // hide
@Config('velo.mail.MailConfig', { prefix: 'MAIL' })
class MailConfig {
  @Field('leyyo.core.PlainText | undefined')
  host: string | undefined;

  /** @deprecated Use host; removed in 3.0. */
  @Deprecated({ since: '2.4', removeIn: '3.0', use: 'host' })
  @Field('leyyo.core.PlainText | undefined')
  server: string | undefined;

  @Field('leyyo.core.Integer')
  @Alias('MAIL_TIMEOUT', { deprecated: { since: '2.5', removeIn: '3.0' } })
  timeoutMs = 1000;
}

// a new deployment: no warning
config.load({ sources: [testTool.source({ MAIL_HOST: 'smtp.velo.test', MAIL_TIMEOUT_MS: '5000' }, 'env')] });
out('new keys', config.get(MailConfig));
await testTool.settle(10); // hide
out('warnings of the new keys', lines.filter((l) => l.error?.params?.['since'] !== undefined).length);

// an old deployment
config.$testReset(); // hide
config.load({ sources: [testTool.source({ MAIL_SERVER: 'smtp.velo.test', MAIL_TIMEOUT: '8000' }, 'env')] });
out('old keys', config.get(MailConfig));
await testTool.until(() => lines.filter((l) => l.error?.params?.['since'] !== undefined).length >= 2 || undefined); // hide
await testTool.settle(10); // hide
out('warnings', lines.filter((l) => l.error?.params?.['since'] !== undefined).map((l) => l.error?.message).sort());
out('list', deprecations.list().filter((d) => d.fqn.startsWith('velo.mail.')).map((d) => [d.fqn, d.kind, d.since, d.removeIn, d.use]));`,
      },
    ],
    nest: "`ConfigService.get('MAIL_HOST') ?? ConfigService.get('MAIL_SERVER')` by hand at every read; nothing tells the operators that the old key is still set.",
  },
  {
    id: 'deprecations',
    level: 'scale',
    label: 'What is deprecated: `deprecations.list` and `of`',
    summary:
      '`deprecations.list()` names every deprecated object loaded, each a `Deprecation`: its `fqn`, its `kind` (`DeprecationKind`) and `since`, `removeIn`, `use`, `deprecatedAt` and `sunset` as given. A class is named by its FQN (its class name without one), a member `<class FQN>.<member>` (kind `method`, `getter`, `setter`, `accessor` or `field`), a value of a literal or an enum `<literal FQN>#<value>` (kind `literal-value`), an old config key `<config FQN>.<field>#<KEY>` (kind `config-alias`). It is meant for the manifest, the site and `leyyo doctor`; the manifest of a package records the same list from its sources, without running them (the build section below), and the deprecated objects page (/deprecations/) lists those of every package. `deprecations.of(cls, member?)` gives the `DeprecatedOptions` of a class itself, or of a member declared on it or a parent; `undefined` when it is not deprecated, as for a subclass of a deprecated class. A class with a class decorator is listed from its definition on; a class whose only decorators are on members (a plain class with a `@Deprecated()` method) is linked by its members, so it is listed from its first instance on (a static member: from its definition), and one never made is not listed. Nothing is reported at the start: `deprecations.log()` writes the list as one `info` line of the logger `leyyo.core.Deprecations` (`deprecated objects`, with `count` and `items`; nothing when nothing is deprecated), and `memberOnlyReport.log()` one of `leyyo.core.MemberOnlyReport` (`member-only classes not linked`, with `count` and `classes`) for the classes the manifests of the application and its packages name with a member `@Deprecated()` that were never linked (`memberOnlyReport.unlinked()` gives the list). Only the application calls them, in an `@OnReady()` hook for example; without the call the start reads no manifest and writes no line, whatever the log level.',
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
  @Path()
  @Field('leyyo.core.Integer')
  rentalId!: number;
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
    ],
    nest: '`@ApiOperation({ deprecated: true })` of `@nestjs/swagger` marks the document by hand; the headers are set in each controller or an interceptor of your own, and the document does not describe them.',
  },
  {
    id: 'documents',
    level: 'scale',
    label: 'The OpenAPI and AsyncAPI documents',
    summary:
      'The documents of leyyo/doc-mono read the same marks, so a client generated from them knows what goes away. In OpenAPI (`@leyyo/doc-openapi`), a route whose handler method or controller class carries `@Deprecated` is `deprecated: true`, the method’s winning over the class’s, and with `deprecatedAt` or `sunset` every response of it, its errors included, describes the headers the server sends, each a `string` with its value as `example`; only the headers the route sends are described. The versions of one method and path are one operation, `deprecated: true` only when every version is; otherwise `x-leyyo.versions` marks the deprecated versions and a deprecation header says which versions send it. In both documents a DTO class marked `@Deprecated` has `deprecated: true` in its schema, and so has a field marked `@Deprecated` (declared on the DTO or a parent); a field of a deprecated DTO is not marked by that, nor is a DTO by a deprecated field. A literal or an enum keeps every value in its `enum` and lists the deprecated ones next to it in `x-deprecated-values` (`DEPRECATED_VALUES_KEYWORD` of `@leyyo/doc`; `{ value, since, removeIn, use? }`, in the order of the values), with a line of its description that viewers show (`Deprecated values: "legacy-hold" (since 2.4, removed in 3.0; use on-hold)`), since JSON Schema has `deprecated` only for a whole schema; samples never pick such a value unless only such values are left. In AsyncAPI (`@leyyo/doc-asyncapi`), a sending or reading method or an `@OnMessage` handler carrying `@Deprecated` makes its operations `deprecated: true`; there only the method’s own mark counts, not its class’s. `@Deprecated(reason?)` of `@leyyo/doc` marks all of these too, without headers (the last section). The API documents page (/api-docs/) has the rest of the documents.',
    examples: [
      {
        id: 'deprecating-schemas',
        title: 'A rental DTO with a field going away',
        intro:
          'Velo’s rental answer replaces `street` by an `address` in 2.4; the whole `LegacyRental` answer goes in 3.0. Its `hold` field has a literal with a deprecated value. These are the schemas both documents write for them, made by `SchemaBuilder` of `@leyyo/doc`, which the OpenAPI and AsyncAPI documents use.',
        source:
          'doc-mono workspaces/base/README.md "JSON Schema"; tests doc-t161, doc-t162, doc-t155',
        kind: 'run',
        logs: false,
        code: `import { defineLiteral, Deprecated, Field, Fqn } from '@leyyo/core';
import { SchemaBuilder } from '@leyyo/doc';

// leyyo-define:literal
const ITEMS = ['active', 'on-hold', 'legacy-hold'] as const;
type RentalHold = (typeof ITEMS)[number];
const RentalHoldItems: readonly [RentalHold, ...RentalHold[]] = ITEMS;
defineLiteral(RentalHoldItems, 'velo.rentals.RentalHold', {
  deprecated: { 'legacy-hold': { since: '2.4', removeIn: '3.0', use: 'on-hold' } },
});

/** @deprecated Use velo.rentals.Rental; removed in 3.0. */
@Fqn('velo.rentals.LegacyRental')
@Deprecated({ since: '2.4', removeIn: '3.0', use: 'velo.rentals.Rental' })
class LegacyRentalDto {
  @Field('leyyo.core.PlainText')
  id!: string;
}

@Fqn('velo.rentals.Rental')
class RentalDto {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('velo.rentals.RentalHold')
  hold!: RentalHold;
  /** @deprecated Use address; removed in 3.0. */
  @Deprecated({ since: '2.4', removeIn: '3.0', use: 'address' })
  @Field('leyyo.core.PlainText | undefined')
  street?: string;
}

const schemas = new SchemaBuilder();
schemas.of(LegacyRentalDto);
schemas.of(RentalDto);
out('LegacyRental', schemas.defs['velo.rentals.LegacyRental']);
out('Rental', schemas.defs['velo.rentals.Rental']);`,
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
      {
        id: 'deprecating-asyncapi',
        title: 'An event handler going away, in the AsyncAPI document',
        intro:
          'Velo’s billing listener handled `rentals.rental-created` in `created`; in 2.4 `started` takes its place and `created` goes in 3.0. The whole `LegacyListener` class is deprecated, but not its method.',
        source: 'doc-mono workspaces/asyncapi/README.md',
        kind: 'run',
        logs: false,
        code: `import { config, Deprecated, Field, Fqn, Input, Output } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing'; // hide
import { Listener, OnEvent } from '@leyyo/broker';
import { AsyncApiProvider } from '@leyyo/doc-asyncapi';

@Fqn('velo.billing.RentalCreated')
class RentalCreatedDto {
  @Field('leyyo.core.PlainText')
  rentalId!: string;
}

@Fqn('velo.billing.BillingListener')
@Listener()
class BillingListener {
  /** @deprecated Use started; removed in 3.0. */
  @Deprecated({ since: '2.4', removeIn: '3.0', use: 'BillingListener.started' })
  @OnEvent('rentals.rental-created')
  @Input(RentalCreatedDto)
  @Output('undefined')
  created(_event: RentalCreatedDto): Promise<void> {
    return Promise.resolve();
  }
}

/** @deprecated Use BillingListener; removed in 3.0. */
@Fqn('velo.billing.LegacyListener')
@Deprecated({ since: '2.4', removeIn: '3.0', use: 'BillingListener' })
@Listener()
class LegacyListener {
  @OnEvent('rentals.rental-ended')
  @Input(RentalCreatedDto)
  @Output('undefined')
  ended(_event: RentalCreatedDto): Promise<void> {
    return Promise.resolve();
  }
}

config.load({ sources: [testTool.source()] }); // hide
const doc = AsyncApiProvider.create().attach().document() as { operations: Record<string, { action: string; deprecated?: boolean }> };
out('BillingListener.created', doc.operations['BillingListener.created']);
out('LegacyListener.ended', doc.operations['LegacyListener.ended']);`,
      },
    ],
    nest: '`@ApiProperty({ deprecated: true })` and `@ApiOperation({ deprecated: true })` of `@nestjs/swagger`, by hand next to the code that should warn; one value of an enum cannot be marked, and the AsyncAPI side needs a library of its own.',
  },
  {
    id: 'build',
    level: 'scale',
    principles: ['single-source'],
    label: 'The manifest’s list, the build’s warning and llms.md',
    summary:
      'The manifest of every package (`dist/leyyo.manifest.json`, written by `leyyo-build manifest` of `@leyyo/build`, the manifest page /manifest/) has a `deprecations` list, read from the sources without running them, sorted by FQN, the same names `deprecations.list()` gives at run time: the classes and public members with `@Deprecated` of `@leyyo/core` (also renamed: `import { Deprecated as CoreDeprecated }`) or the JSDoc `@deprecated` tag, the deprecated values of `defineLiteral` / `defineEnum` and each old key of `@Alias(..., { deprecated })`. Each entry has `fqn`, `kind`, `since`, `removeIn`, `use`, `deprecatedAt` and `sunset` when they are written as string literals (a part written another way is missing, never guessed), its `file` and `line`, `isDecorated` (the decorator or the `deprecated` option) and, for a class or a member, `isTagged` (the JSDoc tag). A private member, and `@Deprecated` of another package (`@leyyo/doc`), are not read; a manifest of a package without deprecations has no such key. Both marks are needed: the decorator warns at run time, sends the route headers and gives the manifest its versions, while only the tag makes the editor strike a use through. Where only one is written, `leyyo-build manifest` prints a warning per object, `<file>:<line> warning: ...`, and still passes; for a missing tag it gives the exact text to add, from `since`, `removeIn` and `use`. Literal values and config keys have no JSDoc of their own and are never warned about. `deprecationWarnings.of(manifest)` of `@leyyo/build` gives the lines; an entry is a `ManifestDeprecation` of `@leyyo/cli-manifest`. `llms.md`, the documentation the build writes for coding agents, gets a `## Deprecated` section after the API, one line per object with its kind, versions, sunset and replacement, so an agent does not write new code on them. The build also keeps the ledger of removed objects (next section), whose line it prints after `manifest written:`. The site reads the ledgers of every published package into the deprecated objects page (/deprecations/) and marks the catalogs with them.',
    examples: [
      {
        id: 'deprecating-build',
        title: 'The build of the rentals package',
        intro:
          '`rentalsDir` is the folder of `@velo/rentals` 2.4.0; hidden lines write its sources into a temporary folder. `RentalService` deprecates `create` with both marks, `update` with the decorator only and `cancel` with the JSDoc tag only; its `RentalHold` literal deprecates a value and its mail config an old key. The build runs as the last step of `npm run build` does.',
        source:
          'cli-mono workspaces/build/README.md "Deprecations"; tests cli-t570, cli-t571, cli-t572',
        kind: 'run',
        logs: false,
        code: `import { Writable } from 'node:stream';
import { runBuild } from '@leyyo/build';
${PACKAGE}
// hide-start
const rentalsDir = packageOf({
  'package.json': JSON.stringify({ name: '@velo/rentals', version: '2.4.0', type: 'module' }),
  'src/leyyo/namespace.ts': "import { defineNamespace } from '@leyyo/core';\\nexport const FQN = defineNamespace('velo.rentals');\\n",
  'src/rental.service.ts': "import { Deprecated, Fqn, Injectable } from '@leyyo/core';\\nimport { FQN } from './leyyo/namespace.ts';\\n@Fqn(FQN)\\n@Injectable()\\nexport class RentalService {\\n  /** @deprecated Since 2.4, removed in 3.0: use start. */\\n  @Deprecated({ since: '2.4', removeIn: '3.0', use: 'RentalService.start' })\\n  create(): void {}\\n  @Deprecated({ since: '2.4', removeIn: '3.0', use: 'RentalService.start', sunset: '2027-06-01' })\\n  update(): void {}\\n  /** @deprecated Ask support instead. */\\n  cancel(): void {}\\n  start(): void {}\\n}\\n",
  'src/rental-hold.ts': "// leyyo-define:literal\\nconst ITEMS = ['active', 'on-hold', 'legacy-hold'] as const;\\nexport type RentalHold = (typeof ITEMS)[number];\\nexport const RentalHoldItems: readonly [RentalHold, ...RentalHold[]] = ITEMS;\\n",
  'src/literals.ts': "import { defineLiteral } from '@leyyo/core';\\nimport { FQN } from './leyyo/namespace.ts';\\nimport { RentalHoldItems } from './rental-hold.ts';\\ndefineLiteral(RentalHoldItems, FQN.of('RentalHold'), {\\n  deprecated: { 'legacy-hold': { since: '2.4', removeIn: '3.0', use: 'on-hold' } },\\n});\\n",
  'src/config/mail.config.ts': "import { Alias, Config, Field } from '@leyyo/core';\\nimport { FQN } from '../leyyo/namespace.ts';\\n@Config(FQN, { prefix: 'MAIL' })\\nexport class MailConfig {\\n  @Alias('MAIL_TIMEOUT', { deprecated: { since: '2.5', removeIn: '3.0' } })\\n  @Field('leyyo.core.Integer') timeoutMs = 1000;\\n}\\n",
});
// hide-end

// what the build prints
let printed = '';
const terminal = new Writable({ write: (chunk, _encoding, done) => { printed += String(chunk); done(); } });
out('exit code', runBuild(['manifest'], rentalsDir, terminal));
out('printed', printed.trimEnd().split('\\n'));

// the list in the manifest
const manifest = JSON.parse(readFileSync(join(rentalsDir, 'dist', 'leyyo.manifest.json'), 'utf8'));
out('deprecations', manifest.deprecations.map((d: { fqn: string; kind: string; isDecorated: boolean; isTagged?: boolean }) => [d.fqn, d.kind, d.isDecorated, d.isTagged]));
out('one entry', manifest.deprecations.find((d: { fqn: string }) => d.fqn === 'velo.rentals.RentalService.update'));

// the section of llms.md
const llms = readFileSync(join(rentalsDir, 'dist', 'llms.md'), 'utf8');
out('llms.md', llms.slice(llms.indexOf('## Deprecated')).split('\\n\\n## ')[0]?.trimEnd().split('\\n'));`,
      },
    ],
    nest: 'No counterpart: a deprecation is a JSDoc comment, listed by a search of the sources; nothing checks it against the code.',
  },
  {
    id: 'ledger',
    level: 'scale',
    principles: ['single-source'],
    label: 'The ledger of removed objects',
    summary:
      'A removed object is no longer in the sources, so its manifest cannot name it. `leyyo-build manifest` therefore keeps a ledger per package, `leyyo.removed.json` at the package root next to package.json, and the package commits it: `dist/` is cleaned on every build, so only this file remembers what the last build saw. It has two lists, `deprecated` and `removed`, each entry `{ fqn, kind, since?, removeIn?, use? }`, a removed one with `removedIn` too. On each build the objects marked `@Deprecated` now (or the `deprecated` of `defineLiteral` / `defineEnum` / `@Alias`) replace `deprecated`; an object of the last `deprecated` that the package no longer defines at all (no class, public member, literal or enum value, or `@Alias` key of that FQN: `scanPackage(dir).objects.has(fqn)` of `@leyyo/cli-manifest`) moves to `removed`, with the version of the package at this build as `removedIn`; one still defined but no longer deprecated just drops out. The tools never prune `removed`, so a hand edit there stays. Objects with only the JSDoc tag are left out: they have no versions. The file is sorted and has no timestamps, so a build without a change writes the same bytes, and a package that never deprecated anything gets no file. The build prints `removed ledger written: leyyo.removed.json (removed now: ...)`, copies the file to `dist/leyyo.removed.json` so it ships next to the manifest, and adds that path to `files` only when package.json lists `files` and none of them ships `dist/`. An object removed before the `removeIn` its `@Deprecated` promised is warned about (`leyyo.removed.json warning: <fqn> is removed in X, before Y ...`), and the build still passes: an earlier removal may be meant, and then `removeIn` is moved. Users see the result in the published package and on this site: the deprecated objects page (/deprecations/) reads the `deprecated` of every package’s ledger, its “Removed objects” table the `removed`, and the page of a class or a literal lists its removed members and values.',
    examples: [
      {
        id: 'deprecating-ledger',
        title: 'Version 2.5 of the rentals package removes too much',
        intro:
          '`rentalsDir` is `@velo/rentals` 2.4.0, whose `RentalService` deprecates `create` (removed in 3.0) and `update` (removed in 2.5), and whose `RentalHold` literal deprecates `legacy-hold`; hidden lines write its sources. Version 2.5.0 deletes all three, `create` too early. The build runs as the last step of `npm run build` does.',
        source:
          'cli-mono workspaces/build/README.md "Deprecations"; tests cli-t573, cli-t574, cli-t577',
        kind: 'run',
        logs: false,
        code: `import { Writable } from 'node:stream';
import { runBuild } from '@leyyo/build';
${PACKAGE}
// hide-start
const SERVICE_24 = "import { Deprecated, Fqn, Injectable } from '@leyyo/core';\\nimport { FQN } from './leyyo/namespace.ts';\\n@Fqn(FQN)\\n@Injectable()\\nexport class RentalService {\\n  /** @deprecated Since 2.4, removed in 3.0: use start. */\\n  @Deprecated({ since: '2.4', removeIn: '3.0', use: 'RentalService.start' })\\n  create(): void {}\\n  /** @deprecated Since 2.4, removed in 2.5. */\\n  @Deprecated({ since: '2.4', removeIn: '2.5' })\\n  update(): void {}\\n  start(): void {}\\n}\\n";
const SERVICE_25 = "import { Fqn, Injectable } from '@leyyo/core';\\nimport { FQN } from './leyyo/namespace.ts';\\n@Fqn(FQN)\\n@Injectable()\\nexport class RentalService {\\n  start(): void {}\\n}\\n";
const holdOf = (values: string[]): string => \`// leyyo-define:literal\\nconst ITEMS = \${JSON.stringify(values)} as const;\\nexport type RentalHold = (typeof ITEMS)[number];\\nexport const RentalHoldItems: readonly [RentalHold, ...RentalHold[]] = ITEMS;\\n\`;
const LITERALS_24 = "import { defineLiteral } from '@leyyo/core';\\nimport { FQN } from './leyyo/namespace.ts';\\nimport { RentalHoldItems } from './rental-hold.ts';\\ndefineLiteral(RentalHoldItems, FQN.of('RentalHold'), {\\n  deprecated: { 'legacy-hold': { since: '2.4', removeIn: '3.0', use: 'on-hold' } },\\n});\\n";
const LITERALS_25 = "import { defineLiteral } from '@leyyo/core';\\nimport { FQN } from './leyyo/namespace.ts';\\nimport { RentalHoldItems } from './rental-hold.ts';\\ndefineLiteral(RentalHoldItems, FQN.of('RentalHold'));\\n";
const rentalsDir = packageOf({
  'package.json': JSON.stringify({ name: '@velo/rentals', version: '2.4.0', type: 'module', files: ['dist/index.js'] }),
  'src/leyyo/namespace.ts': "import { defineNamespace } from '@leyyo/core';\\nexport const FQN = defineNamespace('velo.rentals');\\n",
  'src/rental.service.ts': SERVICE_24,
  'src/rental-hold.ts': holdOf(['active', 'on-hold', 'legacy-hold']),
  'src/literals.ts': LITERALS_24,
});
const release = (version: string, files: Record<string, string>): void => {
  const pkg = JSON.parse(readFileSync(join(rentalsDir, 'package.json'), 'utf8'));
  writeFileSync(join(rentalsDir, 'package.json'), JSON.stringify({ ...pkg, version }));
  for (const [file, text] of Object.entries(files)) writeFileSync(join(rentalsDir, file), text);
};
// hide-end
const build = (): string[] => {
  let printed = '';
  const terminal = new Writable({ write: (chunk, _encoding, done) => { printed += String(chunk); done(); } });
  runBuild(['manifest'], rentalsDir, terminal);
  return printed.trimEnd().split('\\n');
};
const ledger = (): unknown => JSON.parse(readFileSync(join(rentalsDir, 'leyyo.removed.json'), 'utf8'));

// 2.4.0: the first build writes the ledger
out('2.4.0 printed', build());
out('2.4.0 ledger', ledger());

// 2.5.0: create, update and legacy-hold are gone from the sources
release('2.5.0', { 'src/rental.service.ts': SERVICE_25, 'src/rental-hold.ts': holdOf(['active', 'on-hold']), 'src/literals.ts': LITERALS_25 });
out('2.5.0 printed', build());
out('2.5.0 ledger', ledger());

// the copy that ships, and the files of package.json
out('dist copy is the same', readFileSync(join(rentalsDir, 'dist', 'leyyo.removed.json'), 'utf8') === readFileSync(join(rentalsDir, 'leyyo.removed.json'), 'utf8'));
out('files', JSON.parse(readFileSync(join(rentalsDir, 'package.json'), 'utf8')).files);

// a build without a change prints the same and writes nothing new
const before = readFileSync(join(rentalsDir, 'leyyo.removed.json'), 'utf8');
build();
out('unchanged', readFileSync(join(rentalsDir, 'leyyo.removed.json'), 'utf8') === before);`,
      },
    ],
    nest: 'No counterpart: a removal is found in the changelog, if someone wrote it there; nothing checks that an object stayed until the version its `@deprecated` tag promised.',
  },
  {
    id: 'doc-decorator',
    level: 'scale',
    label: 'Moving off the older decorator of @leyyo/doc',
    summary:
      "`@Deprecated(reason?)` of `@leyyo/doc` was the way to mark the API documents before core had its own; it is deprecated itself, since 2.0.17 and removed in 3.0, in favour of core’s. Until 3.0 it still marks what it decorates (an operation, a DTO, a field, an AsyncAPI handler `deprecated: true`, without headers), and its first use in a process warns `leyyo.core.deprecated.used` (`leyyo.doc.Deprecated is deprecated since 2.0.17 and removed in 3.0; use @Deprecated of @leyyo/core`); `deprecations.list()` lists it as `leyyo.doc.Deprecated`, and TypeScript and `@typescript-eslint/no-deprecated` mark every use. Core’s marks the same places in the documents, DTO classes and fields included, and also warns on a use and sends the route headers, so it replaces doc’s everywhere: `import { Deprecated } from '@leyyo/core'` instead of `@leyyo/doc`, with `since` and `removeIn` (`use`, `deprecatedAt` and `sunset` where they apply). A file that keeps both for a while imports one under another name. When both are on one DTO or field, the schema is `deprecated: true` either way.",
    examples: [],
    nest: 'No counterpart.',
  },
];
