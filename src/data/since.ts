/**
 * The version an object first appeared in (site-28): the `since` maps of the packages' manifests
 * (`dist/leyyo.manifest.json`, from the committed `leyyo.since.json` of `@leyyo/build`), gathered
 * into `src/data/since.generated.json` by `npm run since:generate`. Only what came after the
 * baseline is kept and marked ("since 2.1"); the baseline itself is never printed.
 */
import generated from './since.generated.json';

/** What the site knows of when the objects appeared. */
export interface SinceTool {
  /** The version the baseline stands for, `2.0.0`. */
  readonly baseline: string;
  /** The version of an FQN (`a.b.C`, `a.b.C.member`, `a.b.C#value`); `undefined` at the baseline. */
  find(fqn: string): string | undefined;
  /** The mark of an FQN, `since 2.1`; `undefined` at the baseline. */
  markOf(fqn: string): string | undefined;
  /** The mark of a member of a class. */
  memberMarkOf(owner: string, member: string): string | undefined;
  /** The values of a literal or an enum that came after the baseline, with their marks. */
  valuesOf(owner: string, values: readonly string[]): ReadonlyMap<string, string>;
}

class SinceToolImpl implements SinceTool {
  readonly baseline: string = generated.baseline;
  private readonly _since: ReadonlyMap<string, string> = new Map(
    Object.entries(generated.since as Record<string, string>),
  );

  find(fqn: string): string | undefined {
    return this._since.get(fqn);
  }

  markOf(fqn: string): string | undefined {
    const version = this.find(fqn);
    // `2.1.0` reads as `2.1`: the last number of a `since` is always 0.
    return version === undefined ? undefined : `since ${version.replace(/\.0$/, '')}`;
  }

  memberMarkOf(owner: string, member: string): string | undefined {
    return this.markOf(`${owner}.${member}`);
  }

  valuesOf(owner: string, values: readonly string[]): ReadonlyMap<string, string> {
    const out = new Map<string, string>();
    for (const value of values) {
      const mark = this.markOf(`${owner}#${value}`);
      if (mark !== undefined) out.set(value, mark);
    }
    return out;
  }
}

/** When the objects of the packages appeared. */
export const sinceTool: SinceTool = new SinceToolImpl();
