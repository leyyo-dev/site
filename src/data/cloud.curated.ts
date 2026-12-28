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
    level: 'build',
    label: 'One set of fields for every driver of a cloud',
    summary:
      'Every Leyyo driver that calls a cloud says where its credentials come from the same way: its config class extends the fields of the cloud’s package, read under the driver’s own prefix. `awsCredentials.fieldsOf(Base)` adds `region` (or `AWS_REGION`), `accessKeyId`, `secretAccessKey`, `sessionToken`, `profile`, `roleArn`, `roleSessionName`, `externalId` and `webIdentityTokenFile`; `azureCredentials.fieldsOf(Base)` adds `tenantId`, `clientId`, `clientSecret`, `clientCertificatePath` and its password, `federatedTokenFile`, `managedIdentityClientId` and `authorityHost`; `gcpCredentials.fieldsOf(Base)` adds `projectId` (or `GOOGLE_CLOUD_PROJECT`), `credentialsJson` and `impersonateServiceAccount`. So SES and SQS, Blob Storage and Cosmos DB, Cloud Storage and BigQuery all read `<PREFIX>_PROFILE` or `<PREFIX>_TENANT_ID` alike, every field sealed and every secret masked. `hasSource(options)` tells whether any source is set; without one, each cloud’s own default chain is used: the pod’s role (IRSA on EKS), its workload identity (AKS, GKE), the metadata server. In a cluster that is usually the setup to want: the platform hands the pod short-lived credentials and renews them, so no key sits in an env file or a secret to leak and rotate; the keys and the profile are for a laptop or a machine outside the cloud. Why a mixin (`fieldsOf(Base)`) and not a base class: a driver’s config already extends its area’s config class (`LlmConfig`, `BucketCommonConfig`), and a class has one base.',
    examples: [
      {
        id: 'cloud-fields',
        title: 'A queue in another AWS account, reached through a role',
        intro:
          'The jobs service needs an SQS queue that the data team owns in their own AWS account. They gave a role to assume and nothing else. The queue driver’s config extends the AWS fields and reads them under its own prefix, so ops set three keys and no code changes.',
        kind: 'run',
        logs: false,
        code: `import { Config, defineNamespace, Field, config } from '@leyyo/core';
import { awsCredentials } from '@leyyo/cloud-aws';
import { testKit } from '@leyyo/test'; // hide

// src/jobs/queue-aws.config.ts
const FQN = defineNamespace('velo.jobs');

// onDemand: read when the driver first asks for it, not at every start
@Config(FQN, { prefix: 'QUEUE_AWS', onDemand: true })
class QueueAwsConfig extends awsCredentials.fieldsOf(Object) {
  @Field('leyyo.core.PlainText | undefined')
  endpoint: string | undefined;
}

// the pod's environment:
// QUEUE_AWS_REGION=eu-central-1
// QUEUE_AWS_PROFILE=velo-dev
// QUEUE_AWS_ROLE_ARN=arn:aws:iam::123456789012:role/jobs
// hide-start
const app = await testKit.app({
  classes: [],
  config: {
    QUEUE_AWS_REGION: 'eu-central-1',
    QUEUE_AWS_PROFILE: 'velo-dev',
    QUEUE_AWS_ROLE_ARN: 'arn:aws:iam::123456789012:role/jobs',
  },
});
// hide-end

// what the queue driver reads when it opens
const queueAws = config.get(QueueAwsConfig);
out('queueAws', { region: queueAws.region, profile: queueAws.profile, roleArn: queueAws.roleArn });
// a source is set; false would mean the pod's own role
out('hasSource', awsCredentials.hasSource(queueAws));
await app.stop(); // hide`,
      },
    ],
    nest: 'Each SDK client is given its credentials by the application, each a little differently; a profile or a role is set up per client.',
  },
  {
    id: 'aws',
    level: 'build',
    label: 'AWS: providers and signatures',
    summary:
      '`awsCredentials.providerOf(options)` gives a credential provider of the AWS SDK built from the fields: the keys as they are, a profile or a web identity token file as the base (at most one), a role assumed with it (`roleArn`), else the SDK’s default chain. `sdkProviderOf(options)` gives `undefined` when no source is set, so an SDK client keeps its own chain (which takes the client’s region and config). The provider keeps the credentials until five minutes before they expire, and the calls that wait for a read share it. `signerOf({ credentials, region, service })` gives a `signer` of `HttpClient` that signs plain HTTP calls with SigV4 (Neptune, OpenSearch, IoT Core), reading the credentials once per request; it adds the `Authorization` and `X-Amz-Date` headers (and `X-Amz-Security-Token` with a session token), the credential scope of the date, the region and the service in the first. Why once per request through the provider: the signature reads the key id, the secret and the token one by one, and a provider handed to it directly could mix two credentials when they are renewed between the reads. A signer without `region` or `service` is `leyyo.cloud.aws.invalid-signer`. Importing `@leyyo/cloud-aws` loads no AWS library: the providers of `@aws-sdk/credential-providers` load on the first credential read and `@leyyo/http-signers` on the first signed request, so a driver that opens on its first use pays for them only on its first call.',
    examples: [
      {
        id: 'cloud-aws-signer',
        title: 'A Gremlin query to Neptune from a laptop',
        intro:
          'Neptune takes plain HTTP, but only signed with SigV4, and the graph team wants to count the vertices from a laptop with personal keys. The provider answers the keys it was given, as the AWS SDK asks for them, and the signer adds the headers of the signature to the request. On a pod the same code takes no keys: the provider falls back to the pod’s role.',
        kind: 'run',
        logs: false,
        code: `import { awsCredentials } from '@leyyo/cloud-aws';

// src/graph/neptune.signer.ts
function neptuneSigner() {
  const credentials = awsCredentials.providerOf({
    accessKeyId: 'AKIAEXAMPLEVELO00001', // a laptop's keys; leave both out on a pod
    secretAccessKey: 'velo/secret/key/example/0000000000000000',
  });
  return awsCredentials.signerOf({ credentials, region: 'eu-central-1', service: 'neptune-db' });
}

// what HttpClient does with the signer before it sends the call
const headers = await neptuneSigner()({
  method: 'POST',
  url: 'https://db.cluster-x.eu-central-1.neptune.amazonaws.com:8182/gremlin',
  headers: {},
  body: '{"gremlin":"g.V().count()"}',
  isStreamBody: false,
});
out('added', Object.keys(headers));`,
      },
    ],
    nest: 'The SDK’s credential chain per client; plain HTTP calls are signed with `@aws-sdk/signature-v4` written by hand.',
  },
  {
    id: 'azure',
    level: 'build',
    label: 'Azure: Entra ID credentials and tokens',
    summary:
      '`azureCredentials.credentialOf(options)` gives a `TokenCredential` of `@azure/identity` for an SDK client: a client secret or a client certificate of an app registration, a federated token file (AKS workload identity of another app) or a user-assigned managed identity, at most one; `hasSource` tells whether one is set. Without one, `DefaultAzureCredential` (environment, workload identity, managed identity, then the developer tools; in production `AZURE_TOKEN_CREDENTIALS=prod` keeps those out). `@azure/identity` is loaded on the first token. `bearerOf(credential, scopes)` gives the `tokenProvider` of an `HttpClient` for REST calls (Microsoft Graph): it keeps the token until five minutes before it expires (or its refresh time), and calls made while a token is asked for share that one request, so Entra ID is asked once; a credential that answers no token is `leyyo.cloud.azure.no-token`. Only the Entra ID identity is shared: the keys of a service (a storage account key, a Cosmos DB key, a Service Bus SAS, an ACS access key) mean something else in every service, so they stay the driver’s own options; a driver uses its key when one is set, else the credential. Importing `@leyyo/cloud-azure` loads no Azure library: `@azure/identity` loads on the first token, so a driver that opens on its first use pays for it only on its first call.',
    examples: [
      {
        id: 'cloud-azure-bearer',
        title: 'Five Graph calls at once, one token',
        intro:
          'The mailer sends the morning’s receipts through Microsoft Graph, five at a time, and Entra ID started throttling the token requests. The bearer keeps one token and lets the calls that arrive while it is being fetched wait for the same request. In production the credential is the app registration’s; here a stand-in for Entra ID numbers the tokens it issues.',
        kind: 'run',
        logs: false,
        code: `import { azureCredentials } from '@leyyo/cloud-azure';

// hide-start
let issued = 0;
const entraId = {
  getToken: async () => {
    await new Promise((resolve) => setTimeout(resolve, 10));
    return { token: \`eyJ.token-\${++issued}\`, expiresOnTimestamp: Date.now() + 3600_000 };
  },
};
// hide-end
// src/mail/graph-token.ts
const graphToken = azureCredentials.bearerOf(
  entraId, // in production: azureCredentials.credentialOf(mailerConfig), the app registration's secret
  'https://graph.microsoft.com/.default',
);

// the receipts job: five sends at once, each asks for a token
const tokens = await Promise.all([graphToken(), graphToken(), graphToken(), graphToken(), graphToken()]);
out('tokens', tokens);

const later = await graphToken(); // an hour's token: still the same one
out('later', later);`,
      },
    ],
    nest: 'An `@azure/identity` credential per client, chosen and configured by the application.',
  },
  {
    id: 'gcp',
    level: 'build',
    label: 'Google Cloud: Application Default Credentials and tokens',
    summary:
      '`gcpCredentials.authOf(options)` gives a `GoogleAuth` of `google-auth-library` for an SDK client (`authClient`): `credentialsJson` (a service account key or a Workload Identity Federation configuration), else Application Default Credentials (the file of `GOOGLE_APPLICATION_CREDENTIALS`, the gcloud user, GKE workload identity, the metadata server); `hasSource` is true with a key and false on a GKE pod that relies on ADC. With `impersonateServiceAccount` it acts as another account (the base needs `roles/iam.serviceAccountTokenCreator` on it). It is async because impersonation needs the source client, which ADC finds asynchronously. There is no key file option: `google-auth-library` deprecates `keyFilename`, ADC reads the file itself, and a driver that needs a key of its own takes its content. `subject` (in code) is the Workspace user a service account acts for through domain-wide delegation, as Gmail sends as a mailbox; it needs a key, so it is refused with impersonation. `bearerOf(auth)` gives the `tokenProvider` of an `HttpClient`, asking the auth on every call; the library’s client keeps and refreshes the token. An auth that answers no token is `leyyo.cloud.gcp.no-token`. The scopes are `cloud-platform` unless the options give others. Importing `@leyyo/cloud-gcp` loads no Google library: `google-auth-library` loads on the first `authOf`, so a driver that opens on its first use pays for it only on its first call.',
    examples: [
      {
        id: 'cloud-gcp',
        title: 'Tokens of a BigQuery REST call',
        intro:
          'The reporting job calls BigQuery’s REST API through `HttpClient`, and each call needs a bearer token. The bearer asks the `GoogleAuth` on every call, and its client decides whether to refresh. Here a stand-in auth numbers the tokens it gives, so the box shows that each call asked.',
        kind: 'run',
        logs: false,
        code: `import type { GoogleAuth } from 'google-auth-library';
import { gcpCredentials } from '@leyyo/cloud-gcp';

// hide-start
let issued = 0;
const auth = { getAccessToken: async () => \`ya29.token-\${++issued}\` } as unknown as GoogleAuth;
// hide-end
// src/reports/bigquery-token.ts
const bigQueryToken = gcpCredentials.bearerOf(auth); // in production: await gcpCredentials.authOf(reportsConfig), ADC on GKE

// two calls of the job
out('first', await bigQueryToken());
out('second', await bigQueryToken());`,
      },
    ],
    nest: 'Each Google client resolves ADC itself; a key file path per client, impersonation configured by hand.',
  },
  {
    id: 'mistakes',
    principles: ['fail-fast'],
    level: 'scale',
    label: 'Mistakes caught before a call',
    summary:
      'A setup that cannot work fails when the driver opens, with a developer error and its fix, not as a 403 of the cloud an hour later. AWS: half a key pair or a session token without keys (`leyyo.cloud.aws.partial-credentials`), two base sources such as keys and a profile (`.conflicting-credentials`), a session name, an external id or a token file without `roleArn` (`.missing-role`). Azure: two sources (`leyyo.cloud.azure.conflicting-credentials`), a secret or a certificate without `tenantId` and `clientId`, a certificate password without a certificate (`.partial-credentials`). Google: a JSON that is no object (`leyyo.cloud.gcp.invalid-credentials`, which never shows the JSON), a `subject` with impersonation (`.subject-with-impersonation`). Why refuse two sources instead of picking one: the SDKs would pick one silently, and the service would run as an identity nobody chose.',
    examples: [
      {
        id: 'cloud-mistakes',
        title: 'A secret key that never made it into the env file',
        intro:
          'Someone copied the access key into the new environment and forgot the line under it. Without the check, the SDK would have ignored the lone key and quietly used another identity from its chain. The driver refuses to open instead, at start, with a key that says what is wrong.',
        kind: 'run',
        logs: false,
        code: `import type { DeveloperError } from '@leyyo/core';
import { awsCredentials } from '@leyyo/cloud-aws';

// src/jobs/queue.driver.ts: what a driver does as it opens
try {
  awsCredentials.providerOf({ accessKeyId: 'AKIAEXAMPLEVELO00001', region: 'eu-central-1' }); // no secretAccessKey
} catch (e) {
  // the start fails here, with the fix in the log
  out('error', (e as DeveloperError).code);
}`,
      },
    ],
    nest: 'The SDK finds out when it calls; a wrong combination is a runtime error of the cloud.',
  },
  {
    id: 'drivers',
    level: 'scale',
    label: 'The drivers that use them',
    summary:
      '`@leyyo/cloud-aws`: the AWS drivers of brokers (SNS and SQS), object storage (S3), columnar (Athena, Redshift), document (DynamoDB), graph (Neptune, signed), LLM (Bedrock), queues, vector stores (S3 Vectors), e-mail (SES, Yandex Postbox) and SMS (End User Messaging). `@leyyo/cloud-azure`: brokers (Service Bus), object storage (Blob), search (AI Search), document (Cosmos DB), wide-column (Tables), e-mail (Microsoft Graph, ACS) and SMS (ACS). `@leyyo/cloud-gcp`: object storage (Cloud Storage), columnar (BigQuery), wide-column (Bigtable), document (Firestore), NewSQL (Spanner), brokers (Pub/Sub), LLM (Vertex AI) and e-mail (Gmail). A driver lists the cloud package as its dependency and extends its config with the fields; the catalog of config keys lists every resulting key per driver.',
    examples: [],
    nest: 'Each SDK’s credentials per client.',
  },
  {
    id: 'why',
    level: 'extend',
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
