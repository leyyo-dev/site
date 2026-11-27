/**
 * The cookies, sessions and limits page (`/cookies-sessions-limits/`): the middleware of
 * leyyo/caller-mono that work on the call rather than read who calls: cookies (`@CallerCookie`),
 * sessions (`@CallerSession`), CSRF tokens (`@CallerCsrf`) and rate limits (`@RateLimit`). Each
 * example's code is shown as it is written here and run as it is by
 * `npm run examples:generate sessions` (`commands/examples.cjs`); its outputs go into
 * `sessions.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

/**
 * The hidden harness of the examples: the test application and `newCaller`, a browser (or a
 * client) that keeps the cookies it is given, newest wins, and sends them back. `caller.jar` is
 * its cookie store; `ip` is the address it calls from.
 */
const CALLER = (classes: string, config = '{}') => `// hide-start
const app = await testKit.app({ classes: [${classes}, HttpServerHost], config: ${config} });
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
      'A browser sends cookies with every call to the site, also one another site made it send. `@CallerCsrf` refuses a call that changes something unless it carries, in `Csrf-Token` (or the `_csrf` field of a form), the token of its signed `csrf` cookie: another site can make the browser send the cookie but can not read it to write the header. A page gets its token from `csrfGuard.token(ctx)`; with a session the token is bound to it, and `regenerate()` and `destroy()` renew it on their own (they need the cookie secrets for it); `renew` by hand is only for a session id that moves another way, a JWT sign-in. The cookie is `__Host-csrf`. A token of another page, or a token without its cookie, is refused the same way (403, `leyyo.caller.CsrfTokenError`). `GET`, `HEAD` and `OPTIONS` are never checked, and calls of other services (no browser, no cookie) need no CSRF protection. Why `__Host-csrf`: a cookie of that name has no `Domain`, so a sibling subdomain cannot plant one. A form may send the token in `_csrf`, because a plain HTML form cannot send a header.',
    examples: [
      {
        id: 'sessions-csrf',
        title: 'An order the page sent, and one a forum post sent',
        intro:
          'A security researcher showed Velo a forum post with a hidden form that made a signed-in rider’s browser order a bike: the browser sent the cookies along, as browsers do. With `@CallerCsrf` the order also needs a token the page asked for, which another site can’t read. `browser` keeps its cookies (hidden).',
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
      '`@RateLimit` lets each caller make `points` calls in a window, counted by IP (with `@CallerIp`), user, client, session or a function of the call. Every answer carries `RateLimit-Limit`, `RateLimit-Remaining` and `RateLimit-Reset`; the call over the limit gets 429 with `Retry-After`. A route’s own options count in a bucket of its own; on the pipeline (`pipeline.use(registry.get(RateLimit))`, before the routes are mounted) it counts every call, each entry of a bulk request as a call of its own. Counters are in memory, or in Redis so every instance counts together, and the instance takes over while Redis is down or does not answer within `CALLER_LIMIT_REDIS_TIMEOUT_MS` (1 s). A caller that can not be told apart is counted by its IP (`CALLER_LIMIT_ANONYMOUS=by-ip`), never silently with everyone else.',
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
out('remaining', first.headers['RateLimit-Remaining']);
await guesser.post('/sign-in');
await guesser.post('/sign-in');

const fourth = await guesser.post('/sign-in');
out('fourth.status', fourth.status);
out('retryAfter', fourth.headers['Retry-After']); // seconds
out('error', (fourth.body as { name: string }).name);

const other = await neighbour.post('/sign-in');
out('remaining', other.headers['RateLimit-Remaining']);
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
];
