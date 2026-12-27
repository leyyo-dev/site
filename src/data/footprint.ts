/**
 * The numbers of the page "Install footprint" (`/footprint/`), in one place so a new measure
 * changes only this file. The sizes come from the footprint suite of nest-vs-leyyo-mono (2026-12-27); the cold starts by the same suite, alone on a quiet machine (2026-12-27, core 2.0.319): two
 * equal apps, twenty cold starts each, alternating. `COLD_START` holds the numbers of the page "Cold start" (`/cold-start/`).
 *
 * Plain TypeScript, so the build and the commands read it as it is.
 */

/** One side of the measure. */
export interface FootprintSide {
  /** The framework and the version the app ran on. */
  readonly label: string;
  /** `npm ci --omit=dev`: what production installs. */
  readonly runtime: string;
  /** `npm ci` with the dev dependencies. */
  readonly all: string;
  /** The median time to the first 200 of a cold start, with the range of the runs. */
  readonly first200: string;
}

/** The day the sizes were measured, and what with (nest-vs-leyyo-mono, footprint). */
export const FOOTPRINT_SIZES_MEASURED = '2026-12-27';
export const FOOTPRINT_SIZES_ON =
  '`@leyyo/create` 2.0.125 with `@leyyo/core` 2.0.317, and `@nestjs/cli` 12.1.0 with `@nestjs/core` 12.7.6';

/** The day the cold starts were measured (core 2.0.319, NestJS 12.7.6), alone on a quiet machine. */
export const FOOTPRINT_MEASURED = '2026-12-27';

/** How many cold starts each side ran. */
export const FOOTPRINT_RUNS = 20;

/** Leyyo and NestJS, the same app on each. */
export const FOOTPRINT_SIDES: readonly [FootprintSide, FootprintSide] = [
  {
    label: 'Leyyo, leyyo new',
    runtime: '31 packages, 8.9 MB (1,235 files)',
    all: '262 packages, 169.7 MB',
    first200: '122 ms (121–126)',
  },
  {
    label: 'NestJS, nest new',
    runtime: '99 packages, 11.3 MB (4,396 files)',
    all: '351 packages, 147.4 MB',
    first200: '180 ms (176–184)',
  },
];

/**
 * The numbers of the page "Cold start" (`/cold-start/`): where the time to the first answer of a
 * fresh `leyyo new` application goes, and what the bundled core changed. Node.js 26, Apple
 * silicon, fresh processes, medians.
 */
export const COLD_START = {
  /** The day of the measures. */
  measured: '2026-11-30',
  /** `node -e ""`: the runtime itself, 20 processes. */
  nodeMs: 25,
  /** `import('@leyyo/core')` on top of it, 20 processes: before (tsc's files) and bundled. */
  coreBeforeMs: 63,
  coreMs: 25,
  /** The first 200 of a fresh `leyyo new` application, 20 processes: before and bundled. */
  first200BeforeMs: 184,
  first200Ms: 145,
  /** The files of the core's tarball: before and bundled. */
  filesBefore: 679,
  files: 260,
  /** The modules the core loaded at the start before it was bundled, about. */
  modulesBefore: 200,
  /** What loading the optional groups of the core on their first use would save at most. */
  onUseMs: 2.7,
} as const;
