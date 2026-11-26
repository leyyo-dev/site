'use strict';

/**
 * Pills that wrap (the user, 2026-11-26): a pill whose name wraps to 3 or more lines means the
 * layout is wrong. The pills use JetBrains Mono at 13px, so one measurement says how many
 * characters fit in a width; this file keeps that measurement and checks the layouts that broke.
 *
 * Measured once in the built site (2026-11-26, Chromium, `.ly-k-name`): one character is 7.8px, the
 * tab of a pill 22px and its padding 15px, so a pill of width `w` holds (w - 37) / 7.8 characters
 * on a line. The content column of a page is 724px wide.
 *
 *   node commands/pill-widths.cjs           lists the layouts that put a list of pills in a table cell
 *   node commands/pill-widths.cjs 240 40    says how many lines a 40-character name takes in 240px
 *
 * The check: a table cell (`<td>`) that maps over pills (`.map(` with `<Kind`) is refused; use
 * src/components/PillGroups.astro (the parent pill on its own line, the children wrapping under it).
 */

const fs = require('node:fs');
const path = require('node:path');

const SITE = path.join(__dirname, '..');
const CHAR_PX = 7.8;
const PILL_EXTRA_PX = 37;
const CONTENT_PX = 724;

/** Width in px of a pill's box -> characters that fit on one line, from the measurement above. */
const CHARS_BY_WIDTH = Object.fromEntries(
  [50, 75, 100, 125, 150, 175, 200, 240, 280, 320, 360, 400, 480, 560, 640, CONTENT_PX].map((w) => [
    w,
    Math.max(0, Math.floor((w - PILL_EXTRA_PX) / CHAR_PX)),
  ]),
);

/** The lines a name of `chars` characters takes in a box of `width` px (nearest lower entry). */
function linesOf(width, chars) {
  const key = Object.keys(CHARS_BY_WIDTH)
    .map(Number)
    .filter((w) => w <= width)
    .pop();
  const perLine = key === undefined ? 0 : CHARS_BY_WIDTH[key];
  return perLine === 0 ? Infinity : Math.ceil(chars / perLine);
}

function filesOf(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const full = path.join(dir, d.name);
    if (d.isDirectory()) return filesOf(full);
    return d.name.endsWith('.astro') ? [full] : [];
  });
}

function main() {
  const [width, chars] = process.argv.slice(2).map(Number);
  if (width > 0 && chars > 0) {
    console.log(`${chars} characters in ${width}px: ${linesOf(width, chars)} line(s)`);
    return;
  }
  const problems = [];
  for (const file of filesOf(path.join(SITE, 'src'))) {
    const text = fs.readFileSync(file, 'utf8');
    for (const m of text.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)) {
      const cell = m[1];
      if (/\.map\(/.test(cell) && /<Kind\b/.test(cell)) {
        const line = text.slice(0, m.index).split('\n').length;
        problems.push(`${path.relative(SITE, file)}:${line}: a list of pills in a table cell (use PillGroups)`);
      }
    }
  }
  for (const p of problems) console.error(p);
  if (problems.length > 0) process.exitCode = 1;
  else console.log('pill widths: no list of pills in a table cell');
}

main();
