/**
 * A day and a bit with badgr.me left open. Every ring that takes over the screen is written down, and
 * the list has to be the one the engine drew up beforehand: nothing missed, nothing extra, no minute off.
 *   DAYS=5,6,7 node e2e/run.mjs chromium "a whole day"
 */
import { alertsBetween, cleanDoc, isAuto, resolve, setTimeZone } from '@alarmed/core';
import { start } from './kit.mjs';

const M = 60_000;
const H = 60 * M;
const HOURS = 26;
const now = new Date('2026-12-14T19:05:00-08:00').getTime();
const iso = (t) => new Date(t).toISOString();

for (const seed of (process.env.DAYS ?? '6').split(',').map(Number)) {
  test(`a whole day rings to plan (${seed})`, async ({ engine, assert, onEnd }) => {
    let x = seed;
    const r = (n) => (x = (x * 48271) % 2147483647) % n;
    const units = ['none', 'hour', 'day', 'none', 'week'];
    const reminders = Array.from({ length: 14 }, (_, i) => ({
      id: `r${i}`, title: `Thing ${i}`, createdAt: iso(now), updatedAt: iso(now), dueAt: iso(now + (1 + r(20 * 60)) * M), priority: r(4),
      repeat: { unit: units[r(5)], every: 1 + r(3), auto: r(3) === 0 },
      rounds: { on: r(4) === 0, everyMin: 30 + r(90), end: 'day', auto: r(2) === 0 },
      nag: { mode: ['default', 'on', 'off'][r(3)], everyMin: [5, 17, 45][r(3)], times: 1 + r(5), escalate: 'none', until: null },
    }));
    const doc = { v: 2, reminders, timers: [], places: [], settings: { values: { 'quiet.on': r(2) === 0, 'nag.on': true, 'nag.times': 3, 'nag.every': 20 }, at: {} } };
    const { page, errors } = await start({ engine, now, doc, onEnd });

    setTimeZone('America/Los_Angeles');
    const d = cleanDoc(doc, now);
    const plan = alertsBetween(d, resolve(d.settings), now, now + HOURS * H - 1, 1e6)
      .filter((a) => a.kind !== 'heads' && !a.hushed && !isAuto(d.reminders.find((q) => q.id === a.itemId)))
      .map((a) => `${Math.floor((a.at - now) / M)} ${d.reminders.find((q) => q.id === a.itemId).title}`);

    const rang = new Set();
    for (let m = 0; m < HOURS * 60; m++) {
      // Just past each minute, so what's due on the dot has gone off.
      await page.clock.runFor(m ? M : 2_000);
      const ring = page.getByRole('alertdialog');
      for (let k = 0; k < 20 && (await ring.count()); k++) {
        rang.add(`${m} ${await ring.getByRole('heading').first().innerText()}`);
        await page.getByRole('button', { name: /^Not now/ }).click();
      }
    }
    assert.ok(plan.length > 5, 'a day with hardly anything in it proves nothing');
    assert.deepEqual([...rang].sort(), [...new Set(plan)].sort());
    assert.deepEqual(errors, []);
  });
}
