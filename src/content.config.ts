import { docsLoader } from '@astrojs/starlight/loaders';
import { docsSchema } from '@astrojs/starlight/schema';
import { defineCollection } from 'astro:content';
import { z } from 'astro/zod';
import { lineTool } from './data/versions';

/** A line of the platform named in a page's frontmatter; only lines of `versions.ts`. */
const line = z
  .string()
  .refine((id) => lineTool.isLine(id), { message: 'not a line of src/data/versions.ts' });

export const collections = {
  docs: defineCollection({
    loader: docsLoader(),
    schema: docsSchema({
      // The lines a page holds, both inclusive, both optional (common-mono docs/site-home.md,
      // "Versions of the docs").
      extend: z
        .object({ minVer: line.optional(), maxVer: line.optional() })
        .refine((p) => !p.minVer || !p.maxVer || Number(p.minVer) <= Number(p.maxVer), {
          message: 'minVer is above maxVer',
        }),
    }),
  }),
};
