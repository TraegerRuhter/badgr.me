/** Every setting, found by searching for it, changed with its own control on the real screen, and put back. */
import * as core from '../../../packages/core/src/index.ts';
import { button, saved, start, tab, until } from './kit.mjs';
import { seed } from '../scripts/shots-seed.mjs';

const { DEFAULTS, DEPTHS, GROUPS, KEYS, REGISTRY } = core;
const ON_WEB = KEYS.filter((k) => !REGISTRY[k].on || REGISTRY[k].on === 'web');
const now = new Date('2026-12-14T19:05:00-08:00').getTime();

async function drive(page, row, key) {
  const d = REGISTRY[key];
  const opens = () => row.getByRole('button', { name: new RegExp(`^${d.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} `) }).first().click();
  switch (d.kind) {
    case 'toggle':
      return row.getByRole('switch').click();
    case 'number': {
      const more = row.getByRole('button', { name: /: more$/ });
      return (await more.isEnabled()) ? more.click() : row.getByRole('button', { name: /: less$/ }).click();
    }
    case 'pick': {
      const other = d.options.find((o) => o.value !== d.default);
      if (!(await row.getByRole('radio').count())) await opens();
      return row.getByRole('radio', { name: other.label, exact: true }).click();
    }
    case 'clock':
      await opens();
      return row.getByRole('radio', { name: '35 minutes', exact: true }).click();
    case 'numbers':
      await opens();
      return d.as === 'clock' ? row.getByRole('radio', { name: '35 minutes', exact: true }).click() : row.getByRole('button', { name: /1: more$/ }).click();
    case 'melody':
      await opens();
      return row.getByRole('radio', { name: 'Owl', exact: true }).click();
    case 'text': {
      const box = row.getByRole('textbox');
      await box.fill(d.check === 'url' ? 'https://example.test/api' : 'something');
      return box.blur();
    }
    case 'lines': {
      const box = row.getByRole('textbox');
      await box.fill('First line\nSecond line');
      return box.blur();
    }
    case 'zone':
      await opens();
      await row.getByRole('textbox').fill('tokyo');
      return row.getByRole('radio', { name: 'Asia/Tokyo' }).click();
  }
}

test(`all ${ON_WEB.length} settings change from the screen, and go back`, async ({ engine, assert, onEnd }) => {
  const { page, errors } = await start({ engine, now, onEnd, device: { viewport: { width: 700, height: 1100 } } });
  await tab(page, 'Settings');
  const find = page.getByLabel('Find a setting');
  const failed = [];
  for (const key of ON_WEB) {
    try {
      await find.fill(REGISTRY[key].label);
      const row = page.getByTestId(`set-${key}`);
      await row.waitFor({ timeout: 4_000 });
      await drive(page, row, key);
      const v = await until(`${key} saved`, async () => { const s = (await saved(page)).settings; return key in s.values && { v: s.values[key] }; }, 3_000);
      assert.notDeepEqual(v.v, DEFAULTS[key]);
      // Turning some of these on changes the page under us, so go back through the front door.
      await find.fill(REGISTRY[key].label);
      await row.getByRole('button', { name: /^Reset / }).click();
      await until(`${key} put back`, async () => !(key in (await saved(page)).settings.values), 3_000);
    } catch (e) {
      failed.push(`${key}: ${String(e.message).split('\n')[0].slice(0, 160)}`);
      await page.keyboard.press('Escape');
    }
  }
  assert.deepEqual(failed, []);
  assert.deepEqual(errors, []);
});

test('the burrow holds every setting exactly once', async ({ engine, assert, onEnd }) => {
  const { page } = await start({ engine, now, onEnd });
  await tab(page, 'Settings');
  for (const d of [2, 3, 4, 5]) {
    await page.getByTestId(`dig-${d}`).click();
    await page.getByRole('heading', { name: DEPTHS[d].name }).waitFor();
  }
  const groups = page.locator('[data-testid^="group-"]');
  for (let i = 0; i < (await groups.count()); i++) await groups.nth(i).click();
  await until('all open', async () => (await page.locator('[data-testid^="set-"]').count()) >= ON_WEB.length);
  const ids = await page.locator('[data-testid^="set-"]').evaluateAll((l) => l.map((x) => x.dataset.testid.slice(4)));
  assert.deepEqual([...ids].sort(), [...ON_WEB].sort());
  assert.ok(Object.keys(GROUPS).length > 10);
});

