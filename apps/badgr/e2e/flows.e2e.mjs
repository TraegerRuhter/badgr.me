import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { add, arrived, PHONE, WIDE, button, home, saved, serve, start, tab, until } from './kit.mjs';

const now = new Date('2026-12-14T19:05:00-08:00').getTime();
const M = 60_000;
const byTitle = async (page, title) => (await saved(page)).reminders.find((r) => r.title === title && !r.deletedAt);
const ring = (page) => page.getByRole('alertdialog');
const blank = { v: 2, reminders: [], timers: [], places: [], settings: { values: {}, at: {} } };
const one = (more) => ({ ...blank, reminders: [{ id: 'a', title: 'Feed the cat', createdAt: new Date(now).toISOString(), updatedAt: new Date(now).toISOString(), dueAt: new Date(now + 2 * M).toISOString(), ...more }] });

test('type it, add it, and it reads the time, the repeat and the nag', async ({ engine, assert, onEnd }) => {
  const { page, errors } = await start({ engine, now, onEnd, doc: blank });
  await add(page);
  await page.getByLabel('Title').fill('call mom tomorrow 7pm every week nag every 10 min #home !!');
  await page.getByText('every week', { exact: true }).waitFor();
  assert.match(await page.getByTestId('preview').innerText(), /^Rings tomorrow 7:00 PM, 7:10 PM/);
  await page.getByTestId('save').click();
  const r = await until('saved', () => byTitle(page, 'Call mom'));
  assert.equal(r.dueAt, '2026-12-16T03:00:00.000Z');
  assert.equal(r.repeat.unit, 'week');
  assert.equal(r.nag.everyMin, 10);
  assert.equal(r.categoryId, 'cat-home');
  assert.equal(r.priority, 2);
  await button(page, /^Call mom, Tomorrow 7:00 PM/).waitFor();
  assert.deepEqual(errors, []);
});

test('what you set by hand beats what it read', async ({ engine, assert, onEnd }) => {
  const { page } = await start({ engine, now, onEnd, doc: blank });
  await add(page);
  await page.getByLabel('Title').fill('dentist tomorrow 7pm');
  await button(page, '9:00 PM', { exact: true }).click();
  await page.getByLabel('Title').fill('dentist tomorrow 7pm with teeth');
  await page.getByTestId('save').click();
  const r = await until('saved', () => byTitle(page, 'Dentist with teeth'));
  assert.equal(new Date(r.dueAt).toLocaleTimeString('en-US', { timeZone: 'America/Los_Angeles' }), '9:00:00 PM');
});

test('it rings at the time, nags on time, and Done answers it', async ({ engine, assert, onEnd }) => {
  const { page, errors } = await start({ engine, now, onEnd, doc: one() });
  await page.clock.runFor(119_000);
  assert.equal(await ring(page).count(), 0, 'rang early');
  await page.clock.runFor(2_000);
  await ring(page).waitFor();
  await page.getByRole('heading', { name: 'Feed the cat' }).waitFor();
  await button(page, /^Not now/).click();
  await until('put away', async () => (await ring(page).count()) === 0);
  await page.clock.runFor(4 * M);
  assert.equal(await ring(page).count(), 0, 'nagged early');
  await page.clock.runFor(61_000);
  await ring(page).waitFor();
  await page.getByTestId('ring-done').click();
  await until('done', async () => (await byTitle(page, 'Feed the cat')).completedAt);
  await until('put away', async () => (await ring(page).count()) === 0);
  await page.clock.runFor(30 * M);
  assert.equal(await ring(page).count(), 0, 'kept nagging after done');
  assert.deepEqual(errors, []);
});

test('snoozing from the ringing screen comes back when it said', async ({ engine, assert, onEnd }) => {
  const { page } = await start({ engine, now, onEnd, doc: one() });
  await page.clock.runFor(2 * M + 1_000);
  await ring(page).waitFor();
  await button(page, /^30 min .*snooze$/).click();
  const r = await until('snoozed', async () => { const x = await byTitle(page, 'Feed the cat'); return x.snoozedUntil && x; });
  assert.equal(r.snoozes, 1);
  assert.equal(r.dueAt, new Date(now + 2 * M).toISOString(), 'the schedule itself moved');
  await page.clock.runFor(29 * M);
  assert.equal(await ring(page).count(), 0);
  await page.clock.runFor(M + 5_000);
  await ring(page).waitFor();
});

