/**
 * The groups of the standards page (`/standards/`): every row of
 * leyyo/common-mono's `docs/standards.md` belongs to exactly one group, by its rule as the
 * catalog writes it. `commands/standards.cjs` fails when a row has no group or a group names a
 * rule the catalog lacks.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

export interface StandardsGroup {
  readonly id: string;
  readonly label: string;
  /** One sentence above the table; `code` in backticks. */
  readonly about: string;
  readonly rules: readonly string[];
  /** A page of the site that shows a rule at work, by rule: shown under its row. */
  readonly pages?: Readonly<Record<string, string>>;
}

export const STANDARDS_GROUPS: readonly StandardsGroup[] = [
  {
    id: 'http',
    label: 'HTTP and the web',
    about:
      'How calls are read and answered: semantics, URIs, headers, cookies, origins, streams and sockets.',
    rules: [
      'RFC 9110',
      'RFC 9113',
      'RFC 3986',
      'RFC 3987',
      'RFC 8259',
      'RFC 6648',
      'RFC 6265',
      'RFC 6266',
      'RFC 6454',
      'RFC 7239',
      'RFC 8941',
      'RFC 9457',
      'RFC 6455',
      'Fetch Standard (CORS)',
      'HTML Living Standard (Server-Sent Events)',
      'W3C Content Security Policy',
      'RFC 9309',
      'RFC 9116',
      'RFC 9745',
      'RFC 8594',
      'RFC 5829',
      'RFC 8288',
      'RFC 9651',
      'RFC 7240',
      'draft-thomson-hybi-http-timeout',
      'draft-ietf-httpapi-ratelimit-headers-12',
      'W3C Fetch Metadata Request Headers',
      'W3C User-Agent Client Hints',
      'RFC 5789',
      'RFC 6585',
      'RFC 7396',
    ],
    pages: {
      'draft-ietf-httpapi-ratelimit-headers-12': '/cookies-sessions-limits/',
      'W3C Fetch Metadata Request Headers': '/cookies-sessions-limits/',
      'W3C User-Agent Client Hints': '/reading-headers/',
      'RFC 9745': '/deprecating-an-api/',
      'RFC 8594': '/deprecating-an-api/',
      'RFC 5829': '/deprecating-an-api/',
      'RFC 8288': '/deprecating-an-api/',
    },
  },
  {
    id: 'api',
    label: 'APIs and their documents',
    about:
      'The contracts a service offers and the documents made of them: OpenAPI, AsyncAPI, GraphQL, gRPC.',
    rules: [
      'RFC 8631',
      'OpenAPI 3.1',
      'AsyncAPI 3.0',
      'JSON Schema 2020-12',
      'GraphQL (October 2021)',
      'GraphQL over HTTP',
      'GraphQL over WebSocket',
      'Apollo Federation 2',
      'gRPC over HTTP/2',
      'gRPC Status Codes',
      'gRPC-Web',
      'Protocol Buffers (proto3)',
      'RFC 2606',
      'RFC 5737',
      'RFC 9727',
      'RFC 9264',
      'llms.txt (llmstxt.org)',
    ],
  },
  {
    id: 'security',
    label: 'Identity, tokens and signatures',
    about:
      'Who calls and what they may do: OAuth 2.0 and OpenID Connect, JWTs and their bindings, signed requests and links.',
    rules: [
      'OpenID Connect Core',
      'OpenID Connect Discovery',
      'RFC 6749',
      'RFC 6750',
      'RFC 7515',
      'RFC 7517',
      'RFC 7518',
      'RFC 7519',
      'RFC 7617',
      'RFC 8176',
      'RFC 8414',
      'RFC 8693',
      'RFC 8705',
      'RFC 9068',
      'RFC 9396',
      'RFC 9449',
      'RFC 9470',
      'RFC 2104',
      'RFC 8032',
      'Standard Webhooks v1',
      'RFC 6890',
      'RFC 4291',
      'RFC 2765',
      'RFC 6177',
      'RFC 8410',
      'RFC 8017',
      'AWS Signature Version 4',
      'RFC 7523',
      'RFC 8037',
      'RFC 4513',
    ],
  },
  {
    id: 'crypto',
    label: 'Cryptography, encodings and text',
    about: 'Hashes, encryption and key derivation, the encodings of bytes, ids, numbers and text.',
    rules: [
      'RFC 9325',
      'FIPS 180-4',
      'W3C WebCryptoAPI',
      'NIST SP 800-38D',
      'RFC 5869',
      'RFC 4648',
      "Crockford's Base32",
      'RFC 9562',
      'RFC 2397',
      'IEEE 754',
      'Unicode',
      'PCRE',
      'XML 1.0 (Fifth Edition)',
      'RFC 4180',
      'ECMA-376',
    ],
  },
  {
    id: 'locale',
    label: 'Dates, languages, places and money',
    about: 'Times in UTC, time zones, language tags and their lookup, countries and currencies.',
    rules: [
      'ISO 8601',
      'IANA Time Zone Database',
      'BCP 47',
      'RFC 4647',
      'Unicode TR35 (CLDR)',
      'ISO 639-1',
      'ISO 3166-1',
      'ISO 4217',
      'ECMA-402',
    ],
  },
  {
    id: 'identifiers',
    label: 'Identifiers the rules check',
    about:
      'The forms the validators and formats know: phone numbers, e-mail addresses, IBANs, codes, versions.',
    rules: [
      'ITU-T E.164',
      'RFC 5321',
      'ISO 13616',
      'ISO 9362',
      'ISO 3901',
      'RFC 1123',
      'RFC 2045',
      'Semantic Versioning 2.0',
    ],
  },
  {
    id: 'messaging',
    label: 'Messaging, mail, SMS and remote systems',
    about:
      'The protocols of brokers, mail and SMS, and of the legacy systems the platform reaches.',
    rules: [
      'RFC 8314',
      'RFC 3207',
      'AMQP 0-9-1',
      'MQTT 3.1.1 / 5.0',
      'RFC 5322',
      'RFC 2047',
      'RFC 6532',
      '3GPP TS 23.038',
      '3GPP TS 23.040',
      'RFC 5530',
      'RFC 9051',
      'RFC 4511',
      'POSIX (IEEE 1003.1)',
      'RFC 4217',
    ],
  },
  {
    id: 'observability',
    label: 'Observability',
    about: 'Traces, metrics and log lines in the forms the tools of the field read.',
    rules: [
      'OpenTelemetry Specification',
      'OpenTelemetry Semantic Conventions',
      'OTLP',
      'W3C Trace Context',
      'W3C Baggage',
      'Prometheus exposition format',
      'Elastic Common Schema 8.11',
    ],
  },
  {
    id: 'compliance',
    label: 'Privacy, payments and compliance',
    about:
      'The regulations and industry rules the platform keeps out of the way of: personal data and card payments.',
    rules: ['GDPR', 'PCI DSS 4.0.1', 'PSD2 SCA', 'EMV 3-D Secure'],
  },
];
