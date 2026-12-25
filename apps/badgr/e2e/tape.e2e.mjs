/** Time you can see: the strip along the top, and the ruler you drag in an editor. */
import { add, button, saved, start, tab, until } from './kit.mjs';

const now = new Date('2026-12-14T19:05:00-08:00').getTime();
const M = 60_000;
const H = 60 * M;
const iso = (t) => new Date(t).toISOString();
const row = (id, title, at, more = {}) => ({ id, title, createdAt: iso(now), updatedAt: iso(now), dueAt: iso(at), ...more });
const doc = (reminders, values = {}) => ({ v: 2, reminders, timers: [], places: [], settings: { values, at: {} } });
const HOUR_PX = 72;

/** Presses on the tape and pulls, the way a finger does: in steps, then lets go standing still. */
async function pull(page, by, look) {
  const b = await page.getByTestId('ruler').boundingBox();
  const x = b.x + b.width / 2;
  const y = b.y + b.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) {
    await page.mouse.move(x + (by * i) / 12, y);
    await page.waitForTimeout(12);
    if (i === 12) await look?.();
  }
  await page.waitForTimeout(180);
  await page.mouse.move(x + by, y);
  await page.waitForTimeout(60);
  await page.mouse.up();
}
const clock = (page, text) => until(`the clock says ${text}`, () => page.getByRole('button', { name: `Time, ${text}. Change it` }).isVisible());

test('dragging the hours sets the time, and the clock keeps up', async ({ engine, assert, onEnd }) => {
  const { page } = await start({ engine, now, onEnd, doc: doc([row('a', 'Dinner', now + 26 * H)]) });
  await button(page, /^Dinner/).click();
  await button(page, 'Edit', { exact: true }).click();
  await page.getByTestId('ruler').waitFor();
  await page.waitForTimeout(400);
  await clock(page, '9:05 PM');
  // An hour to the left is an hour later.
  await pull(page, -HOUR_PX, () => clock(page, '10:05 PM'));
  await clock(page, '10:05 PM');
  await pull(page, HOUR_PX * 2);
  await clock(page, '8:05 PM');
  // Over midnight, and the day goes with it.
  await pull(page, -HOUR_PX * 2.5);
  await pull(page, -HOUR_PX * 2.5);
  await clock(page, '1:05 AM');
  assert.match(await page.getByRole('button', { name: /^Date, / }).getAttribute('aria-label'), /Date, (Wednesday|Dec|\w+day)/);
  await page.getByTestId('save').click();
  const r = await until('saved', async () => (await saved(page)).reminders[0].dueAt !== iso(now + 26 * H) && (await saved(page)).reminders[0]);
  assert.equal(r.dueAt, iso(now + 30 * H));
});

test('the ruler answers to a tap and to the keyboard, and stops at now', async ({ engine, assert, onEnd }) => {
  const { page } = await start({ engine, now, onEnd, fakeClock: false, doc: doc([]) });
  const t = Date.now();
  await add(page);
  const ruler = page.getByTestId('ruler');
  const at = async () => Number(await ruler.getAttribute('aria-valuenow'));
  const first = await at();
  const b = await ruler.boundingBox();
  const needle = Math.round(b.width * 0.34);
  await page.mouse.click(b.x + needle + HOUR_PX * 2, b.y + 40);
  await until('two hours on', async () => (await at()) === (first + 120) % 1440);
  await ruler.focus();
  await page.keyboard.press('ArrowRight');
  await until('five minutes on', async () => (await at()) === (first + 125) % 1440);
  await page.keyboard.press('PageDown');
  await until('an hour back', async () => (await at()) === (first + 65) % 1440);
  // Nobody can be reminded yesterday.
  for (let i = 0; i < 4; i++) await pull(page, 170);
  await page.waitForTimeout(500);
  await page.getByLabel('Title').fill('soon');
  await page.getByTestId('save').click();
  const r = await until('added', async () => (await saved(page)).reminders[0]);
  const due = new Date(r.dueAt).getTime();
  assert.ok(due > t && due < Date.now() + 10 * M, `held at the next five minutes, not ${r.dueAt}`);
});

