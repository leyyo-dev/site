/**
 * The reference pages (site-31): one page per object (`/o-<fqn>/`), per namespace (`/n-<namespace>/`)
 * and per environment key (`/c-<ENV_KEY>/`), each with its Markdown twin (`.md`). Made from
 * `src/data/catalogs.generated.json` (`npm run catalogs:generate`, from the manifests of the
 * packages). They are lists, so search engines skip them (`noindex, follow`, not in the sitemap);
 * the guides link to them and the errors print their addresses.
 */
import catalogs from './catalogs.generated.json';
import removed from './removed.json';
import { deprecationTool, type DeprecatedObject } from './deprecations';

type Catalogs = typeof catalogs;
type ConfigRow = Catalogs['configs'][number];
type SettingsRow = Catalogs['settings'][number];

/** A field of a config, a settings class, a DTO or a context. */
export interface RefField {
  readonly name: string;
  readonly env?: string;
  readonly type: string;
  readonly initial?: string;
  readonly isOptional: boolean;
  readonly isSecret: boolean;
}

/** A config section, as the catalog has it. */
export interface RefConfig {
  readonly name: string;
  readonly fqn?: string;
  readonly package: string;
  readonly forkOf?: string;
  readonly isNamed?: boolean;
  readonly prefix: string;
  readonly fields: readonly RefField[];
}

/** A route of a controller or a contract. */
export interface RefRoute {
  readonly member: string;
  readonly verb: string;
  readonly path: string;
  readonly input?: string;
  readonly output?: string;
  readonly throws: readonly string[];
}

/** One exported object with an FQN. */
export interface RefObject {
  readonly fqn: string;
  readonly kind: string;
  readonly name: string;
  readonly package: string;
  readonly repo: string;
  readonly source: string;
  readonly line: number;
  readonly status?: number;
  readonly isInherited?: boolean;
  readonly parent?: string;
  readonly message?: string;
  readonly params?: readonly string[];
  /** The constructors of an error that are not the two of `BaseError`, as parameter lists. */
  readonly constructors?: readonly string[];
  readonly values?: readonly string[];
  readonly targets?: readonly string[];
  readonly contexts?: readonly string[];
  readonly repeat?: string;
  readonly conflicts?: readonly string[];
  readonly mode?: string;
  readonly routes?: readonly RefRoute[];
  readonly path?: string;
  readonly contract?: string;
  readonly model?: string;
  readonly prefix?: string;
  readonly fields?: readonly RefField[];
}

/** One environment key: the field of a section it sets, and its other forms. */
export interface RefEnvKey {
  readonly key: string;
  readonly field: RefField;
  readonly section: RefConfig;
  /** The key a named instance reads (`CACHE_REDIS_{NAME}_URL`), for the config of a driver. */
  readonly namedKey?: string;
  /** The same field in the sections made from this one with `forkConfig`. */
  readonly forks: readonly { readonly key: string; readonly section: RefConfig }[];
  /** The key of the same field in the section this one was forked from. */
  readonly forkedFrom?: string;
}

/** Where an object, a key or a developer error key went (`src/data/removed.json`, site-28). */
export interface Removal {
  /** The package it was last in. */
  readonly package?: string;
  /** The version of that package without it. */
  readonly removedIn: string;
  /** The FQN of the object that took its place, when one did. */
  readonly movedTo?: string;
}

/** A namespace: an FQN prefix. */
export interface RefNamespace {
  readonly name: string;
  /** The namespace above it; `undefined` for a root. */
  readonly parent?: string;
  /** The namespaces right below it. */
  readonly children: readonly string[];
  /** The objects whose FQN is this namespace plus their name. */
  readonly objects: readonly RefObject[];
  /** The objects of this namespace and every one below it. */
  readonly total: number;
}

