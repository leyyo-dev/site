/** The Markdown twin of an environment key's page (`/c-<ENV_KEY>.md`, site-31). */
import type { APIRoute, GetStaticPaths } from 'astro';
import { referenceTool, type RefEnvKey, type Removal } from '../data/reference';

export const getStaticPaths: GetStaticPaths = () => [
  ...referenceTool.envKeys.map((env) => ({ params: { key: env.key }, props: { env } })),
  ...referenceTool.removedEnvKeys.map(({ env, removal }) => ({
    params: { key: env.key },
    props: { env, removal },
  })),
];

export const GET: APIRoute = ({ props }) => {
  const { env, removal } = props as { env: RefEnvKey; removal?: Removal };
  return new Response(referenceTool.envMarkdown(env, removal), {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
  });
};