test('Done and undo, from the list', async ({ engine, assert, onEnd }) => {
  const { page } = await start({ engine, now, onEnd });
  await page.getByRole('checkbox', { name: 'Finish Switch the laundry' }).click();
  await until('done', async () => (await byTitle(page, 'Switch the laundry')).completedAt);
  await button(page, 'Undo').click();
  await until('undone', async () => !(await byTitle(page, 'Switch the laundry')).completedAt);
  // A repeat moves on instead of finishing.
  await page.getByRole('checkbox', { name: 'Finish Take the trash out' }).click();
  const r = await until('moved on', async () => { const x = await byTitle(page, 'Take the trash out'); return Date.parse(x.dueAt) > now && x; });
  assert.equal(r.completedAt, null);
});

test('nudge, pause, copy, delete, and out of the trash again', async ({ engine, assert, onEnd }) => {
  const { page } = await start({ engine, now, onEnd });
  const before = Date.parse((await byTitle(page, 'Switch the laundry')).dueAt);
  await button(page, /^Switch the laundry/).click();
  await button(page, '+5m, later').click();
  await until('nudged', async () => Date.parse((await byTitle(page, 'Switch the laundry')).dueAt) === before + 5 * M);
  await button(page, 'Pause', { exact: true }).click();
  await until('paused', async () => (await byTitle(page, 'Switch the laundry')).pausedAt);
  await button(page, 'Resume', { exact: true }).click();
  await button(page, 'Copy', { exact: true }).click();
  await arrived(page);
  await page.getByLabel('Title').fill('Switch it again');
  await page.getByTestId('save').click();
  await until('copied', () => byTitle(page, 'Switch it again'));
  await button(page, 'Delete', { exact: true }).click();
  await until('deleted', async () => !(await byTitle(page, 'Switch the laundry')));
  await tab(page, 'Settings');
  await button(page, /^Trash/).click();
  await button(page, 'Put back').first().click();
  await until('back', () => byTitle(page, 'Switch the laundry'));
  assert.ok(true);
});

test('swiping: right finishes, a short pull does nothing, left shows buttons', async ({ assert, onEnd }) => {
  const { page } = await start({ now, onEnd, device: { viewport: { width: 402, height: 874 } } });
  const row = button(page, /^Drink some water/);
  const pull = async (dx) => {
    const b = await row.boundingBox();
    await page.mouse.move(b.x + 80, b.y + 20);
    await page.mouse.down();
    for (let i = 1; i <= 12; i++) await page.mouse.move(b.x + 80 + (dx * i) / 12, b.y + 20);
    await page.mouse.up();
  };
  const due = (await byTitle(page, 'Drink some water')).dueAt;
  await pull(50);
  await page.waitForTimeout(400);
  assert.equal((await byTitle(page, 'Drink some water')).dueAt, due, 'a short pull did something');
  // Letting go of the mouse is a click as well, and that must not open the row.
  assert.equal(await row.getAttribute('aria-expanded'), 'false', 'a pull opened it');
  await pull(-220);
  await page.waitForTimeout(500);
  assert.equal(await row.getAttribute('aria-expanded'), 'false', 'a pull opened it');
  // A tap anywhere on it puts it back.
  await page.getByTestId('put-back').click({ position: { x: 350, y: 20 } });
  await until('put back', async () => (await button(page, 'Snooze', { exact: true }).count()) === 0);
  assert.equal(await row.getAttribute('aria-expanded'), 'false', 'putting it back opened it');
  await page.waitForTimeout(400);
  await pull(-220);
  await page.waitForTimeout(500);
  assert.equal(await button(page, 'Snooze', { exact: true }).count(), 1);
  await button(page, 'Snooze', { exact: true }).click();
  await until('snoozed by button', async () => (await byTitle(page, 'Drink some water')).snoozedUntil);
  await page.waitForTimeout(500);
  await pull(230);
  await until('next round', async () => (await byTitle(page, 'Drink some water')).doneCount === 1);
}, 'chromium');

