/**
 * The page on reading headers (`/platform/reading-headers/`): the caller middleware of
 * leyyo/caller-mono, which read who calls from the headers of a request and write it into the
 * `caller` fields of the call. Each example's code is shown as it is written here and run as it is
 * by `npm run examples:generate headers` (`commands/examples.cjs`): a test application of
 * `@leyyo/test` and a request through its in-memory HTTP server. Its outputs go into
 * `headers.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const HEADERS_SECTIONS: readonly PiiSink[] = [
  {
    id: 'caller',
    label: 'Who calls, from one request',
    summary:
      'A decorator per header on a controller or a route: `@CallerLanguage` reads `Accept-Language` through the language policy, `@CallerAgent` the `User-Agent`, `@CallerApp` the `App` header of a mobile app, `@CallerOrigin` the `Origin`. Each writes what it finds into `caller`; the handler and everything it calls read it from there.',
    examples: [
      {
        id: 'headers-caller',
        title: 'A request from the Velo app on an iPhone',
        intro:
          'The handler reads `caller`; it parses no header itself. A header that is missing leaves its fields empty.',
        kind: 'run',
        code: `import { Field, Output } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { caller } from '@leyyo/caller';
import { CallerAgent } from '@leyyo/caller-agent';
import { CallerApp } from '@leyyo/caller-app';
import { CallerLanguage } from '@leyyo/caller-language';
import { CallerOrigin } from '@leyyo/caller-origin';
import { testKit } from '@leyyo/test';
import { Public } from '@leyyo/security';

class CallerView {
  @Field('leyyo.core.PlainText | undefined') language?: string;
  @Field('leyyo.core.PlainText | undefined') browser?: string;
  @Field('leyyo.core.PlainText | undefined') os?: string;
  @Field('leyyo.core.PlainText | undefined') deviceType?: string;
  @Field('leyyo.core.PlainText | undefined') appName?: string;
  @Field('leyyo.core.PlainText | undefined') appVersion?: string;
  @Field('leyyo.core.PlainText | undefined') originHost?: string;
}

@Controller({ path: '/whoami' })
@Public()
@CallerLanguage()
@CallerAgent()
@CallerApp()
@CallerOrigin()
class WhoAmIController {
  @Get()
  @Output(CallerView)
  read(): CallerView {
    return Object.assign(new CallerView(), {
      language: caller.language,
      browser: caller.browser,
      os: caller.os,
      deviceType: caller.deviceType,
      appName: caller.appName,
      appVersion: caller.appVersion,
      originHost: caller.originHost,
    });
  }
}

const app = await testKit.app({ classes: [WhoAmIController, HttpServerHost] });
const answer = await app.inject({
  method: 'GET',
  path: '/whoami',
  headers: {
    'accept-language': 'tr-TR,en;q=0.8',
    'user-agent':
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
    app: 'velo-app/3.2.0',
    origin: 'https://shop.velo.example',
  },
});
out('the answer', answer.body);
await app.stop();`,
      },
    ],
    nest: 'No reader of its own: `@Headers()` gives the raw values, and each service parses the language, the user agent (ua-parser-js) and the rest on its own.',
  },
  {
    id: 'language',
    label: '@CallerLanguage: the language of the answer',
    summary:
      '`@CallerLanguage` only knows where the caller sends its language (`Accept-Language`, or `CALLER_LANGUAGE_HEADER`); which tags a service serves and how one is picked is the language policy of the core: ISO 639-1 languages by default, so `de-CH` is served as `de`, and locales such as `de-CH` with `@leyyo/i18n-locale`. A caller who asks for nothing the policy serves gets the default language. The tag becomes the language of the call (`callLanguage`), which the rest of i18n reads: error texts, `Content-Language` of the answer and the `Accept-Language` of the calls this call makes to other services. `CALLER_LANGUAGE=off` turns it off.',
    examples: [
      {
        id: 'headers-language',
        title: 'Four callers, four headers',
        intro:
          'The handler only notes what `caller` holds; each line is one request with its `Accept-Language`.',
        kind: 'run',
        logs: false,
        code: `import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { caller } from '@leyyo/caller';
import { CallerLanguage } from '@leyyo/caller-language';
import { testKit } from '@leyyo/test';
import { Public } from '@leyyo/security';

const seen: unknown[] = [];

@Controller({ path: '/language' })
@Public()
@CallerLanguage()
class LanguageController {
  @Get()
  read(): void {
    seen.push({ language: caller.language, locale: caller.locale });
  }
}

const app = await testKit.app({ classes: [LanguageController, HttpServerHost] });
const sent: Record<string, string | undefined> = {
  'tr-TR,en;q=0.8': 'tr-TR,en;q=0.8',
  'de-CH, fr;q=0.5': 'de-CH, fr;q=0.5',
  'tlh (Klingon)': 'tlh',
  'nothing sent': undefined,
};
const result: Record<string, unknown> = {};
for (const [label, value] of Object.entries(sent)) {
  await app.inject({
    method: 'GET',
    path: '/language',
    headers: value === undefined ? {} : { 'accept-language': value },
  });
  result[label] = seen.at(-1);
}
out('caller.language and caller.locale', result);
await app.stop();`,
      },
    ],
    nest: 'Nothing built in: `@Headers("accept-language")` gives the raw text; nestjs-i18n has resolvers of its own, for its own texts only.',
  },
  {
    id: 'agent',
    label: '@CallerAgent: the browser and the device',
    summary:
      '`@CallerAgent` reads `User-Agent` with ua-parser-js and writes what it finds: the browser and its version, the operating system, the device (type, vendor, model), the engine and the CPU. A part the header does not say stays empty: a desktop has no device type, a command line tool has no OS. Results are kept, so the same header is parsed once.',
    examples: [
      {
        id: 'headers-agent',
        title: 'An iPhone, a laptop, an Android tablet and curl',
        intro: 'Only the fields the header filled are shown.',
        kind: 'run',
        logs: false,
        code: `import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { caller } from '@leyyo/caller';
import { CallerAgent } from '@leyyo/caller-agent';
import { testKit } from '@leyyo/test';
import { Public } from '@leyyo/security';

const seen: unknown[] = [];

@Controller({ path: '/agent' })
@Public()
@CallerAgent()
class AgentController {
  @Get()
  read(): void {
    seen.push({
      browser: caller.browser,
      browserVersion: caller.browserVersion,
      os: caller.os,
      osVersion: caller.osVersion,
      deviceType: caller.deviceType,
      deviceVendor: caller.deviceVendor,
      deviceModel: caller.deviceModel,
      engine: caller.engine,
      cpu: caller.cpu,
    });
  }
}

const app = await testKit.app({ classes: [AgentController, HttpServerHost] });
const agents = {
  iPhone:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
  laptop:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  tablet:
    'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  curl: 'curl/8.7.1',
};
const result: Record<string, unknown> = {};
for (const [label, value] of Object.entries(agents)) {
  await app.inject({ method: 'GET', path: '/agent', headers: { 'user-agent': value } });
  result[label] = seen.at(-1);
}
out('what caller holds', result);
await app.stop();`,
      },
    ],
    nest: 'Nothing built in: a middleware of your own calls ua-parser-js on `req.headers["user-agent"]` and puts the result on the request.',
  },
  {
    id: 'app-info',
    label: '@CallerApp: the app and its version',
    summary:
      'A mobile or desktop app of your own sends `App: <name>/<version>`. `@CallerApp` writes the name and the version, whether the app is one of yours (`CALLER_APP_KNOWN`) and whether it is older than its minimum (`CALLER_APP_MINIMUM`, `name=version` pairs). An outdated app still gets its answer, with the version it needs in `App-Expected-Version`; refusing it is the next section.',
    examples: [
      {
        id: 'headers-app-read',
        title: 'Two apps of Velo and one of someone else',
        intro: '`velo-courier` sends no version; `fietsr` is not on the list.',
        kind: 'run',
        logs: false,
        code: `import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { caller } from '@leyyo/caller';
import { CallerApp } from '@leyyo/caller-app';
import { testKit } from '@leyyo/test';
import { Public } from '@leyyo/security';

const seen: unknown[] = [];

@Controller({ path: '/app' })
@Public()
@CallerApp()
class AppController {
  @Get()
  read(): void {
    seen.push({
      appName: caller.appName,
      appVersion: caller.appVersion,
      isKnownApp: caller.isKnownApp,
      isOutdatedApp: caller.isOutdatedApp,
    });
  }
}

const app = await testKit.app({
  classes: [AppController, HttpServerHost],
  config: { CALLER_APP_KNOWN: 'velo-app; velo-courier', CALLER_APP_MINIMUM: 'velo-app=3.0.0' },
});
const result: Record<string, unknown> = {};
for (const value of ['velo-app/3.2.0', 'velo-app/2.9.0', 'velo-courier', 'fietsr/1.4.0']) {
  const answer = await app.inject({ method: 'GET', path: '/app', headers: { app: value } });
  result[value] = {
    ...(seen.at(-1) as object),
    status: answer.status,
    'App-Expected-Version': answer.headers['App-Expected-Version'],
  };
}
out('what caller holds', result);
await app.stop();`,
      },
    ],
    nest: 'Nothing built in: the header is read and its version compared by code of your own.',
  },
  {
    id: 'app',
    label: 'An app too old to serve',
    summary:
      'With a minimum version per app (`CALLER_APP_MINIMUM`) and `CALLER_APP_SHOULD_REFUSE=true`, `@CallerAppCheck` answers an outdated app with 403 (`OutdatedAppError`) and the version it expects in `App-Expected-Version`, so the app can ask its user to update. A browser or another service, with no `App` header, passes; without the check the call goes on and the handler can read `caller.isOutdatedApp`.',
    examples: [
      {
        id: 'headers-app',
        title: 'velo-app 2.9.0 when 3.0.0 is the minimum',
        intro:
          'The answer of a refused call, with the header the app reads; then the callers the check lets through, and the one without a version it does not.',
        kind: 'run',
        code: `import { Field, Output } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { CallerApp, CallerAppCheck } from '@leyyo/caller-app';
import { testKit } from '@leyyo/test';
import { Public } from '@leyyo/security';

class PriceList {
  @Field('leyyo.core.PlainText') name!: string;
}

@Controller({ path: '/prices' })
@Public()
@CallerApp()
@CallerAppCheck()
class PricesController {
  @Get()
  @Output(PriceList)
  list(): PriceList {
    return Object.assign(new PriceList(), { name: 'Spring' });
  }
}

const app = await testKit.app({
  classes: [PricesController, HttpServerHost],
  config: { CALLER_APP_MINIMUM: 'velo-app=3.0.0', CALLER_APP_SHOULD_REFUSE: true },
});
const old = await app.inject({ method: 'GET', path: '/prices', headers: { app: 'velo-app/2.9.0' } });
out('velo-app/2.9.0', {
  status: old.status,
  expected: old.headers['App-Expected-Version'],
  error: (old.body as { name: string }).name,
});
const result: Record<string, number> = {};
const others: Record<string, Record<string, string>> = {
  'velo-app/3.2.0': { app: 'velo-app/3.2.0' },
  'velo-app, no version': { app: 'velo-app' },
  'velo-courier/0.1.0, no minimum': { app: 'velo-courier/0.1.0' },
  'a browser, no App header': {},
};
for (const [label, headers] of Object.entries(others)) {
  result[label] = (await app.inject({ method: 'GET', path: '/prices', headers })).status;
}
out('the other callers', result);
await app.stop();`,
      },
    ],
    nest: 'A guard of your own reads the header, compares the versions and answers.',
  },

  {
    id: 'origin',
    label: '@CallerOrigin: where the call comes from',
    summary:
      '`@CallerOrigin` takes the host from `Origin`, or from `Referer` when there is no `Origin`, and tells its kind: `known` (`CALLER_ORIGIN_KNOWN`, your own sites; `*.velo.example` covers every subdomain), `dev` (`localhost` by default), `forbidden` (`CALLER_ORIGIN_FORBIDDEN`, which wins over the others) or `other`. It only marks the call; `@CallerOriginCheck` refuses the forbidden ones.',
    examples: [
      {
        id: 'headers-origin',
        title: 'The shop, a developer, a stranger and a blocked site',
        intro: 'The developer’s request has only a `Referer`; the last one has neither header.',
        kind: 'run',
        logs: false,
        code: `import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { caller } from '@leyyo/caller';
import { CallerOrigin } from '@leyyo/caller-origin';
import { testKit } from '@leyyo/test';
import { Public } from '@leyyo/security';

const seen: unknown[] = [];

@Controller({ path: '/origin' })
@Public()
@CallerOrigin()
class OriginController {
  @Get()
  read(): void {
    seen.push({ originHost: caller.originHost, originKind: caller.originKind });
  }
}

const app = await testKit.app({
  classes: [OriginController, HttpServerHost],
  config: { CALLER_ORIGIN_KNOWN: '*.velo.example', CALLER_ORIGIN_FORBIDDEN: 'scraper.example' },
});
const requests: Record<string, Record<string, string>> = {
  'the shop': { origin: 'https://shop.velo.example' },
  'a developer': { referer: 'http://localhost:4200/bikes' },
  'a stranger': { origin: 'https://bikes.example' },
  'a blocked site': { origin: 'https://scraper.example' },
  'no header': {},
};
const result: Record<string, unknown> = {};
for (const [label, headers] of Object.entries(requests)) {
  await app.inject({ method: 'GET', path: '/origin', headers });
  result[label] = seen.at(-1);
}
out('what caller holds', result);
await app.stop();`,
      },
    ],
    nest: 'CORS (`app.enableCors`) answers the browser; a mark on the call for the handler is code of your own.',
  },
  {
    id: 'origin-check',
    label: '@CallerOriginCheck: refusing a forbidden host',
    summary:
      'With `CALLER_ORIGIN_SHOULD_REFUSE=true`, `@CallerOriginCheck` refuses a call from a `forbidden` host (`ForbiddenOriginError`, 403) and a call that changes something with no host at all (`MissingOriginError`, 403): a browser always sends `Origin` with a `POST`, so a page that hides it does not get past. A safe method (`GET`, `HEAD`, `OPTIONS`) passes without a host. Turned off, every call passes, so it is switched on per environment. It classifies the host itself and needs no `@CallerOrigin`; `Origin` and `Referer` never come from the query.',
    examples: [
      {
        id: 'headers-origin-check',
        title: 'Orders posted from five places',
        intro: 'Each line is the status of one call; a refused one names its error.',
        kind: 'run',
        logs: false,
        code: `import { Get, Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { CallerOriginCheck } from '@leyyo/caller-origin';
import { testKit } from '@leyyo/test';
import { Public } from '@leyyo/security';

@Controller({ path: '/orders' })
@Public()
@CallerOriginCheck()
class OrdersController {
  @Get()
  list(): void {}
  @Post()
  create(): void {}
}

const app = await testKit.app({
  classes: [OrdersController, HttpServerHost],
  config: {
    CALLER_ORIGIN_KNOWN: '*.velo.example',
    CALLER_ORIGIN_FORBIDDEN: 'scraper.example',
    CALLER_ORIGIN_SHOULD_REFUSE: true,
  },
});
const calls: Record<string, { method: 'GET' | 'POST'; headers: Record<string, string>; path?: string }> = {
  'POST from the shop': { method: 'POST', headers: { origin: 'https://shop.velo.example' } },
  'POST from a blocked site': { method: 'POST', headers: { origin: 'https://scraper.example' } },
  'POST with no host': { method: 'POST', headers: {} },
  'POST, the host only in the query': {
    method: 'POST',
    headers: {},
    path: '/orders?--origin=https://shop.velo.example',
  },
  'GET with no host': { method: 'GET', headers: {} },
};
const result: Record<string, unknown> = {};
for (const [label, call] of Object.entries(calls)) {
  const answer = await app.inject({ method: call.method, path: call.path ?? '/orders', headers: call.headers });
  result[label] =
    answer.status < 400 ? answer.status : \`\${answer.status} \${(answer.body as { name: string }).name}\`;
}
out('the answers', result);
await app.stop();`,
      },
    ],
    nest: '`enableCors({ origin })` makes the browser hide the answer from another site; the call itself still runs on the server. Refusing it is a guard of your own.',
  },
  {
    id: 'ip',
    label: '@CallerIp: the address behind the proxies you trust',
    summary:
      '`@CallerIp` takes the client address from `X-Forwarded-For` (or `Forwarded`, RFC 7239) only when the connection comes from a proxy of `CALLER_IP_TRUSTED_PROXIES`; anyone else can write that header, so from anyone else the connection’s own address counts. It walks the header from the right and stops at the first hop that is not a trusted proxy. The address gives `caller.country` and `caller.timeZone` (geoip-lite, about 100 MB, loaded on the first lookup), and `caller.isKnownIp` / `caller.isVpn` from `CALLER_IP_KNOWN` / `CALLER_IP_VPN`. The address is personal data: masked in logs, never propagated, never read from the query.',
    examples: [
      {
        id: 'headers-ip',
        title: 'The same header from the load balancer and from a stranger',
        intro:
          '`ip` of `inject` is the address the connection comes from: the load balancer at 10.0.0.5, or someone straight from the internet.',
        kind: 'run',
        logs: false,
        code: `import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { caller } from '@leyyo/caller';
import { CallerIp } from '@leyyo/caller-ip';
import { testKit } from '@leyyo/test';
import { Public } from '@leyyo/security';

const seen: unknown[] = [];

@Controller({ path: '/where' })
@Public()
@CallerIp()
class WhereController {
  @Get()
  read(): void {
    seen.push({
      ip: caller.ip,
      country: caller.country,
      timeZone: caller.timeZone,
      isKnownIp: caller.isKnownIp,
      isVpn: caller.isVpn,
    });
  }
}

const app = await testKit.app({
  classes: [WhereController, HttpServerHost],
  config: {
    CALLER_IP_TRUSTED_PROXIES: '10.0.0.0/8',
    CALLER_IP_KNOWN: '192.0.2.0/24',
    CALLER_IP_VPN: '198.51.100.0/24',
  },
});
const calls: Record<string, { ip: string; headers: Record<string, string> }> = {
  'through the load balancer': { ip: '10.0.0.5', headers: { 'x-forwarded-for': '8.8.8.8' } },
  'a forged hop before it': { ip: '10.0.0.5', headers: { 'x-forwarded-for': '1.2.3.4, 8.8.8.8' } },
  'straight from a stranger': { ip: '203.0.113.9', headers: { 'x-forwarded-for': '8.8.8.8' } },
  'our office': { ip: '10.0.0.5', headers: { 'x-forwarded-for': '192.0.2.10' } },
  'a VPN': { ip: '10.0.0.5', headers: { 'x-forwarded-for': '198.51.100.7' } },
};
const result: Record<string, unknown> = {};
for (const [label, call] of Object.entries(calls)) {
  await app.inject({ method: 'GET', path: '/where', ...call });
  result[label] = seen.at(-1);
}
out('what caller holds', result);
await app.stop();`,
      },
    ],
    nest: "Express reads `X-Forwarded-For` with `app.set('trust proxy', ...)` on its own adapter; the country, the time zone and the lists are a library and code of your own.",
  },
  {
    id: 'geo',
    label: '@leyyo/caller-geo: countries, currencies and time zones',
    summary:
      'The reference data behind `caller.country` and `caller.timeZone`: countries (ISO 3166-1), currencies (ISO 4217) and time zones (IANA), looked up in any form (`tr`, `TUR`, `792`), with country names in a language, and validators for DTO fields that take only the canonical form.',
    examples: [
      {
        id: 'headers-geo',
        title: 'Türkiye, the euro and Istanbul’s time',
        intro: 'The validators refuse a lower-case code: a field stores one form.',
        kind: 'run',
        logs: false,
        code: `import { Field, parseInput, ValidationError } from '@leyyo/core';
import { geo, IsCountry, IsCurrency, IsTimeZone } from '@leyyo/caller-geo';

const turkey = geo.findCountry('tur');
out('findCountry("tur")', { code: turkey?.code, alpha3: turkey?.alpha3, currency: turkey?.currency });
out('countryName("DE", "tr")', geo.countryName('DE', 'tr'));
out('the euro is used in', geo.findCurrency('EUR')?.countries.length + ' countries');
out('Europe/Istanbul', geo.findTimeZone('Europe/Istanbul')?.utcOffsetMinutes + ' minutes after UTC');

class AddressDto {
  @Field('leyyo.core.PlainText') @IsCountry() country!: string;
  @Field('leyyo.core.PlainText') @IsCurrency() currency!: string;
  @Field('leyyo.core.PlainText') @IsTimeZone() timeZone!: string;
}
try {
  parseInput({ country: 'tr', currency: 'TRY', timeZone: 'Istanbul' }, AddressDto);
} catch (e) {
  out('refused', (e as ValidationError).items.map((i) => i.params['path']));
}`,
      },
    ],
    nest: 'Nothing built in: i18n-iso-countries, currency-codes and a time zone list added by each service, with checks of your own.',
  },
  {
    id: 'query',
    label: 'A header in the query, for who can not send one',
    summary:
      'A webhook, a link in an email or an `<img>` can not set headers. Every caller middleware also reads a header from the query under the prefix `--`: `?--accept-language=tr` stands for `Accept-Language: tr`; the header wins when both are there. `CALLER_QUERY_PREFIX` changes the prefix, `CALLER_QUERY=off` turns it off. A fixed list never comes from the query, since a link could choose it and a URL ends up in logs and in the `Referer` of the next call: `Origin`, `Referer`, `Forwarded`, `X-Forwarded-For`, `X-Real-Ip`, `Authorization`, `Proxy-Authorization` and `Cookie`.',
    examples: [
      {
        id: 'headers-query',
        title: 'A webhook of a payment provider, with no headers of its own',
        intro:
          'The URL given to the provider carries the app and the language; its `--origin` is ignored.',
        kind: 'run',
        logs: false,
        code: `import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { caller } from '@leyyo/caller';
import { CallerApp } from '@leyyo/caller-app';
import { CallerLanguage } from '@leyyo/caller-language';
import { CallerOrigin } from '@leyyo/caller-origin';
import { testKit } from '@leyyo/test';
import { Public } from '@leyyo/security';

const seen: unknown[] = [];

@Controller({ path: '/payments/paid' })
@Public()
@CallerLanguage()
@CallerApp()
@CallerOrigin()
class PaidHookController {
  @Get()
  read(): void {
    seen.push({
      language: caller.language,
      appName: caller.appName,
      appVersion: caller.appVersion,
      originHost: caller.originHost,
    });
  }
}

const app = await testKit.app({ classes: [PaidHookController, HttpServerHost] });
await app.inject({
  method: 'GET',
  path: '/payments/paid?--accept-language=tr&--app=velo-pay/1.0.0&--origin=https://shop.velo.example',
});
out('from the query', seen.at(-1));
await app.inject({
  method: 'GET',
  path: '/payments/paid?--accept-language=tr',
  headers: { 'accept-language': 'de' },
});
out('the header wins', seen.at(-1));
await app.stop();`,
      },
    ],
    nest: 'No convention: a handler reads `@Query("lang")` beside `@Headers(...)` by hand, and nothing keeps a token or an origin out of the query.',
  },
  {
    id: 'own',
    label: 'A middleware of your own',
    summary:
      '`defineCallerEnricher` makes a middleware like the packages’: it runs in HTTP, GraphQL, WebSocket and gRPC calls, reads a header (or its query stand-in) with `callerHeaders.read`, and writes into a context of your own. It never ends a call: an error is logged as a warning and the call goes on without the field. A check that must refuse a call is a guard, not an enricher.',
    examples: [
      {
        id: 'headers-own',
        title: 'The tenant of the call, from a Tenant header',
        intro: 'The field is marked `propagate`, so the services this call calls get it too.',
        kind: 'run',
        logs: false,
        code: `import { defineAslRules, DeveloperError, logger } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { callerHeaders, defineCallerEnricher } from '@leyyo/caller';
import { testKit } from '@leyyo/test';
import { Public } from '@leyyo/security';

const callTenant = defineAslRules<{ tenantId: string }>('velo.shop.CallTenant', {
  tenantId: { type: 'leyyo.core.PlainText', propagate: true },
});

const tenantDef = defineCallerEnricher('velo.shop.CallerTenant', (ctx) => {
  const value = callerHeaders.read(ctx, 'Tenant');
  if (value === undefined) {
    return;
  }
  if (!/^[a-z][a-z0-9-]*$/.test(value)) {
    throw new DeveloperError('velo.shop.tenant.invalid', 'Not a tenant id', { value });
  }
  callTenant.set('tenantId', value);
});
const CallerTenant = tenantDef.factory(() => tenantDef.decorate());

const seen: unknown[] = [];

@Controller({ path: '/tenant' })
@Public()
@CallerTenant()
class TenantController {
  @Get()
  read(): void {
    seen.push({ tenantId: callTenant.tenantId ?? 'none' });
  }
}

const app = await testKit.app({ classes: [TenantController, HttpServerHost] });
const lines = logger.$testCapture();
const result: Record<string, unknown> = {};
for (const [label, call] of Object.entries({
  'Tenant: izmir-shop': { path: '/tenant', headers: { tenant: 'izmir-shop' } },
  '?--tenant=berlin-shop': { path: '/tenant?--tenant=berlin-shop', headers: {} },
  'Tenant: DROP TABLE': { path: '/tenant', headers: { tenant: 'DROP TABLE' } },
})) {
  const answer = await app.inject({ method: 'GET', ...call });
  result[label] = { status: answer.status, ...(seen.at(-1) as object) };
}
out('the calls', result);
out(
  'the warning',
  lines.filter((l) => l.level === 'warn').map((l) => ({ message: l.message, error: l.error?.code })),
);
await app.stop();`,
      },
    ],
    nest: 'A middleware of your own reads `req.headers`, and a request-scoped provider or `AsyncLocalStorage` of your own carries the value; HTTP only.',
  },
];
