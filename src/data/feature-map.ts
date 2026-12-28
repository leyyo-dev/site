/**
 * The feature map (prd.10.14): every feature of Leyyo with what NestJS gives for it, area by area.
 * The rows are the measurements' own (`feature-map.generated.json`, written by
 * `commands/measured-readme.cjs`); this file sorts them for `/feature-map/`, its search and the page
 * of each area (`/m-<area>/`).
 *
 * Plain TypeScript, so the pages read it as it is.
 */

import DATA from './feature-map.generated.json';

/** `package`: only with a community package. `unknown`: not checked, no claim. */
export type MapValue = 'exists' | 'partial' | 'package' | 'absent' | 'unknown';
/** Who has a feature; `unknown` when NestJS was not checked for it. */
export type MapSide = 'only-leyyo' | 'only-nest' | 'both' | 'unknown';

export interface MapFeature {
  readonly group: string;
  readonly feature: string;
  readonly leyyo: MapValue;
  readonly leyyoNote?: string;
  readonly nest: MapValue;
  readonly nestNote?: string;
  readonly source: string;
}

export interface MapArea {
  readonly slug: string;
  readonly area: string;
  readonly summary: string;
  readonly features: readonly MapFeature[];
}

export const MAP_AREAS = DATA.areas as readonly MapArea[];
/** How to read the map, as the measurements say it. */
export const MAP_HOW_TO_READ: string = DATA.howToRead;
export const MAP_FEATURES: readonly MapFeature[] = MAP_AREAS.flatMap((a) => a.features);

export const MAP_VALUES: readonly (readonly [MapValue, string])[] = [
  ['exists', 'part of the framework or its official packages'],
  ['partial', 'there in part; the cell says what is missing'],
  ['package', 'only with a community package, named in the cell'],
  ['absent', 'not there; the cell may say why, or what a team writes instead'],
  ['unknown', 'not checked, so no claim'],
];

export const MAP_SIDES: readonly (readonly [MapSide, string])[] = [
  ['only-leyyo', 'Only Leyyo'],
  ['only-nest', 'Only NestJS'],
  ['both', 'Both, in full or in part'],
  ['unknown', 'NestJS not checked'],
];

export const sideOf = (f: MapFeature): MapSide => {
  if (f.leyyo === 'absent') return 'only-nest';
  if (f.nest === 'unknown') return 'unknown';
  return f.nest === 'absent' ? 'only-leyyo' : 'both';
};
export const countOf = (features: readonly MapFeature[], side: MapSide): number =>
  features.filter((f) => sideOf(f) === side).length;

/** The place of a feature on the page of its area; a row has no name, so its number is used. */
export const anchorOf = (index: number): string => `f${index + 1}`;
export const hrefOf = (area: MapArea): string => `/m-${area.slug}/`;
/** What the search looks in, lower case. */
export const searchOf = (area: MapArea, f: MapFeature): string =>
  [area.area, f.group, f.feature, f.leyyoNote ?? '', f.nestNote ?? ''].join(' ').toLowerCase();