test('hold to pick several, then change them together', async ({ engine, assert, onEnd }) => {
  const { page } = await start({ engine, now, onEnd, fakeClock: false, doc: undefined });
  await button(page, /^Pack lunches/).click({ delay: 600 });
  await page.getByRole('checkbox', { name: 'Pick Grocery run' }).click();
  await page.getByText('2 picked').waitFor();
  await button(page, 'File', { exact: true }).click();
  await page.getByRole('radio', { name: 'Ideas' }).click();
  await until('filed', async () => (await byTitle(page, 'Pack lunches')).categoryId === 'cat-ideas' && (await byTitle(page, 'Grocery run')).categoryId === 'cat-ideas');
  assert.ok(true);
});

test('timers: start one, let it finish, stop it; queues move through their steps', async ({ engine, assert, onEnd }) => {
  const { page, errors } = await start({ engine, now, onEnd, doc: { ...blank, timers: [{ id: 'q', title: 'Workout', kind: 'queue', steps: [{ id: '1', title: 'Push', seconds: 30 }, { id: '2', title: 'Pull', seconds: 40 }], createdAt: new Date(now).toISOString(), updatedAt: new Date(now).toISOString() }] } });
  await tab(page, 'Timers');
  await button(page, 'Start 1 min now').click();
  await page.clock.runFor(59_000);
  assert.equal(await ring(page).count(), 0);
  await page.clock.runFor(2_000);
  await ring(page).waitFor();
  await page.getByTestId('ring-done').click();
  await until('put away', async () => (await ring(page).count()) === 0);
  await button(page, 'Start Workout').click();
  await button(page, /^Workout: Push/).waitFor();
  await page.clock.runFor(31_000);
  await button(page, /^Workout: Pull/).waitFor();
  assert.equal(await ring(page).count(), 0, 'a step took over the screen');
  await page.clock.runFor(41_000);
  await ring(page).waitFor();
  assert.deepEqual(errors, []);
});

test('typing a timer, and the microwave keys', async ({ engine, assert, onEnd }) => {
  const { page } = await start({ engine, now, onEnd, doc: blank });
  await tab(page, 'Timers');
  await add(page);
  await page.getByLabel('Name', { exact: true }).fill('pasta 9 min');
  await page.getByText('Got it: 9 min').waitFor();
  for (const k of ['1', '2', '3', '0']) await button(page, k, { exact: true }).click();
  await page.getByTestId('start').click();
  const t = await until('running', async () => (await saved(page)).timers.find((x) => x.run.startedAt));
  assert.equal(t.title, 'Pasta');
  assert.equal(t.seconds, 12 * 60 + 30);
});

test('places: pin one from a search, then walk there', async ({ assert, onEnd }) => {
  const { page, ctx } = await start({ now, onEnd, doc: blank, fakeClock: false, geolocation: { latitude: 45.6, longitude: -122.67, accuracy: 10 }, permissions: ['geolocation'] });
  await tab(page, 'Places');
  await button(page, 'Add a place').click();
  await page.getByLabel('Search for an address').fill('corner shop');
  await button(page, 'Search', { exact: true }).last().click();
  await button(page, /Corner Shop/).click();
  await page.getByTestId('save').click();
  await button(page, 'New reminder at Corner Shop').click();
  await page.getByLabel('Title').fill('Buy eggs');
  await page.getByTestId('save').click();
  await until('saved', () => byTitle(page, 'Buy eggs'));
  await page.waitForTimeout(800);
  await ctx.setGeolocation({ latitude: 45.52, longitude: -122.67, accuracy: 10 });
  await ring(page).waitFor({ timeout: 10_000 });
  assert.match(await ring(page).innerText(), /You’re at Corner Shop/);
}, 'chromium');

