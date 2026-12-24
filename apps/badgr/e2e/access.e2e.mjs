/** Can everyone use it? axe looks at every screen, in the dark and on paper, and small targets are measured. */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { PHONE, WIDE, add, button, saved, start, tab, until } from './kit.mjs';
import { seed } from '../scripts/shots-seed.mjs';

const AXE = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const now = new Date('2026-12-14T19:05:00-08:00').getTime();

const look = (page) => page.evaluate(async () => {
  const r = await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'], rules: { 'label-content-name-mismatch': { enabled: false } } });
  // axe's own version of this trips over line breaks. The point is that saying what you see works:
  // the first words on a control have to be in its name.
  const flat = (x) => x.toLowerCase().replace(/[^\p{L}\p{N}−+]+/gu, ' ').trim();
  const unsaid = [...document.querySelectorAll('[role][aria-label]')].filter((e) => /^(button|tab|radio|checkbox|switch)$/.test(e.getAttribute('role')) && e.offsetParent && !e.closest('[aria-hidden=true]')).map((e) => {
    const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
    let first = '';
    while (!flat(first) && w.nextNode()) first = w.currentNode.data;
    return /[\p{L}\p{N}]/u.test(first) && !flat(e.getAttribute('aria-label')).includes(flat(first)) ? `shows "${first}" but is called "${e.getAttribute('aria-label')}"` : null;
  }).filter(Boolean);
  const small = [...document.querySelectorAll('[role=button],[role=switch],[role=checkbox],[role=radio],[role=tab],a[href]')]
    .filter((e) => e.offsetParent && !e.closest('[aria-hidden=true]') && !e.closest('.leaflet-container'))
    .map((e) => ({ e, b: e.getBoundingClientRect() })).filter(({ b }) => b.width && (b.width < 24 || b.height < 24)).map(({ e, b }) => `${e.getAttribute('aria-label')} ${Math.round(b.width)}x${Math.round(b.height)}`);
  const wide = document.documentElement.scrollWidth > innerWidth + 1 ? [`page is ${document.documentElement.scrollWidth} wide`] : [];
  return [...r.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => `${n.html.slice(0, 140)} ${n.any[0]?.message ?? ''}`).join(' | ')}`), ...small, ...wide, ...unsaid];
});

for (const [mode, device] of [['dark', PHONE], ['light', PHONE], ['dark', WIDE], ['light', WIDE]]) {
  test(`every screen passes axe, ${mode}${device === WIDE ? ', on a big screen' : ''}`, async ({ engine, assert, onEnd }) => {
    const doc = seed(now);
    doc.settings.values = { 'look.mode': mode };
    const { page } = await start({ engine, now, onEnd, doc, device });
    await page.addInitScript(AXE);
    await page.evaluate(AXE);
    const found = {};
    const check = async (name) => {
      await page.waitForTimeout(450);
      const l = await look(page);
      if (l.length) found[name] = l;
    };
    await check('list');
    await button(page, /^Take the trash/).click();
    await check('drawer');
    await add(page);
    await page.getByLabel('Title').fill('Dentist tomorrow 9am every month');
    await page.getByTestId('more').click();
    await button(page, /^Repeat /).click();
    await check('editor');
    await page.keyboard.press('Escape');
    await page.getByRole('tab', { name: 'Done' }).click();
    await check('done');
    await tab(page, 'Places');
    await check('places');
    await tab(page, 'Timers');
    await button(page, /^Stretching/).first().click();
    await check('timers');
    await add(page);
    await check('timer editor');
    await page.keyboard.press('Escape');
    await tab(page, 'Settings');
    for (const d of [2, 3, 4, 5]) await page.getByTestId(`dig-${d}`).click();
    for (const g of await page.locator('[data-testid^="group-"]').all()) await g.click();
    await check('settings');
    for (const name of ['Check-up', 'Categories', 'Backups', 'Sync', 'Move', 'Help']) {
      await button(page, name, { exact: true }).click();
      await check(name);
      await page.keyboard.press('Escape');
    }
    assert.equal(JSON.stringify(found, null, 1), '{}');
  });
}

test('arrows go through a group of choices, and round the end', async ({ engine, assert, onEnd }) => {
  const { page } = await start({ engine, now, onEnd, fakeClock: false });
  const on = () => page.evaluate(() => { const e = document.activeElement; return [e.getAttribute('aria-label') ?? e.textContent, e.getAttribute('aria-checked') ?? e.getAttribute('aria-selected')]; });
  await page.getByTestId('add').click();
  await page.getByRole('radio', { name: '5m, Badgr every 5 min' }).focus();
  await page.keyboard.press('ArrowRight');
  await until('the next one is chosen', async () => (await on()).join() === '15m, Badgr every 15 min,true');
  for (const [key, name] of [['ArrowLeft', '5m'], ['ArrowUp', '1m'], ['ArrowLeft', 'Off'], ['ArrowLeft', '1h'], ['ArrowDown', 'Off']]) {
    await page.keyboard.press(key);
    await until(`${key} to ${name}`, async () => { const [label, is] = await on(); return label.startsWith(name) && is === 'true'; });
  }
  await page.getByTestId('close').click();
  await page.getByRole('tab', { name: /^Reminders/ }).focus();
  await page.keyboard.press('ArrowRight');
  await page.getByRole('heading', { name: 'Places', level: 1 }).waitFor();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await page.getByRole('heading', { name: 'Settings', level: 1 }).waitFor();
  assert.equal((await on())[0], 'Settings');
});

test('the ringing screen passes axe, and at 150% text nothing falls off', async ({ engine, assert, onEnd }) => {
  const doc = seed(now);
  doc.reminders = [{ ...doc.reminders[2], dueAt: new Date(now + 60_000).toISOString() }];
  doc.settings.values = { 'look.size': 1.5 };
  const { page } = await start({ engine, now, onEnd, doc, device: { viewport: { width: 375, height: 667 } } });
  await page.clock.runFor(61_000);
  await page.getByRole('alertdialog').waitFor();
  await page.evaluate(AXE);
  assert.deepEqual(await look(page), []);
  const box = await page.getByTestId('ring-done').boundingBox();
  assert.ok(box.y + box.height <= 667, 'Done is off the bottom');
  await page.getByTestId('ring-done').click();
  assert.ok((await saved(page)).reminders[0].completedAt);
});

test('a big screen: what rings next is up in large letters, and opening something moves nothing', async ({ engine, assert, onEnd }) => {
  const { page } = await start({ engine, now, onEnd, device: WIDE });
  await page.evaluate(AXE);
  const board = page.getByRole('complementary', { name: 'What rings next' });
  await board.getByText('Rings next').waitFor();
  assert.deepEqual(await look(page), []);
  const rings = await board.getByRole('button').evaluateAll((l) => l.map((e) => e.getAttribute('aria-label')));
  assert.ok(rings.includes('Rings Today 7:30 PM, Switch the laundry'), rings.join('\n'));
  // The made-up day is laid out by the clock of whoever runs this, so not always tomorrow in Los Angeles.
  assert.ok(rings.some((x) => /^Rings (Tomorrow|Wednesday) [\d:]+ [AP]M, Pack lunches$/.test(x)), rings.join('\n'));
  const row = button(page, /^Switch the laundry/).first();
  const was = await row.boundingBox();
  await board.getByRole('button', { name: /Switch the laundry$/ }).click();
  await page.getByRole('dialog', { name: 'Edit reminder' }).waitFor();
  assert.equal(await board.count(), 0);
  assert.deepEqual(await row.boundingBox(), was, 'the list moved');
  await page.keyboard.press('Escape');
  await board.waitFor();
  // Done with it, and it's off the board.
  await page.getByRole('checkbox', { name: /Switch the laundry/ }).first().click();
  await until('off the board', async () => (await board.getByRole('button', { name: /Switch the laundry$/ }).count()) === 0);
});
