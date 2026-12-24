/** Bringing people over from the two old apps without losing anything or changing how it behaves. */
import { cleanDoc, isDoc } from "./doc";
import type { Task } from "./legacy/task";
import { type Doc, type Repeat, NO_REPEAT, emptyDoc } from "./model";
import { iso, ms } from "./time";

type Raw = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const rec = (v: unknown): Raw => (typeof v === "object" && v !== null ? (v as Raw) : {});
const rows = (v: unknown): Raw[] => (Array.isArray(v) ? v.map(rec) : []);

const ALARMED_REPEAT: Record<string, Partial<Repeat>> = {
  daily: { unit: "day" },
  weekday: { unit: "week", days: [1, 2, 3, 4, 5] },
  weekly: { unit: "week" },
  monthly: { unit: "month" },
  yearly: { unit: "year" },
};

export const isAlarmed = (v: unknown): boolean => rec(v).version === 1 && Array.isArray(rec(v).reminders);

/** Alarmed (web or iPhone), including its backup files. */
export function fromAlarmed(value: unknown, now: number): Doc {
  const d = rec(value);
  const t = iso(now);
  const reminders = rows(d.reminders).map((r) => {
    const rep = rec(r.repeat);
    const dm = rec(r.dayMinder);
    const nag = rec(r.nagMe);
    const pre = rec(r.preAlarm);
    const repeats = rep.rule && rep.rule !== "never";
    return {
      id: r.id, title: r.title, notes: r.notes, categoryId: r.categoryId, createdAt: r.createdAt ?? t, updatedAt: t,
      dueAt: r.alarmAt ?? null,
      completedAt: r.status === "done" ? (r.completedAt ?? t) : null,
      nag: { mode: nag.isDefault ? "default" : nag.enabled ? "on" : "off", everyMin: nag.intervalMinutes, times: nag.maxRepetitions === undefined ? 6 : nag.maxRepetitions },
      snoozeMin: r.snoozeIsDefault ? null : r.actionableSnoozeMinutes,
      repeat: {
        ...NO_REPEAT, ...(repeats ? ALARMED_REPEAT[rep.rule] : {}),
        end: ({ forever: "never", now: "now", on_date: "date", after_count: "count" } as Raw)[rep.endMode] ?? "never",
        endDate: rep.endDate, endCount: rep.endCount, left: rep.remainingReps ?? null, auto: rep.autoComplete,
      },
      rounds: {
        on: dm.enabled, everyMin: dm.intervalMinutes, end: ({ off: "day", count: "count", duration: "duration" } as Raw)[dm.endMode],
        count: dm.endCount, durationMin: dm.endDurationMinutes, mode: "clock", auto: dm.autoComplete,
      },
      roundBase: r.dayMinderBaseAt ?? null,
      slotAt: r.dayMinderBaseAt ?? r.alarmAt ?? null,
      anchorAt: r.dayMinderBaseAt ?? r.alarmAt ?? null,
      headsUp: { on: pre.enabled, amount: pre.leadValue, unit: pre.leadUnit, melody: pre.melodyId, show: pre.alertMessage, sound: pre.sound },
      melody: r.melodyId === "alarmed" ? null : r.melodyId,
      show: r.alertMessage, sound: r.sound,
      place: r.location ? { placeId: r.location.locationId, trigger: r.location.trigger } : null,
    };
  });
  const timers = rows(d.timers).map((x) => {
    const run = rec(x.run);
    const items = rows(x.queueItems);
    const kind = x.mode === "count_up" ? "up" : x.mode === "queue" ? "queue" : "down";
    // Its queues kept a step number and the time into that step; ours is one line from the start.
    const passed = kind === "queue" ? items.slice(0, run.queueIndex ?? 0).reduce((n, i) => n + (i.durationSeconds ?? 0) * 1000, 0) : 0;
    const going = Boolean(x.isActive) && typeof run.startedAt === "number";
    const since = ms(x.startDate);
    return {
      id: x.id, title: x.title, notes: x.notes, categoryId: x.categoryId, createdAt: t, updatedAt: t, kind,
      seconds: x.durationSeconds, since: x.startDate ?? null, melody: x.melodyId === "beeper" ? null : x.melodyId,
      steps: items.map((i) => ({ id: i.id, title: i.title, seconds: i.durationSeconds })),
      run: {
        startedAt: going ? (kind === "up" && since !== null ? since : run.startedAt) : null,
        bankedMs: kind === "up" && going ? 0 : passed + (run.elapsedBeforeMs ?? 0),
        ackAt: run.finished ? now : null,
      },
    };
  });
  const s = rec(d.settings);
  const nf = rec(s.notif);
  const map: Raw = {
    "look.mode": s.appearance, "look.coat": s.darkStyle ?? undefined, "look.size": s.useSystemTextSize ? undefined : s.textScale, "look.phoneSize": s.useSystemTextSize,
    "look.boldIcons": s.boldGraphics, "look.fillIcons": s.fillGraphics, "look.boldTitles": s.boldTitles, "look.rotation": s.rotation,
    "alerts.paused": s.pauseAllAlarms, "alerts.auto": s.includeAutoComplete, "alerts.openNotes": s.autoViewNotesFromAlert,
    "alerts.reminders": nf.reminders?.alerts, "alerts.remindersSound": nf.reminders?.sounds, "alerts.remindersNag": nf.reminders?.nagMe,
    "alerts.places": nf.location?.alerts, "alerts.placesSound": nf.location?.sounds, "alerts.placesNag": nf.location?.nagMe,
    "alerts.timers": nf.timers?.alerts, "alerts.timersSound": nf.timers?.sounds,
    "add.checklist": s.defaultChecklistMode === "checklist" ? "checklist" : undefined, "repeat.uncheck": s.autoResetChecklists,
    "add.more": s.newEntryMoreButton, "add.caps": s.autoCapitalize, "time.weekStart": s.startWeekOn === undefined ? undefined : String(s.startWeekOn),
    "time.zone": s.timeZoneOverride ?? undefined, "sound.haptics": s.inAppVibrate,
    "import.list": s.importList === "Reminders" ? undefined : s.importList, "import.undated": s.importUndated, "import.places": s.importLocation, "import.delete": s.deleteAfterImport, "import.auto": s.autoImport,
    // Alarmed only nagged when asked to, and always wrote 24-hour times. Nobody should wake up to a surprise.
    "nag.on": false, "time.clock": "24",
  };
  const values = Object.fromEntries(Object.entries(map).filter(([, v]) => v !== undefined && v !== null));
  return cleanDoc(
    {
      v: 2, reminders, timers,
      categories: Array.isArray(d.categories) ? rows(d.categories).map((c) => ({ ...c, createdAt: t, updatedAt: t })) : undefined,
      places: rows(d.locations).map((p) => ({ ...p, radius: p.radiusMeters, createdAt: t, updatedAt: t })),
      settings: { values, at: Object.fromEntries(Object.keys(values).map((k) => [k, t])) },
    },
    now,
  );
}

