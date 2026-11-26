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

export const SESSIONS_SECTIONS: readonly PiiSink[] = [
  {
    id: 'cookie',
    principles: ['secure-by-default'],
    label: '@CallerCookie: cookies read, signed and set safely',
    summary:
      '`@CallerCookie` reads the `Cookie` header: `plain` holds every cookie, `signed` the ones whose signature a secret of `CALLER_COOKIE_SECRETS` verifies (newest first, so a secret rotates without logging anyone out). `cookieJar.set` writes a cookie with the safe defaults, `Secure`, `HttpOnly`, `SameSite=Lax`, `Path=/`, filling only what the cookie does not say itself; `setSigned` signs it, or encrypts it with the key ring of `@leyyo/protect` when that is set up. A signed cookie someone changed is simply not in `signed`. What the middleware read stays in the call as `HTTP_COOKIES` (`ctx.get(HTTP_COOKIES)`, the same as `cookieJar.read(ctx)`); `cookieJar.clear(ctx, name)` deletes a cookie in the browser (an empty value with `Max-Age=0`), and `cookieJar.defaults` are the attributes a cookie gets. The defaults come from `CALLER_COOKIE_*`: `CALLER_COOKIE_SAME_SITE` takes one of `CookieSameSiteItems` (`lax`, `strict`, `none`); a cookie with `SameSite=None` always gets `Secure`, from the defaults or from a call, even one that passed `secure: false`, since browsers drop it otherwise, `CALLER_COOKIE_IS_SECURE=false` is only for a developer machine on plain HTTP, `CALLER_COOKIE_PATH` and `CALLER_COOKIE_DOMAIN` fill those two; with `CALLER_COOKIE=off` a cookie set through `cookieJar` still gets the safe defaults, never weaker ones.',
    examples: [
      {
        id: 'sessions-cookie',
        title: 'A theme and a cart, and a cart someone edited',
        intro:
          'The first call sets the cookies; the next ones send them back as a browser would, the last one changed by hand.',
        kind: 'run',
        logs: false,
        code: `import { NoInput, type HandlerContext } from '@leyyo/core';
import { Get, Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { CallerCookie, cookieJar } from '@leyyo/caller-cookie';
import { testKit } from '@leyyo/test';
import { Public } from '@leyyo/security';

const seen: unknown[] = [];

@Controller({ path: '/prefs' })
@Public()
@CallerCookie()
class PrefsController {
  @Post()
  @NoInput()
  save(_input: undefined, ctx: HandlerContext): void {
    cookieJar.set(ctx, 'theme', 'dark', { maxAge: 86_400 });
    cookieJar.setSigned(ctx, 'cart', 'b-17');
  }
  @Get()
  @NoInput()
  read(_input: undefined, ctx: HandlerContext): void {
    seen.push(cookieJar.read(ctx));
  }
}

const app = await testKit.app({
  classes: [PrefsController, HttpServerHost],
  config: { CALLER_COOKIE_SECRETS: 'k2-2026-11; k1-2026-05' },
});
const saved = await app.inject({ method: 'POST', path: '/prefs' });
const setCookie = saved.headers['Set-Cookie'] as readonly string[];
out('Set-Cookie', setCookie);

const pairs = setCookie.map((c) => c.split(';')[0]);
await app.inject({ method: 'GET', path: '/prefs', headers: { cookie: pairs.join('; ') } });
out('sent back', seen.at(-1));
const edited = pairs.map((p) => p.replace('b-17', 'b-99'));
await app.inject({ method: 'GET', path: '/prefs', headers: { cookie: edited.join('; ') } });
out('the cart edited by hand', seen.at(-1));
await app.stop();`,
      },
      {
        id: 'sessions-cookie-defaults',
        title: 'Withdrawing a consent, with SameSite=Strict',
        intro:
          'A developer machine on plain HTTP: `Secure` is off and every cookie is `SameSite=Strict` unless it says otherwise.',
        kind: 'run',
        logs: false,
        code: `import { NoInput, type HandlerContext } from '@leyyo/core';
import { Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { CallerCookie, cookieJar, CookieSameSiteItems, HTTP_COOKIES } from '@leyyo/caller-cookie';
import { testKit } from '@leyyo/test';
import { Public } from '@leyyo/security';

const seen: unknown[] = [];

@Controller({ path: '/consent' })
@Public()
@CallerCookie()
class ConsentController {
  @Post('/withdraw')
  @NoInput()
  withdraw(_input: undefined, ctx: HandlerContext): void {
    seen.push(ctx.get(HTTP_COOKIES).plain);
    cookieJar.clear(ctx, 'consent');
    cookieJar.set(ctx, 'consent-withdrawn', 'yes', { maxAge: 31_536_000 });
  }
}

const app = await testKit.app({
  classes: [ConsentController, HttpServerHost],
  config: { CALLER_COOKIE_SAME_SITE: 'strict', CALLER_COOKIE_IS_SECURE: false },
});
const answer = await app.inject({
  method: 'POST',
  path: '/consent/withdraw',
  headers: { cookie: 'consent=analytics; theme=dark' },
});
out('HTTP_COOKIES of the call', seen.at(-1));
out('Set-Cookie', answer.headers['Set-Cookie']);
out('cookieJar.defaults', cookieJar.defaults);
out('CookieSameSiteItems', CookieSameSiteItems);
await app.stop();`,
      },
    ],
    nest: '`cookie-parser` with a secret gives `req.cookies` and `req.signedCookies`; `res.cookie(...)` takes its flags on every call, with no defaults of the application, and one secret at a time unless you pass a list yourself.',
  },
  {
    id: 'session',
    label: '@CallerSession: a session per browser',
    summary:
      '`@CallerSession` keeps values per browser: the id travels in the `sid` cookie (signed with the cookie secrets), the values in a store, the memory one by default or a document collection that every instance shares. A session is written only when it changed, and a call that keeps nothing gets no cookie. `regenerate()` gives a new id after a sign-in, `destroy()` forgets it, and an ended or destroyed session is never made again by a late call. A session ends `CALLER_SESSION_TTL_MS` after its last write and never later than `CALLER_SESSION_MAX_LIFETIME_MS` (7 days) after it was made, also across `regenerate()`. A save that fails after the handler is logged, and the call keeps its answer.',
    examples: [
      {
        id: 'sessions-session',
        title: 'A cart across four calls, and a sign-out',
        intro: 'Each call sends the cookie the one before it got, as a browser does.',
        kind: 'run',
        logs: false,
        code: `import { NoInput, type HandlerContext } from '@leyyo/core';
import { Get, Post } from '@leyyo/common-http';
import { Controller, HTTP_REQUEST, HttpServerHost } from '@leyyo/server';
import { CallerSession, sessions } from '@leyyo/caller-session';
import { testKit } from '@leyyo/test';
import { Public } from '@leyyo/security';

const seen: unknown[] = [];

@Controller({ path: '/cart' })
@Public()
@CallerSession()
class CartController {
  @Get()
  @NoInput()
  read(_input: undefined, ctx: HandlerContext): void {
    seen.push(sessions.of(ctx).get('cart') ?? []);
  }
  @Post('/:bikeId')
  @NoInput()
  add(_input: undefined, ctx: HandlerContext): void {
    const session = sessions.of(ctx);
    const bikeId = ctx.get(HTTP_REQUEST).params['bikeId'];
    session.set('cart', [...((session.get('cart') as string[] | undefined) ?? []), bikeId]);
  }
  @Post('/sign-out')
  @NoInput()
  signOut(_input: undefined, ctx: HandlerContext): void {
    sessions.of(ctx).destroy();
  }
}

const app = await testKit.app({
  classes: [CartController, HttpServerHost],
  config: { CALLER_COOKIE_SECRETS: 'k2-2026-11' },
});
const cookieOf = (headers: Record<string, unknown>) =>
  ((headers['Set-Cookie'] as readonly string[] | undefined) ?? []).map((c) => c.split(';')[0]);

const first = await app.inject({ method: 'GET', path: '/cart' });
out('a look, nothing kept', { cart: seen.at(-1), setCookie: cookieOf(first.headers) });

const added = await app.inject({ method: 'POST', path: '/cart/b-17' });
const sid = cookieOf(added.headers)[0] ?? '';
await app.inject({ method: 'POST', path: '/cart/b-18', headers: { cookie: sid } });
await app.inject({ method: 'GET', path: '/cart', headers: { cookie: sid } });
out('two bikes added', { cookie: sid.split('=')[0], cart: seen.at(-1) });

const signedOut = await app.inject({ method: 'POST', path: '/cart/sign-out', headers: { cookie: sid } });
await app.inject({ method: 'GET', path: '/cart', headers: { cookie: sid } });
out('after the sign-out', { setCookie: cookieOf(signedOut.headers), oldCookieGives: seen.at(-1) });
await app.stop();`,
      },
    ],
    nest: '`express-session` with a store package of your choice (connect-redis, connect-mongo); a session is saved on every call unless `resave: false`, and `saveUninitialized: false` keeps empty ones out.',
  },
  {
    id: 'store',
    level: 'expert',
    label: 'Where sessions are kept',
    summary:
      "By default sessions are kept in the memory of the process (`sessionStores.memory()`): fine for tests and one instance on a developer machine, warned about once anywhere else, since the instances do not share them and a restart loses them. It keeps at most `CALLER_SESSION_MAX_RECORDS` (100,000); when full, the session written longest ago (the one that ends first) is evicted, counted in `evicted` and warned about at most once a minute. In production give `sessions.useStore(sessionStores.document(documents.get().collection('sessions')))`: a document collection of `@leyyo/document` that every instance shares, written to the database, never to a cache only; its sweep deletes ended sessions every `CALLER_SESSION_SWEEP_INTERVAL_MS` through the collection’s `find`, and without `find` an ended session is deleted when it is met. A store of your own implements `SessionStore`: `get`, `set`, `update` (writes only while the store still has the session, so one another call destroyed is never made again), `destroy` and an optional `sweep`. The session of a call is `HTTP_SESSION` in its handler context, which `sessions.of(ctx)` reads.",
    examples: [
      {
        id: 'sessions-store',
        title: 'A memory store of two sessions, and three browsers',
        intro:
          'Each browser puts a bike in its cart; when the third comes, the first browser’s session is pushed out.',
        kind: 'run',
        logs: false,
        code: `import { NoInput, type HandlerContext } from '@leyyo/core';
import { Get, Post } from '@leyyo/common-http';
import { Controller, HTTP_REQUEST, HttpServerHost } from '@leyyo/server';
import { CallerSession, HTTP_SESSION, sessions, sessionStores } from '@leyyo/caller-session';
import { testKit } from '@leyyo/test';
import { Public } from '@leyyo/security';

const seen: unknown[] = [];

@Controller({ path: '/cart' })
@Public()
@CallerSession()
class CartController {
  @Get()
  @NoInput()
  read(_input: undefined, ctx: HandlerContext): void {
    seen.push(ctx.get(HTTP_SESSION).values);
  }
  @Post('/:bikeId')
  @NoInput()
  add(_input: undefined, ctx: HandlerContext): void {
    sessions.of(ctx).set('cart', [ctx.get(HTTP_REQUEST).params['bikeId']]);
  }
}

const store = sessionStores.memory({ maxRecords: 2 });
sessions.useStore(store);
const app = await testKit.app({
  classes: [CartController, HttpServerHost],
  config: { CALLER_COOKIE_SECRETS: 'k2-2026-11' },
});
const cookies: string[] = [];
for (const bikeId of ['b-17', 'b-18', 'b-19']) {
  const answer = await app.inject({ method: 'POST', path: \`/cart/\${bikeId}\` });
  const setCookie = (answer.headers['Set-Cookie'] as readonly string[] | undefined) ?? [];
  cookies.push(setCookie.map((c) => c.split(';')[0]).join('; '));
}
out('the store', { size: store.size, evicted: store.evicted });
const carts: Record<string, unknown> = {};
for (const [index, cookie] of cookies.entries()) {
  await app.inject({ method: 'GET', path: '/cart', headers: { cookie } });
  carts[\`browser \${index + 1}\`] = seen.at(-1);
}
out('what each browser finds', carts);
await app.stop();`,
      },
    ],
    nest: '`express-session` takes a store of a package of your choice (connect-redis, connect-mongo); its default MemoryStore leaks and is not meant for production, and nothing bounds it.',
  },
  {
    id: 'csrf',
    principles: ['defense-in-depth'],
    label: '@CallerCsrf: calls a page really made',
    summary:
      'A browser sends cookies with every call to the site, also one another site made it send. `@CallerCsrf` refuses a call that changes something unless it carries, in `Csrf-Token` (or the `_csrf` field of a form), the token of its signed `csrf` cookie: another site can make the browser send the cookie but can not read it to write the header. A page gets its token from `csrfGuard.token(ctx)`; with a session the token is bound to it, and `regenerate()` and `destroy()` renew it on their own (they need the cookie secrets for it); `renew` by hand is only for a session id that moves another way, a JWT sign-in. `GET`, `HEAD` and `OPTIONS` are never checked, and calls of other services (no browser, no cookie) need no CSRF protection.',
    examples: [
      {
        id: 'sessions-csrf',
        title: 'An order from the page, and three that are not',
        intro: 'The page asks for a token first; each line is a `POST` with what it carries.',
        kind: 'run',
        logs: false,
        code: `import { NoInput, type HandlerContext } from '@leyyo/core';
import { Get, Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { CallerCsrf, csrfGuard } from '@leyyo/caller-csrf';
import { testKit } from '@leyyo/test';
import { Public } from '@leyyo/security';

const tokens: string[] = [];

@Controller({ path: '/orders' })
@Public()
@CallerCsrf()
class OrdersController {
  @Get('/csrf')
  @NoInput()
  token(_input: undefined, ctx: HandlerContext): void {
    tokens.push(csrfGuard.token(ctx));
  }
  @Post()
  create(): void {}
}

const app = await testKit.app({
  classes: [OrdersController, HttpServerHost],
  config: { CALLER_COOKIE_SECRETS: 'k2-2026-11' },
});
const cookieOf = (headers: Record<string, unknown>) =>
  ((headers['Set-Cookie'] as readonly string[] | undefined) ?? []).map((c) => c.split(';')[0]).join('; ');

const page = await app.inject({ method: 'GET', path: '/orders/csrf' });
const cookie = cookieOf(page.headers);
const token = tokens.at(-1) ?? '';
const other = await app.inject({ method: 'GET', path: '/orders/csrf' });
const otherToken = tokens.at(-1) ?? '';

const posts: Record<string, Record<string, string>> = {
  'the page: cookie and token': { cookie, 'csrf-token': token },
  'another site: the cookie only': { cookie },
  'a token of another page': { cookie, 'csrf-token': otherToken },
  'a token without its cookie': { 'csrf-token': token },
};
const result: Record<string, unknown> = { 'the cookie': cookie.split('=')[0] };
for (const [label, headers] of Object.entries(posts)) {
  const answer = await app.inject({ method: 'POST', path: '/orders', headers });
  result[label] =
    answer.status < 400 ? answer.status : \`\${answer.status} \${(answer.body as { name: string }).name}\`;
}
out('the answers', result);
void other;
await app.stop();`,
      },
    ],
    nest: 'Nothing built in; the Nest docs point to `csrf-csrf` or `csrf-sync`, set up as an Express middleware.',
  },
  {
    id: 'csrf-session',
    level: 'expert',
    principles: ['defense-in-depth'],
    label: 'A CSRF token bound to the session',
    summary:
      'With a session the CSRF token is bound to it, so a token taken from another session does not pass. `@CallerSession` is an interceptor and loads the session only after the checks, so `@CallerSessionId` (an enricher) writes the id of the session cookie into `caller.sessionId` first, for `@CallerCsrf` to check against. A sign-in calls `regenerate()` against session fixation; the CSRF token is renewed for the new id on its own, and the token the page had before no longer passes. The packages never import each other: `@leyyo/caller-session` tells `sessionChanges` of `@leyyo/caller`, which `@leyyo/caller-csrf` listens to. The new token is in `csrfContext.token`, for the answer or the page: it is marked `render`, so a template of `@leyyo/template` writes it with `{{#context}}leyyo.caller.Csrf.token{{/context}}`. Only a session id that moves another way (a JWT sign-in, `@leyyo/security-jwt`) needs `csrfGuard.renew(ctx)` by hand.',
    examples: [
      {
        id: 'sessions-csrf-session',
        title: 'A sign-in, then two orders',
        intro:
          'The browser keeps every cookie it is given, newest wins; the page keeps the last token it was handed.',
        kind: 'run',
        logs: false,
        code: `import { NoInput, type HandlerContext } from '@leyyo/core';
import { Get, Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { caller } from '@leyyo/caller';
import { CallerCsrf, csrfContext, csrfGuard } from '@leyyo/caller-csrf';
import { CallerSession, CallerSessionId, sessions } from '@leyyo/caller-session';
import { testKit } from '@leyyo/test';
import { Public } from '@leyyo/security';

const tokens: string[] = [];

@Controller({ path: '/account' })
@Public()
@CallerSessionId()
@CallerSession()
@CallerCsrf()
class AccountController {
  @Get('/csrf')
  @NoInput()
  token(_input: undefined, ctx: HandlerContext): void {
    tokens.push(csrfGuard.token(ctx));
  }
  @Post('/sign-in')
  @NoInput()
  signIn(_input: undefined, ctx: HandlerContext): void {
    const session = sessions.of(ctx);
    session.set('userId', 'u-7');
    session.regenerate();
    tokens.push(csrfContext.token ?? '');
  }
  @Post('/orders')
  @NoInput()
  order(): void {
    tokens.push(caller.sessionId === undefined ? 'no session' : 'a session');
  }
}

const app = await testKit.app({
  classes: [AccountController, HttpServerHost],
  config: { CALLER_COOKIE_SECRETS: 'k2-2026-11' },
});
const jar = new Map<string, string>();
const keep = (headers: Record<string, unknown>) => {
  for (const c of (headers['Set-Cookie'] as readonly string[] | undefined) ?? []) {
    const [pair = ''] = c.split(';');
    jar.set(pair.split('=')[0] ?? '', pair);
  }
};
const cookie = () => [...jar.values()].join('; ');

keep((await app.inject({ method: 'GET', path: '/account/csrf' })).headers);
const before = tokens.at(-1) ?? '';
const signIn = await app.inject({
  method: 'POST',
  path: '/account/sign-in',
  headers: { cookie: cookie(), 'csrf-token': before },
});
keep(signIn.headers);
const after = tokens.at(-1) ?? '';
out('the sign-in', {
  status: signIn.status,
  cookies: [...jar.keys()],
  'a new token': after !== before,
});

const result: Record<string, unknown> = {};
for (const [label, token] of Object.entries({ 'the new token': after, 'the token from before': before })) {
  const answer = await app.inject({
    method: 'POST',
    path: '/account/orders',
    headers: { cookie: cookie(), 'csrf-token': token },
  });
  result[label] =
    answer.status < 400 ? \`\${answer.status}, \${tokens.at(-1)}\` : \`\${answer.status} \${(answer.body as { name: string }).name}\`;
}
out('the orders', result);
await app.stop();`,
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
        title: 'Three sign-ins a minute',
        intro: 'Four tries from one address, then one from another.',
        kind: 'run',
        logs: false,
        code: `import { Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { CallerIp } from '@leyyo/caller-ip';
import { RateLimit } from '@leyyo/caller-limit';
import { testKit } from '@leyyo/test';
import { Public } from '@leyyo/security';

@Controller({ path: '/sign-in' })
@Public()
@CallerIp()
class SignInController {
  @Post()
  @RateLimit({ points: 3, windowMs: 60_000, by: 'ip' })
  signIn(): void {}
}

const app = await testKit.app({ classes: [SignInController, HttpServerHost] });
const tries: unknown[] = [];
for (const ip of ['203.0.113.9', '203.0.113.9', '203.0.113.9', '203.0.113.9', '198.51.100.4']) {
  const answer = await app.inject({ method: 'POST', path: '/sign-in', ip });
  tries.push({
    ip,
    status: answer.status,
    remaining: answer.headers['RateLimit-Remaining'],
    retryAfter: answer.headers['Retry-After'],
    error: (answer.body as { name?: string } | undefined)?.name,
  });
}
out('five tries', tries);
await app.stop();`,
      },
    ],
    nest: '`@nestjs/throttler`: `ThrottlerGuard` with `@Throttle({ default: { limit, ttl } })`, counted by IP unless you override `getTracker`, in memory unless a storage package is added.',
  },
  {
    id: 'limit-callers',
    level: 'expert',
    label: 'Who counts as one caller',
    summary:
      '`by` names who one caller is: a field of `caller`, one of `RateLimitFieldItems` (`ip`, `user`, `client`, `session`; `CALLER_LIMIT_BY`, `ip` by default), or a function of the call that answers a key. A call whose key is not known (no user on a public route, no `@CallerIp` before the limit) follows `anonymous`, one of `RateLimitAnonymousItems` (`CALLER_LIMIT_ANONYMOUS`): `by-ip` (the default) counts it by its address, kept apart from user ids of the same text, and lets it through when the address is unknown too; `skip` lets it through; `shared` counts all of them in one counter, so one client can use up the limit of all of them. Every call let through is counted in `rateLimiter.skipped` and warned about once a minute. Routes with the same `bucket` share their counter. `rateLimiter.useRedis({ client })` keeps the counters in Redis (ioredis, or node-redis with `isNodeRedis: true`) so every instance counts together; `rateLimiter.consume(ctx, options)` counts by hand, e.g. only the sign-ins that failed. With `delayAfter` and `delayMs` the calls over a mark are slowed (at most `CALLER_LIMIT_MAX_DELAY_MS`) before they are refused.',
    examples: [
      {
        id: 'sessions-limit-callers',
        title: 'Three routes, three ways to tell callers apart',
        intro:
          'No one is signed in: `/export` counts by user and falls back to the address, `/search` skips who it can not tell apart, `/partner` counts by a header of its own. Two calls are allowed on each.',
        kind: 'run',
        logs: false,
        code: `import { type HandlerContext } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HTTP_REQUEST, HttpServerHost } from '@leyyo/server';
import { CallerIp } from '@leyyo/caller-ip';
import { RateLimit, RateLimitAnonymousItems, RateLimitFieldItems, rateLimiter } from '@leyyo/caller-limit';
import { testKit } from '@leyyo/test';
import { Public } from '@leyyo/security';

const partnerOf = (ctx: HandlerContext) => ctx.get(HTTP_REQUEST).headers['partner'];

@Controller({ path: '/' })
@Public()
@CallerIp()
class ReportsController {
  @Get('/export')
  @RateLimit({ points: 2, by: 'user' })
  export(): void {}
  @Get('/search')
  @RateLimit({ points: 2, by: 'user', anonymous: 'skip' })
  search(): void {}
  @Get('/partner')
  @RateLimit({ points: 2, by: partnerOf })
  partner(): void {}
}

const app = await testKit.app({ classes: [ReportsController, HttpServerHost] });
const statuses = async (path: string, headers: Record<string, string> = {}) => {
  const list: number[] = [];
  for (let n = 0; n < 3; n++) {
    list.push((await app.inject({ method: 'GET', path, ip: '203.0.113.9', headers })).status);
  }
  return list.join(', ');
};
out('three calls each', {
  '/export, by user, then by IP': await statuses('/export'),
  '/search, by user, else skipped': await statuses('/search'),
  '/partner, Partner: acme': await statuses('/partner', { partner: 'acme' }),
  '/partner, Partner: bikely': await statuses('/partner', { partner: 'bikely' }),
});
out('rateLimiter.skipped', rateLimiter.skipped);
out('the lists', { RateLimitFieldItems, RateLimitAnonymousItems });
await app.stop();`,
      },
    ],
    nest: 'ThrottlerGuard counts by IP; another key is an override of `getTracker`, a request without one is counted under whatever it returns, and the Redis storage is a package of its own (`@nest-lab/throttler-storage-redis`).',
  },
  {
    id: 'limit-bulk',
    level: 'expert',
    label: 'Limits and bulk requests',
    summary:
      'A bulk request of `@leyyo/app-bulk` (`POST /bulk`, several calls in one request) never gets around a limit. Each entry runs as a call of its own, so it counts in the limit of the route it names and in the app-wide limit; the bulk call itself counts once in the app-wide limit, as the call it is. An entry over its route’s limit is refused alone, a 429 among the results with its `Retry-After`, while the bulk answer stays 200 and the other entries go on. The app-wide limiter must be in the pipeline before the routes are mounted: the handlers, the bulk route’s among them, are compiled at the mount, so a `pipeline.use(registry.get(RateLimit))` after it counts nothing; with the test kit, call it before the app is made, as here. Once the app-wide limit of a caller is used up, the bulk call itself is refused with 429 and none of its entries runs.',
    examples: [
      {
        id: 'sessions-limit-bulk',
        title: 'Three entries of a route that allows two',
        intro:
          '`/stock` allows two calls a minute per address, the app six to every address. The first bulk request asks `/stock` three times: four calls of the app-wide limit, the bulk call and its entries. The second asks a route without a limit of its own twice and meets the app-wide one with its second entry; the third bulk request is refused as a whole.',
        kind: 'run',
        logs: false,
        code: `import { pipeline, registry } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { CallerIp } from '@leyyo/caller-ip';
import { RateLimit } from '@leyyo/caller-limit';
import { BULK_PATH, BulkController } from '@leyyo/app-bulk';
import type { BulkRequestBody, BulkResponseBody } from '@leyyo/app-types';
import { testKit } from '@leyyo/test';
import { Public } from '@leyyo/security';

@Controller({ path: '/bikes' })
@Public()
class BikeController {
  @Get('/stock')
  @RateLimit({ points: 2, windowMs: 60_000, by: 'ip' })
  stock(): void {}
  @Get('/models')
  models(): void {}
}

// Before the app is made: the handlers are compiled when the routes are mounted.
pipeline.use(registry.get(CallerIp)).use(registry.get(RateLimit));
const app = await testKit.app({
  classes: [BikeController, BulkController, HttpServerHost],
  config: { CALLER_LIMIT_POINTS: 6, CALLER_LIMIT_WINDOW_MS: 60_000 },
});
const bulk = async (body: BulkRequestBody) => {
  const answer = await app.inject({ method: 'POST', path: BULK_PATH, ip: '203.0.113.9', body });
  if (answer.status !== 200) return { status: answer.status, retryAfter: answer.headers['Retry-After'] };
  const results = Object.entries(answer.body as BulkResponseBody).map(([key, r]) => [
    key,
    r.status < 400 ? r.status : { status: r.status, retryAfter: r.headers['Retry-After'], name: (r.body as { name?: string }).name },
  ]);
  return { status: answer.status, results: Object.fromEntries(results) };
};
out('/stock three times', await bulk({
  a: { method: 'GET', path: '/bikes/stock' },
  b: { method: 'GET', path: '/bikes/stock' },
  c: { method: 'GET', path: '/bikes/stock' },
}));
out('/models twice', await bulk({
  d: { method: 'GET', path: '/bikes/models' },
  e: { method: 'GET', path: '/bikes/models' },
}));
out('the bulk call itself, once the app-wide limit is used up', await bulk({
  f: { method: 'GET', path: '/bikes/models' },
  g: { method: 'GET', path: '/bikes/models' },
}));
await app.stop();`,
      },
    ],
    nest: 'No bulk route of its own; a batch endpoint written by hand calls the services directly, so `ThrottlerGuard` sees one request and the limits of the routes it stands for are never counted.',
  },
];
