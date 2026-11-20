/**
 * The lines of the platform the docs are written for (common-mono `docs/site-home.md`, "Versions
 * of the docs"). A line is the major of `@leyyo/core`: every leyyo package depends on it, so its
 * major marks what fits together. Pages and cards say the lines they hold with `minVer` and
 * `maxVer`, both inclusive, both optional.
 */

/** Where a line stands: `next` is being written, `current` is the default, `old` is kept. */
export type LineStatus = 'next' | 'current' | 'old';

/** One line of the platform. */
export interface Line {
  /** The major of `@leyyo/core`, as text: `'2'`. */
  readonly id: string;
  /** The name shown in the switch: `leyyo 2`. */
  readonly label: string;
  readonly status: LineStatus;
  /** The package ranges of the line, shown on its start page. */
  readonly packages: Readonly<Record<string, string>>;
}

/** A range of lines; both ends inclusive and optional. */
export interface LineRange {
  readonly minVer?: string | undefined;
  readonly maxVer?: string | undefined;
}

/** Reads the lines and the ranges of pages and cards. */
export interface LineTool {
  /** Every line, oldest first. */
  readonly lines: readonly Line[];
  /** The `current` line: the routes without a line show it. */
  readonly current: Line;
  /** Whether `range` holds the line `id`. */
  holds(range: LineRange, id: string): boolean;
  /** Whether `id` is a known line; ranges name only known lines. */
  isLine(id: string): boolean;
}

const LINES: readonly Line[] = [
  { id: '2', label: 'leyyo 2', status: 'current', packages: { '@leyyo/core': '^2.0.0' } },
];

class LineToolImpl implements LineTool {
  readonly lines = LINES;

  get current(): Line {
    const line = LINES.find((l) => l.status === 'current');
    // The list above always has a current line; the build stops here if it lost it.
    if (!line) throw new TypeError('versions.ts: no line has the status "current"');
    return line;
  }

  holds(range: LineRange, id: string): boolean {
    const value = Number(id);
    if (range.minVer !== undefined && value < Number(range.minVer)) return false;
    if (range.maxVer !== undefined && value > Number(range.maxVer)) return false;
    return true;
  }

  isLine(id: string): boolean {
    return LINES.some((l) => l.id === id);
  }
}

export const lineTool: LineTool = new LineToolImpl();
