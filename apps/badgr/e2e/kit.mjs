/** Serves the built app and opens it in a real browser with a made-up day already in it. */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { chromium, webkit } from 'playwright';
import { seed, store } from '../scripts/shots-seed.mjs';

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.wav': 'audio/wav', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.css': 'text/css' };
const DIST = process.env.BADGR_DIST ?? new URL('../dist/', import.meta.url).pathname;

/** `change` may hand back something else for a path, to play an older or a newer site. */
export function serve(port = 0, change = (_file, body) => body) {
  const srv = createServer(async (req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
    try {
      const file = path === '/' ? 'index.html' : path.slice(1);
      const body = change(file, await readFile(join(DIST, file)));
      res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' }).end(body);
    } catch {
      res.writeHead(404).end('no');
    }
  });
  return new Promise((ok) => srv.listen(port, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${srv.address().port}/`, stop: () => srv.close() })));
}

export const PHONE = { viewport: { width: 402, height: 874 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true };
export const WIDE = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 };

/** The server on this machine, for sync and push. On any port that's free: two engines are often tested side by side. */
export async function home(data, env = {}) {
  const { spawn } = await import('node:child_process');
  const { createServer } = await import('node:net');
  const port = await new Promise((ok) => {
    const s = createServer().listen(0, () => { const { port } = s.address(); s.close(() => ok(port)); });
  });
  const child = spawn(process.execPath, ['--experimental-strip-types', '--no-warnings', new URL('../../../services/home/src/index.ts', import.meta.url).pathname], { env: { ...process.env, PORT: String(port), BADGR_DATA: data, ...env }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((ok, no) => {
    child.stdout.once('data', ok);
    child.once('exit', () => no(new Error('the home server stopped')));
  });
  return { url: `http://127.0.0.1:${port}`, stop: async () => child.kill() };
}

export async function start({ engine = 'chromium', device = PHONE, now, doc, storage, site, url = '', onEnd, permission = 'granted', fakeClock = true, ...more } = {}) {
  const own = site ? null : await serve();
  const at = site ?? own;
  const browser = await (engine === 'webkit' ? webkit : chromium).launch(engine === 'webkit' ? {} : { args: ['--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ ...device, timezoneId: 'America/Los_Angeles', locale: 'en-US', colorScheme: 'dark', serviceWorkers: 'block', ...more });
  const end = async () => {
    await browser.close();
    own?.stop();
  };
  onEnd?.(end);
  const errors = [];
  const watch = (page) => {
    page.on('pageerror', (e) => errors.push(`page: ${e.message}`));
    page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/Failed to load resource|tile.openstreetmap|Service Worker registration blocked/.test(m.text()) && errors.push(`${m.type()}: ${m.text()}`));
  };
  // No test may lean on the real internet, and none should pester OpenStreetMap.
  await ctx.route(/openstreetmap\.org/, (r) => (r.request().url().includes('/search') ? r.fulfill({ json: [{ display_name: 'Corner Shop, 5 High St, Town', name: 'Corner Shop', lat: '45.52', lon: '-122.67' }] }) : r.request().url().includes('/reverse') ? r.fulfill({ json: { display_name: '7 Side St, Town' } }) : r.fulfill({ status: 204, body: '' })));
  const first = storage === null ? {} : (storage ?? store(doc ?? seed(now ?? Date.now())));
  await ctx.addInitScript(([kv, may]) => {
    if (may !== null && 'Notification' in window) Object.defineProperty(Notification, 'permission', { configurable: true, get: () => may });
    if (localStorage.getItem('seeded')) return;
    for (const [k, v] of Object.entries(kv)) localStorage.setItem(k, v);
    localStorage.setItem('seeded', '1');
  }, [first, permission]);
  const open = async (path = url) => {
    const page = await ctx.newPage();
    watch(page);
    if (now && fakeClock) await page.clock.install({ time: now });
    await page.goto(at.url + path);
    await page.waitForSelector('[role="tablist"],[role="navigation"],[role="alertdialog"]', { timeout: 20_000 });
    return page;
  };
  const page = await open();
  return { page, ctx, browser, errors, open, url: at.url, site: at, end };
}
/** What the app has saved, straight from its storage. */
export const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem(`badgr.doc.${localStorage.getItem('badgr.head') ?? 'a'}`)));
export const button = (page, name, o = {}) => page.getByRole('button', { name, ...o });
/** The tabs say how many are late or going, after their name. */
export const tab = (page, name) => page.getByRole('tab', { name: new RegExp(`^${name}(,|$)`) }).first().click();
/** Opens the "new" sheet and waits for it to finish sliding up. A robot that taps sooner presses one spot and lets go of another. */
export async function add(page) {
  await page.getByTestId('add').click();
  await arrived(page);
}
export const arrived = (page) => until('the sheet is all the way up', () => page.evaluate(() => { const d = [...document.querySelectorAll('[role="dialog"]')].at(-1)?.getBoundingClientRect(); return d && d.height > 0 && d.bottom <= innerHeight + 0.5; }));
/** A person's eye: waits until something is so, and says what it was if it never is. */
export async function until(what, f, ms = 6_000) {
  const end = Date.now() + ms;
  let last;
  for (;;) {
    try {
      last = await f();
      if (last) return last;
    } catch (e) {
      last = e.message;
    }
    if (Date.now() > end) throw new Error(`never happened: ${what} (last: ${JSON.stringify(last)?.slice(0, 300)})`);
    await new Promise((ok) => setTimeout(ok, 60));
  }
}
