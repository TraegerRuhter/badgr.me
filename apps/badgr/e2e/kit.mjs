/** Serves the built app and opens it in a real browser with a made-up day already in it. */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { chromium, webkit } from 'playwright';
import { seed, store } from '../scripts/shots-seed.mjs';

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.wav': 'audio/wav', '.ttf': 'font/ttf', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.css': 'text/css' };
const DIST = new URL('../dist/', import.meta.url).pathname;

export function serve(port = 0) {
  const srv = createServer(async (req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
    try {
      const file = path === '/' ? 'index.html' : path.slice(1);
      const body = await readFile(join(DIST, file));
      res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' }).end(body);
    } catch {
      res.writeHead(404).end('no');
    }
  });
  return new Promise((ok) => srv.listen(port, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${srv.address().port}/`, stop: () => srv.close() })));
}

export const PHONE = { viewport: { width: 402, height: 874 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true };
export const WIDE = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 };

export async function start({ engine = 'chromium', device = PHONE, now, doc, storage, permissions = ['notifications'], ...more } = {}) {
  const site = await serve();
  const browser = await (engine === 'webkit' ? webkit : chromium).launch(engine === 'webkit' ? {} : { args: ['--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ ...device, timezoneId: 'America/Los_Angeles', locale: 'en-US', colorScheme: 'dark', ...(engine === 'webkit' ? {} : { permissions }), ...more });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`page: ${e.message}`));
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && errors.push(`${m.type()}: ${m.text()}`));
  if (now) await page.clock.install({ time: now });
  const first = storage ?? store(doc ?? seed(now ?? Date.now()));
  await page.addInitScript((kv) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    for (const [k, v] of Object.entries(kv)) localStorage.setItem(k, v);
  }, first);
  await page.goto(site.url);
  await page.waitForSelector('[role="tablist"],[role="navigation"]', { timeout: 15_000 });
  return { page, ctx, browser, errors, url: site.url, end: async () => { await browser.close(); site.stop(); } };
}
/** What the app has saved, straight from its storage. */
export const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem(`badgr.doc.${localStorage.getItem('badgr.head') ?? 'a'}`)));