test('changed settings are counted, listed, and all put back at once, with undo', async ({ engine, assert, onEnd }) => {
  const { page } = await start({ engine, now, onEnd });
  await tab(page, 'Settings');
  await page.getByRole('switch', { name: 'Badgr me by default' }).click();
  await button(page, 'Badgr me every: more').click();
  await button(page, '2 changed').click();
  await page.getByTestId('set-nag.on').waitFor();
  await button(page, 'Put them all back').click();
  assert.deepEqual((await saved(page)).settings.values, {});
  await button(page, 'Undo').click();
  await until('undone', async () => Object.keys((await saved(page)).settings.values).length === 2);
});

test('holding a stepper keeps going, and typing a value works', async ({ engine, assert, onEnd }) => {
  const { page } = await start({ engine, now, onEnd, fakeClock: false });
  await tab(page, 'Settings');
  const more = button(page, 'Badgr me every: more');
  const box = await more.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(1_200);
  await page.mouse.up();
  const held = (await saved(page)).settings.values['nag.every'];
  assert.ok(held >= 20, `only got to ${held}`);
  await page.waitForTimeout(300);
  assert.equal((await saved(page)).settings.values['nag.every'], held, 'letting go counted as another press');
  await button(page, /^Badgr me every: .*Type a value/).click();
  await until('the old value is highlighted, ready to be typed over', () => page.evaluate(() => { const a = document.activeElement; return a?.tagName === 'INPUT' && a.value.length > 0 && a.selectionStart === 0 && a.selectionEnd === a.value.length; }));
  await page.keyboard.type('1h30');
  await page.keyboard.press('Enter');
  await until('typed', async () => (await saved(page)).settings.values['nag.every'] === 90);
});

test('holding a stepper to its end lets go of it there', async ({ engine, assert, onEnd }) => {
  const { page } = await start({ engine, now, onEnd, fakeClock: false });
  await tab(page, 'Settings');
  const less = button(page, 'Badgr me every: less');
  const box = await less.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await until('as low as it goes', async () => (await less.getAttribute('aria-disabled')) === 'true');
  await page.waitForTimeout(400);
  await page.mouse.up();
  // The key went dead under the finger. If it never heard the finger lift, it would pull the next one back down.
  await button(page, 'Badgr me every: more').click();
  const up = (await saved(page)).settings.values['nag.every'];
  await page.waitForTimeout(900);
  assert.equal((await saved(page)).settings.values['nag.every'], up, 'it was still being held');
});

test('the check-up says so when a setting of your own is why it is quiet, and puts it right', async ({ engine, assert, onEnd }) => {
  const doc = seed(now);
  doc.settings.values = { 'alerts.reminders': false, 'sound.volume': 0 };
  const { page } = await start({ engine, now, onEnd, doc });
  await tab(page, 'Settings');
  await button(page, 'Check-up').click();
  await page.getByText('Reminders are switched off').waitFor();
  assert.equal(await page.getByText('It will ring.').count(), 0);
  await button(page, 'Turn it on').first().click();
  await button(page, 'Turn it up').click();
  await until('both back', async () => Object.keys((await saved(page)).settings.values).length === 0);
  assert.equal(await page.getByText('Reminders are switched off').count(), 0);
});

test('putting back the last changed setting by hand leaves the list of changed ones', async ({ engine, assert, onEnd }) => {
  const { page } = await start({ engine, now, onEnd });
  await tab(page, 'Settings');
  await button(page, 'Badgr me every: more').click();
  await button(page, '1 changed').click();
  await button(page, /^Reset to .*Badgr me every/).click();
  await until('back on the page', () => button(page, 'Check-up').isVisible());
  assert.equal(await page.getByText('No setting for that.').count(), 0);
});
