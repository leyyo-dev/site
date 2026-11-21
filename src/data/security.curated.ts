/**
 * The security page (`/security/iam/`): what leyyo/security-mono has today, before the IAM of
 * the user's own design: authentication schemes (`@Authenticate` with JWT, API keys), the checks of
 * a token's claims, permissions and roles, record policies and field rules. Each example's code is
 * shown as it is written here and run as it is by `npm run examples:generate security`
 * (`commands/examples.cjs`); its outputs go into `security.generated.json`.
 *
 * Every example runs in one process: `app.stop()` of the test kit forgets the schemes, so each
 * example installs `jwtAuth` again, and the start checks every `@Authenticate` defined so far, so
 * the example with the `api-key` scheme comes last; the callback of `@LoadPermissions` is set once, in the
 * permissions example, and the field example uses it too.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const SECURITY_SECTIONS: readonly PiiSink[] = [
  {
    id: 'jwt',
    label: '@Authenticate with a JWT',
    summary:
      '`@Authenticate` on a controller or a route needs a verified credential; the `jwt` scheme of `@leyyo/security-jwt` reads `Authorization: Bearer`, checks the signature (a key set of the identity provider, or a secret for HS256), `exp`, `iss`, `aud` and `typ`, and writes who calls: `caller.userId` (`sub`), `caller.clientId` (`azp`), the claims. Issuers and audiences are required outside a local run, so a token made for another service never passes. A token is read only from the header, never from the query. Every failure is 401 with its own error, so a front end knows to refresh (`TokenExpiredError`) or to sign in again (`TokenInvalidError`).',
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
import { Authenticate, securityHooks } from '@leyyo/security';
import { jose, jwtAuth } from '@leyyo/security-jwt';
import { testKit } from '@leyyo/test';

// Once at startup.
securityHooks.install();
jwtAuth.install();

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
    SECURITY_JWT_ISSUERS: 'https://id.velo.example',
    SECURITY_JWT_AUDIENCES: 'rentals',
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
    id: 'permissions',
    principles: ['least-privilege'],
    label: 'Permissions, roles and @Public',
    summary:
      "`@LoadPermissions` asks the application (later, IAM) for the permissions, roles and groups of the caller; `@HasPermission`, `@HasRole`, `@HasGroup` and their `Deny` forms check them. Under `@Resource('rental')` a permission is an action on that resource: `rental:cancel`, or `glo:cancel` for every resource. Permissions never come from the token. A permission rule without `@Authenticate` in its chain fails the start, so a route can not be left open by mistake; `@Public` on a method opens it on purpose.",
    examples: [
      {
        id: 'security-permissions',
        title: 'Who may cancel a rental',
        intro: 'The permissions come from a map here; a product loads them from its IAM.',
        kind: 'run',
        logs: false,
        code: `import { caller } from '@leyyo/caller';
import { PERMISSIONS, registry } from '@leyyo/core';
import { Get, Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { Authenticate, HasPermission, LoadPermissions, Public, Resource } from '@leyyo/security';
import { jose, jwtAuth } from '@leyyo/security-jwt';
import { testKit } from '@leyyo/test';

// Once at startup: the scheme, and where the permissions of a caller come from.
jwtAuth.install();
const granted: Record<string, string[]> = {
  ada: ['rental:cancel'],
  bob: ['glo:cancel'],
  cem: ['rental:see'],
  fin: ['bike:see-income'],
};
registry.get(LoadPermissions).setCallback((ctx) => {
  ctx.set(PERMISSIONS, granted[caller.userId ?? ''] ?? []);
  return true;
});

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
    SECURITY_JWT_ISSUERS: 'https://id.velo.example',
    SECURITY_JWT_AUDIENCES: 'rentals',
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
    ],
    nest: 'A `RolesGuard` of your own with `Reflector` and `@Roles(...)`; whether a route was meant to be open or forgotten is not checked.',
  },
  {
    id: 'claims',
    label: 'What the token itself must say',
    summary:
      "Rules on the claims of the verified credential, each 403 with its own error and the claim’s name, never its value: `@AllowClaim('tier', 'gold')`, `@DenyClaim`, `@RequireClaim`, `@CheckClaim(name, fn)`; and token checks for the rest of the standards: a user’s or a machine’s token (`@DenyM2m`, `@RequireM2m`), the strength of the sign-in (`@RequireAcr`, `@RequireAmr('mfa')`), its age (`@MaxAuthAge`), a delegated token (`@DenyDelegation`), a bound token (DPoP, mTLS).",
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
import { jose, jwtAuth } from '@leyyo/security-jwt';
import { testKit } from '@leyyo/test';

jwtAuth.install();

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
    SECURITY_JWT_ISSUERS: 'https://id.velo.example',
    SECURITY_JWT_AUDIENCES: 'rentals',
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
    ],
    nest: 'A guard of your own reads `request.user` and compares the claims; `acr`, `amr` and machine tokens have no helpers.',
  },
  {
    id: 'policies',
    principles: ['least-privilege'],
    label: 'Record policies',
    summary:
      "Rules on a record, not on a route: a `@Policy(Rental)` class has `@Allow` and `@Deny` methods per action; one allow is enough, a deny wins over every allow, and no matching rule denies. `policy.can`, `policy.filter` and `policy.authorize` ask it in code; `@Authorize('read')` checks what a handler returns. Lists that must keep `limit`, `offset` and `total` right are filtered in the query instead (`@AuthorizeQuery`).",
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
    ],
    nest: "CASL in a service of your own (`ability.can('update', rental)`), or checks written in each handler.",
  },
  {
    id: 'fields',
    principles: ['least-privilege'],
    label: 'Fields only some may see',
    summary:
      'Rules on a field of a DTO: `@CanView`, `@CanSet`, `@CanUpdate`, `@CanClear` and their `Deny` forms, by permission, role or group. An answer leaves out the fields the caller may not see, whoever wrote the handler, and a write the caller may not make is refused (`FieldAccessDeniedError`, 403), also in nested DTOs. A deny wins over a grant.',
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
import { Authenticate, CanView, LoadPermissions, securityHooks } from '@leyyo/security';
import { jose, jwtAuth } from '@leyyo/security-jwt';
import { testKit } from '@leyyo/test';

// The callback of @LoadPermissions is the one set at startup (the example above): fin has
// bike:see-income, ada has nothing of bikes.
securityHooks.install();
jwtAuth.install();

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
    SECURITY_JWT_ISSUERS: 'https://id.velo.example',
    SECURITY_JWT_AUDIENCES: 'rentals',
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
    ],
    nest: '`ClassSerializerInterceptor` with `@Expose({ groups: [...] })` and groups chosen per call by code of your own; nothing refuses a write of a field.',
  },

  {
    id: 'schemes',
    label: 'More than one way in',
    summary:
      "`@Authenticate('jwt', 'api-key')` takes the one credential a call carries among the schemes it lists: a JWT for people, an API key for partners and machines (`@leyyo/security-api-key`), a user and password for tools (`@leyyo/security-basic`), or a scheme of your own (`authSchemes.register`). A call with two credentials is refused (`MultipleCredentialsError`, 400), never quietly decided, and a wrong credential fails with its scheme’s error instead of falling through to the next scheme. The application checks the key itself, hashed; the key is never kept or logged.",
    examples: [
      {
        id: 'security-schemes',
        title: 'A partner’s feed, with a key or a token',
        intro: 'The key is checked by a verifier of the application, hashed.',
        kind: 'run',
        logs: false,
        code: `import { createHash } from 'node:crypto';
import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { caller } from '@leyyo/caller';
import { Authenticate } from '@leyyo/security';
import { apiKeyAuth } from '@leyyo/security-api-key';
import { jwtAuth } from '@leyyo/security-jwt';
import { testKit } from '@leyyo/test';

const hash = (key: string) => createHash('sha256').update(key).digest('hex');
const partners = new Map([[hash('vk_live_7Hq2'), 'bikemap']]);

// Once at startup.
jwtAuth.install();
apiKeyAuth.install(async (key) => {
  const clientId = partners.get(hash(key));
  return clientId === undefined ? undefined : { clientId };
});

const seen: unknown[] = [];

@Controller({ path: '/feed' })
@Authenticate('jwt', 'api-key')
class FeedController {
  @Get()
  read(): void {
    seen.push({ clientId: caller.clientId });
  }
}

const app = await testKit.app({
  classes: [FeedController, HttpServerHost],
  config: {
    SECURITY_JWT_SECRET: 'velo-rentals-secret-of-32-bytes-at-least',
    SECURITY_JWT_ISSUERS: 'https://id.velo.example',
    SECURITY_JWT_AUDIENCES: 'rentals',
  },
});
const calls: Record<string, Record<string, string>> = {
  'a known key': { 'api-key': 'vk_live_7Hq2' },
  'an unknown key': { 'api-key': 'vk_live_0000' },
  'a key and a token': { 'api-key': 'vk_live_7Hq2', authorization: 'Bearer abc.def.ghi' },
  'nothing': {},
};
const result: Record<string, unknown> = {};
for (const [label, headers] of Object.entries(calls)) {
  seen.length = 0;
  const answer = await app.inject({ method: 'GET', path: '/feed', headers });
  result[label] =
    answer.status < 400 ? { status: answer.status, ...(seen[0] as object) } : \`\${answer.status} \${(answer.body as { name: string }).name}\`;
}
out('the answers', result);
await app.stop();`,
      },
    ],
    nest: "Several Passport strategies on one guard (`AuthGuard(['jwt', 'headerapikey'])`) take the first that succeeds; a call that carries two credentials passes with whichever comes first.",
  },
];
