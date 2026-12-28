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
 * application runs before it starts (the stores of an example). The examples run as a production
 * application does (no `DEPLOY_ENV`), so a memory store is given its reason: the session one by
 * `CALLER_SESSION_MEMORY_REASON` here, the others where they are attached.
 */
const CALLER = (classes: string, config = '{}', setup = '') => `// hide-start
const app = await testKit.app({ classes: [${classes}, HttpServerHost], config: { CALLER_SESSION_MEMORY_REASON: 'an example', ...${config} }${setup === '' ? '' : `, setup: () => { ${setup} }`} });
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
      "`@CallerCookie` reads the `Cookie` header: `plain` holds every cookie, `signed` the ones whose signature a secret of `CALLER_COOKIE_SECRETS` verifies (newest first, so a secret rotates without logging anyone out). `cookieJar.set` writes a cookie with the safe defaults, `Secure`, `HttpOnly`, `SameSite=Lax`, `Path=/`, filling only what the cookie does not say itself; `setSigned` signs it, or encrypts it with the key ring of `@leyyo/protect` when that is set up. A signed cookie someone changed is simply not in `signed`, while `plain` still holds every cookie as it came (`cart` with its signature, `s:b-17.…`). What the middleware read stays in the call as `HTTP_COOKIES` (`ctx.get(HTTP_COOKIES)`, the same as `cookieJar.read(ctx)`); `cookieJar.clear(ctx, name)` deletes a cookie in the browser (an empty value with `Max-Age=0`), and `cookieJar.defaults` are the attributes a cookie gets. The defaults come from `CALLER_COOKIE_*`: `CALLER_COOKIE_SAME_SITE` takes one of `CookieSameSiteItems` (`lax`, `strict`, `none`); a cookie with `SameSite=None` always gets `Secure`, from the defaults or from a call, even one that passed `secure: false`, since browsers drop it otherwise, `CALLER_COOKIE_IS_SECURE=false` is only for a developer machine on plain HTTP, `CALLER_COOKIE_PATH` and `CALLER_COOKIE_DO'main'` fill those two; with `CALLER_COOKIE=off` a cookie set through `cookieJar` still gets the safe defaults, never weaker ones.",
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
  @Field('leyyo.core.PlainText | undefined')
  bikeId?: string;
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
      '`@CallerSession` keeps values per browser: the id travels in the `sid` cookie (signed with the cookie secrets), the values in a store: the memory one by default, or the records store of `@leyyo/caller-session-records`, in the database every instance shares (where sessions are kept, below). A session is written only when it changed, and a call that keeps nothing gets no cookie (the first look at the cart answers no `Set-Cookie`): a call that only reads its session costs no write to the store, and empty sessions would make a record for every call without a cookie (a crawler, a health check, a first visit), kept and swept for nothing and pushing real sessions out of the bounded memory store; the session cookie is `sid`. `regenerate()` gives a new id after a sign-in, `destroy()` forgets it and clears the cookie (`sid=` with `Max-Age=0`), and an ended or destroyed session is never made again by a late call. A session ends `CALLER_SESSION_TTL_MS` after its last write and never later than `CALLER_SESSION_MAX_LIFETIME_MS` (7 days) after it was made, also across `regenerate()`. A save that fails after the handler is logged, and the call keeps its answer. Why a failed save is only logged: the handler’s work is done, and a 5xx would make the client do it again. An update writes only while the store still has the session, so a sign-out running at the same moment wins. With `CALLER_COOKIE=off` sessions refuse to start rather than take unsigned ids, which would drop the signing silently. The id of a session is the caller’s (`caller.sessionId`) once a stored session is loaded, once a new one is given its first value, or after `regenerate()`, and no longer after `destroy()`; a new session nothing was written into has none, since it is never stored. Why not from the start: a client that sends no cookie, or a made-up one, on every call would be a new caller on every call, with a fresh rate-limit counter each time (who counts as one caller, below).',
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
  @Path()
  @Field('leyyo.core.PlainText')
  bikeId!: string;
}
class CartDto {
  @Field('leyyo.core.PlainText[]')
  bikes!: string[];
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
    principles: ['single-source'],
    label: 'Where sessions are kept: memory or records',
    summary:
      "Two stores come with the packages, and the middleware uses the one attached as `main`. Without an attached `main`, a memory store is made at the first call with a session (`sessions.attachMemory(name?, { maxRecords?, memory? })` attaches one by hand, and `sessionStores.memory()` makes one without attaching it, for a test): fine for tests and one instance on a developer machine, since the instances do not share its sessions and a restart loses them. So at its first use it runs in `development` and `test` with a developer warning (`leyyo.caller.session.memory`), and elsewhere (`DEPLOY_ENV`) only with a reason, `attachMemory('main', { memory: { reason } })` or `CALLER_SESSION_MEMORY_REASON`; without one the call fails with `leyyo.caller.session.memory-refused`. It keeps at most `CALLER_SESSION_MAX_RECORDS` (100,000); when full, the session written longest ago (the one that ends first) is evicted, counted in `evicted` and warned about at most once a minute: below, the second and third browsers keep their carts and the first finds an empty one. The store of an application is `SessionRecords.create().configure({ store: 'main' }).attach()` of `@leyyo/caller-session-records`: it keeps the sessions as system records of `@leyyo/record` on the record store the service already has, so sessions run on every database the record stores run on (PostgreSQL, MySQL, SQL Server, Oracle, MongoDB, Couchbase, Cosmos DB, Firestore, DynamoDB) without a driver of their own. `sessions.attach(name, store)` takes a `SessionStore` of your own, `sessions.get(name?)` answers an attached one, and a name attached twice is `leyyo.caller.session.name-taken`. It replaced the document store of `@leyyo/caller-session` (`sessionStores.document(collection)`, with its `SessionCollection` and `SessionQuery`) on 2026-12-02, which is gone; moving from it is a section below. How to choose: the records store on the record store of the service, always; the memory store in tests and on a developer machine. Why no Redis store: a session is data that must survive, a sign-in or a cart, and a Redis that runs without disk loses every one of them at its next restart; a cache in front of the records store may only be cache-aside, the database holding the only copy that survives. The session of a call is `HTTP_SESSION` in its handler context, which `sessions.of(ctx)` reads.\n\n**Signing a user out everywhere**: `await userSignOut.everywhere(user.id)` of `@leyyo/caller` (2.0.21, with `@leyyo/caller-session` 2.0.31) ends every session of the user, after a password change, a stolen device or a dismissal, then cuts the user’s open WebSocket connections on every pod, and answers how many (`{ sessions: 3, 'websocket-connections': 1 }`). A session knows its user from `signIn(ctx, { userId })`, else from the first call that has `caller.userId`. A call of the user that runs meanwhile never brings its session back; to keep the device that asked, sign it in again afterwards. It fails with a `MultipleError` when something could not be ended, after everything else was: call it again. A JWT already handed out stays valid until it expires, so keep those short or answer `isSessionRevoked` in the provider. What the application keeps itself is added with `userSignOut.onSignOut('refresh-tokens', (userId) => tokens.removeOf(userId))`.",
    examples: [
      {
        id: 'sessions-store',
        title: 'What a full memory store does to the oldest cart',
        intro:
          "Before Velo moved sessions to the database, someone asked what happens when the memory store fills up during a campaign. Here the store holds two sessions and three riders pick a bike each: the oldest session is pushed out, counted, and its rider finds an empty cart. In production `SessionRecords.create().configure({ store: 'main' }).attach()` keeps them in a table every instance shares.",
        kind: 'run',
        logs: false,
        code: `// src/main.ts
