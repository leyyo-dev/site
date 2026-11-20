/**
 * The code of the site's samples, extracted from the leyyo repositories (leyyo rule prd.9). The
 * code is never written by hand: `npm run samples:extract` writes `samples.generated.json` from
 * the marked tests and blocks, and `npm run samples:check` reports a sample whose code no longer
 * matches its marker. Both run on a developer machine; the build only reads the file.
 */

import generated from './samples.generated.json';

/** A sample of the site: its id (`{project}#{n}`) and the FQNs its code covers. */
export interface SampleRef {
  readonly id: string;
  readonly covers: readonly string[];
}

/** The extracted code of a sample and the file it comes from. */
export interface SampleCode {
  readonly source: string;
  readonly code: string;
}

/** Reads the extracted code of the samples. */
export interface SampleTool {
  /** The code of the sample `id`; the build stops when it was never extracted. */
  code(id: string): string;
}

const SAMPLES: Readonly<Record<string, SampleCode>> = generated;

class SampleToolImpl implements SampleTool {
  code(id: string): string {
    const sample = SAMPLES[id];
    // The build stops here: a sample without extracted code would show nothing.
    if (!sample) throw new TypeError(`no code for the sample ${id}; run npm run samples:extract`);
    return sample.code;
  }
}

export const sampleTool: SampleTool = new SampleToolImpl();
