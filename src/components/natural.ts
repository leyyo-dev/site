/**
 * The natural display of a run example: what a page shows when it is drawn with `natural`
 * (`PartedSections`, `ExampleSection`). The run source records each value with
 * `out('label', expr);` (`commands/examples.cjs`); the page shows that statement as
 * `console.log(expr);`, followed by `// → <value>` when the value it recorded fits on the line, so
 * the code reads as an application's code. A value that does not fit stays in the output box under
 * the code, with its label. Anything the display cannot place for sure (an `out` in a loop, an
 * `out` followed by more code on its line) keeps its output box, so nothing is ever lost.
 *
 * Lines a reader needs not see (the wiring of a test kit, a class standing in for a library's) are
 * left out of the display: a line ending with the comment `// hide`, and every line from a line
 * `// hide-start` to a line `// hide-end`. They still run.
 *
 * A recorded value keeps what JSON loses (`commands/examples.cjs`): `undefined` is written as
 * `undefined`, a `Date` as `new Date("2026-03-01T09:00:00.000Z")`. The natural display shows them
 * as Node prints them (`undefined`, `2026-03-01T09:00:00.000Z`); `plain` turns a recorded value
 * back into JSON for the output box, with a `Date` as its ISO string, as before.
 */

/** An output of the generated file: its label and its value as JSON. */
export interface ExampleOutput {
  readonly label: string;
  readonly code: string;
}

/** An example as the page shows it: its code and the outputs left for the box. */
export interface NaturalExample {
  readonly code: string;
  readonly outputs: readonly ExampleOutput[];
}

/** Turns the `out(...)` statements of a run example into the code an application writes. */
export interface ExampleDisplay {
  /** The code and the outputs of a run example as the page shows them. */
  of(code: string, outputs: readonly ExampleOutput[]): NaturalExample;
  /** A recorded value for an output box: a `Date` as its ISO string, `undefined` as it is. */
  plain(recorded: string): string;
}

/** An `out('label', expr);` statement of the run source. */
interface OutCall {
  readonly start: number;
  readonly end: number;
  readonly label: string;
  readonly expr: string;
  /** Whether nothing but blanks follows the statement on its line. */
  readonly isLineEnd: boolean;
}