import { Field, Input, NoInput, Output, type HandlerContext } from '@leyyo/core';
import { Get, Path, Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { CallerSession, HTTP_SESSION, sessions } from '@leyyo/caller-session';
import { testKit } from '@leyyo/test'; // hide
import { Public } from '@leyyo/security';

class BikeRef {
  @Path()
  @Field('leyyo.core.PlainText')
  bikeId!: string;
}
class CartDto {
  @Field('leyyo.core.PlainText[]')
  bikes!: string[];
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

const store = sessions.attachMemory('main', { maxRecords: 2 }); // 100,000 by default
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
    id: 'store-records',
    level: 'scale',
    principles: ['solid-d', 'fail-fast'],
    label: 'The records store: what to attach',
    summary:
      "`SessionRecords.create().configure({ store, clockRefreshMs }).attach()` (`SessionRecordsOptions`) takes the record store by its name, never a driver: the application attaches the record store as it does for its repositories (`PostgresRecordStore.create().database('main').attach()`, a MongoDB or a Couchbase one alike), and the sessions follow. The service installs `@leyyo/caller-session-records` next to `@leyyo/caller-session`, `@leyyo/entity` and `@leyyo/record`, and `main.ts` calls it once: `attach()` hands the store to `sessions` as `main` (`sessions.attach('main', store)`), the one the middleware uses, and returns it. `await store.open()` at bootstrap, after the record store connects, finds the record store and checks that it has a clock and `expire`, so a store that is missing fails the start. In development and test it then makes the table and its index itself, before its check, so on a fresh database a developer needs neither the command nor a call of `ensure()`. In staging and production the deploy made them, with `leyyo run core.schema`: the record layer adds the step `records.caller.main` for the collection, with no code in the service (the system records of the entity page). There `open()` only checks that they exist, and a missing one stops the start with `leyyo.record.missing-collection`; the first use finds the store and checks its clock and expiry, without the table check. A record store that is not attached is `leyyo.record.store.not-found`, one without the clock or the expiry `leyyo.record.store.no-capability`: the developer errors of `@leyyo/record`. The setup adds its own: a second `configure` is `leyyo.caller.session.records.configured`, an `attach()` without it `leyyo.caller.session.records.not-configured`, and a name attached before `leyyo.caller.session.name-taken`. `await store.ensure()` makes the table and its index by hand, for a script; never on every connect. The sessions are one collection, `caller.sessions`, written `leyyo_caller_sessions` (the prefix is `RECORD_TABLE_PREFIX` of `@leyyo/record`): a record’s key is the session id, its body `{ data, expiresAt, createdAt }`, the values of the session, the time it ends (the TTL field of the collection, indexed as `ttl`) and the time it was made. `store.records` is that collection (`RecordCollection`), for a script that reads it, and the store’s `name`, in the logs, is `records:{store}`. Every write goes by revision: a new session is an `insertIfAbsent`, and an update is written at the revision read and only while a live record is there, so a session that ended, or that a sign-out destroyed at the same moment, is never made again. A write that lost to another call of the same session is read and written again after a short random wait, ten times in all, so the last writer wins as on the memory store. Why on the record layer rather than on a document collection, as before: one clock, one expiry and one write order on every database, the same ones the locks, the delayed jobs and the idempotent answers use, and SQL databases next to the document ones. The package is experimental (2.0.1): no stability promise yet.",
    examples: [
      {
        id: 'sessions-store-records',
        title: 'The carts, in the database the rentals already use',
        intro:
          'The Tuesday deploy used to empty every cart: the pods restarted, and the memory store went with them. Now the carts are rows of `leyyo_caller_sessions` in the PostgreSQL the rentals use, one per browser that kept something, and any pod reads them. The memory record store stands for PostgreSQL here (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/cart/cart.controller.ts
import { Field, Input, NoInput, Output, type HandlerContext } from '@leyyo/core';
import { Get, Path, Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { RecordStoreHost } from '@leyyo/record'; // hide
import { MemoryRecordStore } from '@leyyo/record/testing'; // hide
import { CallerSession, sessions } from '@leyyo/caller-session';
import { SessionRecords } from '@leyyo/caller-session-records';
import { testKit } from '@leyyo/test'; // hide
import { Public } from '@leyyo/security';

class BikeRef {
  @Path()
  @Field('leyyo.core.PlainText')
  bikeId!: string;
}
class CartDto {
  @Field('leyyo.core.PlainText[]')
  bikes!: string[];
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
    sessions.of(ctx).set('cart', [input.bikeId]);
    return { bikes: [input.bikeId] };
  }
}

// src/main.ts: PostgresRecordStore.create().database('main').attach(); the record store of the rentals
const store = SessionRecords.create().configure({ store: 'main' }).attach();
${CALLER('CartController, RecordStoreHost', "{ CALLER_COOKIE_SECRETS: 'k2-2026-11' }", "MemoryRecordStore.create('main').attach();")}
// at bootstrap, after the record store connects: makes the table in development and test,
// then checks it; in production a missing store or table fails the start
await store.open();
const [ayse, mehmet, crawler] = [newCaller(), newCaller(), newCaller()]; // hide

await ayse.post('/cart/b-17');
await mehmet.post('/cart/b-18');
await crawler.get('/cart'); // only looked: nothing kept, so no row

out('table', store.records.table);
// what the DBA selects from it
const rows = await store.records.find({ limit: 10 });
out('carts', rows.flatMap((r) => r.value.data['cart'] as string[]).sort());
await app.stop(); // hide`,
      },
    ],
    nest: '`express-session` with connect-pg-simple, connect-mongo or another store package per database, each with its own table, options and expiry.',
  },
  {
    id: 'store-clock',
    level: 'scale',
    principles: ['timeouts'],
    label: 'The store’s clock, and the sweep',
    summary:
      'When a session ends is a matter of time, and the pods’ clocks differ. `SessionStore` has an optional `now()`: when a store has it, the middleware takes every time from it, never from the pod: when a session was made and when it ends (`CALLER_SESSION_TTL_MS` after its last write, never later than `CALLER_SESSION_MAX_LIFETIME_MS` after it was made), whether a session it meets has ended, and the time handed to the sweep. The records store answers the database’s own time, `now()` of the record layer, the same clock the locks, the delayed jobs and the idempotent answers use; it reads it at most every `clockRefreshMs` (10 s; `0` reads it every time) and uses the offset between. So every pod ends a session at the same moment, and a pod whose clock runs behind never keeps one alive. The memory store has no clock and uses the pod’s, the only pod that sees its sessions anyway; a store of your own without `now` does the same, and its pods’ clocks must be kept in sync (NTP). Ended sessions are removed by the sweep of the middleware, every `CALLER_SESSION_SWEEP_INTERVAL_MS` (a minute): on the records store it is the collection’s `expire()`, one `DELETE` on SQL and a sweep by CAS on the document stores, every ended session by the store’s clock, safe on every pod at once. There is no loop to add (`entityLoops`), since the sweep already starts with the first call and stops with the lifecycle; `store.expire()` does it at once, for a job of your own. An ended session reads as absent whether or not it was removed; removing only frees space.',
    examples: [
      {
        id: 'sessions-store-clock',
        title: 'A kiosk cart that ends by the database’s clock',
        intro:
          'At the station kiosks a session ends fifteen minutes after its last touch, so the next rider never finds the last rider’s cart. One kiosk pod came back from maintenance with its clock behind, and its sessions outlived everyone else’s. Now the end of a session is a time of the database, whichever pod asks. The memory record store stands for PostgreSQL here, with a clock moved by hand (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/kiosk/cart.controller.ts
import { Field, Input, NoInput, Output, type HandlerContext } from '@leyyo/core';
import { Get, Path, Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { RecordStoreHost } from '@leyyo/record'; // hide
import { MemoryRecordStore } from '@leyyo/record/testing'; // hide
import { CallerSession, sessions } from '@leyyo/caller-session';
import { SessionRecords } from '@leyyo/caller-session-records';
import { fakeLockClock } from '@leyyo/lock-testing'; // hide
import { testKit } from '@leyyo/test'; // hide
import { Public } from '@leyyo/security';

class BikeRef {
  @Path()
  @Field('leyyo.core.PlainText')
  bikeId!: string;
}
class CartDto {
  @Field('leyyo.core.PlainText[]')
  bikes!: string[];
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
    sessions.of(ctx).set('cart', [input.bikeId]);
    return { bikes: [input.bikeId] };
  }
}

const MINUTE = 60_000;
const postgresClock = fakeLockClock(Date.now()); // hide
// src/main.ts; .env: CALLER_SESSION_TTL_MS=900000 (fifteen minutes)
const store = SessionRecords.create().configure({ store: 'main', clockRefreshMs: 0 }).attach();
${CALLER('CartController, RecordStoreHost', "{ CALLER_COOKIE_SECRETS: 'k2-2026-11', CALLER_SESSION_TTL_MS: 900_000 }", "MemoryRecordStore.create('main').clock(() => postgresClock.now()).attach();")}
await store.ensure(); // hide
const kiosk = newCaller(); // hide

await kiosk.post('/cart/b-17');
postgresClock.advance(10 * MINUTE); // ten minutes later, by the database's clock
const stillThere = await kiosk.get('/cart');
out('afterTenMinutes', stillThere.body);

postgresClock.advance(16 * MINUTE); // the rider walked away
const nextRider = await kiosk.get('/cart');
out('afterSixteenMore', nextRider.body);
out('swept', await store.expire()); // what the sweep does every minute: the ended rows go
await app.stop(); // hide`,
      },
    ],
    nest: 'Each store package of `express-session` decides its own expiry: a TTL index of MongoDB, a pruning interval of connect-pg-simple, compared with whichever clock it uses.',
  },
  {
    id: 'store-moving',
    level: 'scale',
    principles: ['fail-fast'],
    label: 'Moving from the document store',
    summary:
      '`sessionStores.document(collection)` of `@leyyo/caller-session` (up to 2.0.17) kept the sessions in a document collection the application named (often `sessions`), each document `{ data, expiresAt, createdAt }` under the session id. It is gone, and its sessions are not carried over by themselves: the records store never reads, moves or drops that collection. Doing nothing is safe, and it has a price: after the move the old sessions are not found, so every signed-in user signs in once more and every cart kept in a session is empty. Nothing fails and nothing warns. The old collection then only holds sessions that end within `CALLER_SESSION_TTL_MS` (and never after `CALLER_SESSION_MAX_LIFETIME_MS`), and nothing reads or sweeps it any more. An application that keeps its users signed in copies the live documents once, before the new version takes calls, in a task of its own: the body has the same fields, so each document whose `expiresAt` is still ahead goes over as it is, under its key, with `store.records.insertIfAbsent(key, { data, expiresAt, createdAt })`. The cookies the browsers hold then find their sessions in the new table; `insertIfAbsent` keeps a session the new version wrote first, and a second run of the task adds nothing twice. Dropping the old collection is the operator’s step, by hand, once the longest session lifetime has passed: no version of leyyo drops a table or a collection on its own.',
    examples: [
      {
        id: 'sessions-store-moving',
        title: 'The copy task, run once before the new version takes calls',
        intro:
          'Velo had some forty thousand riders signed in on the day of the move, and signing all of them out on a Tuesday morning was not an option. The task reads the live documents of the old `sessions` collection with the document driver the service still has and writes each one under its session id.',
        source: 'caller-mono workspaces/session-records/README.md "Moving from the document store"',
        kind: 'code',
        code: `// src/tasks/move-sessions.ts: the schema step has run, the new version takes no calls yet
import { documents } from '@leyyo/document';
import { SessionRecords, type SessionRecordBody } from '@leyyo/caller-session-records';

const store = SessionRecords.create().configure({ store: 'main' }).attach();
await store.open();
const now = await store.now();
const old = documents.get().collection('sessions'); // the collection the document store was given
const PAGE = 500;

for (let offset = 0; ; offset += PAGE) {
  const live = await old.find({
    where: [{ path: 'expiresAt', op: 'gt', values: [now] }], // an ended session is not worth a row
    orderBy: [{ path: 'expiresAt', direction: 'asc' }],
    limit: PAGE,
    offset,
  });
  for (const { key, value } of live) {
    // the same fields; a session the new version already wrote is kept
    await store.records.insertIfAbsent(key, value as SessionRecordBody);
  }
  if (live.length < PAGE) break;
}`,
        result:
          'Every live session is in `leyyo_caller_sessions` under its id, so the riders stay signed in; the old collection is untouched, and the operator drops it by hand once the longest session lifetime has passed.',
      },
    ],
    nest: 'Moving `express-session` from connect-mongo to connect-pg-simple is a script of your own too; the stores share no format.',
  },
  {
    id: 'store-own',
    level: 'extend',
    principles: ['solid-d', 'solid-l'],
    label: 'A session store of your own, and the shared suite',
    summary:
      "A store the platform has none for implements `SessionStore` of `@leyyo/caller-session`: `get(id)` (the session, or `undefined`; an ended one may be answered too, the middleware checks), `set(id, record)` (writes it, replacing what was there), `update(id, record)` (writes only while the store still has the session and answers whether it did, so one another call destroyed is never made again), `destroy(id)`, and three optional members: `sweep(now, limit)` deletes the sessions that ended before `now`, at most `limit` (`CALLER_SESSION_SWEEP_BATCH`, 1,000) per sweep, and a store without it must expire its records itself (a TTL of the database); `now()` is the store’s clock (the store’s clock, above); `isProcessLocal` says the store lives in one process. The application attaches it as the store the middleware uses, `sessions.attach('main', store)`. A record is `{ data, expiresAt, createdAt? }` (`SessionRecord`), the times in milliseconds since the epoch. `sessionStoreSuite(name, open, { ttlMs? })` under `@leyyo/caller-testing/suite` (it needs Vitest, and `@leyyo/caller-session` as a peer) is the suite every store passes, the memory store and the records store among them (on the memory record store and, when their keys are set, on PostgreSQL, MySQL, MongoDB and Couchbase): a session read back as it was written, `set` replacing, `update` never making a session, a destroyed one staying gone, an ended one absent or ended, the sweep taking only the ended ones, nested JSON values kept, many writes of one session at the same moment with one winner and no failure, and a clock in milliseconds. `open` gives `{ store, advance? }`, a new and empty store for each test; without `advance` the suite waits real time, with sessions of 600 ms (`ttlMs`), and it takes its times from the store’s `now()` when the store has one. In the tests of an application nothing needs to be attached: without an attached `main` a memory store is made at the first call with a session, and `sessions.attachMemory('main', { maxRecords })` gives one to look into (`size`, `evicted`).",
    examples: [
      {
        id: 'sessions-store-suite',
        title: 'The store a platform team wrote, under the shared suite',
        intro:
          'The parent company keeps every session of its apps in one key-value service, and its platform team wrote the store that puts Velo’s there. The suite checks it the way the memory store and the records store are checked.',
        kind: 'code',
        code: `// test/kv-session-store.test.ts
import { sessionStoreSuite } from '@leyyo/caller-testing/suite';
import { kvSessionStore } from '../src/kv-session-store.ts';

sessionStoreSuite('kv', async () => {
  const store = kvSessionStore({ namespace: 'test-' + crypto.randomUUID() }); // an empty store per test
  return { store }; // no advance: the suite waits real time
});`,
      },
    ],
    nest: 'A store of `express-session` extends its `Store` class; nothing checks it the way the next one is checked.',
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
  @Field('leyyo.core.PlainText')
  token!: string;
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
      'With a session the CSRF token is bound to it, so a token taken from another session does not pass. `@CallerSession` is an interceptor and loads the session only after the checks, so `@CallerSessionId` (an enricher) writes the id of the session cookie into `caller.sessionId` first, for `@CallerCsrf` to check against. A sign-in calls `regenerate()` against session fixation; the CSRF token is renewed for the new id on its own, and the token the page had before no longer passes. The packages never import each other: `@leyyo/caller-session` tells `sessionChanges` of `@leyyo/caller`, which `@leyyo/caller-csrf` listens to. The new token is in `csrfContext.token`, for the answer or the page: it is marked `render`, so a template of `@leyyo/template` writes it with `{{#context}}leyyo.caller.Csrf.token{{/context}}`. Only a session id that moves another way (a JWT sign-in, `@leyyo/security-jwt`) needs `csrfGuard.renew(ctx)` by hand. Why bound to the session: a token pair of another session, planted from a sibling subdomain, is refused. One order matters in a handler: a new session has an id only from its first value on (a session nothing was written into is never stored), so `csrfGuard.token(ctx)` asked before that gives a token bound to no session. Issue the token of a new session after its first value, and it is bound to it. A token bound to none is still safe while there is no session, and it stops passing the moment the browser has one: a call of a session refuses a token of another session or of none, and a page of the session gets a new one in its place. That is what happens below: the page asks for its token before anything is in the session, the sign-in writes the user and regenerates, and the token it answers is the bound one. The price was paid for the rate limit: the id used to be the caller’s as soon as the session was made, so a client throwing its cookie away got a new id, and a new counter, on every call.',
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
  @Field('leyyo.core.PlainText')
  token!: string;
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
      '`@RateLimit` lets each caller make `points` calls in a window, counted by IP (with `@CallerIp`), user, client, session or a function of the call. A limit by IP without `@CallerIp` before it is the developer error `leyyo.caller.limit.no-ip-source` at the first call (since `@leyyo/caller-limit` 2.0.29; before, there was silently no limit); the socket’s own address is never counted instead, since behind a proxy it is the proxy’s, and `anonymous: \'skip\'` lets such calls pass uncounted on purpose. Every answer it counted carries the standard headers of the IETF draft “RateLimit header fields for HTTP” (draft 12): `RateLimit-Policy: "route";q=3;w=60` (the quota and the window in seconds) and `RateLimit: "route";a=2;w=60` (what is left and the seconds until the window ends); the call over the limit gets 429 with `a=0` and `Retry-After`, never earlier than the end of the window. The app-wide limiter is named `app`, a route’s own limit `route` (its class and method stay inside the service), a shared one by its `bucket`; a call counted by both lists both. The error of a refused call carries `Retry-After` and both headers too, so a transport without the answer in the call’s context sends them: GraphQL over HTTP with `@leyyo/graphql-http` 2.0.34 or later. There is no partition key (`pk`): it would be the caller’s address or user id. The older `RateLimit-Limit`, `RateLimit-Remaining` and `RateLimit-Reset` are no longer sent (`CALLER_LIMIT_HAS_HEADERS=false` sends none). Why on every answer, not only near the limit: a client sees its quota before it runs out, and can tell “far from the limit” from “no limit”. A route’s own options count in a bucket of its own; on the pipeline (`pipeline.use(registry.get(RateLimit))`, before the routes are mounted) it counts every call, each entry of a bulk request as a call of its own. Every entry carries the bulk request’s `peer` and `ip`, taken from its socket (since app-bulk 2.0.19), which no header of an entry changes, so `by: \'ip\'` and `@CallerIp` see the entries of one client as that client’s. Counters are in memory, or in Redis so every instance counts together, and the instance takes over while Redis is down or does not answer within `CALLER_LIMIT_REDIS_TIMEOUT_MS` (1 s). A caller that can not be told apart is counted by its IP (`CALLER_LIMIT_ANONYMOUS=by-ip`), never silently with everyone else.',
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
      '`by` names who one caller is: a field of `caller`, one of `RateLimitFieldItems` (`ip`, `user`, `client`, `session`; `CALLER_LIMIT_BY`, `ip` by default), or a function of the call that answers a key. A call whose key is not known (no user on a public route, no `@CallerIp` before the limit) follows `anonymous`, one of `RateLimitAnonymousItems` (`CALLER_LIMIT_ANONYMOUS`): `by-ip` (the default) counts it by its address, kept apart from user ids of the same text, and lets it through when the address is unknown too; `skip` lets it through; `shared` counts all of them in one counter, so one client can use up the limit of all of them. Every call let through is counted in `rateLimiter.skipped` and warned about once a minute. Routes with the same `bucket` share their counter. `rateLimiter.useRedis({ client })` keeps the counters in Redis (ioredis, or node-redis with `isNodeRedis: true`) so every instance counts together; `rateLimiter.consume(ctx, options)` counts by hand, e.g. only the sign-ins that failed. Counting by `session` takes only the id of a session the store has. Before the checks `@CallerSessionId()` writes no other, and after `@CallerSession()` a new session has an id only from its first value on, when it is going to be stored; so a client that sends no cookie, or a random `sid`, on every call never gets a fresh counter per call: it has no session id and follows `anonymous`, counted by its address. Counting by session is meant for stored sessions and by address for the rest: where a handler writes into the session before it counts, a client that drops its cookie still gets a new session, and a new counter, each time. An IPv6 caller is counted by its prefix, the first `CALLER_LIMIT_IPV6_PREFIX` (64) bits, since a host picks the rest of its address at will and would be a new caller per call. An IPv6 address that carries an IPv4 one, mapped (`::ffff:192.0.2.1`), translated (`::ffff:0:192.0.2.1`) or compatible (`::192.0.2.1`), is that IPv4 address already in `caller.ip` (reading the IP, on the headers page), so it is counted as an IPv4 address, whole: cut to a prefix, every such caller would share the one counter of `::/64`. With `delayAfter` and `delayMs` the calls over a mark are slowed (at most `CALLER_LIMIT_MAX_DELAY_MS`) before they are refused. Why `by-ip` and not one shared counter by default: one counter for every caller that can’t be told apart let one client rate-limit everyone where the platform gives no IP, so `shared` must be chosen.',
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
        id: 'sessions-limit-session',
        title: 'Coupon guesses from a script that throws its cookie away',
        intro:
          'Three wrong coupon codes a minute are allowed per session, counted by hand, since a code that works should cost nothing. Someone ran a script against it that sends no cookie at all, hoping to be a new visitor on every guess. A session nothing was written into has no id, so the script is counted by its address; a rider on the same café Wi-Fi who has a cart, and so a stored session, is counted on her own.',
        kind: 'run',
        logs: false,
        code: `// src/cart/cart.controller.ts
import { Field, Input, Output, type HandlerContext } from '@leyyo/core';
import { Path, Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { CallerIp } from '@leyyo/caller-ip';
import { rateLimiter } from '@leyyo/caller-limit';
import { CallerSession, sessions } from '@leyyo/caller-session';
import { testKit } from '@leyyo/test'; // hide
import { Public } from '@leyyo/security';

class BikeRef {
  @Path()
  @Field('leyyo.core.PlainText')
  bikeId!: string;
}
class CartDto {
  @Field('leyyo.core.PlainText[]')
  bikes!: string[];
}
class CouponRef {
  @Path()
  @Field('leyyo.core.PlainText')
  code!: string;
}
class CouponDto {
  @Field('leyyo.core.Integer')
  percentOff!: number;
}

const coupons = new Map([['spring-10', 10]]); // hide
@Controller({ path: '/cart' })
@Public()
@CallerIp() // the address, for callers without a stored session
@CallerSession()
class CartController {
  @Post('/bikes/:bikeId')
  @Input(BikeRef)
  @Output(CartDto)
  add(input: BikeRef, ctx: HandlerContext): CartDto {
    sessions.of(ctx).set('cart', [input.bikeId]); // the first value: the session is stored, its id is the caller's
    return { bikes: [input.bikeId] };
  }

  @Post('/coupons/:code')
  @Input(CouponRef)
  @Output(CouponDto)
  async apply(input: CouponRef, ctx: HandlerContext): Promise<CouponDto> {
    const percentOff = coupons.get(input.code);
    if (percentOff === undefined) {
      await rateLimiter.consume(ctx, { points: 3, windowMs: 60_000, by: 'session' }); // only wrong codes count
      return { percentOff: 0 };
    }
    sessions.of(ctx).set('coupon', input.code);
    return { percentOff };
  }
}

${CALLER('CartController', "{ CALLER_COOKIE_SECRETS: 'k2-2026-11' }")}
const cafe = '203.0.113.9'; // hide
const guess = (code: string) => newCaller(cafe).post('/cart/coupons/' + code); // hide
const zeynep = newCaller(cafe); // hide

// The script: no cookie on any call, so each guess starts a new, empty session
await guess('spring-01');
await guess('spring-02');
await guess('spring-03');
const fourth = await guess('spring-04');
out('fourth.status', fourth.status);
out('error', (fourth.body as { name: string }).name);

// Zeynep, at the next table, has a bike in her cart and mistypes her code once
await zeynep.post('/cart/bikes/b-17');
const typo = await zeynep.post('/cart/coupons/sprnig-10');
out('typo.status', typo.status);
out('typo.rateLimit', typo.headers['RateLimit']); // two tries left, on her own session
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
      "A client that sent a `POST` and lost the answer can not tell whether it ran, so it sends it again. `@Idempotent()` of `@leyyo/caller-idempotency` on a route (or a controller) makes that retry safe: the client puts a key of its own in the `Idempotency-Key` header (IETF draft), the same key on every retry of one request, a new one for the next. The first call with a key runs, and its answer is kept: the status the handler set, the headers of `CALLER_IDEMPOTENCY_KEPT_HEADERS` (`Location`, `ETag`, `Content-Disposition` and a few more; not `Set-Cookie` by default, so a session is not handed out twice, but a list that names it keeps and replays it: leave it out) and the body. A repeat with the same body and route parameters does not run the handler; it gets that answer again, with `Idempotent-Replayed: true`, the key as it came, and `Cache-Status: leyyo-idempotency; hit` (RFC 9211). A 4xx is kept the same way, so a refused request stays refused (its text in the language of the repeat), while a 5xx frees the key, so the retry runs again. The same key with another body or other route parameters is 422 `IdempotencyKeyReusedError`: a key stands for one request, and an app that reuses one has a bug the server should not hide. Without a key the route runs as usual; `@Idempotent({ required: true })` refuses it with 400 `IdempotencyKeyMissingError`, and a key that is empty, longer than 255 characters or not printable ASCII is 400 `IdempotencyKeyInvalidError`. The key is read from the header only, quoted as the draft writes it (`\"6f1c…\"`) or bare. The application attaches where the answers are kept, `IdempotencyRecords.create().configure({ store: 'main' }).attach()`, and a lock store, `LockRecords.create().configure({ store: 'main' }).attach()` (below). Why the client makes the key: only the client knows that two sends are one intent; the server sees two equal bodies either way, and two riders may well rent the same bike model one after the other. It is not the idempotency key a payment driver sends to its provider: that one keeps the provider from charging twice, this one keeps your route from running twice.",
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
import { locks } from '@leyyo/lock'; // hide
import { testKit } from '@leyyo/test'; // hide
import { Public } from '@leyyo/security';

class StartRental {
  @Field('leyyo.core.PlainText')
  bikeId!: string;
}
class RentalDto {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  bikeId!: string;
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

// src/main.ts: IdempotencyRecords.create().configure({ store: 'main' }).attach(); LockRecords.create().configure({ store: 'main' }).attach();
${CALLER('RentalController', '{}', "idempotency.attachMemory('main', { memory: { reason: 'an example' } }); locks.attachMemory('main', { memory: { reason: 'an example' } });")}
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
import { locks } from '@leyyo/lock'; // hide
import { testKit } from '@leyyo/test'; // hide
import { Public } from '@leyyo/security';

class StartRental {
  @Field('leyyo.core.PlainText')
  bikeId!: string;
}
class RentalDto {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  bikeId!: string;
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

${CALLER('RentalController', '{}', "idempotency.attachMemory('main', { memory: { reason: 'an example' } }); locks.attachMemory('main', { memory: { reason: 'an example' } });")}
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
import { locks } from '@leyyo/lock'; // hide
import { testKit } from '@leyyo/test'; // hide
import { Public } from '@leyyo/security';

class StartRental {
  @Field('leyyo.core.PlainText')
  bikeId!: string;
}
class RentalDto {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  bikeId!: string;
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

${CALLER('RentalController', '{}', "idempotency.attachMemory('main', { memory: { reason: 'an example' } }); locks.attachMemory('main', { memory: { reason: 'an example' } });")}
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
    id: 'idempotency-messages',
    level: 'scale',
    principles: ['retry-backoff'],
    label: '@Idempotent on jobs and messages: a redelivery runs once',
    summary:
      "Queues and brokers deliver at least once: a job whose pod died after the work but before the acknowledgement comes again, and so does a message replayed from the dead letters or sent twice by a producer that timed out. `@Idempotent()` on an `@OnJob` method of `@leyyo/queue` or an `@OnEvent` method of `@leyyo/broker` (the `event` context) makes that safe the way it does on a route: the first delivery with a key runs and its result is kept, a success or a 4xx error; a repeat with the same data does not call the handler and ends with that first result.\n\n**Where the key travels.** The key is the `Idempotency-Key` header of the job or the message, set by whoever sends it (`queue.add(name, { data, headers: { 'idempotency-key': key } })`): the headers of a message are its caller’s request (`CALL_REQUEST`), on a broker and, from `@leyyo/queue` 2.0.59, on a queue. A producer that cannot set headers (another team’s system, a platform that forwards only a body) writes the key into the data: a field of the handler’s input that the validator of the format `leyyo.caller.IdempotencyKey` checks (printable ASCII; loading `@leyyo/caller-idempotency` defines it) carries the key when no header came.\n\n**Finding the key field.** `@Idempotent` finds that field by its validator, not by how it was written, so three forms mark it: the format as the field’s type (`@Field('leyyo.caller.IdempotencyKey') requestId!: string`), the decorator on a field of another type (`@Field('string') @IdempotencyKey() requestId!: string`), and, with no class at all, an interface field typed `IdempotencyKey` of `@leyyo/rule-types` (`requestId: IdempotencyKey`), read from the record `leyyo extract` keeps of the handler’s signature, as the core reads an input without `@Input`. The first such field of the input is the key. The header wins over the field, a key from a field is never echoed as a header, and on a queue older than 2.0.59 only the field is read.\n\n**Repeats and scope.** The request is told apart by a SHA-256 of the data of the job or the message: the key with other data fails with `IdempotencyKeyReusedError`, a repeat while the first still runs with `IdempotencyKeyRunningError`, which the queue or the broker tries again later like any failed try, and a 5xx frees the key, so the next delivery runs. A field value that is not printable ASCII fails the input (`ValidationError`); one longer than `CALLER_IDEMPOTENCY_MAX_KEY_LENGTH` is `IdempotencyKeyInvalidError`, as for the header. The scope is the one of a route: the tenant, the caller’s user or client when the message carries them, the handler and the key; the stores and the lease are the same too.\n\n**Limits and reasons.** What it does not cover: a handler that charged the card and then failed with a 5xx, or whose pod died half-way, has no kept result, so the next delivery runs it again; a write that must never land twice carries its own guard as well (the payment provider’s idempotency key, a version checked in the update). Why the sender makes the key and not the queue’s job id: a producer that sent twice made two jobs with two ids, and only it knows they are one intent. Without a key a job runs on every delivery, as before. A service that only runs workers or listeners installs no HTTP server for it: `@leyyo/caller-idempotency` reads the request through the contract (`HTTP_REQUEST` of `@leyyo/common-http`) and has no `@leyyo/server` peer.",
    examples: [
      {
        id: 'sessions-idempotency-job',
        title: 'A ride charged once, though its job came twice',
        intro:
          'When a ride ends, the rentals service queues a job that charges the rider’s card. One Friday a billing pod was killed right after a charge went through and before it told the queue, the queue gave the job to another pod, and a rider paid twice for one ride. The job now carries a key made from the rental, and the worker is `@Idempotent()`: the second delivery finds the first result and does not charge. The memory queue never loses an acknowledgement, so the second `add` stands for the redelivery; `cards` stands for the payment client (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/payments/ride-charge.worker.ts
import { Field, Input, Output } from '@leyyo/core';
import { OnJob, QueueHost, Worker, queues } from '@leyyo/queue';
import { QueueMemory } from '@leyyo/queue/testing'; // hide
import { idempotency, Idempotent } from '@leyyo/caller-idempotency';
import { locks } from '@leyyo/lock'; // hide
import { testKit } from '@leyyo/test'; // hide

class ChargeRide {
  @Field('leyyo.core.PlainText')
  rentalId!: string;

  @Field('leyyo.core.Integer')
  amountCents!: number;
}

const charged: string[] = []; // hide
const cards = { charge: async (rentalId: string, amountCents: number): Promise<void> => { charged.push(\`\${rentalId}: \${String(amountCents)} cents\`); } }; // hide
@Worker()
class RideChargeWorker {
  @OnJob('payments.charge-ride')
  @Idempotent()
  @Input(ChargeRide)
  @Output('undefined')
  async charge(ride: ChargeRide): Promise<void> {
    await cards.charge(ride.rentalId, ride.amountCents);
  }
}

// src/main.ts: IdempotencyRecords.create().configure({ store: 'main' }).attach(); LockRecords.create().configure({ store: 'main' }).attach();
const app = await testKit.app({ classes: [QueueHost, RideChargeWorker], setup: () => { QueueMemory.configure({}).attach(); idempotency.attachMemory('main', { memory: { reason: 'an example' } }); locks.attachMemory('main', { memory: { reason: 'an example' } }); } }); // hide

// src/rentals/rental.service.ts: the ride ended
const job = { data: { rentalId: 'r-4101', amountCents: 450 }, headers: { 'idempotency-key': 'charge-r-4101' } };
await queues.get().add('payments.charge-ride', job);
await (queues.get() as QueueMemory).drain(); // hide

await queues.get().add('payments.charge-ride', job); // stands for the redelivery: the same job, the same key
await (queues.get() as QueueMemory).drain(); // hide
out('charged', charged);
await app.stop(); // hide`,
      },
      {
        id: 'sessions-idempotency-job-field',
        title: 'A refund whose key is in the data, in an interface',
        intro:
          'Refunds decided at the service desk reach the billing queue through the parent company’s bridge, which forwards a body and no headers. So the desk writes its request id into the job, and the interface says that this field is the key: `requestId: IdempotencyKey`. No class and no decorator; `leyyo extract` records the type, and `@Idempotent()` reads the key from it. The bridge timed out once and sent a refund twice; the rider got the money once. `cards` stands for the payment client (hidden).',
        kind: 'run',
        logs: false,
        compiled: 'refund',
        code: `// src/payments/refund.worker.ts
import { defineNamespace, Fqn } from '@leyyo/core';
import { OnJob, QueueHost, Worker, queues } from '@leyyo/queue';
import { QueueMemory } from '@leyyo/queue/testing'; // hide
import type { IdempotencyKey, Integer, PlainText } from '@leyyo/rule-types';
import { idempotency, Idempotent } from '@leyyo/caller-idempotency';
import { locks } from '@leyyo/lock'; // hide
import { testKit } from '@leyyo/test'; // hide

const FQN = defineNamespace('velo.payments');

// in @velo/payments-types
export interface RefundRide {
  requestId: IdempotencyKey; // the key, when the job has no idempotency-key header
  rentalId: PlainText;
  amountCents: Integer<{ min: 1 }>;
}

const refunded: string[] = []; // hide
const cards = { refund: async (rentalId: string, amountCents: number): Promise<void> => { refunded.push(\`\${rentalId}: \${String(amountCents)} cents\`); } }; // hide
@Fqn(FQN)
@Worker()
export class RefundWorker {
  @OnJob('payments.refund-ride')
  @Idempotent()
  async refund(ride: RefundRide): Promise<void> {
    await cards.refund(ride.rentalId, ride.amountCents);
  }
}
// compiled-end

const app = await testKit.app({ classes: [QueueHost, RefundWorker], setup: () => { QueueMemory.configure({}).attach(); idempotency.attachMemory('main', { memory: { reason: 'an example' } }); locks.attachMemory('main', { memory: { reason: 'an example' } }); } }); // hide
// what the bridge adds: a body, no headers
const job = { data: { requestId: 'desk-2291', rentalId: 'r-4101', amountCents: 450 } };
await queues.get().add('payments.refund-ride', job);
await (queues.get() as QueueMemory).drain(); // hide

await queues.get().add('payments.refund-ride', job); // the bridge timed out and sent it again
await (queues.get() as QueueMemory).drain(); // hide
out('refunded', refunded);
await app.stop(); // hide`,
      },
    ],
    nest: 'Nothing built in: each processor of `@nestjs/bullmq` and each `@EventPattern` handler keeps the ids it handled, written by hand.',
  },
  {
    id: 'idempotency-store',
    level: 'scale',
    principles: ['single-source'],
    label: 'Where the answers are kept',
    summary:
      "`@Idempotent` uses the store attached as `main`; a name attached twice is the developer error `leyyo.caller.idempotency.name-taken`. In production the application attaches it with `IdempotencyRecords.create().configure({ store })` and `attach()` of `@leyyo/caller-idempotency-records` (a second `configure` is `leyyo.caller.idempotency.records.configured`, an `attach()` without it `leyyo.caller.idempotency.records.not-configured`): one collection, `caller.idempotency` (written `leyyo_caller_idempotency`, the prefix is `RECORD_TABLE_PREFIX`), on the system records of `@leyyo/record`, on the record store the service already has, by its name: PostgreSQL, MySQL, SQL Server, Oracle, MongoDB, Couchbase, Cosmos DB, Firestore or DynamoDB, with no driver of its own. Every write goes by revision and every time by the store’s clock (its offset kept `clockRefreshMs`, 10 s), so the pods agree on when an answer ends. `leyyo run core.schema` makes the collection in the deploy (the step `records.caller.main` of the record layer, the same one as the sessions’), and in development and test the store makes it itself before its check, at the loop’s start or at `open()`, which idempotency calls before the first idempotent call, so on a fresh database a developer needs neither the command nor a call of `ensure()`; `await store.ensure()` does it by hand, for a script. In staging and production both only check that it is there: a missing table or index stops the start of the application (through `entityLoops`), or the first idempotent call where the store is in no loop, with `leyyo.record.missing-collection` (the system records of the entity page), and a start that stops starts no loop; `attach()` hands the store to `idempotency` and adds it to `entityLoops` of `@leyyo/entity`, which removes the ended records every `expireEveryMs` (10 minutes) while the application runs, and on a platform cron each tick removes them once. An ended record reads as absent at once, removed or not; the removal only frees space. `idempotency.attach(name, store)` takes an `IdempotencyStore` of your own, and `idempotency.get(name?)` answers an attached one. Without an attached `main`, a memory store is made when it is first needed (`idempotency.attachMemory(name?, { clock?, maxRecords?, memory? })` attaches one by hand): it is lost on a restart and not shared by the pods, so in `development` and `test` it runs with a developer warning (`leyyo.caller.idempotency.memory`), elsewhere (`DEPLOY_ENV`) only with a reason, `attachMemory('main', { memory: { reason } })` or `CALLER_IDEMPOTENCY_MEMORY_REASON`; without one it is `leyyo.caller.idempotency.memory-refused`, which stops the start when `@Idempotent` is used (`IdempotencyHost` checks the setup) instead of the first call with a key. How to choose: the records store on the record store of the service, always; the memory store in tests. Why no Redis store: answers are data that must survive, and a Redis that runs without disk loses them at its next restart, when a retry would run a payment again. The packages are experimental (0.1): no stability promise yet.",
    examples: [
      {
        id: 'sessions-idempotency-store',
        title: 'Top-ups kept an hour in the database',
        intro:
          'Wallet top-ups keep their answers for an hour, not the default day: after an hour the app has long given up retrying, and a top-up with an old key is a new one. The answers live in the PostgreSQL the rentals already use; the memory record store stands for it here, with a clock moved by hand (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/wallet/top-up.controller.ts
import { Field, Input, Output } from '@leyyo/core';
import { Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { RecordStoreHost } from '@leyyo/record';
import { MemoryRecordStore } from '@leyyo/record/testing'; // hide
import { Idempotent } from '@leyyo/caller-idempotency';
import { IdempotencyRecords } from '@leyyo/caller-idempotency-records';
import { locks } from '@leyyo/lock'; // hide
import { fakeLockClock } from '@leyyo/lock-testing'; // hide
import { testKit } from '@leyyo/test'; // hide
import { Public } from '@leyyo/security';

class TopUp {
  @Field('leyyo.core.Integer')
  eur!: number;
}
class TopUpDto {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.Integer')
  eur!: number;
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
// src/main.ts: the record store the rentals use; attach() also adds the store to entityLoops,
// which checks the table at the start, then removes the ended answers every 10 minutes
IdempotencyRecords.create().configure({ store: 'main', clockRefreshMs: 0 }).attach();
${CALLER('WalletController, RecordStoreHost', '{}', "MemoryRecordStore.create().clock(() => postgresClock.now()).attach(); locks.attachMemory('main', { memory: { reason: 'an example' } });")}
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
      "A store the platform has none for implements `IdempotencyStore` of `@leyyo/caller-idempotency`: `name` for the logs, `open()` (once, before the first use), `now()` (the store’s clock in milliseconds), `get(key)` (the value and its revision, or `undefined`), `insert(key, value, ttlMs)` when there is none (the new revision, or `undefined` when a live record is there), `update(key, revision, value, ttlMs)` and `remove(key, revision)` only while the revision is the same. Keys are SHA-256 digests in hex, values plain JSON objects the store never reads into; every write is atomic for its key across pods (of many `insert`s one wins), and a record lives `ttlMs` from its last write by the store’s clock, an ended one absent for every method. The contract is that small so a store of records with a revision and an expiry can carry it; a store on a database the record stores already reach needs none of it, `@leyyo/caller-idempotency-records` is a few calls on `@leyyo/record`. `idempotencyStoreSuite(name, open, { ttlMs? })` under `@leyyo/caller-testing/suite` (it needs Vitest) is the suite every store passes; `open` gives `{ store, advance? }`, and without `advance` it waits real time, with records of 600 ms. The application attaches a store of its own with `idempotency.attach('main', store)`. For the tests of an application, `idempotency.attachMemory('main', { clock?, maxRecords? })` keeps the keys in memory (10,000 at most, the oldest goes first) and answers the store, with `size`, `keys()` and `peek(key)` to look at what reached it (`memoryIdempotencyStore()` of `@leyyo/caller-idempotency` makes one without attaching it, e.g. for the suite), and `locks.attachMemory()` of `@leyyo/lock` holds the running calls; between tests `testResets.$testRun()` of `@leyyo/core` forgets the store, so each test attaches its own.",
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
