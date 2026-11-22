/**
 * The shape of a command page of the CLI section (`/cli-<name>/`): one file per command
 * in this folder, `src/data/cli/<name>.ts`, exporting `COMMAND`. The examples are run by
 * `npm run cli:generate` (`commands/cli-examples.cjs`) in a fresh monorepo made with `leyyo new`,
 * and their outputs go into `src/data/cli.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

/** A flag or an argument of a command. */
export interface CliOption {
  /** As it is written: `--dry-run`, `-w <workspace>`, `<kind>`. */
  readonly name: string;
  /** What it does; `code` in backticks. */
  readonly does: string;
}

/** A table of a command page; cells may hold `code` in backticks. */
export interface CliTable {
  /** The heading's id on the page. */
  readonly id: string;
  readonly title: string;
  /** A sentence above the table. */
  readonly intro?: string;
  readonly head: readonly string[];
  readonly rows: readonly (readonly string[])[];
}

/** An example: commands typed in a terminal, run as they are, with their output. */
export interface CliExample {
  /** Unique across every command page. */
  readonly id: string;
  readonly title: string;
  /** One or two sentences above the boxes; `code` in backticks. */
  readonly intro: string;
  /**
   * The folder the commands run in, relative to the work folder that holds `cluster.yaml`;
   * `velo-mono` (the monorepo `leyyo new velo` made) when missing.
   */
  readonly cwd?: string;
  /** Run before the commands and not shown: a change to a file, a state to start from. */
  readonly prepare?: readonly string[];
  /** Run after the commands and not shown: what the example leaves that later pages must not see. */
  readonly cleanup?: readonly string[];
  /** The commands shown and run, one after the other; each gets its own output box. */
  readonly commands: readonly string[];
  /** Files shown after the commands ran, relative to `cwd`: what a command wrote. */
  readonly files?: readonly string[];
  /** Keep at most this many lines of each output; the rest is cut with a note. */
  readonly maxLines?: number;
  /** Whether a command may end with a non-zero exit code (an example of a refusal). */
  readonly mayFail?: boolean;
}

/** The categories of the section, in the order of the sidebar. */
export type CliCategory =
  'project' | 'code' | 'dependencies' | 'release' | 'build' | 'run' | 'read' | 'health' | 'all';

/** A command page. */
export interface CliCommand {
  /** The page's address: `/cli-<name>/`. */
  readonly name: string;
  /** The title of the page: `leyyo generate`. */
  readonly title: string;
  readonly category: CliCategory;
  /**
   * The position of its examples in the run of every page (they share one monorepo, so a
   * command that needs files another one writes runs after it); the sidebar sorts by title.
   */
  readonly order: number;
  /** One sentence for the index and the page's description. */
  readonly summary: string;
  /** How it is written: `leyyo generate <kind> <Name> [--dry-run] [-w <workspace>]`. */
  readonly usage: readonly string[];
  /** What it does, in paragraphs; `code` in backticks. */
  readonly details: readonly string[];
  readonly options: readonly CliOption[];
  /** More tables after the options: the kinds of `generate`, the checks of `doctor`, ... */
  readonly tables?: readonly CliTable[];
  readonly examples: readonly CliExample[];
  /** The developer errors it throws, by key. */
  readonly errors?: readonly { readonly key: string; readonly when: string }[];
  /** Other command pages by name. */
  readonly related?: readonly string[];
  /** Pages of the site that go deeper: `{ href: '/migrate/', label: 'Migrations and seeds' }`. */
  readonly see?: readonly { readonly href: string; readonly label: string }[];
  /** The NestJS CLI's counterpart, if any. */
  readonly nest?: string;
}
