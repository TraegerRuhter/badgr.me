/** The ways people really use things: twice, in a hurry, in two tabs, half way through something else. */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { add, arrived, button, home, saved, serve, start, tab, until } from './kit.mjs';

const now = new Date('2026-12-14T19:05:00-08:00').getTime();
const M = 60_000;
const H = 60 * M;
const D = 24 * H;
const iso = (t) => new Date(t).toISOString();
const row = (id, title, at, more = {}) => ({ id, title, createdAt: iso(now), updatedAt: iso(now), dueAt: at === null ? null : iso(at), ...more });
const doc = (reminders, more = {}) => ({ v: 2, reminders, timers: [], places: [], settings: { values: { 'nag.on': false }, at: {} }, ...more });
const get = async (page, id) => (await saved(page)).reminders.find((r) => r.id === id);
const dialog = (page, name) => page.getByRole('dialog', name ? { name } : {});
const edit = async (page, title) => {
  await button(page, new RegExp(`^${title}`)).click();
  await button(page, 'Edit', { exact: true }).click();
  await arrived(page);
};
/** Another tab, or another device, says something new. */
const elsewhere = (page, change, tell = true) => page.evaluate(([src, tell]) => {
  const h = localStorage.getItem('badgr.head');
  const d = JSON.parse(localStorage.getItem(`badgr.doc.${h}`));
  new Function('d', 'stamp', src)(d, new Date().toISOString());
  const o = h === 'a' ? 'b' : 'a';
  const v = JSON.stringify(d);
  localStorage.setItem(`badgr.doc.${o}`, v);
  localStorage.setItem('badgr.head', o);
  if (tell) dispatchEvent(new StorageEvent('storage', { key: `badgr.doc.${o}`, newValue: v }));
}, [change, tell]);

test('one sheet can lead to another, and Back still closes them one at a time', async ({ engine, assert, onEnd }) => {
  const { page, errors } = await start({ engine, now, onEnd, fakeClock: false, doc: doc([row('a', 'Milk', now + D, { notes: 'two' })]) });
  await button(page, /^Milk/).click();
  await button(page, 'Notes', { exact: true }).click();
  await arrived(page);
  await button(page, 'Edit all of it').click();
  await dialog(page, 'Edit reminder').waitFor();
  await page.waitForTimeout(500);
  assert.equal(await dialog(page, 'Edit reminder').count(), 1, 'it closed again by itself');
  await button(page, 'Copy', { exact: true }).last().click();
  await dialog(page, 'New reminder').waitFor();
  await page.waitForTimeout(500);
  assert.equal(await dialog(page).count(), 1);
  await page.goBack();
  await until('closed', async () => (await dialog(page).count()) === 0);
  assert.equal(new URL(page.url()).hash, '');
  // The tab changed while a sheet was up. The address has to say so once it's down.
  await tab(page, 'Timers');
  await until('address', () => new URL(page.url()).hash === '#timers');
  assert.deepEqual(errors, []);
});

test('leaving an editor by Back offers your changes back, as the cross does', async ({ engine, assert, onEnd }) => {
  const { page } = await start({ engine, now, onEnd, fakeClock: false, doc: doc([row('a', 'Milk', now + D)]) });
  await edit(page, 'Milk');
  await page.getByLabel('Title').fill('Oat milk');
  await page.goBack();
  await button(page, 'Bring it back').click();
  await arrived(page);
  assert.equal(await page.getByLabel('Title').inputValue(), 'Oat milk');
  // And thrown away a second time, it still can be.
  await page.getByTestId('close').click();
  await button(page, 'Bring it back').click();
  await arrived(page);
  await page.getByTestId('save').click();
  await until('saved', async () => (await get(page, 'a')).title === 'Oat milk');
});

test('Back from the second step of a sheet goes to the first', async ({ engine, assert, onEnd }) => {
  const { page } = await start({ engine, now, onEnd, fakeClock: false, doc: doc([]) });
  await tab(page, 'Settings');
  await button(page, 'Sync', { exact: true }).click();
  await page.getByTestId('have-vault').click();
  await dialog(page, 'Join a vault').waitFor();
  await page.goBack();
  await dialog(page, 'Sync').waitFor();
  await page.goBack();
  await until('closed', async () => (await dialog(page).count()) === 0);
  assert.equal(new URL(page.url()).hash, '#settings');
});

test('two quick taps on the tick finish it once', async ({ engine, assert, onEnd }) => {
  const daily = { repeat: { unit: 'day' } };
  const { page } = await start({ engine, now, onEnd, fakeClock: false, doc: doc([row('a', 'Pills', now - H, daily), row('b', 'Plants', now - H, daily), row('c', 'Cat', now - H, daily)]) });
  const at = await page.getByRole('checkbox', { name: 'Finish Plants' }).boundingBox();
  for (let i = 0; i < 4; i++) {
    await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
    await page.waitForTimeout(70);
  }
  await page.waitForTimeout(400);
  assert.equal((await get(page, 'b')).doneCount, 1);
});

test('the list of what was missed finishes each thing once', async ({ engine, assert, onEnd }) => {
  const due = now - 3 * H;
  const { page } = await start({ engine, now, onEnd, doc: doc([row('a', 'Pills', due, { repeat: { unit: 'day' } }), row('b', 'Bins', due), row('c', 'Drink water', due, { repeat: { unit: 'day', auto: true } })]), storage: { 'badgr.head': 'a', 'badgr.seen': String(due - M), 'badgr.doc.a': JSON.stringify(doc([row('a', 'Pills', due, { repeat: { unit: 'day' } }), row('b', 'Bins', due), row('c', 'Drink water', due, { repeat: { unit: 'day', auto: true } })])) } });
  await button(page, 'See').click();
  await arrived(page);
  // One that ticks itself off rang too, and it says so.
  await dialog(page).getByText('Drink water').waitFor();
  await dialog(page).getByText(/Taken care of/).waitFor();
  await button(dialog(page), 'Done', { exact: true }).first().click();
  await button(dialog(page), 'Done', { exact: true }).first().click();
  await until('both done', async () => (await get(page, 'a')).doneCount === 1 && (await get(page, 'b')).completedAt);
  assert.equal((await get(page, 'a')).dueAt, iso(due + D));
  assert.equal(await dialog(page).getByText(/late/).count(), 0);
});

