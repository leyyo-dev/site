/** The Markdown twin of a namespace's page (`/n-<namespace>.md`, site-31). */
import type { APIRoute, GetStaticPaths } from 'astro';
import { referenceTool, type RefNamespace } from '../data/reference';

export const getStaticPaths: GetStaticPaths = () =>
  referenceTool.namespaces.map((ns) => ({ params: { ns: ns.name }, props: { ns } }));

export const GET: APIRoute = ({ props }) =>
  new Response(referenceTool.namespaceMarkdown((props as { ns: RefNamespace }).ns), {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
  });
