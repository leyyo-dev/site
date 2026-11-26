/**
 * The legend of the symbols (`/symbols/`): what each kind of pill on the site means, an example of
 * it, why its symbol, and where it shows. The symbols and colours themselves are in
 * `src/components/kinds.ts` and `src/styles/brand.css`.
 */
import type { KindName } from '../components/kinds';

/** One kind on the legend page. */
export interface SymbolRow {
  readonly kind: KindName;
  /** An example name, as the pill shows it. */
  readonly example: string;
  /** Where the example links to, when it is a link. */
  readonly href?: string;
  /** What a pill of this kind is. */
  readonly means: string;
  /** Why this symbol. */
  readonly why: string;
  /** Where it shows on the site. */
  readonly where: string;
}

export const SYMBOLS: readonly SymbolRow[] = [
  {
    kind: 'org',
    example: 'leyyo',
    href: '/n-leyyo/',
    means:
      "An organization: the owner of a root namespace (`leyyo.*`) and of an npm scope (`@leyyo`). Today every package is leyyo's; others will join.",
    why: 'Everything under it, as `*` matches all.',
    where:
      'Planned: the organization of an object, a package or a namespace, once more than one publishes.',
  },
  {
    kind: 'object',
    example: 'leyyo.entity.RecordNotFoundError',
    href: '/o-leyyo.entity.RecordNotFoundError/',
    means:
      'Something a package defines with a lasting name (its FQN): an error class, a literal, a decorator, a config section, a DTO.',
    why: 'An identity, as `#` marks an id.',
    where: 'The object pages (`/o-<fqn>/`), the stereotype catalog, links in the text.',
  },
  {
    kind: 'error',
    example: 'leyyo.sql.not-open',
    href: '/e-leyyo.sql.not-open/',
    means:
      'The key of a developer error or warning: a mistake in the code or its setup. The log prints its address.',
    why: 'Attention: something is wrong.',
    where: 'The key pages (`/e-<key>/`), common mistakes, links in the text.',
  },
  {
    kind: 'namespace',
    example: 'leyyo.entity',
    href: '/n-leyyo.entity/',
    means: 'A prefix of FQNs, the folder of the objects under it.',
    why: 'A folder, as in a path.',
    where: 'The namespace pages (`/n-<namespace>/`), links in the text.',
  },
  {
    kind: 'env',
    example: 'SQL_SQLITE_FILE',
    href: '/c-SQL_SQLITE_FILE/',
    means: 'An environment key a config section reads.',
    why: 'A variable of the shell: `$SQL_SQLITE_FILE`.',
    where: 'The key pages (`/c-<KEY>/`), the environment keys catalog, links in the text.',
  },
  {
    kind: 'repo',
    example: 'sql-mono',
    href: '/packages/#sql-mono',
    means: 'A monorepo: one repository with several packages.',
    why: 'Packages together.',
    where: 'Packages, package status, common mistakes.',
  },
  {
    kind: 'package',
    example: '@leyyo/sql-sqlite',
    href: '/p-sql-sqlite.md',
    means: 'An npm package, by its whole name.',
    why: 'The npm scope: `@leyyo/...`.',
    where: 'Package status, common mistakes (it filters the list), standards, links in the text.',
  },
  {
    kind: 'usecase',
    example: 'a file list like a drive',
    means: 'A use case: a story the platform serves, from the `docs/use-cases.md` of a repository.',
    why: 'A paragraph: a story.',
    where: 'Planned: the scenarios of each feature page.',
  },
  {
    kind: 'test',
    example: 'entity-t549',
    means: 'A test of a repository, by its id; it links to the test on GitHub.',
    why: 'Expected equals actual.',
    where: 'The key pages ("Tests that show it"), common mistakes.',
  },
  {
    kind: 'example',
    example: 'utilities-e12',
    href: '/utilities/#utilities-builder-interface',
    means:
      'An example of a page, by its permanent number: the page and `e` with the number. A number, once given, is never given again, also after its example is deleted, so a link or a note that names it stays right.',
    why: 'Run it: a play button.',
    where: 'Next to the title of every example card; it links to the card.',
  },
  {
    kind: 'standard',
    example: 'RFC 9110',
    means: 'A standard the code follows: an RFC, an ISO or W3C document, a convention.',
    why: 'A section of a standard, as in `§ 15.5.5`.',
    where: 'Standards.',
  },
  {
    kind: 'mistake',
    example: 'broker-d264',
    href: '/common-mistakes/#broker-d264',
    means: 'A common mistake, by its id.',
    why: 'Wrong.',
    where: 'Common mistakes, the key pages ("Mistakes not to make").',
  },
  {
    kind: 'removed',
    example: 'leyyo.core.OldThingError',
    means:
      'An object, key or developer error key that a version removed or moved; its page stays for services on older versions.',
    why: 'Nothing left, like an empty set.',
    where: 'The object, env key and developer error key pages of what was removed.',
  },
  {
    kind: 'deprecated',
    example: 'OldThing',
    means: 'Something still there but on its way out, with its replacement.',
    why: 'Not this one.',
    where: 'Planned: once the manifest records deprecations.',
  },
  {
    kind: 'stereotype',
    example: 'controller',
    href: '/stereotype-catalog/?kind=controller',
    means:
      'The role of a class: a service, a DTO, an error, a controller, a provider... The platform, the CLI and this site know a class by it.',
    why: 'UML writes a stereotype in guillemets: «service».',
    where: 'The stereotype catalog, Stereotypes and FQNs, the object pages.',
  },
  {
    kind: 'cli',
    example: 'leyyo doctor',
    href: '/cli-doctor/',
    means: 'A command of the leyyo CLI.',
    why: 'The prompt of a shell.',
    where: 'The CLI page and the page of each command.',
  },
  {
    kind: 'route',
    example: 'GET /bikes/:bikeId',
    means: 'An HTTP route: its method and path.',
    why: 'A path parameter starts with `:`.',
    where: 'The routes of a controller or a contract on its object page.',
  },
  {
    kind: 'event',
    example: 'scheduler.control-changed',
    means: 'An event, a broker topic or a hub channel: something a service says or hears.',
    why: 'A signal.',
    where: 'Planned: brokers, pub/sub, queues, the hub, the scheduler.',
  },
  {
    kind: 'version',
    example: '2.1.0',
    means: 'A version of a package: when something came (since) or went.',
    why: 'A step on a scale.',
    where: 'Planned: the since mark of every object, once the manifest records it.',
  },
  {
    kind: 'setting',
    example: 'leyyo.core.WarningSettings#suppress',
    means:
      'A setting: a tuning value with its default in code, changed while the service runs, never from the environment.',
    why: 'A value to tune.',
    where: 'The settings of the environment keys catalog.',
  },
  {
    kind: 'principle',
    example: '12F IV Backing services',
    href: '/principles/#12f-4',
    means: 'A principle a section follows, its family first (12F, SOLID, ...).',
    why: 'A higher idea the code rests on.',
    where: 'Under the heading of a section.',
  },
  {
    kind: 'tag',
    example: 'short-code',
    means:
      'What a comparison card proves: less code, safe by default, see production...; it filters the cards.',
    why: 'A gain.',
    where: 'The comparison cards (the home page, side by side with NestJS).',
  },
  {
    kind: 'link',
    example: 'Getting started',
    href: '/getting-started/',
    means: 'A link to another page of these docs.',
    why: 'Go on, one step: the single angle of `»`.',
    where: 'Before every link in running text that stays on leyyo.dev.',
  },
  {
    kind: 'external',
    example: 'RFC 9110',
    href: 'https://www.rfc-editor.org/rfc/rfc9110',
    means: 'A link that leaves these docs for another site.',
    why: 'The same `›`, grey: you leave the site.',
    where: 'Before every link in running text that goes to another site.',
  },
  {
    kind: 'see',
    example: 'see',
    means: 'A line of "See also": another guide on the same subject.',
    why: 'Go there.',
    where: 'The end of every section.',
  },
  {
    kind: 'alternative',
    example: 'NestJS 12.6',
    means:
      'How another library or framework does the same: NestJS, class-validator, zod...; the pill names it.',
    why: 'About the same.',
    where: 'The end of every section, validators, pipes.',
  },
];