test('saving a new name keeps what happened while you were typing', async ({ engine, assert, onEnd }) => {
  // Told about it, or not yet.
  for (const tell of [true, false]) {
    const { page, end } = await start({ engine, now, onEnd, doc: doc([row('a', 'Pills', now - M, { repeat: { unit: 'day' } })]) });
    await edit(page, 'Pills');
    await elsewhere(page, `Object.assign(d.reminders[0], { dueAt: '${iso(now - M + D)}', slotAt: '${iso(now - M + D)}', doneCount: 1, updatedAt: '${iso(now + 1)}' })`, tell);
    await page.getByLabel('Title').fill('Pills with food');
    await page.getByTestId('save').click();
    const r = await until('saved', async () => { const x = await get(page, 'a'); return x.title === 'Pills with food' && x; });
    assert.equal(r.dueAt, iso(now - M + D), 'it was put back to today');
    assert.equal(r.doneCount, 1);
    await end();
  }
});

test('Done in the editor takes what you changed with it', async ({ engine, assert, onEnd }) => {
  const { page } = await start({ engine, now, onEnd, doc: doc([row('a', 'Pills', now - M, { repeat: { unit: 'day' } })]) });
  await edit(page, 'Pills');
  await page.getByLabel('Title').fill('Vitamins');
  await button(dialog(page), 'Done', { exact: true }).click();
  const r = await until('done', async () => { const x = await get(page, 'a'); return x.doneCount === 1 && x; });
  assert.equal(r.title, 'Vitamins');
});

test('something thrown out elsewhere closes the notes that were open on it', async ({ engine, onEnd }) => {
  const { page } = await start({ engine, now, onEnd, fakeClock: false, doc: doc([row('a', 'Milk', now + D, { notes: 'two' }), row('b', 'Eggs', now + D)]) });
  await button(page, /^Milk/).click();
  await button(page, 'Notes', { exact: true }).click();
  await arrived(page);
  await elsewhere(page, 'Object.assign(d.reminders[0], { deletedAt: stamp, updatedAt: stamp })');
  await until('closed', async () => (await dialog(page).count()) === 0);
  await button(page, /^Eggs/).click();
  await button(page, 'Edit', { exact: true }).waitFor();
});

test('"All" means all of what the search shows', async ({ engine, assert, onEnd }) => {
  const { page } = await start({ engine, now, onEnd, fakeClock: false, doc: doc([row('a', 'Milk', now + D), row('b', 'Eggs', now + D), row('c', 'Oat milk', now + 2 * D)]) });
  await button(page, 'Search', { exact: true }).click();
  await page.getByRole('textbox', { name: 'Search' }).fill('milk');
  await until('found', async () => (await button(page, /^Eggs/).count()) === 0);
  await button(page, /^Milk/).click({ delay: 600 });
  await button(page, 'All', { exact: true }).click();
  await page.getByText('2 picked').waitFor();
  await button(page, 'Delete', { exact: true }).click();
  await until('deleted', async () => (await get(page, 'a')).deletedAt && (await get(page, 'c')).deletedAt);
  assert.equal((await get(page, 'b')).deletedAt, null, 'it took one you could not see');
});

test('+ on a queue lengthens the step you are on', async ({ engine, onEnd }) => {
  const steps = [{ id: 'x', title: 'Plank', seconds: 60 }, { id: 'y', title: 'Rest', seconds: 60 }];
  const { page } = await start({ engine, now, onEnd, doc: { ...doc([]), timers: [{ id: 't', title: 'Workout', kind: 'queue', steps, createdAt: iso(now), updatedAt: iso(now), run: { startedAt: now, bankedMs: 0, addedMs: 0 } }] } });
  await tab(page, 'Timers');
  await page.getByText('Workout: Plank').click();
  await button(page, '+1 min', { exact: true }).click();
  await until('longer', async () => (await page.getByRole('timer').first().innerText()).startsWith('1:5'));
  await page.clock.runFor(105_000);
  await page.getByText('Workout: Plank').waitFor();
  await page.clock.runFor(17_000);
  await page.getByText('Workout: Rest').waitFor();
  await until('its own minute', async () => /^0:5/.test(await page.getByRole('timer').first().innerText()));
});

test('half a list item, half a number, and Save', async ({ engine, assert, onEnd }) => {
  const { page } = await start({ engine, now, onEnd, fakeClock: false, doc: doc([row('a', 'Shop', now + D, { notes: '- [ ] eggs' })]) });
  await edit(page, 'Shop');
  await button(dialog(page), /^Notes/).click();
  await page.getByLabel('Add an item').fill('milk');
  // By the keyboard, so the box is never left.
  await page.evaluate(() => document.querySelector('[data-testid="save"]').click());
  await until('both', async () => (await get(page, 'a')).notes === '- [ ] eggs\n- [ ] milk');
  assert.ok(true);
});

test('two tabs, writing at once, lose nothing', async ({ engine, assert, onEnd }) => {
  const { page, open } = await start({ engine, now, onEnd, fakeClock: false, doc: doc([]) });
  const other = await open();
  const type = async (p, title) => {
    await add(p);
    await p.getByLabel('Title').fill(title);
    await p.getByTestId('save').click();
    await until('closed', async () => (await dialog(p).count()) === 0);
  };
  for (let i = 0; i < 4; i++) await Promise.all([type(page, `Left ${i} tomorrow`), type(other, `Right ${i} tomorrow`)]);
  await until('all eight, in both', async () => {
    for (const p of [page, other]) if ((await saved(p)).reminders.filter((r) => !r.deletedAt).length !== 8) return false;
    return (await button(page, /^(Left|Right) \d/).count()) === 8 && (await button(other, /^(Left|Right) \d/).count()) === 8;
  });
  // Both copies on the disk are whole.
  for (const x of ['a', 'b']) assert.ok(JSON.parse(await page.evaluate((k) => localStorage.getItem(k), `badgr.doc.${x}`)).v === 2);
});

