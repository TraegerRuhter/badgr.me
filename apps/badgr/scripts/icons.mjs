/** Draws every icon from the same lines as the badger in the app. Run through a browser: node scripts/icons.mjs <out dir> */
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import * as B from '../src/ui/badger.ts';

const OUT = process.argv[2] ?? '.';
const [CREAM, FUR, AMBER, NIGHT] = ['#f4f2ea', '#1b1c1f', '#f0a32f', '#141517'];
const face = (ears = FUR, edge = '') => `
  <path d="${B.EAR_LEFT}" fill="${ears}"/><path d="${B.EAR_RIGHT}" fill="${ears}"/>
  <path d="${B.EAR_TIP_LEFT}" fill="${CREAM}"/><path d="${B.EAR_TIP_RIGHT}" fill="${CREAM}"/>
  <path d="${B.HEAD}" fill="${CREAM}" ${edge}/>
  <path d="${B.MASK_LEFT}" fill="${FUR}"/><path d="${B.MASK_RIGHT}" fill="${FUR}"/>
  <path d="${B.CHEEK_LEFT}" fill="${CREAM}"/><path d="${B.CHEEK_RIGHT}" fill="${CREAM}"/>
  <path d="${B.NOSE}" fill="${FUR}"/>
  <path d="${B.EYES[2]}" fill="${CREAM}"/><g transform="${B.mirror}"><path d="${B.EYES[2]}" fill="${CREAM}"/></g>`;
/** `size` = how much of the square the face takes. It sits a hair low, where faces look centred. */
const icon = (size, bg) => {
  const s = size / 100;
  const at = (100 - size) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="${bg}"/><g transform="translate(${at} ${at + 0.5}) scale(${s})">${face()}</g></svg>`;
};
const round = icon(84, AMBER).replace('<rect width="100" height="100"', '<rect width="100" height="100" rx="22"');
/** Android's status bar only keeps the outline, so this one is a cut-out. */
const badge = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><mask id="m"><path d="${B.HEAD}" fill="#fff"/><path d="${B.MASK_LEFT}"/><path d="${B.MASK_RIGHT}"/><path d="${B.CHEEK_LEFT}" fill="#fff"/><path d="${B.CHEEK_RIGHT}" fill="#fff"/><path d="${B.NOSE}"/><path d="${B.EYES[2]}" fill="#fff"/><g transform="${B.mirror}"><path d="${B.EYES[2]}" fill="#fff"/></g></mask></defs><path d="${B.EAR_LEFT}" fill="#fff"/><path d="${B.EAR_RIGHT}" fill="#fff"/><rect width="100" height="100" fill="#fff" mask="url(#m)"/></svg>`;
const splash = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${face(FUR)}</svg>`;

const files = [
  ['public/icon-192.png', round, 192], ['public/icon-512.png', round, 512], ['public/icon-mask.png', icon(66, AMBER), 512], ['public/apple-touch-icon.png', icon(80, AMBER), 180],
  ['public/badge.png', badge, 96], ['public/favicon-32.png', round, 32], ['assets/icon.png', icon(80, AMBER), 1024], ['assets/splash.png', splash, 600],
];
const browser = await chromium.launch();
for (const [name, svg, px] of files) {
  const page = await browser.newPage({ viewport: { width: px, height: px } });
  await page.setContent(`<style>*{margin:0}svg{display:block;width:${px}px;height:${px}px}</style>${svg}`);
  const png = await page.screenshot({ omitBackground: true });
  mkdirSync(`${OUT}/${name.split('/')[0]}`, { recursive: true });
  writeFileSync(`${OUT}/${name}`, png);
  await page.close();
}
writeFileSync(`${OUT}/public/favicon.svg`, round);
await browser.close();
console.log(`${files.length + 1} icons, night is ${NIGHT}`);
