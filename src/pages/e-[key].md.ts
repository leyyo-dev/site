/**
 * The Markdown twin of a key's page (`/e-<key>.md`), for an agent or a terminal: the same parts
 * as `/e-<key>/`, plain.
 */
import type { APIRoute, GetStaticPaths } from 'astro';
import { errorKeyTool, type ErrorKey, type KeyRemoval } from '../data/error-keys';

export const getStaticPaths: GetStaticPaths = () => [
  ...errorKeyTool.keys.map((entry) => ({ params: { key: entry.key }, props: { entry } })),
  ...errorKeyTool.removedKeys.map(({ entry, removal }) => ({
    params: { key: entry.key },
    props: { entry, removal },
  })),
];

export const GET: APIRoute = ({ props }) => {
  const { entry, removal } = props as { entry: ErrorKey; removal?: KeyRemoval };
  return new Response(errorKeyTool.markdownOf(entry, removal), {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
  });
};