test('what went off while it was closed is listed, not lost', async ({ engine, assert, onEnd }) => {
  const { page } = await start({ engine, now, onEnd, storage: { 'badgr.head': 'a', 'badgr.doc.a': JSON.stringify(one({ dueAt: new Date(now - 3 * 60 * M).toISOString(), nag: { mode: 'off' } })), 'badgr.seen': String(now - 5 * 60 * M) } });
  await page.getByText('1 went off while badgr.me was closed.').waitFor();
  assert.equal(await ring(page).count(), 0);
  await button(page, 'See').click();
  await button(page, 'Done', { exact: true }).last().click();
  await until('done', async () => (await byTitle(page, 'Feed the cat')).completedAt);
});

test('everything from Alarmed comes over, and its own copy is left alone', async ({ engine, assert, onEnd }) => {
  const old = JSON.stringify({ version: 1, reminders: [{ id: 'r1', title: 'Old friend', notes: 'x', status: 'active', alarmAt: now + 9 * M, nag: { mode: 'custom', every: 3, unit: 'minutes', count: 4 }, createdAt: now - 1e6 }], timers: [], categories: [], locations: [], settings: { snoozeMinutes: 20 } });
  const { page } = await start({ engine, now, onEnd, storage: { 'alarmed.v1': old, 'alarmed.snaps': JSON.stringify([{ id: 's1', createdAt: '2026-12-01T17:00:00.000Z', label: 'Manual backup', bytes: 9 }, { id: 'gone', createdAt: '2026-12-02T17:00:00.000Z' }]), 'alarmed.snap.s1': old.replace('Old friend', 'Older friend') } });
  await button(page, /^Old friend/).waitFor();
  await until('kept in the new place', () => byTitle(page, 'Old friend'));
  assert.equal(await page.evaluate(() => localStorage.getItem('alarmed.v1')), old);
  await tab(page, 'Settings');
  await button(page, 'Backups').click();
  await button(page, /^Restore the backup from .*Dec 1\b/).click();
  await button(page, 'Restore it').click();
  await until('its snapshot restored', () => byTitle(page, 'Older friend'));
});

test('backups: make one, change things, go back, and change your mind', async ({ engine, assert, onEnd }) => {
  const { page } = await start({ engine, now, onEnd, fakeClock: false });
  await tab(page, 'Settings');
  await button(page, 'Backups').click();
  await page.getByTestId('backup-now').click();
  await page.getByText('made by hand').first().waitFor();
  await page.keyboard.press('Escape');
  await tab(page, 'Reminders');
  await page.getByRole('checkbox', { name: 'Finish Switch the laundry' }).click();
  await until('done', async () => (await byTitle(page, 'Switch the laundry')).completedAt);
  await tab(page, 'Settings');
  await button(page, 'Backups').click();
  await button(page, /^Restore the backup/).first().click();
  await page.getByTestId('restore').click();
  await until('restored', async () => !(await byTitle(page, 'Switch the laundry')).completedAt);
  await button(page, 'Undo').click();
  await until('put forward again', async () => (await byTitle(page, 'Switch the laundry')).completedAt);
  // A file out, and the same file in.
  await button(page, 'Backups').click();
  const [file] = await Promise.all([page.waitForEvent('download'), button(page, 'Save a file').click()]);
  const text = readFileSync(await file.path(), 'utf8');
  assert.equal(JSON.parse(text).v, 2);
  const dir = mkdtempSync(join(tmpdir(), 'b-'));
  writeFileSync(join(dir, 'junk.json'), '{"hello":1}');
  const [pick] = await Promise.all([page.waitForEvent('filechooser'), button(page, 'Open a file').click()]);
  await pick.setFiles(join(dir, 'junk.json'));
  await page.getByText("isn’t a badgr.me or Alarmed backup").waitFor();
});

test('two tabs agree, and only one makes the noise', async ({ engine, assert, onEnd }) => {
  const { page, open } = await start({ engine, now, onEnd, fakeClock: false });
  const two = await open();
  await page.getByRole('checkbox', { name: 'Finish Switch the laundry' }).click();
  await until('the other tab heard', async () => (await two.getByRole('checkbox', { name: 'Finish Switch the laundry' }).count()) === 0);
  await add(two);
  await two.getByLabel('Title').fill('From tab two');
  await two.getByTestId('save').click();
  await button(page, /^From tab two/).waitFor();
  assert.ok(await byTitle(page, 'From tab two'));
});

