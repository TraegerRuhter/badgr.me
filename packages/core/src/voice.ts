/** What an alert says. Hand-written ladders: worked out before the alarm is set, so they need no network. */
import type { Alert } from "./engine";
import { nagPlan } from "./engine";
import { checklistProgress, isChecklist, parseChecklist } from "./checklist";
import { NO_MELODY } from "./melodies";
import type { Doc, Reminder, Timer } from "./model";
import { sayAway, sayDuration, sayTime } from "./say";
import type { Settings } from "./settings";

export type Pack = Exclude<Settings["voice.pack"], "mine">;
const FROM = [0, 1, 3, 5, 8] as const;

/** Five moods, mildest first. Within a mood the lines get worse, then stay at the worst. */
const PACKS: Record<Pack, readonly (readonly string[])[]> = {
  classic: [
    ["This one’s due."],
    ["Gentle nudge: this is still open.", "Friendly reminder. Still waiting on this one."],
    ["You’ve put this off a few times now.", "This still isn’t done. Come on."],
    ["This isn’t going away just because you keep dismissing it.", "Seriously? Still ignoring this?"],
    ["At this point it’s almost impressive how long you’ve avoided this.", "Wow. You really are just going to let this rot, huh?"],
  ],
  drill: [
    ["On your feet. This one’s due."],
    ["Move it. This task won’t complete itself.", "Eyes on the objective. Still not done."],
    ["I’ve seen recruits move faster than this.", "You call that follow-through? Get it done."],
    ["Same task, same excuses. STILL. NOT. DONE.", "Are you allergic to finishing things?"],
    ["I could’ve retired in the time you’ve dodged this.", "Outstanding. A masterclass in doing absolutely nothing."],
  ],
  corporate: [
    ["Flagging this action item as due."],
    ["Just circling back on this open item.", "Following up per my last notification."],
    ["Bumping this to the top of your priorities.", "This action item remains unactioned."],
    ["Let’s take this offline, as in, actually do it.", "This has stayed open for several sync cycles now."],
    ["At this point this task deserves its own quarterly review.", "Let’s leverage some follow-through here, going forward."],
  ],
  wholesome: [
    ["Hey, this little thing is ready for you."],
    ["No rush. This is still here whenever you’re ready.", "You’ve got this. It’s a small one."],
    ["Still cheering you on! Ready when you are.", "A few nudges in. You can totally knock this out."],
    ["I believe in you. Let’s give this one a go.", "It’ll feel so good to check this off, promise."],
    ["Whenever you’re ready, no judgment. I’ll be right here.", "Look how patient we’re both being. Let’s finish strong."],
  ],
  passive: [
    ["Oh, this? It’s due. No big deal."],
    ["Not that anyone’s counting the reminders. But.", "It’s fine. I’ll just wait. Again."],
    ["No no, take your time. It’s only been a while.", "Cool cool cool. Totally normal to ignore this."],
    ["I’m sure you have your reasons. I’d love to hear them.", "Wow, still going strong on the not-doing, huh."],
    ["Honestly? Impressive commitment to the avoidance.", "I’ve stopped expecting anything. And yet, here we are."],
  ],
  plain: [[""], ["Still open."], ["Still open."], ["Still open."], ["Still open."]],
};

/** 0 calm to 4 furious. Also what the badger's face shows. */
export function mood(level: number): 0 | 1 | 2 | 3 | 4 {
  let m = 0;
  FROM.forEach((min, i) => {
    if (level >= min) m = i;
  });
  return m as 0 | 1 | 2 | 3 | 4;
}

export function line(level: number, s: Pick<Settings, "voice.pack" | "voice.mine">): string {
  const n = Math.max(0, Math.floor(level));
  const mine = s["voice.mine"].filter((l) => l.trim());
  if (s["voice.pack"] === "mine" && mine.length) return mine[Math.min(n, mine.length - 1)];
  const pack = PACKS[s["voice.pack"] === "mine" ? "classic" : s["voice.pack"]];
  const m = mood(n);
  return pack[m][Math.min(n - FROM[m], pack[m].length - 1)];
}

export interface AlertText {
  title: string;
  body: string;
}

/** A line fetched after a snooze. Only good for the snooze it was fetched for. */
export interface FreshLine {
  snoozes: number;
  text: string;
}

function notesText(notes: string): string {
  if (!isChecklist(notes)) return notes.trim();
  const open = parseChecklist(notes).filter((i) => !i.done && i.text.trim());
  const { done, total } = checklistProgress(notes);
  return open.length ? `${done} of ${total}. Next: ${open[0].text}` : `All ${total} checked`;
}

