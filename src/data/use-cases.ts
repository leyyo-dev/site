/**
 * The use cases of every repository (`docs/use-cases.md`), read by `commands/tests.cjs` into
 * `use-cases.generated.json`: the pages `/u-<repo>/`, the list `/use-cases/` and the Scenarios
 * part of a feature page.
 */
import generated from './use-cases.generated.json';
import packagesData from './packages.generated.json';

/** A test that proves a label of a use case. */
export interface UseCaseTest {
  readonly id: string;
  readonly name: string;
  readonly package: string;
  readonly file: string;
  readonly line: number;
}

/** A label line of a use case: the use case itself, an edge case of it, or a mistake not to make. */
export interface UseCaseLabel {
  readonly id: string;
  readonly kind: 'use-case' | 'edge-case' | 'mistake';
  readonly text: string | null;
  readonly tests: readonly UseCaseTest[];
}

/** One use case, with its text. */
export interface UseCase {
  readonly id: string | null;
  readonly slug: string;
  readonly title: string;
  readonly isPlanned: boolean;
  readonly line: number;
  readonly body: string;
  readonly labels: readonly UseCaseLabel[];
}

/** The use cases of one repository. */
export interface RepoUseCases {
  readonly repo: string;
  readonly intro: string;
  readonly cases: readonly UseCase[];
}

/** Reads the use cases and writes their addresses. */
export interface UseCaseTool {
  readonly repos: readonly RepoUseCases[];
  /** The short name of a repository: `broker` for `broker-mono`. */
  nameOf(repo: string): string;
  /** The page of a repository's use cases: `/u-broker/`, or one use case on it. */
  hrefOf(repo: string, slug?: string): string;
  /** A title as the site shows it: without the dates and notes in brackets at its end. */
  titleOf(useCase: UseCase): string;
  /** A use case is proven when a test stands on its own line. */
  isProven(useCase: UseCase): boolean;
  /** The source of a test, or of a use case's section, on GitHub. */
  sourceOf(repo: string, file: string, line: number): string;
  /**
   * The repository a page is about, from how often it names each package: the one whose packages
   * it names most, never the core's (every page names it), or undefined.
   */
  repoOfPage(counts: ReadonlyMap<string, number>): string | undefined;
  /** The proven use cases of a repository whose tests are of one of the packages. */
  ofRepo(repo: string, packages: readonly string[]): readonly UseCase[];
}

class UseCaseToolImpl implements UseCaseTool {
  readonly repos = generated.repos as readonly RepoUseCases[];

  nameOf(repo: string): string {
    return repo.replace(/-mono$/, '');
  }

  hrefOf(repo: string, slug?: string): string {
    return `/u-${this.nameOf(repo)}/${slug === undefined ? '' : `#${slug}`}`;
  }

  titleOf(useCase: UseCase): string {
    return useCase.title
      .replace(/\s*\((?:\d{4}-\d{2}-\d{2}|planned|todo|done)[^)]*\)\s*$/i, '')
      .trim();
  }

  isProven(useCase: UseCase): boolean {
    return useCase.labels.some((l) => l.kind === 'use-case' && l.tests.length > 0);
  }

  sourceOf(repo: string, file: string, line: number): string {
    return `https://github.com/leyyo-dev/${repo}/blob/main/${file}#L${line}`;
  }

  repoOfPage(counts: ReadonlyMap<string, number>): string | undefined {
    const byRepo = new Map<string, number>();
    for (const r of packagesData.repos) {
      if (r.repo === 'common-mono' || r.repo === 'test-mono') continue;
      const n = r.packages.reduce((sum, p) => sum + (counts.get(p.name) ?? 0), 0);
      if (n > 0) byRepo.set(r.repo, n);
    }
    const ranked = [...byRepo].sort((a, b) => b[1] - a[1]);
    const [first, second] = ranked;
    // a page that names two repositories as much is about neither
    if (first === undefined || (second !== undefined && second[1] * 2 > first[1])) return undefined;
    return first[0];
  }

  ofRepo(repo: string, packages: readonly string[]): readonly UseCase[] {
    const names = new Set(packages);
    const cases = this.repos.find((r) => r.repo === repo)?.cases ?? [];
    return cases.filter(
      (u) => this.isProven(u) && u.labels.some((l) => l.tests.some((t) => names.has(t.package))),
    );
  }
}

export const useCaseTool: UseCaseTool = new UseCaseToolImpl();
