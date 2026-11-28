/**
 * The numbers of the page "Install footprint" (`/footprint/`), in one place so a new measure
 * changes only this file. Measured against the published packages on 2026-11-28 (the coordinator
 * of the site work): a measured sample, two equal apps, five cold starts each. Memory (RSS) is
 * left out until it is measured again on a quiet machine.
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
export const FOOTPRINT_MEASURED = '2026-11-28';

/** How many cold starts each side ran. */
export const FOOTPRINT_RUNS = 5;

/** Leyyo and NestJS, the same app on each. */
export const FOOTPRINT_SIDES: readonly [FootprintSide, FootprintSide] = [
  {
    label: 'Leyyo (core 2.0.131)',
    runtime: '29 packages, 8.1 MB (1,398 files)',
    all: '197 packages, 164.5 MB',
    first200: '181 ms (172–261)',
  },
  {
    label: 'NestJS 12.6.3',
    runtime: '99 packages, 11.1 MB',
    all: '337 packages, 140.0 MB',
    first200: '203 ms (197–213)',
  },
];
