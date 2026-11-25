/** The Markdown twin of an environment key's page (`/c-<ENV_KEY>.md`, site-31). */
import type { APIRoute, GetStaticPaths } from 'astro';
import { referenceTool, type RefEnvKey } from '../data/reference';

export const getStaticPaths: GetStaticPaths = () =>
  referenceTool.envKeys.map((env) => ({ params: { key: env.key }, props: { env } }));

export const GET: APIRoute = ({ props }) =>
  new Response(referenceTool.envMarkdown((props as { env: RefEnvKey }).env), {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
  });
