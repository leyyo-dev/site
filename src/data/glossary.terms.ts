/**
 * The glossary's own words (the user, 2026-11-27: pair, portion, entity, DTO, saga, ... "a principle,
 * a pill kind, a stereotype, a jargon, ..."): the jargon of backend work that the guides use, each
 * said in one or two sentences and linked to the section that shows it in leyyo. The leyyo words
 * come from common-mono `docs/glossary.md` (`commands/glossary.cjs`); principles, stereotypes, pill
 * kinds and standards come from their own data. `GLOSSARY_LINKS` gives the leyyo words their page.
 *
 * Plain TypeScript, so the page reads it as it is.
 */

/** A word of the glossary written here. */
export interface GlossaryTerm {
  readonly term: string;
  /** What it means, in one or two sentences; backticks are code. */
  readonly meaning: string;
  /** The section of the site that shows it. */
  readonly href?: string;
  /** Other names it goes by, found by the search. */
  readonly aliases?: readonly string[];
}

/** The page of each word of `docs/glossary.md`, by its anchor (`commands/glossary.cjs`). */
export const GLOSSARY_LINKS: Readonly<Record<string, string>> = {
  area: '/providers/#providers',
  asl: '/call-context/#fields',
  baggage: '/carrying-values/#out',
  check: '/handlers/#middleware',
  context: '/call-context/#fields',
  contract: '/remote-client/#contract',
  'correlation-id': '/carrying-values/#id',
  'data-version': '/brokers/#versions',
  decorator: '/decorator-utilities/',
  'developer-error': '/developer-errors/',
  dto: '/dtos/#basics',
  enricher: '/handlers/#middleware',
  entity: '/entity/#define',
  fqn: '/stereotypes/#fqn',
  guard: '/handlers/#middleware',
  host: '/handlers/#route',
  hub: '/hub/',
  injectable: '/dependency-injection/#basics',
  interceptor: '/handlers/#middleware',
  isolation: '/entity/#isolation',
  'leyyo-gen-leyyo-fill': '/types/',
  literal: '/literals/#define',
  'memo-asl-memo': '/call-context/#memo',
  middleware: '/handlers/#middleware',
  module: '/dependency-injection/#basics',
  namespace: '/stereotypes/#fqn',
  overrider: '/overrider/',
  'pair-portion': '/portions-and-pairs/#portion',
  provider: '/providers/#providers',
  relation: '/entity/#relations',
  remote: '/remote-client/#contract',
  rule: '/class-rules/',
  stereotype: '/stereotypes/#roles',
  throws: '/error-classes/#services',
  trash: '/entity/#trash',
  unit: '/lazy-loading/#unit',
  urn: '/entity/#events',
  view: '/dtos/#views',
  'watched-error': '/error-classes/#watching',
};

/** A field of words, with its own words; a word may sit in several fields. */
export interface GlossaryDomain {
  readonly id: string;
  readonly label: string;
  readonly terms: readonly GlossaryTerm[];
}

import { API_TERMS } from './glossary/api.ts';
import { DATA_TERMS } from './glossary/data.ts';
import { FILE_TERMS } from './glossary/files.ts';
import { FLOW_TERMS } from './glossary/flow.ts';
import { INTEGRATION_TERMS } from './glossary/integrations.ts';
import { LOGGING_TERMS } from './glossary/logging.ts';
import { MESSAGING_TERMS } from './glossary/messaging.ts';
import { OPERATIONS_TERMS } from './glossary/operations.ts';
import { PLATFORM_TERMS } from './glossary/platform.ts';
import { SECURITY_TERMS } from './glossary/security.ts';

export const GLOSSARY_DOMAINS: readonly GlossaryDomain[] = [
  { id: 'platform', label: 'Platform and TypeScript', terms: PLATFORM_TERMS },
  { id: 'api', label: 'HTTP and APIs', terms: API_TERMS },
  { id: 'messaging', label: 'Events and messaging', terms: MESSAGING_TERMS },
  { id: 'flow', label: 'Flows and resilience', terms: FLOW_TERMS },
  { id: 'data', label: 'Data', terms: DATA_TERMS },
  { id: 'files', label: 'Files', terms: FILE_TERMS },
  { id: 'security', label: 'Security and identity', terms: SECURITY_TERMS },
  { id: 'logging', label: 'Logging, cache and events', terms: LOGGING_TERMS },
  { id: 'operations', label: 'Operations', terms: OPERATIONS_TERMS },
  { id: 'integrations', label: 'Integrations and AI', terms: INTEGRATION_TERMS },
];
