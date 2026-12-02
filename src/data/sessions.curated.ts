/**
 * The cookies, sessions and limits page (`/cookies-sessions-limits/`): the middleware of
 * leyyo/caller-mono that work on the call rather than read who calls: cookies (`@CallerCookie`),
 * sessions (`@CallerSession`), CSRF tokens (`@CallerCsrf`), rate limits (`@RateLimit`) and
 * idempotent routes (`@Idempotent`). Each example's code is shown as it is written here and run as it is by
 * `npm run examples:generate sessions` (`commands/examples.cjs`); its outputs go into
 * `sessions.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

/**
 * The hidden harness of the examples: the test application and `newCaller`, a browser (or a
 * client) that keeps the cookies it is given, newest wins, and sends them back. `caller.jar` is
 * its cookie store; `ip` is the address it calls from. `setup` is code the test
 * application runs before it starts (the stores of an example).
 */
const CALLER = (classes: string, config = '{}', setup = '') => `// hide-start
const app = await testKit.app({ classes: [${classes}, HttpServerHost], config: ${config}${setup === '' ? '' : `, setup: () => { ${setup} }`} });
interface Sent {
  headers?: Record<string, string>;
  body?: unknown;
}
const newCaller = (ip?: string) => {
  const jar = new Map<string, string>();
  const send = async (method: 'GET' | 'POST', path: string, sent: Sent = {}) => {
    const cookie = [...jar.values()].join('; ');
    const headers = { ...(cookie === '' ? {} : { cookie }), ...sent.headers };
    const answer = await app.inject({ method, path, headers, ...(ip === undefined ? {} : { ip }), ...(sent.body === undefined ? {} : { body: sent.body as never }) });
    for (const c of (answer.headers['Set-Cookie'] as readonly string[] | undefined) ?? []) {
      const [pair = ''] = c.split(';');
      const [name = '', value = ''] = pair.split('=');
      if (value === '') jar.delete(name);
      else jar.set(name, pair);
    }
    return answer;
  };
  return { jar, get: (path: string, sent?: Sent) => send('GET', path, sent), post: (path: string, sent?: Sent) => send('POST', path, sent) };
};
// hide-end`;