/** Reads the catalog and writes what the reference pages show. */
export interface ReferenceTool {
  /** Every object, sorted by FQN. */
  readonly objects: readonly RefObject[];
  /** Every namespace, sorted. */
  readonly namespaces: readonly RefNamespace[];
  /** Every environment key, sorted. */
  readonly envKeys: readonly RefEnvKey[];
  /** The objects that are gone, as they were last, with where they went. */
  readonly removedObjects: readonly { readonly object: RefObject; readonly removal: Removal }[];
  /** The environment keys that are gone, as they were last, with where they went. */
  readonly removedEnvKeys: readonly { readonly env: RefEnvKey; readonly removal: Removal }[];
  /** What a page says of a removal, one sentence: "Removed in @leyyo/x 2.1.0; ...". */
  removalText(removal: Removal): string;
  /** The object of an FQN. */
  findObject(fqn: string): RefObject | undefined;
  /** The namespace of a name. */
  findNamespace(name: string): RefNamespace | undefined;
  /** The config section of an FQN. */
  findConfig(fqn: string): RefConfig | undefined;
  /** The settings class of an FQN. */
  findSettings(fqn: string): SettingsRow | undefined;
  /** The environment key of a name. */
  findEnvKey(key: string): RefEnvKey | undefined;
  /** The namespace of an FQN: everything before its last dot. */
  namespaceOf(fqn: string): string;
  /** The FQN of the parent class of an error, when it is an object of the catalog. */
  parentFqnOf(object: RefObject): string | undefined;
  /**
   * How an error is created, one call per line: its own constructors, else the two of `BaseError`
   * with its params (`new RecordNotFoundError({ entity, id })`). Empty for other kinds.
   */
  constructionsOf(object: RefObject): readonly string[];
  /** `/o-<fqn>/`. */
  objectHref(fqn: string): string;
  /** `/n-<namespace>/`. */
  namespaceHref(name: string): string;
  /** `/c-<ENV_KEY>/`. */
  envHref(key: string): string;
  /** The Markdown twin of the package docs: `/p-<name>.md`. */
  packageHref(pkg: string): string;
  /** The line of the object's source on GitHub. */
  sourceHref(object: RefObject): string;
  /** The namespaces from the root down to `name`, for the breadcrumb. */
  chainOf(name: string): readonly string[];
  /**
   * What a description says of an object: its message (a param `{{id}}` as `<id>`), else its kind
   * and package.
   */
  summaryOf(object: RefObject): string;
  /** The page of an object as Markdown; a removed one says where it went. */
  objectMarkdown(object: RefObject, removal?: Removal): string;
  /** The page of a namespace as Markdown. */
  namespaceMarkdown(ns: RefNamespace): string;
  /** The page of an environment key as Markdown; a removed one says where it went. */
  envMarkdown(env: RefEnvKey, removal?: Removal): string;
  /** The deprecations a key's page shows: of its section, of its field and of the field's old keys. */
  envDeprecations(env: RefEnvKey): readonly DeprecatedObject[];
  /** One line of a key's deprecation: `The section: Deprecated since 2.4; use place`. */
  envDeprecationText(d: DeprecatedObject): string;
}

const SITE = 'https://leyyo.dev';

/** A row of the ledger: the key, where it went and its last form. */
interface RemovedRow<T> {
  readonly key: string;
  readonly package?: string;
  readonly removedIn: string;
  readonly movedTo?: string;
  readonly last: T;
}

/** The last form of a removed environment key. */
interface RemovedEnvLast {
  readonly field: RefField;
  readonly section: Omit<RefConfig, 'fields'>;
}

class ReferenceToolImpl implements ReferenceTool {
  readonly objects = (catalogs.objects as readonly RefObject[]).slice();
  readonly namespaces: readonly RefNamespace[];
  readonly envKeys: readonly RefEnvKey[];
  readonly removedObjects: readonly { readonly object: RefObject; readonly removal: Removal }[];
  readonly removedEnvKeys: readonly { readonly env: RefEnvKey; readonly removal: Removal }[];
  private readonly _objects = new Map(this.objects.map((o) => [o.fqn, o]));
  private readonly _namespaces: Map<string, RefNamespace>;
  private readonly _configs = new Map<string, RefConfig>();
  private readonly _settings = new Map<string, SettingsRow>();
  private readonly _envKeys: Map<string, RefEnvKey>;

