/**
 * The page on reading headers (`/reading-headers/`): the caller middleware of
 * leyyo/caller-mono, which read who calls from the headers of a request and write it into the
 * `caller` fields of the call. Each example's code is shown as it is written here and run as it is
 * by `npm run examples:generate headers` (`commands/examples.cjs`): a test application of
 * `@leyyo/test` and a request through its in-memory HTTP server. Its outputs go into
 * `headers.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

/** The sections of `/reading-headers/`. */
export const READING_SECTIONS: readonly PiiSink[] = [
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
    return {
      language: caller.language,
      browser: caller.browser,
      os: caller.os,
      deviceType: caller.deviceType,
      appName: caller.appName,
      appVersion: caller.appVersion,
      originHost: caller.originHost,
    };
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
out('me', answer.body);
await app.stop(); // hide`,
      },
    ],
    nest: 'No reader of its own: `@Headers()` gives the raw values, and each service parses the language, the user agent (ua-parser-js) and the rest on its own.',
  },
  {
    id: 'language',
    label: '@CallerLanguage: the language of the answer',
    summary:
      '`@CallerLanguage` only knows where the caller sends its language (`Accept-Language`, or `CALLER_LANGUAGE_HEADER`); which tags a service serves and how one is picked is the language policy of the core: ISO 639-1 languages by default, so `de-CH` is served as `de`, and locales such as `de-CH` with `@leyyo/i18n-locale`. A caller who asks for nothing the policy serves, or sends no header, gets the default language; `tr-TR,en;q=0.8` is `tr`. The tag becomes the language of the call (`callLanguage`), which the rest of i18n reads: error texts, `Content-Language` of the answer and the `Accept-Language` of the calls this call makes to other services. `CALLER_LANGUAGE=off` turns it off.',
    examples: [
      {
        id: 'headers-language',
        title: 'A rider in Zurich and one in Klingon',
        intro: 'The handler answers what `caller` holds.',
        kind: 'run',
        logs: false,
        code: `import { Field, Output } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { caller } from '@leyyo/caller';
import { CallerLanguage } from '@leyyo/caller-language';
import { testKit } from '@leyyo/test';
import { Public } from '@leyyo/security';

class LanguageView {
  @Field('leyyo.core.PlainText | undefined') language?: string;
  @Field('leyyo.core.PlainText | undefined') locale?: string;
}

@Controller({ path: '/language' })
@Public()
@CallerLanguage()
class LanguageController {
  @Get()
  @Output(LanguageView)
  read(): LanguageView {
    return { language: caller.language, locale: caller.locale };
  }
}

const app = await testKit.app({ classes: [LanguageController, HttpServerHost] });

const zurich = await app.inject({ method: 'GET', path: '/language', headers: { 'accept-language': 'de-CH, fr;q=0.5' } });
out('zurich', zurich.body);

const klingon = await app.inject({ method: 'GET', path: '/language', headers: { 'accept-language': 'tlh' } });
out('klingon', klingon.body);
await app.stop(); // hide`,
      },
    ],
    nest: 'Nothing built in: `@Headers("accept-language")` gives the raw text; nestjs-i18n has resolvers of its own, for its own texts only.',
  },
  {
    id: 'agent',
    label: '@CallerAgent: the browser and the device',
    summary:
      '`@CallerAgent` reads `User-Agent` with ua-parser-js and writes what it finds: the browser and its version, the operating system, the device (type, vendor, model), the engine and the CPU. A part the header does not say stays empty: a desktop has no device type (Chrome 131 on Windows gives `Windows` `10`, the engine `Blink` and the CPU `amd64`), a command line tool has no OS; an Android tablet gives `tablet`, `Samsung`, `SM-X710`. Results are kept, so the same header is parsed once.',
    examples: [
      {
        id: 'headers-agent',
        title: 'An iPhone and curl',
        intro: 'The handler answers the fields the header filled.',
        kind: 'run',
        logs: false,
        code: `import { Field, Output } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { caller } from '@leyyo/caller';
import { CallerAgent } from '@leyyo/caller-agent';
import { testKit } from '@leyyo/test';
import { Public } from '@leyyo/security';

class DeviceView {
  @Field('leyyo.core.PlainText | undefined') browser?: string;
  @Field('leyyo.core.PlainText | undefined') browserVersion?: string;
  @Field('leyyo.core.PlainText | undefined') os?: string;
  @Field('leyyo.core.PlainText | undefined') osVersion?: string;
  @Field('leyyo.core.PlainText | undefined') deviceType?: string;
  @Field('leyyo.core.PlainText | undefined') deviceVendor?: string;
  @Field('leyyo.core.PlainText | undefined') deviceModel?: string;
  @Field('leyyo.core.PlainText | undefined') engine?: string;
  @Field('leyyo.core.PlainText | undefined') cpu?: string;
}

@Controller({ path: '/device' })
@Public()
@CallerAgent()
class DeviceController {
  @Get()
  @Output(DeviceView)
  read(): DeviceView {
    const { browser, browserVersion, os, osVersion, deviceType, deviceVendor, deviceModel, engine, cpu } = caller;
    return { browser, browserVersion, os, osVersion, deviceType, deviceVendor, deviceModel, engine, cpu };
  }
}

const app = await testKit.app({ classes: [DeviceController, HttpServerHost] });

const iPhone = await app.inject({
  method: 'GET',
  path: '/device',
  headers: { 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1' },
});
out('iPhone', iPhone.body);

const curl = await app.inject({ method: 'GET', path: '/device', headers: { 'user-agent': 'curl/8.7.1' } });
out('curl', curl.body);
await app.stop(); // hide`,
      },
    ],
    nest: 'Nothing built in: a middleware of your own calls ua-parser-js on `req.headers["user-agent"]` and puts the result on the request.',
  },
  {
    id: 'app-info',
    label: '@CallerApp: the app and its version',
    summary:
      'A mobile or desktop app of your own sends `App: <name>/<version>`. `@CallerApp` writes the name and the version, whether the app is one of yours (`CALLER_APP_KNOWN`) and whether it is older than its minimum (`CALLER_APP_MINIMUM`, `name=version` pairs). An app sent without a version (`velo-courier`) is known, and not outdated while it has no minimum. An outdated app still gets its answer, with the version it needs in `App-Expected-Version`; refusing it is the next section.',
    examples: [
      {
        id: 'headers-app-read',
        title: 'An old Velo app and an app of someone else',
        intro: 'The list of Velo’s apps and their minimum come from the config.',
        kind: 'run',
        logs: false,
        code: `import { Field, Output } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { caller } from '@leyyo/caller';
import { CallerApp } from '@leyyo/caller-app';
import { testKit } from '@leyyo/test';
import { Public } from '@leyyo/security';

class AppView {
  @Field('leyyo.core.PlainText | undefined') appName?: string;
  @Field('leyyo.core.PlainText | undefined') appVersion?: string;
  @Field('boolean | undefined') isKnownApp?: boolean;
  @Field('boolean | undefined') isOutdatedApp?: boolean;
}

@Controller({ path: '/app' })
@Public()
@CallerApp()
class AppController {
  @Get()
  @Output(AppView)
  read(): AppView {
    const { appName, appVersion, isKnownApp, isOutdatedApp } = caller;
    return { appName, appVersion, isKnownApp, isOutdatedApp };
  }
}

const app = await testKit.app({
  classes: [AppController, HttpServerHost],
  config: { CALLER_APP_KNOWN: 'velo-app; velo-courier', CALLER_APP_MINIMUM: 'velo-app=3.0.0' },
});

const old = await app.inject({ method: 'GET', path: '/app', headers: { app: 'velo-app/2.9.0' } });
out('velo-app/2.9.0', old.body);
out('App-Expected-Version', old.headers['App-Expected-Version']);

const other = await app.inject({ method: 'GET', path: '/app', headers: { app: 'fietsr/1.4.0' } });
out('fietsr/1.4.0', other.body);
await app.stop(); // hide`,
      },
    ],
    nest: 'Nothing built in: the header is read and its version compared by code of your own.',
  },
  {
    id: 'app',
    label: 'An app too old to serve',
    summary:
      'With a minimum version per app (`CALLER_APP_MINIMUM`) and `CALLER_APP_SHOULD_REFUSE=true`, `@CallerAppCheck` answers an outdated app with 403 (`OutdatedAppError`) and the version it expects in `App-Expected-Version`, so the app can ask its user to update. A browser or another service, with no `App` header, passes, and so does an app without a minimum (`velo-courier/0.1.0`); `velo-app` sent without a version counts as outdated and is refused. Without the check the call goes on and the handler can read `caller.isOutdatedApp`.',
    examples: [
      {
        id: 'headers-app',
        title: 'velo-app 2.9.0 when 3.0.0 is the minimum',
        intro:
          'The answer of a refused call, with the header the app reads to ask its user to update.',
        kind: 'run',
        logs: false,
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
    return { name: 'Spring' };
  }
}

const app = await testKit.app({
  classes: [PricesController, HttpServerHost],
  config: { CALLER_APP_MINIMUM: 'velo-app=3.0.0', CALLER_APP_SHOULD_REFUSE: true },
});

const old = await app.inject({ method: 'GET', path: '/prices', headers: { app: 'velo-app/2.9.0' } });
out('status', old.status);
out('App-Expected-Version', old.headers['App-Expected-Version']);
out('error', (old.body as { name: string }).name);

const current = await app.inject({ method: 'GET', path: '/prices', headers: { app: 'velo-app/3.2.0' } });
out('prices', current.body);
await app.stop(); // hide`,
      },
    ],
    nest: 'A guard of your own reads the header, compares the versions and answers.',
  },

  {
    id: 'origin',
    label: '@CallerOrigin: where the call comes from',
    summary:
      '`@CallerOrigin` takes the host from `Origin`, or from `Referer` when there is no `Origin`, and tells its kind: `known` (`CALLER_ORIGIN_KNOWN`, your own sites; `*.velo.example` covers every subdomain), `dev` (`localhost` by default), `forbidden` (`CALLER_ORIGIN_FORBIDDEN`, which wins over the others; `scraper.example` here) or `other` (`bikes.example`). A call with neither header leaves both fields empty. It only marks the call; `@CallerOriginCheck` refuses the forbidden ones.',
    examples: [
      {
        id: 'headers-origin',
        title: 'The shop and a developer',
        intro: 'The developer’s request has only a `Referer`.',
        kind: 'run',
        logs: false,
        code: `import { Field, Output } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { caller } from '@leyyo/caller';
import { CallerOrigin } from '@leyyo/caller-origin';
import { testKit } from '@leyyo/test';
import { Public } from '@leyyo/security';

class OriginView {
  @Field('leyyo.core.PlainText | undefined') originHost?: string;
  @Field('leyyo.core.PlainText | undefined') originKind?: string;
}

@Controller({ path: '/origin' })
@Public()
@CallerOrigin()
class OriginController {
  @Get()
  @Output(OriginView)
  read(): OriginView {
    return { originHost: caller.originHost, originKind: caller.originKind };
  }
}

const app = await testKit.app({
  classes: [OriginController, HttpServerHost],
  config: { CALLER_ORIGIN_KNOWN: '*.velo.example', CALLER_ORIGIN_FORBIDDEN: 'scraper.example' },
});

const shop = await app.inject({ method: 'GET', path: '/origin', headers: { origin: 'https://shop.velo.example' } });
out('shop', shop.body);

const developer = await app.inject({ method: 'GET', path: '/origin', headers: { referer: 'http://localhost:4200/bikes' } });
out('developer', developer.body);
await app.stop(); // hide`,
      },
    ],
    nest: 'CORS (`app.enableCors`) answers the browser; a mark on the call for the handler is code of your own.',
  },
  {
    id: 'origin-check',
    label: '@CallerOriginCheck: refusing a forbidden host',
    summary:
      'With `CALLER_ORIGIN_SHOULD_REFUSE=true`, `@CallerOriginCheck` refuses a call from a `forbidden` host (`ForbiddenOriginError`, 403) and a call that changes something with no host at all (`MissingOriginError`, 403): a browser always sends `Origin` with a `POST`, so a page that hides it does not get past. A `POST` with the host only in the query (`?--origin=`) is refused as one without a host. A safe method (`GET`, `HEAD`, `OPTIONS`) passes without a host. Turned off, every call passes, so it is switched on per environment. It classifies the host itself and needs no `@CallerOrigin`; `Origin` and `Referer` never come from the query.',
    examples: [
      {
        id: 'headers-origin-check',
        title: 'An order from the shop and one from a blocked site',
        intro: 'A refused call names its error.',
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

const order = await app.inject({ method: 'POST', path: '/orders', headers: { origin: 'https://shop.velo.example' } });
out('status', order.status);

const scraped = await app.inject({ method: 'POST', path: '/orders', headers: { origin: 'https://scraper.example' } });
out('status', scraped.status);
out('error', (scraped.body as { name: string }).name);
await app.stop(); // hide`,
      },
    ],
    nest: '`enableCors({ origin })` makes the browser hide the answer from another site; the call itself still runs on the server. Refusing it is a guard of your own.',
  },
  {
    id: 'ip',
    label: '@CallerIp: the address behind the proxies you trust',
    summary:
      '`@CallerIp` takes the client address from `X-Forwarded-For` (or `Forwarded`, RFC 7239) only when the connection comes from a proxy of `CALLER_IP_TRUSTED_PROXIES`; anyone else can write that header, so from anyone else the connection’s own address counts. It walks the header from the right and stops at the first hop that is not a trusted proxy, so `1.2.3.4, 8.8.8.8` through the load balancer is still `8.8.8.8`. Through it, `192.0.2.10` is a known address (`isKnownIp`) and `198.51.100.7` a VPN (`isVpn`); a documentation address such as `203.0.113.9` has no country. The address gives `caller.country` and `caller.timeZone` (geoip-lite, about 100 MB, loaded on the first lookup), and `caller.isKnownIp` / `caller.isVpn` from `CALLER_IP_KNOWN` / `CALLER_IP_VPN`. The address is personal data: masked in logs, never propagated, never read from the query.',
    examples: [
      {
        id: 'headers-ip',
        title: 'A rider behind the load balancer, and a stranger',
        intro:
          '`ip` of `inject` is the address the connection comes from: the load balancer at 10.0.0.5, or someone straight from the internet.',
        kind: 'run',
        logs: false,
        code: `import { Field, Output } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { caller } from '@leyyo/caller';
import { CallerIp } from '@leyyo/caller-ip';
import { testKit } from '@leyyo/test';
import { Public } from '@leyyo/security';

class WhereView {
  @Field('leyyo.core.PlainText | undefined') ip?: string;
  @Field('leyyo.core.PlainText | undefined') country?: string;
  @Field('leyyo.core.PlainText | undefined') timeZone?: string;
  @Field('boolean | undefined') isKnownIp?: boolean;
  @Field('boolean | undefined') isVpn?: boolean;
}

@Controller({ path: '/where' })
@Public()
@CallerIp()
class WhereController {
  @Get()
  @Output(WhereView)
  read(): WhereView {
    const { ip, country, timeZone, isKnownIp, isVpn } = caller;
    return { ip, country, timeZone, isKnownIp, isVpn };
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

const rider = await app.inject({ method: 'GET', path: '/where', ip: '10.0.0.5', headers: { 'x-forwarded-for': '8.8.8.8' } });
out('rider', rider.body);

const stranger = await app.inject({ method: 'GET', path: '/where', ip: '203.0.113.9', headers: { 'x-forwarded-for': '8.8.8.8' } });
out('stranger', stranger.body);
await app.stop(); // hide`,
      },
    ],
    nest: "Express reads `X-Forwarded-For` with `app.set('trust proxy', ...)` on its own adapter; the country, the time zone and the lists are a library and code of your own.",
  },
  {
    id: 'proxies',
    level: 'expert',
    principles: ['secure-by-default'],
    label: 'Trusted proxies: which hop is the client',
    summary:
      'Every proxy on the way (a load balancer, the gateway) adds the address it got the call from to `X-Forwarded-For`; a client can write that header too, so only the right end of it is true, and only as far as the hops are yours. `ipResolver` starts at the connection’s own address (the peer): when the peer is not in `CALLER_IP_TRUSTED_PROXIES` it is the client, whatever the headers say. When it is, the header is walked from the right, through every hop in the list, and the first hop that is not in it is the client; when every hop is trusted, the leftmost one is (`10.0.0.5` alone gives `10.0.0.5`). So a hop a client writes in front of the real ones never wins, and a client that reaches the service directly can not choose its address. The list takes addresses, CIDR ranges and the names `loopback`, `linklocal`, `uniquelocal` (by proxy-addr), separated by `;`; empty (the default) means no proxy is trusted and the headers are never read. `CALLER_IP_FORWARDED_HEADERS` names the headers the proxies write: `X-Forwarded-For` by default, `Forwarded` (RFC 7239) when they write that one, both only when every proxy writes both; a header not listed is never read, so a client can not slip in the one the proxies leave alone (by default a `Forwarded` alone gives the peer). With both, two addresses that differ are both doubted and the peer counts. An `unknown` or obfuscated (`_hidden`) node of `Forwarded` gives no address at all, never a wrong one. `CALLER_IP_CLIENT_HEADER` names a header a CDN fills with the client alone (`CF-Connecting-IP`), believed only when the peer is trusted. An IPv4 address mapped into IPv6 (`::ffff:10.0.12.5`) is read as IPv4. A malformed range (`10.0.0.0/33`, `leyyo.caller.ip.invalid-address`) or an unknown header (`X-Real-Ip`, `leyyo.caller.ip.unknown-forwarded-header`) fails the config load, or `ipResolver.settings.configure(...)` with a `DeveloperError`, never a call. `proxyAddr`, the proxy-addr package the lists are matched with, is re-exported by `@leyyo/caller-ip` for code that has to match the same lists. Behind a gateway the gateway’s own header has a list of its own: see behind a gateway.',
    examples: [
      {
        id: 'headers-proxies',
        title: 'Behind a load balancer and the gateway',
        intro:
          '`ipResolver.resolve(peer, headers)` is what `@CallerIp` runs for each call, here called by hand: the peer is the gateway at 10.0.12.5, the load balancer before it 10.0.0.5.',
        kind: 'run',
        logs: false,
        code: `import { ipResolver } from '@leyyo/caller-ip';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [],
  config: { CALLER_IP_TRUSTED_PROXIES: '10.0.0.5; 10.0.12.0/24', CALLER_IP_GEO: false },
});
const gateway = '10.0.12.5';

const client = ipResolver.resolve(gateway, { 'x-forwarded-for': '8.8.8.8, 10.0.0.5' });
out('client', client);

const forged = ipResolver.resolve(gateway, { 'x-forwarded-for': '1.2.3.4, 8.8.8.8, 10.0.0.5' });
out('forged', forged);

const direct = ipResolver.resolve('203.0.113.9', { 'x-forwarded-for': '8.8.8.8' });
out('direct', direct);
await app.stop(); // hide`,
      },

      {
        id: 'headers-proxies-forwarded',
        title: 'Forwarded and a header of the CDN',
        intro:
          'The proxies write `Forwarded` (RFC 7239) instead, and a CDN in front of them names the client in `CF-Connecting-IP`.',
        kind: 'run',
        logs: false,
        code: `import { ipResolver } from '@leyyo/caller-ip';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [],
  config: { CALLER_IP_TRUSTED_PROXIES: '10.0.0.5; 10.0.12.0/24', CALLER_IP_GEO: false },
});
const gateway = '10.0.12.5';

ipResolver.settings.configure({ forwardedHeaders: ['Forwarded'] });
out('ipv4', ipResolver.resolve(gateway, { forwarded: 'for=8.8.8.8;proto=https, for=10.0.0.5' }));
out('ipv6', ipResolver.resolve(gateway, { forwarded: 'for="[2001:db8::17]:4711", for=10.0.0.5' }));

ipResolver.settings.configure({ clientHeader: 'CF-Connecting-IP' });
out('from the CDN', ipResolver.resolve(gateway, { 'cf-connecting-ip': '8.8.4.4' }));
out('from a stranger', ipResolver.resolve('203.0.113.9', { 'cf-connecting-ip': '8.8.4.4' }));
await app.stop(); // hide`,
      },
    ],
    nest: "Express’s `app.set('trust proxy', ...)` takes the same kind of list (it uses proxy-addr too) and gives `req.ip`; `Forwarded`, a CDN’s own header and two headers that disagree are left to code of your own, and a wrong list is only found by its effect.",
  },
  {
    id: 'geo',
    label: '@leyyo/caller-geo: countries, currencies and time zones',
    summary:
      'The reference data behind `caller.country` and `caller.timeZone`: countries (ISO 3166-1), currencies (ISO 4217) and time zones (IANA), looked up in any form (`tr`, `TUR`, `792`), with country names in a language, and validators for DTO fields that take only the canonical form. `ExchangeCurrencyItems` lists the currencies every amount of an exchange portion is stored in (`@Exchange` of `@leyyo/entity`): `try`, `usd`, `eur`, `inr`, in lower case; it may grow but never shrinks, since stored amounts keep the currencies they were written in. The libraries `geo` reads are re-exported so an application uses the same data and versions: `isoCountries` (i18n-iso-countries: codes and names), `countryToCurrency` (country-to-currency: the currency of a country), `currencyCodes` (currency-codes: ISO 4217) and `countriesAndTimezones` (countries-and-timezones: the IANA zones of a country).',
    examples: [
      {
        id: 'headers-geo',
        title: 'Türkiye, the euro and Istanbul’s time',
        intro: 'A code is found in any of its forms.',
        kind: 'run',
        logs: false,
        code: `import { ExchangeCurrencyItems, geo } from '@leyyo/caller-geo';

const turkey = geo.findCountry('tur');
out('currency', turkey?.currency);
out('name in Turkish', geo.countryName('DE', 'tr'));

const euro = geo.findCurrency('EUR');
out('countries', euro?.countries.length);

const istanbul = geo.findTimeZone('Europe/Istanbul');
out('offset', istanbul?.utcOffsetMinutes);

out('exchange currencies', ExchangeCurrencyItems);`,
      },

      {
        id: 'headers-geo-validators',
        title: 'An address with codes as a user typed them',
        intro:
          'The validators refuse a code that is not in its canonical form: a field stores one form.',
        kind: 'run',
        logs: false,
        code: `import { Field, parseInput, ValidationError } from '@leyyo/core';
import { IsCountry, IsCurrency, IsTimeZone } from '@leyyo/caller-geo';

class AddressDto {
  @Field('leyyo.core.PlainText') @IsCountry() country!: string;
  @Field('leyyo.core.PlainText') @IsCurrency() currency!: string;
  @Field('leyyo.core.PlainText') @IsTimeZone() timeZone!: string;
}

try {
  parseInput({ country: 'tr', currency: 'TRY', timeZone: 'Istanbul' }, AddressDto);
} catch (e) {
  const error = e as ValidationError;
  out('fields', error.items.map((i) => i.params['path']));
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
        code: `import { Field, Output } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { caller } from '@leyyo/caller';
import { CallerApp } from '@leyyo/caller-app';
import { CallerLanguage } from '@leyyo/caller-language';
import { CallerOrigin } from '@leyyo/caller-origin';
import { testKit } from '@leyyo/test';
import { Public } from '@leyyo/security';

class HookCaller {
  @Field('leyyo.core.PlainText | undefined') language?: string;
  @Field('leyyo.core.PlainText | undefined') appName?: string;
  @Field('leyyo.core.PlainText | undefined') appVersion?: string;
  @Field('leyyo.core.PlainText | undefined') originHost?: string;
}

@Controller({ path: '/payments/paid' })
@Public()
@CallerLanguage()
@CallerApp()
@CallerOrigin()
class PaidHookController {
  @Get()
  @Output(HookCaller)
  paid(): HookCaller {
    const { language, appName, appVersion, originHost } = caller;
    return { language, appName, appVersion, originHost };
  }
}

const app = await testKit.app({ classes: [PaidHookController, HttpServerHost] });

const hook = await app.inject({
  method: 'GET',
  path: '/payments/paid?--accept-language=tr&--app=velo-pay/1.0.0&--origin=https://shop.velo.example',
});
out('from the query', hook.body);

const both = await app.inject({ method: 'GET', path: '/payments/paid?--accept-language=tr', headers: { 'accept-language': 'de' } });
out('the header wins', both.body);
await app.stop(); // hide`,
      },
    ],
    nest: 'No convention: a handler reads `@Query("lang")` beside `@Headers(...)` by hand, and nothing keeps a token or an origin out of the query.',
  },
  {
    id: 'own',
    label: 'A middleware of your own',
    summary:
      '`defineCallerEnricher` makes a middleware like the packages’: it runs in HTTP, GraphQL, WebSocket and gRPC calls, reads a header (or its query stand-in) with `callerHeaders.read`, and writes into a context of your own. It never ends a call: an error is logged as a warning (`caller middleware failed`, with the error and the middleware’s FQN) and the call goes on without the field. A check that must refuse a call is a guard, not an enricher.',
    examples: [
      {
        id: 'headers-own',
        title: 'The tenant of the call, from a Tenant header',
        intro:
          'The field is marked `propagate`, so the services this call calls get it too. The last call sends a value the enricher refuses: a warning in the log, and the call goes on.',
        kind: 'run',
        logs: false,
        code: `import { defineAslRules, defineNamespace, DeveloperError, Field, Output } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { callerHeaders, defineCallerEnricher } from '@leyyo/caller';
import { testKit } from '@leyyo/test';
import { Public } from '@leyyo/security';

const FQN = defineNamespace('velo.shop');

const callTenant = defineAslRules<{ tenantId: string }>(FQN.of('CallTenant'), {
  tenantId: { type: 'leyyo.core.PlainText', propagate: true },
});

const tenantDef = defineCallerEnricher(FQN.of('CallerTenant'), (ctx) => {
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

class TenantView {
  @Field('leyyo.core.PlainText | undefined') tenantId?: string;
}

@Controller({ path: '/tenant' })
@Public()
@CallerTenant()
class TenantController {
  @Get()
  @Output(TenantView)
  read(): TenantView {
    return { tenantId: callTenant.tenantId };
  }
}

const app = await testKit.app({ classes: [TenantController, HttpServerHost] });

const izmir = await app.inject({ method: 'GET', path: '/tenant', headers: { tenant: 'izmir-shop' } });
out('izmir', izmir.body);

const berlin = await app.inject({ method: 'GET', path: '/tenant?--tenant=berlin-shop' });
out('berlin', berlin.body);

const broken = await app.inject({ method: 'GET', path: '/tenant', headers: { tenant: 'DROP TABLE' } });
out('status', broken.status);
out('broken', broken.body);
await app.stop(); // hide`,
      },
    ],
    nest: 'A middleware of your own reads `req.headers`, and a request-scoped provider or `AsyncLocalStorage` of your own carries the value; HTTP only.',
  },
  {
    id: 'readers',
    level: 'expert',
    label: 'The readers, also outside a call',
    summary:
      'Each middleware is a thin layer over a reader that works on its own, for a job, a WebSocket message, a test or a header that came another way: `agentParser.parse(userAgent)` (by ua-parser-js; the same text is parsed once and kept, up to 1,000 of them, so a second call answers the same object), `appParser.parse(value)` (`<name>/<version>`, the version cleaned by semver: `v2.9` is `2.9.0`; an app with a minimum and no version counts as outdated; an unknown app without a version is `{ name, isKnown: false, isOutdated: false }`), `languageReader.resolve(acceptLanguage)` (the language policy of the core picks the tag), `originClassifier.classify(origin, referer)` (`Origin: null` falls back to `Referer`) and `ipResolver` (`resolve`, `classify`, `locate`). Each has `settings`: `configure({...})` in code wins over the `CALLER_*` keys, is checked like them, and `configure({ isEnabled: false })` turns the reader off (it then answers `undefined`), as `CALLER_APP=off` does. `UAParser` (ua-parser-js) and `semver` are re-exported by `@leyyo/caller-agent` and `@leyyo/caller-app`, so code that needs more of them uses the same version the readers do.',
    examples: [
      {
        id: 'headers-readers',
        title: 'A tablet, an app, a language, a page and an office',
        intro: 'No request at all: the readers are called with the values themselves.',
        kind: 'run',
        logs: false,
        code: `import { agentParser } from '@leyyo/caller-agent';
import { appParser } from '@leyyo/caller-app';
import { languageReader } from '@leyyo/caller-language';
import { originClassifier } from '@leyyo/caller-origin';
import { ipResolver } from '@leyyo/caller-ip';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [],
  config: {
    CALLER_APP_KNOWN: 'velo-app',
    CALLER_APP_MINIMUM: 'velo-app=3.0.0',
    CALLER_ORIGIN_KNOWN: '*.velo.example',
    CALLER_IP_KNOWN: '192.0.2.0/24',
  },
});

const tablet = agentParser.parse(
  'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
);
out('tablet', tablet);
out('app', appParser.parse('velo-app/v2.9'));
out('language', languageReader.resolve('de-CH, fr;q=0.5'));
out('origin', originClassifier.classify('null', 'https://shop.velo.example/cart'));
out('office', ipResolver.classify('192.0.2.10'));

appParser.settings.configure({ isEnabled: false });
out('app, reader off', appParser.parse('velo-app/3.2.0'));
await app.stop(); // hide`,
      },
    ],
    nest: 'Nothing to reuse: the parsing lives in the middleware or guard each service wrote, and its settings are wherever that code reads them.',
  },
  {
    id: 'authors',
    level: 'guru',
    label: 'For package authors',
    summary:
      'What the `@leyyo/caller-*` packages are built from, for a package of the same kind. `defineCallerEnricher(fqn, enrich, options)` runs in the contexts of `CALLER_CONTEXTS` (`http`, `graphql`, `ws`, `grpc`: the ones with a caller’s request); with `{ isReplacedByGateway: true }` it does nothing while the gateway’s header fills `caller` (`callerGatewaySwitch.isOn(ctx)`; only `@leyyo/caller-gateway` sets its check, with `useCheck`). `new CallerSettings(ConfigClass)` gives a reader its `settings`: the `@Config` section (switchable, so `<PREFIX>=off` turns it off) with values in code on top, checked by the section’s `validate` (`leyyo.caller.invalid-settings` when it refuses without a developer error of its own). `LruCache` keeps costly results that repeat (parsed user agents, IP lookups) and forgets the least recently used one when full (1,000 entries by default), counting them in `evicted`; `get(key, compute)` computes a key only when it is not kept (here `okhttp` was pushed out by `Wget`, since `curl` was used after it). `OriginKindItems` lists the kinds of `caller.originKind`, to validate a value that came from elsewhere. `sessionChanges` tells packages that must not import each other that a call’s session changed: `@leyyo/caller-session` calls `notify`, `@leyyo/caller-csrf` listens with `onChange` and renews its token (see cookies, sessions and limits).',
    examples: [
      {
        id: 'headers-authors',
        title: 'A cache of two user agents, and the lists',
        intro: 'The third agent pushes out the one used longest ago.',
        kind: 'run',
        logs: false,
        code: `import { CALLER_CONTEXTS, LruCache, OriginKindItems } from '@leyyo/caller';

const products = new LruCache<string, string>(2);
const productOf = (agent: string): string => agent.split('/')[0] ?? agent;

products.get('curl/8.7.1', productOf);
products.get('okhttp/4.12.0', productOf);
products.get('curl/8.7.1', productOf);
products.get('Wget/1.24.5', productOf);
out('size', products.size);
out('evicted', products.evicted);

out('contexts', CALLER_CONTEXTS);
out('origin kinds', OriginKindItems);`,
      },
    ],
    nest: 'No shared base: each middleware and guard is written on its own, with its own cache and settings.',
  },
];