test('no room to save: it says so, and catches up when there is', async ({ engine, assert, onEnd }) => {
  const { page } = await start({ engine, now, onEnd, fakeClock: false, doc: doc([]) });
  await page.evaluate(() => {
    const real = Storage.prototype.setItem;
    window.full = true;
    Storage.prototype.setItem = function (k, v) {
      if (window.full && k.startsWith('badgr.doc')) throw new DOMException('full', 'QuotaExceededError');
      return real.call(this, k, v);
    };
  });
  await add(page);
  await page.getByLabel('Title').fill('Buy a bigger phone');
  await page.getByTestId('save').click();
  await page.getByText('There’s no room to save').waitFor();
  await page.evaluate(() => { window.full = false; });
  await page.getByRole('checkbox', { name: 'Finish Buy a bigger phone' }).click();
  await until('saved after all', async () => (await saved(page)).reminders.length === 1);
  await until('no longer says so', async () => (await page.getByText('There’s no room to save').count()) === 0);
  assert.ok(true);
});

test('everything erased is really gone from this device', async ({ engine, assert, onEnd }) => {
  const secret = 'Visit the parole officer';
  const { page } = await start({ engine, now, onEnd, fakeClock: false, doc: doc([row('a', secret, now + D, { notes: 'at 14 Elm' })]) });
  await page.evaluate((x) => localStorage.setItem('alarmed.v1', x), secret);
  await tab(page, 'Settings');
  await button(page, 'Backups', { exact: true }).click();
  await arrived(page);
  await page.getByTestId('backup-now').click();
  await page.getByText(/made by hand/).waitFor();
  await page.getByTestId('close').click();
  for (let d = 2; d <= 5; d++) await page.getByTestId(`dig-${d}`).click();
  await page.getByRole('textbox', { name: 'Type ERASE' }).fill('ERASE');
  await button(page, 'Erase it all').click();
  await page.getByText('Clean burrow').waitFor();
  const left = await page.evaluate(async () => {
    const big = await new Promise((ok) => { const r = indexedDB.open('badgr', 1); r.onsuccess = () => { const q = r.result.transaction('big').objectStore('big').getAll(); q.onsuccess = () => ok(q.result); }; });
    return JSON.stringify([Object.entries(localStorage), big]);
  });
  assert.ok(!left.includes('parole') && !left.includes('14 Elm'), 'some of it is still there');
});

/** The real push service isn't there in a test, so its part is played: everything on this side of it is real. */
const fake = () => {
  const keys = { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' };
  const sub = { endpoint: 'https://fcm.googleapis.com/fcm/send/test', options: {}, toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/test', keys }) };
  const reg = { pushManager: { getSubscription: async () => sub, subscribe: async () => sub }, getNotifications: async () => [] };
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { ready: Promise.resolve(reg), getRegistration: async () => reg, register: async () => reg, addEventListener: () => {}, controller: null } });
};

test('a page of notes does not stop the alarms being handed over', async ({ assert, onEnd }) => {
  const site = await serve();
  const server = await home(mkdtempSync(join(tmpdir(), 'badgr-home-')), { BADGR_ORIGINS: site.url.slice(0, -1) });
  const long = 'A very long recipe, step by step. '.repeat(400);
  const t = Date.now();
  const { page } = await start({ engine: 'chromium', now: t, onEnd, site, fakeClock: false, doc: { ...doc([row('a', 'Dinner', t + 2 * H, { notes: long }), row('b', 'Pills', t + 3 * H)]), settings: { values: { 'nag.on': false, 'sync.url': server.url, 'voice.notes': 'notes' }, at: {} } }, storage: null });
  onEnd(server.stop);
  onEnd(site.stop);
  const ctx = page.context();
  await ctx.addInitScript(fake);
  await page.evaluate((d) => { localStorage.clear(); localStorage.setItem('seeded', '1'); localStorage.setItem('badgr.head', 'a'); localStorage.setItem('badgr.doc.a', d); }, JSON.stringify({ ...doc([row('a', 'Dinner', t + 2 * H, { notes: long }), row('b', 'Pills', t + 3 * H)]), settings: { values: { 'nag.on': false, 'sync.url': server.url, 'voice.notes': 'notes' }, at: {} } }));
  const sent = page.waitForResponse((r) => r.url().endsWith('/push') && r.request().method() === 'PUT');
  await page.reload();
  const r = await sent;
  assert.equal(r.status(), 200);
  const { alarms } = r.request().postDataJSON();
  assert.equal(alarms.length, 2);
  assert.ok(alarms.every((a) => a.data.length < 3_600), 'too long for a push');
  await until('it says so', async () => {
    await tab(page, 'Settings');
    await button(page, 'Check-up').click();
    await page.getByText('Rings when badgr.me is closed').waitFor({ timeout: 3_000 });
    return true;
  });
}, 'chromium');

