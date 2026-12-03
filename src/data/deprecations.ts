/**
 * The deprecated objects of the packages (site-28): the `deprecated` of their ledgers
 * (`dist/leyyo.removed.json` of `@leyyo/build`, with the file, line and days from the
 * `deprecations` of their manifests; the manifest alone for a package without a ledger), gathered
 * into `src/data/deprecations.generated.json` by `npm run deprecations:generate`, and the objects
 * a version removed (the `removed` of the ledgers, `ledger` of `src/data/removed.json`). The page
 * `/deprecations/` lists both; the catalogs and the object pages mark what is deprecated or gone.
 */
import generated from './deprecations.generated.json';
import removedFile from './removed.json';

/** A deprecated object, as the manifest of its package records it. */
export interface DeprecatedObject {
  /**
   * `<class FQN>` or `<class FQN>.<member>`; `<literal FQN>#<value>` for a value, `<config
   * FQN>.<field>#<KEY>` for an old config key.
   */
  readonly fqn: string;
  /** `class`, `method`, `getter`, `setter`, `accessor`, `field`, `literal-value` or `config-alias`. */
  readonly kind: string;
  readonly package: string;
  readonly repo: string;
  readonly since?: string;
  readonly removeIn?: string;
  readonly use?: string;
  readonly deprecatedAt?: string;
  readonly sunset?: string;
  /** The file, relative to its repository, and the line; missing when the manifest lacks them. */
  readonly file?: string;
  readonly line?: number;
  /** Marked by `@Deprecated` (or `deprecated` of `defineLiteral`, `defineEnum`, `@Alias`). */
  readonly isDecorated: boolean;
  /** Has the JSDoc `@deprecated` tag; missing for a value and a config key. */
  readonly isTagged?: boolean;
}

/** An object that a version of its package removed, from the package's ledger. */
export interface RemovedObject {
  /** As `DeprecatedObject.fqn`. */
  readonly fqn: string;
  readonly kind: string;
  readonly package: string;
  readonly repo?: string;
  /** The version of the package whose build no longer found it. */
  readonly removedIn: string;
  /** The deprecation it had: since when, the version it promised, what replaces it. */
  readonly since?: string;
  readonly removeIn?: string;
  readonly use?: string;
}

/** A row of `ledger` in `src/data/removed.json`. */
interface LedgerRow {
  readonly key: string;
  readonly package: string;
  readonly removedIn: string;
  readonly last: Omit<RemovedObject, 'removedIn'>;
}

/** The kinds of a member of a class. */
const MEMBER_KINDS = new Set(['method', 'getter', 'setter', 'accessor', 'field']);

/** The mark of a deprecated member in a row of a table. */
export interface DeprecationMark {
  readonly text: string;
  readonly title: string;
  readonly anchor: string;
}

/** What the site knows of the deprecated objects. */
export interface DeprecationTool {
  /** Every deprecated object, sorted by FQN. */
  readonly list: readonly DeprecatedObject[];
  /** Every object a version removed after deprecating it, sorted by FQN. */
  readonly removed: readonly RemovedObject[];
  /** The removed objects whose owner (`ownerOf`) is `fqn`: its members, values and old keys. */
  removedOf(fqn: string): readonly RemovedObject[];
  /** Whether it went before the version its deprecation promised (`removeIn`). */
  isEarly(r: RemovedObject): boolean;
  /** One line for a cell: `removed in 3.0.0 (deprecated since 2.4); use place`. */
  removedTextOf(r: RemovedObject): string;
  /** The deprecation of an object with a page of its own (a class, a literal, a config), if any. */
  find(fqn: string): DeprecatedObject | undefined;
  /** The deprecated values of a literal or an enum, by value. */
  valuesOf(fqn: string): ReadonlyMap<string, DeprecatedObject>;
  /** The deprecated members of a class, and the old keys of its fields, by member. */
  membersOf(fqn: string): ReadonlyMap<string, readonly DeprecatedObject[]>;
  /**
   * The mark of a member of `fqn` (a field, a key, a route's member) for a row: `deprecated` when
   * the member itself is, `old key A_B deprecated` when only old keys of it are; `title` has every
   * line, `anchor` its row on the page of `fqn`. `undefined` without a deprecation.
   */
  markOf(fqn: string, member: string): DeprecationMark | undefined;
  /** The FQN of the object whose page shows it: the class of a member, the literal of a value. */
  ownerOf(d: Pick<DeprecatedObject, 'fqn' | 'kind'>): string;
  /** The part after the owner: the member, `#value`, `<field>#<KEY>`; empty for the owner. */
  partOf(d: Pick<DeprecatedObject, 'fqn' | 'kind'>): string;
  /**
   * The anchor of its row on the page of its owner: `deprecated-<member>`, `deprecated-<field>-<KEY>`
   * for an old config key, `value-<value>` for a value, `deprecated` for the owner itself.
   */
  anchorOf(d: DeprecatedObject): string;
  /** The days a route sends, `2026-12-01 → 2027-06-01`; empty without them. */
  daysOf(d: DeprecatedObject): string;
  /** One line for a title or a cell: `since 2.4, removed in 3.0; use place`. */
  textOf(d: DeprecatedObject): string;
  /** The address of its source on GitHub; `undefined` without a file. */
  sourceHref(d: DeprecatedObject): string | undefined;
}

