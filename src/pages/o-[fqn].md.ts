/** The Markdown twin of an object's page (`/o-<fqn>.md`, site-31). */
import type { APIRoute, GetStaticPaths } from 'astro';
import { referenceTool, type RefObject, type Removal } from '../data/reference';

export const getStaticPaths: GetStaticPaths = () => [
  ...referenceTool.objects.map((object) => ({ params: { fqn: object.fqn }, props: { object } })),
  ...referenceTool.removedObjects.map(({ object, removal }) => ({
    params: { fqn: object.fqn },
    props: { object, removal },
  })),
];

export const GET: APIRoute = ({ props }) => {
  const { object, removal } = props as { object: RefObject; removal?: Removal };
  return new Response(referenceTool.objectMarkdown(object, removal), {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
  });
};