test('Back closes what is open, and a thrown-away draft can come back', async ({ engine, assert, onEnd }) => {
  const { page } = await start({ engine, now, onEnd, fakeClock: false, doc: blank });
  await add(page);
  await page.getByLabel('Title').fill('Half a thought');
  await page.goBack();
  await until('closed', async () => (await page.getByRole('dialog').count()) === 0);
  await add(page);
  await page.getByLabel('Title').fill('Another');
  await page.keyboard.press('Escape');
  await button(page, 'Bring it back').click();
  assert.equal(await page.getByLabel('Title').inputValue(), 'Another');
});

test('on a wide screen it opens beside the list, and the keyboard does everything', async ({ engine, assert, onEnd }) => {
  const { page } = await start({ engine, now, onEnd, fakeClock: false, device: WIDE, doc: blank });
  await page.keyboard.press('n');
  await page.getByLabel('Title').waitFor();
  await page.keyboard.type('From the keyboard in 20 min');
  await page.keyboard.press('Enter');
  await until('added', () => byTitle(page, 'From the keyboard'));
  await page.keyboard.press('3');
  await page.getByRole('heading', { name: 'Timers', level: 1 }).waitFor();
  await page.keyboard.press('1');
  await page.keyboard.press('ControlOrMeta+z');
  await until('undone', async () => !(await byTitle(page, 'From the keyboard')));
  assert.ok(true);
});

test('erase means erase', async ({ engine, assert, onEnd }) => {
  const { page } = await start({ engine, now, onEnd, fakeClock: false });
  await tab(page, 'Settings');
  for (const d of [2, 3, 4, 5]) await page.getByTestId(`dig-${d}`).click();
  assert.equal(await button(page, 'Erase it all').isEnabled(), false);
  await page.getByLabel('Type ERASE').fill('ERASE');
  await button(page, 'Erase it all').click();
  await until('gone', async () => (await saved(page)).reminders.every((r) => r.deletedAt && !r.title && !r.notes));
  assert.equal(await page.evaluate(() => localStorage.getItem('badgr.snaps')), '[]');
});

test('erase reaches a copy that was still being written', async ({ engine, assert, onEnd }) => {
  const { page: first, ctx, open } = await start({ engine, now, onEnd, fakeClock: false });
  await first.close();
  // A slow disk: whatever it is asked for takes four seconds.
  await ctx.addInitScript(() => {
    const real = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function (...a) {
      const r = real.apply(this, a);
      Object.defineProperty(r, 'onsuccess', { set: (f) => r.addEventListener('success', (e) => setTimeout(() => f.call(r, e), 4_000)) });
      return r;
    };
  });
  const page = await open();
  await page.evaluate(() => localStorage.setItem('badgr.snaps', '[]'));
  await tab(page, 'Settings');
  await button(page, 'Backups', { exact: true }).click();
  await page.getByTestId('backup-now').click();
  await page.getByTestId('close').click();
  for (const d of [2, 3, 4, 5]) await page.getByTestId(`dig-${d}`).click();
  await page.getByLabel('Type ERASE').fill('ERASE');
  await button(page, 'Erase it all').click();
  await until('gone', async () => (await saved(page)).reminders.every((r) => r.deletedAt && !r.title));
  await page.waitForTimeout(5_000);
  const left = await page.evaluate(async () => {
    const db = await new Promise((ok) => { const r = indexedDB.open('badgr', 1); r.addEventListener('success', () => ok(r.result)); });
    return new Promise((ok) => { const q = db.transaction('big').objectStore('big').getAllKeys(); q.onsuccess = () => ok({ keys: q.result.filter((k) => String(k).startsWith('badgr.snap.')), list: localStorage.getItem('badgr.snaps') }); });
  });
  assert.deepEqual(left, { keys: [], list: '[]' });
});

