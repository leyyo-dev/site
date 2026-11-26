/** The kinds of thing the docs point at, each with one symbol and one colour (`src/styles/brand.css`). */
export const KINDS = {
  org: { letter: '*', label: 'Organization' },
  object: { letter: '#', label: 'FQN object' },
  error: { letter: '!', label: 'Developer error' },
  namespace: { letter: '/', label: 'Namespace' },
  env: { letter: '$', label: 'Environment key' },
  repo: { letter: '&', label: 'Monorepo' },
  package: { letter: '@', label: 'Package' },
  usecase: { letter: '¶', label: 'Use case' },
  test: { letter: '=', label: 'Test' },
  standard: { letter: '§', label: 'Standard' },
  mistake: { letter: '×', label: 'Common mistake' },
  removed: { letter: 'Ø', label: 'Removed' },
  deprecated: { letter: '¬', label: 'Deprecated' },
  stereotype: { letter: '«', label: 'Stereotype (role)' },
  cli: { letter: '>', label: 'CLI command' },
  route: { letter: ':', label: 'HTTP route' },
  event: { letter: '•', label: 'Event, topic or channel' },
  version: { letter: '°', label: 'Version' },
  setting: { letter: '%', label: 'Setting (changes while running)' },
  principle: { letter: '^', label: 'Principle' },
  tag: { letter: '+', label: 'What the card proves' },
  link: { letter: '›', label: 'Link to another page of leyyo.dev' },
  external: { letter: '›', label: 'Link to another site' },
  see: { letter: '»', label: 'See also: another guide' },
  alternative: { letter: '~', label: 'Alternative' },
  example: { letter: '‣', label: 'Example' },
} as const;

/** The name of a kind: `object`, `test`, ... */
export type KindName = keyof typeof KINDS;