test('the ruler and the clock never disagree, whichever is touched', async ({ engine, assert, onEnd }) => {
  const { page } = await start({ engine, now, onEnd, doc: doc([row('a', 'Dinner', now + 26 * H)]) });
  await button(page, /^Dinner/).click();
  await button(page, 'Edit', { exact: true }).click();
  const ruler = page.getByTestId('ruler');
  await ruler.waitFor();
  /** The hour printed nearest the needle, read off the screen. */
  const under = () => page.evaluate(() => {
    const el = document.querySelector('[data-testid="ruler"]');
    const box = el.getBoundingClientRect();
    const needle = box.left + Math.round(box.width * 0.34);
    const all = [...el.querySelectorAll('[dir="auto"]')].filter((x) => /^\d+[AP]M$/.test(x.textContent)).map((x) => { const r = x.getBoundingClientRect(); return { text: x.textContent, off: r.left + r.width / 2 - needle }; });
    return all.sort((p, q) => Math.abs(p.off) - Math.abs(q.off))[0];
  });
  await button(page, '12:00 PM', { exact: true }).click();
  await until('noon under the needle', async () => { const u = await under(); return u.text === '12PM' && Math.abs(u.off) < 2; });
  await button(page, '9:00 PM', { exact: true }).click();
  await until('nine under the needle', async () => { const u = await under(); return u.text === '9PM' && Math.abs(u.off) < 2; });
  // Far away, by the calendar: it jumps instead of winding through a year.
  await page.getByRole('button', { name: /^Date, / }).click();
  for (let i = 0; i < 12; i++) await button(page, 'Month after').click();
  await button(page, 'Saturday December 25').click();
  await until('still nine, a year on', async () => { const u = await under(); return u.text === '9PM' && Math.abs(u.off) < 2; });
  await pull(page, -HOUR_PX);
  await clock(page, '10:00 PM');
  await page.getByTestId('save').click();
  const r = await until('saved', async () => { const x = (await saved(page)).reminders[0]; return x.dueAt.startsWith('2027') && x; });
  assert.equal(r.dueAt, new Date('2027-12-25T22:00:00-08:00').toISOString());
});

test('the tape along the top shows what is coming, and opens what you touch', async ({ engine, assert, onEnd }) => {
  const list = [row('l', 'Late one', now - H), row('b', 'In three hours', now + 3 * H), ...Array.from({ length: 30 }, (_, i) => row(`x${i}`, `Filler ${i}`, now + 3 * H + (i + 1) * M)), row('z', 'Much later', now + 10 * H)];
  const { page } = await start({ engine, now, onEnd, doc: doc(list, { 'nag.on': false }) });
  const tape = page.getByTestId('tape');
  assert.match(await tape.getAttribute('aria-label'), /The next 12 hours, 32 to ring, 1 missed, next .*10:05 PM/);
  const b = await tape.boundingBox();
  const zero = 12 + 68 + 12;
  const x = (h) => b.x + zero + (h * (b.width - zero)) / 12;
  await page.mouse.click(x(-1), b.y + 20);
  await until('the late one opened', async () => (await button(page, /^Late one/).getAttribute('aria-expanded')) === 'true');
  // Off the bottom of the page: it comes to you.
  await page.mouse.click(x(10), b.y + 20);
  await until('the far one opened, in sight', async () => { const r = button(page, /^Much later/); const y = (await r.boundingBox())?.y; return (await r.getAttribute('aria-expanded')) === 'true' && y > b.y + b.height && y < 700; });
});