/** The longest value written after `// →`; a longer one stays in the output box. */
const MAX_INLINE = 56;
const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;
/** A string, `undefined` or `new Date("…")` of a recorded value. */
const RECORDED_TOKEN = /"(?:[^"\\]|\\.)*"|\bundefined\b|new Date\("([^"]*)"\)/g;
/** What stands for `undefined` and a `Date` while a recorded value is read with `JSON.parse`. */
const UNDEFINED_MARK = '\u0000undefined';
const DATE_MARK = '\u0000date:';
const HIDE_MARK = 'hide';
const HIDE_START = 'hide-start';
const HIDE_END = 'hide-end';

class ExampleDisplayImpl implements ExampleDisplay {
  of(source: string, recorded: readonly ExampleOutput[]): NaturalExample {
    const code = this._visible(source);
    const calls = this._calls(code);
    const plainOf = (list: readonly ExampleOutput[]): ExampleOutput[] =>
      list.map((o) => ({ label: o.label, code: this.plain(o.code) }));
    if (calls === undefined || calls.length === 0) return { code, outputs: plainOf(recorded) };
    // An output belongs to a call only when each label has as many calls as outputs.
    const callsOf = new Map<string, number>();
    for (const c of calls) callsOf.set(c.label, (callsOf.get(c.label) ?? 0) + 1);
    const outputsOf = new Map<string, ExampleOutput[]>();
    for (const o of recorded) outputsOf.set(o.label, [...(outputsOf.get(o.label) ?? []), o]);
    const inlined = new Set<ExampleOutput>();
    let shown = '';
    let at = 0;
    for (const c of calls) {
      const own = outputsOf.get(c.label) ?? [];
      const output = own.length === callsOf.get(c.label) ? own.shift() : undefined;
      const value = output === undefined || !c.isLineEnd ? undefined : this._short(output);
      if (output !== undefined && value !== undefined) inlined.add(output);
      shown += code.slice(at, c.start) + `console.log(${c.expr});`;
      if (value !== undefined) shown += ` // → ${value}`;
      at = c.end;
    }
    shown += code.slice(at);
    return { code: shown, outputs: plainOf(recorded.filter((o) => !inlined.has(o))) };
  }

  plain(recorded: string): string {
    return recorded.replace(RECORDED_TOKEN, (token, iso?: string) =>
      iso === undefined ? token : JSON.stringify(iso),
    );
  }

  /** The code without its hidden lines (`// hide`, `// hide-start` … `// hide-end`). */
  private _visible(code: string): string {
    const marks = this._hideMarks(code);
    if (marks.size === 0) return code;
    const lines = code.split('\n');
    const shown: string[] = [];
    let isHiding = false;
    let hasHidden = false;
    lines.forEach((line, index) => {
      const mark = marks.get(index);
      if (mark === HIDE_START) {
        if (isHiding) throw new TypeError(`hide-start inside hide-start, line ${index + 1}`);
        isHiding = true;
      } else if (mark === HIDE_END) {
        if (!isHiding) throw new TypeError(`hide-end without hide-start, line ${index + 1}`);
        isHiding = false;
      } else if (!isHiding && mark === undefined) {
        // A blank line next to hidden ones is dropped when the line before is blank too.
        const isBlank = line.trim() === '';
        const last = shown[shown.length - 1];
        if (!(isBlank && hasHidden && (last === undefined || last.trim() === ''))) shown.push(line);
        if (!isBlank) hasHidden = false;
        return;
      }
      hasHidden = true;
    });
    if (isHiding) throw new TypeError('hide-start without hide-end');
    while (shown.length > 0 && shown[shown.length - 1]?.trim() === '') shown.pop();
    return shown.join('\n');
  }

  /**
   * The lines (0-based) that carry a hide comment, with its kind. `hide-start` and `hide-end`
   * stand alone on their line; `hide` ends a line of code (or stands alone, hiding only itself).
   */
  private _hideMarks(code: string): Map<number, string> {
    const marks = new Map<number, string>();
    let index = 0;
    while (index < code.length) {
      const skipped = this._skip(code, index);
      if (skipped === index) {
        index++;
        continue;
      }
      if (code.startsWith('//', index)) {
        const text = code.slice(index + 2, skipped).trim();
        const line = code.slice(0, index).split('\n').length - 1;
        const lineStart = code.lastIndexOf('\n', index - 1) + 1;
        const isAlone = code.slice(lineStart, index).trim() === '';
        if (text === HIDE_MARK) marks.set(line, HIDE_MARK);
        if ((text === HIDE_START || text === HIDE_END) && isAlone) marks.set(line, text);
      }
      index = skipped;
    }
    return marks;
  }

  /** The `out` statements of the code, `undefined` when one of them cannot be read for sure. */
  private _calls(code: string): OutCall[] | undefined {
    const calls: OutCall[] = [];
    let index = 0;
    while (index < code.length) {
      const skipped = this._skip(code, index);
      if (skipped !== index) {
        index = skipped;
        continue;
      }
      if (code.startsWith('out(', index) && this._isStatementStart(code, index)) {
        const call = this._call(code, index);
        if (call === undefined) return undefined;
        calls.push(call);
        index = call.end;
        continue;
      }
      index++;
    }
    return calls;
  }

  /** Whether `out(` at `index` starts a statement: only blanks, `{`, `}` or `;` before it. */
  private _isStatementStart(code: string, index: number): boolean {
    let before = index - 1;
    while (before >= 0 && (code[before] === ' ' || code[before] === '\t')) before--;
    return before < 0 || '\n{};'.includes(code[before] ?? '');
  }

  /** The `out` statement at `index`: its label, its expression and where it ends. */
  private _call(code: string, index: number): OutCall | undefined {
    let at = index + 'out('.length;
    const quote = code[at];
    if (quote !== "'" && quote !== '"') return undefined;
    const labelEnd = code.indexOf(quote, at + 1);
    if (labelEnd < 0) return undefined;
    const label = code.slice(at + 1, labelEnd);
    at = labelEnd + 1;
    while (code[at] === ' ') at++;
    if (code[at] !== ',') return undefined;
    const exprStart = at + 1;
    let depth = 0;
    while (at < code.length) {
      const skipped = this._skip(code, at);
      if (skipped !== at) {
        at = skipped;
        continue;
      }
      const char = code[at];
      if (char === '(' || char === '[' || char === '{') depth++;
      if (char === ')' || char === ']' || char === '}') {
        if (depth === 0) break;
        depth--;
      }
      at++;
    }
    if (code[at] !== ')') return undefined;
    const expr = code.slice(exprStart, at).trim().replace(/,$/, '').trim();
    let end = at + 1;
    if (code[end] === ';') end++;
    const lineEnd = code.indexOf('\n', end);
    const rest = code.slice(end, lineEnd < 0 ? code.length : lineEnd);
    return { start: index, end, label, expr, isLineEnd: rest.trim() === '' };
  }

  /** The index after a string, a template literal or a comment at `index`; `index` otherwise. */
  private _skip(code: string, index: number): number {
    const char = code[index];
    if (char === '/' && code[index + 1] === '/') {
      const end = code.indexOf('\n', index);
      return end < 0 ? code.length : end;
    }
    if (char === '/' && code[index + 1] === '*') {
      const end = code.indexOf('*/', index + 2);
      return end < 0 ? code.length : end + 2;
    }
    if (char !== "'" && char !== '"' && char !== '`') return index;
    let at = index + 1;
    while (at < code.length && code[at] !== char) {
      if (code[at] === '\\') at++;
      else if (char === '`' && code[at] === '$' && code[at + 1] === '{') {
        // A placeholder: up to its closing brace, past the strings inside it.
        let depth = 0;
        at += 2;
        while (at < code.length && !(code[at] === '}' && depth === 0)) {
          const skipped = this._skip(code, at);
          if (skipped !== at) {
            at = skipped;
            continue;
          }
          if (code[at] === '{') depth++;
          if (code[at] === '}') depth--;
          at++;
        }
      }
      at++;
    }
    return at + 1;
  }

  /** A recorded value as a short JavaScript literal, `undefined` when it does not fit a line. */
  private _short(output: ExampleOutput): string | undefined {
    const recorded = output.code;
    let value: unknown;
    try {
      value = JSON.parse(
        recorded.replace(RECORDED_TOKEN, (token, iso?: string) => {
          if (iso !== undefined) return JSON.stringify(DATE_MARK + iso);
          return token === 'undefined' ? JSON.stringify(UNDEFINED_MARK) : token;
        }),
      );
    } catch {
      return undefined;
    }
    const text = this._literal(value);
    return text.length <= MAX_INLINE ? text : undefined;
  }

  /** A recorded value as a JavaScript literal, as Node prints it: `{ name: 'Emma' }`. */
  private _literal(value: unknown): string {
    if (value === UNDEFINED_MARK) return 'undefined';
    if (typeof value === 'string' && value.startsWith(DATE_MARK))
      return value.slice(DATE_MARK.length);
    if (typeof value === 'string') return `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
    if (Array.isArray(value)) return `[${value.map((v) => this._literal(v)).join(', ')}]`;
    if (value !== null && typeof value === 'object') {
      const entries = Object.entries(value).map(
        ([key, v]) => `${IDENTIFIER.test(key) ? key : this._literal(key)}: ${this._literal(v)}`,
      );
      return entries.length === 0 ? '{}' : `{ ${entries.join(', ')} }`;
    }
    return String(value);
  }
}

export const exampleDisplay: ExampleDisplay = new ExampleDisplayImpl();
