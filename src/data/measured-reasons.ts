/**
 * How a row of the scoreboard is shown with its reason (prd.10.6, prd.10.7, prd.10.11). The figures
 * and the reasons are the measurements' own (`measured-scoreboard.generated.json`,
 * `measured-reasons.generated.json`, both written by `commands/measured-readme.cjs`); this file only
 * says which of them carry a verdict.
 *
 * A figure is a verdict only when both sides do the same work in it, so a row is counted and shown
 * by the `verdict` of its reason, not by who has the lower figure (`ahead`): `none` says that the
 * sides do different work. The yardstick is the same for both sides.
 *
 * Plain TypeScript, so the pages read it as it is.
 */

import DATA from './measured-reasons.generated.json';
import SCOREBOARD from './measured-scoreboard.generated.json';

export type MeasuredSide = 'leyyo' | 'nest' | 'equal';
/** The fair reading of a row; `none` when the sides do different work in it. */
export type MeasuredVerdict = MeasuredSide | 'none';

/** What causes a result, as the measurements say it. */
export type MeasuredReasonKind =
  | 'chosen'
  | 'more-work'
  | 'default'
  | 'behind'
  | 'design'
  | 'nest-design'
  | 'nest-work'
  | 'same'
  | 'unknown';

export interface MeasuredReason {
  readonly kind: MeasuredReasonKind;
  readonly verdict: MeasuredVerdict;
  /** Why the verdict is another than the side with the lower figure. */
  readonly verdictWhy?: string;
  /** The figure predates a change already in the code and is being measured again. */
  readonly pending?: string;
  /** What Leyyo guards in the path of the row, and what would break without it (prd.10.15). */
  readonly protects?: string;
  /** The same on the side of NestJS. */
  readonly nestProtects?: string;
  /** What sets the figure of an equal row when neither framework does. */
  readonly dominatedBy?: 'node' | 'network' | 'database' | 'disk';
  readonly why: string;
  /** What the price buys. */
  readonly buys?: string;
  /** The figure of the same work on both sides. */
  readonly sameWork?: string;
  readonly sameWorkAhead?: MeasuredSide;
  /** Where the decision is written down. */
  readonly decision?: string;
  readonly source?: string;
}

/** Whether a side has a feature; `package`: only with a community package. */
export type MeasuredFeatureValue = 'exists' | 'partial' | 'package' | 'absent';

/** What each side gives in a topic. */
export interface MeasuredFeature {
  readonly feature: string;
  readonly leyyo: MeasuredFeatureValue;
  readonly leyyoNote?: string;
  readonly nest: MeasuredFeatureValue;
  readonly nestNote?: string;
  readonly source: string;
}

export interface MeasuredRow {
  readonly id: string;
  readonly topic: string;
  readonly title: string;
  readonly page: string | null;
  readonly criterion: string;
  readonly leyyoRow: string;
  readonly nestRow: string;
  readonly nestKind: 'documented' | 'community' | 'both';
  readonly ahead: MeasuredSide;
  /** How big the difference is: `-` when equal, else `slight`, `clear` or `large`. */
  readonly margin: string;
  readonly figure: string;
  readonly tests: string;
  readonly tested: string;
}

export const MEASURED_ROWS = SCOREBOARD.rows as readonly MeasuredRow[];
const REASONS = DATA.reasons as Readonly<Record<string, MeasuredReason>>;
const FEATURES = DATA.features as Readonly<Record<string, readonly MeasuredFeature[]>>;

export const reasonOf = (row: MeasuredRow): MeasuredReason | undefined => REASONS[row.id];
/** The features of a topic, or of `common`: what holds in every topic. */
export const featuresOf = (topic: string): readonly MeasuredFeature[] => FEATURES[topic] ?? [];
/** How a row is counted; by its figure until its reason is written. */
export const verdictOf = (row: MeasuredRow): MeasuredVerdict => reasonOf(row)?.verdict ?? row.ahead;
/** Whether the difference is one Leyyo pays on purpose. */
export const isChosen = (row: MeasuredRow): boolean => reasonOf(row)?.kind === 'chosen';
/** The size of the difference, when the verdict goes to the side with the lower figure. */
export const marginOf = (row: MeasuredRow): string =>
  verdictOf(row) === row.ahead ? row.margin : '-';

/** What a row without a verdict is called: which side does more in it. */
export const apartLabelOf = (row: MeasuredRow): string => {
  const kind = reasonOf(row)?.kind;
  if (kind === 'more-work') return 'more on Leyyo';
  if (kind === 'nest-work') return 'more on NestJS';
  return isChosen(row) ? 'chosen price' : 'different work';
};

export const MEASURED_VERDICT_LABELS: Readonly<
  Record<MeasuredSide, { readonly label: string; readonly title: string }>
> = {
  leyyo: { label: 'Leyyo', title: 'Leyyo is ahead' },
  nest: { label: 'NestJS', title: 'NestJS is ahead' },
  equal: { label: 'equal', title: 'Both came out alike' },
};
