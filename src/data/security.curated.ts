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
      'The application attaches one security provider at startup, `JwtSecurityProvider.create().jwt({ issuers, audiences }).attach()`; it answers every security decorator. `@Authenticate` on a controller or a route needs a verified credential; the `jwt` scheme of `@leyyo/security-jwt` reads `Authorization: Bearer`, checks the signature (a key set of the identity provider, or a secret for HS256), `exp`, `iss`, `aud` and `typ`, and writes who calls: `caller.userId` (`sub`), `caller.clientId` (`azp`), the claims. Issuers and audiences are required outside a local run, so a token made for another service never passes. A token is read only from the header, never from the query. Every failure is 401 with its own error, so a front end knows to refresh (`TokenExpiredError`) or to sign in again (`TokenInvalidError`), and with `WWW-Authenticate: Bearer`, so a client knows how to sign in (RFC 6750). The key set of `SECURITY_JWT_JWKS_URL` is fetched with `HttpClient`, kept, fetched again for an unknown `kid` (a key rotation) and used stale while the identity provider is down; past that a token fails with `KeySetUnavailableError` (503, never the token’s fault). A provider built on it overrides `isSessionRevoked(sid)` and `isTokenRevoked(jti)` to refuse ended sessions and revoked tokens (`TokenRevokedError`, 401). `.jwt({ ... })` takes the settings of `JwtAuthConfig` in code (`JwtOptions`, over `SECURITY_JWT_*`; the setup collects `JwtSecuritySetupOptions`), and `provider.get(JwtSecurityProvider).verify(token)` verifies a token outside a call.',
    examples: [
      {
        id: 'security-jwt',
        title: 'Six calls to a rentals API',
        intro:
          'The tokens are signed here with the secret of the service; an identity provider signs them in real life.',
        kind: 'run',
        logs: false,
        code: `import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { caller } from '@leyyo/caller';
import { Authenticate } from '@leyyo/security';
import { jose, JwtSecurityProvider } from '@leyyo/security-jwt';
import { testKit } from '@leyyo/test';

// Once at startup; the secret comes from the environment (SECURITY_JWT_SECRET).
JwtSecurityProvider.create()
  .jwt({ issuers: ['https://id.velo.example'], audiences: ['rentals'] })
  .attach();

const SECRET = 'velo-rentals-secret-of-32-bytes-at-least';
const sign = (claims: jose.JWTPayload, secret = SECRET) =>
  new jose.SignJWT({ iss: 'https://id.velo.example', aud: 'rentals', ...claims })
    .setProtectedHeader({ alg: 'HS256', typ: 'at+jwt' })
    .setIssuedAt()
    .setExpirationTime(claims.exp ?? '1h')
    .sign(new TextEncoder().encode(secret));

const seen: unknown[] = [];

@Controller({ path: '/rentals' })
@Authenticate()
class RentalsController {
  @Get()
  list(): void {
    seen.push({ userId: caller.userId, clientId: caller.clientId });
  }
}

const app = await testKit.app({
  classes: [RentalsController, HttpServerHost],
  config: {
    SECURITY_JWT_SECRET: SECRET,
  },
});
const good = await sign({ sub: 'ada', azp: 'velo-web' });
const calls: Record<string, { path: string; headers: Record<string, string> }> = {
  'no token': { path: '/rentals', headers: {} },
  'a good token': { path: '/rentals', headers: { authorization: \`Bearer \${good}\` } },
  'expired an hour ago': {
    path: '/rentals',
    headers: { authorization: \`Bearer \${await sign({ sub: 'ada', exp: Math.floor(Date.now() / 1000) - 3600 })}\` },
  },
  'made for the invoices service': {
    path: '/rentals',
    headers: { authorization: \`Bearer \${await sign({ sub: 'ada', aud: 'invoices' })}\` },
  },
  'signed with another secret': {
    path: '/rentals',
    headers: { authorization: \`Bearer \${await sign({ sub: 'ada' }, 'someone-elses-secret-of-32-bytes-or-more')}\` },
  },
  'the good token in the query': { path: \`/rentals?--authorization=Bearer%20\${good}\`, headers: {} },
};
const result: Record<string, unknown> = {};
for (const [label, call] of Object.entries(calls)) {
  seen.length = 0;
  const answer = await app.inject({ method: 'GET', ...call });
  result[label] =
    answer.status < 400 ? { status: answer.status, ...(seen[0] as object) } : \`\${answer.status} \${(answer.body as { name: string }).name}\`;
}
out('the answers', result);
await app.stop();`,
      },
    ],
    nest: '`@nestjs/passport` with `passport-jwt`, or `@nestjs/jwt` in a guard of your own: the issuer and the audience are options you may leave out, and every failure is the same 401.',
  },
  {
    id: 'provider',
    level: 'expert',
    label: 'The security provider',
    summary:
      'Every security decorator that needs code asks one object, the provider of the `security` area (a `SecurityProvider`), attached once at startup: `JwtSecurityProvider` of `@leyyo/security-jwt` (the `jwt` scheme), or `PlainSecurityProvider` of `@leyyo/security` for a service without JWTs, with the schemes it needs. Its methods are named after the decorators: `schemes()` for `@Authenticate`, `loadPermissions(ctx)` for `@LoadPermissions`, `loadSubject` for `@LoadSubject`, `hasPermission` / `hasRole` / `hasGroup` and their `deny` forms (by default the names in `PERMISSIONS`, `ROLES`, `GROUPS`), `facet` for `@Facet` (closed by default), `recordSubject` for `@AuthorizeQuery` / `@AuthorizeRecord`, `gates()`, `isMachine(claims)`, `verifyBinding(ctx, cnf)`. A method without a default must be overridden when its decorator is used, or the start fails (`leyyo.security.provider.missing-hook`); a security decorator without a provider fails it too (`leyyo.security.provider.none`). The callbacks of the decorators are fixed, so the provider is the one way in: an IAM product, or an application that changes one answer, extends the provider and its setup (`SecuritySetup`, `JwtSecuritySetup`). `.security({ defaultSchemes, schemes })` adds schemes (`basicAuth.scheme(verify)`, `apiKeyAuth.scheme(verify)`, or an own `AuthScheme`, `{ extract, verify, challenge? }`) and names those of a bare `@Authenticate()` (`SecurityOptions`; the setup collects `SecuritySetupOptions`). The default answers sit in objects of their own that a provider may call too: `permissionEvaluation` (`PermissionEvaluation`), `facetResolution` (`FacetResolution`), `tokenChecks` (`TokenChecks`), `gates`, `recordMarking` (`RecordMarking`) and `recordAccess` (`RecordAccess`, `actionOf(read)` for a `RecordRead` of `query` or `record`). The settings shared by the decorators are `SecurityConfig` (`SECURITY_RESOURCE_ID`, `SECURITY_ACR_LEVELS`, `SECURITY_IS_SUBLESS_MACHINE`).',
    examples: [
      {
        id: 'security-provider',
        title: 'A desk tool without JWTs',
        intro:
          'An own scheme reads a header and compares it in constant time; the provider is the plain one.',
        kind: 'run',
        logs: false,
        code: `import { Get } from '@leyyo/common-http';
import { AUTH_CLAIMS, CALL_REQUEST, NoInput, provider, type HandlerContext } from '@leyyo/core';
import { Controller, HttpServerHost } from '@leyyo/server';
import { Authenticate, CredentialsInvalidError, PlainSecurityProvider, secretMatcher } from '@leyyo/security';
import { testKit } from '@leyyo/test';

const DESK_TOKEN = 'desk-izmir-7f3a91'; // from a secret in real life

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

@Controller({ path: '/returns' })
@Authenticate()
class ReturnsDeskController {
  @Get()
  @NoInput()
  list(_input: undefined, ctx: HandlerContext): void {
    seen.push(ctx.get(AUTH_CLAIMS));
  }
}
const seen: unknown[] = [];

const app = await testKit.app({ classes: [ReturnsDeskController, HttpServerHost] });
out('the provider of each area', provider.report());
const result: Record<string, unknown> = {};
for (const [label, headers] of Object.entries({
  'no token': {},
  'a wrong token': { 'desk-token': 'guess' },
  'the desk token': { 'desk-token': DESK_TOKEN },
})) {
  seen.length = 0;
  const answer = await app.inject({ method: 'GET', path: '/returns', headers });
  result[label] = answer.status < 400 ? { status: answer.status, claims: seen[0] } : \`\${answer.status} \${(answer.body as { name: string }).name}\`;
}
out('the answers', result);
await app.stop();`,
      },
    ],
    nest: 'A Passport strategy per scheme and a guard per check, each set up on its own; nothing says which one answers a decorator, and a guard can be left out.',
  },
  {
    id: 'permissions',
    principles: ['least-privilege'],
    label: 'Permissions, roles and @Public',
    summary:
      "`@LoadPermissions` asks `loadPermissions(ctx)` of the security provider for what IAM grants the caller (`{ permissions, roles, groups }`, or `false` for 403) and writes each list it gets; an application changes the answer by extending the provider, the one way in. `@HasPermission`, `@HasRole`, `@HasGroup` and their `Deny` forms check them. Under `@Resource('rental')` a permission is an action on that resource: `rental:cancel`, or `glo:cancel` for every resource. Permissions never come from the token, and neither do groups unless `SECURITY_JWT_GROUPS_CLAIM` names a claim. A deny rule wins over every grant: `@DenyPermission('read-only')` refuses a caller who holds `glo:read-only`, whatever else it holds. In code `this:<action>` names the project group of the service (`this:set-immutable` is `gateway:set-immutable` in every service of gateway-mono), so the same code runs in each of them; `permissionEvaluation.resolve('this:sync')` gives the full name, from `systemInfo.project` (a `this:` permission without one is a developer error at the start). The default answers compare names (`PermissionScope` is what a check sees of the call); a product overrides `hasPermission`, `hasRole` and `hasGroup` of its provider and `permissionCheck.has(action, resource)` of `@leyyo/core` asks the same answer. Every rule that reads the caller needs `@Authenticate` in its chain (the app’s, the class’s or the method’s): the permission, role and group rules, `@LoadPermissions`, the claim rules, `@RequireScope` and the other token rules. One without it fails the start (`leyyo.security.auth.no-authentication`, naming the class or the method), since an anonymous call would reach it and the route would count as secured. The gates, the skips (`@SkipClaim`, `@SkipTokenCheck`) and the policies (`@LoadSubject`, `@Authorize`, whose subject comes from `loadSubject` of the provider) are left out of this check: a gate may hold on a public route. `@Public` on a method opens it on purpose.",
    examples: [
      {
        id: 'security-permissions',
        title: 'Who may cancel a rental',
        intro: 'The permissions come from a map here; a product loads them from its IAM.',
        kind: 'run',
        logs: false,
        code: `import { caller } from '@leyyo/caller';
import { Get, Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { Authenticate, HasPermission, LoadPermissions, Public, Resource, type CallerGrants } from '@leyyo/security';
import { jose, JwtSecurityProvider, JwtSecuritySetup } from '@leyyo/security-jwt';
import { testKit } from '@leyyo/test';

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

// Once at startup.
VeloSecurityProvider.create()
  .jwt({ issuers: ['https://id.velo.example'], audiences: ['rentals'] })
  .attach();

@Controller({ path: '/rentals' })
@Resource('rental')
@Authenticate()
@LoadPermissions()
class RentalsController {
  @Post('/cancel')
  @HasPermission('cancel')
  cancel(): void {}

  @Get('/prices')
  @Public()
  prices(): void {}
}

const SECRET = 'velo-rentals-secret-of-32-bytes-at-least';
const tokenOf = (sub: string) =>
  new jose.SignJWT({ sub, iss: 'https://id.velo.example', aud: 'rentals' })
    .setProtectedHeader({ alg: 'HS256', typ: 'at+jwt' })
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(new TextEncoder().encode(SECRET));

const app = await testKit.app({
  classes: [RentalsController, HttpServerHost],
  config: {
    SECURITY_JWT_SECRET: SECRET,
  },
});
const result: Record<string, unknown> = {};
for (const user of ['ada', 'bob', 'cem']) {
  const answer = await app.inject({
    method: 'POST',
    path: '/rentals/cancel',
    headers: { authorization: \`Bearer \${await tokenOf(user)}\` },
  });
  result[\`\${user} (\${granted[user]?.join(', ')}) cancels\`] =
    answer.status < 400 ? answer.status : \`\${answer.status} \${(answer.body as { name: string }).name}\`;
}
result['no token, the prices'] = (await app.inject({ method: 'GET', path: '/rentals/prices' })).status;
out('the answers', result);
await app.stop();`,
      },
      {
        id: 'security-roles',
        title: 'Roles, groups and a grant taken back',
        intro:
          'Four people of the workshop; the grants come from the provider, as IAM would give them.',
        kind: 'run',
        logs: false,
        code: `import { caller } from '@leyyo/caller';
import { Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { Authenticate, DenyGroup, DenyPermission, DenyRole, HasGroup, HasPermission, HasRole, LoadPermissions, Resource, type CallerGrants } from '@leyyo/security';
import { jose, JwtSecurityProvider, JwtSecuritySetup } from '@leyyo/security-jwt';
import { testKit } from '@leyyo/test';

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

const SECRET = 'velo-rentals-secret-of-32-bytes-at-least';
const tokenOf = (sub: string) =>
  new jose.SignJWT({ sub, iss: 'https://id.velo.example', aud: 'rentals' })
    .setProtectedHeader({ alg: 'HS256', typ: 'at+jwt' })
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(new TextEncoder().encode(SECRET));

const app = await testKit.app({ classes: [BikesController, HttpServerHost], config: { SECURITY_JWT_SECRET: SECRET } });
const result: Record<string, unknown> = {};
for (const route of ['retire', 'repair']) {
  for (const user of Object.keys(iam)) {
    const answer = await app.inject({
      method: 'POST',
      path: \`/bikes/\${route}\`,
      headers: { authorization: \`Bearer \${await tokenOf(user)}\` },
    });
    result[\`\${user} \${route}s\`] = answer.status < 400 ? answer.status : \`\${answer.status} \${(answer.body as { name: string }).name}\`;
  }
}
out('the answers', result);
await app.stop();`,
      },
      {
        id: 'security-no-authentication',
        title: 'A scope rule with nobody to read it from',
        intro:
          'The fleet API asks for a scope but never authenticates the caller; the opening hours are a gate, which needs no caller.',
        kind: 'run',
        logs: false,
        code: `import { DeveloperError } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { Gate, gates, RequireScope } from '@leyyo/security';
import { JwtSecurityProvider } from '@leyyo/security-jwt';
import { testKit } from '@leyyo/test';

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

await testKit.app({ classes: [FleetController, HttpServerHost], config: { SECURITY_JWT_SECRET: 'velo-rentals-secret-of-32-bytes-at-least' } }).then(
  (app) => app.stop(),
  (e: unknown) =>
    out('the start', e instanceof DeveloperError ? { error: e.code, where: e.params['where'], rule: e.params['rule'] } : e),
);`,
      },
    ],
    nest: 'A `RolesGuard` of your own with `Reflector` and `@Roles(...)`; whether a route was meant to be open or forgotten is not checked.',
  },
  {
    id: 'unsecured',
    principles: ['secure-by-default', 'fail-fast'],
    label: 'A route that says nothing, and the environment',
    summary:
      'Every route says who may call it: a security rule in its chain (the app’s, the class’s or the method’s), or `@Public` when it is open on purpose. One that says neither is a developer warning at the start (`leyyo.server.route.unsecured` of `@leyyo/server`), and where the environment is production or staging it is closed too: it answers every call with the developer error `leyyo.http.unsecured-route` (500), so a forgotten `@Authenticate` never ships an open route; the other routes run as usual. The environment is `deployment.environment` of `@leyyo/core`: `DEPLOY_ENV`, else `NODE_ENV`, and `production` until one of them says otherwise. A process that states nothing outside Kubernetes keeps the conveniences of a developer machine but not its openings: its routes without security stay closed, the metrics, the API document and GraphQL introspection need their tokens, and its start logs a warning, `DEPLOY_ENV is not set: the security checks act as in production`. In a pod an unstated environment fails the start (`leyyo.core.environment.unset`). `DEPLOY_ENV=development` (which `npm run dev` of `leyyo new` sets) or `test` turns the closing into the warning only; `SERVER_SHOULD_CLOSE_UNSECURED_ROUTES=false` keeps such routes open in production too, with the warning, for a service that has not marked its routes yet. Leyyo’s own controllers (health, metrics, hooks) are not checked: each package decides how its endpoints open.',
    examples: [
      {
        id: 'security-unsecured',
        title: 'A price list nobody marked',
        intro:
          'The same controller started twice: with no environment stated, then on a developer machine that says so.',
        kind: 'run',
        code: `import { DeveloperError } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { Public } from '@leyyo/security';
import { JwtSecurityProvider } from '@leyyo/security-jwt';
import { testKit } from '@leyyo/test';

@Controller({ path: '/prices' })
class PricesController {
  @Get('/bikes')
  bikes(): void {}

  @Get('/scooters')
  @Public()
  scooters(): void {}
}

const answersOf = async (config: Record<string, string>) => {
  JwtSecurityProvider.create()
    .jwt({ issuers: ['https://id.velo.example'], audiences: ['rentals'] })
    .attach(); // once at startup; here once per start, since a stop detaches it
  const app = await testKit.app({ classes: [PricesController, HttpServerHost], config: { SECURITY_JWT_SECRET: 'velo-rentals-secret-of-32-bytes-at-least', ...config } });
  const result: Record<string, unknown> = {};
  for (const path of ['/prices/bikes', '/prices/scooters']) {
    result[path] = (await app.inject({ method: 'GET', path })).status;
  }
  // What the service logged about the route and the environment: the warnings, the error behind a 500.
  result['logged'] = app.logs
    .filter((l) => /unsecured|DEPLOY_ENV/.test(\`\${l.message} \${(l.error as { code?: string } | undefined)?.code}\`))
    .map((l) => \`\${l.level}: \${(l.error as { code?: string } | undefined)?.code ?? l.message}\`);
  await app.stop();
  return result;
};
out('no environment stated', await answersOf({}));
out('DEPLOY_ENV development', await answersOf({ DEPLOY_ENV: 'development' }));`,
      },
    ],
    nest: 'A route without a guard is open, in every environment; a global guard closes all of them, and `@Public()` is a metadata key of your own that the guard reads.',
  },
  {
    id: 'claims',
    label: 'What the token itself must say',
    summary:
      "Rules on the claims of the verified credential, each 403 with its own error (`ClaimRequiredError`, `ClaimDeniedError`) and the claim’s name, never its value: `@AllowClaim('tier', 'gold')`, `@DenyClaim`, `@RequireClaim`, `@CheckClaim(name, fn)` (only `true` from `fn` passes, so a test that answers a length or a promise refuses the call; an `async` test is a developer error where the decorator is written, `leyyo.security.claim.async-test`); values are compared strictly, a list claim matches when one element does, dotted names reach nested claims, and `claimTexts.of(value)` reads the text values of a claim the way the checks do (schemes use it for their own claims); and token checks for the rest of the standards: a user’s or a machine’s token (`@DenyM2m`, `@RequireM2m`), the strength of the sign-in (`@RequireAcr`, `@RequireAmr('mfa')`), its age (`@MaxAuthAge`), a delegated token (`@DenyDelegation`), a bound token (DPoP, mTLS).",
    examples: [
      {
        id: 'security-claims',
        title: 'Long rentals: gold members who signed in with MFA',
        intro: 'Four tokens of the same user, with other claims.',
        kind: 'run',
        logs: false,
        code: `import { Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { AllowClaim, Authenticate, DenyM2m, RequireAmr } from '@leyyo/security';
import { jose, JwtSecurityProvider } from '@leyyo/security-jwt';
import { testKit } from '@leyyo/test';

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

const SECRET = 'velo-rentals-secret-of-32-bytes-at-least';
const tokenOf = (claims: jose.JWTPayload) =>
  new jose.SignJWT({ iss: 'https://id.velo.example', aud: 'rentals', ...claims })
    .setProtectedHeader({ alg: 'HS256', typ: 'at+jwt' })
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(new TextEncoder().encode(SECRET));

const app = await testKit.app({
  classes: [LongRentalsController, HttpServerHost],
  config: {
    SECURITY_JWT_SECRET: SECRET,
  },
});
const tokens: Record<string, jose.JWTPayload> = {
  'gold, mfa': { sub: 'ada', azp: 'velo-web', tier: 'gold', amr: ['pwd', 'mfa'] },
  'silver, mfa': { sub: 'ada', azp: 'velo-web', tier: 'silver', amr: ['pwd', 'mfa'] },
  'gold, password only': { sub: 'ada', azp: 'velo-web', tier: 'gold', amr: ['pwd'] },
  'a service': { sub: 'billing', azp: 'billing', tier: 'gold', amr: ['mfa'] },
};
const result: Record<string, unknown> = {};
for (const [label, claims] of Object.entries(tokens)) {
  const answer = await app.inject({
    method: 'POST',
    path: '/long-rentals',
    headers: { authorization: \`Bearer \${await tokenOf(claims)}\` },
  });
  result[label] =
    answer.status < 400 ? answer.status : \`\${answer.status} \${(answer.body as { name: string }).name}\`;
}
out('the answers', result);
await app.stop();`,
      },
      {
        id: 'security-claims-test',
        title: 'A claim test that answers a length',
        intro:
          'A test typed with `any` slips past TypeScript; the check reads its answer strictly instead.',
        kind: 'run',
        logs: false,
        code: `import { DeveloperError } from '@leyyo/core';
import { Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { Authenticate, CheckClaim } from '@leyyo/security';
import { jose, JwtSecurityProvider } from '@leyyo/security-jwt';
import { testKit } from '@leyyo/test';

JwtSecurityProvider.create()
  .jwt({ issuers: ['https://id.velo.example'], audiences: ['rentals'] })
  .attach();

try {
  // An async test, written in a decorator: refused before the class exists.
  CheckClaim('licence', (async (v: unknown) => v !== undefined) as unknown as (v: unknown) => boolean);
} catch (e) {
  out('an async claim test', e instanceof DeveloperError ? e.code : e);
}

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

const SECRET = 'velo-rentals-secret-of-32-bytes-at-least';
const token = await new jose.SignJWT({ sub: 'ada', iss: 'https://id.velo.example', aud: 'rentals', licences: ['AM', 'B'] })
  .setProtectedHeader({ alg: 'HS256', typ: 'at+jwt' })
  .setIssuedAt()
  .setExpirationTime('1h')
  .sign(new TextEncoder().encode(SECRET));

const app = await testKit.app({ classes: [ScootersController, HttpServerHost], config: { SECURITY_JWT_SECRET: SECRET } });
const result: Record<string, unknown> = {};
for (const path of ['/scooters/loose', '/scooters/strict']) {
  const answer = await app.inject({ method: 'POST', path, headers: { authorization: \`Bearer \${token}\` } });
  result[path] = answer.status < 400 ? answer.status : \`\${answer.status} \${(answer.body as { name: string }).name}\`;
}
out('licences AM and B', result);
await app.stop();`,
      },
    ],
    nest: 'A guard of your own reads `request.user` and compares the claims; `acr`, `amr` and machine tokens have no helpers.',
  },
  {
    id: 'token-checks',
    level: 'expert',
    label: 'Rules on the token: issuer, audience, client, scope and more',
    summary:
      "Each rule names one claim of the verified token and fails with its own error. `@CheckIssuer(...)` and `@CheckAudience(...)` narrow `iss` and `aud` for a route (401); `@RequireScope('fleet.read')` asks for an OAuth2 scope in `scope` (space separated) or `scp` (403, stacked decorators all pass). The token checks of the standards, each 403: `@AllowOwnAudience()` (`aud` names this service, `SECURITY_RESOURCE_ID`, `AudienceNotAllowedError`), `@AllowClient(...)` (`azp` or `client_id`, `ClientNotAllowedError`), `@DenyM2m()` / `@RequireM2m()` (a user's or a machine's token, `MachineTokenDeniedError` / `UserTokenDeniedError`; a machine token is one whose `sub` is its client, `isMachine` of the provider, `tokenChecks.isMachine`), `@AllowM2m()` (a machine token passes the permission, role and group rules), `@DenyDelegation()` (no `act`, RFC 8693, `DelegationDeniedError`), `@RequireAcr('high')` (`acr` at least this level of `SECURITY_ACR_LEVELS`, `AuthLevelTooLowError`), `@RequireAmr(...)` (`AuthMethodRequiredError`), `@MaxAuthAge(seconds)` (`auth_time`, `AuthTooOldError`), `@RequireBoundToken()` (`cnf` with a DPoP or mTLS proof that `verifyBinding` of the provider checks, `TokenNotBoundError`) and `@RequireAuthorizationDetails('payment_initiation')` (RFC 9396, `AuthorizationDetailsRequiredError`). On a method `@SkipTokenCheck('client', 'acr')` cancels families of the class (`TokenCheckFamily`: `audience`, `client`, `machine`, `delegation`, `acr`, `amr`, `auth-time`, `bound`, `authorization-details`) and `@SkipClaim('tier')` the class rule of one claim. A rule that cannot hold is refused at the start: `@AllowM2m` or `@RequireM2m` next to `@RequireAcr`, an unknown `acr` level.",
    examples: [
      {
        id: 'security-token-checks',
        title: 'A fleet API for the web app, a partner and a service',
        intro:
          'One controller, its class rules and the rules of its routes; each call shows the rule that answered.',
        kind: 'run',
        logs: false,
        code: `import { Get, Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { AllowClaim, AllowClient, AllowOwnAudience, Authenticate, CheckIssuer, DenyDelegation, MaxAuthAge, RequireAcr, RequireAuthorizationDetails, RequireM2m, RequireScope, SkipClaim, SkipTokenCheck } from '@leyyo/security';
import { jose, JwtSecurityProvider } from '@leyyo/security-jwt';
import { testKit } from '@leyyo/test';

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

const SECRET = 'velo-rentals-secret-of-32-bytes-at-least';
const now = () => Math.floor(Date.now() / 1000);
const tokenOf = (claims: jose.JWTPayload) =>
  new jose.SignJWT({ iss: 'https://id.velo.example', aud: 'fleet', ...claims })
    .setProtectedHeader({ alg: 'HS256', typ: 'at+jwt' })
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(new TextEncoder().encode(SECRET));

const app = await testKit.app({
  classes: [FleetController, HttpServerHost],
  config: { SECURITY_JWT_SECRET: SECRET, SECURITY_RESOURCE_ID: 'fleet' },
});
const ada = { sub: 'ada', azp: 'velo-web', tier: 'gold' };
const payout = { ...ada, acr: 'high', auth_time: now() - 60, authorization_details: [{ type: 'payment_initiation' }] };
const calls: Record<string, { method: 'GET' | 'POST'; path: string; claims: jose.JWTPayload }> = {
  'bikes, with fleet.read': { method: 'GET', path: '/fleet/bikes', claims: { ...ada, scope: 'fleet.read profile' } },
  'bikes, without the scope': { method: 'GET', path: '/fleet/bikes', claims: ada },
  'bikes, from an unknown client': { method: 'GET', path: '/fleet/bikes', claims: { ...ada, azp: 'scraper', scope: 'fleet.read' } },
  'a payout, signed in strongly a minute ago': { method: 'POST', path: '/fleet/payouts', claims: payout },
  'a payout, signed in an hour ago': { method: 'POST', path: '/fleet/payouts', claims: { ...payout, auth_time: now() - 3600 } },
  'a payout, by a support agent for ada': { method: 'POST', path: '/fleet/payouts', claims: { ...payout, act: { sub: 'support-7' } } },
  'a payout, from the partner issuer': { method: 'POST', path: '/fleet/payouts', claims: { ...payout, iss: 'https://partners.velo.example' } },
  'a sync, by the billing service': { method: 'POST', path: '/fleet/sync', claims: { sub: 'billing', azp: 'billing' } },
  'a sync, by ada': { method: 'POST', path: '/fleet/sync', claims: ada },
};
const result: Record<string, unknown> = {};
for (const [label, call] of Object.entries(calls)) {
  const answer = await app.inject({
    method: call.method,
    path: call.path,
    headers: { authorization: \`Bearer \${await tokenOf(call.claims)}\` },
  });
  result[label] = answer.status < 400 ? answer.status : \`\${answer.status} \${(answer.body as { name: string }).name}\`;
}
out('the answers', result);
await app.stop();`,
      },
    ],
    nest: 'Each check is a guard of your own over `request.user`: the client, the scope, `acr`, `auth_time`, `act` and RFC 9396 details have no helpers, and a skipped check is an `if` in the guard.',
  },
  {
    id: 'gates',
    level: 'expert',
    label: 'Gates: named conditions of a call',
    summary:
      "A gate is a named condition of the call (work hours, a recent MFA, a second approver), never free code in the data. `@GateHandler('work-hours')` on a public method of an injectable registers it at the start, or `gates.register(name, check)` in code (`GateCheck`, given a `GateQuestion`: the gate, the action, the resource and the `scope` of the call, which reads `AUTH_CLAIMS`, `PERMISSIONS` and the rest by token). `@Gate('work-hours', 'mfa-recent')` runs gates on an endpoint after the permissions are loaded; all must pass, else `GateClosedError` (403) naming the first closed one. A grant of IAM may carry gates too: the provider's evaluator asks `gates.passes(names, scope, action, resource)` for each allowing grant, and the provider can give gates of its own (`gates()`). A gate is synchronous: it reads the call, it never waits for a service, and only `true` lets it pass (a truthy `1` or `'yes'` closes it). What it needs from outside is loaded into the call before the gates run, by an enricher or `@LoadPermissions`. An `async` check is a developer error, `leyyo.security.gate.async`, where it can first be seen: `gates.register` refuses an `async` function, an `async` `@GateHandler` method fails the start, and a plain function that answers a promise anyway fails the call when it is asked (500, never a pass). An unknown gate fails the start for `@Gate` (`leyyo.security.gate.unknown`). A gate reads no caller, so it may stand on a route without `@Authenticate`: a route open to everyone in work hours.",
    examples: [
      {
        id: 'security-gates',
        title: 'Refunds only in work hours, after a recent MFA',
        intro:
          'One gate is a method of an injectable, the other is registered in code; the clock is set by the example.',
        kind: 'run',
        logs: false,
        code: `import { AUTH_CLAIMS, Injectable } from '@leyyo/core';
import { Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { Authenticate, Gate, GateHandler, gates, type GateQuestion } from '@leyyo/security';
import { jose, JwtSecurityProvider } from '@leyyo/security-jwt';
import { testKit } from '@leyyo/test';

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

@Controller({ path: '/refunds' })
@Authenticate()
class RefundsController {
  @Post()
  @Gate('work-hours', 'mfa-recent')
  refund(): void {}
}

const SECRET = 'velo-rentals-secret-of-32-bytes-at-least';
const now = () => Math.floor(Date.now() / 1000);
const tokenOf = (claims: jose.JWTPayload) =>
  new jose.SignJWT({ sub: 'desk-1', iss: 'https://id.velo.example', aud: 'rentals', ...claims })
    .setProtectedHeader({ alg: 'HS256', typ: 'at+jwt' })
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(new TextEncoder().encode(SECRET));

const app = await testKit.app({ classes: [ShopGates, RefundsController, HttpServerHost], config: { SECURITY_JWT_SECRET: SECRET } });
const cases: Record<string, { at: number; claims: jose.JWTPayload }> = {
  'at 10, MFA five minutes ago': { at: 10, claims: { amr: ['pwd', 'mfa'], auth_time: now() - 300 } },
  'at 10, a password only': { at: 10, claims: { amr: ['pwd'], auth_time: now() - 300 } },
  'at 22, MFA five minutes ago': { at: 22, claims: { amr: ['pwd', 'mfa'], auth_time: now() - 300 } },
};
const result: Record<string, unknown> = {};
for (const [label, c] of Object.entries(cases)) {
  hour = c.at;
  const answer = await app.inject({ method: 'POST', path: '/refunds', headers: { authorization: \`Bearer \${await tokenOf(c.claims)}\` } });
  result[label] =
    answer.status < 400
      ? answer.status
      : { status: answer.status, error: (answer.body as { name: string }).name, gate: (answer.body as { params: { gate: string } }).params.gate };
}
out('the answers', result);
out('the gates of the process', gates.names());
await app.stop();`,
      },
      {
        id: 'security-gates-sync',
        title: 'A gate that waits for the database',
        intro:
          'An `async` gate would answer a promise, and a promise is not `true`; each mistake is caught at the earliest point it can be seen.',
        kind: 'run',
        logs: false,
        code: `import { DeveloperError, Injectable } from '@leyyo/core';
import { Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { Authenticate, Gate, GateHandler, gates, type GateCheck } from '@leyyo/security';
import { JwtSecurityProvider } from '@leyyo/security-jwt';
import { testKit } from '@leyyo/test';

JwtSecurityProvider.create()
  .jwt({ issuers: ['https://id.velo.example'], audiences: ['rentals'] })
  .attach();

const keyOf = (e: unknown) => (e instanceof DeveloperError ? e.code : e);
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

await testKit
  .app({ classes: [RentalGates, RentalsController, HttpServerHost], config: { SECURITY_JWT_SECRET: 'velo-rentals-secret-of-32-bytes-at-least' } })
  .then(
    (app) => app.stop(),
    (e: unknown) => out('the start, with an async @GateHandler', keyOf(e)),
  );

// Checks that only plain JavaScript (or a cast) lets through: a promise and a truthy value.
const scope = { find: () => undefined };
gates.register('one-bike', (() => 1) as unknown as GateCheck);
out('a gate that answers 1', gates.passes(['one-bike'], scope));
gates.register('bike-later', (() => freeBikes().then((n) => n > 0)) as unknown as GateCheck);
try {
  gates.passes(['bike-later'], scope);
} catch (e) {
  out('a gate that answers a promise, when it is asked', keyOf(e));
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
        title: 'Riders see their own rentals; a closed one is never changed',
        intro: 'The subject is who acts: here from the code, in a call from `@LoadSubject`.',
        kind: 'run',
        logs: false,
        code: `import { Allow, Deny, Policy, policy, PolicyDeniedError } from '@leyyo/security';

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

const ada: Rider = { userId: 'ada' };
const desk: Rider = { userId: 'desk-1', isStaff: true };
const rentals = [new Rental('r-1', 'ada'), new Rental('r-2', 'bob'), new Rental('r-3', 'ada', 'closed')];

out('ada reads', (await policy.filter('read', rentals, ada)).map((r) => r.id));
out('the desk reads', (await policy.filter('read', rentals, desk)).map((r) => r.id));
out('may update', {
  'ada, her open rental': await policy.can('update', rentals[0], ada),
  'ada, her closed rental': await policy.can('update', rentals[2], ada),
  'the desk, a closed rental': await policy.can('delete', rentals[2], desk),
});
try {
  await policy.authorize('update', rentals[1], ada);
} catch (e) {
  out('ada updates bob’s', { error: (e as PolicyDeniedError).name, params: (e as PolicyDeniedError).params });
}
void RentalPolicy;`,
      },
      {
        id: 'security-authorize',
        title: 'The same policy on a route',
        intro:
          'The subject comes from the provider for each call; the list is filtered, one record is refused.',
        kind: 'run',
        logs: false,
        code: `import { caller } from '@leyyo/caller';
import { arrayType, Field, Input, Output, toNode } from '@leyyo/core';
import { Get, Path } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { Allow, Authenticate, Authorize, LoadSubject, Policy, type PolicySubject } from '@leyyo/security';
import { jose, JwtSecurityProvider, JwtSecuritySetup } from '@leyyo/security-jwt';
import { testKit } from '@leyyo/test';

class Trip {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') riderId!: string;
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
  @Path() @Field('leyyo.core.PlainText') id!: string;
}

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

const SECRET = 'velo-rentals-secret-of-32-bytes-at-least';
const tokenOf = (sub: string) =>
  new jose.SignJWT({ sub, iss: 'https://id.velo.example', aud: 'rentals' })
    .setProtectedHeader({ alg: 'HS256', typ: 'at+jwt' })
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(new TextEncoder().encode(SECRET));

const app = await testKit.app({ classes: [TripsController, HttpServerHost], config: { SECURITY_JWT_SECRET: SECRET } });
const headers = { authorization: \`Bearer \${await tokenOf('ada')}\` };
out('ada lists the trips', ((await app.inject({ method: 'GET', path: '/trips', headers })).body as Trip[]).map((t) => t.id));
const other = await app.inject({ method: 'GET', path: '/trips/t-2', headers });
out('ada reads bob’s trip', \`\${other.status} \${(other.body as { name: string }).name}\`);
void TripPolicy;
await app.stop();`,
      },
    ],
    nest: "CASL in a service of your own (`ability.can('update', rental)`), or checks written in each handler.",
  },
  {
    id: 'record-rules',
    level: 'guru',
    principles: ['least-privilege'],
    label: 'Record markers and record rules',
    summary:
      "A list that must keep `limit`, `offset` and `total` right can not be filtered after the read: the rules go into the query. The record class says what the rules may trust with markers: `@Owner()` (the owner, never denied), `@Parent()` (the parent record), `@Classification()` (compared with the caller's clearance), `@Boundary('location')` (a business object of a model) on fields, and `@Contains(Task)` on a class that may be the parent of other records (`RecordRef`). `recordMarking.of(cls)` gives them (`RecordMarkers`; `isMarked`), with those of parent classes; a marker on two fields is a developer error. `@AuthorizeQuery('see')` on an endpoint makes its lists and reports read only the records the caller may act on; `@AuthorizeRecord('update')` makes its reads of one record find only such a record (a hidden one is 404) and its writes refuse one (404, or 403 for a record stored where the caller could not see it). Both ask `recordSubject({ action, cls, markers })` of the provider (`RecordQuestion`): `'all'`, `'none'`, or a `RecordSubject` (the user, ACL `tokens`, `allowParents`, `denyParents`, `classifications`, `boundaries` as OR of AND terms), and `recordAccess.conditions(action, cls)` turns it into conditions on the record (`RecordCondition`: `RecordFieldCondition` or `RecordOrCondition`, with a `RecordConditionOp`); the ACL fields are `_auth.allowTokens`, `_auth.denyTokens`, `_auth.inheritLineage` and `_auth.lineage` (`RecordAccessConfig`, `SECURITY_RECORD_*`). The store applies them (`@leyyo/security-entity` for `@leyyo/entity`, which registers with `recordAccess.useApplier`); without a provider that answers `recordSubject`, or without an applier, the start fails (`leyyo.security.record.no-applier`), also for an `@AuthorizeQuery` added for the whole app with `pipeline.use(registry.get(AuthorizeQuery), 'see')`, whose error names `the app pipeline`. The markers are facts the rules trust, so the store guards them on a caller's writes: changing one needs `set-marker`.",
    examples: [
      {
        id: 'security-record-rules',
        title: 'The tasks of a workshop, filtered in the query',
        intro:
          'The conditions a store would add to its query for two callers, from the markers of the class and what the provider says of each.',
        kind: 'run',
        logs: false,
        code: `import { caller } from '@leyyo/caller';
import { Field, NoInput } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { Authenticate, Boundary, Classification, Contains, Owner, Parent, recordAccess, recordMarking, type RecordQuestion, type RecordSubject } from '@leyyo/security';
import { jose, JwtSecurityProvider, JwtSecuritySetup } from '@leyyo/security-jwt';
import { testKit } from '@leyyo/test';

class Task {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') @Owner() createdBy!: string;
  @Field('leyyo.core.PlainText') @Parent() projectId!: string;
  @Field('leyyo.core.PlainText') @Classification() level!: string;
  @Field('leyyo.core.PlainText') @Boundary('location') branchId!: string;
}
@Contains(Task)
class Project {
  @Field('leyyo.core.PlainText') id!: string;
}

// What IAM knows of each caller, for the record rules.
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

const seen: unknown[] = [];
@Controller({ path: '/tasks' })
@Authenticate()
class TasksController {
  @Get()
  @NoInput()
  async list(_input: undefined): Promise<void> {
    seen.push(await recordAccess.conditions('see', Task)); // what @AuthorizeQuery('see') gives the store
  }
}

const SECRET = 'velo-rentals-secret-of-32-bytes-at-least';
const tokenOf = (sub: string) =>
  new jose.SignJWT({ sub, iss: 'https://id.velo.example', aud: 'rentals' })
    .setProtectedHeader({ alg: 'HS256', typ: 'at+jwt' })
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(new TextEncoder().encode(SECRET));

out('the markers of Task', recordMarking.of(Task));
out('Project may contain', recordMarking.of(Project).contains.map((c) => c.name));
const app = await testKit.app({ classes: [TasksController, HttpServerHost], config: { SECURITY_JWT_SECRET: SECRET } });
for (const user of ['ada', 'auditor']) {
  seen.length = 0;
  await app.inject({ method: 'GET', path: '/tasks', headers: { authorization: \`Bearer \${await tokenOf(user)}\` } });
  out(\`the conditions for \${user}\`, seen[0] ?? 'no conditions: every record');
}
await app.stop();`,
      },
      {
        id: 'security-record-app-wide',
        title: 'Every list of the app filtered, and no store to do it',
        intro:
          'The service adds `@AuthorizeQuery` to every route at once, but never installed the package of its store.',
        kind: 'run',
        logs: false,
        code: `import { DeveloperError, pipeline, registry } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { Authenticate, AuthorizeQuery, type RecordSubject } from '@leyyo/security';
import { JwtSecurityProvider, JwtSecuritySetup } from '@leyyo/security-jwt';
import { testKit } from '@leyyo/test';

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

await testKit.app({ classes: [TasksController, HttpServerHost], config: { SECURITY_JWT_SECRET: 'velo-rentals-secret-of-32-bytes-at-least' } }).then(
  (app) => app.stop(),
  (e: unknown) => out('the start', e instanceof DeveloperError ? { error: e.code, where: e.params['where'], fix: e.params['fix'] } : e),
);`,
      },
    ],
    nest: 'The filter is a `where` written in each repository by hand, after or inside the query; nothing ties it to the routes, and a list filtered after the read gives a wrong `total`.',
  },
  {
    id: 'fields',
    principles: ['least-privilege'],
    label: 'Fields only some may see',
    summary:
      "Rules on a field of a DTO, one per operation of the literal `FieldOperation` (`FieldOperationItems`: `view`, `set`, `update`, `clear`): `@CanView`, `@CanSet`, `@CanUpdate`, `@CanClear` and their `Deny` forms (`@DenyView`, `@DenySet`, `@DenyUpdate`, `@DenyClear`), each by permission, role or group (`FieldAccessRule`). An answer leaves out the fields the caller may not see, whoever wrote the handler; a write the caller may not make is refused by `fieldGuard.authorizeWrite(cls, previous, input)` of `@leyyo/core` with `FieldAccessDeniedError` (403), also in nested DTOs (named by path: `team.1.pay`), and the repositories of `@leyyo/entity` call it before they write. A deny wins over a grant. A field marked `@Facet('roster')` is decided by data instead: `facetResolution` asks `facet({ facet, operation, cls, resource, scope })` of the provider (`FacetQuestion`), closed by default; the `Deny` rules of the field still win. `fieldAccess` reads the rules of a class (`rulesOf`, `canView`, `viewerOf`; `FieldAccessEngine`).",
    examples: [
      {
        id: 'security-fields',
        title: 'The income of a bike, for finance only',
        intro: 'The same handler, two callers: the field is left out for one of them.',
        kind: 'run',
        logs: false,
        code: `import { Field, Output } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { caller } from '@leyyo/caller';
import { Authenticate, CanView, LoadPermissions, type CallerGrants } from '@leyyo/security';
import { jose, JwtSecurityProvider, JwtSecuritySetup } from '@leyyo/security-jwt';
import { testKit } from '@leyyo/test';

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

class BikeView {
  @Field('leyyo.core.PlainText') model!: string;
  @Field('leyyo.core.Integer') @CanView({ permission: ['bike:see-income'] }) incomeEur!: number;
}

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

const SECRET = 'velo-rentals-secret-of-32-bytes-at-least';
const tokenOf = (sub: string) =>
  new jose.SignJWT({ sub, iss: 'https://id.velo.example', aud: 'rentals' })
    .setProtectedHeader({ alg: 'HS256', typ: 'at+jwt' })
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(new TextEncoder().encode(SECRET));

const app = await testKit.app({
  classes: [BikesController, HttpServerHost],
  config: {
    SECURITY_JWT_SECRET: SECRET,
  },
});
for (const user of ['fin', 'ada']) {
  const answer = await app.inject({
    method: 'GET',
    path: '/bikes/b-17',
    headers: { authorization: \`Bearer \${await tokenOf(user)}\` },
  });
  out(\`\${user} gets\`, answer.body);
}
await app.stop();`,
      },
      {
        id: 'security-field-writes',
        title: 'Who sees and changes the pay of a mechanic',
        intro:
          'Three callers read the same record, then try to change it; the shift is a facet the provider decides.',
        kind: 'run',
        logs: false,
        code: `import { caller } from '@leyyo/caller';
import { Field, fieldGuard, Input, NoInput, Output } from '@leyyo/core';
import { Body, Get, Patch } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { Authenticate, CanUpdate, CanView, DenyClear, DenyView, Facet, LoadPermissions, type CallerGrants, type FacetQuestion } from '@leyyo/security';
import { jose, JwtSecurityProvider, JwtSecuritySetup } from '@leyyo/security-jwt';
import { testKit } from '@leyyo/test';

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

class Mechanic {
  @Field('leyyo.core.PlainText') name!: string;
  @Field('leyyo.core.Integer') @CanView({ role: ['finance'] }) @CanUpdate({ role: ['finance'] }) @DenyClear({ role: ['finance'] }) payEur!: number;
  @Field('leyyo.core.PlainText') @DenyView({ group: ['contractors'] }) note!: string;
  @Field('leyyo.core.PlainText') @Facet('roster') shift!: string;
}
class PayChange {
  @Body() @Field('leyyo.core.Integer') payEur!: number;
}

let mechanic = Object.assign(new Mechanic(), { name: 'Deniz', payEur: 2400, note: 'Prefers e-bikes', shift: 'mornings' });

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

const SECRET = 'velo-rentals-secret-of-32-bytes-at-least';
const tokenOf = (sub: string) =>
  new jose.SignJWT({ sub, iss: 'https://id.velo.example', aud: 'rentals' })
    .setProtectedHeader({ alg: 'HS256', typ: 'at+jwt' })
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(new TextEncoder().encode(SECRET));

const app = await testKit.app({ classes: [MechanicsController, HttpServerHost], config: { SECURITY_JWT_SECRET: SECRET } });
const as = async (user: string) => ({ authorization: \`Bearer \${await tokenOf(user)}\` });
const reads: Record<string, unknown> = {};
for (const user of Object.keys(iam)) {
  reads[user] = (await app.inject({ method: 'GET', path: '/mechanics/m-1', headers: await as(user) })).body;
}
out('each reads', reads);
const changes: Record<string, unknown> = {};
for (const user of ['maya', 'fin']) {
  const answer = await app.inject({ method: 'PATCH', path: '/mechanics/m-1', headers: await as(user), body: { payEur: 2600 } });
  changes[\`\${user} raises the pay\`] = answer.status < 400 ? (answer.body as { payEur: number }).payEur : \`\${answer.status} \${(answer.body as { name: string }).name}\`;
}
out('the changes', changes);
await app.stop();`,
      },
    ],
    nest: '`ClassSerializerInterceptor` with `@Expose({ groups: [...] })` and groups chosen per call by code of your own; nothing refuses a write of a field.',
  },

  {
    id: 'schemes',
    label: 'More than one way in',
    summary:
      "`@Authenticate('jwt', 'api-key')` takes the one credential a call carries among the schemes it lists: a JWT for people, an API key for partners and machines (`@leyyo/security-api-key`), a user and password for tools (`@leyyo/security-basic`), or a scheme of your own (`{ extract, verify, challenge? }`), each given to the provider: `.security({ schemes: { 'api-key': apiKeyAuth.scheme(verify) } })`. A call with two credentials is refused (`MultipleCredentialsError`, 400), never quietly decided, and a wrong credential fails with its scheme’s error instead of falling through to the next scheme. The application checks the credential itself: `apiKeyAuth.scheme(verify)` gives the key to an `ApiKeyVerifier`, which answers an `ApiKeyIdentity` (`clientId`, `userId`, `claims`) or `undefined`; `basicAuth.scheme(verify)` gives the user and the password to a `BasicVerifier`, which answers a `BasicIdentity`; both write `AUTH_SCHEME`, `AUTH_CLAIMS` and the caller's values, and a wrong credential is `CredentialsInvalidError` (401). Every 401 of `@Authenticate` carries `WWW-Authenticate` with the challenges of the schemes it tried, in their order: `Bearer` for `jwt`, `Basic realm=\"api\", charset=\"UTF-8\"` for `basic` (`SECURITY_BASIC_REALM`); an API key has no standard challenge and adds none, and an own scheme gives its own with `challenge()`. `secretMatcher` compares in constant time (`equals(given, known)`, `equalsHash(given, storedHash)`, `hash(key)` for keys kept hashed; `SecretMatcher`); passwords of users are kept with a password hash (argon2, bcrypt), never with `hash`. The header of each is a setting (`SECURITY_API_KEY_HEADER`, `Api-Key`; `SECURITY_BASIC_HEADER`, `Authorization`), and `SECURITY_API_KEY_QUERY` takes a key from the query too, with a warning, since a key in a URL ends up in access logs (`ApiKeyAuthConfig` and `BasicAuthConfig`, changed in code with `apiKeyAuth.settings` and `basicAuth.settings`; the `ApiKeyAuth` and `BasicAuth` interfaces). The credential is never kept or logged.",
    examples: [
      {
        id: 'security-schemes',
        title: 'A partner’s feed, with a key or a token',
        intro: 'The key is checked by a verifier of the application, hashed.',
        kind: 'run',
        logs: false,
        code: `import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { caller } from '@leyyo/caller';
import { Authenticate, secretMatcher } from '@leyyo/security';
import { apiKeyAuth } from '@leyyo/security-api-key';
import { basicAuth } from '@leyyo/security-basic';
import { JwtSecurityProvider } from '@leyyo/security-jwt';
import { testKit } from '@leyyo/test';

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

const seen: unknown[] = [];

@Controller({ path: '/feed' })
@Authenticate('jwt', 'api-key', 'basic')
class FeedController {
  @Get()
  read(): void {
    seen.push({ clientId: caller.clientId, userId: caller.userId });
  }
}

const app = await testKit.app({
  classes: [FeedController, HttpServerHost],
  config: {
    SECURITY_JWT_SECRET: 'velo-rentals-secret-of-32-bytes-at-least',
  },
});
const calls: Record<string, Record<string, string>> = {
  'a known key': { 'api-key': 'vk_live_7Hq2' },
  'an unknown key': { 'api-key': 'vk_live_0000' },
  'the reporting tool': { authorization: \`Basic \${btoa('reports:from-a-secret')}\` },
  'a key and a token': { 'api-key': 'vk_live_7Hq2', authorization: 'Bearer abc.def.ghi' },
  'nothing': {},
};
const result: Record<string, unknown> = {};
for (const [label, headers] of Object.entries(calls)) {
  seen.length = 0;
  const answer = await app.inject({ method: 'GET', path: '/feed', headers });
  result[label] =
    answer.status < 400 ? { status: answer.status, ...(seen[0] as object) } : \`\${answer.status} \${(answer.body as { name: string }).name}\`;
  if (label === 'nothing') result['WWW-Authenticate of the 401'] = answer.headers['WWW-Authenticate'] ?? answer.headers['www-authenticate'];
}
out('the answers', result);
await app.stop();`,
      },
    ],
    nest: "Several Passport strategies on one guard (`AuthGuard(['jwt', 'headerapikey'])`) take the first that succeeds; a call that carries two credentials passes with whichever comes first, and the 401 of `UnauthorizedException` carries no `WWW-Authenticate` unless you add it.",
  },
];