  constructor() {
    for (const c of catalogs.configs as readonly ConfigRow[]) {
      if (c.fqn !== undefined) this._configs.set(c.fqn, c as RefConfig);
    }
    for (const s of catalogs.settings) this._settings.set(s.fqn, s);
    this._namespaces = this._buildNamespaces();
    this.namespaces = [...this._namespaces.values()].sort((a, b) => a.name.localeCompare(b.name));
    this._envKeys = this._buildEnvKeys();
    this.envKeys = [...this._envKeys.values()].sort((a, b) => a.key.localeCompare(b.key));
    this.removedObjects = (removed.objects as readonly RemovedRow<RefObject>[]).map((r) => ({
      object: r.last,
      removal: this._removalOf(r),
    }));
    this.removedEnvKeys = (removed.envKeys as readonly RemovedRow<RemovedEnvLast>[]).map((r) => ({
      env: {
        key: r.key,
        field: r.last.field,
        section: { ...r.last.section, fields: [] },
        forks: [],
      },
      removal: this._removalOf(r),
    }));
  }

  findObject(fqn: string): RefObject | undefined {
    return this._objects.get(fqn);
  }

  findNamespace(name: string): RefNamespace | undefined {
    return this._namespaces.get(name);
  }

  findConfig(fqn: string): RefConfig | undefined {
    return this._configs.get(fqn);
  }

  findSettings(fqn: string): SettingsRow | undefined {
    return this._settings.get(fqn);
  }

  findEnvKey(key: string): RefEnvKey | undefined {
    return this._envKeys.get(key);
  }

  namespaceOf(fqn: string): string {
    return fqn.slice(0, Math.max(0, fqn.lastIndexOf('.')));
  }

  parentFqnOf(object: RefObject): string | undefined {
    // A manifest reference: `Name`, `file#Name`, `ns.Name` (an FQN) or `@package/Name`; type arguments may follow.
    const bare = object.parent?.replace(/<[\s\S]*$/, '').trim();
    if (bare === undefined || bare === '') return undefined;
    const parent = bare.slice(
      Math.max(bare.lastIndexOf('.'), bare.lastIndexOf('/'), bare.lastIndexOf('#')) + 1,
    );
    const from = bare.startsWith('@') ? bare.split('/').slice(0, 2).join('/') : undefined;
    const same = (o: RefObject): boolean => o.name === parent && o.kind === object.kind;
    return (
      this.objects.find((o) => o.fqn === bare && o.kind === object.kind) ??
      this.objects.find((o) => same(o) && o.package === from) ??
      this.objects.find((o) => same(o) && o.package === object.package) ??
      this.objects.find((o) => same(o) && o.package === '@leyyo/core') ??
      this.objects.find(same)
    )?.fqn;
  }

  constructionsOf(object: RefObject): readonly string[] {
    if (object.kind !== 'error') return [];
    const call = (args: string): string => `new ${object.name}(${args})`;
    if (object.constructors !== undefined) return object.constructors.map(call);
    const params =
      object.params === undefined || object.params.length === 0
        ? undefined
        : `{ ${object.params.join(', ')} }`;
    return params === undefined
      ? [call(''), call('message'), call('message, params')]
      : [call(params), call(`message, ${params}`)];
  }

  objectHref(fqn: string): string {
    return `/o-${fqn}/`;
  }

  namespaceHref(name: string): string {
    return `/n-${name}/`;
  }

  envHref(key: string): string {
    return `/c-${key}/`;
  }

  packageHref(pkg: string): string {
    return `/p-${pkg.replace(/^@leyyo\//, '')}.md`;
  }

  sourceHref(object: RefObject): string {
    return `https://github.com/leyyo-dev/${object.repo}/blob/main/${object.source}#L${object.line}`;
  }

  chainOf(name: string): readonly string[] {
    const parts = name.split('.');
    return parts.map((_, index) => parts.slice(0, index + 1).join('.'));
  }

  summaryOf(object: RefObject): string {
    if (object.message !== undefined && object.message !== '') {
      return object.message.replace(/\{\{(\w+)\}\}/g, '<$1>');
    }
    if (object.values !== undefined) return `A literal of ${object.values.length} values.`;
    return `A ${object.kind} of ${object.package}.`;
  }

