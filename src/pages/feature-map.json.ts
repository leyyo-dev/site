/**
 * The rows of the feature map for the search of `/feature-map/` (`FeatureMapFilter.astro`), loaded
 * when a reader first searches: `[area, address, feature, leyyo, nest, side, note of leyyo, note of
 * nest, group]`.
 */
import type { APIRoute } from 'astro';
import { anchorOf, hrefOf, MAP_AREAS, sideOf } from '../data/feature-map';

export const GET: APIRoute = () =>
  new Response(
    JSON.stringify(
      MAP_AREAS.flatMap((a) =>
        a.features.map((f, index) => [
          a.area,
          `${hrefOf(a)}#${anchorOf(index)}`,
          f.feature,
          f.leyyo,
          f.nest,
          sideOf(f),
          f.leyyoNote ?? '',
          f.nestNote ?? '',
          f.group,
        ]),
      ),
    ),
    { headers: { 'Content-Type': 'application/json' } },
  );
