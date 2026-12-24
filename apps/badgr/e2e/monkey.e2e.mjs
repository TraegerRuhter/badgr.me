/**
 * Presses anything it can find, types nonsense, goes back, reloads, and lets hours pass. It doesn't
 * know what any of it should do. It knows what must never happen.
 *   MONKEY=2000 SEED=7 node e2e/run.mjs chromium monkey
 */
import { cleanDoc } from '@alarmed/core';
import { PHONE, WIDE, start } from './kit.mjs';

const now = new Date('2026-12-14T19:05:00-08:00').getTime();
const M = 60_000;
const steps = Number(process.env.MONKEY ?? 220);
const seeds = process.env.SEED ? process.env.SEED.split(',').map(Number) : [11, 12];
const rng = (seed) => {
  let x = seed * 2654435761 >>> 0;
  return (n) => {
    x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0;
    return x % n;
  };
};
const WORDS = ['milk tomorrow 5pm', 'pills every day at 8 nag every 5 min', '', '🦡🦡🦡', 'a'.repeat(300), '-1', '99999999', '1h30', '0', 'every 2nd tuesday until june', '<b>bold</b>', '‮right to left', '7', 'http://', 'https://nowhere.example/api', '#home !!!', 'at 25:99', '3:99 pm on feb 31', 'tea 4 min'];
/** What can be pressed right now, as a person would see it: on top, and big enough to hit. */
const targets = (page) => page.evaluate(() => {
  const out = [];
  for (const el of document.querySelectorAll('[role="button"],[role="tab"],[role="checkbox"],[role="radio"],[role="switch"],button,input,textarea')) {
    if (el.closest('[aria-hidden="true"]') || el.getAttribute('aria-disabled') === 'true') continue;
    const b = el.getBoundingClientRect();
    const [x, y] = [b.left + b.width / 2, b.top + b.height / 2];
    if (b.width < 4 || b.height < 4 || x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue;
    const top = document.elementFromPoint(x, y);
    if (!top || !(el === top || el.contains(top) || top.contains(el))) continue;
    out.push({ x, y, what: `${el.getAttribute('role') ?? el.tagName.toLowerCase()} "${(el.getAttribute('aria-label') ?? el.textContent ?? '').slice(0, 40)}"`, types: /INPUT|TEXTAREA/.test(el.tagName) });
  }
  return out;
});

async function play({ engine, assert, onEnd, seed, device }) {
  const r = rng(seed);
  const { page, ctx, errors } = await start({ engine, now, onEnd, device });
  ctx.on('page', (p) => p !== page && void p.close().catch(() => {}));
  page.on('dialog', (d) => void d.dismiss().catch(() => {}));
  const did = [];
  const given = await page.evaluate(() => localStorage.getItem('badgr.doc.a'));
  page.on('framenavigated', (f) => f === page.mainFrame() && did.push(`  (now at ${f.url().replace(/^https?:..[^/]*/, '')})`));
  const story = () => `seed ${seed}, step ${did.length}:\n${did.slice(-14).join('\n')}`;
  try {
    await presses();
  } catch (e) {
    if (!String(e.message).includes('step ')) e.message += `\n${story()}`;
    throw e;
  }
  async function presses() {
    for (let i = 0; i < steps; i++) {
      const n = r(100);
      if (n < 74) {
        let all = await targets(page);
        // A sheet on its way up covers the page before anything on it can be reached.
        for (let k = 0; !all.length && k < 40; k++) {
          await page.waitForTimeout(100);
          all = await targets(page);
        }
        assert.ok(all.length, `nothing left to press. ${story()}`);
        const t = all[r(all.length)];
        did.push(t.what);
        if (t.types) {
          const word = WORDS[r(WORDS.length)];
          did.push(`  types "${word.slice(0, 30)}"`);
          await page.mouse.click(t.x, t.y);
          await page.keyboard.insertText(word);
          if (r(3) === 0) await page.keyboard.press('Enter');
        } else if (r(12) === 0) await page.mouse.dblclick(t.x, t.y);
        else await page.mouse.click(t.x, t.y, { delay: r(20) === 0 ? 700 : 0 });
      } else if (n < 80) {
        did.push('Escape');
        await page.keyboard.press('Escape');
      } else if (n < 85) {
        did.push('Back');
        // Let a sheet that's closing finish first. Two Backs at once would leave the app, as they should.
        await page.waitForTimeout(150);
        if (await page.evaluate(() => (history.state?.depth ?? 0) > 0)) await page.goBack().catch(() => {});
      } else if (n < 92) {
        const by = [M, 20 * M, 9 * 60 * M][r(3)];
        did.push(`${by / M} minutes pass`);
        await page.clock.fastForward(by);
      } else if (n < 95) {
        did.push('scrolls');
        await page.mouse.move(200, 500);
        await page.mouse.wheel(0, [400, -400, 2_000][r(3)]).catch(() => {});
      } else if (n < 98) {
        did.push('swipes');
        const y = 200 + r(500);
        await page.mouse.move(120, y);
        await page.mouse.down();
        await page.mouse.move(120 + (r(2) ? 1 : -1) * (40 + r(200)), y + r(30), { steps: 5 });
        await page.mouse.up();
      } else {
        did.push('reloads');
        // A sheet that's closing is on its way back through the browser's history, and that would call the reload off.
        await page.waitForTimeout(150);
        await page.reload();
        await page.waitForSelector('[role="tablist"],[role="navigation"],[role="alertdialog"]', { timeout: 15_000 }).catch(async (e) => {
          throw new Error(`it never came back: ${await page.evaluate(() => JSON.stringify({ html: document.getElementById('root')?.outerHTML.slice(0, 600), at: Date(), fonts: [...document.fonts].map((f) => f.status).join(), kept: Object.keys(localStorage).join() }))} ${errors.join('; ')} step ${story()}`, { cause: e });
        });
      }
      if (i % 5) continue;
      await page.waitForTimeout(120);
      // React Native's own remark when the map keeps the start of a touch to itself.
      assert.deepEqual(errors.filter((e) => !/Cannot record touch/.test(e)), [], story());
      const state = await page.evaluate(() => ({ raw: localStorage.getItem(`badgr.doc.${localStorage.getItem('badgr.head')}`), open: document.querySelectorAll('[role="dialog"]').length, depth: history.state?.depth ?? 0, dead: /Something broke|went wrong/i.test(document.body.innerText), odd: /\bNaN\b|\bundefined\b|Infinity|Invalid Date|\[object|(?<!\p{L})null(?!\p{L})/u.exec(document.body.innerText)?.[0] ?? '', moved: [document.scrollingElement, document.body, document.getElementById('root')].map((e) => [e.scrollLeft, e.scrollTop]).flat().filter(Boolean).length }));
      assert.ok(!state.dead, `it fell over. ${story()}`);
      assert.equal(state.odd, '', `it said something no person would. ${story()}`);
      assert.equal(state.moved, 0, `the whole page moved. ${story()}`);
      assert.equal(state.depth, state.open, `Back would close the wrong number of things. ${story()}`);
      if (state.raw === given) continue;
      const doc = JSON.parse(state.raw);
      assert.deepEqual(JSON.parse(JSON.stringify(cleanDoc(doc, Date.now()))), doc, `it saved something it wouldn't accept back. ${story()}`);
    }
  }
}
const size = (width, height) => ({ ...PHONE, viewport: { width, height } });
/** A phone, a desktop, a phone on its side, a tablet, and the smallest phone there is. */
const SCREENS = [WIDE, PHONE, size(874, 402), size(820, 1180), size(320, 568)];
for (const seed of seeds) test(`monkey ${seed}: ${steps} random presses and nothing breaks`, async (x) => play({ ...x, seed, device: SCREENS[seed % SCREENS.length] }));