const TASK_REPEAT: Record<string, Repeat["unit"]> = { daily: "day", weekly: "week", monthly: "month", yearly: "year" };

/** One badgr.me task. Also how old vaults and the old account table are read. */
export function fromTask(t: Task): Raw {
  const snoozed = t.snoozeCount > 0;
  const min = t.nagIntervalSeconds / 60;
  // It counted the first ring as a nag; here nags are the ones after it.
  const times = t.nagMaxCount === null ? null : t.nagMaxCount - 1;
  const lead = t.leadTimeSeconds ?? 0;
  const unit = lead % 86_400 === 0 ? "days" : lead % 3_600 === 0 ? "hours" : "minutes";
  return {
    id: t.id, title: t.title, notes: t.notes ?? "", createdAt: t.createdAt, updatedAt: t.updatedAt, deletedAt: t.deletedAt,
    dueAt: t.fireAt, snoozes: t.snoozeCount, snoozedUntil: snoozed ? t.fireAt : null,
    completedAt: t.completedAt, pausedAt: t.dismissedAt, priority: Math.min(3, Math.max(0, t.priority)),
    nag: {
      mode: times === 0 ? "off" : "on", everyMin: Math.max(1, min), times: times === 0 ? 6 : times,
      escalate: t.escalationMode === "shrink" ? "tighten" : t.escalationMode === "sound" ? "louder" : "none", until: t.nagUntil,
    },
    repeat: { unit: (t.repeatRule && TASK_REPEAT[t.repeatRule]) || "none" },
    rounds: {
      on: t.roundsIntervalSeconds != null, everyMin: (t.roundsIntervalSeconds ?? 3_600) / 60,
      end: t.roundsMaxCount != null ? "count" : "duration", count: t.roundsMaxCount ?? 3, durationMin: (t.roundsDurationSeconds ?? 10_800) / 60, auto: false, mode: "clock",
    },
    headsUp: { on: lead > 0, amount: lead > 0 ? lead / { days: 86_400, hours: 3_600, minutes: 60 }[unit] : 15, unit: lead > 0 ? unit : "minutes" },
  };
}

export function fromTasks(tasks: readonly Task[], oldSettings: unknown, now: number): Doc {
  const s = rec(oldSettings);
  const g = rec(s.gestures);
  const n = rec(s.nag);
  const c = rec(s.copy);
  const values: Raw = {};
  if (g.swipeEnabled === false) values["swipe.on"] = false;
  // Its swipes were done one way and snooze the other.
  if (Object.keys(g).length) Object.assign(values, g.swapDirections ? { "swipe.right": "snooze", "swipe.left": "done" } : { "swipe.left": "snooze" });
  if (typeof n.snoozeMinutes === "number") values["snooze.minutes"] = n.snoozeMinutes;
  if (typeof n.maxPerTask === "number") values["nag.budget"] = n.maxPerTask;
  if (typeof n.globalBudget === "number") values["alerts.slots"] = n.globalBudget;
  if (c.tone) values["voice.tone"] = c.tone;
  if (c.pack) values["voice.pack"] = c.pack;
  if (rec(s.sync).paused) values["sync.paused"] = true;
  return cleanDoc(
    { v: 2, reminders: tasks.map(fromTask), timers: [], categories: emptyDoc(now).categories, places: [], settings: { values, at: Object.fromEntries(Object.keys(values).map((k) => [k, iso(now)])) } },
    now,
  );
}

/** Anything someone might paste or pick: a badgr.me 2 backup, an Alarmed backup. Throws in plain words. */
export function readBackup(text: string, now: number): Doc {
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    throw new Error("That isn’t a backup file. It doesn’t read as one at all.");
  }
  if (isDoc(v)) return cleanDoc(v, now);
  if (isAlarmed(v)) return fromAlarmed(v, now);
  throw new Error("That file is readable, but it isn’t a badgr.me or Alarmed backup.");
}