class DeprecationToolImpl implements DeprecationTool {
  readonly list: readonly DeprecatedObject[] =
    generated.deprecations as readonly DeprecatedObject[];
  readonly removed: readonly RemovedObject[] = (
    (removedFile as { readonly ledger?: readonly LedgerRow[] }).ledger ?? []
  ).map((r) => ({ ...r.last, fqn: r.key, package: r.package, removedIn: r.removedIn }));

  removedOf(fqn: string): readonly RemovedObject[] {
    return this.removed.filter((r) => r.fqn !== fqn && this.ownerOf(r) === fqn);
  }

  isEarly(r: RemovedObject): boolean {
    if (r.removeIn === undefined || !/^v?\d/.test(r.removedIn)) return false;
    const parts = (v: string): number[] =>
      v
        .replace(/^v/, '')
        .replace(/[-+].*$/, '')
        .split('.')
        .map((n) => Number(n) || 0);
    const [a, b] = [parts(r.removedIn), parts(r.removeIn)];
    for (let index = 0; index < 3; index++) {
      const d = (a[index] ?? 0) - (b[index] ?? 0);
      if (d !== 0) return d < 0;
    }
    return false;
  }

  removedTextOf(r: RemovedObject): string {
    const since = r.since === undefined ? '' : ` (deprecated since ${r.since})`;
    const early = this.isEarly(r) ? `, before ${r.removeIn} that its deprecation promised` : '';
    const use = r.use === undefined ? '' : `; use ${r.use}`;
    return `Removed in ${r.package} ${r.removedIn}${since}${early}${use}`;
  }

  find(fqn: string): DeprecatedObject | undefined {
    return this.list.find((d) => d.fqn === fqn && !MEMBER_KINDS.has(d.kind));
  }

  valuesOf(fqn: string): ReadonlyMap<string, DeprecatedObject> {
    return new Map(
      this.list
        .filter((d) => d.kind === 'literal-value' && d.fqn.startsWith(`${fqn}#`))
        .map((d) => [d.fqn.slice(fqn.length + 1), d]),
    );
  }

  membersOf(fqn: string): ReadonlyMap<string, readonly DeprecatedObject[]> {
    const out = new Map<string, DeprecatedObject[]>();
    for (const d of this.list) {
      if ((!MEMBER_KINDS.has(d.kind) && d.kind !== 'config-alias') || this.ownerOf(d) !== fqn) {
        continue;
      }
      const member = this.partOf(d).replace(/#.*$/, '');
      out.set(member, [...(out.get(member) ?? []), d]);
    }
    return out;
  }

  markOf(fqn: string, member: string): DeprecationMark | undefined {
    const found = this.membersOf(fqn).get(member);
    if (found === undefined || found.length === 0) return undefined;
    const own = found.find((d) => d.kind !== 'config-alias');
    const first = own ?? found[0]!;
    const keys = found
      .filter((d) => d.kind === 'config-alias')
      .map((d) => this.partOf(d).replace(/^.*#/, ''));
    return {
      text:
        own === undefined
          ? `old key${keys.length > 1 ? 's' : ''} ${keys.join(', ')} deprecated`
          : 'deprecated',
      title: found.map((d) => `${this.partOf(d)}: ${this.textOf(d)}`).join('\n'),
      anchor: this.anchorOf(first),
    };
  }

  ownerOf(d: Pick<DeprecatedObject, 'fqn' | 'kind'>): string {
    const plain = d.fqn.replace(/#.*$/, '');
    if (d.kind === 'literal-value') return plain;
    if (MEMBER_KINDS.has(d.kind) || d.kind === 'config-alias') {
      return plain.slice(0, Math.max(plain.lastIndexOf('.'), 0)) || plain;
    }
    return d.fqn;
  }

  partOf(d: Pick<DeprecatedObject, 'fqn' | 'kind'>): string {
    const owner = this.ownerOf(d);
    return d.fqn === owner ? '' : d.fqn.slice(owner.length).replace(/^\./, '');
  }

  anchorOf(d: DeprecatedObject): string {
    const part = this.partOf(d);
    if (d.kind === 'literal-value') return `value-${part.replace(/^#/, '')}`;
    return part === '' ? 'deprecated' : `deprecated-${part.replace('#', '-')}`;
  }

  daysOf(d: DeprecatedObject): string {
    if (d.deprecatedAt === undefined && d.sunset === undefined) return '';
    return `${d.deprecatedAt ?? '…'} → ${d.sunset ?? '…'}`;
  }

  textOf(d: DeprecatedObject): string {
    const parts = [
      d.since === undefined ? undefined : `since ${d.since}`,
      d.removeIn === undefined ? undefined : `removed in ${d.removeIn}`,
      d.sunset === undefined ? undefined : `sunset ${d.sunset}`,
    ].filter((p) => p !== undefined);
    const use = d.use === undefined ? '' : `; use ${d.use}`;
    return `Deprecated${parts.length === 0 ? '' : ` ${parts.join(', ')}`}${use}`;
  }

  sourceHref(d: DeprecatedObject): string | undefined {
    if (d.file === undefined) return undefined;
    return `https://github.com/leyyo-dev/${d.repo}/blob/main/${d.file}${d.line === undefined ? '' : `#L${d.line}`}`;
  }
}

/** The deprecated objects of the packages. */
export const deprecationTool: DeprecationTool = new DeprecationToolImpl();