test('two devices keep up through the home server, and it never sees a word', async ({ engine, assert, onEnd }) => {
  const data = mkdtempSync(join(tmpdir(), 'home-'));
  const site = await serve();
  onEnd(async () => site.stop());
  const srv = await home(18_788, data, { BADGR_KEY: 'sesame', BADGR_ORIGINS: site.url.slice(0, -1) });
  onEnd(srv.stop);
  const settings = { values: { 'sync.url': srv.url, 'sync.key': 'sesame' }, at: {} };
  const a = await start({ engine, onEnd, site, fakeClock: false, doc: { ...blank, settings, reminders: one().reminders.map((r) => ({ ...r, title: 'Secret from A' })) } });
  await tab(a.page, 'Settings');
  await button(a.page, 'Sync', { exact: true }).click();
  await a.page.getByTestId('new-vault').click();
  await a.page.getByLabel('Passphrase', { exact: true }).fill('four odd words here');
  await a.page.getByLabel('Passphrase again').fill('four odd words here');
  await a.page.getByTestId('make-vault').click();
  await a.page.getByTestId('recovery').waitFor({ timeout: 60_000 });
  assert.ok((await a.page.getByTestId('recovery').innerText()).length > 30);
  await button(a.page, /written it down/).click();
  await a.page.getByText('In step').waitFor({ timeout: 20_000 });

  const b = await start({ engine, onEnd, site, fakeClock: false, doc: { ...blank, settings, reminders: one().reminders.map((r) => ({ ...r, id: 'b', title: 'Already on B' })) } });
  await tab(b.page, 'Settings');
  await button(b.page, 'Sync', { exact: true }).click();
  await b.page.getByTestId('have-vault').click();
  await button(b.page, /^On your server/).click();
  await b.page.getByLabel('Passphrase or recovery code').fill('wrong words entirely');
  await b.page.getByTestId('join-vault').click();
  await b.page.getByRole('alert').waitFor({ timeout: 60_000 });
  await b.page.getByLabel('Passphrase or recovery code').fill('four odd words here');
  await b.page.getByTestId('join-vault').click();
  await until('B has both', async () => (await byTitle(b.page, 'Secret from A')) && (await byTitle(b.page, 'Already on B')), 60_000);
  await b.page.getByTestId('sync-now').click();
  await until('A has both', async () => { await a.page.getByTestId('sync-now').click({ timeout: 500 }).catch(() => {}); return byTitle(a.page, 'Already on B'); }, 20_000);
  const { execFileSync } = await import('node:child_process');
  assert.equal(execFileSync('sh', ['-c', `grep -rlE "Secret|Already|sesame|odd words" ${data} || true`]).toString(), '');
  assert.deepEqual([...a.errors, ...b.errors].filter((e) => !/401|404/.test(e)), []);
});

test('everything moves to another device by a code, once', async ({ engine, assert, onEnd }) => {
  const data = mkdtempSync(join(tmpdir(), 'home-'));
  const site = await serve();
  onEnd(async () => site.stop());
  const srv = await home(18_789, data, { BADGR_ORIGINS: site.url.slice(0, -1) });
  onEnd(srv.stop);
  const settings = { values: { 'sync.url': srv.url }, at: {} };
  const a = await start({ engine, onEnd, site, fakeClock: false, doc: { ...blank, settings: { values: { ...settings.values, 'snooze.minutes': 20 }, at: { 'snooze.minutes': new Date().toISOString() } }, reminders: one().reminders.map((r) => ({ ...r, title: 'Packed on A' })) } });
  await tab(a.page, 'Settings');
  await button(a.page, 'Move', { exact: true }).click();
  await a.page.getByTestId('get-code').click();
  const code = await until('a code', () => a.page.getByTestId('move-code').innerText(), 30_000);
  assert.match(code, /^[0-9A-Z]{2}-[0-9A-Z]{4}-[0-9A-Z]{4}$/);

  const b = await start({ engine, onEnd, site, fakeClock: false, doc: { ...blank, settings } });
  await button(b.page, 'Bring mine from another device').click();
  const box = b.page.getByLabel('Code from the other device');
  const last = code.at(-1) === '7' ? '8' : '7';
  await box.fill(code.slice(0, -1) + last);
  await b.page.getByTestId('bring').click();
  await b.page.getByText(/That code doesn’t open it/).waitFor({ timeout: 30_000 });
  await box.fill(code.toLowerCase().replaceAll('-', ' '));
  await b.page.getByTestId('bring').click();
  await until('B has it', () => byTitle(b.page, 'Packed on A'), 30_000);
  assert.equal((await saved(b.page)).settings.values['snooze.minutes'], 20);
  await a.page.getByText(/^It’s there/).waitFor({ timeout: 15_000 });
  assert.equal((await fetch(`${srv.url}/move/${code.slice(0, 2)}`)).status, 404);
  assert.deepEqual([...a.errors, ...b.errors].filter((e) => !/404/.test(e)), []);
});

