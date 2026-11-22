/**
 * The Markdown twin of a key's page (`/e-<key>.md`), for an agent or a terminal: the same parts
 * as `/e-<key>/`, plain.
 */
import type { APIRoute, GetStaticPaths } from 'astro';
import { errorKeyTool, type ErrorKey } from '../data/error-keys';

export const getStaticPaths: GetStaticPaths = () =>
  errorKeyTool.keys.map((entry) => ({ params: { key: entry.key }, props: { entry } }));

export const GET: APIRoute = ({ props }) =>
  new Response(errorKeyTool.markdownOf((props as { entry: ErrorKey }).entry), {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
  });
