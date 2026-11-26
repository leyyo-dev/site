import type { GlossaryTerm } from '../glossary.terms';

/** E-mail, SMS, payments, cloud, templates, legacy systems, search, vectors and LLMs. */
export const INTEGRATION_TERMS: readonly GlossaryTerm[] = [
  { term: 'SMTP', meaning: 'The protocol mail servers send e-mail with.', href: '/email/' },
  {
    term: 'transactional e-mail',
    meaning: 'A mail sent for one event of one user (a receipt, a reset link), not a campaign.',
    href: '/email/',
  },
  {
    term: 'e-mail template',
    meaning:
      'A mail body with placeholders, filled per message; kept by the provider or the service.',
    href: '/email/',
  },
  { term: 'bounce', meaning: 'A mail the receiving server refused.', href: '/email/' },
  {
    term: 'SPF / DKIM / DMARC',
    meaning: 'DNS records that let receivers check a mail really comes from its domain.',
    href: '/email/',
  },
  { term: 'SMS', meaning: 'A short text message to a phone number.', href: '/sms/' },
  {
    term: 'sender id',
    meaning: 'The name or number an SMS shows as its sender, registered per country.',
    href: '/sms/',
  },
  {
    term: 'GSM 7-bit',
    meaning:
      'The default SMS alphabet; a character outside it makes the message UCS-2 and shorter per part.',
    href: '/sms/',
    aliases: ['UCS-2'],
  },
  {
    term: 'delivery report',
    meaning: 'The provider’s later answer about whether an SMS reached the phone.',
    href: '/sms/',
    aliases: ['DLR'],
  },
  {
    term: 'OTP',
    meaning: 'One-time password: a code sent by SMS or mail, valid once and briefly.',
    href: '/sms/',
  },
  {
    term: 'E.164',
    meaning: 'The international phone number form: `+905551234567`.',
    href: '/sms/',
  },
  {
    term: 'payment provider',
    meaning: 'The company that charges cards for a shop: Stripe, Adyen, iyzico, PayTR, ...',
    href: '/payments/',
    aliases: ['PSP'],
  },
  {
    term: 'checkout',
    meaning: 'The payment page or flow where a customer pays.',
    href: '/payments/',
  },
  {
    term: 'authorize / capture',
    meaning: 'Holding an amount on a card first, taking it later.',
    href: '/payments/',
  },
  { term: 'refund', meaning: 'Giving back all or part of a payment.', href: '/payments/' },
  {
    term: '3-D Secure',
    meaning: 'The card holder confirms a payment at their bank.',
    href: '/payments/',
    aliases: ['3DS'],
  },
  {
    term: 'payment notification',
    meaning: 'The provider’s webhook that tells the shop how a payment ended.',
    href: '/payments/',
  },
  {
    term: 'PCI DSS',
    meaning:
      'The card industry’s security rules; a service that never sees card numbers stays out of most of them.',
    href: '/payments/',
  },
  {
    term: 'minor units',
    meaning: 'Amounts in cents (`totalCents`), so money is never a floating-point number.',
    href: '/payments/',
  },
  {
    term: 'cloud credentials',
    meaning:
      'How a service proves itself to AWS, Azure or Google Cloud: keys, roles, workload identity.',
    href: '/cloud/',
  },
  {
    term: 'workload identity',
    meaning: 'A pod gets cloud rights from its identity, with no key stored.',
    href: '/cloud/',
    aliases: ['IAM role'],
  },
  {
    term: 'template engine',
    meaning: 'Code that fills a template with data: Handlebars, Eta, ...',
    href: '/templates/',
  },
  {
    term: 'legacy system',
    meaning: 'An older system a service must still talk to: SOAP, SFTP, files, mainframes.',
    href: '/legacy-systems/',
  },
  {
    term: 'SOAP',
    meaning: 'An older XML protocol of web services, with a WSDL description.',
    href: '/legacy-systems/',
    aliases: ['WSDL'],
  },
  {
    term: 'SFTP',
    meaning: 'File transfer over SSH, common with banks and partners.',
    href: '/legacy-systems/',
  },
  {
    term: 'full-text search',
    meaning:
      'Finding records by the words in them, ranked: Elasticsearch, OpenSearch, Meilisearch, Algolia.',
    href: '/search/',
  },
  {
    term: 'inverted index',
    meaning: 'The index of a search engine: each word with the records it appears in.',
    href: '/search/',
  },
  {
    term: 'analyzer',
    meaning: 'How a search engine splits and normalizes text into words.',
    href: '/search/',
  },
  {
    term: 'relevance',
    meaning: 'How well a record matches a search; the order of the results.',
    href: '/search/',
    aliases: ['ranking', 'score'],
  },
  {
    term: 'facet',
    meaning: 'A count of results per value of a field, to filter by.',
    href: '/search/',
  },
  {
    term: 'embedding',
    meaning: 'A list of numbers that stands for the meaning of a text or an image.',
    href: '/vector/',
  },
  {
    term: 'vector store',
    meaning: 'A database that finds records by how close their embeddings are: search by meaning.',
    href: '/vector/',
    aliases: ['vector database'],
  },
  {
    term: 'similarity',
    meaning: 'How close two embeddings are: cosine, dot product, Euclidean distance.',
    href: '/vector/',
    aliases: ['cosine similarity'],
  },
  {
    term: 'ANN',
    meaning: 'Approximate nearest neighbours: finding close vectors fast, almost exactly (HNSW).',
    href: '/vector/',
    aliases: ['HNSW'],
  },
  {
    term: 'RAG',
    meaning:
      'Retrieval-augmented generation: an LLM answers with records found by a search put into its prompt.',
    href: '/llm/',
  },
  {
    term: 'LLM',
    meaning: 'Large language model: a model that writes text (Claude, GPT, Gemini).',
    href: '/llm/',
  },
  { term: 'prompt', meaning: 'What an LLM is given to answer.', href: '/llm/' },
  { term: 'token (LLM)', meaning: 'A piece of text an LLM counts and is paid by.', href: '/llm/' },
  {
    term: 'tool use',
    meaning: 'An LLM asking the application to run a function and give it the result.',
    href: '/llm/',
    aliases: ['function calling'],
  },
  {
    term: 'structured output',
    meaning: 'An LLM answering in a JSON shape the application gave.',
    href: '/llm/',
  },
  { term: 'streaming (LLM)', meaning: 'An LLM’s answer sent as it is written.', href: '/llm/' },
];