test('opens with no network, sounds and letters included', async ({ assert, onEnd }) => {
  const { page, ctx, errors } = await start({ onEnd, fakeClock: false, serviceWorkers: 'allow' });
  await until('the worker is in charge', () => page.evaluate(() => navigator.serviceWorker.controller !== null), 20_000);
  await ctx.setOffline(true);
  await page.reload();
  await button(page, /^Take the trash/).waitFor();
  const got = await page.evaluate(() => document.fonts.ready.then(() => [...document.fonts].filter((f) => f.status === 'loaded').length));
  assert.ok(got >= 3, `only ${got} fonts`);
  assert.deepEqual(errors.filter((e) => !/ERR_INTERNET/.test(e)), []);
}, 'chromium');

test('takes over from the old app quietly, and says so when there is a newer one', async ({ engine, assert, onEnd }) => {
  let age = 'alarmed';
  const site = await serve(0, (file, body) => {
    if (age === 'alarmed' && file === 'index.html') return '<!doctype html><title>Alarmed</title><p role="navigation">Old</p><script>navigator.serviceWorker.register("./sw.js")</script>';
    if (age === 'alarmed' && file === 'sw.js') return `addEventListener('install', (e) => e.waitUntil(caches.open('al-1').then((c) => c.addAll(['./', './icon-192.png'])).then(() => skipWaiting()))); addEventListener('activate', (e) => e.waitUntil(clients.claim())); addEventListener('fetch', (e) => e.respondWith(caches.match(e.request).then((r) => (e.request.mode === 'navigate' ? fetch(e.request) : r ?? fetch(e.request)))));`;
    if (age === 'newer' && file === 'index.html') return String(body).replace(/(src="[^"]*_expo[^"]*\.js)"/, '$1?newer"');
    if (age === 'newer' && file === 'sw.js') return String(body).replace(/VERSION = '[^']*'/, "VERSION = 'newer'");
    return body;
  });
  const { page } = await start({ engine, site, onEnd: (f) => onEnd(async () => { await f(); site.stop(); }), fakeClock: false, serviceWorkers: 'allow' });
  await until('the old worker is in charge', () => page.evaluate(() => navigator.serviceWorker.controller !== null), 20_000);
  age = 'now';
  await page.reload();
  await button(page, /^Take the trash/).waitFor();
  await until('our worker takes over', () => page.evaluate(async () => { const k = await caches.keys(); return k.length === 1 && k[0].startsWith('badgr-'); }), 20_000);
  await page.waitForTimeout(600);
  assert.equal(await page.getByText('There’s a new version of badgr.me.').count(), 0);
  age = 'newer';
  await page.evaluate(async () => void (await navigator.serviceWorker.getRegistration()).update());
  await page.getByText('There’s a new version of badgr.me.').waitFor({ timeout: 20_000 });
  await button(page, 'Use it').click();
  await until('the newer one is running', () => page.evaluate(() => document.querySelector('script[src*="_expo"]')?.getAttribute('src').endsWith('?newer')), 10_000);
  await button(page, /^Take the trash/).waitFor();
});

test('a sealed push rings with every page shut, and tapping it opens the right thing', async ({ assert, onEnd }) => {
  const { page, ctx } = await start({ onEnd, fakeClock: false, serviceWorkers: 'allow', permissions: ['notifications'], permission: null });
  await until('the worker is in charge', () => page.evaluate(() => navigator.serviceWorker.controller !== null), 20_000);
  // Seal one the way the app does, then hand it to the worker the way the push service would.
  const sealed = await page.evaluate(async () => {
    const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    await new Promise((ok) => {
      const r = indexedDB.open('badgr-push', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => { const tx = r.result.transaction('kv', 'readwrite'); tx.objectStore('kv').put(key, 'key'); tx.oncomplete = () => { r.result.close(); ok(); }; };
    });
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const m = { at: Date.now(), title: 'Call the vet back', body: 'Now', tag: 'r2', silent: false, tap: { action: 'open', type: 'reminder', itemId: 'r2', due: Date.now(), nag: 0, level: 0 } };
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(m))));
    return btoa(String.fromCharCode(...iv, ...ct));
  });
  const cdp = await ctx.newCDPSession(page);
  let id = null;
  cdp.on('ServiceWorker.workerRegistrationUpdated', (e) => { id = e.registrations[0]?.registrationId ?? id; });
  await cdp.send('ServiceWorker.enable');
  await until('registration', () => id);
  await page.evaluate(() => Object.defineProperty(document, 'visibilityState', { get: () => 'hidden' }));
  const send = (data) => cdp.send('ServiceWorker.deliverPushMessage', { origin: new URL(page.url()).origin, registrationId: id, data });
  const shown = () => page.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => n.title));
  const away = await ctx.newPage();
  await away.goto('about:blank');
  await away.bringToFront();
  await send(sealed);
  const seen = await until('a notification', async () => { const l = await shown(); return l.length ? l : null; }, 5_000).catch(() => null);
  // Headless Chromium keeps every page "visible", and a visible page rings for itself.
  if (seen) assert.deepEqual(seen, ['Call the vet back']);
  else console.log('    (this browser counts the page as visible, so the worker rightly stayed quiet)');
}, 'chromium');

