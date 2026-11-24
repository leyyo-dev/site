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
      '`@CallerCookie` reads the `Cookie` header: `plain` holds every cookie, `signed` the ones whose signature a secret of `CALLER_COOKIE_SECRETS` verifies (newest first, so a secret rotates without logging anyone out). `cookieJar.set` writes a cookie with the safe defaults, `Secure`, `HttpOnly`, `SameSite=Lax`, `Path=/`, filling only what the cookie does not say itself; `setSigned` signs it, or encrypts it with the key ring of `@leyyo/protect` when that is set up. A signed cookie someone changed is simply not in `signed`.',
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
    id: 'limit',
    label: '@RateLimit: so many calls per caller',
    summary:
      '`@RateLimit` lets each caller make `points` calls in a window, counted by IP (with `@CallerIp`), user, client, session or a function of the call. Every answer carries `RateLimit-Limit`, `RateLimit-Remaining` and `RateLimit-Reset`; the call over the limit gets 429 with `Retry-After`. A route’s own options count in a bucket of its own; on the pipeline it counts every call. Counters are in memory, or in Redis so every instance counts together, and the instance takes over while Redis is down or does not answer within `CALLER_LIMIT_REDIS_TIMEOUT_MS` (1 s). A caller that can not be told apart is counted by its IP (`CALLER_LIMIT_ANONYMOUS=by-ip`), never silently with everyone else.',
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
];