export const SESSIONS_SECTIONS: readonly PiiSink[] = [
  {
    id: 'cookie',
    principles: ['secure-by-default'],
    label: '@CallerCookie: cookies read, signed and set safely',
    summary:
      '`@CallerCookie` reads the `Cookie` header: `plain` holds every cookie, `signed` the ones whose signature a secret of `CALLER_COOKIE_SECRETS` verifies (newest first, so a secret rotates without logging anyone out). `cookieJar.set` writes a cookie with the safe defaults, `Secure`, `HttpOnly`, `SameSite=Lax`, `Path=/`, filling only what the cookie does not say itself; `setSigned` signs it, or encrypts it with the key ring of `@leyyo/protect` when that is set up. A signed cookie someone changed is simply not in `signed`, while `plain` still holds every cookie as it came (`cart` with its signature, `s:b-17.…`). What the middleware read stays in the call as `HTTP_COOKIES` (`ctx.get(HTTP_COOKIES)`, the same as `cookieJar.read(ctx)`); `cookieJar.clear(ctx, name)` deletes a cookie in the browser (an empty value with `Max-Age=0`), and `cookieJar.defaults` are the attributes a cookie gets. The defaults come from `CALLER_COOKIE_*`: `CALLER_COOKIE_SAME_SITE` takes one of `CookieSameSiteItems` (`lax`, `strict`, `none`); a cookie with `SameSite=None` always gets `Secure`, from the defaults or from a call, even one that passed `secure: false`, since browsers drop it otherwise, `CALLER_COOKIE_IS_SECURE=false` is only for a developer machine on plain HTTP, `CALLER_COOKIE_PATH` and `CALLER_COOKIE_DOMAIN` fill those two; with `CALLER_COOKIE=off` a cookie set through `cookieJar` still gets the safe defaults, never weaker ones.',
    examples: [
      {
        id: 'sessions-cookie',
        title: 'A cart cookie a rider can’t talk down',
        intro:
          'Velo keeps the bike a rider picked in a cookie until they sign in. A curious rider opened the dev tools, changed `b-17` to `b-99` (a cargo bike, pricier) and wanted to see what happens. The cart cookie is signed, so the changed one is simply not read; the theme is a plain cookie, nothing to protect. `browser` stands for a browser that keeps the cookies it gets (hidden), and the secrets come from the config.',
        kind: 'run',
        logs: false,
        code: `// src/cart/cart.controller.ts
import { Field, NoInput, Output, type HandlerContext } from '@leyyo/core';
import { Get, Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { CallerCookie, cookieJar } from '@leyyo/caller-cookie';
import { testKit } from '@leyyo/test'; // hide
import { Public } from '@leyyo/security';

class CartDto {
  @Field('leyyo.core.PlainText | undefined') bikeId?: string;
}

@Controller({ path: '/cart' })
@Public()
@CallerCookie()
class CartController {
  @Post()
  @NoInput()
  pick(_input: undefined, ctx: HandlerContext): void {
    cookieJar.set(ctx, 'theme', 'dark', { maxAge: 86_400 }); // Secure, HttpOnly, SameSite=Lax by default
    cookieJar.setSigned(ctx, 'cart', 'b-17'); // signed with the newest secret
  }

  @Get()
  @NoInput()
  @Output(CartDto)
  read(_input: undefined, ctx: HandlerContext): CartDto {
    return { bikeId: cookieJar.read(ctx).signed['cart'] }; // only cookies whose signature holds
  }
}

// .env: CALLER_COOKIE_SECRETS="k2-2026-11; k1-2026-05" (newest first; the old one still verifies)
${CALLER('CartController', "{ CALLER_COOKIE_SECRETS: 'k2-2026-11; k1-2026-05' }")}
const browser = newCaller(); // hide

const picked = await browser.post('/cart');
out('setCookie', picked.headers['Set-Cookie']);

const cart = await browser.get('/cart');
out('cart.body', cart.body);

// The rider edits the cookie in the dev tools
browser.jar.set('cart', browser.jar.get('cart')!.replace('b-17', 'b-99'));
const edited = await browser.get('/cart');
out('edited.body', edited.body);
await app.stop(); // hide`,
      },
      {
        id: 'sessions-cookie-defaults',
        title: 'A consent withdrawn on a laptop without HTTPS',
        intro:
          'The privacy team asked that withdrawing analytics consent deletes the consent cookie at once and remembers the choice for a year. On a developer machine the site runs on plain HTTP, so the local config turns `Secure` off; and the team wants every cookie `SameSite=Strict`.',
        kind: 'run',
        logs: false,
        code: `// src/privacy/consent.controller.ts
import { NoInput, type HandlerContext } from '@leyyo/core';
import { Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { CallerCookie, cookieJar, HTTP_COOKIES } from '@leyyo/caller-cookie';
import { testKit } from '@leyyo/test'; // hide
import { Public } from '@leyyo/security';

@Controller({ path: '/consent' })
@Public()
@CallerCookie()
class ConsentController {
  @Post('/withdraw')
  @NoInput()
  withdraw(_input: undefined, ctx: HandlerContext): void {
    if (ctx.get(HTTP_COOKIES).plain['consent'] !== undefined) cookieJar.clear(ctx, 'consent'); // gone in the browser now
    cookieJar.set(ctx, 'consent-withdrawn', 'yes', { maxAge: 31_536_000 }); // a year
  }
}

// .env.development: CALLER_COOKIE_SAME_SITE=strict, CALLER_COOKIE_IS_SECURE=false (plain HTTP only)
${CALLER('ConsentController', "{ CALLER_COOKIE_SAME_SITE: 'strict', CALLER_COOKIE_IS_SECURE: false }")}
const browser = newCaller(); // hide
browser.jar.set('consent', 'consent=analytics'); // given last week

const withdrawn = await browser.post('/consent/withdraw');
out('setCookie', withdrawn.headers['Set-Cookie']);
await app.stop(); // hide`,
      },
    ],
    nest: '`cookie-parser` with a secret gives `req.cookies` and `req.signedCookies`; `res.cookie(...)` takes its flags on every call, with no defaults of the application, and one secret at a time unless you pass a list yourself.',
  },
  {
    id: 'session',
    label: '@CallerSession: a session per browser',
    summary:
      '`@CallerSession` keeps values per browser: the id travels in the `sid` cookie (signed with the cookie secrets), the values in a store, the memory one by default or a document collection that every instance shares. A session is written only when it changed, and a call that keeps nothing gets no cookie (the first look at the cart answers no `Set-Cookie`): a call that only reads its session costs no write to the store, and empty sessions would make a record for every call without a cookie (a crawler, a health check, a first visit), kept and swept for nothing and pushing real sessions out of the bounded memory store; the session cookie is `sid`. `regenerate()` gives a new id after a sign-in, `destroy()` forgets it and clears the cookie (`sid=` with `Max-Age=0`), and an ended or destroyed session is never made again by a late call. A session ends `CALLER_SESSION_TTL_MS` after its last write and never later than `CALLER_SESSION_MAX_LIFETIME_MS` (7 days) after it was made, also across `regenerate()`. A save that fails after the handler is logged, and the call keeps its answer. Why a failed save is only logged: the handler’s work is done, and a 5xx would make the client do it again. An update writes only while the store still has the session, so a sign-out running at the same moment wins. With `CALLER_COOKIE=off` sessions refuse to start rather than take unsigned ids, which would drop the signing silently.',
    examples: [
      {
        id: 'sessions-session',
        title: 'A cart that follows the rider until they sign out',
        intro:
          'Riders browse the bikes before deciding, and the cart has to survive between pages without a database table for every visitor who never comes back. A session keeps it per browser; a look at an empty cart writes nothing, and signing out forgets it. `browser` keeps its cookies as a browser does (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/cart/cart.controller.ts
import { Field, Input, NoInput, Output, type HandlerContext } from '@leyyo/core';
import { Get, Path, Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { CallerSession, sessions } from '@leyyo/caller-session';
import { testKit } from '@leyyo/test'; // hide
import { Public } from '@leyyo/security';

class BikeRef {
  @Path() @Field('leyyo.core.PlainText') bikeId!: string;
}
class CartDto {
  @Field('leyyo.core.PlainText[]') bikes!: string[];
}

@Controller({ path: '/cart' })
@Public()
@CallerSession()
class CartController {
  @Get()
  @NoInput()
  @Output(CartDto)
  read(_input: undefined, ctx: HandlerContext): CartDto {
    return { bikes: (sessions.of(ctx).get('cart') as string[] | undefined) ?? [] };
  }

  @Post('/:bikeId')
  @Input(BikeRef)
  @Output(CartDto)
  add(input: BikeRef, ctx: HandlerContext): CartDto {
    const session = sessions.of(ctx);
    const bikes = [...((session.get('cart') as string[] | undefined) ?? []), input.bikeId];
    session.set('cart', bikes); // written after the handler, only because it changed
    return { bikes };
  }

  @Post('/sign-out')
  @NoInput()
  signOut(_input: undefined, ctx: HandlerContext): void {
    sessions.of(ctx).destroy(); // forgets it and clears the sid cookie
  }
}

${CALLER('CartController', "{ CALLER_COOKIE_SECRETS: 'k2-2026-11' }")}
const browser = newCaller(); // hide

const firstLook = await browser.get('/cart');
out('setCookie', firstLook.headers['Set-Cookie']); // nothing kept, so no cookie

await browser.post('/cart/b-17');
await browser.post('/cart/b-18');
const cart = await browser.get('/cart');
out('cart.body', cart.body);

await browser.post('/cart/sign-out');
const afterSignOut = await browser.get('/cart');
out('afterSignOut.body', afterSignOut.body);
await app.stop(); // hide`,
      },
    ],
    nest: '`express-session` with a store package of your choice (connect-redis, connect-mongo); a session is saved on every call unless `resave: false`, and `saveUninitialized: false` keeps empty ones out.',
  },
  {
    id: 'store',
    level: 'scale',
    label: 'Where sessions are kept',
    summary:
      "By default sessions are kept in the memory of the process (`sessionStores.memory()`): fine for tests and one instance on a developer machine, warned about once anywhere else, since the instances do not share them and a restart loses them. It keeps at most `CALLER_SESSION_MAX_RECORDS` (100,000); when full, the session written longest ago (the one that ends first) is evicted, counted in `evicted` and warned about at most once a minute. In production give `sessions.useStore(sessionStores.document(documents.get().collection('sessions')))`: a document collection of `@leyyo/document` that every instance shares, written to the database, never to a cache only; its sweep deletes ended sessions every `CALLER_SESSION_SWEEP_INTERVAL_MS` through the collection’s `find`, and without `find` an ended session is deleted when it is met. A store of your own implements `SessionStore`: `get`, `set`, `update` (writes only while the store still has the session, so one another call destroyed is never made again), `destroy` and an optional `sweep`. The session of a call is `HTTP_SESSION` in its handler context, which `sessions.of(ctx)` reads. The second and third browsers keep their carts; the first finds an empty one.",
    examples: [
      {
        id: 'sessions-store',
        title: 'What a full memory store does to the oldest cart',
        intro:
          'Before Velo moved sessions to the database, someone asked what happens when the memory store fills up during a campaign. Here the store holds two sessions and three riders pick a bike each: the oldest session is pushed out, counted, and its rider finds an empty cart. In production `sessions.useStore(sessionStores.document(...))` keeps them in a collection every instance shares.',
        kind: 'run',
        logs: false,
        code: `// src/main.ts
import { Field, Input, NoInput, Output, type HandlerContext } from '@leyyo/core';
import { Get, Path, Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { CallerSession, HTTP_SESSION, sessions, sessionStores } from '@leyyo/caller-session';
import { testKit } from '@leyyo/test'; // hide
import { Public } from '@leyyo/security';

class BikeRef {
  @Path() @Field('leyyo.core.PlainText') bikeId!: string;
}
class CartDto {
  @Field('leyyo.core.PlainText[]') bikes!: string[];
}

// src/cart/cart.controller.ts
@Controller({ path: '/cart' })
@Public()
@CallerSession()
class CartController {
  @Get()
  @NoInput()
  @Output(CartDto)
  read(_input: undefined, ctx: HandlerContext): CartDto {
    return { bikes: (ctx.get(HTTP_SESSION).get('cart') as string[] | undefined) ?? [] };
  }

  @Post('/:bikeId')
  @Input(BikeRef)
  @Output(CartDto)
  add(input: BikeRef, ctx: HandlerContext): CartDto {
    sessions.of(ctx).set('cart', [input.bikeId]);
    return { bikes: [input.bikeId] };
  }
}

const store = sessionStores.memory({ maxRecords: 2 }); // 100,000 by default
sessions.useStore(store);
${CALLER('CartController', "{ CALLER_COOKIE_SECRETS: 'k2-2026-11' }")}
const [ayse, mehmet, zeynep] = [newCaller(), newCaller(), newCaller()]; // hide

await ayse.post('/cart/b-17');
await mehmet.post('/cart/b-18');
await zeynep.post('/cart/b-19'); // the store is full: Ayşe's session, written first, goes
out('store.evicted', store.evicted);

const ayseCart = await ayse.get('/cart');
out('ayseCart.body', ayseCart.body);
await app.stop(); // hide`,
      },
    ],
    nest: '`express-session` takes a store of a package of your choice (connect-redis, connect-mongo); its default MemoryStore leaks and is not meant for production, and nothing bounds it.',
  },
  {
    id: 'csrf',
    principles: ['defense-in-depth'],
    label: '@CallerCsrf: calls a page really made',
    summary:
      'A browser sends cookies with every call to the site, also one another site made it send. `@CallerCsrf` asks the browser first: `Sec-Fetch-Site` (W3C Fetch Metadata) says where a call comes from, and no page can set it. A call that changes something from the page’s own origin (`same-origin`), or one the user started (`none`), passes without a token; one from another site (`cross-site`) is refused with 403 `leyyo.caller.CrossSiteRequestError`, even with a good token and even as a plain form post, unless its `Origin` is in `CALLER_CSRF_CROSS_SITE_ORIGINS`. A sibling subdomain (`same-site`, an app on `app.example.com` calling `api.example.com`), an allowed origin, and a browser or client without the header fall back to the token: the call must carry, in `Csrf-Token` (or the `_csrf` field of a form), the token of its signed `csrf` cookie: another site can make the browser send the cookie but can not read it to write the header. A page gets its token from `csrfGuard.token(ctx)`; with a session the token is bound to it, and `regenerate()` and `destroy()` renew it on their own (they need the cookie secrets for it); `renew` by hand is only for a session id that moves another way, a JWT sign-in. The cookie is `__Host-csrf`. A token of another page, or a token without its cookie, is refused the same way (403, `leyyo.caller.CsrfTokenError`). `GET`, `HEAD` and `OPTIONS` are never checked, and calls of other services (no browser, no cookie) need no CSRF protection. A call that passed by Fetch Metadata has no token in `csrfContext.token` unless it asked for one; `CALLER_CSRF_SHOULD_USE_FETCH_METADATA=false` checks the token only. Why the browser first: it vouches for the origin itself, so the page’s own calls need no token round trip, and a post from another site is refused even if a token leaked. Why `__Host-csrf`: a cookie of that name has no `Domain`, so a sibling subdomain cannot plant one. A form may send the token in `_csrf`, because a plain HTML form cannot send a header.',
    examples: [
      {
        id: 'sessions-csrf',
        title: 'An order the page sent, and one a forum post sent',
        intro:
          'A security researcher showed Velo a forum post with a hidden form that made a signed-in rider’s browser order a bike: the browser sent the cookies along, as browsers do. With `@CallerCsrf` the order also needs a token the page asked for, which another site can’t read. `browser` keeps its cookies (hidden) and sends no `Sec-Fetch-Site`, as an older browser would, so the token decides.',
        kind: 'run',
        logs: false,
        code: `// src/orders/order.controller.ts
import { Field, NoInput, Output, type HandlerContext } from '@leyyo/core';
import { Get, Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { CallerCsrf, csrfGuard } from '@leyyo/caller-csrf';
import { testKit } from '@leyyo/test'; // hide
import { Public } from '@leyyo/security';

class CsrfDto {
  @Field('leyyo.core.PlainText') token!: string;
}

@Controller({ path: '/orders' })
@Public()
@CallerCsrf()
class OrdersController {
  @Get('/csrf')
  @NoInput()
  @Output(CsrfDto)
  token(_input: undefined, ctx: HandlerContext): CsrfDto {
    return { token: csrfGuard.token(ctx) }; // also sets the __Host-csrf cookie it belongs to
  }

  @Post()
  create(): void {}
}

${CALLER('OrdersController', "{ CALLER_COOKIE_SECRETS: 'k2-2026-11' }")}
const browser = newCaller(); // hide

// The order page asks for its token when it loads, and sends it with the order
const page = await browser.get('/orders/csrf');
const { token } = page.body as CsrfDto;
const order = await browser.post('/orders', { headers: { 'csrf-token': token } });
out('order.status', order.status);

// The forum's hidden form: the same browser, the same cookies, no token
const forged = await browser.post('/orders');
out('forged.status', forged.status);
out('error', (forged.body as { name: string }).name);
await app.stop(); // hide`,
      },
      {
        id: 'sessions-csrf-fetch-metadata',
        title: 'The same forum post, from a current browser',
        intro:
          'A current browser tells the service where each call comes from, in `Sec-Fetch-*` headers no page can write. The order page posts from Velo’s own origin and needs no token at all; the forum’s hidden form arrives marked `cross-site` and is refused before any token is looked at. The `sec-fetch-*` headers below are the ones the browser adds on its own.',
        kind: 'run',
        logs: false,
        code: `// src/orders/order.controller.ts
import { Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { CallerCsrf } from '@leyyo/caller-csrf';
import { testKit } from '@leyyo/test'; // hide
import { Public } from '@leyyo/security';

@Controller({ path: '/orders' })
@Public()
@CallerCsrf()
class OrdersController {
  @Post()
  create(): void {}
}

${CALLER('OrdersController', "{ CALLER_COOKIE_SECRETS: 'k2-2026-11' }")}
const browser = newCaller(); // hide

// The order page, on Velo's own origin
const order = await browser.post('/orders', {
  headers: { 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors', 'sec-fetch-dest': 'empty' },
});
out('order.status', order.status);

// The forum's hidden form, submitted from another site
const forged = await browser.post('/orders', {
  headers: { 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document', origin: 'https://forum.example' },
});
out('forged.status', forged.status);
out('error', (forged.body as { name: string }).name);
await app.stop(); // hide`,
      },
    ],
    nest: 'Nothing built in; the Nest docs point to `csrf-csrf` or `csrf-sync`, set up as an Express middleware.',
  },
  {
    id: 'csrf-session',
    level: 'scale',
    principles: ['defense-in-depth'],
    label: 'A CSRF token bound to the session',
    summary:
      'With a session the CSRF token is bound to it, so a token taken from another session does not pass. `@CallerSession` is an interceptor and loads the session only after the checks, so `@CallerSessionId` (an enricher) writes the id of the session cookie into `caller.sessionId` first, for `@CallerCsrf` to check against. A sign-in calls `regenerate()` against session fixation; the CSRF token is renewed for the new id on its own, and the token the page had before no longer passes. The packages never import each other: `@leyyo/caller-session` tells `sessionChanges` of `@leyyo/caller`, which `@leyyo/caller-csrf` listens to. The new token is in `csrfContext.token`, for the answer or the page: it is marked `render`, so a template of `@leyyo/template` writes it with `{{#context}}leyyo.caller.Csrf.token{{/context}}`. Only a session id that moves another way (a JWT sign-in, `@leyyo/security-jwt`) needs `csrfGuard.renew(ctx)` by hand. Why bound to the session: a token pair of another session, planted from a sibling subdomain, is refused.',
    examples: [
      {
        id: 'sessions-csrf-session',
        title: 'A sign-in that retires the token the page had',
        intro:
          'Signing in gives the rider a new session id, so nobody who planted the old one can ride along (session fixation). The CSRF token is bound to the session, so it is renewed with it, and the token the page held before the sign-in stops working. `browser` keeps its cookies, and the page keeps the last token it was handed.',
        kind: 'run',
        logs: false,
        code: `// src/account/account.controller.ts
import { Field, NoInput, Output, type HandlerContext } from '@leyyo/core';
import { Get, Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { CallerCsrf, csrfContext, csrfGuard } from '@leyyo/caller-csrf';
import { CallerSession, CallerSessionId, sessions } from '@leyyo/caller-session';
import { testKit } from '@leyyo/test'; // hide
import { Public } from '@leyyo/security';

class CsrfDto {
  @Field('leyyo.core.PlainText') token!: string;
}

@Controller({ path: '/account' })
@Public()
@CallerSessionId() // the session id, ready before the CSRF check runs
@CallerSession()
@CallerCsrf()
class AccountController {
  @Get('/csrf')
  @NoInput()
  @Output(CsrfDto)
  token(_input: undefined, ctx: HandlerContext): CsrfDto {
    return { token: csrfGuard.token(ctx) };
  }

  @Post('/sign-in')
  @NoInput()
  @Output(CsrfDto)
  signIn(_input: undefined, ctx: HandlerContext): CsrfDto {
    const session = sessions.of(ctx);
    session.set('userId', 'u-7');
    session.regenerate(); // a new id after a sign-in; the CSRF token follows on its own
    return { token: csrfContext.token ?? '' }; // hand the page its new token
  }

  @Post('/orders')
  order(): void {}
}

${CALLER('AccountController', "{ CALLER_COOKIE_SECRETS: 'k2-2026-11' }")}
const browser = newCaller(); // hide

const page = await browser.get('/account/csrf');
const tokenBefore = (page.body as CsrfDto).token;

const signIn = await browser.post('/account/sign-in', { headers: { 'csrf-token': tokenBefore } });
const tokenAfter = (signIn.body as CsrfDto).token;

const order = await browser.post('/account/orders', { headers: { 'csrf-token': tokenAfter } });
out('order.status', order.status);

// A tab still open from before the sign-in
const staleTab = await browser.post('/account/orders', { headers: { 'csrf-token': tokenBefore } });
out('staleTab.status', staleTab.status);
await app.stop(); // hide`,
      },
    ],
    nest: '`csrf-csrf` takes a `getSessionIdentifier` to bind its tokens; renewing the token after a sign-in is a call of your own in the sign-in handler.',
  },
  {
    id: 'limit',
    label: '@RateLimit: so many calls per caller',
    summary:
      '`@RateLimit` lets each caller make `points` calls in a window, counted by IP (with `@CallerIp`), user, client, session or a function of the call. Every answer it counted carries the standard headers of the IETF draft “RateLimit header fields for HTTP” (draft 12): `RateLimit-Policy: "route";q=3;w=60` (the quota and the window in seconds) and `RateLimit: "route";a=2;w=60` (what is left and the seconds until the window ends); the call over the limit gets 429 with `a=0` and `Retry-After`, never earlier than the end of the window. The app-wide limiter is named `app`, a route’s own limit `route` (its class and method stay inside the service), a shared one by its `bucket`; a call counted by both lists both. There is no partition key (`pk`): it would be the caller’s address or user id. The older `RateLimit-Limit`, `RateLimit-Remaining` and `RateLimit-Reset` are no longer sent (`CALLER_LIMIT_HAS_HEADERS=false` sends none). Why on every answer, not only near the limit: a client sees its quota before it runs out, and can tell “far from the limit” from “no limit”. A route’s own options count in a bucket of its own; on the pipeline (`pipeline.use(registry.get(RateLimit))`, before the routes are mounted) it counts every call, each entry of a bulk request as a call of its own. Every entry carries the bulk request’s `peer` and `ip`, taken from its socket (since app-bulk 2.0.19), which no header of an entry changes, so `by: \'ip\'` and `@CallerIp` see the entries of one client as that client’s. Counters are in memory, or in Redis so every instance counts together, and the instance takes over while Redis is down or does not answer within `CALLER_LIMIT_REDIS_TIMEOUT_MS` (1 s). A caller that can not be told apart is counted by its IP (`CALLER_LIMIT_ANONYMOUS=by-ip`), never silently with everyone else.',
    examples: [
      {
        id: 'sessions-limit',
        title: 'Three sign-in tries a minute, per address',
        intro:
          'The logs showed one address trying thousands of passwords against the sign-in. Three tries a minute is plenty for a person who mistyped; the fourth waits, and a rider at another address is not slowed by it. Each `newCaller(ip)` stands for a client at that address (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/auth/sign-in.controller.ts
import { Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { CallerIp } from '@leyyo/caller-ip';
import { RateLimit } from '@leyyo/caller-limit';
import { testKit } from '@leyyo/test'; // hide
import { Public } from '@leyyo/security';

@Controller({ path: '/sign-in' })
@Public()
@CallerIp() // the limit counts by address, so the address is read first
class SignInController {
  @Post()
  @RateLimit({ points: 3, windowMs: 60_000, by: 'ip' })
  signIn(): void {}
}

${CALLER('SignInController')}
const guesser = newCaller('203.0.113.9'); // hide
const neighbour = newCaller('198.51.100.4'); // hide

const first = await guesser.post('/sign-in');
out('policy', first.headers['RateLimit-Policy']); // three calls in 60 s
out('rateLimit', first.headers['RateLimit']); // two left, the window ends in 60 s
await guesser.post('/sign-in');
await guesser.post('/sign-in');

const fourth = await guesser.post('/sign-in');
out('fourth.status', fourth.status);
out('retryAfter', fourth.headers['Retry-After']); // seconds
out('error', (fourth.body as { name: string }).name);

const other = await neighbour.post('/sign-in');
out('neighbour', other.headers['RateLimit']);
await app.stop(); // hide`,
      },
    ],
    nest: '`@nestjs/throttler`: `ThrottlerGuard` with `@Throttle({ default: { limit, ttl } })`, counted by IP unless you override `getTracker`, in memory unless a storage package is added.',
  },
  {
    id: 'limit-callers',
    level: 'scale',
    label: 'Who counts as one caller',
    summary:
      '`by` names who one caller is: a field of `caller`, one of `RateLimitFieldItems` (`ip`, `user`, `client`, `session`; `CALLER_LIMIT_BY`, `ip` by default), or a function of the call that answers a key. A call whose key is not known (no user on a public route, no `@CallerIp` before the limit) follows `anonymous`, one of `RateLimitAnonymousItems` (`CALLER_LIMIT_ANONYMOUS`): `by-ip` (the default) counts it by its address, kept apart from user ids of the same text, and lets it through when the address is unknown too; `skip` lets it through; `shared` counts all of them in one counter, so one client can use up the limit of all of them. Every call let through is counted in `rateLimiter.skipped` and warned about once a minute. Routes with the same `bucket` share their counter. `rateLimiter.useRedis({ client })` keeps the counters in Redis (ioredis, or node-redis with `isNodeRedis: true`) so every instance counts together; `rateLimiter.consume(ctx, options)` counts by hand, e.g. only the sign-ins that failed. With `delayAfter` and `delayMs` the calls over a mark are slowed (at most `CALLER_LIMIT_MAX_DELAY_MS`) before they are refused. Why `by-ip` and not one shared counter by default: one counter for every caller that can’t be told apart let one client rate-limit everyone where the platform gives no IP, so `shared` must be chosen.',
    examples: [
      {
        id: 'sessions-limit-callers',
        title: 'Exports limited per user, searches left alone',
        intro:
          'The CSV export is heavy, so it is limited per user; visitors who are not signed in are counted by their address instead of sharing one counter. The search is cheap and should never refuse a visitor, so it lets through whoever it can’t tell apart. Nobody is signed in here; two calls are allowed on each route.',
        kind: 'run',
        logs: false,
        code: `// src/reports/reports.controller.ts
import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { CallerIp } from '@leyyo/caller-ip';
import { RateLimit, rateLimiter } from '@leyyo/caller-limit';
import { testKit } from '@leyyo/test'; // hide
import { Public } from '@leyyo/security';

@Controller({ path: '/reports' })
@Public()
@CallerIp()
class ReportsController {
  @Get('/export')
  @RateLimit({ points: 2, by: 'user' }) // no user: counted by address (anonymous: 'by-ip')
  export(): void {}

  @Get('/search')
  @RateLimit({ points: 2, by: 'user', anonymous: 'skip' })
  search(): void {}
}

${CALLER('ReportsController')}
const visitor = newCaller('203.0.113.9'); // hide

await visitor.get('/reports/export');
await visitor.get('/reports/export');
const thirdExport = await visitor.get('/reports/export');
out('thirdExport.status', thirdExport.status);

await visitor.get('/reports/search');
await visitor.get('/reports/search');
const thirdSearch = await visitor.get('/reports/search');
out('thirdSearch.status', thirdSearch.status);
out('rateLimiter.skipped', rateLimiter.skipped); // every call let through uncounted; warned once a minute
await app.stop(); // hide`,
      },
      {
        id: 'sessions-limit-callers-key',
        title: 'Each partner app gets its own quota',
        intro:
          'Partner apps call the station list from many addresses each, so counting by address was useless. Each one sends its name in a `Partner` header, and the limit counts by it.',
        kind: 'run',
        logs: false,
        code: `// src/partners/partner-stations.controller.ts
import { type HandlerContext } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HTTP_REQUEST, HttpServerHost } from '@leyyo/server';
import { RateLimit } from '@leyyo/caller-limit';
import { testKit } from '@leyyo/test'; // hide
import { Public } from '@leyyo/security';

const partnerOf = (ctx: HandlerContext) => ctx.get(HTTP_REQUEST).headers['partner'];

@Controller({ path: '/partner' })
@Public()
class PartnerController {
  @Get('/stations')
  @RateLimit({ points: 2, by: partnerOf })
  stations(): void {}
}

${CALLER('PartnerController')}
const client = newCaller(); // hide
const acme = { headers: { partner: 'acme' } };
const bikely = { headers: { partner: 'bikely' } };

await client.get('/partner/stations', acme);
await client.get('/partner/stations', acme);
const acmeThird = await client.get('/partner/stations', acme);
out('acmeThird.status', acmeThird.status);

const bikelyFirst = await client.get('/partner/stations', bikely);
out('bikelyFirst.status', bikelyFirst.status);
await app.stop(); // hide`,
      },
    ],
    nest: 'ThrottlerGuard counts by IP; another key is an override of `getTracker`, a request without one is counted under whatever it returns, and the Redis storage is a package of its own (`@nest-lab/throttler-storage-redis`).',
  },
  {
    id: 'limit-bulk',
    level: 'scale',
    label: 'Limits and bulk requests',
    summary:
      'A bulk request of `@leyyo/app-bulk` (`POST /bulk`, several calls in one request) never gets around a limit. Each entry runs as a call of its own, so it counts in the limit of the route it names and in the app-wide limit; the bulk call itself counts once in the app-wide limit, as the call it is. An entry over its route’s limit is refused alone, a 429 among the results with its `Retry-After`, while the bulk answer stays 200 and the other entries go on. The app-wide limiter must be in the pipeline before the routes are mounted: the handlers, the bulk route’s among them, are compiled at the mount, so a `pipeline.use(registry.get(RateLimit))` after it counts nothing; with the test kit, call it before the app is made, as here. Once the app-wide limit of a caller is used up, the bulk call itself is refused with 429 and none of its entries runs. Why each entry counts on its own: otherwise a bulk request of a hundred entries would be one call, and would buy a hundred calls of a route that allows two.',
    examples: [
      {
        id: 'sessions-limit-bulk',
        title: 'A bulk request can’t buy extra stock checks',
        intro:
          'The stock route allows two calls a minute per address, and someone noticed that `POST /bulk` takes many calls in one request. Each entry counts as a call of its own, so the third stock check is refused alone; the app-wide limit (six a minute) counts the bulk call and its entries, and when it runs out the next bulk request is refused as a whole.',
        kind: 'run',
        logs: false,
        code: `// src/main.ts
import { pipeline, registry } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { CallerIp } from '@leyyo/caller-ip';
import { RateLimit } from '@leyyo/caller-limit';
import { BULK_PATH, BulkController } from '@leyyo/app-bulk';
import type { BulkResponseBody } from '@leyyo/app-types';
import { testKit } from '@leyyo/test'; // hide
import { Public } from '@leyyo/security';

// src/fleet/bike.controller.ts
@Controller({ path: '/bikes' })
@Public()
class BikeController {
  @Get('/stock')
  @RateLimit({ points: 2, windowMs: 60_000, by: 'ip' })
  stock(): void {}

  @Get('/models')
  models(): void {}
}

// Before the routes are mounted: their handlers are compiled then, and a later use counts nothing.
// .env: CALLER_LIMIT_POINTS=6, CALLER_LIMIT_WINDOW_MS=60000
pipeline.use(registry.get(CallerIp)).use(registry.get(RateLimit));
${CALLER('BikeController, BulkController', '{ CALLER_LIMIT_POINTS: 6, CALLER_LIMIT_WINDOW_MS: 60_000 }')}
const shop = newCaller('203.0.113.9'); // hide

const stock = await shop.post(BULK_PATH, {
  body: {
    a: { method: 'GET', path: '/bikes/stock' },
    b: { method: 'GET', path: '/bikes/stock' },
    c: { method: 'GET', path: '/bikes/stock' },
  },
});
const entries = stock.body as BulkResponseBody;
out('stock.status', stock.status); // the bulk call itself went through
out('entries.c.status', entries.c.status); // refused alone
out('retryAfter', entries.c.headers['Retry-After']);

const models = await shop.post(BULK_PATH, { body: { d: { method: 'GET', path: '/bikes/models' }, e: { method: 'GET', path: '/bikes/models' } } });
out('e', (models.body as BulkResponseBody).e.status); // the seventh call of the minute

const third = await shop.post(BULK_PATH, { body: { f: { method: 'GET', path: '/bikes/models' } } });
out('third.status', third.status);
await app.stop(); // hide`,
      },
    ],
    nest: 'No bulk route of its own; a batch endpoint written by hand calls the services directly, so `ThrottlerGuard` sees one request and the limits of the routes it stands for are never counted.',
  },
  {
    id: 'idempotency',
    principles: ['retry-backoff'],
    label: '@Idempotent: a retried request runs once',
    summary:
      'A client that sent a `POST` and lost the answer can not tell whether it ran, so it sends it again. `@Idempotent()` of `@leyyo/caller-idempotency` on a route (or a controller) makes that retry safe: the client puts a key of its own in the `Idempotency-Key` header (IETF draft), the same key on every retry of one request, a new one for the next. The first call with a key runs, and its answer is kept: the status the handler set, the headers of `CALLER_IDEMPOTENCY_KEPT_HEADERS` (`Location`, `ETag`, `Content-Disposition` and a few more, never `Set-Cookie`, so a session is not handed out twice) and the body. A repeat with the same body and route parameters does not run the handler; it gets that answer again, with `Idempotent-Replayed: true`, the key as it came, and `Cache-Status: leyyo-idempotency; hit` (RFC 9211). A 4xx is kept the same way, so a refused request stays refused (its text in the language of the repeat), while a 5xx frees the key, so the retry runs again. The same key with another body or other route parameters is 422 `IdempotencyKeyReusedError`: a key stands for one request, and an app that reuses one has a bug the server should not hide. Without a key the route runs as usual; `@Idempotent({ required: true })` refuses it with 400 `IdempotencyKeyMissingError`, and a key that is empty, longer than 255 characters or not printable ASCII is 400 `IdempotencyKeyInvalidError`. The key is read from the header only, quoted as the draft writes it (`"6f1c…"`) or bare. The application attaches where the answers are kept, `idempotency.use(store)`, and a lock store, `locks.use(...)` (below). Why the client makes the key: only the client knows that two sends are one intent; the server sees two equal bodies either way, and two riders may well rent the same bike model one after the other. It is not the idempotency key a payment driver sends to its provider: that one keeps the provider from charging twice, this one keeps your route from running twice.',
    examples: [
      {
        id: 'sessions-idempotency',
        title: 'A rental the app sent twice',
        intro:
          'A rider at the Moda station tapped “Start ride”, and the answer was lost as the tram went into the tunnel. The app sends the same request again with the same key, as it should. The rental must not start twice: the retry gets the first rental back, and the handler does not run again. `riderApp` stands for the rider’s app (hidden); the stores of the example are in memory.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/rental.controller.ts
import { Field, Input, Output, type HandlerContext } from '@leyyo/core';
import { Post } from '@leyyo/common-http';
import { Controller, HTTP_RESPONSE, HttpServerHost } from '@leyyo/server';
import { idempotency, Idempotent } from '@leyyo/caller-idempotency';
import { memoryIdempotencyStore } from '@leyyo/caller-testing'; // hide
import { locks } from '@leyyo/lock'; // hide
import { memoryLockStore } from '@leyyo/lock-testing'; // hide
import { testKit } from '@leyyo/test'; // hide
import { Public } from '@leyyo/security';

class StartRental {
  @Field('leyyo.core.PlainText') bikeId!: string;
}
class RentalDto {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') bikeId!: string;
}

let rentals = 0; // hide
@Controller({ path: '/rentals' })
@Public()
class RentalController {
  @Post()
  @Idempotent({ required: true }) // the app always sends a key
  @Input(StartRental)
  @Output(RentalDto)
  start(input: StartRental, ctx: HandlerContext): RentalDto {
    const id = 'r-' + String(4100 + ++rentals); // unlocks the bike and saves the rental
    ctx.get(HTTP_RESPONSE).setHeader('Location', '/rentals/' + id);
    return { id, bikeId: input.bikeId };
  }
}

// src/main.ts: idempotency.use(recordsIdempotencyStore({ store: 'main' })); locks.use(recordsLockStore({ store: 'main' }));
${CALLER('RentalController', '{}', 'idempotency.use(memoryIdempotencyStore()); locks.use(memoryLockStore());')}
const riderApp = newCaller(); // hide

const ride = { headers: { 'Idempotency-Key': '6f1c2e0a-9b7d-4c1e-8a52-3f0d9e7b1c44' }, body: { bikeId: 'b-17' } };
const lost = await riderApp.post('/rentals', ride); // the answer never reached the phone
out('first.body', lost.body);

const retry = await riderApp.post('/rentals', ride); // the same key: the same request
out('retry.status', retry.status);
out('retry.headers', { Location: retry.headers['Location'], 'Idempotent-Replayed': retry.headers['Idempotent-Replayed'], 'Cache-Status': retry.headers['Cache-Status'] });
out('retry.body', retry.body);
await app.stop(); // hide`,
      },
      {
        id: 'sessions-idempotency-reused',
        title: 'A key the app kept for another bike',
        intro:
          'A bug in a new app release kept the key of the last attempt when the rider switched to another bike. The server refuses it instead of answering the old rental for the new bike, and the app team finds the bug in their first test ride.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/rental.controller.ts
import { Field, Input, Output } from '@leyyo/core';
import { Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { idempotency, Idempotent } from '@leyyo/caller-idempotency'; // hide
import { memoryIdempotencyStore } from '@leyyo/caller-testing'; // hide
import { locks } from '@leyyo/lock'; // hide
import { memoryLockStore } from '@leyyo/lock-testing'; // hide
import { testKit } from '@leyyo/test'; // hide
import { Public } from '@leyyo/security';

class StartRental {
  @Field('leyyo.core.PlainText') bikeId!: string;
}
class RentalDto {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') bikeId!: string;
}

@Controller({ path: '/rentals' })
@Public()
class RentalController {
  @Post()
  @Idempotent({ required: true })
  @Input(StartRental)
  @Output(RentalDto)
  start(input: StartRental): RentalDto {
    return { id: 'r-4101', bikeId: input.bikeId };
  }
}

${CALLER('RentalController', '{}', 'idempotency.use(memoryIdempotencyStore()); locks.use(memoryLockStore());')}
const riderApp = newCaller(); // hide
const key = { 'Idempotency-Key': '6f1c2e0a-9b7d-4c1e-8a52-3f0d9e7b1c44' };

await riderApp.post('/rentals', { headers: key, body: { bikeId: 'b-17' } });
const switched = await riderApp.post('/rentals', { headers: key, body: { bikeId: 'b-22' } }); // the old key, another bike
out('switched.status', switched.status);
out('error', (switched.body as { name: string }).name);
await app.stop(); // hide`,
      },
    ],
    nest: 'Nothing built in: an interceptor written by hand around a Redis `SET NX`, or a community package that keeps answers in a cache; neither tells a retry from another request with the same key.',
  },
  {
    id: 'idempotency-running',
    level: 'scale',
    principles: ['fail-fast', 'graceful-degradation'],
    label: 'A repeat while the first call still runs',
    summary:
      'A double tap, or a client whose timeout is shorter than the call, sends the repeat while the first call still runs, maybe on another pod. The running call holds its key with a lease of `@leyyo/lock` (`CALLER_IDEMPOTENCY_LEASE_MS`, 30 s, renewed every third of it while the handler runs), next to a `running` record in the store; a repeat that finds the lease held is 409 `IdempotencyKeyRunningError` with `Retry-After` (`CALLER_IDEMPOTENCY_RETRY_AFTER_SECONDS`, 1), on every pod at once, and once the first call answered, the next repeat gets its answer. A repeat with another body is 422 while the first runs too. A pod that dies while it runs does not lock the key for a day: its lease ends, and the next call with the key takes it over and runs. A handler that outlives a lease whose renewals failed loses the key to the next call, and its late answer is refused by the store’s revision check rather than written over the newer one (logged). An answer is kept `CALLER_IDEMPOTENCY_TTL_MS` (24 hours) by the store’s clock, or `@Idempotent({ ttlMs })` of the route; a repeat after that runs again. A key belongs to the tenant (`idempotency.useTenant(() => tenantContext.id)`), the caller (`caller.userId`, else `caller.clientId`, never the IP) and the route, so two riders who pick the same key never meet; a caller with no identity shares the keys of the route with every other one. The store keeps only a SHA-256 of that scope and the key, and of the body. Fields of the answer marked `@Pii` or `@Secret` are encrypted with `@leyyo/protect` before they are kept; without a loaded key ring such an answer is sent but not kept (`leyyo.caller.idempotency.no-protection` logged), so a repeat runs again. A stream is never kept. `CALLER_IDEMPOTENCY=off` turns it off: every call runs, nothing is kept. Why a lease and a record, not a record alone: a `running` record alone would stay after a pod died, and every retry would get 409 until it ended; the lease says who runs now and ends by itself, the record says what the answer was.',
    examples: [
      {
        id: 'sessions-idempotency-running',
        title: 'A double tap while the bike’s lock is still opening',
        intro:
          'Unlocking a bike goes over the lock’s cellular link and takes a few seconds. A rider tapped “Start ride” twice; the second tap arrived while the first was still waiting for the lock. It is told to try again in a second, and when the app does, it gets the rental the first tap started.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/rental.controller.ts
import { Field, Input, Output } from '@leyyo/core';
import { Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { idempotency, Idempotent } from '@leyyo/caller-idempotency'; // hide
import { memoryIdempotencyStore } from '@leyyo/caller-testing'; // hide
import { locks } from '@leyyo/lock'; // hide
import { memoryLockStore } from '@leyyo/lock-testing'; // hide
import { testKit } from '@leyyo/test'; // hide
import { Public } from '@leyyo/security';

class StartRental {
  @Field('leyyo.core.PlainText') bikeId!: string;
}
class RentalDto {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') bikeId!: string;
}

let lockOpened = () => {}; // hide
const bikeLocks = { open: (_bikeId: string) => new Promise<void>((resolve) => { lockOpened = resolve; }) }; // hide
@Controller({ path: '/rentals' })
@Public()
class RentalController {
  @Post()
  @Idempotent({ required: true })
  @Input(StartRental)
  @Output(RentalDto)
  async start(input: StartRental): Promise<RentalDto> {
    await bikeLocks.open(input.bikeId); // a few seconds over the lock's cellular link
    return { id: 'r-4101', bikeId: input.bikeId };
  }
}

${CALLER('RentalController', '{}', 'idempotency.use(memoryIdempotencyStore()); locks.use(memoryLockStore());')}
const riderApp = newCaller(); // hide
const ride = { headers: { 'Idempotency-Key': '9a3e5c71-2d48-4b0f-b6e1-7c2f8d4a9e10' }, body: { bikeId: 'b-17' } };

const firstTap = riderApp.post('/rentals', ride);
await new Promise((resolve) => setTimeout(resolve, 20)); // hide
const secondTap = await riderApp.post('/rentals', ride); // the lock is still opening
out('secondTap.status', secondTap.status);
out('retryAfter', secondTap.headers['Retry-After']); // seconds
out('error', (secondTap.body as { name: string }).name);

lockOpened(); // hide
await firstTap; // hide
const aSecondLater = await riderApp.post('/rentals', ride);
out('aSecondLater.replayed', aSecondLater.headers['Idempotent-Replayed']);
out('aSecondLater.body', aSecondLater.body);
await app.stop(); // hide`,
      },
    ],
    nest: 'A Redis `SET NX` with an expiry marks a request as seen; a retry while it runs, or after the pod died, gets whatever the hand-written interceptor decided, often the same 409 until the key expires.',
  },
  {
    id: 'idempotency-store',
    level: 'scale',
    principles: ['single-source'],
    label: 'Where the answers are kept',
    summary:
      'There is no default store: an idempotent route called before `idempotency.use(store)` is the developer error `leyyo.caller.idempotency.no-store`, and a second `use` is `leyyo.caller.idempotency.store-set`. In production the store is `recordsIdempotencyStore({ store })` of `@leyyo/caller-idempotency-records`: one collection, `caller.idempotency` (written `leyyo_caller_idempotency`, the prefix is `LEYYO_TABLE_PREFIX`), on the system records of `@leyyo/entity-records`, on the entity store the service already has (`main` when left out): PostgreSQL, MySQL, SQL Server, Oracle, MongoDB, Couchbase, Cosmos DB, Firestore or DynamoDB, with no driver of its own. Every write goes by revision and every time by the store’s clock (its offset kept `clockRefreshMs`, 10 s), so the pods agree on when an answer ends. `await store.ensure()` makes the collection in the schema step, never on every connect; `entityLoops.add(store)` removes the ended records every `expireEveryMs` (10 minutes) while the application runs, and on a platform cron each tick removes them once. An ended record reads as absent at once, removed or not; the removal only frees space. `memoryIdempotencyStore()` of `@leyyo/caller-testing` is for tests and scripts: each pod would keep its own keys and a restart loses them. How to choose: the records store on the entity store of the service, always; the memory store in tests. Why no Redis store: answers are data that must survive, and a Redis that runs without disk loses them at its next restart, when a retry would run a payment again. The packages are experimental (0.1): no stability promise yet.',
    examples: [
      {
        id: 'sessions-idempotency-store',
        title: 'Top-ups kept an hour in the database',
        intro:
          'Wallet top-ups keep their answers for an hour, not the default day: after an hour the app has long given up retrying, and a top-up with an old key is a new one. The answers live in the PostgreSQL the rentals already use; the memory entity store stands for it here, with a clock moved by hand (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/wallet/top-up.controller.ts
import { Field, Input, Output } from '@leyyo/core';
import { Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { entityLoops, EntityStoreHost } from '@leyyo/entity';
import { MemoryEntityStore } from '@leyyo/entity/testing'; // hide
import { idempotency, Idempotent } from '@leyyo/caller-idempotency';
import { recordsIdempotencyStore } from '@leyyo/caller-idempotency-records';
import { locks } from '@leyyo/lock'; // hide
import { fakeLockClock, memoryLockStore } from '@leyyo/lock-testing'; // hide
import { testKit } from '@leyyo/test'; // hide
import { Public } from '@leyyo/security';

class TopUp {
  @Field('leyyo.core.Integer') eur!: number;
}
class TopUpDto {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.Integer') eur!: number;
}

let topUps = 0; // hide
@Controller({ path: '/wallet' })
@Public()
class WalletController {
  @Post('/top-ups')
  @Idempotent({ ttlMs: 3_600_000 }) // an hour; CALLER_IDEMPOTENCY_TTL_MS (a day) elsewhere
  @Input(TopUp)
  @Output(TopUpDto)
  topUp(input: TopUp): TopUpDto {
    return { id: 't-' + String(++topUps), eur: input.eur }; // charges the card
  }
}

const postgresClock = fakeLockClock(Date.now()); // hide
// src/main.ts
const answers = recordsIdempotencyStore({ store: 'main', clockRefreshMs: 0 }); // the entity store the rentals use
idempotency.use(answers);
entityLoops.add(answers); // removes the ended answers every 10 minutes
${CALLER('WalletController, EntityStoreHost', '{}', 'MemoryEntityStore.create().clock(() => postgresClock.now()).attach(); locks.use(memoryLockStore());')}
await answers.ensure(); // in the schema step: the table leyyo_caller_idempotency
const riderApp = newCaller(); // hide
const topUp = { headers: { 'Idempotency-Key': 'c41d7e2b-5f90-4a8e-9b3c-1e6d2f7a8b05' }, body: { eur: 20 } };

await riderApp.post('/wallet/top-ups', topUp);
const retry = await riderApp.post('/wallet/top-ups', topUp);
out('retry.body', retry.body); // the same top-up

postgresClock.advance(3_600_000); // an hour later, by the database's clock
const later = await riderApp.post('/wallet/top-ups', topUp);
out('later.body', later.body); // a new top-up
await app.stop(); // hide`,
      },
    ],
    nest: 'A cache-manager store with a TTL keeps the answers, often in Redis only; a restart of Redis forgets which payments ran.',
  },
  {
    id: 'idempotency-own-store',
    level: 'extend',
    principles: ['solid-d'],
    label: 'A store of your own, and testing',
    summary:
      'A store the platform has none for implements `IdempotencyStore` of `@leyyo/caller-idempotency`: `name` for the logs, `open()` (once, before the first use), `now()` (the store’s clock in milliseconds), `get(key)` (the value and its revision, or `undefined`), `insert(key, value, ttlMs)` when there is none (the new revision, or `undefined` when a live record is there), `update(key, revision, value, ttlMs)` and `remove(key, revision)` only while the revision is the same. Keys are SHA-256 digests in hex, values plain JSON objects the store never reads into; every write is atomic for its key across pods (of many `insert`s one wins), and a record lives `ttlMs` from its last write by the store’s clock, an ended one absent for every method. The contract is that small so a store of records with a revision and an expiry can carry it; a store on a database the entity stores already reach needs none of it, `@leyyo/caller-idempotency-records` is a few calls on `@leyyo/entity-records`. `idempotencyStoreSuite(name, open, { ttlMs? })` under `@leyyo/caller-testing/suite` (it needs Vitest) is the suite every store passes; `open` gives `{ store, advance? }`, and without `advance` it waits real time, with records of 600 ms. For the tests of an application, `memoryIdempotencyStore({ clock?, maxRecords? })` of `@leyyo/caller-testing` keeps the keys in memory (10,000 at most, the oldest goes first), with `size`, `keys()` and `peek(key)` to look at what reached it, and `memoryLockStore()` of `@leyyo/lock-testing` holds the running calls; between tests `testResets.$testRun()` of `@leyyo/core` forgets the store, so each test attaches its own.',
    examples: [
      {
        id: 'sessions-idempotency-own-store',
        title: 'The store a platform team wrote, under the shared suite',
        intro:
          'The parent company keeps request records in a key-value service of its own, and its platform team wrote the store for it. The suite checks it the way every store is checked.',
        kind: 'code',
        code: `// test/kv-idempotency-store.test.ts
import { idempotencyStoreSuite } from '@leyyo/caller-testing/suite';
import { kvIdempotencyStore } from '../src/kv-idempotency-store.ts';

idempotencyStoreSuite('kv', async () => {
  const store = kvIdempotencyStore({ namespace: 'test-' + crypto.randomUUID() }); // an empty store per test
  await store.open();
  return { store }; // no advance: the suite waits real time
});`,
      },
    ],
    nest: 'An interceptor written by hand decides its own storage, and nothing checks it the way the next one is checked.',
  },
];
