/** A part of a short text: plain, or code that was written in backticks. */
export interface InlinePart {
  readonly text: string;
  readonly isCode: boolean;
}

/** Turns the `code` spans of a short text into parts, so a page renders them as `<code>`. */
export const partsOf = (text: string): InlinePart[] =>
  text.split('`').map((part, index) => ({ text: part, isCode: index % 2 === 1 }));