test('opens on whatever is left in its storage', async ({ engine, assert, onEnd }) => {
  const good = JSON.stringify(doc([row('a', 'Milk', now + D), row('b', 'At the shop', null, { place: { placeId: 'p', trigger: 'arrive', again: false, firedAt: null } })], { places: [{ id: 'p', name: 'Shop', lat: 45.5, lng: -122.6, radius: 150 }] }));
  const side = ['badgr.seen', 'badgr.where', 'badgr.fresh', 'badgr.snaps', 'badgr.folded', 'badgr.synced', 'badgr.pushed', 'badgr.rotated'];
  for (const junk of ['null', '[]', '{}', '5', '"x"', '{"a":', '', '-1', '[null,1,{"id":7}]', '{"a":null,"p":null}']) {
    const { page, errors, end } = await start({ engine, now, onEnd, geolocation: { latitude: 45.5, longitude: -122.6 }, permissions: ['geolocation'], storage: { 'badgr.head': 'a', 'badgr.doc.a': good, ...Object.fromEntries(side.map((k) => [k, junk])) } });
    await button(page, /^Milk/).waitFor();
    for (const name of ['Places', 'Timers', 'Settings']) await tab(page, name);
    await button(page, 'Backups', { exact: true }).click();
    await dialog(page, 'Backups').waitFor();
    await page.clock.runFor(2 * M);
    assert.deepEqual(errors, [], `with ${junk}`);
    await end();
  }
  // Half a write: the newest copy is cut off, the one before it is whole.
  const { page } = await start({ engine, now, onEnd, storage: { 'badgr.head': 'b', 'badgr.doc.a': good, 'badgr.doc.b': good.slice(0, 200) } });
  await button(page, /^Milk/).waitFor();
  await page.getByRole('checkbox', { name: 'Finish Milk' }).click();
  await until('mended', async () => (await get(page, 'a')).completedAt);
});

test('opening a sheet never moves the page behind it', async ({ engine, assert, onEnd }) => {
  const { page } = await start({ engine, now, onEnd, fakeClock: false, doc: doc([row('a', 'Behind', now + D)]) });
  // The title takes the focus while the sheet is still below the screen, and a browser goes to look at what has the focus.
  const moved = await page.evaluate(async () => {
    const tabs = document.querySelector('[role="tablist"]');
    const at = tabs.getBoundingClientRect().top;
    let most = 0;
    let on = true;
    const look = () => {
      most = Math.max(most, scrollY, document.getElementById('root').scrollTop, Math.abs(tabs.getBoundingClientRect().top - at));
      if (on) requestAnimationFrame(look);
    };
    document.querySelector('[data-testid="add"]').click();
    look();
    await new Promise((ok) => setTimeout(ok, 600));
    on = false;
    return { most, typing: document.activeElement?.getAttribute('aria-label') };
  });
  assert.deepEqual(moved, { most: 0, typing: 'Title' });
});

test('with the keyboard up, what you are writing gets the room', async ({ engine, assert, onEnd }) => {
  // 388 points is what Safari leaves on an iPhone 17 Pro, measured from a real one.
  // No robot has an iPhone's keyboard, so its effect is played, the ways different browsers have of telling:
  // only what shows shrinks, the window says it shrank as well, or the page itself is made shorter.
  for (const way of ['view', 'window', 'page']) {
    const { page, end } = await start({ engine, now, onEnd, fakeClock: false, doc: doc([]) });
    await add(page);
    assert.ok((await page.getByTestId('save').boundingBox()).y > 700, 'the big button starts at the bottom');
    await page.evaluate((how) => {
      Object.defineProperty(visualViewport, 'height', { configurable: true, get: () => 388 });
      if (how !== 'view') Object.defineProperty(window, 'innerHeight', { configurable: true, get: () => 388 });
      if (how === 'page') document.getElementById('root').style.height = '388px';
      visualViewport.dispatchEvent(new Event('resize'));
    }, way);
    await until('beside the title', async () => (await page.getByTestId('save').boundingBox()).y < 80);
    await page.getByLabel('Title').fill('call mom');
    // The time and how often it nags, with air around them. The pickers have stepped aside.
    const nags = await page.getByTestId('nag-row').boundingBox();
    assert.ok(nags.y + nags.height <= 388 - 40, `how often it nags is in sight, by ${way} (${Math.round(nags.y + nags.height)})`);
    assert.ok(await button(page, /^Time, /).isVisible());
    assert.equal(await button(page, '5:00 PM').count(), 0);
    const box = await dialog(page).boundingBox();
    assert.ok(box.height > 350 && Math.abs(box.y + box.height - 388) < 2, `the sheet ends where the keyboard begins, by ${way} (${JSON.stringify(box)})`);
    if (way === 'window') {
      // One tap and the keyboard's gone, and everything is there.
      await button(page, /^Change the time/).click();
      await button(page, '5:00 PM').click();
      await page.getByRole('radio', { name: 'At a place' }).waitFor();
    }
    await page.getByTestId('save').click();
    await until('added', async () => (await saved(page)).reminders.some((r) => r.title === 'Call mom'));
    await end();
  }
});

test('how often it nags is one tap, right under the time', async ({ engine, assert, onEnd }) => {
  const { page } = await start({ engine, now, onEnd, fakeClock: false, doc: { ...doc([row('a', 'Own way', now + D, { nag: { mode: 'on', everyMin: 7, times: 3, escalate: 'none', until: null } })]), settings: { values: { 'nag.on': true, 'nag.every': 5, 'nag.times': 0 }, at: {} } } });
  const nag = (name) => page.getByTestId('nag-row').getByRole('radio', { name });
  await add(page);
  // As Settings says, until you say otherwise.
  assert.equal(await nag('5m, Badgr every 5 min').getAttribute('aria-checked'), 'true');
  await nag('1m, Badgr every 1 min').click();
  await page.getByLabel('Title').fill('feed the cat');
  assert.match(await page.getByTestId('preview').innerText(), /:01 [AP]M/);
  await page.getByTestId('save').click();
  const r = await until('added', async () => (await saved(page)).reminders.find((x) => x.title === 'Feed the cat'));
  assert.deepEqual([r.nag.mode, r.nag.everyMin, r.nag.times], ['on', 1, null], 'until it is done, as in Settings');
  // Typed in words, the row follows.
  await add(page);
  await page.getByLabel('Title').fill('stretch badgr every 30 min');
  await until('it follows the words', async () => (await nag('30m, Badgr every 30 min').getAttribute('aria-checked')) === 'true');
  await nag('Off, ring once').click();
  await page.getByTestId('save').click();
  await until('off', async () => (await saved(page)).reminders.find((x) => x.title === 'Stretch')?.nag.mode === 'off');
  // One with its own number shows it.
  await edit(page, 'Own way');
  assert.equal(await nag('7m, Badgr every 7 min').getAttribute('aria-checked'), 'true');
  await nag('15m, Badgr every 15 min').click();
  await page.getByTestId('save').click();
  await until('changed', async () => { const x = await get(page, 'a'); return x.nag.everyMin === 15 && x.nag.times === 3; });
});