  removalText(removal: Removal): string {
    // A package dropped as a whole has no version without the object: it went after its last one.
    const when =
      removal.removedIn === 'its last version'
        ? `after the last version of ${removal.package ?? 'its package'}`
        : `in ${removal.package === undefined ? '' : `${removal.package} `}${removal.removedIn}`;
    return removal.movedTo === undefined
      ? `Removed ${when}; services on older versions may still name it.`
      : `Moved ${when} to ${removal.movedTo}.`;
  }

  objectMarkdown(object: RefObject, removal?: Removal): string {
    const out: string[] = [`# ${object.fqn}`, ''];
    if (removal !== undefined) out.push(`> ${this.removalText(removal)}`, '');
    const deprecation = deprecationTool.find(object.fqn);
    if (deprecation !== undefined) out.push(`> ${deprecationTool.textOf(deprecation)}.`, '');
    const removedMembers = deprecationTool.removedOf(object.fqn);
    if (removedMembers.length > 0) {
      out.push('Removed members:', '');
      for (const r of removedMembers) {
        out.push(
          `- \`${deprecationTool.partOf(r)}\` (${r.kind}): ${deprecationTool.removedTextOf(r)}`,
        );
      }
      out.push('');
    }
    out.push(
      `- Kind: ${object.kind}`,
      `- Name: \`${object.name}\``,
      `- Namespace: [${this.namespaceOf(object.fqn)}](${SITE}${this.namespaceHref(this.namespaceOf(object.fqn)).slice(0, -1)}.md)`,
      `- Package: [${object.package}](${SITE}${this.packageHref(object.package)})`,
      `- Source: [${object.source}:${object.line}](${this.sourceHref(object)})`,
    );
    if (object.status !== undefined) {
      out.push(
        `- Status: ${object.status}${object.isInherited === true ? ` (from ${object.parent ?? 'its parent'})` : ''}`,
      );
    }
    const parent = this.parentFqnOf(object);
    if (object.parent !== undefined) {
      out.push(
        `- Extends: ${parent === undefined ? `\`${object.parent}\`` : `[${parent}](${SITE}${this.objectHref(parent).slice(0, -1)}.md)`}`,
      );
    }
    if (object.message !== undefined) out.push(`- Message: ${this.summaryOf(object)}`);
    if (object.params !== undefined && object.params.length > 0) {
      out.push(`- Params: ${object.params.map((p) => `\`${p}\``).join(', ')}`);
    }
    const constructions = this.constructionsOf(object);
    if (constructions.length > 0) {
      out.push(`- Created: ${constructions.map((c) => `\`${c}\``).join(', ')}`);
    }
    if (object.mode !== undefined) out.push(`- Mode: \`${object.mode}\``);
    for (const [label, list] of [
      ['Targets', object.targets],
      ['Contexts', object.contexts],
      ['Conflicts with', object.conflicts],
    ] as const) {
      if (list !== undefined && list.length > 0)
        out.push(`- ${label}: ${list.map((x) => `\`${x}\``).join(', ')}`);
    }
    if (object.repeat !== undefined) out.push(`- Repeat: \`${object.repeat}\``);
    if (object.path !== undefined) out.push(`- Path: \`${object.path}\``);
    if (object.values !== undefined) {
      out.push('', '## Values', '', object.values.map((v) => `\`${v}\``).join(', '));
    }
    const config = this.findConfig(object.fqn);
    if (config !== undefined) {
      out.push('', '## Environment keys', '');
      if (config.forkOf !== undefined)
        out.push(
          `A copy of [${config.forkOf}](${SITE}${this.objectHref(config.forkOf).slice(0, -1)}.md) under its own prefix.`,
          '',
        );
      if (config.isNamed === true)
        out.push(`A named instance reads \`${config.prefix}_{NAME}_*\`.`, '');
      out.push(
        '| Key | Type | Default |',
        '| --- | --- | --- |',
        ...config.fields.map(
          (f) =>
            `| [${f.env ?? f.name}](${SITE}${this.envHref(f.env ?? f.name).slice(0, -1)}.md)${f.isSecret ? ' (secret)' : ''} | \`${f.type}\` | ${this._defaultOf(f)} |`,
        ),
      );
    }
    const settings = this.findSettings(object.fqn);
    const fields = settings?.fields ?? (config === undefined ? object.fields : undefined);
    if (fields !== undefined && fields.length > 0) {
      out.push(
        '',
        '## Fields',
        '',
        '| Field | Type | Default |',
        '| --- | --- | --- |',
        ...fields.map((f) => `| \`${f.name}\` | \`${f.type}\` | ${this._defaultOf(f)} |`),
      );
    }
    if (object.routes !== undefined && object.routes.length > 0) {
      out.push(
        '',
        '## Routes',
        '',
        '| Route | Method | Input | Output |',
        '| --- | --- | --- | --- |',
        ...object.routes.map(
          (r) =>
            `| \`${r.verb} ${r.path}\` | \`${r.member}\` | ${r.input === undefined ? '' : `\`${r.input}\``} | ${r.output === undefined ? '' : `\`${r.output}\``} |`,
        ),
      );
    }
    out.push('', `Page: ${SITE}${this.objectHref(object.fqn)}`, '');
    return out.join('\n');
  }

  namespaceMarkdown(ns: RefNamespace): string {
    const out: string[] = [
      `# ${ns.name}`,
      '',
      `${ns.total} objects in this namespace and below it.`,
      '',
    ];
    if (ns.parent !== undefined) {
      out.push(`Up: [${ns.parent}](${SITE}${this.namespaceHref(ns.parent).slice(0, -1)}.md)`, '');
    }
    if (ns.children.length > 0) {
      out.push('## Namespaces', '');
      for (const c of ns.children) {
        out.push(
          `- [${c}](${SITE}${this.namespaceHref(c).slice(0, -1)}.md) (${this._namespaces.get(c)?.total ?? 0})`,
        );
      }
      out.push('');
    }
    if (ns.objects.length > 0) {
      out.push('## Objects', '');
      for (const o of ns.objects) {
        out.push(
          `- [${o.name}](${SITE}${this.objectHref(o.fqn).slice(0, -1)}.md) (${o.kind}): ${this.summaryOf(o)}${deprecationTool.find(o.fqn) === undefined ? '' : ` ${deprecationTool.textOf(deprecationTool.find(o.fqn)!)}.`}`,
        );
      }
      out.push('');
    }
    out.push(`Page: ${SITE}${this.namespaceHref(ns.name)}`, '');
    return out.join('\n');
  }

