/**
 * Every command page of the CLI section (`/cli/`), by category. A new page is a file in this
 * folder exporting `COMMAND` and a line here; `commands/cli-examples.cjs` fails when a file is
 * missing from this list.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */
import type { CliCategory, CliCommand } from './types.ts';
import { COMMAND as caches } from './caches.ts';
import { COMMAND as eslint } from './eslint.ts';
import { COMMAND as dev } from './dev.ts';
import { COMMAND as migrate } from './migrate.ts';
import { COMMAND as run } from './run.ts';
import { COMMAND as seed } from './seed.ts';
import { COMMAND as start } from './start.ts';
import { COMMAND as all } from './all.ts';
import { COMMAND as allPublish } from './all-publish.ts';
import { COMMAND as doctor } from './doctor.ts';
import { COMMAND as explain } from './explain.ts';
import { COMMAND as editor } from './editor.ts';
import { COMMAND as list } from './list.ts';
import { COMMAND as packageCommands } from './package-commands.ts';
import { COMMAND as texts } from './texts.ts';
import { COMMAND as assets } from './assets.ts';
import { COMMAND as banner } from './banner.ts';
import { COMMAND as bump } from './bump.ts';
import { COMMAND as cleanCheck } from './clean-check.ts';
import { COMMAND as clearDist } from './clear-dist.ts';
import { COMMAND as commit } from './commit.ts';
import { COMMAND as guard } from './guard.ts';
import { COMMAND as minify } from './minify.ts';
import { COMMAND as publish } from './publish.ts';
import { COMMAND as reset } from './reset.ts';
import { COMMAND as add } from './add.ts';
import { COMMAND as codemod } from './codemod.ts';
import { COMMAND as convert } from './convert.ts';
import { COMMAND as fill } from './fill.ts';
import { COMMAND as gen } from './gen.ts';
import { COMMAND as info } from './info.ts';
import { COMMAND as leyyoBuild } from './leyyo-build.ts';
import { COMMAND as proto } from './proto.ts';
import { COMMAND as update } from './update.ts';
import { COMMAND as generate } from './generate.ts';
import { COMMAND as newProject } from './new.ts';
import { COMMAND as stage } from './stage.ts';
import { COMMAND as status } from './status.ts';
import { COMMAND as version } from './version.ts';

/** The command pages, sorted by title. */
export const CLI_COMMANDS: readonly CliCommand[] = [
  add,
  all,
  allPublish,
  assets,
  banner,
  bump,
  caches,
  cleanCheck,
  clearDist,
  codemod,
  commit,
  convert,
  dev,
  doctor,
  editor,
  eslint,
  explain,
  fill,
  gen,
  generate,
  guard,
  info,
  leyyoBuild,
  list,
  migrate,
  minify,
  newProject,
  packageCommands,
  proto,
  publish,
  reset,
  run,
  seed,
  stage,
  start,
  status,
  texts,
  update,
  version,
].sort((a, b) => a.title.localeCompare(b.title));

/** The categories of the sidebar and of the overview, in their order. */
export const CLI_CATEGORIES: readonly { id: CliCategory; label: string; about: string }[] = [
  {
    id: 'project',
    label: 'The project',
    about: 'where the project stands and the message of its next commit',
  },
  {
    id: 'code',
    label: 'Writing code',
    about: 'new monorepos, new files of every kind, and code rewritten for you',
  },
  {
    id: 'dependencies',
    label: 'Dependencies',
    about: 'adding packages and keeping the @leyyo ranges current',
  },
  {
    id: 'release',
    label: 'Versions and releases',
    about: 'versions raised per package, commits, the pre-commit guard and publishing',
  },
  {
    id: 'build',
    label: 'Build and clean',
    about: 'assets, banners, minified builds, and what the tools leave behind',
  },
  {
    id: 'run',
    label: 'Running an application',
    about: 'the service with its servers, its tasks, its migrations and seeds',
  },
  {
    id: 'read',
    label: 'Reading the code',
    about:
      'listings, routes, config keys and texts read from the sources, and the commands packages bring',
  },
  {
    id: 'health',
    label: 'Project health',
    about: 'the rules checked and fixed, and the files of the editor',
  },
  {
    id: 'all',
    label: 'Every project',
    about: 'leyyo-all: one command over the whole cluster, in the order of the graph',
  },
];

/** The address of a command page. */
export const cliHref = (name: string): string => `/cli-${name}/`;
