import type { GlossaryTerm } from '../glossary.terms';

/** Identity, tokens, OAuth and OIDC, cryptography and web security. */
export const SECURITY_TERMS: readonly GlossaryTerm[] = [
  {
    term: 'authentication',
    meaning: 'Finding out who the caller is.',
    href: '/iam/',
    aliases: ['authn'],
  },
  {
    term: 'authorization',
    meaning: 'Deciding what the caller may do.',
    href: '/iam/',
    aliases: ['authz'],
  },
  {
    term: 'principal',
    meaning: 'The one a call is made by: a user, a service, a device.',
    href: '/iam/',
  },
  {
    term: 'caller',
    meaning:
      'In leyyo, who made the current call as the security reads it: its id, roles and grants, in the call context.',
    href: '/iam/',
  },
  {
    term: 'credential',
    meaning: 'What proves who a caller is: a password, a token, an API key, a client certificate.',
    href: '/carrying-values/#credential',
  },
  {
    term: 'API key',
    meaning:
      'A long secret a service or a partner sends with each call; stored only as a hash on the server.',
    href: '/iam/',
  },
  {
    term: 'bearer token',
    meaning:
      'A token whose holder is let in, sent as `Authorization: Bearer <token>`; whoever has it can use it.',
    href: '/iam/',
  },
  {
    term: 'access token',
    meaning:
      'A short-lived token a client sends to an API to call it on behalf of a user or itself.',
    href: '/iam/',
  },
  {
    term: 'refresh token',
    meaning:
      'A longer-lived token a client trades for a new access token, so the user does not sign in again.',
    href: '/iam/',
  },
  {
    term: 'ID token',
    meaning: 'The OIDC token that says who signed in, for the client itself; not sent to APIs.',
    href: '/iam/',
  },
  {
    term: 'JWT',
    meaning:
      'JSON Web Token: a header, claims and a signature in three base64url parts, checked without calling the issuer.',
    href: '/iam/',
    aliases: ['JSON Web Token'],
  },
  {
    term: 'JWS',
    meaning: 'JSON Web Signature: the signed form a JWT usually takes.',
    href: '/iam/',
  },
  {
    term: 'JWE',
    meaning: 'JSON Web Encryption: a token whose content is encrypted, not only signed.',
    href: '/iam/',
  },
  {
    term: 'JWK',
    meaning:
      'JSON Web Key: a key written as JSON; a JWKS is the set an issuer publishes to check its signatures.',
    href: '/iam/',
    aliases: ['JWKS', 'JWKS URI'],
  },
  {
    term: 'claim',
    meaning: 'One field of a token: who it is about, who issued it, until when, with what rights.',
    href: '/iam/',
  },
  {
    term: 'sub',
    meaning: 'Subject: the claim with the id of whom the token is about, unique within its issuer.',
    href: '/iam/',
    aliases: ['subject'],
  },
  {
    term: 'iss',
    meaning:
      'Issuer: the claim naming who made the token; a service accepts only the issuers it trusts.',
    href: '/iam/',
    aliases: ['issuer'],
  },
  {
    term: 'aud',
    meaning:
      'Audience: the claim naming whom the token is for; a service refuses a token meant for another.',
    href: '/iam/',
    aliases: ['audience'],
  },
  {
    term: 'exp',
    meaning: 'Expiration time: the claim after which the token is no longer accepted.',
    href: '/iam/',
    aliases: ['expiration'],
  },
  { term: 'iat', meaning: 'Issued at: the claim with the time the token was made.', href: '/iam/' },
  {
    term: 'nbf',
    meaning: 'Not before: the claim with the time before which the token is not yet valid.',
    href: '/iam/',
  },
  {
    term: 'jti',
    meaning: 'JWT id: a unique id of a token, used to refuse one that is replayed or revoked.',
    href: '/iam/',
  },
  {
    term: 'azp',
    meaning: 'Authorized party: the OIDC claim with the client the token was issued to.',
    href: '/iam/',
  },
  {
    term: 'scope',
    meaning:
      'In OAuth, a named right a token carries (`orders:read`); not the DI scope or the npm scope of leyyo.',
    href: '/iam/',
  },
  {
    term: 'role',
    meaning:
      'A named set of rights given to callers (`staff`, `admin`), checked instead of each right.',
    href: '/iam/',
    aliases: ['RBAC'],
  },
  {
    term: 'permission',
    meaning: 'One thing a caller may do on one kind of resource.',
    href: '/iam/#permissions',
  },
  {
    term: 'grant',
    meaning: 'A permission given to a caller, possibly on one resource only.',
    href: '/iam/#permissions',
  },
  {
    term: 'policy',
    meaning:
      'A rule that decides access from the caller, the action and the resource (stereotype `policy`).',
    href: '/iam/',
  },
  {
    term: 'ABAC',
    meaning:
      'Attribute-based access control: access decided by attributes of the caller and the resource, not by roles alone.',
    href: '/iam/',
  },
  {
    term: 'gate',
    meaning:
      'In leyyo, a synchronous yes-or-no rule on a route or a field; it must answer exactly `true` to let a call in.',
    href: '/iam/#gates',
  },
  {
    term: 'OAuth 2.0',
    meaning:
      'The standard by which a client gets a token to call an API, on behalf of a user or itself.',
    href: '/iam/',
    aliases: ['OAuth'],
  },
  {
    term: 'OIDC',
    meaning: 'OpenID Connect: sign-in on top of OAuth 2.0, adding the ID token and the user info.',
    href: '/iam/',
    aliases: ['OpenID Connect'],
  },
  {
    term: 'identity provider',
    meaning:
      'The service that signs users in and issues their tokens (Keycloak, Entra ID, Auth0, Google).',
    href: '/iam/',
    aliases: ['IdP'],
  },
  {
    term: 'relying party',
    meaning: 'An application that trusts the tokens of an identity provider.',
    href: '/iam/',
    aliases: ['RP'],
  },
  {
    term: 'client id',
    meaning: 'The public name of an application registered at an identity provider.',
    href: '/iam/',
  },
  {
    term: 'client secret',
    meaning: 'The secret a server-side application proves itself with at the identity provider.',
    href: '/iam/',
  },
  {
    term: 'authorization code flow',
    meaning:
      'The browser gets a one-time code from the identity provider and the server trades it for tokens.',
    href: '/iam/',
  },
  {
    term: 'PKCE',
    meaning:
      'Proof Key for Code Exchange: a one-time secret that binds a code to the client that asked for it, for apps that can hold no secret.',
    href: '/iam/',
  },
  {
    term: 'client credentials flow',
    meaning:
      'A service gets a token for itself with its own credentials, with no user: service-to-service calls.',
    href: '/iam/',
    aliases: ['M2M', 'machine to machine'],
  },
  {
    term: 'device code flow',
    meaning: 'Sign-in for a device without a browser: the user confirms a code on another device.',
    href: '/iam/',
  },
  {
    term: 'token exchange',
    meaning:
      'Trading one token for another for a different audience, so a service calls the next one on behalf of the user.',
    href: '/iam/',
  },
  {
    term: 'introspection',
    meaning:
      'Asking the issuer whether a token is still active, for tokens that can not be checked alone.',
    href: '/iam/',
  },
  { term: 'revocation', meaning: 'Withdrawing a token or a key before it expires.', href: '/iam/' },
  {
    term: 'discovery document',
    meaning:
      'The `/.well-known/openid-configuration` of an issuer: its endpoints, keys and features.',
    href: '/iam/',
  },
  {
    term: 'redirect URI',
    meaning:
      'Where the identity provider sends the browser back after sign-in; only registered ones are accepted.',
    href: '/iam/',
  },
  {
    term: 'nonce',
    meaning: 'A one-time value that ties a response to its request, so it can not be replayed.',
    href: '/iam/',
  },
  {
    term: 'state parameter',
    meaning:
      'A value an OAuth client sends and checks on return, against forged sign-in callbacks.',
    href: '/iam/',
  },
  {
    term: 'SSO',
    meaning: 'Single sign-on: one sign-in gives access to many applications.',
    href: '/iam/',
    aliases: ['single sign-on'],
  },
  {
    term: 'MFA',
    meaning: 'Multi-factor authentication: a second proof besides the password (a code, a key).',
    href: '/iam/',
    aliases: ['2FA'],
  },
  {
    term: 'mTLS',
    meaning: 'Mutual TLS: both sides of a connection prove who they are with certificates.',
    href: '/iam/',
  },
  {
    term: 'TLS',
    meaning: 'Transport Layer Security: the encryption of a connection (HTTPS).',
    href: '/iam/',
    aliases: ['HTTPS', 'SSL'],
  },
  {
    term: 'certificate',
    meaning: 'A public key signed by an authority that vouches for whose key it is.',
    href: '/iam/',
  },
  {
    term: 'hash',
    meaning:
      'A fixed-size fingerprint of data; the same input gives the same hash and the input can not be read back.',
    href: '/iam/#provider',
  },
  {
    term: 'salt',
    meaning:
      'Random data added to a password before hashing, so equal passwords get different hashes.',
    href: '/iam/',
  },
  {
    term: 'HMAC',
    meaning:
      'A hash made with a secret key: proves who sent a message and that it was not changed.',
    href: '/webhook-signatures/#sign',
  },
  {
    term: 'signature',
    meaning: 'Proof that data comes from the holder of a key and was not changed.',
    href: '/webhook-signatures/#sign',
  },
  {
    term: 'asymmetric key',
    meaning: 'A key pair: the private key signs or decrypts, the public key checks or encrypts.',
    href: '/webhook-signatures/#asymmetric',
    aliases: ['public key', 'private key'],
  },
  {
    term: 'symmetric key',
    meaning: 'One secret key both sides hold, for HMAC or encryption.',
    href: '/webhook-signatures/#sign',
  },
  {
    term: 'key ring',
    meaning:
      'The current key and the older ones still accepted, so keys rotate without breaking what they signed.',
    href: '/data-protection/#rotation',
  },
  {
    term: 'key rotation',
    meaning: 'Replacing a key with a new one while the old one is still accepted for a while.',
    href: '/data-protection/#rotation',
  },
  {
    term: 'master key',
    meaning: 'The key that protects the other keys; kept outside the database.',
    href: '/data-protection/#master-keys',
  },
  {
    term: 'encryption at rest',
    meaning: 'Data stored encrypted, so a copy of the disk or the database reveals nothing.',
    href: '/data-protection/#protect',
  },
  {
    term: 'constant-time comparison',
    meaning:
      'Comparing secrets in a time that does not depend on where they differ, so the time gives nothing away.',
    href: '/iam/#provider',
  },
  {
    term: 'replay attack',
    meaning:
      'Sending a captured valid message again; a timestamp, a nonce or an id seen once stops it.',
    href: '/webhook-signatures/#repeats',
  },
  {
    term: 'CSRF',
    meaning:
      'Cross-site request forgery: another site makes the browser send a request with its cookies; a token bound to the session stops it.',
    href: '/cookies-sessions-limits/#csrf',
  },
  {
    term: 'XSS',
    meaning: 'Cross-site scripting: a page runs script an attacker put into data it shows.',
    href: '/cookies-sessions-limits/',
  },
  {
    term: 'SSRF',
    meaning:
      'Server-side request forgery: a caller makes the server call an address of its choosing, such as the cloud’s metadata endpoint.',
    href: '/address-guard/#guard',
  },
  {
    term: 'CORS',
    meaning:
      'The browser rule on which other sites may call an API with JavaScript, answered by `Access-Control-*` headers.',
    href: '/reading-headers/',
  },
  {
    term: 'same-site cookie',
    meaning:
      'A cookie the browser sends only on requests from its own site (`SameSite=Lax` or `Strict`).',
    href: '/cookies-sessions-limits/#cookie',
    aliases: ['SameSite'],
  },
  {
    term: 'HttpOnly',
    meaning: 'A cookie flag that hides the cookie from the page’s JavaScript.',
    href: '/cookies-sessions-limits/#cookie',
  },
  {
    term: 'secure cookie',
    meaning: 'A cookie the browser sends only over HTTPS.',
    href: '/cookies-sessions-limits/#cookie',
  },
  {
    term: 'signed cookie',
    meaning: 'A cookie with a signature, so a changed value is noticed.',
    href: '/cookies-sessions-limits/#cookie',
  },
  {
    term: 'account enumeration',
    meaning: 'Finding which accounts exist from what a sign-up or a sign-in answers.',
    href: '/business-rules/#taken-values',
  },
  {
    term: 'rate limit',
    meaning: 'The most calls a caller may make in a time window; the next ones get 429.',
    href: '/cookies-sessions-limits/#limit-callers',
    aliases: ['throttling'],
  },
  {
    term: 'secret',
    meaning:
      'A value that must not leak (a password, a key); leyyo never logs it and keeps it out of errors.',
    href: '/configuration/',
  },
  {
    term: 'secure by default',
    meaning: 'A route is closed until it says who may call it.',
    href: '/principles/#secure-by-default',
  },
  {
    term: 'defense in depth',
    meaning: 'Several independent protections, so one that fails is not the end.',
    href: '/principles/#defense-in-depth',
  },
  {
    term: 'PII',
    meaning:
      'Personally identifiable information: a name, an e-mail, a phone number. Kept out of logs, masked in answers, never propagated.',
    href: '/personal-data/',
    aliases: ['personal data'],
  },
  {
    term: 'masking',
    meaning:
      'Showing only part of a value (`***-**1042`): enough to recognize it, not enough to use it.',
    href: '/personal-data/',
  },
  {
    term: 'GDPR',
    meaning:
      'The EU’s data protection law: what personal data may be kept, for how long, and the right to have it erased.',
    href: '/data-protection/#users',
    aliases: ['KVKK'],
  },
  {
    term: 'right to be forgotten',
    meaning:
      'A person’s right to have their personal data erased; a key per person makes it unreadable at once.',
    href: '/data-protection/#users',
  },
];