test('the title grows with what you type, and shrinks again', async ({ engine, assert, onEnd }) => {
  const { page } = await start({ engine, now, onEnd });
  await add(page);
  const tall = async () => (await page.getByLabel('Title').boundingBox()).height;
  const one = await tall();
  await page.getByLabel('Title').fill('and another thing '.repeat(14));
  await until('it grew', async () => (await tall()) > one * 3);
  await page.getByLabel('Title').fill('Milk');
  await until('one line again', async () => (await tall()) === one);
});

test('"in 10 min" is from when you type it, however long the editor has been open', async ({ engine, assert, onEnd }) => {
  const { page } = await start({ engine, now, onEnd, doc: doc([]) });
  await add(page);
  await page.clock.fastForward(45 * 60_000);
  await page.getByLabel('Title').fill('Tea in 10 min');
  await page.getByTestId('save').click();
  const at = await until('added', async () => new Date((await saved(page)).reminders.find((r) => r.title === 'Tea').dueAt).getTime());
  assert.ok(Math.abs(at - (now + 55 * 60_000)) < 2 * 60_000, `it's ${(at - now) / 60_000} minutes from when the editor opened`);
});

test('with the keyboard up, the box you are typing in is still in sight', async ({ engine, assert, onEnd }) => {
  const { page } = await start({ engine, now, onEnd, device: { viewport: { width: 402, height: 754 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true } });
  /** What an iPhone does: half of the page goes, and it only says so through these. */
  const keyboard = (up) => page.evaluate((h) => {
    for (const [o, k] of [[visualViewport, 'height'], [window, 'innerHeight']]) Object.defineProperty(o, k, { configurable: true, get: () => h });
    visualViewport.dispatchEvent(new Event('resize'));
    dispatchEvent(new Event('resize'));
  }, up ? 388 : 754);
  const inSight = (box) => until('it can be seen', () => box.evaluate((el) => {
    const b = el.getBoundingClientRect();
    const on = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
    return b.top >= 0 && b.bottom <= 388 && !!on && (on === el || el.contains(on));
  }));
  await tab(page, 'Places');
  await button(page, /^Edit Post office/).click();
  await arrived(page);
  await button(page, /^Reaches: .*Type a value/).click();
  await keyboard(true);
  await inSight(page.getByRole('textbox', { name: 'Reaches' }));
  await keyboard(false);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await tab(page, 'Settings');
  await button(page, 'Categories').click();
  await arrived(page);
  await button(page, 'New category').click();
  const name = page.getByRole('dialog').getByRole('textbox').last();
  await name.focus();
  await keyboard(true);
  await inSight(name);
  assert.ok(true);
});

test('added and put straight back in the pocket: the server has it all the same', async ({ assert, onEnd }) => {
  const site = await serve();
  const server = await home(mkdtempSync(join(tmpdir(), 'badgr-home-')), { BADGR_ORIGINS: site.url.slice(0, -1) });
  const d = { ...doc([row('a', 'Dinner', Date.now() + 5 * H)]), settings: { values: { 'nag.on': false, 'sync.url': server.url }, at: {} } };
  const { page } = await start({ engine: 'chromium', now: Date.now(), onEnd, site, fakeClock: false, doc: d });
  onEnd(server.stop);
  onEnd(site.stop);
  await page.context().addInitScript(fake);
  const put = () => page.waitForResponse((r) => r.url().endsWith('/push') && r.request().method() === 'PUT', { timeout: 8_000 });
  const first = put();
  await page.reload();
  assert.equal((await (await first).request().postDataJSON()).alarms.length, 1);
  await page.waitForTimeout(1_000);
  await add(page);
  await page.getByLabel('Title').fill('Oven in 20 min');
  await page.waitForTimeout(300);
  const second = put();
  await page.evaluate(() => {
    document.querySelector('[data-testid="save"]').click();
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
    // The phone stops the clock on a page nobody sees: whatever was put off for later never comes.
    for (let i = setTimeout(() => {}, 0); i > 0; i--) clearTimeout(i);
  });
  assert.equal((await second).request().postDataJSON().alarms.length, 2);
}, 'chromium');

test('added with no network: handed over the moment it is back', async ({ assert, onEnd }) => {
  const site = await serve();
  const server = await home(mkdtempSync(join(tmpdir(), 'badgr-home-')), { BADGR_ORIGINS: site.url.slice(0, -1) });
  const d = { ...doc([row('a', 'Dinner', Date.now() + 5 * H)]), settings: { values: { 'nag.on': false, 'sync.url': server.url }, at: {} } };
  const { page, ctx } = await start({ engine: 'chromium', now: Date.now(), onEnd, site, fakeClock: false, doc: d });
  onEnd(server.stop);
  onEnd(site.stop);
  await ctx.addInitScript(fake);
  const put = () => page.waitForResponse((r) => r.url().endsWith('/push') && r.request().method() === 'PUT', { timeout: 8_000 });
  const first = put();
  await page.reload();
  await first;
  await page.waitForTimeout(500);
  await ctx.setOffline(true);
  await add(page);
  await page.getByLabel('Title').fill('Oven in 20 min');
  await page.getByTestId('save').click();
  await page.waitForTimeout(1_200);
  const second = put();
  await ctx.setOffline(false);
  assert.equal((await second).request().postDataJSON().alarms.length, 2);
}, 'chromium');

test('the second visit starts with the badger where he will be, before any code has come', async ({ engine, assert, onEnd }) => {
  const { page } = await start({ engine, now, onEnd, fakeClock: false, doc: { ...doc([row('a', 'Milk', now + D)]), settings: { values: { 'look.mode': 'light' }, at: {} } } });
  await until('left for next time', () => page.evaluate(() => localStorage.getItem('badgr.first')));
  const at = (of) => page.locator(of).evaluate((el) => { const b = el.getBoundingClientRect(); return [b.left, b.top, b.width].map(Math.round); });
  const face = await at('[data-testid="face"] svg');
  const ground = await page.evaluate(() => document.body.style.backgroundColor);
  let go;
  await page.route(/index-.*\.js/, async (r) => { await new Promise((ok) => (go = ok)); await r.continue(); });
  await page.reload({ waitUntil: 'commit' });
  await page.locator('#first svg').waitFor();
  assert.deepEqual(await at('#first svg'), face);
  assert.equal(await page.evaluate(() => document.body.style.backgroundColor), ground, 'a dark flash on a light page');
  assert.equal(await page.getByTestId('add').count(), 0);
  await until('the code was asked for', () => !!go);
  go();
  await page.getByTestId('add').waitFor();
  assert.equal(await page.locator('#first').count(), 0, 'it stayed');
});

test('on its side, nothing is behind the camera of an iPhone', async ({ assert, onEnd }) => {
  const { page, ctx } = await start({
    engine: 'chromium', now, onEnd, device: { viewport: { width: 874, height: 402 }, hasTouch: true, isMobile: true },
    doc: doc([row('a', 'Dinner', now + H), row('b', 'Something long enough to go all the way over to the other side of the screen', now + 5 * H), row('c', 'Gas off', now + 10 * M)]),
  });
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, left: 59, bottom: 21, right: 59 } });
  await page.reload();
  await page.getByTestId('add').waitFor();
  /** Words and little pictures you can see any of outside the clear part. Cut off by a box that scrolls doesn't count. */
  const hidden = () => page.evaluate(() => {
    const out = [];
    const check = (el, b, name) => {
      let [l, r, t, m] = [b.left, b.right, b.top, b.bottom];
      for (let p = el; p && p !== document.body; p = p.parentElement) {
        const c = getComputedStyle(p);
        if (c.overflowX === 'visible' && c.overflowY === 'visible') continue;
        const q = p.getBoundingClientRect();
        [l, r, t, m] = [Math.max(l, q.left), Math.min(r, q.right), Math.max(t, q.top), Math.min(m, q.bottom)];
      }
      if (r - l > 1 && m - t > 1 && m > 0 && t < innerHeight && (l < 58.5 || r > innerWidth - 58.5)) out.push(`${name} ${Math.round(l)}-${Math.round(r)}`);
    };
    const w = document.createTreeWalker(document.getElementById('root'), NodeFilter.SHOW_TEXT);
    while (w.nextNode()) {
      const el = w.currentNode.parentElement;
      if (!w.currentNode.data.trim() || !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
      const range = document.createRange();
      range.selectNodeContents(w.currentNode);
      for (const b of range.getClientRects()) check(el, b, w.currentNode.data);
    }
    for (const el of document.querySelectorAll('#root svg, #root input, #root textarea')) if (el.checkVisibility({ checkOpacity: true })) check(el, el.getBoundingClientRect(), el.tagName);
    return out;
  });
  assert.equal(await page.evaluate(() => { const d = document.createElement('i'); d.style.cssText = 'position:fixed;width:env(safe-area-inset-left)'; document.body.append(d); const n = d.offsetWidth; d.remove(); return n; }), 59, 'the browser is not pretending');
  for (const name of ['Places', 'Timers', 'Settings', 'Reminders']) {
    await tab(page, name);
    await page.waitForTimeout(200);
    assert.deepEqual(await hidden(), [], name);
  }
  await button(page, /^Dinner/).click();
  await page.waitForTimeout(300);
  assert.deepEqual(await hidden(), [], 'the drawer');
  // The colour goes all the way, only the words don't.
  const bar = await page.getByTestId('add').boundingBox();
  assert.deepEqual([bar.x, bar.width], [0, 874]);
  await button(page, 'Edit', { exact: true }).click();
  await arrived(page);
  assert.deepEqual(await hidden(), [], 'the editor');
  await page.getByTestId('close').click();
  await page.clock.runFor(11 * M);
  await page.getByRole('alertdialog').waitFor();
  await page.waitForTimeout(200);
  assert.deepEqual(await hidden(), [], 'ringing');
}, 'chromium');

