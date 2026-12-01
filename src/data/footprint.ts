/**
 * The numbers of the page "Install footprint" (`/footprint/`), in one place so a new measure
 * changes only this file. Measured against the published packages on 2026-11-30 (the site session,
 * after `@leyyo/core` began to ship as bundled ES modules): a measured sample, two equal apps, ten
 * cold starts each, alternating. Memory (RSS) is left out until it is measured again on a quiet
 * machine. `COLD_START` holds the numbers of the page "Cold start" (`/cold-start/`).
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

/** The day of the measure. */
export const FOOTPRINT_MEASURED = '2026-11-30';

/** How many cold starts each side ran. */
export const FOOTPRINT_RUNS = 10;

/** Leyyo and NestJS, the same app on each. */
export const FOOTPRINT_SIDES: readonly [FootprintSide, FootprintSide] = [
  {
    label: 'Leyyo (core 2.0.136)',
    runtime: '29 packages, 7.3 MB (981 files)',
    all: '197 packages, 164.5 MB',
    first200: '148 ms (146–203)',
  },
  {
    label: 'NestJS 12.6.3',
    runtime: '99 packages, 11.1 MB (4,389 files)',
    all: '337 packages, 140.3 MB',
    first200: '209 ms (203–214)',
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
