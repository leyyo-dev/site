/**
 * When each page was first published and last changed: `page-dates.generated.json`, written from
 * the git history by `npm run page-dates:generate` (`commands/page-dates.cjs`).
 */
import generated from './page-dates.generated.json';

/** The dates of a page: days as `YYYY-MM-DD`, `at` the second of the last change. */
export interface PageDate {
  readonly title?: string;
  readonly published: string;
  readonly updated: string;
  readonly at: number;
}

/** A page of the home page's list. */
export interface RecentPage extends PageDate {
  readonly address: string;
  readonly title: string;
  readonly isNew: boolean;
}

const PAGES = generated.pages as Readonly<Record<string, PageDate>>;
const DAY_SECONDS = 86_400;
const MAX_PER_CHANGE = 2;
const FORMAT = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

class PageDates {
  /** The dates of the page at `address` (`/entity/`), when it has a file of its own. */
  find(address: string): PageDate | undefined {
    return PAGES[address.endsWith('/') ? address : `${address}/`];
  }

  /** A day as people read it: `3 December 2026`. */
  format(day: string): string {
    return FORMAT.format(new Date(`${day}T00:00:00Z`));
  }

  /**
   * The pages published or changed in the `days` before `now` (seconds), the latest first, at
   * most `limit` of them, two of one change before a third. A page counts as new when it was published in those days.
   */
  recent(now: number, days = 7, limit = 5): readonly RecentPage[] {
    const since = now - days * DAY_SECONDS;
    const sinceDay = new Date(since * 1000).toISOString().slice(0, 10);
    const sorted = Object.entries(PAGES)
      .filter(([, page]) => page.title !== undefined && page.at >= since)
      .sort((a, b) => b[1].at - a[1].at || a[0].localeCompare(b[0]));
    // One change that carried many pages gives the list two of them, so it shows more than it.
    const seen = new Map<number, number>();
    const first = sorted.filter(([, page]) => {
      seen.set(page.at, (seen.get(page.at) ?? 0) + 1);
      return (seen.get(page.at) ?? 0) <= MAX_PER_CHANGE;
    });
    const rest = sorted.filter((entry) => !first.includes(entry));
    return [...first, ...rest].slice(0, limit).map(([address, page]) => ({
      ...page,
      address,
      title: page.title as string,
      isNew: page.published >= sinceDay,
    }));
  }
}

export const pageDates = new PageDates();
