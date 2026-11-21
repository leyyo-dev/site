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
    id: 'ip',
    label: 'The address behind the proxies you trust',
    summary:
      '`@CallerIp` takes the client address from `X-Forwarded-For` (or `Forwarded`) only when the request came through a proxy listed in `CALLER_IP_TRUSTED_PROXIES`; anyone else can write that header, so from anyone else the connection’s own address counts. The address gives the country and the time zone (geoip-lite), and the address itself is personal data: masked in logs, never propagated.',
    examples: [
      {
        id: 'headers-ip',
        title: 'The same header from a load balancer and from a stranger',
        intro: 'The resolver `@CallerIp` uses, called with the settings of the application.',
        kind: 'run',
        code: `import { ipResolver } from '@leyyo/caller-ip';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [],
  http: false,
  config: { CALLER_IP_TRUSTED_PROXIES: '10.0.0.0/8' },
});
const headers = { 'x-forwarded-for': '8.8.8.8' };
out('through the load balancer 10.0.0.5', ipResolver.resolve('10.0.0.5', headers));
out('straight from 203.0.113.9', ipResolver.resolve('203.0.113.9', headers));
out('where 8.8.8.8 is', await ipResolver.locate('8.8.8.8'));
await app.stop();`,
      },
    ],
    nest: "Express reads `X-Forwarded-For` with `app.set('trust proxy', ...)` on its own adapter; the country and the time zone are a library and code of your own.",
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
        intro: 'The answer of a refused call, with the header the app reads.',
        kind: 'run',
        code: `import { Field, Output } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { CallerApp, CallerAppCheck } from '@leyyo/caller-app';
import { testKit } from '@leyyo/test';

class PriceList {
  @Field('leyyo.core.PlainText') name!: string;
}

@Controller({ path: '/prices' })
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
const current = await app.inject({ method: 'GET', path: '/prices', headers: { app: 'velo-app/3.2.0' } });
out('velo-app/3.2.0', { status: current.status });
await app.stop();`,
      },
    ],
    nest: 'A guard of your own reads the header, compares the versions and answers.',
  },
];
