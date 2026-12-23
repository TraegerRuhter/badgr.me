/** A made-up but believable day, for screenshots and tests. Times are relative to `now`. */
export function seed(now = Date.now()) {
  const M = 60_000;
  const H = 60 * M;
  const iso = (t) => new Date(t).toISOString();
  const day = (n, h, m = 0) => { const d = new Date(now); d.setDate(d.getDate() + n); d.setHours(h, m, 0, 0); return d.getTime(); };
  let n = 0;
  const r = (title, due, more = {}) => ({ id: `r${++n}`, createdAt: iso(now - 9 * H), updatedAt: iso(now - 9 * H), deletedAt: null, title, dueAt: due === null ? null : iso(due), ...more });
  const floor = Math.floor(now / M) * M;
  const reminders = [
    r('Take the trash out', floor - 31 * M, { repeat: { unit: 'week', days: [new Date(now).getDay()] }, categoryId: 'cat-home' }),
    r('Call the vet back', floor - 12 * M, { priority: 3, snoozes: 2, snoozedUntil: iso(floor - 12 * M), notes: 'Ask about the shots' }),
    r('Switch the laundry', floor + 25 * M, { categoryId: 'cat-home' }),
    r('Drink some water', floor + 2 * H, { rounds: { on: true, everyMin: 90, end: 'day' } }),
    r('Pack lunches', day(1, 6, 45), { repeat: { unit: 'week', days: [1, 2, 3, 4, 5] }, categoryId: 'cat-home' }),
    r('Grocery run', day(1, 17, 30), { categoryId: 'cat-shopping', notes: '- [x] Eggs\n- [ ] Oat milk\n- [ ] Coffee\n- [ ] Batteries' }),
    r('Change the furnace filter', day(3, 10), { repeat: { unit: 'month', every: 3 }, headsUp: { on: true, amount: 1, unit: 'days' } }),
    r('Renew the car tabs', day(24, 9), { priority: 2 }),
    r('Look into lithophane frames', null, { categoryId: 'cat-ideas' }),
    r('Pay the water bill', day(-1, 12), { completedAt: iso(now - 5 * H) }),
    r('Email the landlord', day(-2, 12), { completedAt: iso(now - 26 * H) }),
    r('Pick up the package', null, { place: { placeId: 'p1', trigger: 'arrive', again: false, firedAt: null } }),
    r('Lock the back door', null, { place: { placeId: 'p2', trigger: 'leave', again: true, firedAt: null } }),
  ];
  const t = (id, title, more) => ({ id, createdAt: iso(now), updatedAt: iso(now), deletedAt: null, title, ...more });
  const step = (id, title, seconds) => ({ id, title, seconds });
  const timers = [
    t('t1', 'Pizza', { seconds: 14 * 60, categoryId: 'cat-cooking', run: { startedAt: now - 5 * M - 12_000, bankedMs: 0, addedMs: 0, gate: null, ackAt: null } }),
    t('t2', 'Stretching', { kind: 'queue', loops: 2, categoryId: 'cat-exercise', steps: [step('a', 'Hamstrings', 45), step('b', 'Shoulders', 60), step('c', 'Rest', 20)], run: { startedAt: now - 70_000, bankedMs: 0, addedMs: 0, gate: null, ackAt: null } }),
    t('t3', 'Tea', { seconds: 240 }),
    t('t4', 'Since the last haircut', { kind: 'up', since: iso(now - 19 * 24 * H), run: { startedAt: now - 1000, bankedMs: 19 * 24 * H, addedMs: 0, gate: null, ackAt: null } }),
  ];
  const places = [
    t('p1', undefined, { name: 'Post office', address: '101 Main St', lat: 45.5231, lng: -122.6765, radius: 150 }),
    t('p2', undefined, { name: 'Home', address: 'A made-up street', lat: 45.5152, lng: -122.6584, radius: 120 }),
  ];
  return { v: 2, reminders, timers, places, categories: undefined, settings: { values: {}, at: {} } };
}
export const store = (doc) => ({ 'badgr.head': 'a', 'badgr.doc.a': JSON.stringify(doc) });
