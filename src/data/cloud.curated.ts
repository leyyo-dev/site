/**
 * The cloud credentials page (`/cloud/`), in four parts: one set of fields per cloud
 * for every driver of it, AWS providers and signatures, Azure credentials and tokens, Google
 * credentials and tokens; the mistakes caught at start, tokens kept and shared; why a repository
 * of its own. The examples run `@leyyo/cloud-aws`, `@leyyo/cloud-azure` and `@leyyo/cloud-gcp`
 * offline: static keys, stub credentials, no call to a cloud. Each example's code is shown as it
 * is written here and run as it is by `npm run examples:generate cloud` (`commands/examples.cjs`);
 * its outputs go into `cloud.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const CLOUD_SECTIONS: readonly PiiSink[] = [
  {
    id: 'fields',
    principles: ['single-source', '12f-3'],
    level: 'beginner',
    label: 'One set of fields for every driver of a cloud',
    summary:
      'Every Leyyo driver that calls a cloud says where its credentials come from the same way: its config class extends the fields of the cloud’s package, read under the driver’s own prefix. `awsCredentials.fieldsOf(Base)` adds `region` (or `AWS_REGION`), `accessKeyId`, `secretAccessKey`, `sessionToken`, `profile`, `roleArn`, `roleSessionName`, `externalId` and `webIdentityTokenFile`; `azureCredentials.fieldsOf(Base)` adds `tenantId`, `clientId`, `clientSecret`, `clientCertificatePath` and its password, `federatedTokenFile`, `managedIdentityClientId` and `authorityHost`; `gcpCredentials.fieldsOf(Base)` adds `projectId` (or `GOOGLE_CLOUD_PROJECT`), `credentialsJson` and `impersonateServiceAccount`. So SES and SQS, Blob Storage and Cosmos DB, Cloud Storage and BigQuery all read `<PREFIX>_PROFILE` or `<PREFIX>_TENANT_ID` alike, every field sealed and every secret masked. Without any source, each cloud’s own default chain is used: the pod’s role (IRSA), its workload identity, the metadata server.',
    examples: [
      {
        id: 'cloud-fields',
        title: 'The config of an AWS driver, read from its keys',
        intro:
          'A queue driver’s config extends the AWS fields; the keys of the environment fill them under its prefix.',
        kind: 'run',
        logs: false,
        code: `import { Config, defineNamespace, Field, config } from '@leyyo/core';
import { awsCredentials } from '@leyyo/cloud-aws';
import { testKit } from '@leyyo/test';

const FQN = defineNamespace('velo.jobs');

@Config(FQN, { prefix: 'QUEUE_AWS', onDemand: true })
class QueueAwsConfig extends awsCredentials.fieldsOf(Object) {
  @Field('leyyo.core.PlainText | undefined') endpoint: string | undefined;
}

const app = await testKit.app({
  classes: [],
  config: { QUEUE_AWS_REGION: 'eu-central-1', QUEUE_AWS_PROFILE: 'velo-dev', QUEUE_AWS_ROLE_ARN: 'arn:aws:iam::123456789012:role/jobs' },
});
const read = config.get(QueueAwsConfig);
out('read', { region: read.region, profile: read.profile, roleArn: read.roleArn, accessKeyId: read.accessKeyId });
out('has a source of its own', awsCredentials.hasSource(read));
await app.stop();`,
      },
    ],
    nest: 'Each SDK client is given its credentials by the application, each a little differently; a profile or a role is set up per client.',
  },
  {
    id: 'aws',
    level: 'beginner',
    label: 'AWS: providers and signatures',
    summary:
      '`awsCredentials.providerOf(options)` gives a credential provider of the AWS SDK built from the fields: the keys, a profile or a web identity token file as the base (at most one), a role assumed with it (`roleArn`), else the SDK’s default chain. `sdkProviderOf(options)` gives `undefined` when no source is set, so an SDK client keeps its own chain. The provider keeps the credentials until five minutes before they expire, and the calls that wait for a read share it. `signerOf({ credentials, region, service })` gives a `signer` of `HttpClient` that signs plain HTTP calls with SigV4 (Neptune, OpenSearch, IoT Core), reading the credentials once per request; `@aws-sdk/credential-providers` and the signers are loaded only on first use.',
    examples: [
      {
        id: 'cloud-aws',
        title: 'Static keys, the default chain, and a signed request',
        intro:
          'Keys given: a provider that answers them; none: `undefined` for the SDK. Then a Neptune request signed with SigV4 (the signature left out).',
        kind: 'run',
        logs: false,
        code: `import { awsCredentials } from '@leyyo/cloud-aws';

const options = { accessKeyId: 'AKIAEXAMPLEVELO00001', secretAccessKey: 'velo/secret/key/example/0000000000000000', region: 'eu-central-1' };
const provider = awsCredentials.providerOf(options);
const identity = await provider();
out('the keys answered', { accessKeyId: identity.accessKeyId, hasSecret: identity.secretAccessKey.length > 0 });
out('for an SDK client without a source', awsCredentials.sdkProviderOf({}));

const signer = awsCredentials.signerOf({ credentials: provider, region: 'eu-central-1', service: 'neptune-db' });
const headers = await signer({ method: 'POST', url: 'https://db.cluster-x.eu-central-1.neptune.amazonaws.com:8182/gremlin', headers: {}, body: '{"gremlin":"g.V().count()"}', isStreamBody: false });
const auth = String(headers['authorization'] ?? headers['Authorization']);
out('signed', { authorization: auth.replace(/Signature=[0-9a-f]+/, 'Signature=…').replace(/\\/\\d{8}\\//, '/<date>/'), headers: Object.keys(headers).sort() });`,
      },
    ],
    nest: 'The SDK’s credential chain per client; plain HTTP calls are signed with `@aws-sdk/signature-v4` written by hand.',
  },
  {
    id: 'azure',
    level: 'beginner',
    label: 'Azure: Entra ID credentials and tokens',
    summary:
      '`azureCredentials.credentialOf(options)` gives a `TokenCredential` of `@azure/identity` for an SDK client: a client secret or a client certificate of an app registration, a federated token file (AKS workload identity of another app) or a user-assigned managed identity, at most one; without one, `DefaultAzureCredential` (environment, workload identity, managed identity, then the developer tools; in production `AZURE_TOKEN_CREDENTIALS=prod` keeps those out). `bearerOf(credential, scopes)` gives the `tokenProvider` of an `HttpClient` for REST calls (Microsoft Graph). The keys of a service (a storage account key, a Cosmos DB key, a Service Bus SAS, an ACS access key) stay the driver’s own options: a driver uses its key when one is set, else the credential.',
    examples: [
      {
        id: 'cloud-azure',
        title: 'An app registration, and a token kept and shared',
        intro:
          'The credential a secret makes (`@azure/identity` is loaded only when a token is asked for); then a bearer over a stub credential: five calls at once and one more later ask Entra ID once.',
        kind: 'run',
        logs: false,
        code: `import { azureCredentials } from '@leyyo/cloud-azure';

const credential = azureCredentials.credentialOf({ tenantId: '00000000-0000-0000-0000-00000000aaaa', clientId: '00000000-0000-0000-0000-00000000bbbb', clientSecret: 'velo-secret' });
out('a TokenCredential, its library loaded on the first token', typeof credential.getToken);
out('the sources', { secret: azureCredentials.hasSource({ tenantId: 't', clientId: 'c', clientSecret: 's' }), none: azureCredentials.hasSource({}) });

let asked = 0;
const stub = {
  getToken: async () => {
    asked += 1;
    await new Promise((r) => setTimeout(r, 10));
    return { token: \`eyJ.token-\${asked}\`, expiresOnTimestamp: Date.now() + 3600_000 };
  },
};
const bearer = azureCredentials.bearerOf(stub, 'https://graph.microsoft.com/.default');
const tokens = await Promise.all([bearer(), bearer(), bearer(), bearer(), bearer()]);
const later = await bearer();
out('tokens', { distinct: [...new Set([...tokens, later])], askedEntraId: asked });`,
      },
    ],
    nest: 'An `@azure/identity` credential per client, chosen and configured by the application.',
  },
  {
    id: 'gcp',
    level: 'beginner',
    label: 'Google Cloud: Application Default Credentials and tokens',
    summary:
      '`gcpCredentials.authOf(options)` gives a `GoogleAuth` of `google-auth-library` for an SDK client (`authClient`): `credentialsJson` (a service account key or a Workload Identity Federation configuration), else Application Default Credentials (the file of `GOOGLE_APPLICATION_CREDENTIALS`, the gcloud user, GKE workload identity, the metadata server); with `impersonateServiceAccount` it acts as another account (the base needs `roles/iam.serviceAccountTokenCreator` on it). There is no key file option: ADC reads the file itself, and a driver that needs a key of its own takes its content. `subject` (in code) is the Workspace user a service account acts for through domain-wide delegation, as Gmail sends as a mailbox. `bearerOf(auth)` gives the `tokenProvider` of an `HttpClient`, asking the auth on every call; the library’s client keeps and refreshes the token. The scopes are `cloud-platform` unless the options give others.',
    examples: [
      {
        id: 'cloud-gcp',
        title: 'Tokens through the auth, and an auth that gives none',
        intro:
          'The bearer asks the `GoogleAuth` on every call (its client keeps and refreshes the token); an auth that answers no token is a developer error.',
        kind: 'run',
        logs: false,
        code: `import type { GoogleAuth } from 'google-auth-library';
import { gcpCredentials } from '@leyyo/cloud-gcp';

let asked = 0;
const auth = { getAccessToken: async () => \`ya29.token-\${++asked}\` } as unknown as GoogleAuth;
const bearer = gcpCredentials.bearerOf(auth);
out('two calls', [await bearer(), await bearer()]);
const empty = gcpCredentials.bearerOf({ getAccessToken: async () => null } as unknown as GoogleAuth);
out('no token', await empty().then(() => 'a token', (e: { code?: string }) => e.code));
out('a JSON of its own counts as a source', { withJson: gcpCredentials.hasSource({ credentialsJson: '{"type":"service_account"}' }), adc: gcpCredentials.hasSource({}) });`,
      },
    ],
    nest: 'Each Google client resolves ADC itself; a key file path per client, impersonation configured by hand.',
  },
  {
    id: 'mistakes',
    principles: ['fail-fast'],
    level: 'expert',
    label: 'Mistakes caught before a call',
    summary:
      'A setup that cannot work fails when the driver opens, with a developer error and its fix, not as a 403 of the cloud an hour later. AWS: half a key pair or a session token without keys (`leyyo.cloud.aws.partial-credentials`), two base sources such as keys and a profile (`.conflicting-credentials`), a session name, an external id or a token file without `roleArn` (`.missing-role`). Azure: two sources (`leyyo.cloud.azure.conflicting-credentials`), a secret or a certificate without `tenantId` and `clientId`, a certificate password without a certificate (`.partial-credentials`). Google: a JSON that is no object (`leyyo.cloud.gcp.invalid-credentials`, which never shows the JSON), a `subject` with impersonation (`.subject-with-impersonation`).',
    examples: [
      {
        id: 'cloud-mistakes',
        title: 'Seven setups that never reach a cloud',
        intro: 'Each refused with its key.',
        kind: 'run',
        logs: false,
        code: `import { awsCredentials } from '@leyyo/cloud-aws';
import { azureCredentials } from '@leyyo/cloud-azure';
import { gcpCredentials } from '@leyyo/cloud-gcp';

async function refusal(work: () => unknown): Promise<string> {
  try {
    await work();
    return 'accepted';
  } catch (e) {
    return String((e as { code?: string }).code ?? (e as Error).name);
  }
}
out('refused', {
  'AWS: half a key pair': await refusal(() => awsCredentials.providerOf({ accessKeyId: 'AKIAEXAMPLE' })),
  'AWS: keys and a profile': await refusal(() => awsCredentials.providerOf({ accessKeyId: 'AKIAEXAMPLE', secretAccessKey: 'x', profile: 'velo' })),
  'AWS: an external id without a role': await refusal(() => awsCredentials.providerOf({ profile: 'velo', externalId: 'ext-1' })),
  'Azure: a secret and a managed identity': await refusal(() => azureCredentials.credentialOf({ tenantId: 't', clientId: 'c', clientSecret: 's', managedIdentityClientId: 'm' })),
  'Azure: a secret without a tenant': await refusal(() => azureCredentials.credentialOf({ clientSecret: 's' })),
  'Google: a JSON that is no object': await refusal(() => gcpCredentials.authOf({ credentialsJson: '"secret-text"' })),
  'Google: a subject with impersonation': await refusal(() => gcpCredentials.authOf({ subject: 'orders@velo.example', impersonateServiceAccount: 'mailer@velo.iam.gserviceaccount.com' })),
});`,
      },
    ],
    nest: 'The SDK finds out when it calls; a wrong combination is a runtime error of the cloud.',
  },
  {
    id: 'drivers',
    level: 'expert',
    label: 'The drivers that use them',
    summary:
      '`@leyyo/cloud-aws`: the AWS drivers of brokers (SNS and SQS), object storage (S3), columnar (Athena, Redshift), document (DynamoDB), graph (Neptune, signed), LLM (Bedrock), queues, vector stores (S3 Vectors), e-mail (SES, Yandex Postbox) and SMS (End User Messaging). `@leyyo/cloud-azure`: brokers (Service Bus), object storage (Blob), search (AI Search), document (Cosmos DB), wide-column (Tables), e-mail (Microsoft Graph, ACS) and SMS (ACS). `@leyyo/cloud-gcp`: object storage (Cloud Storage), columnar (BigQuery), wide-column (Bigtable), document (Firestore), NewSQL (Spanner), brokers (Pub/Sub), LLM (Vertex AI) and e-mail (Gmail). A driver lists the cloud package as its dependency and extends its config with the fields; the catalog of config keys lists every resulting key per driver.',
    examples: [],
    nest: 'Each SDK’s credentials per client.',
  },
  {
    id: 'why',
    level: 'guru',
    label: 'Why a repository of its own',
    summary:
      'Every driver that called a cloud used to read its own credential fields, each a little different: some took only a pair of keys, others a session token, none a profile, a role or a web identity. cloud-mono holds one config and one resolver per cloud, so every driver of a cloud is set up the same way and checked the same way (2026-11-22). The packages are not providers: they register no area and hold no connection. A driver resolves the fields when it opens and gives the result to its SDK client or to a signer of `@leyyo/http-signers`. The clouds’ libraries (`@aws-sdk/credential-providers`, `@azure/identity`, `google-auth-library`) are loaded on the first read, so a service that never calls a cloud loads none of them.',
    examples: [],
    nest: 'No counterpart.',
  },
];

/** The types of the three packages. */
export const CLOUD_TYPES: readonly { name: string; is: string }[] = [
  {
    name: 'AwsCredentialsFields',
    is: 'the fields `awsCredentials.fieldsOf(Base)` adds (`AwsCredentialsFieldsClass` the class it answers, `AwsCredentialsBase` its base); `AwsCredentialsOptions` the same as options in code',
  },
  {
    name: 'AwsCredentials',
    is: 'the type of `awsCredentials`: `fieldsOf`, `hasSource`, `providerOf`, `sdkProviderOf`, `signerOf` (its `AwsSignerOptions`: `credentials`, `region`, `service`)',
  },
  {
    name: 'AzureCredentialsFields',
    is: 'the fields `azureCredentials.fieldsOf(Base)` adds (`AzureCredentialsFieldsClass`, `AzureCredentialsBase`); `AzureCredentialsOptions` as options',
  },
  {
    name: 'AzureCredentials',
    is: 'the type of `azureCredentials`: `fieldsOf`, `hasSource`, `credentialOf`, `bearerOf` (an `AzureBearerProvider`)',
  },
  {
    name: 'GcpCredentialsFields',
    is: 'the fields `gcpCredentials.fieldsOf(Base)` adds (`GcpCredentialsFieldsClass`, `GcpCredentialsBase`); `GcpCredentialsOptions` as options, with `subject` and `scopes` in code',
  },
  {
    name: 'GcpCredentials',
    is: 'the type of `gcpCredentials`: `fieldsOf`, `hasSource`, `authOf`, `bearerOf` (a `GcpBearerProvider`)',
  },
];
