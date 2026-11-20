import type { CardTag } from './cards';

/** A link of a persona's next steps; only pages that exist. */
export interface PersonaLink {
  readonly label: string;
  readonly href: string;
}

/**
 * Who the visitor is, asked on the landing page ("Who are you?"). A choice shows the cards of its
 * tags and the next steps; it goes into the address (`/?for=serverless`).
 */
export interface Persona {
  readonly id: string;
  readonly answer: string;
  readonly hint: string;
  /** One sentence shown after the choice. */
  readonly pitch: string;
  /** The cards of these tags are shown (any of them). */
  readonly tags: readonly CardTag[];
  readonly links: readonly PersonaLink[];
}

export const PERSONAS: readonly Persona[] = [
  {
    id: 'learn',
    answer: "I'm learning the system",
    hint: 'Start small, see how a service is built',
    pitch: 'Start with one service and the CLI; the cards show what you will not have to write.',
    tags: ['short-code', 'modernity'],
    links: [
      { label: 'Getting started', href: '/guides/getting-started/' },
      { label: 'Side by side with NestJS', href: '/vs-nestjs/' },
    ],
  },
  {
    id: 'enterprise',
    answer: 'I build large or enterprise projects',
    hint: 'Many services, many teams, production',
    pitch:
      'Personal data, correlation and the same shapes in every service come with the platform.',
    tags: ['security', 'observability', 'standardization', 'operations'],
    links: [
      { label: 'Safe by default: the examples', href: '/vs-nestjs/#security' },
      { label: 'See production: the examples', href: '/vs-nestjs/#observability' },
    ],
  },
  {
    id: 'serverless',
    answer: "I'm after something small or serverless",
    hint: 'A function, a small container',
    pitch: 'The same routes run on Lambda, Azure and GCP functions, or on bare Node.js.',
    tags: ['portability', 'cold-start'],
    links: [{ label: 'Run anywhere: the examples', href: '/vs-nestjs/#portability' }],
  },
  {
    id: 'author',
    answer: 'I want to write my own leyyo packages',
    hint: 'Providers, rules, decorators',
    pitch: 'Standard decorators, a registry you can query, and types found by name.',
    tags: ['modernity'],
    links: [{ label: 'Getting started', href: '/guides/getting-started/' }],
  },
];
