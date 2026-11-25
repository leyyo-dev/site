/** The Markdown twin of an object's page (`/o-<fqn>.md`, site-31). */
import type { APIRoute, GetStaticPaths } from 'astro';
import { referenceTool, type RefObject } from '../data/reference';

export const getStaticPaths: GetStaticPaths = () =>
  referenceTool.objects.map((object) => ({ params: { fqn: object.fqn }, props: { object } }));

export const GET: APIRoute = ({ props }) =>
  new Response(referenceTool.objectMarkdown((props as { object: RefObject }).object), {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
  });
