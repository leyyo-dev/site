'use strict';
// Writes public/og.png, the 1200x630 image of the site's social cards (og:image, twitter:image):
// the leyyo logo with its motto on the brand blue, from common-mono's brand files.
//
//   node commands/og-image.cjs
//
// Run it again when the brand files change; the PNG is committed.
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const W = 1200;
const H = 630;
const BRAND = path.join(__dirname, '..', '..', 'common-mono', 'docs', 'brand');
const OUT = path.join(__dirname, '..', 'public', 'og.png');
const BLUE = '#4F46E5';

async function main() {
  // the blue logo with its motto; its own ground is the brand blue, which fills the card
  const logo = fs.readFileSync(path.join(BRAND, 'leyyo-logo-motto-blue.svg'), 'utf8');
  const png = await sharp(Buffer.from(logo), { density: 400 })
    .resize({ width: W, height: H, fit: 'inside' })
    .png()
    .toBuffer();
  const { width, height } = await sharp(png).metadata();
  await sharp({ create: { width: W, height: H, channels: 4, background: BLUE } })
    .composite([{ input: png, left: Math.round((W - width) / 2), top: Math.round((H - height) / 2) }])
    .png()
    .toFile(OUT);
  console.log(`og image written: ${path.relative(process.cwd(), OUT)} (${W}x${H})`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
