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

/**
 * The hidden harness of the examples: the test application with its config (what `.env` holds in
 * an application) and `request`, a client calling the running service.
 */
const APP = (classes: string, config = '{}') => `// hide-start
const app = await testKit.app({ classes: [${classes}, HttpServerHost], config: ${config} });
interface Sent {
  method?: 'GET' | 'POST';
  headers?: Record<string, string>;
  ip?: string;
}
const request = (path: string, sent: Sent = {}) =>
  app.inject({ method: sent.method ?? 'GET', path, headers: sent.headers ?? {}, ...(sent.ip === undefined ? {} : { ip: sent.ip }) });
// hide-end`;

/** The hidden harness of an example without routes: the config, as `.env` gives it. */
const CONFIG = (config: string) =>
  `const app = await testKit.app({ classes: [], config: ${config} }); // hide`;

/** The `User-Agent` of Safari on an iPhone. */
const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';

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
        title: 'A support ticket that already knows the phone',
        intro:
          'Support’s first three questions were always the same: which app version, which phone, which language. Now a ticket takes them from the call itself. The handler parses no header; it reads `caller`, which the decorators filled. `request` stands for the Velo app calling the service (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/support/ticket.controller.ts
import { Field, Output } from '@leyyo/core';
import { Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { caller } from '@leyyo/caller';
import { CallerAgent } from '@leyyo/caller-agent';
import { CallerApp } from '@leyyo/caller-app';
import { CallerLanguage } from '@leyyo/caller-language';
import { CallerOrigin } from '@leyyo/caller-origin';
import { testKit } from '@leyyo/test'; // hide
import { Public } from '@leyyo/security';

class TicketDto {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText | undefined')
  language?: string;

  @Field('leyyo.core.PlainText | undefined')
  os?: string;

  @Field('leyyo.core.PlainText | undefined')
  deviceType?: string;

  @Field('leyyo.core.PlainText | undefined')
  appName?: string;

  @Field('leyyo.core.PlainText | undefined')
  appVersion?: string;

  @Field('leyyo.core.PlainText | undefined')
  originHost?: string;
}

@Controller({ path: '/tickets' })
@Public()
@CallerLanguage()
@CallerAgent()
@CallerApp()
@CallerOrigin()
class TicketController {
  @Post()
  @Output(TicketDto)
  open(): TicketDto {
    // What support used to ask the rider; a header that was not sent leaves its field empty
    const { language, os, deviceType, appName, appVersion, originHost } = caller;
    return { id: 't-311', language, os, deviceType, appName, appVersion, originHost };
  }
}
${APP('TicketController')}

const ticket = await request('/tickets', {
  method: 'POST',
  headers: {
    'accept-language': 'tr-TR,en;q=0.8',
    'user-agent': '${IPHONE}',
    app: 'velo-app/3.2.0',
    origin: 'https://shop.velo.example',
  },
});
out('ticket.body', ticket.body);
await app.stop(); // hide`,
      },
    ],
    nest: 'No reader of its own: `@Headers()` gives the raw values, and each service parses the language, the user agent (ua-parser-js) and the rest on its own.',
  },
  {
    id: 'language',
    label: '@CallerLanguage: the language of the answer',
    summary:
      '`@CallerLanguage` only knows where the caller sends its language (`Accept-Language`, or `CALLER_LANGUAGE_HEADER`); which tags a service serves and how one is picked is the language policy of the core: ISO 639-1 languages by default, so `de-CH` is served as `de`, and locales such as `de-CH` with `@leyyo/i18n-locale`. A caller who asks for nothing the policy serves, or sends no header, gets the default language; `tr-TR,en;q=0.8` is `tr`. The tag becomes the language of the call (`callLanguage`), which the rest of i18n reads: error texts, `Content-Language` of the answer and the `Accept-Language` of the calls this call makes to other services. `CALLER_LANGUAGE=off` turns it off. It also reads the caller’s own time zone from the `Timezone` header, an IANA name (`Europe/Berlin`): checked against the zones the runtime knows (`Intl`) and written, as the runtime spells it, into `caller.timeZone` with `caller.isTimeZoneStated: true`. The zone `@CallerIp` guesses from the address never replaces it, whatever order the two run in; an offset (`+03:00`) or an unknown name is ignored. `CALLER_LANGUAGE_TIME_ZONE_HEADER` renames the header, `CALLER_LANGUAGE_HAS_TIME_ZONE=false` reads none, and `languageReader.timeZoneOf(value)` gives the name outside a call. Why the header wins: an address says where the network is, a roaming SIM or a VPN included; the phone knows the zone its rider lives in.',
    examples: [
      {
        id: 'headers-language',
        title: 'The receipt language for a rider in Zurich, and one in Klingon',
        intro:
          'Receipts are written in the rider’s language when Velo has it. A rider in Zurich sends Swiss German first; a fan sends Klingon, which Velo does not speak, and gets the default.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/receipt.controller.ts
import { Field, Output } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { caller } from '@leyyo/caller';
import { CallerLanguage } from '@leyyo/caller-language';
import { testKit } from '@leyyo/test'; // hide
import { Public } from '@leyyo/security';

class ReceiptDto {
  @Field('leyyo.core.PlainText')
  rentalId!: string;

  @Field('leyyo.core.PlainText | undefined')
  writtenIn?: string;
}

@Controller({ path: '/receipts' })
@Public()
@CallerLanguage() // Accept-Language, through the language policy
class ReceiptController {
  @Get('/r-1042')
  @Output(ReceiptDto)
  receipt(): ReceiptDto {
    return { rentalId: 'r-1042', writtenIn: caller.locale };
  }
}
${APP('ReceiptController')}

const zurich = await request('/receipts/r-1042', { headers: { 'accept-language': 'de-CH, fr;q=0.5' } });
out('zurich.body', zurich.body);

const klingon = await request('/receipts/r-1042', { headers: { 'accept-language': 'tlh' } });
out('klingon.body', klingon.body);
await app.stop(); // hide`,
      },
      {
        id: 'headers-time-zone',
        title: 'Ride times on the rider’s own clock',
        intro:
          'A rider from Berlin on holiday saw her ride end at 11:30 when she had parked at half past six: her roaming SIM goes out through an address the geo lookup puts in Chicago. The Velo app now sends the phone’s zone in `Timezone`, and the ride history shows times on her clock. The web shop sends no such header, so the zone of the address is all it has.',
        kind: 'run',
        logs: false,
        code: `// src/rides/ride.controller.ts
import { Field, Output } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { caller } from '@leyyo/caller';
import { CallerIp } from '@leyyo/caller-ip';
import { CallerLanguage } from '@leyyo/caller-language';
import { testKit } from '@leyyo/test'; // hide
import { Public } from '@leyyo/security';

class RideDto {
  @Field('leyyo.core.PlainText')
  rideId!: string;

  @Field('leyyo.core.PlainText')
  endedAt!: string;
}

@Controller({ path: '/rides' })
@Public()
@CallerLanguage() // Accept-Language, and the zone the caller states in Timezone
@CallerIp() // the zone of the address, when the caller stated none
class RideController {
  @Get('/r-1042')
  @Output(RideDto)
  ride(): RideDto {
    const ended = new Date('2026-12-02T17:30:00Z'); // stored in UTC
    const endedAt = ended.toLocaleString('en-GB', { timeZone: caller.timeZone ?? 'UTC', timeZoneName: 'short' });
    return { rideId: 'r-1042', endedAt };
  }
}
// .env: CALLER_IP_GEO=true (the zone of the address; off by default)
${APP('RideController', '{ CALLER_IP_GEO: true }')}

// The Velo app on her phone, through the roaming SIM's address
const phone = await request('/rides/r-1042', { ip: '8.8.8.8', headers: { timezone: 'Europe/Berlin' } });
out('phone.body', phone.body);

// The web shop, from the same address, with no Timezone header
const webShop = await request('/rides/r-1042', { ip: '8.8.8.8' });
out('webShop.body', webShop.body);
await app.stop(); // hide`,
      },
    ],
    nest: 'Nothing built in: `@Headers("accept-language")` gives the raw text; nestjs-i18n has resolvers of its own, for its own texts only.',
  },
  {
    id: 'agent',
    label: '@CallerAgent: the browser and the device',
    summary:
      '`@CallerAgent` reads `User-Agent` with ua-parser-js and writes what it finds: the browser and its version, the operating system, the device (type, vendor, model), the engine and the CPU. A part the header does not say stays empty: a desktop has no device type (Chrome 131 on Windows gives `Windows` `10`, the engine `Blink` and the CPU `amd64`), a command line tool has no OS; an Android tablet gives `tablet`, `Samsung`, `SM-X710`. Results are kept, so the same header is parsed once. Chromium-based browsers send a reduced `User-Agent` (a frozen version and OS, `K` as the model on Android) and, on every HTTPS request, three User-Agent Client Hints (W3C) that say what it hides: `Sec-CH-UA` (the brands), `Sec-CH-UA-Platform` and `Sec-CH-UA-Mobile`. They win over the agent: the browser is the significant brand (`Google Chrome` as `Chrome`, `Microsoft Edge` as `Edge`, never the made-up GREASE brand), the OS is the platform (`macOS` as `Mac OS`), and `?1` makes the device `mobile`; a hint that is not well-formed is ignored. The package sends no `Accept-CH`: the three come without it, and the hints it would ask for (full version, platform version, model) would only add fingerprinting surface. `CALLER_AGENT_HAS_CLIENT_HINTS=false` reads the agent alone; `agentParser.parse(userAgent, { brands, platform, mobile })` works outside a call.',
    examples: [
      {
        id: 'headers-agent',
        title: 'Which rentals came from a phone, and which from a script',
        intro:
          'The fraud team noticed bursts of rentals at night and asked where they came from. Each rental now keeps the device the call came from: a rider’s iPhone fills every field; a script with `curl` fills none, which is an answer too.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/rental.controller.ts
import { Field, Output } from '@leyyo/core';
import { Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { caller } from '@leyyo/caller';
import { CallerAgent } from '@leyyo/caller-agent';
import { testKit } from '@leyyo/test'; // hide
import { Public } from '@leyyo/security';

class DeviceDto {
  @Field('leyyo.core.PlainText | undefined')
  browser?: string;

  @Field('leyyo.core.PlainText | undefined')
  browserVersion?: string;

  @Field('leyyo.core.PlainText | undefined')
  os?: string;

  @Field('leyyo.core.PlainText | undefined')
  osVersion?: string;

  @Field('leyyo.core.PlainText | undefined')
  deviceType?: string;

  @Field('leyyo.core.PlainText | undefined')
  deviceVendor?: string;

  @Field('leyyo.core.PlainText | undefined')
  deviceModel?: string;

  @Field('leyyo.core.PlainText | undefined')
  engine?: string;

  @Field('leyyo.core.PlainText | undefined')
  cpu?: string;
}

@Controller({ path: '/rentals' })
@Public()
@CallerAgent() // User-Agent, parsed once per call
class RentalController {
  @Post()
  @Output(DeviceDto)
  start(): DeviceDto {
    const { browser, browserVersion, os, osVersion, deviceType, deviceVendor, deviceModel, engine, cpu } = caller;
    return { browser, browserVersion, os, osVersion, deviceType, deviceVendor, deviceModel, engine, cpu }; // stored with the rental
  }
}
${APP('RentalController')}

const fromPhone = await request('/rentals', { method: 'POST', headers: { 'user-agent': '${IPHONE}' } });
out('fromPhone.body', fromPhone.body);

const fromScript = await request('/rentals', { method: 'POST', headers: { 'user-agent': 'curl/8.7.1' } });
out('fromScript.body', fromScript.body);
await app.stop(); // hide`,
      },
      {
        id: 'headers-client-hints',
        title: 'Bug reports from Brave, filed as Chrome',
        intro:
          'A map bug only happened in Brave, but every report said Chrome: Brave sends the same `User-Agent` as Chrome on purpose. Its Client Hints name it, and the report takes the browser from `caller` as before.',
        kind: 'run',
        logs: false,
        code: `// src/support/bug-report.controller.ts
import { Field, Output } from '@leyyo/core';
import { Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { caller } from '@leyyo/caller';
import { CallerAgent } from '@leyyo/caller-agent';
import { testKit } from '@leyyo/test'; // hide
import { Public } from '@leyyo/security';

class BugReportDto {
  @Field('leyyo.core.PlainText | undefined')
  browser?: string;

  @Field('leyyo.core.PlainText | undefined')
  browserVersion?: string;

  @Field('leyyo.core.PlainText | undefined')
  os?: string;

  @Field('leyyo.core.PlainText | undefined')
  deviceType?: string;
}

@Controller({ path: '/bug-reports' })
@Public()
@CallerAgent() // User-Agent, corrected by the Client Hints
class BugReportController {
  @Post()
  @Output(BugReportDto)
  file(): BugReportDto {
    const { browser, browserVersion, os, deviceType } = caller;
    return { browser, browserVersion, os, deviceType };
  }
}
${APP('BugReportController')}

// What Brave on an Android phone sends
const report = await request('/bug-reports', {
  method: 'POST',
  headers: {
    'user-agent': 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
    'sec-ch-ua': '"Brave";v="131", "Chromium";v="131", "Not_A Brand";v="24"',
    'sec-ch-ua-platform': '"Android"',
    'sec-ch-ua-mobile': '?1',
  },
});
out('report.body', report.body);
await app.stop(); // hide`,
      },
    ],
    nest: 'Nothing built in: a middleware of your own calls ua-parser-js on `req.headers["user-agent"]` and puts the result on the request.',
  },
  {
    id: 'device-id',
    level: 'build',
    principles: ['privacy-by-design'],
    label: 'The same device again: Device-Id',
    summary:
      "A shop wants to tell a user that a new device signed in, or count the devices of a user. The user agent does not tell two phones of one model apart, and a session id changes at every sign-in. So the front end or the mobile app makes a UUID once, keeps it (`localStorage`, the app’s storage) and sends it with every call as `Device-Id`; `@CallerAgent` of `@leyyo/caller-agent` (2.0.17) checks it and writes `caller.deviceId`, readable anywhere in the call:\n\n```ts\n// in the browser, once\nconst id = localStorage.getItem('device-id') ?? crypto.randomUUID();\nlocalStorage.setItem('device-id', id);\n```\n\n- Any version of UUID is taken, in lower case; anything else is left out and the call goes on. Only a UUID: free text could be a name or a phone number.\n- It is personal data: masked in logs, and it never travels in `baggage`. Behind a gateway the `Caller` header carries it as `device-id`.\n- It proves nothing. A client can send any id and a cleared browser makes a new one, so use it to notice a new device, to count or to group, never to let somebody in.\n- A browser on another origin may send it only when CORS allows the header (`Device-Id`). `CALLER_AGENT_DEVICE_HEADER` names another header; empty reads none.",
    examples: [],
    nest: "A `@Headers('device-id')` parameter in each controller that needs it, passed down by hand; nobody checks its form, and it lands unmasked in the logs.",
  },
  {
    id: 'tenant',
    level: 'build',
    principles: ['secure-by-default'],
    label: 'caller.tenantId: the organization of the call',
    summary:
      '`caller.tenantId` (`@leyyo/caller` 2.0.27) is the organization (tenant) the call belongs to. Only a verified credential writes it, never a header: the claim named by `SECURITY_JWT_TENANT_CLAIM` (`@leyyo/security-jwt`), or `tenantId` of the verifier of an API key or a password. The response cache and the idempotency keys are kept apart by it without any wiring, and an audit event names it in `by.tenant`.\n\nA scheme of your own writes the identity it verified with `callerWriter.identify({ userId, clientId, actorId, tenantId })`. A field given as `undefined` is cleared, so nothing of a credential before it stays in the context. Like the other fields of the token, it stays in the service the call enters.',
    examples: [],
    nest: 'The tenant is read from the token in a guard and put on the request by hand; the cache and the idempotency store know nothing of it unless their keys are written to include it.',
  },
  {
    id: 'app-info',
    label: '@CallerApp: the app and its version',
    summary:
      'A mobile or desktop app of your own sends `App: <name>/<version>`. `@CallerApp` writes the name and the version, whether the app is one of yours (`CALLER_APP_KNOWN`) and whether it is older than its minimum (`CALLER_APP_MINIMUM`, `name=version` pairs). An app sent without a version (`velo-courier`) is known, and not outdated while it has no minimum. An outdated app still gets its answer, with the version it needs in `App-Expected-Version`; refusing it is the next section.',
    examples: [
      {
        id: 'headers-app-read',
        title: 'Old Velo apps, and an app that isn’t Velo’s',
        intro:
          'Before turning old apps away, the product owner wanted to know how many riders are still on a version under 3.0, and who else calls the API with an `App` header. The status endpoint answers what the header says; the list of Velo’s apps and the minimum come from the config.',
        kind: 'run',
        logs: false,
        code: `// src/status/app-status.controller.ts
import { Field, Output } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { caller } from '@leyyo/caller';
import { CallerApp } from '@leyyo/caller-app';
import { testKit } from '@leyyo/test'; // hide
import { Public } from '@leyyo/security';

class AppStatusDto {
  @Field('leyyo.core.PlainText | undefined')
  appName?: string;

  @Field('leyyo.core.PlainText | undefined')
  appVersion?: string;

  @Field('boolean | undefined')
  isKnownApp?: boolean;

  @Field('boolean | undefined')
  isOutdatedApp?: boolean;
}

@Controller({ path: '/app-status' })
@Public()
@CallerApp()
class AppStatusController {
  @Get()
  @Output(AppStatusDto)
  status(): AppStatusDto {
    const { appName, appVersion, isKnownApp, isOutdatedApp } = caller;
    return { appName, appVersion, isKnownApp, isOutdatedApp };
  }
}

// .env: CALLER_APP_KNOWN="velo-app; velo-courier", CALLER_APP_MINIMUM="velo-app=3.0.0"
${APP('AppStatusController', "{ CALLER_APP_KNOWN: 'velo-app; velo-courier', CALLER_APP_MINIMUM: 'velo-app=3.0.0' }")}

const old = await request('/app-status', { headers: { app: 'velo-app/2.9.0' } });
out('old.body', old.body);
out('expected', old.headers['App-Expected-Version']); // the app can ask its user to update

const other = await request('/app-status', { headers: { app: 'fietsr/1.4.0' } });
out('other.body', other.body);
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
        title: 'Turn away the app that shows last year’s prices',
        intro:
          'Version 2.9 of the app still shows the old price list, and riders were charged what the new one says. From now on the price list refuses apps under 3.0.0; the answer tells the app which version it needs, so it can send its user to the store.',
        kind: 'run',
        logs: false,
        code: `// src/prices/price.controller.ts
import { Field, Output } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { CallerApp, CallerAppCheck } from '@leyyo/caller-app';
import { testKit } from '@leyyo/test'; // hide
import { Public } from '@leyyo/security';

class PriceListDto {
  @Field('leyyo.core.PlainText')
  name!: string;
}

@Controller({ path: '/prices' })
@Public()
@CallerApp()
@CallerAppCheck() // refuses an outdated app when the config says so
class PriceController {
  @Get()
  @Output(PriceListDto)
  list(): PriceListDto {
    return { name: 'Spring' };
  }
}

// .env: CALLER_APP_MINIMUM="velo-app=3.0.0", CALLER_APP_SHOULD_REFUSE=true
${APP('PriceController', "{ CALLER_APP_MINIMUM: 'velo-app=3.0.0', CALLER_APP_SHOULD_REFUSE: true }")}

const old = await request('/prices', { headers: { app: 'velo-app/2.9.0' } });
out('old.status', old.status);
out('expected', old.headers['App-Expected-Version']);
out('error', (old.body as { name: string }).name);

const current = await request('/prices', { headers: { app: 'velo-app/3.2.0' } });
out('current.body', current.body);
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
        title: 'Orders from the shop, and from a developer’s laptop',
        intro:
          'The order statistics counted test orders from developers as real ones. Each order now notes where the call came from: the shop sends an `Origin`; a developer’s local front end, here with only a `Referer`, is marked `dev`.',
        kind: 'run',
        logs: false,
        code: `// src/orders/order.controller.ts
import { Field, Output } from '@leyyo/core';
import { Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { caller } from '@leyyo/caller';
import { CallerOrigin } from '@leyyo/caller-origin';
import { testKit } from '@leyyo/test'; // hide
import { Public } from '@leyyo/security';

class OrderDto {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText | undefined')
  originHost?: string;

  @Field('leyyo.core.PlainText | undefined')
  originKind?: string;
}

@Controller({ path: '/orders' })
@Public()
@CallerOrigin()
class OrderController {
  @Post()
  @Output(OrderDto)
  create(): OrderDto {
    // The statistics leave out the orders whose originKind is dev
    return { id: 'o-77', originHost: caller.originHost, originKind: caller.originKind };
  }
}

// .env: CALLER_ORIGIN_KNOWN="*.velo.example", CALLER_ORIGIN_FORBIDDEN="scraper.example"
${APP('OrderController', "{ CALLER_ORIGIN_KNOWN: '*.velo.example', CALLER_ORIGIN_FORBIDDEN: 'scraper.example' }")}

const fromShop = await request('/orders', { method: 'POST', headers: { origin: 'https://shop.velo.example' } });
out('fromShop.body', fromShop.body);

const fromLaptop = await request('/orders', { method: 'POST', headers: { referer: 'http://localhost:4200/bikes' } });
out('fromLaptop.body', fromLaptop.body);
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
        title: 'Orders from a site that copies Velo’s shop',
        intro:
          'A site copied Velo’s shop and let its visitors order through Velo’s API. CORS only stops a browser from reading the answer; the order would still be placed. `@CallerOriginCheck` refuses the call itself.',
        kind: 'run',
        logs: false,
        code: `// src/orders/order.controller.ts
import { Get, Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { CallerOriginCheck } from '@leyyo/caller-origin';
import { testKit } from '@leyyo/test'; // hide
import { Public } from '@leyyo/security';

@Controller({ path: '/orders' })
@Public()
@CallerOriginCheck()
class OrderController {
  @Get()
  list(): void {}

  @Post()
  create(): void {}
}

// .env: CALLER_ORIGIN_KNOWN="*.velo.example", CALLER_ORIGIN_FORBIDDEN="scraper.example",
//       CALLER_ORIGIN_SHOULD_REFUSE=true
${APP('OrderController', "{ CALLER_ORIGIN_KNOWN: '*.velo.example', CALLER_ORIGIN_FORBIDDEN: 'scraper.example', CALLER_ORIGIN_SHOULD_REFUSE: true }")}

const fromShop = await request('/orders', { method: 'POST', headers: { origin: 'https://shop.velo.example' } });
out('fromShop.status', fromShop.status);

const fromCopy = await request('/orders', { method: 'POST', headers: { origin: 'https://scraper.example' } });
out('fromCopy.status', fromCopy.status);
out('error', (fromCopy.body as { name: string }).name);
await app.stop(); // hide`,
      },
    ],
    nest: '`enableCors({ origin })` makes the browser hide the answer from another site; the call itself still runs on the server. Refusing it is a guard of your own.',
  },
  {
    id: 'ip',
    label: '@CallerIp: the address behind the proxies you trust',
    summary:
      "`@CallerIp` takes the client address from `X-Forwarded-For` (or `Forwarded`, RFC 7239) only when the connection comes from a proxy of `CALLER_IP_TRUSTED_PROXIES`; anyone else can write that header, so from anyone else the connection’s own address counts. It walks the header from the right and stops at the first hop that is not a trusted proxy, so `1.2.3.4, 8.8.8.8` through the load balancer is still `8.8.8.8`. Through it, `192.0.2.10` is a known address (`isKnownIp`) and `198.51.100.7` a VPN (`isVpn`); a documentation address such as `203.0.113.9` has no country. With `CALLER_IP_GEO=true` (off by default since caller-ip 2.0.20; the lookup holds about 104 MiB) the address gives `caller.country` and `caller.timeZone` (never over a zone the caller stated in its `Timezone` header, see `@CallerLanguage` above; geoip-lite, about 100 MB, loaded on the first lookup), and `caller.isKnownIp` / `caller.isVpn` from `CALLER_IP_KNOWN` / `CALLER_IP_VPN`. The address is personal data: masked in logs, never propagated, never read from the query. A rate limit that counts by address (`@RateLimit({ by: 'ip' })`) takes this one: an IPv6 address by its first 64 bits, and one that carries an IPv4 address, mapped (`::ffff:192.0.2.1`), translated (`::ffff:0:192.0.2.1`) or compatible (`::192.0.2.1`), as that IPv4 address, so such callers never share one counter. `caller.ip` itself is that IPv4 address, in all three forms: the peer, every forwarded hop, the client header and the entries of the lists (`::10.0.0.0/104` is `10.0.0.0/8`) are read in one form, `ipAddress.normalize` of `@leyyo/caller`, so the address, the lists, the country and the limit never disagree about who called. `::` and `::1` stay as they are.",
    examples: [
      {
        id: 'headers-ip',
        title: 'The rider’s address, not the load balancer’s',
        intro:
          'Every rental was logged from `10.0.0.5`, the load balancer. The real address is in `X-Forwarded-For`, but only the load balancer may be believed about it: someone calling straight from the internet can write any address there. The last argument of `request` is the address the connection comes from.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/rental-origin.controller.ts
import { Field, Output } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { caller } from '@leyyo/caller';
import { CallerIp } from '@leyyo/caller-ip';
import { testKit } from '@leyyo/test'; // hide
import { Public } from '@leyyo/security';

class WhereDto {
  @Field('leyyo.core.PlainText | undefined')
  ip?: string;

  @Field('leyyo.core.PlainText | undefined')
  country?: string;

  @Field('leyyo.core.PlainText | undefined')
  timeZone?: string;

  @Field('boolean | undefined')
  isKnownIp?: boolean;

  @Field('boolean | undefined')
  isVpn?: boolean;
}

@Controller({ path: '/where' })
@Public()
@CallerIp()
class WhereController {
  @Get()
  @Output(WhereDto)
  read(): WhereDto {
    const { ip, country, timeZone, isKnownIp, isVpn } = caller;
    return { ip, country, timeZone, isKnownIp, isVpn };
  }
}

// .env: CALLER_IP_TRUSTED_PROXIES=10.0.0.0/8, CALLER_IP_KNOWN=192.0.2.0/24 (the office),
//       CALLER_IP_VPN=198.51.100.0/24, CALLER_IP_GEO=true (the country and the zone; off by default)
${APP('WhereController', "{ CALLER_IP_TRUSTED_PROXIES: '10.0.0.0/8', CALLER_IP_KNOWN: '192.0.2.0/24', CALLER_IP_VPN: '198.51.100.0/24', CALLER_IP_GEO: true }")}

const viaLoadBalancer = await request('/where', { ip: '10.0.0.5', headers: { 'x-forwarded-for': '8.8.8.8' } });
out('viaLoadBalancer.body', viaLoadBalancer.body);

// The same header, written by someone who calls directly
const direct = await request('/where', { ip: '203.0.113.9', headers: { 'x-forwarded-for': '8.8.8.8' } });
out('direct.body', direct.body);
await app.stop(); // hide`,
      },
    ],
    nest: "Express reads `X-Forwarded-For` with `app.set('trust proxy', ...)` on its own adapter; the country, the time zone and the lists are a library and code of your own.",
  },
  {
    id: 'proxies',
    level: 'scale',
    principles: ['secure-by-default'],
    label: 'Trusted proxies: which hop is the client',
    summary:
      'Every proxy on the way (a load balancer, the gateway) adds the address it got the call from to `X-Forwarded-For`; a client can write that header too, so only the right end of it is true, and only as far as the hops are yours. `ipResolver` starts at the connection’s own address (the peer): when the peer is not in `CALLER_IP_TRUSTED_PROXIES` it is the client, whatever the headers say. When it is, the header is walked from the right, through every hop in the list, and the first hop that is not in it is the client; when every hop is trusted, the leftmost one is (`10.0.0.5` alone gives `10.0.0.5`). So a hop a client writes in front of the real ones never wins, and a client that reaches the service directly can not choose its address. The list takes addresses, CIDR ranges and the names `loopback`, `linklocal`, `uniquelocal` (by proxy-addr), separated by `;`; empty (the default) means no proxy is trusted and the headers are never read. `CALLER_IP_FORWARDED_HEADERS` names the headers the proxies write: `X-Forwarded-For` by default, `Forwarded` (RFC 7239) when they write that one, both only when every proxy writes both; a header not listed is never read, so a client can not slip in the one the proxies leave alone (by default a `Forwarded` alone gives the peer). With both, two addresses that differ are both doubted and the peer counts. An `unknown` or obfuscated (`_hidden`) node of `Forwarded` gives no address at all, never a wrong one. `CALLER_IP_CLIENT_HEADER` names a header a CDN fills with the client alone (`CF-Connecting-IP`), believed only when the peer is trusted. An IPv6 address that carries an IPv4 one, mapped (`::ffff:10.0.12.5`), translated (`::ffff:0:10.0.12.5`) or compatible (`::10.0.12.5`), is read as that IPv4 address: the peer, every hop and the entries of the list alike, so a proxy that shows up as `::10.0.12.5` is trusted by `10.0.0.0/8`. A malformed range (`10.0.0.0/33`, `leyyo.caller.ip.invalid-address`) or an unknown header (`X-Real-Ip`, `leyyo.caller.ip.unknown-forwarded-header`) fails the config load, or `ipResolver.settings.configure(...)` with a `DeveloperError`, never a call. `proxyAddr`, the proxy-addr package the lists are matched with, is re-exported by `@leyyo/caller-ip` for code that has to match the same lists. Behind a gateway the gateway’s own header has a list of its own: see behind a gateway. Why from the right: the client writes the left end of `X-Forwarded-For` itself, and every trusted proxy appends to the right, so the first hop from the right that is not a trusted proxy is the last address anyone vouched for. Both forwarded headers go through the same walk, so they never differ in whom they trust, and only the listed headers are read: a header the proxy leaves alone passes from the client and would let it choose its address.',
    examples: [
      {
        id: 'headers-proxies',
        title: 'Checking the proxy list before the move behind the gateway',
        intro:
          'Velo was moving its services behind a gateway (10.0.12.0/24), with the load balancer (10.0.0.5) in front of it. Before the change went out, ops wanted to see whom the service would take for the client. `ipResolver.resolve(peer, headers)` is what `@CallerIp` runs for every call; here it runs by hand, the peer being the gateway at 10.0.12.5.',
        kind: 'run',
        logs: false,
        code: `// scripts/check-proxies.ts
import { ipResolver } from '@leyyo/caller-ip';
import { testKit } from '@leyyo/test'; // hide

// .env: CALLER_IP_TRUSTED_PROXIES="10.0.0.5; 10.0.12.0/24", CALLER_IP_GEO=false
${CONFIG("{ CALLER_IP_TRUSTED_PROXIES: '10.0.0.5; 10.0.12.0/24', CALLER_IP_GEO: false }")}
const gateway = '10.0.12.5';

const rider = ipResolver.resolve(gateway, { 'x-forwarded-for': '8.8.8.8, 10.0.0.5' });
out('rider', rider);

// A client that adds a fake address in front: the first untrusted hop from the right wins
const faked = ipResolver.resolve(gateway, { 'x-forwarded-for': '1.2.3.4, 8.8.8.8, 10.0.0.5' });
out('faked', faked);

// Next step: the proxies write Forwarded (RFC 7239), and a CDN names the client in its own header
ipResolver.settings.configure({ forwardedHeaders: ['Forwarded'] });
const ipv6Rider = ipResolver.resolve(gateway, { forwarded: 'for="[2001:db8::17]:4711", for=10.0.0.5' });
out('ipv6Rider', ipv6Rider);

ipResolver.settings.configure({ clientHeader: 'CF-Connecting-IP' });
const viaCdn = ipResolver.resolve(gateway, { 'cf-connecting-ip': '8.8.4.4' });
out('viaCdn', viaCdn);

const strangerWithCdnHeader = ipResolver.resolve('203.0.113.9', { 'cf-connecting-ip': '8.8.4.4' });
out('strangerWithCdnHeader', strangerWithCdnHeader); // only believed from a trusted proxy
await app.stop(); // hide`,
      },
    ],
    nest: "Express’s `app.set('trust proxy', ...)` takes the same kind of list (it uses proxy-addr too) and gives `req.ip`; `Forwarded`, a CDN’s own header and two headers that disagree are left to code of your own, and a wrong list is only found by its effect.",
  },
  {
    id: 'geo',
    label: '@leyyo/caller-geo: countries, currencies, time zones and wide values',
    summary:
      "The reference data behind `caller.country` and `caller.timeZone`: countries (ISO 3166-1), currencies (ISO 4217) and time zones (IANA), looked up in any form (`tr`, `TUR`, `792`), with country names in a language, and validators for DTO fields that take only the canonical form. `ExchangeCurrencyItems` lists the currencies every amount of a money dimension (`MoneyDimension`) is stored in (`@Exchange` of `@leyyo/entity`): `try`, `usd`, `eur`, `inr`, in lower case; it may grow but never shrinks, since stored amounts keep the currencies they were written in. `TimeZoneItems` (`leyyo.caller.TimeZone`) is the list of IANA time zones of the running engine, `Intl.supportedValuesOf('timeZone')`, the lookup of a time zone field: the time zone database changes several times a year, so the list is the engine’s and not a fixed one, and `TimeZone` of `@leyyo/caller-types` stays a string. The libraries `geo` reads are re-exported so an application uses the same data and versions: `isoCountries` (i18n-iso-countries: codes and names), `countryToCurrency` (country-to-currency: the currency of a country), `currencyCodes` (currency-codes: ISO 4217) and `countriesAndTimezones` (countries-and-timezones: the IANA zones of a country). Two `@IsCountry` exist, and they differ on purpose: the one of `@leyyo/caller-geo` (`leyyo.caller.IsCountry`) takes only alpha-2 in upper case (`TR`) and checks it against the data of `geo`, so a code that passes is always found by `geo.findCountry` and is stored in one spelling; the one of `@leyyo/rule-format` (`leyyo.rule.IsCountry`) takes alpha-2, or alpha-3 with `{ alpha: 3 }`, lets lower case pass (`tr`) and checks with validator.js, and puts its pattern and samples into the schema. Take the caller one when the code is looked up with `geo` afterwards or must be stored in one form; take the rule-format one for a plain code field that needs alpha-3 or a looser case, or in an application without `geo`. The same holds for the two `@IsCurrency` (caller-geo 2.0.7). Wide values (caller-geo 2.0.23): a `-wide` field (`money-wide`, `unit-wide`, `date-wide` of `@leyyo/doc-types`) stores what the user entered and, in `values`, the same in every shown currency, unit or time zone (`MoneyWide`, `UnitWide`, `DateWide` of `@leyyo/caller-types`). `wideFiller.fillMoney`, `fillUnit` and `fillDate` fill `values` on the backend, on save (with `@leyyo/entity`, in a hook that runs before a write), so no service writes that arithmetic itself. Why on the backend: a client cannot set a derived value; the value is taken as the client sent it, only the entered parts are read (`amount` and `currency`, `amount` and `unit`, `date` and `timeZone`), and `values` and every other key it came with are dropped. What is filled is `selected` (the field’s option) in its order, then the entered one; the entered amount is kept as it is. Nothing is built in: no rates and no network; the service gives a `WideRateSource` (its own table, its rate service; which day’s rate is its business) and a `WideUnitLookup`, and the rates are asked once per value. `fillMoney` converts in exact decimals (`BigInt`, a rate as a decimal text such as `'0.0291'` preferred) and rounds once, half away from zero, to the minor unit of the target currency (`USD` 2, `JPY` 0, `KWD` 3) or to `precision`; `fillUnit` computes `(amount * factor + offset - targetOffset) / targetFactor` and keeps 12 significant digits; `fillDate` gives each zone the offset it has at that moment, daylight saving time included, from the engine’s time zone data, and answers `date` as the instant in UTC. What cannot be filled is refused by kind, so nothing half-filled is stored: `InvalidWideValueError` (422, params `widget` and `part`) for a value that is not an object, an amount that is not finite, a currency that is no upper-case ISO 4217 code, a unit outside the lookup, a date that is no ISO 8601 instant with `Z` or an offset, or a zone the engine does not know (`+03:00` is no zone); `WideRateMissingError` (503, params `from` and `to`) when the rate source gives no rate above zero for a shown currency; a `DeveloperError` (`leyyo.caller.wide.unknown-selected`, `.invalid-precision`, `.invalid-unit-factor`) for a wrong `selected`, `precision` or unit factor. The error never carries the entered value. `fiscal-wide` is not filled here.",
    examples: [
      {
        id: 'headers-geo',
        title: 'The currency and the clock of a rider’s country',
        intro:
          'Checkout opened in dollars for a rider in Istanbul. The country is known from the call, so the currency and the time zone follow from it; and the support tool shows country names in the agent’s language.',
        kind: 'run',
        logs: false,
        code: `// src/checkout/checkout-defaults.ts
import { ExchangeCurrencyItems, geo } from '@leyyo/caller-geo';

const turkey = geo.findCountry('tur'); // any form of the code: TR, TUR, tr
const istanbul = geo.findTimeZone('Europe/Istanbul');
const checkout = { currency: turkey?.currency, utcOffsetMinutes: istanbul?.utcOffsetMinutes };
out('checkout', checkout);

out('germany', geo.countryName('DE', 'tr')); // for the support agent in Istanbul
out('euroCountries', geo.findCurrency('EUR')?.countries.length);
out('ExchangeCurrencyItems', ExchangeCurrencyItems); // the currencies the exchange rates cover`,
      },
      {
        id: 'headers-geo-validators',
        title: 'An address form that stores one spelling',
        intro:
          'The invoices of one month had `tr`, `TR` and `Turkey` in the country column. The address DTO now accepts only the canonical code, so the form normalises before it sends, and the column holds one spelling.',
        kind: 'run',
        logs: false,
        code: `// src/billing/address.dto.ts
import { Field, parseInput, type ValidationError } from '@leyyo/core';
import { IsCountry, IsCurrency, IsTimeZone } from '@leyyo/caller-geo';

class AddressDto {
  @Field('leyyo.core.PlainText')
  @IsCountry()
  country!: string; // TR

  @Field('leyyo.core.PlainText')
  @IsCurrency()
  currency!: string; // TRY

  @Field('leyyo.core.PlainText')
  @IsTimeZone()
  timeZone!: string; // Europe/Istanbul
}

try {
  parseInput({ country: 'tr', currency: 'TRY', timeZone: 'Istanbul' }, AddressDto); // as the rider typed it
} catch (e) {
  const error = e as ValidationError;
  out('fields', error.items.map((i) => i.params['path']));
}`,
      },
      {
        id: 'headers-geo-wide',
        title: 'An order in lira, listed in dollars and euros',
        intro:
          'An order is entered as 1250.50 TRY, due at 01:30 in Istanbul; the list shows it in USD and EUR and in New York time, and a report sums `values.USD`. The service fills those values itself on save, from its own rates, so whatever a client sent in `values` is never read.',
        kind: 'run',
        logs: false,
        code: `// src/orders/order-wide.ts
import { wideFiller, type WideRateSource } from '@leyyo/caller-geo';

// The rates are the service’s: its own table or its rate service.
const rates: WideRateSource = { rates: () => ({ USD: '0.0291', EUR: '0.0268' }) };

const body = {
  price: { amount: 1250.5, currency: 'TRY', values: { USD: 1 } }, // a client’s values are dropped
  dueAt: { date: '2026-12-10T22:30:00Z', timeZone: 'Europe/Istanbul' },
};

const price = await wideFiller.fillMoney(body.price, { rates, selected: ['USD', 'EUR'] });
out('price', price);
const dueAt = wideFiller.fillDate(body.dueAt, { selected: ['America/New_York'] });
out('dueAt', dueAt);`,
      },
    ],
    nest: 'Nothing built in: i18n-iso-countries, currency-codes and a time zone list added by each service, with checks of your own; a converted amount is multiplied by a rate with `Math.round(x * 100) / 100` (1.005 becomes 1.00) and zones are formatted with a date library of each service’s choice.',
  },
  {
    id: 'query',
    label: 'A header in the query, for who can not send one',
    summary:
      'A webhook, a link in an email or an `<img>` can not set headers. Every caller middleware also reads a header from the query under the prefix `--`: `?--accept-language=tr` stands for `Accept-Language: tr`; the header wins when both are there. `CALLER_QUERY_PREFIX` changes the prefix, `CALLER_QUERY=off` turns it off. A fixed list never comes from the query, since a link could choose it and a URL ends up in logs and in the `Referer` of the next call: `Origin`, `Referer`, `Forwarded`, `X-Forwarded-For`, `X-Real-Ip`, `Authorization`, `Proxy-Authorization` and `Cookie`. Why only some headers may come from the query: `Origin`, `Referer` and the forwarded headers would let a link choose where the call seems to come from, and `Authorization` or `Cookie` in a URL end up in access logs, proxy logs, the browser’s history and the `Referer` of the next call. The list has no setting, because a switch would make the rule “off by default” instead of “never”.',
    examples: [
      {
        id: 'headers-query',
        title: 'A payment callback that can’t send headers',
        intro:
          'The payment provider calls Velo back on a URL it is given, and sends no headers Velo chooses. So the URL carries the language and the app in the query, with `--` in front of the header name. An `Origin` in the query is ignored, since anyone can write a link; and a real header wins over the query.',
        kind: 'run',
        logs: false,
        code: `// src/payments/paid-callback.controller.ts
import { Field, Output } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { caller } from '@leyyo/caller';
import { CallerApp } from '@leyyo/caller-app';
import { CallerLanguage } from '@leyyo/caller-language';
import { CallerOrigin } from '@leyyo/caller-origin';
import { testKit } from '@leyyo/test'; // hide
import { Public } from '@leyyo/security';

class PaidCallerDto {
  @Field('leyyo.core.PlainText | undefined')
  language?: string;

  @Field('leyyo.core.PlainText | undefined')
  appName?: string;

  @Field('leyyo.core.PlainText | undefined')
  appVersion?: string;

  @Field('leyyo.core.PlainText | undefined')
  originHost?: string;
}

@Controller({ path: '/payments/paid' })
@Public()
@CallerLanguage()
@CallerApp()
@CallerOrigin()
class PaidCallbackController {
  @Get()
  @Output(PaidCallerDto)
  paid(): PaidCallerDto {
    const { language, appName, appVersion, originHost } = caller; // the receipt mail goes out in this language
    return { language, appName, appVersion, originHost };
  }
}
${APP('PaidCallbackController')}

const callback = await request('/payments/paid?--accept-language=tr&--app=velo-pay/1.0.0&--origin=https://shop.velo.example');
out('callback.body', callback.body);

const withHeader = await request('/payments/paid?--accept-language=tr', { headers: { 'accept-language': 'de' } });
out('withHeader.body', withHeader.body);
await app.stop(); // hide`,
      },
    ],
    nest: 'No convention: a handler reads `@Query("lang")` beside `@Headers(...)` by hand, and nothing keeps a token or an origin out of the query.',
  },
  {
    id: 'own',
    label: 'A middleware of your own',
    summary:
      '`defineCallerEnricher` makes a middleware like the packages’: it runs in HTTP, GraphQL, WebSocket and gRPC calls, reads a header (or its query stand-in) with `callerHeaders.read`, and writes into a context of your own. It never ends a call: an error is logged as a warning (`caller middleware failed`, with the error and the middleware’s FQN) and the call goes on without the field. A check that must refuse a call is a guard, not an enricher. Why an enricher never ends a call: it only adds what it can read, and an error is logged as a warning; the checks that refuse calls classify the call themselves, so a missing enricher can never make one pass silently. For the same reason settings are checked when the config loads, not on a call.',
    examples: [
      {
        id: 'headers-own',
        title: 'The franchise shop of a call, from a Tenant header',
        intro:
          'Velo’s franchise shops share one service, and each call names its shop in a `Tenant` header. A small enricher reads it into the call, marked `propagate` so the services this call calls get it too. A value that is no shop id is refused with a warning in the log, and the call goes on without a tenant rather than failing.',
        kind: 'run',
        logs: false,
        code: `// src/tenants/caller-tenant.ts
import { defineAslRules, defineNamespace, DeveloperError, Field, Output } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { callerHeaders, defineCallerEnricher } from '@leyyo/caller';
import { testKit } from '@leyyo/test'; // hide
import { Public } from '@leyyo/security';

const FQN = defineNamespace('velo.shop');

// The tenant travels with the call, and to every service it calls
const callTenant = defineAslRules<{ tenantId: string }>(FQN.of('CallTenant'), {
  tenantId: { type: 'leyyo.core.PlainText', propagate: true, maxLength: 36 },
});

const tenantDef = defineCallerEnricher(FQN.of('CallerTenant'), (ctx) => {
  const value = callerHeaders.read(ctx, 'Tenant'); // the header, or --tenant in the query
  if (value === undefined) {
    return;
  }
  if (!/^[a-z][a-z0-9-]*$/.test(value)) {
    throw new DeveloperError('velo.shop.tenant.invalid', 'Not a tenant id', { value });
  }
  callTenant.set('tenantId', value);
});
const CallerTenant = tenantDef.factory(() => tenantDef.decorate());

// src/shops/shop.controller.ts
class ShopDto {
  @Field('leyyo.core.PlainText | undefined')
  tenantId?: string;
}

@Controller({ path: '/shop' })
@Public()
@CallerTenant()
class ShopController {
  @Get()
  @Output(ShopDto)
  read(): ShopDto {
    return { tenantId: callTenant.tenantId };
  }
}
${APP('ShopController')}

const izmir = await request('/shop', { headers: { tenant: 'izmir-shop' } });
out('izmir.body', izmir.body);

const fromLink = await request('/shop?--tenant=berlin-shop');
out('fromLink.body', fromLink.body);

const broken = await request('/shop', { headers: { tenant: 'DROP TABLE' } });
out('broken.status', broken.status);
out('broken.body', broken.body);
await app.stop(); // hide`,
      },
    ],
    nest: 'A middleware of your own reads `req.headers`, and a request-scoped provider or `AsyncLocalStorage` of your own carries the value; HTTP only.',
  },
  {
    id: 'readers',
    level: 'scale',
    label: 'The readers, also outside a call',
    summary:
      'Each middleware is a thin layer over a reader that works on its own, for a job, a WebSocket message, a test or a header that came another way: `agentParser.parse(userAgent)` (by ua-parser-js; the same text is parsed once and kept, up to 1,000 of them, so a second call answers the same object), `appParser.parse(value)` (`<name>/<version>`, the version cleaned by semver: `v2.9` is `2.9.0`; an app with a minimum and no version counts as outdated; an unknown app without a version is `{ name, isKnown: false, isOutdated: false }`), `languageReader.resolve(acceptLanguage)` (the language policy of the core picks the tag), `originClassifier.classify(origin, referer)` (`Origin: null` falls back to `Referer`) and `ipResolver` (`resolve`, `classify`, `locate`). Each has `settings`: `configure({...})` in code wins over the `CALLER_*` keys, is checked like them, and `configure({ isEnabled: false })` turns the reader off (it then answers `undefined`), as `CALLER_APP=off` does. `UAParser` (ua-parser-js) and `semver` are re-exported by `@leyyo/caller-agent` and `@leyyo/caller-app`, so code that needs more of them uses the same version the readers do.',
    examples: [
      {
        id: 'headers-readers',
        title: 'The nightly import of yesterday’s access log',
        intro:
          'Some answers are needed long after the call: a nightly job reads yesterday’s access log and fills the device report. No request is in sight, so it calls the same readers the middleware use, with the values from the log and the same config.',
        kind: 'run',
        logs: false,
        code: `// src/reports/access-log.job.ts
import { agentParser } from '@leyyo/caller-agent';
import { appParser } from '@leyyo/caller-app';
import { languageReader } from '@leyyo/caller-language';
import { originClassifier } from '@leyyo/caller-origin';
import { ipResolver } from '@leyyo/caller-ip';
import { testKit } from '@leyyo/test'; // hide

// .env: CALLER_APP_KNOWN=velo-app, CALLER_APP_MINIMUM="velo-app=3.0.0",
//       CALLER_ORIGIN_KNOWN="*.velo.example", CALLER_IP_KNOWN=192.0.2.0/24
${CONFIG("{ CALLER_APP_KNOWN: 'velo-app', CALLER_APP_MINIMUM: 'velo-app=3.0.0', CALLER_ORIGIN_KNOWN: '*.velo.example', CALLER_IP_KNOWN: '192.0.2.0/24' }")}

// One line of the log
const tablet = agentParser.parse(
  'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
);
out('tablet', tablet);
out('app', appParser.parse('velo-app/v2.9')); // a sloppy version still reads
out('language', languageReader.resolve('de-CH, fr;q=0.5'));
out('origin', originClassifier.classify('null', 'https://shop.velo.example/cart')); // Origin "null": the Referer decides
out('office', ipResolver.classify('192.0.2.10'));

// A reader turned off reads nothing, in the job as in the middleware
appParser.settings.configure({ isEnabled: false });
out('appWhenOff', appParser.parse('velo-app/3.2.0'));
await app.stop(); // hide`,
      },
    ],
    nest: 'Nothing to reuse: the parsing lives in the middleware or guard each service wrote, and its settings are wherever that code reads them.',
  },
  {
    id: 'authors',
    level: 'extend',
    label: 'For package authors',
    summary:
      'What the `@leyyo/caller-*` packages are built from, for a package of the same kind. `defineCallerEnricher(fqn, enrich, options)` runs in the contexts of `CALLER_CONTEXTS` (`http`, `graphql`, `ws`, `grpc`: the ones with a caller’s request); with `{ isReplacedByGateway: true }` it does nothing while the gateway’s header fills `caller` (`callerGatewaySwitch.isOn(ctx)`; only `@leyyo/caller-gateway` sets its check, with `useCheck`). `new CallerSettings(ConfigClass)` gives a reader its `settings`: the `@Config` section (switchable, so `<PREFIX>=off` turns it off) with values in code on top, checked by the section’s `validate` (`leyyo.caller.invalid-settings` when it refuses without a developer error of its own). `LruCache` keeps costly results that repeat (parsed user agents, IP lookups) and forgets the least recently used one when full (1,000 entries by default), counting them in `evicted`; `get(key, compute)` computes a key only when it is not kept (here `okhttp` was pushed out by `Wget`, since `curl` was used after it). `OriginKindItems` lists the kinds of `caller.originKind`, to validate a value that came from elsewhere. `sessionChanges` tells packages that must not import each other that a call’s session changed: `@leyyo/caller-session` calls `notify`, `@leyyo/caller-csrf` listens with `onChange` and renews its token (see cookies, sessions and limits).',
    examples: [
      {
        id: 'headers-authors',
        title: 'A small cache for a reader of your own',
        intro:
          'A team writing a reader for a partner header wanted what the user-agent reader has: a bounded cache, so the same few values are parsed once and a flood of odd ones can’t fill the memory. `LruCache` is that cache; the third value pushes out the one used longest ago.',
        kind: 'run',
        logs: false,
        code: `// src/partners/partner-agent.reader.ts
import { CALLER_CONTEXTS, LruCache, OriginKindItems } from '@leyyo/caller';

const products = new LruCache<string, string>(2);
const productOf = (agent: string): string => agent.split('/')[0] ?? agent;

products.get('curl/8.7.1', productOf);
products.get('okhttp/4.12.0', productOf);
products.get('curl/8.7.1', productOf); // used again, so it stays
products.get('Wget/1.24.5', productOf); // okhttp goes
out('products.evicted', products.evicted);

out('CALLER_CONTEXTS', CALLER_CONTEXTS); // where a caller middleware runs
out('OriginKindItems', OriginKindItems);`,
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
      'The gateway runs the caller middleware once, for the client’s own headers, and `callerGateway.write(headers)` puts what they found into the headers of the call it sends on, as one `Caller` header; any `Caller` the client sent is removed first, in any case. The service behind it runs `@CallerFromGateway`, best for every call (`pipeline.use(registry.get(CallerFromGateway))`): it writes the fields into `caller` and sets the language of the call through the language policy, as `@CallerLanguage` would. While it is on, `@CallerLanguage`, `@CallerAgent`, `@CallerApp` and `@CallerOrigin` read nothing, wherever they stand, and `@CallerIp` writes only `caller.ip`. The header carries every field of `caller` but the personal data and the token’s (`ip`, `userId`, `clientId`, `sessionId`, `actorId`): the address comes from the forwarded headers, and each service checks the token itself. A missing header gives no fields (a health probe that skips the gateway has none), a broken one no fields and a warning; the call is never refused for it. The checks that refuse a call (`@CallerAppCheck`, `@CallerOriginCheck`) keep reading their own headers. The carried fields are marked `propagate`, so they travel on in `baggage` to the services this one calls. Why one header: the gateway works the fields out once and every service reads that one header, and both sides live in one package, so the format cannot drift. It is not signed: it is information only, and no security decision rests on it.',
    examples: [
      {
        id: 'gateway-header',
        title: 'The orders service stops parsing what the gateway already read',
        intro:
          'Every service behind Velo’s gateway parsed the language, the user agent and the app again, and two of them disagreed about the same phone. Now the gateway reads them once and writes one `Caller` header; the orders service believes it from the gateway alone. Both run in one application here: the client calls the gateway from 203.0.113.9, the gateway calls the orders service from 10.0.12.5 with its own `User-Agent`, which the service does not read. The `CALLER` header a client slipped in is dropped.',
        kind: 'run',
        logs: false,
        code: `// src/main.ts
import { Field, Output, pipeline, registry } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { caller } from '@leyyo/caller';
import { CallerAgent } from '@leyyo/caller-agent';
import { CallerApp } from '@leyyo/caller-app';
import { CallerLanguage } from '@leyyo/caller-language';
import { CallerOrigin } from '@leyyo/caller-origin';
import { CallerIp } from '@leyyo/caller-ip';
import { callerGateway, CallerFromGateway } from '@leyyo/caller-gateway';
import { testKit } from '@leyyo/test'; // hide
import { Public } from '@leyyo/security';

class Forwarded {
  @Field('leyyo.core.PlainText')
  caller!: string;
}
class OrdersCaller {
  @Field('leyyo.core.PlainText | undefined')
  ip?: string;

  @Field('leyyo.core.PlainText | undefined')
  language?: string;

  @Field('leyyo.core.PlainText | undefined')
  browser?: string;

  @Field('leyyo.core.PlainText | undefined')
  appName?: string;

  @Field('boolean | undefined')
  isKnownApp?: boolean;

  @Field('leyyo.core.PlainText | undefined')
  originKind?: string;
}

// The gateway: reads every header once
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
    // The headers it sends on, with a Caller the client wrote itself
    const headers: Record<string, string> = { accept: 'application/json', CALLER: 'is-known-app=?1' };
    callerGateway.write(headers); // replaces it with what the gateway read
    out('headers', headers);
    return { caller: headers['Caller'] ?? '' };
  }
}

// The orders service: takes the gateway's word
@Controller({ path: '/orders' })
@Public()
@CallerAgent() // skipped: the gateway's header already holds the device
class OrdersController {
  @Get()
  @Output(OrdersCaller)
  list(): OrdersCaller {
    const { ip, language, browser, appName, isKnownApp, originKind } = caller;
    return { ip, language, browser, appName, isKnownApp, originKind };
  }
}

// .env: CALLER_GATEWAY_TRUSTED_PROXIES=10.0.12.0/24, CALLER_IP_TRUSTED_PROXIES=10.0.12.0/24, ...
pipeline.use(registry.get(CallerFromGateway)).use(registry.get(CallerIp));
${APP('GatewayController, OrdersController', "{ CALLER_GATEWAY_TRUSTED_PROXIES: '10.0.12.0/24', CALLER_IP_TRUSTED_PROXIES: '10.0.12.0/24', CALLER_IP_GEO: false, CALLER_APP_KNOWN: 'velo-app', CALLER_ORIGIN_KNOWN: '*.velo.example' }")}

const atGateway = await request('/gateway', {
  ip: '203.0.113.9',
  headers: {
    'accept-language': 'tr-TR,en;q=0.8',
    'user-agent': '${IPHONE}',
    app: 'velo-app/3.2.0',
    origin: 'https://shop.velo.example',
  },
});

const orders = await request('/orders', {
  ip: '10.0.12.5',
  headers: { caller: (atGateway.body as Forwarded).caller, 'x-forwarded-for': '203.0.113.9', 'user-agent': 'velo-gateway/1.0' },
});
out('orders.body', orders.body);
await app.stop(); // hide`,
      },
    ],
    nest: 'Nothing like it: each service behind a gateway parses the forwarded headers again, or the gateway sends values in headers of its own choosing that every service reads and trusts by hand.',
  },
  {
    id: 'trust',
    level: 'scale',
    principles: ['secure-by-default'],
    label: 'Whom the header is believed from',
    summary:
      'The `Caller` header carries no signature, so it is believed only from the connection’s own address (the peer, never a forwarded one) when that is in `CALLER_GATEWAY_TRUSTED_PROXIES`; empty, the default, means never. From any other peer the call is read as if the service had no gateway: the header is ignored (a warning at most once a minute, with the number ignored since), the header middleware read the client’s own headers again and `@CallerIp` checks the address lists again, so a client that reaches the service directly can not write its fields. A call from the gateway without the header gets no fields, and the header middleware stay off for it. The header is never taken from the query (`?--caller=`), as the gateway only removes the header: such a call from the gateway gets the address and no other field. There are two lists, for two questions: `CALLER_GATEWAY_TRUSTED_PROXIES` names the gateways whose `Caller` is believed, `CALLER_IP_TRUSTED_PROXIES` every proxy whose forwarded hop is believed, the gateway and each load balancer before it (see trusted proxies on reading headers for how the hops are walked). Both lists and the peer are compared in the form `caller.ip` has: an IPv6 address that carries an IPv4 one (`::ffff:10.0.0.5`, `::10.0.0.5`) is that IPv4 address, so a gateway seen as `::10.0.0.5` is believed by an entry `10.0.0.0/8`. A malformed list fails the config load (`leyyo.caller.gateway.invalid-address` in `callerGateway.settings.configure`), and so does `CALLER_GATEWAY_HEADER` when it is not a header name (`leyyo.caller.gateway.invalid-header`). Why only from the trusted proxies: before, a client that reached a pod directly could set `isKnownIp`, `isVpn`, `originKind` and `isKnownApp` itself. The gateway removes a `Caller` the client sent, and the header is never read from the query, since `?--caller=` would pass a gateway that only removes the header.',
    examples: [
      {
        id: 'gateway-trust',
        title: 'The same header from the gateway, and from someone pretending',
        intro:
          'A pentester asked the obvious: what if I send a `Caller` header myself? Both calls below send the gateway’s header, an `X-Forwarded-For` and a desktop `User-Agent`; only the address they come from differs. From the gateway the header is believed; from anyone else it is ignored and the service reads the call itself. The load balancer at 10.0.0.5 is a trusted proxy too.',
        kind: 'run',
        logs: false,
        code: `// src/stock/stock.controller.ts
import { Field, Output, pipeline, registry } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { caller } from '@leyyo/caller';
import { CallerAgent } from '@leyyo/caller-agent';
import { CallerIp } from '@leyyo/caller-ip';
import { CallerFromGateway } from '@leyyo/caller-gateway';
import { testKit } from '@leyyo/test'; // hide
import { Public } from '@leyyo/security';

class StockCaller {
  @Field('leyyo.core.PlainText | undefined')
  ip?: string;

  @Field('leyyo.core.PlainText | undefined')
  deviceType?: string;

  @Field('leyyo.core.PlainText | undefined')
  browser?: string;

  @Field('boolean | undefined')
  isVpn?: boolean;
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

// .env: CALLER_GATEWAY_TRUSTED_PROXIES=10.0.12.0/24, CALLER_IP_TRUSTED_PROXIES="10.0.0.5; 10.0.12.0/24",
//       CALLER_IP_VPN=198.51.100.0/24
pipeline.use(registry.get(CallerFromGateway)).use(registry.get(CallerIp));
${APP('StockController', "{ CALLER_GATEWAY_TRUSTED_PROXIES: '10.0.12.0/24', CALLER_IP_TRUSTED_PROXIES: '10.0.0.5; 10.0.12.0/24', CALLER_IP_VPN: '198.51.100.0/24' }")}

const headers = {
  caller: 'device-type=mobile, browser="Mobile Safari", is-vpn=?1',
  'x-forwarded-for': '198.51.100.7, 10.0.0.5',
  'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
};

const fromGateway = await request('/stock', { ip: '10.0.12.5', headers });
out('fromGateway.body', fromGateway.body);

const fromPentester = await request('/stock', { ip: '203.0.113.9', headers });
out('fromPentester.body', fromPentester.body);
await app.stop(); // hide`,
      },
    ],
    nest: "Nothing built in: Express's `trust proxy` covers `X-Forwarded-*` only; a header of the gateway is believed by code of your own, or by a network rule that keeps everyone but the gateway out.",
  },
  {
    id: 'format',
    level: 'extend',
    label: 'The header’s format',
    summary:
      '`structuredFieldFormat` writes the fields as an RFC 8941 dictionary with kebab-case keys (by the `structured-headers` package, re-exported as `structuredHeaders`): a text bare where a token fits and the field allows it, else quoted; booleans as `?0` and `?1`; empty fields and text that is not printable ASCII left out. `callerGateway.header()` gives the value for the running call’s caller, `callerGateway.read(value)` the fields of a value, each checked: a text field takes a non-empty string, a boolean field a boolean, `originKind` one of `OriginKindItems`; a value that fails is left out with a warning, a value that is no dictionary (`{"country":"TR"}` with the default format) gives nothing and a warning. A gateway that is not a leyyo application may write another format: give it to both sides once at startup with `callerGateway.useFormat({ parse, format })`; whatever its `parse` returns is checked the same way. `CALLER_GATEWAY_HEADER` renames the header on both sides.',
    examples: [
      {
        id: 'gateway-format',
        title: 'Reading the header by hand, and a gateway that speaks JSON',
        intro:
          'An older gateway of a partner writes the caller fields as JSON. The format is one setting, so the services read it without a fork. Values of the wrong type are left out with a warning, never guessed.',
        kind: 'run',
        logs: false,
        code: `// src/main.ts
import { callerGateway, structuredFieldFormat } from '@leyyo/caller-gateway';
import { testKit } from '@leyyo/test'; // hide

${CONFIG('{}')}
// What Velo's own gateway writes: structured fields (RFC 8941), safe for any header
const header = structuredFieldFormat.format({
  language: 'tr',
  timeZone: 'Europe/Istanbul',
  isVpn: false,
  browser: 'Mobile Safari',
  deviceModel: 'Ğ-phone', // not ASCII: left out
  originKind: 'known',
});
out('header', header);

const fields = callerGateway.read('country=TR, is-vpn="no", origin-kind=partner'); // "no" is no boolean, partner no kind
out('fields', fields);

// The partner's gateway
callerGateway.useFormat({
  parse: (value) => JSON.parse(value) as Record<string, unknown>,
  format: (fields) => JSON.stringify(fields),
});
const fromPartner = callerGateway.read('{"country":"TR","isVpn":1}');
out('fromPartner', fromPartner);
callerGateway.useFormat(structuredFieldFormat); // hide
await app.stop(); // hide`,
      },
    ],
    nest: 'No format of its own: values travel in headers named and encoded by each team, parsed by hand on the other side.',
  },
];

/** Every section whose examples run on the page `headers`: both pages. */
export const HEADERS_SECTIONS: readonly PiiSink[] = [...READING_SECTIONS, ...GATEWAY_SECTIONS];