// Where the clocks change, where they change by half an hour, and where the hour isn't London's.
const NIGHTS = [
  ['America/Los_Angeles', '2027-03-13T18:00:00-08:00', 14],
  ['America/New_York', '2026-10-31T19:00:00-04:00', 13],
  ['Australia/Lord_Howe', '2027-04-03T15:00:00+11:00', 15],
  ['Asia/Kolkata', '2026-12-14T09:10:00+05:30', 20],
  ['Asia/Kathmandu', '2026-12-14T09:10:00+05:45', 20],
  ['Europe/London', '2027-03-27T20:00:00+00:00', 12],
];
test('every hour is where it belongs, in any zone, on the night the clocks change', async ({ engine, assert, onEnd }) => {
  for (const [timezoneId, when, ahead] of NIGHTS) {
    const from = new Date(when).getTime();
    const due = from + ahead * H;
    const { page, end } = await start({ engine, now: from, onEnd, timezoneId, doc: { ...doc([row('a', 'Nap', due), row('b', 'Before', from + H)], { 'time.clock': '24' }) } });
    const says = await page.getByTestId('tape').evaluate((el) => {
      const box = el.getBoundingClientRect();
      return { width: box.width, hours: [...el.querySelectorAll('[dir="auto"]')].filter((x) => /^\d+$/.test(x.textContent)).map((x) => { const r = x.getBoundingClientRect(); return [Number(x.textContent), r.left + r.width / 2 - box.left]; }) };
    });
    const local = (t) => { const [h, m] = new Date(t).toLocaleTimeString('en-GB', { timeZone: timezoneId, hour: '2-digit', minute: '2-digit' }).split(':').map(Number); return h + m / 60; };
    /** Within a pixel or so of that hour. Either side of a change of clocks a pixel is an hour. */
    const near = (t, hour, slack) => [-slack, 0, slack].some((d) => { const off = Math.abs(local(t + d) - hour); return Math.min(off, 24 - off) < 0.02 + slack / H; });
    const zero = 12 + 68 + 12;
    assert.ok(says.hours.length > 1, `${timezoneId}: hours along the top`);
    for (const [h, x] of says.hours) { const t = from + ((x - zero) * 12 * H) / (says.width - zero); assert.ok(near(t, h, 3 * M), `${timezoneId}: ${h}:00 along the top is at ${local(t).toFixed(2)}`); }
    await button(page, /^Nap/).click();
    await button(page, 'Edit', { exact: true }).click();
    await page.getByTestId('ruler').waitFor();
    await page.waitForTimeout(500);
    const seen = await page.getByTestId('ruler').evaluate((el) => {
      const box = el.getBoundingClientRect();
      const needle = box.left + Math.round(box.width * 0.34);
      return [...el.querySelectorAll('[dir="auto"]')].filter((x) => /^\d+$/.test(x.textContent)).map((x) => { const r = x.getBoundingClientRect(); return [Number(x.textContent), r.left + r.width / 2 - needle]; });
    });
    assert.ok(seen.length >= 24, `${timezoneId}: ${seen.length} hours on the ruler`);
    for (const [h, x] of seen) { const t = due + (x / HOUR_PX) * H; assert.ok(near(t, h, M), `${timezoneId}: ${h}:00 on the ruler is at ${local(t).toFixed(2)}`); }
    await end();
  }
});

test('no tape when there is nothing on it, or you do not want it, and no ruler either', async ({ engine, assert, onEnd }) => {
  const one = await start({ engine, now, onEnd, doc: doc([row('z', 'Next week', now + 7 * 24 * H)]) });
  await button(one.page, /^Next week/).waitFor();
  assert.equal(await one.page.getByTestId('tape').count(), 0);
  await one.end();
  const { page } = await start({ engine, now, onEnd, fakeClock: false, doc: doc([row('a', 'Soon', Date.now() + H)], { 'list.tape': 'off', 'add.ruler': false }) });
  await button(page, /^Soon/).waitFor();
  assert.equal(await page.getByTestId('tape').count(), 0);
  await add(page);
  assert.equal(await page.getByTestId('ruler').count(), 0);
  await page.getByTestId('close').click();
  await tab(page, 'Settings');
  await page.getByLabel('Find a setting').fill('ruler');
  await page.getByRole('switch', { name: 'Drag a ruler to set the time' }).click();
  await page.getByRole('radio', { name: '24 hours' }).or(button(page, /The tape along the top/)).first().click();
  await tab(page, 'Reminders');
  await add(page);
  await page.getByTestId('ruler').waitFor();
});