test('dug up in Settings: it comes to the top by itself', async ({ engine, assert, onEnd }) => {
  const { page } = await start({ engine, now, onEnd });
  await tab(page, 'Settings');
  for (const [dig, name] of [['dig-2', 'A bit more'], ['dig-3', 'Woah, still more']]) {
    await page.getByTestId(dig).click();
    const head = page.getByRole('heading', { name, exact: true });
    await until(`${name} near the top`, async () => { const b = await head.boundingBox(); return b && b.y < 260; }, 4_000);
  }
  assert.equal(await page.evaluate(() => document.scrollingElement.scrollTop), 0);
});

test('text as large as an iPhone asks for: every key still says all of its word, and none is off the side', async ({ engine, assert, onEnd }) => {
  const { page, ctx } = await start({ engine, now, onEnd, doc: doc([row('a', 'Take the trash out', now + H)], { timers: [] }) });
  await ctx.addInitScript(() => {
    const big = () => document.documentElement && (document.documentElement.style.fontSize = '28.8px');
    big();
    document.addEventListener('readystatechange', big);
  });
  await page.reload();
  await page.getByTestId('add').waitFor();
  const wrong = () => page.evaluate(() => {
    const top = [...document.querySelectorAll('[role=dialog]')].at(-1) ?? document.body;
    return [...top.querySelectorAll('[role=button],[role=radio],[role=tab]')].filter((e) => e.checkVisibility() && !e.querySelector('[role]')).flatMap((e) => {
      const b = e.getBoundingClientRect();
      const strip = e.closest('[aria-label="Days"]');
      const name = e.getAttribute('aria-label');
      return [
        ...(!strip && (b.left < -1 || b.right > innerWidth + 1) ? [`${name} off the side`] : []),
        ...[...e.querySelectorAll('[dir=auto]')].filter((x) => x.scrollWidth > x.clientWidth + 1 && x.textContent.length < 12).map((x) => `${x.textContent} cut`),
      ];
    });
  });
  assert.ok(await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('[role=heading] [dir=auto], [role=heading][dir=auto]')).fontSize) > 30), 'it did not grow');
  await button(page, /^Take the trash/).click();
  await page.waitForTimeout(300);
  assert.deepEqual(await wrong(), [], 'the drawer');
  await button(page, 'Snooze', { exact: true }).click();
  await page.waitForTimeout(100);
  assert.deepEqual(await wrong(), [], 'snooze');
  await add(page);
  await page.getByLabel('Title').fill('Call mom tomorrow 7pm');
  assert.deepEqual(await wrong(), [], 'the editor');
  await page.getByTestId('close').click();
  await tab(page, 'Timers');
  await add(page);
  assert.deepEqual(await wrong(), [], 'a timer');
});