export function alertText(a: Alert, doc: Pick<Doc, "reminders" | "timers" | "places">, s: Settings, fresh: Record<string, FreshLine> = {}): AlertText {
  if (a.kind === "refill") return { title: "badgr.me is out of alarms", body: "Your phone only holds so many. Open badgr.me to line up the rest." };
  const hide = s["alerts.private"];
  if (a.type === "timer") {
    const t = doc.timers.find((x) => x.id === a.itemId) as Timer | undefined;
    const name = hide ? "Timer" : t?.title || "Timer";
    if (a.kind === "step") {
      const next = t?.kind === "queue" ? t.steps[a.step ?? 0] : null;
      const round = t && t.loops > 1 ? `Round ${a.round + 1} of ${t.loops}` : "";
      if (hide || !next) return { title: name, body: round || "Next one" };
      const verb = t && !t.handsFree ? "Up next, when you’re ready" : "Now";
      return { title: next.title || name, body: [`${verb}: ${sayDuration(next.seconds / 60)}`, name, round].filter(Boolean).join(" · ") };
    }
    if (a.kind === "timerNag") return { title: name, body: `Finished ${sayDuration((a.at - a.due) / 60_000)} ago` };
    return { title: name, body: (!hide && t?.notes.trim() && notesText(t.notes)) || "Time’s up" };
  }

  const r = doc.reminders.find((x) => x.id === a.itemId) as Reminder | undefined;
  const title = hide ? "Reminder" : r?.title || "Reminder";
  if (!r) return { title, body: "" };
  const notes = hide ? "" : notesText(r.notes);
  if (a.kind === "heads") return { title, body: [`Coming up ${sayAway(a.due, a.at)}`, notes].filter(Boolean).join(" · ") };
  if (a.kind === "round") return { title, body: [`Round ${a.round + 1}`, notes].filter(Boolean).join(" · ") };

  const f = fresh[r.id];
  const attitude = f && r.snoozes > 0 && f.snoozes === r.snoozes && a.nag === 0 ? f.text : line(a.level, s);
  const place = a.kind === "place" && !hide ? doc.places.find((p) => p.id === r.place?.placeId)?.name : undefined;
  const where = place ? `${r.place?.trigger === "leave" ? "You left" : "You’re at"} ${place}` : "";
  const how = s["voice.notes"];
  const said = !notes ? [attitude] : how === "notes" ? [notes] : how === "voice" ? [attitude] : [attitude, notes];
  return { title, body: [where, ...said].filter(Boolean).join(" · ") || sayTime(a.at, s) };
}

const cut = (text: string, most: number): string => {
  // eslint-disable-next-line no-control-regex
  const t = text.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ").trim();
  if (t.length <= most) return t;
  // Never through the middle of an emoji, and between words when there's one nearby.
  const short = t.slice(0, most - 1).replace(/[\ud800-\udbff]$/, "");
  const gap = short.search(/\s\S*$/);
  return `${(gap > most * 0.7 ? short.slice(0, gap) : short).trimEnd()}…`;
};
/** Short enough for a notification. A page of notes doesn't fit in one, and a push service refuses the lot. */
export const brief = (t: AlertText): AlertText => ({ title: cut(t.title, 180), body: cut(t.body, 480) });

/** Which sound an alert plays, or null for none. */
export function alertMelody(a: Alert, doc: Pick<Doc, "reminders" | "timers">, s: Settings): string | null {
  const pickOne = (id: string) => (id === NO_MELODY ? null : id);
  if (a.hushed) return null;
  if (a.type === "app") return null;
  if (a.type === "timer") {
    if (!s["alerts.timersSound"]) return null;
    const t = doc.timers.find((x) => x.id === a.itemId);
    return pickOne(a.kind === "step" ? s["timers.stepMelody"] : (t?.melody ?? s["timers.melody"]));
  }
  const r = doc.reminders.find((x) => x.id === a.itemId);
  if (!r || !(r.place ? s["alerts.placesSound"] : s["alerts.remindersSound"])) return null;
  if (a.kind === "heads") return r.headsUp.sound ? pickOne(r.headsUp.melody) : null;
  if (!r.sound) return null;
  if (a.kind === "nag" && nagPlan(r.nag, s)?.louder && a.nag >= s["nag.loudAfter"]) return pickOne(s["nag.loudMelody"]);
  return pickOne(r.melody ?? s["sound.melody"]);
}
