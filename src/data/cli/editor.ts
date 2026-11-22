import type { CliCommand } from './types.ts';

export const COMMAND: CliCommand = {
  name: 'editor',
  title: 'leyyo editor',
  category: 'health',
  order: 165,
  summary:
    'Writes the editor files: VS Code tasks, IntelliJ run configurations and the mappings of the JSON schemas.',
  usage: ['leyyo editor [--idea] [--vscode]'],
  details: [
    'VS Code tasks (`.vscode/tasks.json`) and IntelliJ run configurations (`.idea/runConfigurations/leyyo_*.xml`) for the commands a developer runs every day: `leyyo commit` (asking for the message), `bump`, `publish`, and `leyyo-all show`, `pull`, `check`, `publish`. With `@leyyo/cli-schemas` installed it also maps the JSON schemas of the texts, the settings (with the project’s own `@Settings` classes) and `cluster.yaml`, so the editor completes and checks those files.',
    'It merges into the existing files by label, input id, schema name and `leyyo_*.xml`: your own entries stay, and a second run writes nothing. Without a flag it writes both editors’ files.',
  ],
  options: [
    { name: '--vscode', does: 'only the VS Code files' },
    { name: '--idea', does: 'only the IntelliJ files' },
  ],
  examples: [
    {
      id: 'cli-editor',
      title: 'Tasks for VS Code',
      intro:
        'Without `@leyyo/cli-schemas` in the project there are no schema mappings, and it says so.',
      commands: ['leyyo editor --vscode'],
      files: ['.vscode/tasks.json'],
      maxLines: 50,
      cleanup: ['rm -rf .vscode'],
    },
  ],
  related: ['doctor', 'commit'],
  see: [{ href: '/editor/', label: 'Editor support' }],
};
