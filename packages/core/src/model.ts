/** The merged data model. `docs/plans/badgr-2.md` says where each part came from. */

export type Iso = string;

/** Deletes are marks, not removals: undo, the trash and sync all depend on that. */
export interface Stamped {
  id: string;
  createdAt: Iso;
  updatedAt: Iso;
  deletedAt: Iso | null;
}

export type Escalate = "none" | "tighten" | "louder" | "both";

export interface Nag {
  /** `default` follows Settings, so changing it there changes every reminder still on default. */
  mode: "default" | "off" | "on";
  everyMin: number;
  /** Nags after the alarm itself. `null` = until it's done. */
  times: number | null;
  escalate: Escalate;
  until: Iso | null;
}

export type RepeatUnit = "none" | "hour" | "day" | "week" | "month" | "year";

export interface Repeat {
  unit: RepeatUnit;
  every: number;
  /** Weekly only: 0 = Sunday. Empty means the weekday it started on. */
  days: number[];
  /** Monthly only: the 14th, the second Tuesday, or the last day. */
  monthBy: "date" | "weekday" | "last";
  /** Count from the calendar, or from when it was finished. */
  from: "schedule" | "done";
  end: "never" | "now" | "date" | "count";
  endDate: Iso | null;
  endCount: number;
  left: number | null;
  /** Finishes itself when it rings. */
  auto: boolean;
}

export interface Rounds {
  on: boolean;
  everyMin: number;
  end: "day" | "count" | "duration";
  count: number;
  durationMin: number;
  /** `clock`: on schedule. `after`: the wait starts when you finish the last one. */
  mode: "clock" | "after";
  auto: boolean;
}

export type LeadUnit = "minutes" | "hours" | "days" | "weeks";

export interface HeadsUp {
  on: boolean;
  amount: number;
  unit: LeadUnit;
  melody: string;
  show: boolean;
  sound: boolean;
}

export interface AtPlace {
  placeId: string;
  trigger: "arrive" | "leave";
  /** Keep it for next time once it's done. */
  again: boolean;
  /** Last crossing. Nags count from here. */
  firedAt: Iso | null;
}

export interface Reminder extends Stamped {
  title: string;
  notes: string;
  categoryId: string | null;
  priority: 0 | 1 | 2 | 3;
  /** The occurrence being waited on, as scheduled. Snoozing never touches it. */
  dueAt: Iso | null;
  /** Where the series started, so the 31st stays the 31st. */
  anchorAt: Iso | null;
  /** This occurrence's own place in the series. A nudge moves `dueAt` and leaves this alone. */
  slotAt: Iso | null;
  snoozedUntil: Iso | null;
  /** Snoozes since it was last finished. Drives the voice. */
  snoozes: number;
  completedAt: Iso | null;
  /** The power button: still listed, makes no noise. */
  pausedAt: Iso | null;
  nag: Nag;
  /** Minutes, or null for the default in Settings. */
  snoozeMin: number | null;
  repeat: Repeat;
  rounds: Rounds;
  /** First round of the current run. */
  roundBase: Iso | null;
  roundIndex: number;
  headsUp: HeadsUp;
  /** A melody id, or null for the default in Settings. */
  melody: string | null;
  show: boolean;
  sound: boolean;
  place: AtPlace | null;
  doneCount: number;
  /** Where it was imported from, so importing twice can't duplicate it. */
  source: string | null;
}

export interface Step {
  id: string;
  title: string;
  seconds: number;
}

export interface Run {
  /** Epoch ms while running, null while stopped. */
  startedAt: number | null;
  /** Time already counted before `startedAt`. */
  bankedMs: number;
  /** From the +1m button, all together. Kept apart so Reset goes back to what you set. */
  addedMs: number;
  /** Which step or round each bit of that went to, counting every round's steps in one line. The rest is on the last. */
  adds?: readonly (readonly [step: number, ms: number])[];
  /** Queue that waits for you: the step it may not pass. */
  gate: number | null;
  ackAt: number | null;
}

export interface Timer extends Stamped {
  title: string;
  notes: string;
  categoryId: string | null;
  kind: "down" | "up" | "queue";
  seconds: number;
  /** Count up from here. */
  since: Iso | null;
  steps: Step[];
  loops: number;
  /** Queue: roll into the next step by itself. */
  handsFree: boolean;
  melody: string | null;
  run: Run;
}

export interface Category extends Stamped {
  name: string;
  color: string;
  scope: "reminder" | "timer";
}

export interface Place extends Stamped {
  name: string;
  address: string;
  lat: number;
  lng: number;
  radius: number;
  /** Imported with a name but no position. Never watched until someone puts the pin in. */
  unplaced: boolean;
}

export interface SettingsBag {
  values: Record<string, unknown>;
  /** When each one was changed, so two devices merge setting by setting. */
  at: Record<string, Iso>;
}