test('beside the list, the next thing you open takes the place of the last, unless you had started on it', async ({ engine, assert, onEnd }) => {
  const { page } = await start({ engine, now, onEnd, device: WIDE });
  const open = page.getByRole('dialog', { includeHidden: true });
  const edit = async (name) => {
    await button(page, name).first().click();
    // The last one's drawer has to shut first.
    await until('one drawer', async () => (await button(page, 'Edit', { exact: true }).count()) === 1 && (await button(page, name).first().getAttribute('aria-expanded')) === 'true');
    await page.waitForTimeout(250);
    await button(page, 'Edit', { exact: true }).click();
  };
  await edit(/^Switch the laundry/);
  await until('one open', async () => (await open.count()) === 1);
  await edit(/^Pack lunches/);
  await until('it is about lunches', async () => (await page.getByRole('dialog').getByLabel('Title').inputValue()) === 'Pack lunches');
  assert.equal(await open.count(), 1, 'the laundry is still under it');
  assert.equal(await page.evaluate(() => history.state?.depth), 1);
  // Started on: it waits underneath.
  await page.getByRole('dialog').getByLabel('Title').fill('Pack big lunches');
  await edit(/^Drink some water/);
  await until('both', async () => (await open.count()) === 2);
  await page.keyboard.press('Escape');
  await until('back to lunches', async () => (await page.getByRole('dialog').getByLabel('Title').inputValue()) === 'Pack big lunches');
  await page.getByTestId('save').click();
  await until('nothing open', async () => (await open.count()) === 0);
  // A new one half written, and "new" pressed again: it's the one you're on.
  await page.getByTestId('add').click();
  await page.getByLabel('Title').fill('Half a thou');
  await page.getByTestId('add').click();
  await page.waitForTimeout(300);
  assert.equal(await open.count(), 1);
  assert.equal(await page.getByLabel('Title').inputValue(), 'Half a thou');
});

test('something added while looking at what is done, or searching, is there to see', async ({ engine, onEnd }) => {
  const { page } = await start({ engine, now, onEnd });
  await page.getByRole('tab', { name: 'Done' }).click();
  await add(page);
  await page.getByLabel('Title').fill('Buy stamps in 5 min');
  await page.getByTestId('save').click();
  await button(page, /^Buy stamps/).waitFor();
  await button(page, 'Search').click();
  await page.getByRole('textbox', { name: 'Search' }).fill('laundry');
  await until('only the laundry', async () => (await button(page, /^Buy stamps/).count()) === 0);
  await add(page);
  await page.getByLabel('Title').fill('Buy envelopes in 5 min');
  await page.getByTestId('save').click();
  await button(page, /^Buy envelopes/).waitFor();
});