/**
 * The sections of `/behind-a-gateway/`. They are run with the sections of `/reading-headers/` (the
 * page `headers` of `commands/examples.cjs`), so both pages read `headers.generated.json`.
 */
export const GATEWAY_SECTIONS: readonly PiiSink[] = [
  {
    id: 'header',
    label: 'One header from the gateway',
    summary:
      'The gateway runs the caller middleware once, for the client’s own headers, and `callerGateway.write(headers)` puts what they found into the headers of the call it sends on, as one `Caller` header; any `Caller` the client sent is removed first, in any case. The service behind it runs `@CallerFromGateway`, best for every call (`pipeline.use(registry.get(CallerFromGateway))`): it writes the fields into `caller` and sets the language of the call through the language policy, as `@CallerLanguage` would. While it is on, `@CallerLanguage`, `@CallerAgent`, `@CallerApp` and `@CallerOrigin` read nothing, wherever they stand, and `@CallerIp` writes only `caller.ip`. The header carries every field of `caller` but the personal data and the token’s (`ip`, `userId`, `clientId`, `sessionId`, `actorId`): the address comes from the forwarded headers, and each service checks the token itself. A missing header gives no fields (a health probe that skips the gateway has none), a broken one no fields and a warning; the call is never refused for it. The checks that refuse a call (`@CallerAppCheck`, `@CallerOriginCheck`) keep reading their own headers. The carried fields are marked `propagate`, so they travel on in `baggage` to the services this one calls.',
    examples: [
      {
        id: 'gateway-header',
        title: 'The gateway and an orders service in one application',
        intro:
          'The client calls the gateway from 203.0.113.9; the gateway calls the orders service from 10.0.12.5 with the header it wrote and a `User-Agent` of its own, which the service does not read. The `CALLER` the client slipped into the forwarded headers is gone.',
        kind: 'run',
        logs: false,
        code: `import { Field, Output, pipeline, registry } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { caller } from '@leyyo/caller';
import { CallerAgent } from '@leyyo/caller-agent';
import { CallerApp } from '@leyyo/caller-app';
import { CallerLanguage } from '@leyyo/caller-language';
import { CallerOrigin } from '@leyyo/caller-origin';
import { CallerIp } from '@leyyo/caller-ip';
import { callerGateway, CallerFromGateway } from '@leyyo/caller-gateway';
import { testKit } from '@leyyo/test';
import { Public } from '@leyyo/security';

class Forwarded {
  @Field('leyyo.core.PlainText') caller!: string;
}
class OrdersCaller {
  @Field('leyyo.core.PlainText | undefined') ip?: string;
  @Field('leyyo.core.PlainText | undefined') language?: string;
  @Field('leyyo.core.PlainText | undefined') browser?: string;
  @Field('leyyo.core.PlainText | undefined') appName?: string;
  @Field('boolean | undefined') isKnownApp?: boolean;
  @Field('leyyo.core.PlainText | undefined') originKind?: string;
}

@Controller({ path: '/gateway' })
@Public()
@CallerLanguage()
@CallerAgent()
@CallerApp()
@CallerOrigin()
class GatewayController {
  @Get()
  @Output(Forwarded)
  forward(): Forwarded {
    // The headers of the call the gateway sends on, with a Caller the client wrote.
    const headers: Record<string, string> = { accept: 'application/json', CALLER: 'is-known-app=?1' };
    callerGateway.write(headers);
    out('headers', headers);
    return { caller: headers['Caller'] ?? '' };
  }
}

@Controller({ path: '/orders' })
@Public()
@CallerAgent()
class OrdersController {
  @Get()
  @Output(OrdersCaller)
  list(): OrdersCaller {
    const { ip, language, browser, appName, isKnownApp, originKind } = caller;
    return { ip, language, browser, appName, isKnownApp, originKind };
  }
}

pipeline.use(registry.get(CallerFromGateway)).use(registry.get(CallerIp));
const app = await testKit.app({
  classes: [GatewayController, OrdersController, HttpServerHost],
  config: {
    CALLER_GATEWAY_TRUSTED_PROXIES: '10.0.12.0/24',
    CALLER_IP_TRUSTED_PROXIES: '10.0.12.0/24',
    CALLER_IP_GEO: false,
    CALLER_APP_KNOWN: 'velo-app',
    CALLER_ORIGIN_KNOWN: '*.velo.example',
  },
});

const atGateway = await app.inject({
  method: 'GET',
  path: '/gateway',
  ip: '203.0.113.9',
  headers: {
    'accept-language': 'tr-TR,en;q=0.8',
    'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
    app: 'velo-app/3.2.0',
    origin: 'https://shop.velo.example',
  },
});

const orders = await app.inject({
  method: 'GET',
  path: '/orders',
  ip: '10.0.12.5',
  headers: {
    caller: (atGateway.body as Forwarded).caller,
    'x-forwarded-for': '203.0.113.9',
    'user-agent': 'velo-gateway/1.0',
  },
});
out('caller', orders.body);
await app.stop(); // hide`,
      },
    ],
    nest: 'Nothing like it: each service behind a gateway parses the forwarded headers again, or the gateway sends values in headers of its own choosing that every service reads and trusts by hand.',
  },
  {
    id: 'trust',
    level: 'expert',
    principles: ['secure-by-default'],
    label: 'Whom the header is believed from',
    summary:
      'The `Caller` header carries no signature, so it is believed only from the connection’s own address (the peer, never a forwarded one) when that is in `CALLER_GATEWAY_TRUSTED_PROXIES`; empty, the default, means never. From any other peer the call is read as if the service had no gateway: the header is ignored (a warning at most once a minute, with the number ignored since), the header middleware read the client’s own headers again and `@CallerIp` checks the address lists again, so a client that reaches the service directly can not write its fields. A call from the gateway without the header gets no fields, and the header middleware stay off for it. The header is never taken from the query (`?--caller=`), as the gateway only removes the header: such a call from the gateway gets the address and no other field. There are two lists, for two questions: `CALLER_GATEWAY_TRUSTED_PROXIES` names the gateways whose `Caller` is believed, `CALLER_IP_TRUSTED_PROXIES` every proxy whose forwarded hop is believed, the gateway and each load balancer before it (see trusted proxies on reading headers for how the hops are walked). A malformed list fails the config load (`leyyo.caller.gateway.invalid-address` in `callerGateway.settings.configure`), and so does `CALLER_GATEWAY_HEADER` when it is not a header name (`leyyo.caller.gateway.invalid-header`).',
    examples: [
      {
        id: 'gateway-trust',
        title: 'The gateway’s header from the gateway, and from a stranger',
        intro:
          'Both calls send the gateway’s `Caller`, an `X-Forwarded-For` and a desktop `User-Agent`; only the peer changes. The load balancer at 10.0.0.5 is a trusted proxy too.',
        kind: 'run',
        logs: false,
        code: `import { Field, Output, pipeline, registry } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { caller } from '@leyyo/caller';
import { CallerAgent } from '@leyyo/caller-agent';
import { CallerIp } from '@leyyo/caller-ip';
import { CallerFromGateway } from '@leyyo/caller-gateway';
import { testKit } from '@leyyo/test';
import { Public } from '@leyyo/security';

class StockCaller {
  @Field('leyyo.core.PlainText | undefined') ip?: string;
  @Field('leyyo.core.PlainText | undefined') deviceType?: string;
  @Field('leyyo.core.PlainText | undefined') browser?: string;
  @Field('boolean | undefined') isVpn?: boolean;
}

@Controller({ path: '/stock' })
@Public()
@CallerAgent()
class StockController {
  @Get()
  @Output(StockCaller)
  read(): StockCaller {
    const { ip, deviceType, browser, isVpn } = caller;
    return { ip, deviceType, browser, isVpn };
  }
}

pipeline.use(registry.get(CallerFromGateway)).use(registry.get(CallerIp));
const app = await testKit.app({
  classes: [StockController, HttpServerHost],
  config: {
    CALLER_GATEWAY_TRUSTED_PROXIES: '10.0.12.0/24',
    CALLER_IP_TRUSTED_PROXIES: '10.0.0.5; 10.0.12.0/24',
    CALLER_IP_VPN: '198.51.100.0/24',
    CALLER_IP_GEO: false,
  },
});
const headers = {
  caller: 'device-type=mobile, browser="Mobile Safari", is-vpn=?1',
  'x-forwarded-for': '198.51.100.7, 10.0.0.5',
  'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
};

const fromGateway = await app.inject({ method: 'GET', path: '/stock', ip: '10.0.12.5', headers });
out('from the gateway', fromGateway.body);

const fromStranger = await app.inject({ method: 'GET', path: '/stock', ip: '203.0.113.9', headers });
out('from a stranger', fromStranger.body);
await app.stop(); // hide`,
      },
    ],
    nest: "Nothing built in: Express's `trust proxy` covers `X-Forwarded-*` only; a header of the gateway is believed by code of your own, or by a network rule that keeps everyone but the gateway out.",
  },
  {
    id: 'format',
    level: 'guru',
    label: 'The header’s format',
    summary:
      '`structuredFieldFormat` writes the fields as an RFC 8941 dictionary with kebab-case keys (by the `structured-headers` package, re-exported as `structuredHeaders`): a text bare where a token fits and the field allows it, else quoted; booleans as `?0` and `?1`; empty fields and text that is not printable ASCII left out. `callerGateway.header()` gives the value for the running call’s caller, `callerGateway.read(value)` the fields of a value, each checked: a text field takes a non-empty string, a boolean field a boolean, `originKind` one of `OriginKindItems`; a value that fails is left out with a warning, a value that is no dictionary (`{"country":"TR"}` with the default format) gives nothing and a warning. A gateway that is not a leyyo application may write another format: give it to both sides once at startup with `callerGateway.useFormat({ parse, format })`; whatever its `parse` returns is checked the same way. `CALLER_GATEWAY_HEADER` renames the header on both sides.',
    examples: [
      {
        id: 'gateway-format',
        title: 'Writing and reading the header, and a gateway that speaks JSON',
        intro: 'A value of the wrong type is left out with a warning.',
        kind: 'run',
        logs: false,
        code: `import { callerGateway, structuredFieldFormat } from '@leyyo/caller-gateway';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [] });

const header = structuredFieldFormat.format({
  language: 'tr',
  timeZone: 'Europe/Istanbul',
  isVpn: false,
  browser: 'Mobile Safari',
  deviceModel: 'Ğ-phone',
  originKind: 'known',
});
out('header', header);
out('fields', callerGateway.read('country=TR, is-vpn="no", origin-kind=partner'));

callerGateway.useFormat({
  parse: (value) => JSON.parse(value) as Record<string, unknown>,
  format: (fields) => JSON.stringify(fields),
});
out('fields', callerGateway.read('{"country":"TR","isVpn":1}'));
callerGateway.useFormat(structuredFieldFormat); // hide
await app.stop(); // hide`,
      },
    ],
    nest: 'No format of its own: values travel in headers named and encoded by each team, parsed by hand on the other side.',
  },
];

/** Every section whose examples run on the page `headers`: both pages. */
export const HEADERS_SECTIONS: readonly PiiSink[] = [...READING_SECTIONS, ...GATEWAY_SECTIONS];