export interface Doc {
  v: 2;
  reminders: Reminder[];
  timers: Timer[];
  categories: Category[];
  places: Place[];
  settings: SettingsBag;
  /**
   * What the trash has let go of: id, and when it was last touched. Without it, a device that was off
   * for a month would hand everything you'd deleted straight back.
   */
  gone?: Record<string, Iso>;
}

export const COLLECTIONS = ["reminders", "timers", "categories", "places"] as const;
export type Collection = (typeof COLLECTIONS)[number];

export const EMPTY_RUN: Run = { startedAt: null, bankedMs: 0, addedMs: 0, gate: null, ackAt: null };

export const NO_REPEAT: Repeat = {
  unit: "none",
  every: 1,
  days: [],
  monthBy: "date",
  from: "schedule",
  end: "never",
  endDate: null,
  endCount: 10,
  left: null,
  auto: false,
};

export const NO_ROUNDS: Rounds = {
  on: false,
  everyMin: 60,
  end: "day",
  count: 3,
  durationMin: 180,
  mode: "clock",
  auto: false,
};

export const NO_HEADS_UP: HeadsUp = {
  on: false,
  amount: 15,
  unit: "minutes",
  melody: "chime",
  show: true,
  sound: true,
};

export const DEFAULT_NAG: Nag = { mode: "default", everyMin: 5, times: 6, escalate: "none", until: null };

let seed = 0;

/** Sortable, unique across devices. Uses the platform's CSPRNG when there is one. */
export function uid(now = Date.now()): string {
  const bytes = new Uint8Array(8);
  const c = (globalThis as { crypto?: { getRandomValues?: (b: Uint8Array) => Uint8Array } }).crypto;
  if (c?.getRandomValues) c.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  seed = (seed + 1) % 1296;
  let tail = "";
  for (const b of bytes) tail += (b % 36).toString(36);
  return now.toString(36).padStart(9, "0") + seed.toString(36).padStart(2, "0") + tail;
}

export function stamp(now: number): Stamped {
  const t = new Date(now).toISOString();
  return { id: uid(now), createdAt: t, updatedAt: t, deletedAt: null };
}

export function newReminder(now: number, patch: Partial<Reminder> = {}): Reminder {
  const dueAt = patch.dueAt ?? null;
  return {
    ...stamp(now),
    title: "",
    notes: "",
    categoryId: null,
    priority: 0,
    dueAt,
    anchorAt: dueAt,
    slotAt: dueAt,
    snoozedUntil: null,
    snoozes: 0,
    completedAt: null,
    pausedAt: null,
    nag: { ...DEFAULT_NAG },
    snoozeMin: null,
    repeat: { ...NO_REPEAT, days: [] },
    rounds: { ...NO_ROUNDS },
    roundBase: null,
    roundIndex: 0,
    headsUp: { ...NO_HEADS_UP },
    melody: null,
    show: true,
    sound: true,
    place: null,
    doneCount: 0,
    source: null,
    ...patch,
  };
}

export function newTimer(now: number, patch: Partial<Timer> = {}): Timer {
  return {
    ...stamp(now),
    title: "",
    notes: "",
    categoryId: null,
    kind: "down",
    seconds: 300,
    since: null,
    steps: [],
    loops: 1,
    handsFree: true,
    melody: null,
    run: { ...EMPTY_RUN },
    ...patch,
  };
}

export const CATEGORY_COLORS = [
  "#5B9CF5",
  "#4DBB7E",
  "#F0A32F",
  "#E8695F",
  "#B084F0",
  "#3FB8C4",
  "#E9D04B",
  "#9BA0A8",
] as const;

export function starterCategories(now: number): Category[] {
  const rows: [string, string, Category["scope"], string][] = [
    ["cat-home", "Home", "reminder", CATEGORY_COLORS[0]],
    ["cat-ideas", "Ideas", "reminder", CATEGORY_COLORS[2]],
    ["cat-shopping", "Shopping", "reminder", CATEGORY_COLORS[1]],
    ["cat-cooking", "Cooking", "timer", CATEGORY_COLORS[2]],
    ["cat-games", "Games", "timer", CATEGORY_COLORS[0]],
    ["cat-exercise", "Exercise", "timer", CATEGORY_COLORS[1]],
  ];
  // Fixed ids and a fixed old date: two fresh installs that sync don't end up with two "Home"s,
  // and anything the person changed beats the starter copy.
  void now;
  const t = "2020-01-01T00:00:00.000Z";
  return rows.map(([id, name, scope, color]) => ({ id, name, scope, color, createdAt: t, updatedAt: t, deletedAt: null }));
}

export function emptyDoc(now: number): Doc {
  return {
    v: 2,
    reminders: [],
    timers: [],
    categories: starterCategories(now),
    places: [],
    settings: { values: {}, at: {} },
  };
}

export const isLive = (x: Stamped): boolean => x.deletedAt === null;
export const isOpen = (r: Reminder): boolean => r.deletedAt === null && r.completedAt === null;