test('home again within the wait, and staying there: it still rings once the wait is over', async ({ assert, onEnd }) => {
  const home = { latitude: 45.5, longitude: -122.6, accuracy: 10 };
  const place = { id: 'h', name: 'Home', address: '', lat: 45.5, lng: -122.6, radius: 150, unplaced: false, createdAt: iso(now), updatedAt: iso(now) };
  const { page, ctx } = await start({
    engine: 'chromium', now, onEnd, geolocation: home, permissions: ['geolocation'],
    doc: doc([row('a', 'Water the plants', null, { place: { placeId: 'h', trigger: 'arrive', again: false, firedAt: null } })], { places: [place] }),
  });
  const inside = () => page.evaluate(() => JSON.parse(localStorage.getItem('badgr.where') ?? '{}').h?.inside);
  await until('knows it is home', async () => { await page.clock.runFor(500); return (await inside()) === true; });
  await ctx.setGeolocation({ ...home, latitude: 45.6 });
  await until('knows it left', async () => { await page.clock.runFor(200); return (await inside()) === false; });
  await page.clock.runFor(2 * M);
  await ctx.setGeolocation(home);
  await page.waitForTimeout(500);
  await page.clock.runFor(M);
  assert.equal(await page.getByRole('alertdialog').count(), 0, 'too soon');
  await page.clock.runFor(4 * M);
  await page.getByRole('alertdialog', { name: /Water the plants/ }).waitFor({ timeout: 5_000 });
}, 'chromium');

test('at home, asked to say something on getting home: it does not ring for being there, whatever it knew last week', async ({ assert, onEnd }) => {
  const place = { id: 'h', name: 'Home', address: '', lat: 45.5, lng: -122.6, radius: 150, unplaced: false, createdAt: iso(now), updatedAt: iso(now) };
  const { page } = await start({ engine: 'chromium', now, onEnd, geolocation: { latitude: 45.5, longitude: -122.6, accuracy: 10 }, permissions: ['geolocation'], doc: doc([], { places: [place] }) });
  // Last time anyone cared, you had just gone out.
  await page.evaluate((at) => localStorage.setItem('badgr.where', JSON.stringify({ h: { inside: false, at, spot: '45.5,-122.6,150' } })), now - 7 * D);
  await page.reload();
  await tab(page, 'Places');
  await button(page, 'New reminder at Home').click();
  await arrived(page);
  await page.getByLabel('Title').fill('Feed the cat');
  await page.getByTestId('save').click();
  await page.clock.runFor(1_000);
  await until('it looked where we are', async () => { await page.clock.runFor(500); return page.evaluate(() => JSON.parse(localStorage.getItem('badgr.where') ?? '{}').h?.inside); });
  await page.clock.runFor(2 * M);
  assert.equal(await page.getByRole('alertdialog').count(), 0);
}, 'chromium');

test('pills twice a day, typed in one breath: both ring, every day, and switching it off by hand sticks', async ({ engine, assert, onEnd }) => {
  const { page } = await start({ engine, now, onEnd, doc: doc([]) });
  await add(page);
  await page.getByLabel('Title').fill('Pills every day at 8am and 8pm');
  await page.getByTestId('save').click();
  const made = async () => (await saved(page)).reminders.filter((r) => !r.deletedAt);
  await until('saved', async () => (await made()).length === 1);
  const [r] = await made();
  assert.equal(r.title, 'Pills');
  // It's 7:05 in the evening: tonight's is still to come, and it's the second of the day.
  assert.deepEqual([r.dueAt, r.slotAt, r.roundIndex], [iso(new Date('2026-12-14T20:00:00-08:00').getTime()), iso(new Date('2026-12-14T08:00:00-08:00').getTime()), 1]);
  assert.deepEqual([r.rounds.on, r.rounds.everyMin, r.rounds.end, r.rounds.count, r.repeat.unit], [true, 720, 'count', 2, 'day']);
  await add(page);
  await page.getByLabel('Title').fill('Drops at 9am and 9pm');
  await page.getByTestId('more').click();
  await page.getByRole('dialog').getByRole('button', { name: /^Rounds/ }).click();
  await page.getByRole('switch', { name: 'Rounds', exact: true }).click();
  await page.getByLabel('Title').fill('Eye drops at 9am and 9pm');
  await page.getByTestId('save').click();
  await until('the second', async () => (await made()).length === 2);
  const eye = (await made()).find((x) => x.title === 'Eye drops');
  assert.equal(eye.rounds.on, false);
});