  envDeprecations(env: RefEnvKey): readonly DeprecatedObject[] {
    const fqn = env.section.fqn;
    if (fqn === undefined) return [];
    const section = deprecationTool.find(fqn);
    return [
      ...(section === undefined ? [] : [section]),
      ...(deprecationTool.membersOf(fqn).get(env.field.name) ?? []),
    ];
  }

  envDeprecationText(d: DeprecatedObject): string {
    const text = deprecationTool.textOf(d);
    if (d.kind === 'config-alias') {
      return `The old key ${deprecationTool.partOf(d).replace(/^.*#/, '')}: ${text}`;
    }
    return `${deprecationTool.partOf(d) === '' ? 'The section' : 'The field'}: ${text}`;
  }

  envMarkdown(env: RefEnvKey, removal?: Removal): string {
    const f = env.field;
    const section = env.section;
    const out: string[] = [`# ${env.key}`, ''];
    if (removal !== undefined) out.push(`> ${this.removalText(removal)}`, '');
    if (env.namedKey !== undefined) out.push(`Named instances: \`${env.namedKey}\``, '');
    out.push(
      `- Type: \`${f.type}\``,
      `- Default: ${this._defaultOf(f)}`,
      `- Secret: ${f.isSecret ? 'yes (masked in logs, removed from the environment after the load)' : 'no'}`,
      `- Field: \`${f.name}\``,
      `- Section: ${section.fqn === undefined ? `\`${section.name}\`` : `[${section.fqn}](${SITE}${this.objectHref(section.fqn).slice(0, -1)}.md)`}`,
      `- Package: [${section.package}](${SITE}${this.packageHref(section.package)})`,
    );
    for (const d of this.envDeprecations(env)) out.push(`- ${this.envDeprecationText(d)}`);
    if (env.forkedFrom !== undefined) {
      out.push(
        `- Forked from: [${env.forkedFrom}](${SITE}${this.envHref(env.forkedFrom).slice(0, -1)}.md)`,
      );
    }
    if (env.forks.length > 0) {
      out.push('', '## Forked variables', '');
      for (const k of env.forks) {
        out.push(
          `- [${k.key}](${SITE}${this.envHref(k.key).slice(0, -1)}.md) (${k.section.package})`,
        );
      }
    }
    const others = section.fields.filter((x) => x.env !== env.key && x.env !== undefined);
    if (others.length > 0) {
      out.push('', '## The other keys of the section', '');
      for (const x of others)
        out.push(`- [${x.env}](${SITE}${this.envHref(x.env ?? '').slice(0, -1)}.md)`);
    }
    out.push('', `Page: ${SITE}${this.envHref(env.key)}`, '');
    return out.join('\n');
  }

  /** The removal of a row of the ledger. */
  private _removalOf(row: RemovedRow<unknown>): Removal {
    return {
      ...(row.package === undefined ? {} : { package: row.package }),
      removedIn: row.removedIn,
      ...(row.movedTo === undefined ? {} : { movedTo: row.movedTo }),
    };
  }

  /** The default of a field, or whether it is required. */
  private _defaultOf(f: RefField): string {
    if (f.initial !== undefined) return `\`${f.initial.replace(/\s+/g, ' ')}\``;
    return f.isOptional ? 'optional' : 'required';
  }

