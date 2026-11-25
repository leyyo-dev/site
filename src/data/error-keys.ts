/**
 * The keys of every developer error and warning (`commands/error-keys.cjs`,
 * `src/data/error-keys.generated.json`), for the pages at `/e-<key>/`, their Markdown twins at
 * `/e-<key>.md` and the list of every key. The address is the one the errors print (common-229).
 */
import generated from './error-keys.generated.json';

/** A test whose body names the key. */
export interface ErrorKeyTest {
  readonly id: string;
  readonly name: string;
  readonly package: string;
  readonly repo: string;
  readonly file: string;
  readonly line: number;
}

/** A place in the sources that raises the key. */
export interface ErrorKeySite {
  readonly repo: string;
  readonly file: string;
  readonly line: number;
  readonly message: string | null;
}

/** A `d` line of a use case that names one of the key's tests. */
export interface ErrorKeyMistake {
  readonly repo: string;
  readonly title: string;
  readonly id: string | null;
  readonly text: string | null;
}

/** One key, as the sources and the tests show it. */
export interface ErrorKey {
  readonly key: string;
  readonly kind: 'error' | 'warning';
  readonly message: string | null;
  readonly hint: string | null;
  readonly fix: string | null;
  readonly packages: readonly string[];
  readonly sites: readonly ErrorKeySite[];
  readonly tests: readonly ErrorKeyTest[];
  readonly example: string | null;
  readonly mistakes: readonly ErrorKeyMistake[];
}

/** A part of a message: plain text, code in backticks, or a value filled in when it is raised. */
export interface MessagePart {
  readonly text: string;
  readonly kind: 'text' | 'code' | 'value';
}

/** Reads the keys and writes what their pages show. */
export interface ErrorKeyTool {
  /** Every key, sorted. */
  readonly keys: readonly ErrorKey[];
  /** The address of a key's page: `/e-leyyo.core.handler.untyped-output/`. */
  hrefOf(key: string): string;
  /** The keys whose tests include the test `id`. */
  keysOfTest(id: string): readonly string[];
  /** The source of a test or a place on GitHub. */
  sourceOf(at: { readonly repo: string; readonly file: string; readonly line: number }): string;
  /** The parts of a message, hint or fix: backticks as code, `{name}` as a value. */
  partsOf(text: string): readonly MessagePart[];
  /**
   * What a row or a description says of a key: its message, else the first sentence of its hint
   * or its fix, else the name of its first test; a key whose message is built where it is raised
   * says so, so no row is empty.
   */
  summaryOf(entry: ErrorKey): string;
  /** The area of a key, its second word: `core` for `leyyo.core.handler.untyped-output`. */
  areaOf(key: string): string;
  /**
   * Whether search engines index the page of a key (site-29): only a full page, with a message, a
   * hint and a test, as people search an error as it is printed; the others are mechanical and
   * get `noindex, follow` and no place in the sitemap.
   */
  isIndexed(entry: ErrorKey): boolean;
  /** The addresses of the pages that are not indexed (`/e-<key>/`), for the sitemap. */
  readonly unindexedHrefs: ReadonlySet<string>;
  /** The page of a key as Markdown, for its twin. */
  markdownOf(entry: ErrorKey): string;
}

class ErrorKeyToolImpl implements ErrorKeyTool {
  readonly keys = generated.keys as readonly ErrorKey[];
  private readonly _byTest = new Map<string, string[]>();
  private _unindexed: ReadonlySet<string> | undefined;

  constructor() {
    for (const k of this.keys) {
      for (const t of k.tests) {
        const list = this._byTest.get(t.id) ?? [];
        list.push(k.key);
        this._byTest.set(t.id, list);
      }
    }
  }

  hrefOf(key: string): string {
    return `/e-${key}/`;
  }

  isIndexed(entry: ErrorKey): boolean {
    return entry.message !== null && entry.hint !== null && entry.tests.length > 0;
  }

  get unindexedHrefs(): ReadonlySet<string> {
    this._unindexed ??= new Set(
      this.keys.filter((k) => !this.isIndexed(k)).map((k) => this.hrefOf(k.key)),
    );
    return this._unindexed;
  }

  keysOfTest(id: string): readonly string[] {
    return this._byTest.get(id) ?? [];
  }

  sourceOf(at: { readonly repo: string; readonly file: string; readonly line: number }): string {
    return `https://github.com/leyyo-dev/${at.repo}/blob/main/${at.file}#L${at.line}`;
  }

  partsOf(text: string): readonly MessagePart[] {
    const parts: MessagePart[] = [];
    text.split('`').forEach((piece, index) => {
      if (index % 2 === 1) {
        parts.push({ text: piece, kind: 'code' });
        return;
      }
      for (const [i, bit] of piece.split(/(\{[^{}]+\})/).entries()) {
        if (bit !== '')
          parts.push({
            text: i % 2 === 1 ? bit.slice(1, -1) : bit,
            kind: i % 2 === 1 ? 'value' : 'text',
          });
      }
    });
    return parts;
  }

  summaryOf(entry: ErrorKey): string {
    if (entry.message !== null) return entry.message;
    const first = (text: string): string => /^[\s\S]*?[.!?](?=\s|$)/.exec(text)?.[0] ?? text;
    if (entry.hint !== null) return first(entry.hint);
    if (entry.fix !== null) return first(entry.fix);
    const test = entry.tests[0];
    if (test !== undefined) return `Shown by the test: ${test.name}.`;
    return 'The message is built where the key is raised; see the place below.';
  }

  areaOf(key: string): string {
    return key.split('.')[1] ?? key;
  }

  markdownOf(entry: ErrorKey): string {
    const md = (text: string): string =>
      this.partsOf(text)
        .map((p) =>
          p.kind === 'text' ? p.text : p.kind === 'code' ? `\`${p.text}\`` : `\`<${p.text}>\``,
        )
        .join('');
    const out: string[] = [
      `# ${entry.key}`,
      '',
      `A developer ${entry.kind} of ${entry.packages.join(', ') || 'leyyo'}: a mistake in the code or its setup${entry.kind === 'error' ? ', found when the application starts or the code runs; retrying never helps' : ' that still works; it is logged once at warn'}.`,
      '',
    ];
    out.push('## What happened', '', md(entry.message ?? this.summaryOf(entry)), '');
    if (entry.hint !== null) out.push('## Why', '', md(entry.hint), '');
    if (entry.fix !== null) out.push('## How to fix it', '', md(entry.fix), '');
    if (entry.example !== null) {
      const first = entry.tests[0];
      out.push(
        '## Example',
        '',
        `The test ${first?.id ?? ''} of ${first?.package ?? ''}:`,
        '',
        '```ts',
        entry.example,
        '```',
        '',
      );
    }
    if (entry.tests.length > 0) {
      out.push('## Tests that show it', '');
      for (const t of entry.tests)
        out.push(`- ${t.id} ${t.name} (${t.package}, ${this.sourceOf(t)})`);
      out.push('');
    }
    if (entry.mistakes.length > 0) {
      out.push('## Mistakes not to make', '');
      for (const m of entry.mistakes)
        out.push(`- ${m.id ?? ''} ${m.title}${m.text === null ? '' : `: ${m.text}`}`);
      out.push('');
    }
    out.push('## Raised at', '');
    for (const s of entry.sites)
      out.push(`- ${this.sourceOf(s)}${s.message === null ? '' : `: ${md(s.message)}`}`);
    out.push('', `Page: https://leyyo.dev${this.hrefOf(entry.key)}`, '');
    return out.join('\n');
  }
}

export const errorKeyTool: ErrorKeyTool = new ErrorKeyToolImpl();