test('no date: nothing about ringing is offered, and it comes back with a time, or once it is snoozed', async ({ engine, assert, onEnd }) => {
  const { page } = await start({ engine, now, onEnd, doc: doc([row('a', 'Someday', null, { nag: { mode: 'on', everyMin: 7, times: 3, escalate: 'none', until: null } })]) });
  const sheet = page.getByRole('dialog');
  const lines = async () => {
    const out = [];
    for (const [name, role] of [['Badgrs', 'button'], ['Snooze', 'button'], ['Sound', 'button'], ['Category', 'button'], ['Priority', 'button'], ['Notes', 'button'], ['Paused', 'switch']]) if (await sheet.getByRole(role, { name: new RegExp(`^${name}`) }).count()) out.push(name);
    return out;
  };
  await button(page, /^Someday/).click();
  assert.equal(await button(page, /earlier$/).count(), 0, 'earlier than what?');
  assert.equal(await button(page, /later$/).count() > 0, true);
  assert.equal(await button(page, 'Pause', { exact: true }).count(), 0);
  await button(page, 'Edit', { exact: true }).click();
  await arrived(page);
  assert.deepEqual(await lines(), ['Category', 'Priority', 'Notes']);
  await sheet.getByRole('radio', { name: 'At a time' }).click();
  assert.deepEqual(await lines(), ['Badgrs', 'Snooze', 'Sound', 'Category', 'Priority', 'Notes', 'Paused']);
  await sheet.getByRole('radio', { name: 'No date' }).click();
  await page.getByTestId('save').click();
  await page.waitForTimeout(400);
  assert.equal((await get(page, 'a')).nag.everyMin, 7, 'hidden, not thrown away');
  // Put off until later, it has a time after all.
  await button(page, 'Snooze', { exact: true }).click();
  await button(page, /^15 min /).click();
  await until('snoozed', async () => (await get(page, 'a')).snoozedUntil);
  if (!(await button(page, 'Edit', { exact: true }).count())) await button(page, /^Someday/).click();
  await button(page, 'Edit', { exact: true }).click();
  await arrived(page);
  assert.deepEqual(await lines(), ['Badgrs', 'Snooze', 'Sound', 'Category', 'Priority', 'Notes', 'Paused']);
});

test('the line comes down from the middle of his face, on every page, whatever the size', async ({ engine, assert, onEnd }) => {
  for (const [values, viewport] of [
    [{}, { width: 402, height: 714 }],
    [{ 'look.size': 0.85, 'look.stripe': 2 }, { width: 320, height: 568 }],
    [{ 'look.size': 1.35, 'look.stripe': 8 }, { width: 402, height: 714 }],
    [{ 'look.stripe': 3 }, { width: 1280, height: 800 }],
  ]) {
    const { page, end } = await start({ engine, now, onEnd, device: { viewport }, doc: { ...doc([row('a', 'Call the vet', now + 2 * H)]), settings: { values, at: {} } } });
    for (const name of ['Reminders', 'Places', 'Timers', 'Settings']) {
      await tab(page, name);
      const off = await page.evaluate((wide) => {
        const mid = (el) => { const b = el.getBoundingClientRect(); return b.left + b.width / 2; };
        const face = [...document.querySelectorAll('[data-testid="face"] svg')].find((el) => el.checkVisibility());
        return [...document.querySelectorAll('#root div')]
          .filter((el) => el.checkVisibility() && Math.abs(el.getBoundingClientRect().width - wide) < 0.1 && el.getBoundingClientRect().height >= 14 && Math.abs(mid(el) - mid(face)) < 14)
          .map((el) => mid(el) - mid(face));
      }, values['look.stripe'] ?? 4);
      assert.equal(off.length > 0, true, `${name}: no line found`);
      assert.equal(off.every((n) => Math.abs(n) < 0.1), true, `${name} at ${viewport.width}, ${JSON.stringify(values)}: ${off} off`);
    }
    await end();
  }
});

test('what you open near the foot of a page opens where you can see it', async ({ engine, assert, onEnd }) => {
  const timer = (n) => ({ id: `t${n}`, title: `Timer ${n}`, createdAt: iso(now), updatedAt: iso(now), kind: 'down', seconds: 300 });
  const { page } = await start({
    engine, now, onEnd, device: { viewport: { width: 402, height: 714 } },
    doc: doc([...Array.from({ length: 14 }, (_, i) => row(`r${i}`, `Thing ${i}`, now + (i + 1) * 10 * M)), ...Array.from({ length: 6 }, (_, i) => row(`d${i}`, `Later ${i}`, now + (i + 30) * D))], { timers: Array.from({ length: 12 }, (_, i) => timer(i)) }),
  });
  const box = (at) => at.evaluate((el) => { const b = el.getBoundingClientRect(); return { top: b.top, foot: b.bottom }; });
  for (const [name, like] of [['Reminders', /^Thing \d+,/], ['Timers', /^Timer \d+,/]]) {
    await tab(page, name);
    await page.waitForTimeout(200);
    const floor = (await box(page.getByTestId('add'))).top;
    const low = await page.getByRole('button', { name: like }).evaluateAll((els, floor) => els.filter((el) => el.checkVisibility() && el.getBoundingClientRect().bottom < floor).pop().getAttribute('aria-label'), floor);
    const it = page.getByRole('button', { name: low, exact: true });
    await it.click();
    const last = button(page, 'Delete', { exact: true });
    await last.waitFor();
    await until(`${name}: its last key is in sight`, async () => (await box(last)).foot <= floor);
    await page.waitForTimeout(400);
    assert.equal((await box(it)).top > 60, true, `${name}: and so is the thing itself`);
    if (name === 'Reminders') {
      await button(page, 'Edit', { exact: true }).click();
      await arrived(page);
      const sheet = page.getByRole('dialog');
      const save = (await box(page.getByTestId('save'))).top;
      const notes = page.getByTestId('notes-rule');
      // Half behind the Save bar, where a thumb finds it.
      await notes.evaluate((el, save) => {
        let up = el;
        while (!(up.scrollHeight > up.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(up).overflowY))) up = up.parentElement;
        up.scrollTop += el.getBoundingClientRect().bottom - save + 6;
      }, save);
      await page.waitForTimeout(150);
      await notes.click();
      await until('the box for notes is above Save', async () => (await box(sheet.getByTestId('notes-box'))).foot <= save);
      await page.getByTestId('close').click();
      await page.waitForTimeout(400);
    }
  }
});
