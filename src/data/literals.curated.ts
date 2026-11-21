/**
 * The literals page (`/platform/literals/`): how a literal is defined (`leyyo generate literal`, the
 * list, its type and its FQN with `defineLiteral`, its texts) and how it behaves as the type of a
 * field. The generated files are quoted as `leyyo generate literal BikeKind --values
 * city,cargo,electric` wrote them in an empty package; the rest runs as it is written here by
 * `npm run examples:generate literals` (`commands/examples.cjs`); its outputs go into
 * `literals.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const LITERALS_SECTIONS: readonly PiiSink[] = [
  {
    id: 'define',
    label: 'A literal of your own',
    summary:
      'A literal is a list of allowed values with an FQN, used instead of an enum: the list is written once, the type is derived from it, and `{Name}Items` is the list to iterate and to check. `defineLiteral` gives it its FQN, so a field can name it as a type and its texts are found under it. `leyyo generate literal` writes all of it, with the texts of each value and a test that keeps the texts and the values together.',
    examples: [
      {
        id: 'literals-define',
        title: 'Five files from one command',
        intro: 'In a package whose `src/namespace.ts` says `velo.shop`.',
        kind: 'code',
        source: 'leyyo generate literal BikeKind --values city,cargo,electric',
        result:
          'src/bike-kind.ts, src/literals.ts, src/assets/i18n/en.json, src/index.ts (the export) and test/bike-kind.test.ts (the FQN and a text per value)',
        code: `// src/bike-kind.ts
// samet-define:literal
const ITEMS = ['city', 'cargo', 'electric'] as const;
/** Bike kind. */
export type BikeKind = (typeof ITEMS)[number];
/** Every value of \`BikeKind\`. */
export const BikeKindItems: readonly [BikeKind, ...BikeKind[]] = ITEMS;

// src/literals.ts
import { defineLiteral } from '@leyyo/core';
import { FQN } from './namespace.ts';
import { BikeKindItems } from './bike-kind.ts';

defineLiteral(BikeKindItems, FQN.of('BikeKind'));

// src/assets/i18n/en.json
{
  "velo.shop.BikeKind": {
    "city": "City",
    "cargo": "Cargo",
    "electric": "Electric"
  }
}`,
      },
    ],
    nest: 'A TypeScript `enum` or a union written by hand next to a list for `@IsIn([...])`; the two can drift apart, and the texts of the values are kept somewhere else.',
  },
  {
    id: 'use',
    label: 'A literal as the type of a field',
    summary:
      "A field that names the literal’s FQN takes only its values: any case is read as the value, extra spellings given with `alt` are taken too, and anything else is refused at its path, naming the values it takes (the first ten). Code writes the plain string (`'cargo'`), and checks an outside value against `{Name}Items`.",
    examples: [
      {
        id: 'literals-use',
        title: 'Kinds as people write them',
        intro: '`e-bike` is an extra spelling of `electric`.',
        kind: 'run',
        logs: false,
        code: `import { defineLiteral, Field, parseInput, ValidationError } from '@leyyo/core';

// samet-define:literal
const ITEMS = ['city', 'cargo', 'electric'] as const;
type BikeKind = (typeof ITEMS)[number];
const BikeKindItems: readonly [BikeKind, ...BikeKind[]] = ITEMS;
defineLiteral(BikeKindItems, 'velo.shop.BikeKind', { alt: { 'e-bike': 'electric' } });

class BikeDto {
  @Field('velo.shop.BikeKind') kind!: BikeKind;
}

const read: Record<string, unknown> = {};
for (const sent of ['cargo', 'CARGO', 'e-bike', 'tandem']) {
  try {
    read[sent] = parseInput<BikeDto>({ kind: sent }, BikeDto).kind;
  } catch (e) {
    read[sent] = (e as ValidationError).items.map((i) => i.message);
  }
}
out('sent → read', read);

const fromAFile = 'tandem';
out('a value from a file', {
  isBikeKind: (BikeKindItems as readonly string[]).includes(fromAFile),
  every: BikeKindItems,
});`,
      },
    ],
    nest: 'class-validator `@IsEnum(BikeKind)` or `@IsIn([...])`: the case must match, and another spelling is a transform of your own.',
  },
];
