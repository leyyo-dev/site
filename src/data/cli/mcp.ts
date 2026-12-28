import type { CliCommand } from './types.ts';

export const COMMAND: CliCommand = {
  name: 'mcp',
  title: 'leyyo mcp',
  category: 'read',
  order: 158,
  summary: 'Serves the project to a coding agent as an MCP server on stdio.',
  usage: ['leyyo mcp', 'claude mcp add leyyo -- npx --no-install leyyo mcp'],
  details: [
    'A coding agent that guesses from the sources writes the framework it knows best. `leyyo mcp` lets it ask the project instead: the docs of the leyyo versions installed here (and of no other version), `list`, the manifest, `search`, `doctor` and `generate` as tools, over the Model Context Protocol on stdio.',
    'The tool `leyyo_catalog` answers what the published packages define (drivers, validators, pipes, literals, errors, config sections), so an agent finds the validator that exists before it writes one.',
    'Write `npx --no-install leyyo mcp` in the agent’s setup: without the flag npx downloads and runs whatever package is named `leyyo` on npm when the project’s copy is missing.',
  ],
  options: [],
  examples: [],
  related: ['explain', 'search', 'list', 'doctor'],
  see: [
    {
      href: '/getting-started/#agents',
      label: 'With a coding agent',
    },
  ],
};