  /** Every FQN prefix of the objects, with the namespaces and objects right below it. */
  private _buildNamespaces(): Map<string, RefNamespace> {
    const names = new Set<string>();
    for (const o of this.objects)
      for (const n of this.chainOf(this.namespaceOf(o.fqn))) names.add(n);
    const map = new Map<string, RefNamespace>();
    for (const name of [...names].sort()) {
      const dot = name.lastIndexOf('.');
      map.set(name, {
        name,
        ...(dot < 0 ? {} : { parent: name.slice(0, dot) }),
        children: [...names]
          .filter((n) => n.lastIndexOf('.') >= 0 && n.slice(0, n.lastIndexOf('.')) === name)
          .sort(),
        objects: this.objects.filter((o) => this.namespaceOf(o.fqn) === name),
        total: this.objects.filter((o) => o.fqn.startsWith(`${name}.`)).length,
      });
    }
    return map;
  }

  /** Every key of every section, with its named form and the keys of its forks. */
  private _buildEnvKeys(): Map<string, RefEnvKey> {
    const configs = catalogs.configs as readonly RefConfig[];
    const map = new Map<string, RefEnvKey>();
    for (const section of configs) {
      const base = section.forkOf === undefined ? undefined : this._configs.get(section.forkOf);
      const forks = configs.filter((c) => section.fqn !== undefined && c.forkOf === section.fqn);
      for (const field of section.fields) {
        if (field.env === undefined) continue;
        const suffix =
          section.prefix !== '' && field.env.startsWith(`${section.prefix}_`)
            ? field.env.slice(section.prefix.length + 1)
            : undefined;
        const forkOf = base?.fields.find((x) => x.name === field.name)?.env;
        map.set(field.env, {
          key: field.env,
          field,
          section,
          ...(section.isNamed === true && suffix !== undefined
            ? { namedKey: `${section.prefix}_{NAME}_${suffix}` }
            : {}),
          forks: forks.flatMap((c) => {
            const key = c.fields.find((x) => x.name === field.name)?.env;
            return key === undefined ? [] : [{ key, section: c }];
          }),
          ...(forkOf === undefined ? {} : { forkedFrom: forkOf }),
        });
      }
    }
    return map;
  }
}

export const referenceTool: ReferenceTool = new ReferenceToolImpl();
