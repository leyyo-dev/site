import type { CliCommand } from './types.ts';

export const COMMAND: CliCommand = {
  name: 'fill',
  title: 'leyyo fill',
  category: 'code',
  order: 90,
  summary:
    'Writes the type of an empty @Field() from its TypeScript type, and reports a written type that does not fit.',
  usage: ['leyyo fill [--check | --dry-run] [--update] [-w <workspace>]'],
  details: [
    "TypeScript types are gone at run time, so a field says its type to the platform in its decorator: `@Field('number')`, `@Field('velo.rental.BikeKind')`. Writing it twice is a chore, so `@Field()` may be left empty and `leyyo fill` writes it from the TypeScript type: a primitive by its name, a literal, an enum or a DTO by its FQN, a list as `T[]`, an optional field with `| undefined`. It fills `@Input()` and `@Output()` of a handler from its method the same way, and `@Dto()` of a generic DTO with its params.",
    "A written type that does not fit the TypeScript type (`@Field('boolean') name!: string`) is reported, never changed silently: the values would be cast to another type. `--update` replaces them. `--check` fails when anything is empty or does not fit, so a CI step or `leyyo doctor` catches a field nobody filled; an empty `@Field()` also fails when its class loads, and `leyyo-build manifest` refuses to build it.",
  ],
  options: [
    { name: '--check', does: 'writes nothing; fails when a type is empty or does not fit' },
    { name: '--dry-run', does: 'lists what it would write' },
    { name: '--update', does: 'also replaces written types that do not fit' },
    { name: '-w <workspace>', does: 'one workspace' },
  ],
  examples: [
    {
      id: 'cli-fill',
      title: 'A DTO written with empty fields',
      intro:
        'Four empty types filled, one that does not fit reported; `--check` first, then the fill.',
      mayFail: true,
      prepare: [
        `cat > workspaces/base/src/bike.dto.ts <<'TS'
import { Dto, Field, Fqn } from '@leyyo/core';
import type { BikeKind } from './bike-kind.ts';
import { FQN } from './leyyo/namespace.ts';

/** A bike of the fleet. */
@Fqn(FQN)
@Dto()
export class BikeDto {
  @Field()
  id!: string;

  @Field()
  kind!: BikeKind;

  @Field()
  wheels!: number;

  @Field()
  tags?: string[];

  @Field('boolean')
  name!: string;
}
TS`,
      ],
      commands: ['leyyo fill --check', 'leyyo fill', 'leyyo fill --update'],
      files: ['workspaces/base/src/bike.dto.ts'],
      cleanup: ['rm workspaces/base/src/bike.dto.ts'],
    },
  ],
  related: ['extract', 'generate', 'doctor'],
  see: [{ href: '/dtos/', label: 'DTOs' }],
  nest: 'No counterpart: class-validator and Swagger read the types through `emitDecoratorMetadata`, or a CLI plugin rewrites the build.',
};