test('put it off until any time you slide to, from the list and from the ringing page', async ({ engine, assert, onEnd }) => {
  const nag = { mode: 'on', everyMin: 10, times: 3, escalate: 'none', until: null };
  const { page } = await start({ engine, now, onEnd, doc: doc([row('a', 'Dinner', now + 26 * H, { repeat: { unit: 'day', every: 1, days: [], monthBy: 'date', from: 'schedule', end: 'never', endCount: 1, left: null, endDate: null, auto: false } }), row('b', 'Oven', now + 5 * M, { nag })]) });
  const get = async (id) => (await saved(page)).reminders.find((r) => r.id === id);
  await button(page, /^Dinner/).click();
  await button(page, 'Snooze', { exact: true }).click();
  await button(page, 'Pick a time to snooze until').click();
  await button(page, 'Snooze until 7:20 PM').waitFor();
  await page.waitForTimeout(500);
  // Just above the hours, by a thumb in a hurry: that must not swipe the row, which would finish it.
  const near = await page.getByTestId('ruler').boundingBox();
  await page.mouse.move(near.x + 40, near.y - 12);
  await page.mouse.down();
  await page.mouse.move(near.x + 260, near.y - 12, { steps: 8 });
  await page.mouse.up();
  assert.equal((await get('a')).doneCount ?? 0, 0, 'it finished it');
  await pull(page, -HOUR_PX);
  await button(page, 'Snooze until 8:20 PM').click();
  await until('put off', async () => (await get('a')).snoozedUntil === iso(now + 75 * M));
  assert.equal((await get('a')).dueAt, iso(now + 26 * H), 'it moved the ones it repeats on');
  assert.equal(await button(page, 'Snooze', { exact: true }).count(), 1, 'dragging the hours dragged the row too');
  // The same on the page that rings.
  await page.clock.fastForward(5 * M + 2_000);
  const ring = page.getByRole('alertdialog');
  await ring.waitFor();
  await ring.getByRole('button', { name: 'Pick a time to snooze until' }).click();
  await ring.getByRole('button', { name: 'Back' }).click();
  await ring.getByRole('button', { name: 'Pick a time to snooze until' }).click();
  await page.waitForTimeout(300);
  await pull(page, -HOUR_PX / 2);
  await ring.getByTestId('snooze-until').click();
  await until('put off', async () => (await get('b')).snoozedUntil);
  const at = new Date((await get('b')).snoozedUntil).getTime();
  assert.ok(Math.abs(at - (now + 50 * M)) <= 5 * M, `it's ${(at - now) / M} minutes on`);
  assert.equal(await ring.count(), 0);
});

test('a timer you stopped is not scratched in as one you let go by', async ({ engine, assert, onEnd }) => {
  const timer = (ackAt) => ({ id: 't', title: 'Tea', kind: 'down', seconds: 60, createdAt: iso(now - H), updatedAt: iso(now - H), run: { startedAt: now - 10 * M, bankedMs: 0, addedMs: 0, gate: null, ackAt } });
  const one = await start({ engine, now, onEnd, doc: { ...doc([]), timers: [timer(null)] } });
  assert.equal(await one.page.getByTestId('tape').count(), 1, 'one still waiting on you is');
  const two = await start({ engine, now, onEnd, doc: { ...doc([]), timers: [timer(now - 8 * M)] } });
  await button(two.page, 'Search').waitFor();
  assert.equal(await two.page.getByTestId('tape').count(), 0);
});
