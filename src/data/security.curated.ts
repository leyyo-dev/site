/**
 * The security page (`/iam/`): what leyyo/security-mono has today, before the IAM of
 * the user's own design: authentication schemes (`@Authenticate` with JWT, API keys), the checks of
 * a token's claims, permissions and roles, record policies and field rules. Each example's code is
 * shown as it is written here and run as it is by `npm run examples:generate security`
 * (`commands/examples.cjs`); its outputs go into `security.generated.json`.
 *
 * Every example attaches its own security provider, as an application does once at startup, and
 * runs in a process of its own (`isolate` of `commands/examples.cjs`): the `security` area holds one
 * provider, and the start checks every security decorator of the process.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const SECURITY_SECTIONS: readonly PiiSink[] = [
  {
    id: 'jwt',
    label: '@Authenticate with a JWT',
    summary:
      'The application attaches one security provider at startup, `JwtSecurityProvider.create().jwt({ issuers, audiences }).attach()`; it answers every security decorator.\n\n**What a token writes.** `@Authenticate` on a controller or a route needs a verified credential; the `jwt` scheme of `@leyyo/security-jwt` reads `Authorization: Bearer`, checks the signature (a key set of the identity provider, or a secret for HS256), `exp`, `iss`, `aud` and `typ`, and writes who calls: `caller.userId` (`sub`), `caller.clientId` (`azp`, else `client_id`), `caller.sessionId` (`sid`), `caller.actorId` (`act.sub`, who acts for the user), the claims (`AUTH_CLAIMS`) and, when `SECURITY_JWT_GROUPS_CLAIM` names a claim, `GROUPS`. Every verified token writes all of them, and a claim the token lacks clears its field (since security-jwt 2.0.15). An HTTP call starts with none, so it shows where a second token is verified in the context of the first: a WebSocket connection that renews its token with another `auth` message (`/websocket/#authentication`). Why clear: before, a renewed token without `sid`, `act`, `azp` or the groups claim kept those of the token before it, so a group taken away, a session ended or an impersonation dropped by the renewal went on for as long as the connection lived. Issuers and audiences are required outside a local run, so a token made for another service never passes.\n\n**Every transport.** The scheme reads the credential from the caller’s request (`CALL_REQUEST` of `@leyyo/core`), so it is the same on every transport: the request of an HTTP or GraphQL call, the upgrade request of a WebSocket connection (verified again for each message), the metadata of a gRPC call, the headers of a broker message and the headers of a queue job (`@leyyo/queue` 2.0.59 or later), both verified when the message or the job is handled. A job with no token or with an expired one is refused and its worker never runs; a job with a valid token runs with `caller.userId` set to the token’s `sub` (/queues/#workers).\n\n**Header only, and failures.** A token is read only from the header, never from the query: the good token sent as `?--authorization=Bearer%20…` is 401 `UnauthorizedError`, as no token at all. Every failure is 401 with its own error, so a front end knows to refresh (`TokenExpiredError`) or to sign in again (`TokenInvalidError`: a token made for another audience, or signed with another secret), and with `WWW-Authenticate: Bearer`, so a client knows how to sign in (RFC 6750).\n\n**Keys, revocation and settings.** The key set of `SECURITY_JWT_JWKS_URL` is fetched with `HttpClient`, kept, fetched again for an unknown `kid` (a key rotation) and used stale while the identity provider is down; past that a token fails with `KeySetUnavailableError` (503, never the token’s fault). Its address is `https://`: an `http://` one off loopback fails the first verification with `leyyo.security.jwt.insecure-jwks-url`, and no exception lets it through (/providers/#transport-exceptions). A provider built on it overrides `isSessionRevoked(sid)` and `isTokenRevoked(jti)` to refuse ended sessions and revoked tokens (`TokenRevokedError`, 401). `.jwt({ ... })` takes the settings of `JwtAuthConfig` in code (`JwtOptions`, over `SECURITY_JWT_*`; the setup collects `JwtSecuritySetupOptions`), and `provider.get(JwtSecurityProvider).verify(token)` verifies a token outside a call.',
    examples: [
      {
        id: 'security-jwt',
        title: 'Only signed-in riders see their rentals',
        intro:
          'The rentals list was open to anyone who guessed the URL. Now the controller asks for a token from Velo’s identity provider and reads who called from `caller`. On this page `sign` stands for the identity provider and `rentals(token)` for the web app calling with that token (both hidden); in the application the provider signs, and the secret or its keys come from the environment.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/rental.controller.ts
import { Field, Output } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { caller } from '@leyyo/caller';
import { Authenticate } from '@leyyo/security';
import { jose, JwtSecurityProvider } from '@leyyo/security-jwt';
import { testKit } from '@leyyo/test'; // hide

// src/main.ts, once at startup: who signs the tokens, and for whom they must be meant
JwtSecurityProvider.create()
  .jwt({ issuers: ['https://id.velo.example'], audiences: ['rentals'] })
  .attach();

class CallerView {
  @Field('leyyo.core.PlainText | undefined')
  userId?: string;

  @Field('leyyo.core.PlainText | undefined')
  clientId?: string;
}

@Controller({ path: '/rentals' })
@Authenticate()
class RentalsController {
  @Get()
  @Output(CallerView)
  list(): CallerView {
    return { userId: caller.userId, clientId: caller.clientId };
  }
}

// .env: SECURITY_JWT_SECRET (the identity provider's key; here a shared secret)
// hide-start
const SECRET = 'velo-rentals-secret-of-32-bytes-at-least';
const app = await testKit.app({ classes: [RentalsController, HttpServerHost], config: { SECURITY_JWT_SECRET: SECRET } });

const sign = (claims: jose.JWTPayload) =>
  new jose.SignJWT({ iss: 'https://id.velo.example', aud: 'rentals', ...claims })
    .setProtectedHeader({ alg: 'HS256', typ: 'at+jwt' })
    .setIssuedAt()
    .setExpirationTime(claims.exp ?? '1h')
    .sign(new TextEncoder().encode(SECRET));
const rentals = (token?: string) =>
  app.inject({ method: 'GET', path: '/rentals', headers: token === undefined ? {} : { authorization: \`Bearer \${token}\` } });
// hide-end
const good = await rentals(await sign({ sub: 'ada', azp: 'velo-web' }));
out('good.body', good.body); // the user and the app the token was given to

const none = await rentals(); // no token at all
out('none.status', none.status);
out('error', (none.body as { name: string }).name);

// A token that ended an hour ago, and one meant for the invoices service
const expired = await rentals(await sign({ sub: 'ada', exp: Math.floor(Date.now() / 1000) - 3600 }));
out('error', (expired.body as { name: string }).name);

const invoices = await rentals(await sign({ sub: 'ada', aud: 'invoices' }));
out('error', (invoices.body as { name: string }).name);
await app.stop(); // hide`,
      },
    ],
    nest: '`@nestjs/passport` with `passport-jwt`, or `@nestjs/jwt` in a guard of your own: the issuer and the audience are options you may leave out, and every failure is the same 401.',
  },
  {
    id: 'provider',
    level: 'scale',
    label: 'The security provider',
    summary:
      'Every security decorator that needs code asks one object, the provider of the `security` area (a `SecurityProvider`), attached once at startup: `JwtSecurityProvider` of `@leyyo/security-jwt` (the `jwt` scheme), or `PlainSecurityProvider` of `@leyyo/security` for a service without JWTs, with the schemes it needs. Its methods are named after the decorators: `schemes()` for `@Authenticate`, `loadPermissions(ctx)` for `@LoadPermissions`, `loadSubject` for `@LoadSubject`, `hasPermission` / `hasRole` / `hasGroup` and their `deny` forms (by default the names in `PERMISSIONS`, `ROLES`, `GROUPS`), `facet` for `@Facet` (closed by default), `recordSubject` for `@AuthorizeQuery` / `@AuthorizeRecord`, `gates()`, `isMachine(claims)`, `verifyBinding(ctx, cnf)`.\n\n**Overriding and adding schemes.** A method without a default must be overridden when its decorator is used, or the start fails (`leyyo.security.provider.missing-hook`); a security decorator without a provider fails it too (`leyyo.security.provider.none`). The callbacks of the decorators are fixed, so the provider is the one way in: an IAM product, or an application that changes one answer, extends the provider and its setup (`SecuritySetup`, `JwtSecuritySetup`). `.security({ defaultSchemes, schemes })` adds schemes (`basicAuth.scheme(verify)`, `apiKeyAuth.scheme(verify)`, or an own `AuthScheme`, `{ extract, verify, challenge? }`) and names those of a bare `@Authenticate()` (`SecurityOptions`; the setup collects `SecuritySetupOptions`).\n\n**The default answers.** The default answers sit in objects of their own that a provider may call too: `permissionEvaluation` (`PermissionEvaluation`), `facetResolution` (`FacetResolution`), `tokenChecks` (`TokenChecks`), `gates`, `recordMarking` (`RecordMarking`) and `recordAccess` (`RecordAccess`, `actionOf(read)` for a `RecordRead` of `query` or `record`). The settings shared by the decorators are `SecurityConfig` (`SECURITY_RESOURCE_ID`, `SECURITY_ACR_LEVELS`, `SECURITY_IS_SUBLESS_MACHINE`).\n\n**Inheritance, not callbacks.** Why one provider, extended by inheritance and never by callbacks: two places that set security can never fight, a decorator never runs code the provider does not know, and the start checks stay exact. A method a decorator needs and the provider lacks (`loadPermissions`, `loadSubject`, `recordSubject`, `verifyBinding`) fails the start, so a missing piece is found before the first caller.\n\n**The start checks.** The start checks (the provider and its hooks, `@Authenticate` and `@LoadPermissions` in the chain of a permission, role or group rule, the ACR levels, the schemes, the gates, the record appliers, `@Authorize` on a write) run over every class loaded at start; a lazy class (`@Lazy()`: a controller, a listener, a worker, a subscriber, a job) loads on its first use, so each check runs again over the classes of every unit loaded after the start (`catalog.onLoaded` of `@leyyo/core`), when its files are imported and before any of its classes is created or called, with the same keys (`leyyo.security.auth.no-authentication`, `.auth.no-grants`, `.provider.none`, `.provider.missing-hook`, `.token.unknown-acr`, `.auth.unknown-scheme`, `.record.no-applier`, `.policy.authorize-write`, `.gate.unknown`).\n\n**A lazy class that fails.** A class that fails one fails closed: the load of its unit fails with the check’s `DeveloperError`, its key kept, logged at `error`, and nothing of the unit is created, so the class never serves; a lazy controller answers that call with the hidden 500 (the key is in the log line `a lazy controller could not be loaded`), a lazy listener fails that try of its message, a lazy job that run, and the next use loads and checks again. `LEYYO_LAZY=off` loads every lazy class before the start, so tests find such a class at start. Two limits remain: a module imported with a plain `import()` after the start, outside the catalog, is not checked, and a `@GateHandler` method of a lazy class registers no gate (register it on a class loaded at start, or with `gates.register`).',
    examples: [
      {
        id: 'security-provider',
        title: 'The returns desk signs in with a desk token, not a JWT',
        intro:
          'The returns desk in Izmir runs an old tablet tool that can only send a fixed header. Instead of giving it a JWT login, the team wrote a scheme of its own on the plain provider: read the header, compare it in constant time (so the time of a refusal tells nothing about the token), and say who the caller is. `returns(token)` stands for the tablet calling (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/main.ts
import { AUTH_CLAIMS, CALL_REQUEST, Field, NoInput, Output, provider, type HandlerContext } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { Authenticate, CredentialsInvalidError, PlainSecurityProvider, secretMatcher } from '@leyyo/security';
import { testKit } from '@leyyo/test'; // hide

const DESK_TOKEN = 'desk-izmir-7f3a91'; // from a secret in the application

// Once at startup: the plain provider with the one scheme of the service.
PlainSecurityProvider.create()
  .security({
    defaultSchemes: ['desk'],
    schemes: {
      desk: {
        extract: (ctx) => ctx.find(CALL_REQUEST)?.headers['desk-token'],
        verify: (token, ctx) => {
          if (!secretMatcher.equals(token, DESK_TOKEN)) throw new CredentialsInvalidError();
          ctx.set(AUTH_CLAIMS, { sub: 'desk-izmir' });
        },
      },
    },
  })
  .attach();

// src/returns/returns-desk.controller.ts
class DeskView {
  @Field('leyyo.core.PlainText')
  sub!: string;
}

@Controller({ path: '/returns' })
@Authenticate()
class ReturnsDeskController {
  @Get()
  @NoInput()
  @Output(DeskView)
  list(_input: undefined, ctx: HandlerContext): DeskView {
    return { sub: String(ctx.get(AUTH_CLAIMS)['sub']) };
  }
}

// hide-start
const app = await testKit.app({ classes: [ReturnsDeskController, HttpServerHost] });
const returns = (deskToken: string) => app.inject({ method: 'GET', path: '/returns', headers: { 'desk-token': deskToken } });
// hide-end
out('provider.report()', provider.report()); // one security provider per process

const desk = await returns(DESK_TOKEN);
out('desk.body', desk.body);

const guess = await returns('guess');
out('guess.status', guess.status);
out('error', (guess.body as { name: string }).name);
await app.stop(); // hide`,
      },
    ],
    nest: 'A Passport strategy per scheme and a guard per check, each set up on its own; nothing says which one answers a decorator, and a guard can be left out.',
  },
  {
    id: 'permissions',
    principles: ['least-privilege'],
    label: 'Permissions, roles and @Public',
    summary:
      "`@LoadPermissions` asks `loadPermissions(ctx)` of the security provider for what IAM grants the caller (`{ permissions, roles, groups }`, or `false` for 403) and writes each list it gets; an application changes the answer by extending the provider, the one way in. `@HasPermission`, `@HasRole`, `@HasGroup` and their `Deny` forms check them. Under `@Resource('rental')` a permission is an action on that resource: `rental:cancel`, or `glo:cancel` for every resource (so `bob` may cancel too, while `cem` with `rental:see` may not); the `@Public` prices answer without a token. `@Public()` drops the rules that ask for a caller (authentication, authorization) of the levels above it, and never a rule that checks the sender by itself (tagged `secures-itself`: `@Signed` of `@leyyo/server`, `@VerifyWebhook` of `@leyyo/webhook-receiver`): it says that no user is needed, not that anyone may call. So under an `@Authenticate` of the whole application, a signed link and a webhook carry `@Public()`, and their signature is still checked; a `@Signed()` or `@VerifyWebhook` on the controller stays on a method marked `@Public()` (core 2.0.277; before, the method’s `@Public()` dropped it and the route was open). A route of such a controller cannot be opened (`@Skip` of it is `leyyo.core.middleware.skip-security` at the start): it goes into a class without the rule, or the rule goes on each route that needs it. Permissions never come from the token, and neither do groups unless `SECURITY_JWT_GROUPS_CLAIM` names a claim.\n\n**Deny rules and names.** A deny rule wins over every grant: `@DenyPermission('read-only')` refuses a caller who holds `glo:read-only`, whatever else it holds. In code `this:<action>` names the project group of the service (`this:set-immutable` is `gateway:set-immutable` in every service of gateway-mono), so the same code runs in each of them; `permissionEvaluation.resolve('this:sync')` gives the full name, from `systemInfo.project` (a `this:` permission without one is a developer error at the start). A running image has no monorepo, so the group comes from `project` of `dist/leyyo.summary.json`, the only file of the build core reads at the start (core 2.0.274): a service built with `@leyyo/build` older than 2.0.68 has no summary, so no group, and its `this:` permissions fail with `leyyo.security.permission.no-project`. The fix is `@leyyo/build` at `^2.0.68` and a rebuild. The default answers compare names (`PermissionScope` is what a check sees of the call); a product overrides `hasPermission`, `hasRole` and `hasGroup` of its provider and `permissionCheck.has(action, resource)` of `@leyyo/core` asks the same answer.\n\n**Authentication in the chain.** Every rule that reads the caller needs `@Authenticate` in its chain (the app’s, the class’s or the method’s): the permission, role and group rules, `@LoadPermissions`, the claim rules, `@RequireScope` and the other token rules. One without it fails the start (`leyyo.security.auth.no-authentication`, naming the class or the method), since an anonymous call would reach it and the route would count as secured. The gates, the skips (`@SkipClaim`, `@SkipTokenCheck`) and the policies (`@LoadSubject`, `@Authorize`, whose subject comes from `loadSubject` of the provider) are left out of this check: a gate may hold on a public route. `@Public` on a method opens it on purpose.\n\n**Loading the grants.** Why `loadPermissions` answers a value instead of writing the call: its answer can be cached and tested as a value. A rule that reads the grants also needs `@LoadPermissions` in its chain, found the same way (since security 2.0.21): without it the start fails with `leyyo.security.auth.no-grants`, because a `@Has*` rule would refuse every caller and, worse, a `@Deny*` rule would let every caller through. The group rules are exempt when the scheme writes the groups from the token (`groupsFromToken()`, true for `JwtSecurityProvider` with `SECURITY_JWT_GROUPS_CLAIM`). After `@LoadPermissions` no list is missing: a list `loadPermissions` leaves out is written empty. So a deny rule never passes on grants that were never loaded: an endpoint deny rule whose default answer meets a signed-in caller whose list was never written throws the developer error `leyyo.security.auth.grants-not-loaded` (500) instead of reading no roles and letting the banned caller through. It stays a loud 500 on purpose: an endpoint rule guards the whole call, and a misconfiguration there must be seen at once (security-d210).\n\n**What a load writes is replaceable.** `@LoadPermissions` and `@LoadSubject` stay checks, but how their answer is written into the call can be replaced, once, during the setup (before the lock): `permissionLoad.setApply((ctx, grants) => ...)` and `subjectLoad.setApply((ctx, subject) => ...)`. A replacement calls `permissionLoad.defaultApply(ctx, grants)` (`subjectLoad.defaultApply`) to keep what the rules read (`PERMISSIONS`, `ROLES`, `GROUPS`, `SUBJECT`) and writes more, the roles of a tenant for one; one that leaves a key out leaves its rules without it. In an isolated worker only the standard keys cross, and the worker applies the carried grants through its own apply, the default one: to have the same keys on both threads, put the `setApply` call in a module of its own (`src/security/apply.ts`), imported both by the setup and by the module of the isolated class, and keep the apply a function of the grants alone.\n\n**Names the compiler knows.** A misspelt `@HasRole('admn')` starts and refuses every caller. An application that knows its names declares them once in `SecurityNames` by declaration merging (`roles`, `groups`, each alone if it likes), and a name that is not one of them does not compile (TS2345; for an application on the package since `@leyyo/security` 2.0.61, whose published types before took any text) in `@HasRole`, `@DenyRole`, `@HasGroup` and `@DenyGroup`; without it every text is taken, as for names an IAM brings. The check is the compiler’s only: a name built at run time is the developer’s to keep right.",
    examples: [
      {
        id: 'security-permissions',
        title: 'Only the people who may cancel rentals can cancel them',
        intro:
          'Support agents could cancel any rental, and so could anyone with a token. Permissions are not in the token (they change too often, and a token lives an hour): the provider asks IAM for them on each call; here a map stands for IAM. `cancel(user)` stands for that user’s app calling with a token the identity provider signed (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/security/velo-security.provider.ts
import { caller } from '@leyyo/caller';
import { Get, Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { Authenticate, HasPermission, LoadPermissions, Public, Resource, type CallerGrants } from '@leyyo/security';
import { jose, JwtSecurityProvider, JwtSecuritySetup } from '@leyyo/security-jwt';
import { testKit } from '@leyyo/test'; // hide

const granted: Record<string, string[]> = {
  ada: ['rental:cancel'],
  bob: ['glo:cancel'],
  cem: ['rental:see'],
};

// The provider of the application: the JWT scheme, and where the permissions of a caller come from.
class VeloSecurityProvider extends JwtSecurityProvider {
  static override create(name?: string): JwtSecuritySetup<VeloSecurityProvider> {
    return new JwtSecuritySetup(name, (o, n) => new VeloSecurityProvider(n, o, 'velo'));
  }

  override loadPermissions(): CallerGrants {
    return { permissions: granted[caller.userId ?? ''] ?? [] }; // a product asks its IAM
  }
}

// src/main.ts, once at startup
VeloSecurityProvider.create()
  .jwt({ issuers: ['https://id.velo.example'], audiences: ['rentals'] })
  .attach();

// src/rentals/rental.controller.ts
@Controller({ path: '/rentals' })
@Resource('rental')
@Authenticate()
@LoadPermissions()
class RentalsController {
  @Post('/cancel')
  @HasPermission('cancel') // rental:cancel under @Resource('rental'), or glo:cancel
  cancel(): void {}

  @Get('/prices')
  @Public()
  prices(): void {}
}

// .env: SECURITY_JWT_SECRET (the identity provider's key; here a shared secret)
// hide-start
const SECRET = 'velo-rentals-secret-of-32-bytes-at-least';
const tokenOf = (sub: string) =>
  new jose.SignJWT({ sub, iss: 'https://id.velo.example', aud: 'rentals' })
    .setProtectedHeader({ alg: 'HS256', typ: 'at+jwt' })
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(new TextEncoder().encode(SECRET));
const app = await testKit.app({ classes: [RentalsController, HttpServerHost], config: { SECURITY_JWT_SECRET: SECRET } });
const cancel = async (user: string) =>
  app.inject({ method: 'POST', path: '/rentals/cancel', headers: { authorization: \`Bearer \${await tokenOf(user)}\` } });
// hide-end
const byAda = await cancel('ada');
out('byAda.status', byAda.status);

const byCem = await cancel('cem'); // may only see rentals
out('byCem.status', byCem.status);
out('error', (byCem.body as { name: string }).name);
await app.stop(); // hide`,
      },
      {
        id: 'security-roles',
        title: 'Retiring and repairing bikes in the workshop',
        intro:
          'The workshop has four people: Eda manages the fleet, Can too but as a contractor, Ali is a mechanic, Ece a trainee whose access was set to read-only after a bad week. A deny rule wins over every grant, so taking something back is one rule, not a hunt through roles. `post(path, user)` stands for that person’s app (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/workshop/bike.controller.ts
import { caller } from '@leyyo/caller';
import { Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { Authenticate, DenyGroup, DenyPermission, DenyRole, HasGroup, HasPermission, HasRole, LoadPermissions, Resource, type CallerGrants } from '@leyyo/security';
import { jose, JwtSecurityProvider, JwtSecuritySetup } from '@leyyo/security-jwt';
import { testKit } from '@leyyo/test'; // hide

const iam: Record<string, CallerGrants> = {
  eda: { roles: ['fleet-manager'], groups: ['staff'], permissions: ['bike:repair'] },
  can: { roles: ['fleet-manager'], groups: ['contractors'], permissions: [] },
  ali: { roles: ['mechanic'], groups: ['workshop'], permissions: ['bike:repair'] },
  ece: { roles: ['trainee'], groups: ['workshop'], permissions: ['bike:repair', 'glo:read-only'] },
};

class WorkshopSecurityProvider extends JwtSecurityProvider {
  static override create(name?: string): JwtSecuritySetup<WorkshopSecurityProvider> {
    return new JwtSecuritySetup(name, (o, n) => new WorkshopSecurityProvider(n, o, 'workshop'));
  }

  override loadPermissions(): CallerGrants {
    return iam[caller.userId ?? ''] ?? {};
  }
}

WorkshopSecurityProvider.create()
  .jwt({ issuers: ['https://id.velo.example'], audiences: ['rentals'] })
  .attach();

@Controller({ path: '/bikes' })
@Resource('bike')
@Authenticate()
@LoadPermissions()
class BikesController {
  @Post('/retire')
  @HasRole('fleet-manager')
  @DenyGroup('contractors')
  retire(): void {}

  @Post('/repair')
  @HasGroup('workshop')
  @HasPermission('repair')
  @DenyRole('trainee')
  @DenyPermission('read-only')
  repair(): void {}
}

// .env: SECURITY_JWT_SECRET (the identity provider's key; here a shared secret)
// hide-start
const SECRET = 'velo-rentals-secret-of-32-bytes-at-least';
const tokenOf = (sub: string) =>
  new jose.SignJWT({ sub, iss: 'https://id.velo.example', aud: 'rentals' })
    .setProtectedHeader({ alg: 'HS256', typ: 'at+jwt' })
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(new TextEncoder().encode(SECRET));
const app = await testKit.app({ classes: [BikesController, HttpServerHost], config: { SECURITY_JWT_SECRET: SECRET } });
const post = async (path: string, user: string) =>
  app.inject({ method: 'POST', path, headers: { authorization: \`Bearer \${await tokenOf(user)}\` } });
// hide-end
out('eda retires', (await post('/bikes/retire', 'eda')).status);
out('can retires', (await post('/bikes/retire', 'can')).status);
out('ali repairs', (await post('/bikes/repair', 'ali')).status);
out('ece repairs', (await post('/bikes/repair', 'ece')).status);
await app.stop(); // hide`,
      },
      {
        id: 'security-no-authentication',
        title: 'A scope rule on a route that never asks who calls',
        intro:
          'Someone added `@RequireScope` to the fleet API and forgot `@Authenticate`. Without a caller there is no token to read the scope from, and the route would count as secured while anyone gets in, so the start stops and names the place. The opening hours are a gate, which reads no caller, so it may stand on a public route. `start()` stands for the service starting (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/fleet/fleet.controller.ts
import type { DeveloperError } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { Gate, gates, RequireScope } from '@leyyo/security';
import { JwtSecurityProvider } from '@leyyo/security-jwt';
import { testKit } from '@leyyo/test'; // hide

JwtSecurityProvider.create()
  .jwt({ issuers: ['https://id.velo.example'], audiences: ['rentals'] })
  .attach();
gates.register('open-hours', () => true);

@Controller({ path: '/fleet' })
class FleetController {
  @Get('/bikes')
  @RequireScope('fleet.read')
  bikes(): void {}

  @Get('/stations')
  @Gate('open-hours')
  stations(): void {}
}

const start = () => testKit.app({ classes: [FleetController, HttpServerHost], config: { SECURITY_JWT_SECRET: 'velo-rentals-secret-of-32-bytes-at-least' } }); // hide
try {
  await start();
} catch (e) {
  const error = e as DeveloperError;
  out('code', error.code);
  out('where', error.params['where']);
  out('rule', error.params['rule']);
}`,
      },
    ],
    nest: 'A `RolesGuard` of your own with `Reflector` and `@Roles(...)`; whether a route was meant to be open or forgotten is not checked.',
  },
  {
    id: 'unsecured',
    principles: ['secure-by-default', 'fail-fast'],
    label: 'A route that says nothing, and the environment',
    summary:
      'Every route says who may call it: a security rule in its chain (the app’s, the class’s or the method’s), or `@Public` when it is open on purpose. One that says neither is a developer warning at the start (`leyyo.server.route.unsecured` of `@leyyo/server`, in every environment), and where the environment is production or staging it is closed too: it answers every call with the developer error `leyyo.http.unsecured-route` (500, logged as an error, each answer with the correlation id of its own request), so a forgotten `@Authenticate` never ships an open route; the other routes run as usual. The environment is `deployment.environment` of `@leyyo/core`: `DEPLOY_ENV`, else `NODE_ENV`, and `production` until one of them says otherwise. A process that states nothing outside Kubernetes keeps the conveniences of a developer machine but not its openings: its routes without security stay closed, the metrics, the API document and GraphQL introspection need their tokens, and its start logs a warning, `DEPLOY_ENV is not set: the security checks act as in production`. In a pod an unstated environment fails the start (`leyyo.core.environment.unset`). `DEPLOY_ENV=development` (which `npm run dev` of `leyyo new` sets) or `test` turns the closing into the warning only; `SERVER_SHOULD_CLOSE_UNSECURED_ROUTES=false` keeps such routes open in production too, with the warning, for a service that has not marked its routes yet. A controller that decides itself who may call it says so with `@Controller({ hasOwnSecurity: true })`: its routes are neither told of nor closed, and an app-wide security still applies (in an application use `@Public()`). Leyyo’s own controllers (health, metrics, bulk, cqrs, scheduler) state it; since `@leyyo/server` 2.0.157 only that option leaves a controller out of the check, no longer its name (`leyyo.*`) or its file. Upgrade `@leyyo/app-infra` to 2.0.42, `@leyyo/app-bulk` to 2.0.24, `@leyyo/cqrs-http` to 2.0.18 and `@leyyo/scheduler-http` to 2.0.30 with it: in production the routes of older ones are closed (500), so the probes fail. The usual setup secures the whole app once, `pipeline.use(registry.get(Authenticate))`: every controller and route inherits it, and only the routes open to everyone take `@Public()`, on the class or on the method, which drops the security of its ancestors. There is no app-wide `@Public`, so a forgotten route stays closed instead of open. `leyyo g controller --public` and `leyyo g resource --public` write `@Public()` on the controller; without the flag the generated controller keeps a line above its class, `// TODO(leyyo): say who may call these routes: @Public() or a security rule`, and the generator notes that the routes are closed in production until something says who may call them, and names the three ways: a security middleware for the app, one on the class, or `@Public()`.',
    examples: [
      {
        id: 'security-unsecured',
        title: 'The price list nobody marked',
        intro:
          'A new route went out without `@Authenticate` and without `@Public`: nobody had decided. Wherever the environment is production, staging or not stated, such a route is closed, so a forgotten decorator never ships an open route; only a developer machine that says so keeps it open, with a warning. The same controller starts twice here; `start(config)` and `get(app, path)` stand for the service and a browser (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/prices/price.controller.ts
import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { Public } from '@leyyo/security';
import { JwtSecurityProvider } from '@leyyo/security-jwt';
import { testKit } from '@leyyo/test'; // hide

@Controller({ path: '/prices' })
class PricesController {
  @Get('/bikes')
  bikes(): void {}

  @Get('/scooters')
  @Public()
  scooters(): void {}
}

// hide-start
const start = (config: Record<string, string>) => {
  JwtSecurityProvider.create()
    .jwt({ issuers: ['https://id.velo.example'], audiences: ['rentals'] })
    .attach(); // once at startup; here once per start, since a stop detaches it
  return testKit.app({ classes: [PricesController, HttpServerHost], config: { SECURITY_JWT_SECRET: 'velo-rentals-secret-of-32-bytes-at-least', ...config } });
};
const get = async (app: Awaited<ReturnType<typeof start>>, path: string) => (await app.inject({ method: 'GET', path })).status;
// hide-end

// DEPLOY_ENV not set
const unstated = await start({});
out('bikes', await get(unstated, '/prices/bikes')); // closed: the developer error, logged
out('scooters', await get(unstated, '/prices/scooters')); // @Public: open on purpose
await unstated.stop(); // hide

// DEPLOY_ENV=development, on a laptop
const developer = await start({ DEPLOY_ENV: 'development' });
out('bikes', await get(developer, '/prices/bikes'));
await developer.stop(); // hide`,
      },
      {
        id: 'security-app-wide',
        title: 'The whole app closed once, two routes opened on purpose',
        intro:
          'Nobody wants to remember `@Authenticate` on every new controller. The service asks for a signed-in caller once, for the whole app, and the price list and the station map say that they are open. A route somebody adds later is closed without a word. `get(path)` stands for a browser without a token (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/main.ts
import { pipeline, registry } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { Authenticate, Public } from '@leyyo/security';
import { JwtSecurityProvider } from '@leyyo/security-jwt';
import { testKit } from '@leyyo/test'; // hide

JwtSecurityProvider.create()
  .jwt({ issuers: ['https://id.velo.example'], audiences: ['rentals'] })
  .attach();

pipeline.use(registry.get(Authenticate)); // every route asks for a signed-in caller

// src/rentals/rental.controller.ts
@Controller({ path: '/rentals' })
class RentalController {
  @Get()
  list(): void {}

  @Get('/prices')
  @Public()
  prices(): void {}
}

// src/stations/station.controller.ts
@Controller({ path: '/stations' })
@Public()
class StationController {
  @Get()
  map(): void {}
}

// hide-start
const app = await testKit.app({ classes: [RentalController, StationController, HttpServerHost], config: { SECURITY_JWT_SECRET: 'velo-rentals-secret-of-32-bytes-at-least' } });
const get = async (path: string) => (await app.inject({ method: 'GET', path })).status;
// hide-end
out('GET /rentals', await get('/rentals')); // inherits the app's rule
out('GET /rentals/prices', await get('/rentals/prices')); // open on the method
out('GET /stations', await get('/stations')); // open on the class
await app.stop(); // hide`,
      },
    ],
    nest: 'A route without a guard is open, in every environment. A global guard (`APP_GUARD`) gives the same default, everything closed and `@Public()` opening routes one by one, but `@Public()` is a metadata key of your own that the guard reads, and without that guard a forgotten route is open.',
  },
  {
    id: 'claims',
    label: 'What the token itself must say',
    summary:
      "Rules on the claims of the verified credential, each 403 with its own error (`ClaimRequiredError`, `ClaimDeniedError`) and the claim’s name, never its value: `@AllowClaim('tier', 'gold')`, `@DenyClaim`, `@RequireClaim`, `@CheckClaim(name, fn)` (only `true` from `fn` passes, so a test that answers a length or a promise refuses the call; an `async` test is a developer error where the decorator is written, `leyyo.security.claim.async-test`); values are compared strictly, a list claim matches when one element does, dotted names reach nested claims, and `claimTexts.of(value)` reads the text values of a claim the way the checks do (schemes use it for their own claims); and token checks for the rest of the standards: a user’s or a machine’s token (`@DenyM2m`, `@RequireM2m`), the strength of the sign-in (`@RequireAcr`, `@RequireAmr('mfa')`), its age (`@MaxAuthAge`), a delegated token (`@DenyDelegation`), a bound token (DPoP, mTLS).",
    examples: [
      {
        id: 'security-claims',
        title: 'Long rentals for gold members who signed in with MFA',
        intro:
          'A week-long rental is worth a stolen account, so product asked for two things the token already says: the rider’s tier, and that the sign-in used a second factor. And no service may book one on a rider’s behalf. Each refusal names the rule, never the claim’s value. `book(claims)` stands for the app calling with a token carrying those claims (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/rentals/long-rental.controller.ts
import { Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { AllowClaim, Authenticate, DenyM2m, RequireAmr } from '@leyyo/security';
import { jose, JwtSecurityProvider } from '@leyyo/security-jwt';
import { testKit } from '@leyyo/test'; // hide

JwtSecurityProvider.create()
  .jwt({ issuers: ['https://id.velo.example'], audiences: ['rentals'] })
  .attach();

@Controller({ path: '/long-rentals' })
@Authenticate()
class LongRentalsController {
  @Post()
  @AllowClaim('tier', 'gold', 'platinum')
  @RequireAmr('mfa')
  @DenyM2m()
  book(): void {}
}

// .env: SECURITY_JWT_SECRET (the identity provider's key; here a shared secret)
// hide-start
const SECRET = 'velo-rentals-secret-of-32-bytes-at-least';
const tokenOf = (claims: jose.JWTPayload) =>
  new jose.SignJWT({ iss: 'https://id.velo.example', aud: 'rentals', ...claims })
    .setProtectedHeader({ alg: 'HS256', typ: 'at+jwt' })
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(new TextEncoder().encode(SECRET));
const app = await testKit.app({ classes: [LongRentalsController, HttpServerHost], config: { SECURITY_JWT_SECRET: SECRET } });
const book = async (claims: jose.JWTPayload) => {
  const answer = await app.inject({ method: 'POST', path: '/long-rentals', headers: { authorization: \`Bearer \${await tokenOf(claims)}\` } });
  return answer.status < 400 ? answer.status : (answer.body as { name: string }).name;
};
// hide-end
out('gold, MFA', await book({ sub: 'ada', azp: 'velo-web', tier: 'gold', amr: ['pwd', 'mfa'] }));
out('silver, MFA', await book({ sub: 'ada', azp: 'velo-web', tier: 'silver', amr: ['pwd', 'mfa'] }));
out('gold, password only', await book({ sub: 'ada', azp: 'velo-web', tier: 'gold', amr: ['pwd'] }));
out('a service', await book({ sub: 'billing', azp: 'billing', tier: 'gold', amr: ['mfa'] }));
await app.stop(); // hide`,
      },
      {
        id: 'security-claims-test',
        title: 'A claim check that answered a number',
        intro:
          'The scooter route checked the licences claim with `(v: any) => v.length`, and riders with licences were refused. The check counts only `true` as a pass, so `2` is a refusal, never a lucky truthy value. `scooters(path)` stands for the app (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/scooters/scooter.controller.ts
import { Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { Authenticate, CheckClaim } from '@leyyo/security';
import { jose, JwtSecurityProvider } from '@leyyo/security-jwt';
import { testKit } from '@leyyo/test'; // hide

JwtSecurityProvider.create()
  .jwt({ issuers: ['https://id.velo.example'], audiences: ['rentals'] })
  .attach();

@Controller({ path: '/scooters' })
@Authenticate()
class ScootersController {
  @Post('/loose')
  @CheckClaim('licences', (v: any) => v.length) // 2 is not true
  loose(): void {}

  @Post('/strict')
  @CheckClaim('licences', (v) => Array.isArray(v) && v.length > 0)
  strict(): void {}
}

// .env: SECURITY_JWT_SECRET (the identity provider's key; here a shared secret)
// hide-start
const SECRET = 'velo-rentals-secret-of-32-bytes-at-least';
const tokenOf = (claims: jose.JWTPayload) =>
  new jose.SignJWT({ sub: 'ada', iss: 'https://id.velo.example', aud: 'rentals', ...claims })
    .setProtectedHeader({ alg: 'HS256', typ: 'at+jwt' })
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(new TextEncoder().encode(SECRET));
const app = await testKit.app({ classes: [ScootersController, HttpServerHost], config: { SECURITY_JWT_SECRET: SECRET } });
const headers = { authorization: \`Bearer \${await tokenOf({ licences: ['AM', 'B'] })}\` };
const scooters = (path: string) => app.inject({ method: 'POST', path, headers });
// hide-end
const loose = await scooters('/scooters/loose');
out('loose.status', loose.status);
out('error', (loose.body as { name: string }).name);

const strict = await scooters('/scooters/strict');
out('strict.status', strict.status);
await app.stop(); // hide`,
      },
    ],
    nest: 'A guard of your own reads `request.user` and compares the claims; `acr`, `amr` and machine tokens have no helpers.',
  },
  {
    id: 'token-checks',
    level: 'scale',
    label: 'Rules on the token: issuer, audience, client, scope and more',
    summary:
      "Each rule names one claim of the verified token and fails with its own error. `@CheckIssuer(...)` and `@CheckAudience(...)` narrow `iss` and `aud` for a route (401); `@RequireScope('fleet.read')` asks for an OAuth2 scope in `scope` (space separated) or `scp` (403 `ForbiddenError` without it, stacked decorators all pass); a payout token of the partner issuer is 401 by `@CheckIssuer`, and the billing service’s own token passes the sync. The token checks of the standards, each 403: `@AllowOwnAudience()` (`aud` names this service, `SECURITY_RESOURCE_ID`, `AudienceNotAllowedError`), `@AllowClient(...)` (`azp` or `client_id`, `ClientNotAllowedError`), `@DenyM2m()` / `@RequireM2m()` (a user's or a machine's token, `MachineTokenDeniedError` / `UserTokenDeniedError`; a machine token is one whose `sub` is its client, `isMachine` of the provider, `tokenChecks.isMachine`), `@AllowM2m()` (a machine token passes the permission, role and group rules), `@DenyDelegation()` (no `act`, RFC 8693, `DelegationDeniedError`), `@RequireAcr('high')` (`acr` at least this level of `SECURITY_ACR_LEVELS`, `AuthLevelTooLowError`), `@RequireAmr(...)` (`AuthMethodRequiredError`), `@MaxAuthAge(seconds)` (`auth_time`, `AuthTooOldError`), `@RequireBoundToken()` (`cnf` with a DPoP or mTLS proof that `verifyBinding` of the provider checks, `TokenNotBoundError`) and `@RequireAuthorizationDetails('payment_initiation')` (RFC 9396, `AuthorizationDetailsRequiredError`). On a method `@SkipTokenCheck('client', 'acr')` cancels families of the class (`TokenCheckFamily`: `audience`, `client`, `machine`, `delegation`, `acr`, `amr`, `auth-time`, `bound`, `authorization-details`) and `@SkipClaim('tier')` the class rule of one claim. A rule that cannot hold is refused at the start: `@AllowM2m` or `@RequireM2m` next to `@RequireAcr`, an unknown `acr` level.",
    examples: [
      {
        id: 'security-token-checks',
        title: 'One fleet API, three kinds of callers',
        intro:
          'The fleet API serves Velo’s web app, the partner Bikemap and the billing service. Each route says what the token must hold, and each refusal below names the rule that answered: an unknown app, a sign-in too old for a payout, a support agent acting for a rider, a person on a machine-only route. `call(method, path, claims)` stands for a caller with such a token (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/fleet/fleet.controller.ts
import { Get, Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { AllowClaim, AllowClient, AllowOwnAudience, Authenticate, CheckIssuer, DenyDelegation, MaxAuthAge, RequireAcr, RequireAuthorizationDetails, RequireM2m, RequireScope, SkipClaim, SkipTokenCheck } from '@leyyo/security';
import { jose, JwtSecurityProvider } from '@leyyo/security-jwt';
import { testKit } from '@leyyo/test'; // hide

JwtSecurityProvider.create()
  .jwt({ issuers: ['https://id.velo.example', 'https://partners.velo.example'], audiences: ['fleet'] })
  .attach();

@Controller({ path: '/fleet' })
@Authenticate()
@AllowOwnAudience()
@AllowClient('velo-web', 'bikemap', 'billing')
@AllowClaim('tier', 'gold')
class FleetController {
  @Get('/bikes')
  @RequireScope('fleet.read')
  @SkipClaim('tier')
  bikes(): void {}

  @Post('/payouts')
  @CheckIssuer('https://id.velo.example')
  @RequireAcr('high')
  @MaxAuthAge(300)
  @DenyDelegation()
  @RequireAuthorizationDetails('payment_initiation')
  payout(): void {}

  @Post('/sync')
  @RequireM2m()
  @SkipTokenCheck('client')
  @SkipClaim('tier')
  sync(): void {}
}

// .env: SECURITY_JWT_SECRET, SECURITY_RESOURCE_ID=fleet (this service's own audience)
// hide-start
const SECRET = 'velo-rentals-secret-of-32-bytes-at-least';
const tokenOf = (claims: jose.JWTPayload) =>
  new jose.SignJWT({ iss: 'https://id.velo.example', aud: 'fleet', ...claims })
    .setProtectedHeader({ alg: 'HS256', typ: 'at+jwt' })
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(new TextEncoder().encode(SECRET));
const app = await testKit.app({ classes: [FleetController, HttpServerHost], config: { SECURITY_JWT_SECRET: SECRET, SECURITY_RESOURCE_ID: 'fleet' } });
const call = async (method: 'GET' | 'POST', path: string, claims: jose.JWTPayload) => {
  const answer = await app.inject({ method, path, headers: { authorization: \`Bearer \${await tokenOf(claims)}\` } });
  return answer.status < 400 ? answer.status : (answer.body as { name: string }).name;
};
// hide-end
const now = Math.floor(Date.now() / 1000);
const ada = { sub: 'ada', azp: 'velo-web', tier: 'gold' };
const payout = { ...ada, acr: 'high', auth_time: now - 60, authorization_details: [{ type: 'payment_initiation' }] };

out('bikes', await call('GET', '/fleet/bikes', { ...ada, scope: 'fleet.read profile' }));
out('bikes, unknown client', await call('GET', '/fleet/bikes', { ...ada, azp: 'scraper', scope: 'fleet.read' }));
out('payout', await call('POST', '/fleet/payouts', payout));
out('payout, signed in an hour ago', await call('POST', '/fleet/payouts', { ...payout, auth_time: now - 3600 }));
out('payout, by a support agent', await call('POST', '/fleet/payouts', { ...payout, act: { sub: 'support-7' } }));
out('sync, by ada', await call('POST', '/fleet/sync', ada));
await app.stop(); // hide`,
      },
    ],
    nest: 'Each check is a guard of your own over `request.user`: the client, the scope, `acr`, `auth_time`, `act` and RFC 9396 details have no helpers, and a skipped check is an `if` in the guard.',
  },
  {
    id: 'gates',
    level: 'scale',
    label: 'Gates: named conditions of a call',
    summary:
      "A gate is a named condition of the call (work hours, a recent MFA, a second approver), never free code in the data. `@GateHandler('work-hours')` on a public method of an injectable registers it at the start, or `gates.register(name, check)` in code (`GateCheck`, given a `GateQuestion`: the gate, the action, the resource and the `scope` of the call, which reads `AUTH_CLAIMS`, `PERMISSIONS` and the rest by token). `@Gate('work-hours', 'mfa-recent')` runs gates on an endpoint after the permissions are loaded; all must pass, else `GateClosedError` (403) naming the first closed one. A grant of IAM may carry gates too: the provider's evaluator asks `gates.passes(names, scope, action, resource)` for each allowing grant, and the provider can give gates of its own (`gates()`). A gate is synchronous: it reads the call, it never waits for a service, and only `true` lets it pass (a truthy `1` or `'yes'` closes it). What it needs from outside is loaded into the call before the gates run, by an enricher or `@LoadPermissions`. An `async` check is a developer error, `leyyo.security.gate.async`, where it can first be seen: `gates.register` refuses an `async` function, an `async` `@GateHandler` method fails the start, and a plain function that answers a promise anyway fails the call when it is asked (500, never a pass). An unknown gate fails the start for `@Gate` (`leyyo.security.gate.unknown`). A gate reads no caller, so it may stand on a route without `@Authenticate`: a route open to everyone in work hours. Why only `true` opens a gate: a check written in JavaScript or behind a cast can answer `1`, a length or a promise, and none of those may open a route by accident. Why synchronous: a gate reads what the call already holds, so the decision never waits on another service.",
    examples: [
      {
        id: 'security-gates',
        title: 'Refunds only in work hours, and only after a fresh MFA',
        intro:
          'Finance asked that refunds happen only when someone is there to notice, and only right after a second-factor sign-in. Neither is a permission; each is a named condition of the call, a gate. One is a method of an injectable, the other registered in code; the clock is set by the example. `refund(claims)` stands for the support tool calling (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/refunds/shop.gates.ts
import { AUTH_CLAIMS, Injectable } from '@leyyo/core';
import { Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { Authenticate, Gate, GateHandler, gates, type GateQuestion } from '@leyyo/security';
import { jose, JwtSecurityProvider } from '@leyyo/security-jwt';
import { testKit } from '@leyyo/test'; // hide

JwtSecurityProvider.create()
  .jwt({ issuers: ['https://id.velo.example'], audiences: ['rentals'] })
  .attach();

let hour = 10; // the clock of the example

@Injectable()
class ShopGates {
  @GateHandler('work-hours')
  workHours(_question: GateQuestion): boolean {
    return hour >= 9 && hour < 18;
  }
}
gates.register('mfa-recent', (question) => {
  const claims = question.scope.find(AUTH_CLAIMS) ?? {};
  const amr = Array.isArray(claims['amr']) ? claims['amr'] : [];
  return amr.includes('mfa') && Number(claims['auth_time']) > Date.now() / 1000 - 900;
});

// src/refunds/refund.controller.ts
@Controller({ path: '/refunds' })
@Authenticate()
class RefundsController {
  @Post()
  @Gate('work-hours', 'mfa-recent')
  refund(): void {}
}

// .env: SECURITY_JWT_SECRET (the identity provider's key; here a shared secret)
// hide-start
const SECRET = 'velo-rentals-secret-of-32-bytes-at-least';
const tokenOf = (claims: jose.JWTPayload) =>
  new jose.SignJWT({ sub: 'desk-1', iss: 'https://id.velo.example', aud: 'rentals', ...claims })
    .setProtectedHeader({ alg: 'HS256', typ: 'at+jwt' })
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(new TextEncoder().encode(SECRET));
const app = await testKit.app({ classes: [ShopGates, RefundsController, HttpServerHost], config: { SECURITY_JWT_SECRET: SECRET } });
// hide-end
const fiveMinutesAgo = Math.floor(Date.now() / 1000) - 300;
const refund = async (claims: jose.JWTPayload) => // hide
  app.inject({ method: 'POST', path: '/refunds', headers: { authorization: \`Bearer \${await tokenOf(claims)}\` } }); // hide

const morning = await refund({ amr: ['pwd', 'mfa'], auth_time: fiveMinutesAgo });
out('morning.status', morning.status);

const password = await refund({ amr: ['pwd'], auth_time: fiveMinutesAgo });
out('at 10, a password only', (password.body as { params: { gate: string } }).params.gate);

hour = 22; // after closing time
const night = await refund({ amr: ['pwd', 'mfa'], auth_time: fiveMinutesAgo });
out('night.status', night.status);
out('error', (night.body as { name: string }).name);
out('gate', (night.body as { params: { gate: string } }).params.gate);

out('gates.names()', gates.names());
await app.stop(); // hide`,
      },
      {
        id: 'security-gates-sync',
        title: 'A gate that wanted to ask the database',
        intro:
          'Someone wrote a gate that checks for free bikes with a query. A gate reads only what the call already holds, because it runs on every call and must not wait; an `async` gate would answer a promise, which is not `true`. So the start refuses it, and the free bikes are loaded into the call before the gates run (an enricher or `@LoadPermissions`). `start()` stands for the service starting (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/rentals/rental.gates.ts
import { type DeveloperError, Injectable } from '@leyyo/core';
import { Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { Authenticate, Gate, GateHandler } from '@leyyo/security';
import { JwtSecurityProvider } from '@leyyo/security-jwt';
import { testKit } from '@leyyo/test'; // hide

JwtSecurityProvider.create()
  .jwt({ issuers: ['https://id.velo.example'], audiences: ['rentals'] })
  .attach();

const freeBikes = async () => 3; // a query of the store

@Injectable()
class RentalGates {
  @GateHandler('bike-free')
  async bikeFree(): Promise<boolean> {
    return (await freeBikes()) > 0;
  }
}

@Controller({ path: '/rentals' })
@Authenticate()
class RentalsController {
  @Post()
  @Gate('bike-free')
  start(): void {}
}

const start = () => testKit.app({ classes: [RentalGates, RentalsController, HttpServerHost], config: { SECURITY_JWT_SECRET: 'velo-rentals-secret-of-32-bytes-at-least' } }); // hide
try {
  await start();
} catch (e) {
  out('code', (e as DeveloperError).code);
}`,
      },
    ],
    nest: 'A guard per condition, written and wired by hand; a condition that a grant of IAM should carry has no place to live.',
  },
  {
    id: 'policies',
    principles: ['least-privilege'],
    label: 'Record policies',
    summary:
      "Rules on a record, not on a route: a `@Policy(Rental)` class has `@Allow` and `@Deny` methods per action; one allow is enough, a deny wins over every allow, and no matching rule denies. `policy.can`, `policy.filter` and `policy.authorize` ask it in code (`policy` is the `PolicyEngine`, `policy.for(Rental)` a `PolicyView`); `@Authorize('read')` checks what a handler returns, a list filtered or, with `{ list: 'deny' }`, refused as a whole (`AuthorizeOptions`, `record` for plain objects); a list answer `{ items, pagination }` then says `more` instead of a `total` that would count hidden records. Who acts is the subject (`PolicySubject`), loaded per call by `@LoadSubject` from `loadSubject(ctx)` of the provider and kept in `SUBJECT`. `@Authorize` checks after the handler ran, so it is only for reads: on a `POST`, `PUT`, `PATCH` or `DELETE`, a mutation or a listener the start fails (`leyyo.security.policy.authorize-write`); check before the write there (`@AuthorizeRecord`, or `policy.authorize` in the handler). Lists that must keep `limit`, `offset` and `total` right are filtered in the query instead (`@AuthorizeQuery`, below).",
    examples: [
      {
        id: 'security-policies',
        title: 'Riders see their own rentals, and nobody changes a closed one',
        intro:
          'A rider could open another rider’s rental by changing the id in the URL. Who may do what with one record is a policy next to the record’s class: allow rules, and deny rules that win, such as “a closed rental is never changed”, even for staff. The subject (who acts) comes from the code here; on a route `@LoadSubject` gives it.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/rental.policy.ts
import { Allow, Deny, Policy, policy, PolicyDeniedError } from '@leyyo/security';

class Rental {
  constructor(
    readonly id: string,
    readonly riderId: string,
    readonly status: 'open' | 'closed' = 'open',
  ) {}
}
interface Rider {
  readonly userId: string;
  readonly isStaff?: boolean;
}

@Policy(Rental)
class RentalPolicy {
  @Allow('read', 'update')
  rider(rental: Rental, who: Rider): boolean {
    return rental.riderId === who.userId;
  }
  @Allow('read', 'update', 'delete')
  staff(_rental: Rental, who: Rider): boolean {
    return who.isStaff === true;
  }
  @Deny('update', 'delete')
  closed(rental: Rental): boolean {
    return rental.status === 'closed';
  }
}

// src/rentals/rental.service.ts
const ada: Rider = { userId: 'ada' };
const desk: Rider = { userId: 'desk-1', isStaff: true };
const rentals = [new Rental('r-1', 'ada'), new Rental('r-2', 'bob'), new Rental('r-3', 'ada', 'closed')];

const readable = await policy.filter('read', rentals, ada);
out('ada reads', readable.map((r) => r.id));
out('the desk reads', (await policy.filter('read', rentals, desk)).map((r) => r.id));

out('ada updates her open rental', await policy.can('update', rentals[0], ada));
out('ada updates her closed rental', await policy.can('update', rentals[2], ada));
out('the desk deletes a closed rental', await policy.can('delete', rentals[2], desk));

try {
  await policy.authorize('update', rentals[1], ada);
} catch (e) {
  if (e instanceof PolicyDeniedError) out('params', e.params);
}
void RentalPolicy; // hide`,
      },
      {
        id: 'security-authorize',
        title: 'The same policy on the trips routes',
        intro:
          "On a route the policy needs no code in the handler: `@Authorize('read')` filters a list to what the caller may read and refuses a single record they may not. The subject comes from `loadSubject` of the provider for each call. `asAda(path)` stands for Ada’s app (hidden).",
        kind: 'run',
        logs: false,
        code: `// src/trips/trip.policy.ts
import { caller } from '@leyyo/caller';
import { arrayType, Field, Input, Output, toNode } from '@leyyo/core';
import { Get, Path } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { Allow, Authenticate, Authorize, LoadSubject, Policy, type PolicySubject } from '@leyyo/security';
import { jose, JwtSecurityProvider, JwtSecuritySetup } from '@leyyo/security-jwt';
import { testKit } from '@leyyo/test'; // hide

class Trip {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  riderId!: string;
}
interface Rider extends PolicySubject {
  readonly userId: string;
}

@Policy(Trip)
class TripPolicy {
  @Allow('read')
  rider(trip: Trip, who: Rider): boolean {
    return trip.riderId === who.userId;
  }
}

// src/security/riders-security.provider.ts
class RidersSecurityProvider extends JwtSecurityProvider {
  static override create(name?: string): JwtSecuritySetup<RidersSecurityProvider> {
    return new JwtSecuritySetup(name, (o, n) => new RidersSecurityProvider(n, o, 'riders'));
  }

  override loadSubject(): Rider {
    return { userId: caller.userId ?? '' };
  }
}

RidersSecurityProvider.create()
  .jwt({ issuers: ['https://id.velo.example'], audiences: ['rentals'] })
  .attach();

const trips = [
  Object.assign(new Trip(), { id: 't-1', riderId: 'ada' }),
  Object.assign(new Trip(), { id: 't-2', riderId: 'bob' }),
  Object.assign(new Trip(), { id: 't-3', riderId: 'ada' }),
];
class TripId {
  @Path()
  @Field('leyyo.core.PlainText')
  id!: string;
}

// src/trips/trip.controller.ts
@Controller({ path: '/trips' })
@Authenticate()
@LoadSubject()
class TripsController {
  @Get()
  @Output(arrayType(toNode(Trip)))
  @Authorize('read')
  list(): Trip[] {
    return trips;
  }

  @Get('/:id')
  @Input(TripId)
  @Output(Trip)
  @Authorize('read')
  one(input: TripId): Trip | undefined {
    return trips.find((t) => t.id === input.id);
  }
}

// .env: SECURITY_JWT_SECRET (the identity provider's key; here a shared secret)
// hide-start
const SECRET = 'velo-rentals-secret-of-32-bytes-at-least';
const tokenOf = (sub: string) =>
  new jose.SignJWT({ sub, iss: 'https://id.velo.example', aud: 'rentals' })
    .setProtectedHeader({ alg: 'HS256', typ: 'at+jwt' })
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(new TextEncoder().encode(SECRET));

const app = await testKit.app({ classes: [TripsController, HttpServerHost], config: { SECURITY_JWT_SECRET: SECRET } });
const headers = { authorization: \`Bearer \${await tokenOf('ada')}\` };
const asAda = (path: string) => app.inject({ method: 'GET', path, headers });
// hide-end
const list = await asAda('/trips');
out('ids', (list.body as Trip[]).map((t) => t.id)); // t-2 is Bob's

const other = await asAda('/trips/t-2');
out('other.status', other.status);
out('error', (other.body as { name: string }).name);
void TripPolicy; // hide
await app.stop(); // hide`,
      },
    ],
    nest: "CASL in a service of your own (`ability.can('update', rental)`), or checks written in each handler.",
  },
  {
    id: 'record-rules',
    level: 'extend',
    principles: ['least-privilege'],
    label: 'Record markers and record rules',
    summary:
      "A list that must keep `limit`, `offset` and `total` right can not be filtered after the read: the rules go into the query. The record class says what the rules may trust with markers: `@Owner()` (the owner, never denied), `@Parent()` (the parent record), `@Classification()` (compared with the caller's clearance), `@Boundary('location')` (a business object of a model) on fields, and `@ContainsRecord(Task)` on a class that may be the parent of other records (`RecordClassRef`). `recordMarking.of(cls)` gives them (`RecordMarkers`; `isMarked`), with those of parent classes; a marker on two fields is a developer error. `@AuthorizeQuery('see')` on an endpoint makes its lists and reports read only the records the caller may act on; `@AuthorizeRecord('update')` makes its reads of one record find only such a record (a hidden one is 404) and its writes refuse one (404, or 403 for a record stored where the caller could not see it). Both ask `recordSubject({ action, cls, markers })` of the provider (`RecordQuestion`): `'all'`, `'none'`, or a `RecordSubject` (the user, ACL `tokens`, `allowParents`, `denyParents`, `classifications`, `boundaries` as OR of AND terms), and `recordAccess.conditions(action, cls)` turns it into conditions on the record (`undefined` for `'all'`, as for the auditor below: no condition, every record) (`RecordCondition`: `RecordFieldCondition` or `RecordOrCondition`, with a `RecordConditionOp`); the ACL fields are `_auth.allowTokens`, `_auth.denyTokens`, `_auth.inheritLineage` and `_auth.lineage` (`RecordAccessConfig`, `SECURITY_RECORD_*`). The store applies them (`@leyyo/security-entity` for `@leyyo/entity`, which registers with `recordAccess.useApplier`); without a provider that answers `recordSubject`, or without an applier, the start fails (`leyyo.security.record.no-applier`), also for an `@AuthorizeQuery` added for the whole app with `pipeline.use(registry.get(AuthorizeQuery), 'see')`, whose error names `the app pipeline`. The markers are facts the rules trust, so the store guards them on a caller's writes: changing one needs `set-marker`. The ACL of a record is written with `recordAcls.set` of `@leyyo/security-entity`, and a write keeps what it leaves out: `{ parent }` alone moves the record and keeps its owner, its tokens and its fields, so a move never opens a record to everyone; `owner: null`, `allowTokens: []`, `denyTokens: []` and `fields: {}` remove them, and given `fields` replace the old ones as a whole (a caller that relied on “left out = cleared” gives `[]` now). The parents read for a caller’s rules (`recordParents.of({ key, cls, tokens })`) are kept by the key, the classes above `cls` and the tokens together, so `key` names only the caller and the action, and a class with other parents never gets the answer read for another.",
    examples: [
      {
        id: 'security-record-rules',
        title: 'Workshop tasks filtered in the query, not after it',
        intro:
          'The task list loaded every task and dropped the ones a mechanic may not see, which was slow and once leaked a count. Record rules turn into conditions the store adds to its query: the markers on the class say which field is the owner, the parent, the level and the branch, and the provider says what IAM knows of the caller. The handler prints the conditions a store would get; `listTasks(user)` stands for that user’s call (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/workshop/task.ts
import { caller } from '@leyyo/caller';
import { Field, NoInput } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { Authenticate, Boundary, Classification, ContainsRecord, Owner, Parent, recordAccess, recordMarking, type RecordQuestion, type RecordSubject } from '@leyyo/security';
import { jose, JwtSecurityProvider, JwtSecuritySetup } from '@leyyo/security-jwt';
import { testKit } from '@leyyo/test'; // hide

class Task {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  @Owner()
  createdBy!: string;

  @Field('leyyo.core.PlainText')
  @Parent()
  projectId!: string;

  @Field('leyyo.core.PlainText')
  @Classification()
  level!: string;

  @Field('leyyo.core.PlainText')
  @Boundary('location')
  branchId!: string;
}
@ContainsRecord(Task)
class Project {
  @Field('leyyo.core.PlainText')
  id!: string;
}

// src/security/workshop-record.provider.ts: what IAM knows of each caller, for the record rules
class WorkshopRecordProvider extends JwtSecurityProvider {
  static override create(name?: string): JwtSecuritySetup<WorkshopRecordProvider> {
    return new JwtSecuritySetup(name, (o, n) => new WorkshopRecordProvider(n, o, 'workshop'));
  }

  override recordSubject(question: RecordQuestion): RecordSubject | 'all' {
    if (caller.userId === 'auditor') return 'all';
    return {
      user: caller.userId,
      tokens: ['mechanic~kadikoy'],
      classifications: ['public', 'internal'],
      boundaries: [{ location: ['bo.kadikoy'] }],
      ...(question.action === 'see' ? { allowParents: ['p-12'] } : {}),
    };
  }
}

WorkshopRecordProvider.create()
  .jwt({ issuers: ['https://id.velo.example'], audiences: ['rentals'] })
  .attach();

// src/workshop/task.controller.ts
@Controller({ path: '/tasks' })
@Authenticate()
class TasksController {
  @Get()
  @NoInput()
  async list(_input: undefined): Promise<void> {
    const conditions = await recordAccess.conditions('see', Task); // what @AuthorizeQuery('see') gives the store
    out('conditions', conditions);
  }
}

// .env: SECURITY_JWT_SECRET (the identity provider's key; here a shared secret)
// hide-start
const SECRET = 'velo-rentals-secret-of-32-bytes-at-least';
const tokenOf = (sub: string) =>
  new jose.SignJWT({ sub, iss: 'https://id.velo.example', aud: 'rentals' })
    .setProtectedHeader({ alg: 'HS256', typ: 'at+jwt' })
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(new TextEncoder().encode(SECRET));

// hide-end
out('markers', recordMarking.of(Task));
out('Project contains', recordMarking.of(Project).contains.map((c) => c.name));

// hide-start
const app = await testKit.app({ classes: [TasksController, HttpServerHost], config: { SECURITY_JWT_SECRET: SECRET } });
const listTasks = async (user: string) => app.inject({ method: 'GET', path: '/tasks', headers: { authorization: \`Bearer \${await tokenOf(user)}\` } });
// hide-end
await listTasks('ada'); // a mechanic in Kadıköy
await listTasks('auditor'); // sees everything
await app.stop(); // hide`,
      },
      {
        id: 'security-record-app-wide',
        title: 'Every list filtered app-wide, and no store to do it',
        intro:
          'The team turned on `@AuthorizeQuery` for every route at once, but the service had never installed the package of its store, so nothing could turn the rules into a query. Rather than serve unfiltered lists, the start stops with the fix. `start()` stands for the service starting (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/main.ts
import { type DeveloperError, pipeline, registry } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { Authenticate, AuthorizeQuery, type RecordSubject } from '@leyyo/security';
import { JwtSecurityProvider, JwtSecuritySetup } from '@leyyo/security-jwt';
import { testKit } from '@leyyo/test'; // hide

class WorkshopProvider extends JwtSecurityProvider {
  static override create(name?: string): JwtSecuritySetup<WorkshopProvider> {
    return new JwtSecuritySetup(name, (o, n) => new WorkshopProvider(n, o, 'workshop'));
  }

  override recordSubject(): RecordSubject | 'all' {
    return 'all';
  }
}
WorkshopProvider.create()
  .jwt({ issuers: ['https://id.velo.example'], audiences: ['rentals'] })
  .attach();

pipeline.use(registry.get(Authenticate));
pipeline.use(registry.get(AuthorizeQuery), 'see'); // every list reads only what the caller may see

@Controller({ path: '/tasks' })
class TasksController {
  @Get()
  list(): void {}
}

const start = () => testKit.app({ classes: [TasksController, HttpServerHost], config: { SECURITY_JWT_SECRET: 'velo-rentals-secret-of-32-bytes-at-least' } }); // hide
try {
  await start();
} catch (e) {
  const error = e as DeveloperError;
  out('code', error.code);
  out('fix', error.params['fix']);
}`,
      },
    ],
    nest: 'The filter is a `where` written in each repository by hand, after or inside the query; nothing ties it to the routes, and a list filtered after the read gives a wrong `total`.',
  },
  {
    id: 'fields',
    principles: ['least-privilege'],
    label: 'Fields only some may see',
    summary:
      "Rules on a field of a DTO, one per operation of the literal `FieldOperation` (`FieldOperationItems`: `view`, `set`, `update`, `clear`): `@CanView`, `@CanSet`, `@CanUpdate`, `@CanClear` and their `Deny` forms (`@DenyView`, `@DenySet`, `@DenyUpdate`, `@DenyClear`), each by permission, role or group (`FieldAccessRule`). An answer leaves out the fields the caller may not see, whoever wrote the handler; a write the caller may not make is refused by `fieldGuard.authorizeWrite(cls, previous, input)` of `@leyyo/core` with `FieldAccessDeniedError` (403), also in nested DTOs (named by path: `team.1.pay`), and the repositories of `@leyyo/entity` call it before they write. A handler written by hand is covered too: `@leyyo/server` marks the input of a `POST` as `create` and of a `PUT` or `PATCH` as `change`, and the input is checked before the handler runs (`fieldGuard.authorizeInput`), by the write alone since the record is not known yet: on `create` a field given a value is set; on `change` one given a value is updated and one given `null` is cleared. The type of the field decides whether it can be cleared: a `null` reaches the check only when the type takes it (`role?: Role | null`). On a type without it (`role?: Role`) the input pipeline of leyyo/core reads the `null` as left out and drops it, so nothing changes and no rule is asked, also under `@DenyClear`. So `@CanUpdate({ role: ['admin'] })` on `role` alone refuses a customer who sends `{ \"role\": \"admin\" }` in a `PATCH` (403); a field without a rule stays open, and a store checks the precise change against the record again. Since the input check has no record to compare with, a protected field sent with the value the record already has is refused too (403, `Not allowed to change role`): a front end that sends the whole form back leaves out the fields its user may not change. The repositories hold the view rules for what a caller asks by too: a filter, a sort or a report on a field the caller may not see is refused, and a search text finds a record only by the fields the caller may see. A deny wins over a grant. A field marked `@Facet('roster')` is decided by data instead: `facetResolution` asks `facet({ facet, operation, cls, resource, scope })` of the provider (`FacetQuestion`), closed by default; the `Deny` rules of the field still win. `fieldAccess` reads the rules of a class (`rulesOf`, `canView`, `viewerOf`; `FieldAccessEngine`). The field rules see the whole call, not only the grants (security-198): leyyo/core hands over the caller’s permissions, roles and groups, and every other token (`AUTH_CLAIMS`, an IAM snapshot the provider keeps) is read from the active call, so a `denyPermission` that reads the claims decides a `@DenyView` field as it decides `@DenyPermission` on the route; a caller given outside a call has only its grants. A `@Deny*` field rule that meets grants never loaded fails closed (security 2.0.21): the field is left out of the answer, a write of it is refused with the 403 of `FieldAccessDeniedError`, and the call logs one `warn` with the caller’s id, never the grants. Why closed here and loud on a route: `ReadCaller` reads a signed-in visitor of a `@Public` page without grants when the provider has no `loadPermissions` or IAM is down, and a 500 there would take a public page down for every signed-in visitor; hiding a field keeps the page up and leaks nothing. Without a caller (anonymous, outside a call) there is nothing to deny by, so the field shows.\n\n**Deny by default.** A field without a rule is open. `@FieldAccess({ default: 'deny' })` (`@leyyo/security` 2.0.52) refuses every operation of a field that no `Can*` rule allows, so a `creditCents` added later without a rule is left out of the answers and refused on a write (403) until a rule opens it, as CASL refuses a field it has no rule for, and only an allow rule or a `@Facet` opens it; a key (`@Key` and its aliases) and a field read from the path of the route (`@Path`, the id of `PATCH /customers/:id`) stay open, since they address the record and are not written, and a rule put on such a path field still holds. `SECURITY_FIELD_ACCESS_DEFAULT=deny` makes it the default of every class, and `@FieldAccess({ default: 'open' })` opens one class again. Deny is not the default: it would refuse the fields of every DTO that has no rules at all.",
    examples: [
      {
        id: 'security-fields',
        title: 'A bike’s income, for finance only',
        intro:
          'The bike page showed every bike’s income to anyone with access to the fleet, and finance asked why. The rule sits on the field, so every route that returns a bike leaves it out for the wrong caller; the handler does nothing. `getBike(user)` stands for that user’s app (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/security/fleet-security.provider.ts
import { Field, Output } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { caller } from '@leyyo/caller';
import { Authenticate, CanView, LoadPermissions, type CallerGrants } from '@leyyo/security';
import { jose, JwtSecurityProvider, JwtSecuritySetup } from '@leyyo/security-jwt';
import { testKit } from '@leyyo/test'; // hide

// fin may see the income of bikes, ada nothing of bikes.
class FleetSecurityProvider extends JwtSecurityProvider {
  static override create(name?: string): JwtSecuritySetup<FleetSecurityProvider> {
    return new JwtSecuritySetup(name, (o, n) => new FleetSecurityProvider(n, o, 'fleet'));
  }

  override loadPermissions(): CallerGrants {
    return { permissions: caller.userId === 'fin' ? ['bike:see-income'] : [] };
  }
}

FleetSecurityProvider.create()
  .jwt({ issuers: ['https://id.velo.example'], audiences: ['rentals'] })
  .attach();

// src/fleet/bike.view.ts
class BikeView {
  @Field('leyyo.core.PlainText')
  model!: string;

  @Field('leyyo.core.Integer')
  @CanView({ permission: ['bike:see-income'] })
  incomeEur!: number;
}

// src/fleet/bike.controller.ts
@Controller({ path: '/bikes' })
@Authenticate()
@LoadPermissions()
class BikesController {
  @Get('/b-17')
  @Output(BikeView)
  read(): BikeView {
    return Object.assign(new BikeView(), { model: 'Trail Blazer 29', incomeEur: 4210 });
  }
}

// .env: SECURITY_JWT_SECRET (the identity provider's key; here a shared secret)
// hide-start
const SECRET = 'velo-rentals-secret-of-32-bytes-at-least';
const tokenOf = (sub: string) =>
  new jose.SignJWT({ sub, iss: 'https://id.velo.example', aud: 'rentals' })
    .setProtectedHeader({ alg: 'HS256', typ: 'at+jwt' })
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(new TextEncoder().encode(SECRET));

const app = await testKit.app({ classes: [BikesController, HttpServerHost], config: { SECURITY_JWT_SECRET: SECRET } });
const getBike = async (user: string) => app.inject({ method: 'GET', path: '/bikes/b-17', headers: { authorization: \`Bearer \${await tokenOf(user)}\` } });
// hide-end
const forFin = await getBike('fin');
out('forFin.body', forFin.body);

const forAda = await getBike('ada');
out('forAda.body', forAda.body); // the field is gone, not null
await app.stop(); // hide`,
      },
      {
        id: 'security-field-writes',
        title: 'Who sees and changes a mechanic’s pay',
        intro:
          'HR wanted the pay of mechanics visible and editable only by finance, a private note hidden from contractors, and the shift visible to whoever the roster service says. Three people read the same record, then two try to raise the pay. `read(user)` and `raisePay(user, eur)` stand for their apps (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/security/garage-security.provider.ts
import { caller } from '@leyyo/caller';
import { Field, fieldGuard, Input, NoInput, Output } from '@leyyo/core';
import { Body, Get, Patch } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { Authenticate, CanUpdate, CanView, DenyClear, DenyView, Facet, LoadPermissions, type CallerGrants, type FacetQuestion } from '@leyyo/security';
import { jose, JwtSecurityProvider, JwtSecuritySetup } from '@leyyo/security-jwt';
import { testKit } from '@leyyo/test'; // hide

const iam: Record<string, CallerGrants> = {
  fin: { roles: ['finance'], groups: ['staff'] },
  maya: { roles: ['manager'], groups: ['staff'] },
  ozan: { roles: [], groups: ['contractors'] },
};

class GarageSecurityProvider extends JwtSecurityProvider {
  static override create(name?: string): JwtSecuritySetup<GarageSecurityProvider> {
    return new JwtSecuritySetup(name, (o, n) => new GarageSecurityProvider(n, o, 'garage'));
  }

  override loadPermissions(): CallerGrants {
    return iam[caller.userId ?? ''] ?? {};
  }

  override facet(question: FacetQuestion): boolean {
    return question.facet === 'roster' && caller.userId === 'maya'; // from the roster service
  }
}

GarageSecurityProvider.create()
  .jwt({ issuers: ['https://id.velo.example'], audiences: ['rentals'] })
  .attach();

// src/garage/mechanic.ts
class Mechanic {
  @Field('leyyo.core.PlainText')
  name!: string;

  @Field('leyyo.core.Integer')
  @CanView({ role: ['finance'] })
  @CanUpdate({ role: ['finance'] })
  @DenyClear({ role: ['finance'] })
  payEur!: number;

  @Field('leyyo.core.PlainText')
  @DenyView({ group: ['contractors'] })
  note!: string;

  @Field('leyyo.core.PlainText')
  @Facet('roster')
  shift!: string;
}
class PayChange {
  @Body()
  @Field('leyyo.core.Integer')
  payEur!: number;
}

let mechanic = Object.assign(new Mechanic(), { name: 'Deniz', payEur: 2400, note: 'Prefers e-bikes', shift: 'mornings' });

// src/garage/mechanic.controller.ts
@Controller({ path: '/mechanics/m-1' })
@Authenticate()
@LoadPermissions()
class MechanicsController {
  @Get()
  @NoInput()
  @Output(Mechanic)
  read(_input: undefined): Mechanic {
    return mechanic;
  }

  @Patch()
  @Input(PayChange)
  @Output(Mechanic)
  change(input: PayChange): Mechanic {
    fieldGuard.authorizeWrite(Mechanic, mechanic, { payEur: input.payEur }); // what a repository does
    mechanic = Object.assign(new Mechanic(), mechanic, { payEur: input.payEur });
    return mechanic;
  }
}

// .env: SECURITY_JWT_SECRET (the identity provider's key; here a shared secret)
// hide-start
const SECRET = 'velo-rentals-secret-of-32-bytes-at-least';
const tokenOf = (sub: string) =>
  new jose.SignJWT({ sub, iss: 'https://id.velo.example', aud: 'rentals' })
    .setProtectedHeader({ alg: 'HS256', typ: 'at+jwt' })
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(new TextEncoder().encode(SECRET));

const app = await testKit.app({ classes: [MechanicsController, HttpServerHost], config: { SECURITY_JWT_SECRET: SECRET } });
const as = async (user: string) => ({ authorization: \`Bearer \${await tokenOf(user)}\` });
const read = async (user: string) => (await app.inject({ method: 'GET', path: '/mechanics/m-1', headers: await as(user) })).body;
const raisePay = async (user: string, payEur: number) => app.inject({ method: 'PATCH', path: '/mechanics/m-1', headers: await as(user), body: { payEur } });
// hide-end
out('fin', await read('fin'));
out('maya', await read('maya'));
out('ozan', await read('ozan'));

const byMaya = await raisePay('maya', 2600);
out('error', (byMaya.body as { name: string }).name);

const byFin = await raisePay('fin', 2600);
out('payEur', (byFin.body as Mechanic).payEur);
await app.stop(); // hide`,
      },
      {
        id: 'security-fields-iam-down',
        title: 'The public ride page while IAM is down',
        intro:
          'The ride page is public, but riders who are signed in send their token anyway, and the fleet note on it is hidden from contractors. At 3 a.m. the IAM service went down. Before, the deny rule read no roles and showed the note to everyone; now the page still answers and the note stays hidden from every signed-in visitor until IAM is back, with one warning per call for the person on duty: `leyyo.security.ReadCaller` says “grants of a public call not loaded; read without them” with the IAM error, and `leyyo.security.FieldAccess` says “grants of the caller not loaded; fields with a deny rule are denied” with the rule (`DenyGroup`) and the caller’s `scheme`; no personal id is logged, since the correlation id ties the line to the call (`@leyyo/security` 2.0.22). `visit(token)` stands for a browser, with or without a token (hidden).',
        kind: 'run',
        logs: false,
        source:
          'security-mono/workspaces/base/README.md; security-mono/docs/use-cases.md (security-d210)',
        code: `// src/security/ride-security.provider.ts
import { Field, NoInput, Output, ServiceUnavailableError } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { DenyView, Public, type CallerGrants } from '@leyyo/security';
import { jose, JwtSecurityProvider, JwtSecuritySetup } from '@leyyo/security-jwt';
import { testKit } from '@leyyo/test'; // hide

class RideSecurityProvider extends JwtSecurityProvider {
  static override create(name?: string): JwtSecuritySetup<RideSecurityProvider> {
    return new JwtSecuritySetup(name, (o, n) => new RideSecurityProvider(n, o, 'rides'));
  }

  override loadPermissions(): CallerGrants {
    throw new ServiceUnavailableError(); // tonight the IAM service does not answer
  }
}

RideSecurityProvider.create()
  .jwt({ issuers: ['https://id.velo.example'], audiences: ['rentals'] })
  .attach();

// src/rides/ride.view.ts
class RideView {
  @Field('leyyo.core.PlainText')
  route!: string;

  @Field('leyyo.core.PlainText')
  @DenyView({ group: ['contractors'] })
  fleetNote!: string;
}

// src/rides/ride.controller.ts
@Controller({ path: '/rides' })
class RidesController {
  @Get('/d-1')
  @Public() // anyone may see a ride; a signed-in visitor still has a caller for the field rules
  @NoInput()
  @Output(RideView)
  read(_input: undefined): RideView {
    return Object.assign(new RideView(), { route: 'Moda to Kalamış', fleetNote: 'dock 4 is loose' });
  }
}

// hide-start
const SECRET = 'velo-rentals-secret-of-32-bytes-at-least';
const tokenOf = (sub: string) =>
  new jose.SignJWT({ sub, iss: 'https://id.velo.example', aud: 'rentals' })
    .setProtectedHeader({ alg: 'HS256', typ: 'at+jwt' })
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(new TextEncoder().encode(SECRET));
const app = await testKit.app({ classes: [RidesController, HttpServerHost], config: { SECURITY_JWT_SECRET: SECRET } });
const visit = async (sub?: string) => app.inject({ method: 'GET', path: '/rides/d-1', headers: sub === undefined ? {} : { authorization: \`Bearer \${await tokenOf(sub)}\` } });
// hide-end
const signedIn = await visit('rider-42');
out('signedIn.status', signedIn.status);
out('signedIn.body', signedIn.body);

const anonymous = await visit(); // no caller, nothing to deny by
out('anonymous.body', anonymous.body);
await app.stop(); // hide`,
      },
    ],
    nest: '`ClassSerializerInterceptor` with `@Expose({ groups: [...] })` and groups chosen per call by code of your own; nothing refuses a write of a field.',
  },

  {
    id: 'interface-dtos',
    principles: ['least-privilege'],
    label: 'Policies and field rules on interface DTOs',
    summary:
      "A DTO written as an interface or a type alias (a shape: `leyyo extract` writes its record into `src/assets/leyyo/types.json`) has no class in source; `@leyyo/core` makes one at its first use. Policies and field rules reach it by its FQN, as they reach a class.\n\n**Field rules.** They go into `defineShape`, keyed by the fields of the interface: `defineShape<OrderDto>('velo.OrderDto', { cost: [CanView({ role: ['buyer'] })], note: [DenyView({ group: ['contractors'] })] })`. A field the caller may not see is left out of the answer, at the top level of the output and nested in another shape or in a class DTO.\n\n**Policies.** `@Policy('velo.OrderDto')` names the shape by its FQN. The FQN is matched when the shape’s class is made, never at the decoration, so the policy may load before `defineShape` and before the shape’s first use.\n\n**`@Authorize` on plain records.** A handler returns plain objects for an interface output, so `@Authorize` checks a plain record as the record its output type names: `@Output('velo.OrderDto')`, `'velo.OrderDto[]'`, `'velo.OrderDto | undefined'`, a generic answer such as `'velo.Page<velo.OrderDto>'`, or, without `@Output`, the handler’s signature in `types.json`. An instance of a class is still checked by its own class. Where the output type names no record with a policy (`'object'`), name it: `@Authorize('read', { record: 'velo.OrderDto' })`; in code, `policy.for<OrderDto>('velo.OrderDto').can('read', row)`.\n\n**Mistakes found early.** The FQN of a `@Policy('velo.OrderDto')` is checked when the application starts (`policy.verify`, also for a unit loaded later), so a typo that names no class and no record fails the start, naming the policy, and never waits for the first call. An FQN given on a check (`record:`, `policy.for`) that no class and no record of `types.json` has is the `DeveloperError` `leyyo.security.policy.unknown-record` on that check; a plain record whose output names no policy stays `leyyo.security.policy.missing`.",
    examples: [
      {
        id: 'security-interface-dtos',
        title: 'An order as an interface, read only by its buyer',
        intro:
          'Velo’s order service writes its DTOs as interfaces, and until now its policy needed a class written only to carry it. The policy and the field rules name the interface by its FQN; the handler keeps returning the plain row it read.',
        kind: 'code',
        code: `// src/orders/order.dto.ts: a shape, its record written by leyyo extract
export interface OrderDto {
  id: string;
  buyerId: string;
  cost: number;
  note?: string;
}

// src/orders/order.rules.ts
import { defineShape } from '@leyyo/core';
import { Allow, CanView, DenyView, Policy, type PolicySubject } from '@leyyo/security';

defineShape<OrderDto>('velo.OrderDto', {
  cost: [CanView({ role: ['buyer'] })], // left out of the answer for everyone else
  note: [DenyView({ group: ['contractors'] })],
});

@Policy('velo.OrderDto') // by FQN: there is no class to name
class OrderDtoPolicy {
  @Allow('read')
  buyer(order: OrderDto, subject: PolicySubject): boolean {
    return order.buyerId === subject.userId;
  }
}

// src/orders/order.controller.ts
@Controller('/orders')
class OrderController {
  @Get('/:orderId')
  @Authenticate()
  @LoadSubject()
  @Authorize('read') // the plain row is checked as velo.OrderDto, from the output type
  @Output('velo.OrderDto')
  find(@Param('orderId') orderId: string): Promise<OrderDto> {
    return this.orders.get(orderId);
  }

  @Get('/:orderId/export')
  @Authenticate()
  @LoadSubject()
  @Authorize('read', { record: 'velo.OrderDto' }) // the output type names no record here
  @Output('object')
  export(@Param('orderId') orderId: string): Promise<object> {
    return this.orders.get(orderId);
  }
}

// in code, where no decorator runs
const mayRead = await policy.for<OrderDto>('velo.OrderDto').can('read', row);`,
      },
    ],
    nest: "CASL abilities written against classes (`subject('Order', row)` by hand for a plain object); fields are cut with class-transformer groups, which need the class too.",
  },
  {
    id: 'schemes',
    label: 'More than one way in',
    summary:
      "`@Authenticate('jwt', 'api-key')` takes the one credential a call carries among the schemes it lists: a JWT for people, an API key for partners and machines (`@leyyo/security-api-key`), a user and password for tools (`@leyyo/security-basic`), or a scheme of your own (`{ extract, verify, challenge? }`), each given to the provider: `.security({ schemes: { 'api-key': apiKeyAuth.scheme(verify) } })`. A call with two credentials is refused (`MultipleCredentialsError`, 400), never quietly decided, and a wrong credential fails with its scheme’s error instead of falling through to the next scheme. The application checks the credential itself: `apiKeyAuth.scheme(verify)` gives the key to an `ApiKeyVerifier`, which answers an `ApiKeyIdentity` (`clientId`, `userId`, `claims`) or `undefined`; `basicAuth.scheme(verify)` gives the user and the password to a `BasicVerifier`, which answers a `BasicIdentity`; both write `AUTH_SCHEME`, `AUTH_CLAIMS` and the caller's values, and a wrong credential (an unknown key) is `CredentialsInvalidError` (401). Every 401 of `@Authenticate` carries `WWW-Authenticate` with the challenges of the schemes it tried, in their order: `Bearer` for `jwt`, `Basic realm=\"api\", charset=\"UTF-8\"` for `basic` (`SECURITY_BASIC_REALM`); an API key has no standard challenge and adds none, and an own scheme gives its own with `challenge()`. `secretMatcher` compares in constant time (`equals(given, known)`, `equalsHash(given, storedHash)`, `hash(key)` for keys kept hashed; `SecretMatcher`); passwords of users are kept with a password hash (argon2, bcrypt), never with `hash`. The header of each is a setting (`SECURITY_API_KEY_HEADER`, `Api-Key`; `SECURITY_BASIC_HEADER`, `Authorization`), and `SECURITY_API_KEY_QUERY` takes a key from the query too, with a warning, since a key in a URL ends up in access logs (`ApiKeyAuthConfig` and `BasicAuthConfig`, changed in code with `apiKeyAuth.settings` and `basicAuth.settings`; the `ApiKeyAuth` and `BasicAuth` interfaces). The credential is never kept or logged.",
    examples: [
      {
        id: 'security-schemes',
        title: 'A partner feed open to a key, a token or a password',
        intro:
          'People use the web app with JWTs, the partner Bikemap has an API key, and finance’s reporting tool knows only a user and a password. One route takes all three. Keys are stored hashed, so a database dump gives nobody a working key, and a call that sends two credentials is refused rather than guessed. `feed(headers)` stands for each client (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/main.ts
import { Field, Output } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { caller } from '@leyyo/caller';
import { Authenticate, secretMatcher } from '@leyyo/security';
import { apiKeyAuth } from '@leyyo/security-api-key';
import { basicAuth } from '@leyyo/security-basic';
import { JwtSecurityProvider } from '@leyyo/security-jwt';
import { testKit } from '@leyyo/test'; // hide

// Keys are kept hashed: the store holds secretMatcher.hash(key), never the key.
const partners = new Map([[secretMatcher.hash('vk_live_7Hq2'), 'bikemap']]);

// Once at startup: JWTs for people, API keys for partners, a user and password for a reporting tool.
JwtSecurityProvider.create()
  .jwt({ issuers: ['https://id.velo.example'], audiences: ['rentals'] })
  .security({
    schemes: {
      'api-key': apiKeyAuth.scheme(async (key) => {
        const clientId = partners.get(secretMatcher.hash(key));
        return clientId === undefined ? undefined : { clientId };
      }),
      basic: basicAuth.scheme((user, password) =>
        secretMatcher.equals(user, 'reports') && secretMatcher.equals(password, 'from-a-secret') ? { userId: user } : undefined,
      ),
    },
  })
  .attach();

// src/partners/feed.controller.ts
class FeedCaller {
  @Field('leyyo.core.PlainText | undefined')
  clientId?: string;

  @Field('leyyo.core.PlainText | undefined')
  userId?: string;
}

@Controller({ path: '/feed' })
@Authenticate('jwt', 'api-key', 'basic')
class FeedController {
  @Get()
  @Output(FeedCaller)
  read(): FeedCaller {
    return { clientId: caller.clientId, userId: caller.userId };
  }
}

const app = await testKit.app({ classes: [FeedController, HttpServerHost], config: { SECURITY_JWT_SECRET: 'velo-rentals-secret-of-32-bytes-at-least' } }); // hide
const feed = (headers: Record<string, string>) => app.inject({ method: 'GET', path: '/feed', headers }); // hide

out('a partner', (await feed({ 'api-key': 'vk_live_7Hq2' })).body);
out('the reporting tool', (await feed({ authorization: \`Basic \${btoa('reports:from-a-secret')}\` })).body);

const both = await feed({ 'api-key': 'vk_live_7Hq2', authorization: 'Bearer abc.def.ghi' });
out('both.status', both.status);
out('error', (both.body as { name: string }).name);

const nothing = await feed({});
out('nothing.status', nothing.status);
out('WWW-Authenticate', nothing.headers['WWW-Authenticate']);
await app.stop(); // hide`,
      },
    ],
    nest: "Several Passport strategies on one guard (`AuthGuard(['jwt', 'headerapikey'])`) take the first that succeeds; a call that carries two credentials passes with whichever comes first, and the 401 of `UnauthorizedException` carries no `WWW-Authenticate` unless you add it.",
  },
  {
    id: 'revocations',
    level: 'scale',
    principles: ['secure-by-default', 'defense-in-depth'],
    label: 'A session the center ended, refused on every pod',
    summary:
      "A token stays valid until it expires, so a session an administrator ended goes on in every service that only checks signatures. With `SECURITY_CAN_REVOKE_FROM_HUB=true` and a transport on the hub of `@leyyo/core`, the central application tells every pod what it took back (`revocations` of `@leyyo/security` 2.0.66; off by default):\n\n| `kind` | `id` | What a pod does |\n| --- | --- | --- |\n| `session` | the `sid` | refuses every token of the session with `TokenRevokedError` (401), until `until` |\n| `token` | the `jti` | refuses that token, until `until` |\n| `grants` | the user | calls `dropGrants(userId)` of the security provider, so the next call asks IAM again |\n\n- `until` is the `exp` of the last token a revocation can touch; the pod forgets it 5 minutes after. An access token of 10 minutes keeps the list short.\n- A pod listens before it asks for the list, so one that starts misses none. A pod cut off from the hub hears what it missed only when it is sent again; sending one twice is safe. When the hub cannot be reached at start, the pod runs and asks again in the background, and tokens are accepted by their signature until then.\n- Every message is signed like the others of the hub; one without a valid signature is dropped.\n- A pod keeps at most 100 000 sessions and 100 000 tokens; past it those that end soonest go, with an `error` in the log.\n- The WebSocket connections of a revoked session or token close by themselves on every pod (`@leyyo/websocket` 2.0.64, through `revocationSignal` of `@leyyo/core`; the WebSocket page); `grants` closes nothing. SSE routes and other open HTTP streams are not closed.\n- The `jwt` scheme asks the list by itself; a scheme of your own asks `revocations.isRevoked('session', sid)`. `revocations.onRevoked((r) => ...)` hears each one, to close what else a session has open.",
    examples: [],
    nest: 'A deny list of your own: a Redis set every guard reads, filled by an admin endpoint, with its own expiry and its own start-up gap.',
  },
  {
    id: 'access-catalog',
    level: 'build',
    principles: ['single-source', 'least-privilege'],
    label: 'The list of what a service checks',
    summary:
      "An administrator grants permissions by name in an admin screen. Typed by hand, `voucher:confrim` is saved without a word and the user is still refused. So the names come from the code: with a transport on the hub, every service sends what it checks when it starts, as `security.declared`, and again after a lazy class was loaded (`accessCatalog` of `@leyyo/security` 2.0.66):\n\n```ts\nimport { accessCatalog } from '@leyyo/security';\n\naccessCatalog.list();\n// [{ kind: 'permission', name: 'confirm', resource: 'voucher',\n//    endpoints: [{ handler: 'VoucherController.confirm', context: 'http',\n//                  method: 'POST', target: '/shop/vouchers/:id/confirm' }], fields: [] }, ...]\n```\n\n- The kinds are `permission`, `role`, `group`, `scope` and `gate`. `isDenied` marks one whose holder is refused (`@DenyPermission`, `@DenyView`); `fields` names the fields a rule opens or closes.\n- Of a handler it lists what really runs: the checks of its class and of `pipeline.use` count, and those that `@Public` drops do not. An HTTP route has its method and path; other transports give the handler and its context.\n- A permission asked in code (`permissionCheck.has('export', 'report')`) is in no decorator; add it with `accessCatalog.add({ kind: 'permission', name: 'export', resource: 'report' })`.\n- `unread` names the lazy classes not loaded yet, so the list says when it is not whole.\n- It holds names only, no user and no grant, and nothing is sent without a transport. `leyyo list permission` gives the same from the sources, without running anything.\n\nThe admin screen offers a list with “opens `POST /vouchers/:id/confirm`” next to each name, and a grant that no service asks for any more can be found.",
    examples: [],
    nest: 'The guards read free texts from metadata; teams keep a seed file of permissions next to the code and forget to change one of the two.',
  },
  {
    id: 'audit',
    level: 'scale',
    principles: ['defense-in-depth', 'privacy-by-design'],
    label: 'The audit trail: who did what to which record',
    summary:
      "`npm install @leyyo/security-audit` (2.0.3). It records who did what to which record and how it ended, and hands it over one way to the receivers the application attaches: an audit store, a SIEM. An event holds ids and names, never the value of a field. It is neither the log, where a line may be left out by its level or by sampling, nor the history of `@leyyo/entity`, which keeps what changed in a record; this one keeps who touched it, saw it or was refused.\n\n```ts\n// once at startup: a receiver\naudit.hook({ recorded: async ({ service, run, events, lost }) => store.append(service, run, events, lost) });\n\n// src/orders/order.service.ts\n@Audited('order.export', {\n  kind: 'export',\n  permission: 'orders:export',\n  records: ([ids]) => (ids as string[]).map((id) => ({ entity: 'shop.Order', id })),\n})\nasync export(ids: string[]): Promise<Csv> {}\n```\n\n- An event tells how the call ended: `succeeded`, `failed` (with the name of the error) or `refused` (401, 403, 429). `before: true` writes a `started` event first, for what cannot be taken back once seen; when it cannot be written the method does not run and the call ends with `AuditUnavailableError` (503).\n- **Without code of the application:** every call a handler ends with 401, 403 or 429 is an `access.refuse` event (equal ones of a second are folded into one with `count`), and what the packages tell through `auditSignal` of `@leyyo/core` is recorded too: `user.sign-in`, `user.sign-out`, `user.sign-out-everywhere`, a setting changed from the hub (`config.change` and the levels; the keys, never a value), and the holds of records placed and released.\n- `audit.record(...)` never fails or delays the call; `audit.write(...)` waits and fails with `AuditUnavailableError`; `audit.in(tx).record(...)` writes the event with the change, through an outbox (`auditOutbox.use()` of `@leyyo/security-audit/outbox`).\n- Events wait at most a second and are handed over together, outside the call. A receiver that throws gets them again, so one may come twice: keep one per `id`. A gap in `sequence` is a lost event; a loss is logged, counted (`audit_events_lost_total`) and told to the receiver. A process that is killed loses at most the last second, unless the outbox is used.\n- Nothing comes back from a receiver, so nobody can turn an event off from outside. `by` (user, actor, client, tenant, a digest of the session) and `address` are personal data: the receiver needs a retention time for them. Keeping, searching and sealing the events belong to the receiver.\n- Who only read a record is kept by the reader of reads of `@leyyo/entity` (the history page, “Who read which records”); `@IgnoreAudit('<reason>')` leaves ordinary reads out there, and never beside `@Audited`.",
    examples: [],
    nest: 'No audit trail built in: an interceptor of your own writes log lines, which a log level or sampling may drop, and refused calls and sign-ins are each wired by hand.',
  },
];
