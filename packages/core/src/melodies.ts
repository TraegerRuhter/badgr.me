/** Sound catalogue. The files are made by `scripts/gen-sounds.py`; nothing here touches audio. */
export interface MelodyInfo {
  id: string;
  name: string;
  group: string;
}

export const MELODIES: readonly MelodyInfo[] = [
  { id: "alarmed", name: "Alarmed", group: "Alarms" },
  { id: "beeper", name: "Beeper", group: "Alarms" },
  { id: "classic-bell", name: "Classic bell", group: "Alarms" },
  { id: "klaxon", name: "Klaxon", group: "Alarms" },
  { id: "chime", name: "Chime", group: "Bells" },
  { id: "doorbell", name: "Doorbell", group: "Bells" },
  { id: "marimba", name: "Marimba", group: "Bells" },
  { id: "triangle", name: "Triangle", group: "Bells" },
  { id: "harp", name: "Harp", group: "Bells" },
  { id: "cricket", name: "Cricket", group: "Animals" },
  { id: "bird", name: "Songbird", group: "Animals" },
  { id: "cuckoo", name: "Cuckoo", group: "Animals" },
  { id: "frog", name: "Frog", group: "Animals" },
  { id: "owl", name: "Owl", group: "Animals" },
  { id: "badger", name: "Badger", group: "Animals" },
  { id: "laser", name: "Laser", group: "Electric" },
  { id: "zap", name: "Zap", group: "Electric" },
  { id: "robot", name: "Robot", group: "Electric" },
  { id: "warp", name: "Warp drive", group: "Electric" },
  { id: "sonar", name: "Sonar", group: "Electric" },
  { id: "arcade", name: "Arcade coin", group: "Electric" },
];

/** A real choice, not a sound: used where silence is an option. */
export const NO_MELODY = "none";

export const MELODY_GROUPS = [...new Set(MELODIES.map((m) => m.group))];
export const isMelody = (id: string): boolean => id === NO_MELODY || MELODIES.some((m) => m.id === id);
export const melodyName = (id: string): string =>
  id === NO_MELODY ? "Nothing" : (MELODIES.find((m) => m.id === id)?.name ?? "Alarmed");
/** iOS wants a bundled file name; anything unknown falls back to one that exists. */
export const melodyFile = (id: string): string | null =>
  id === NO_MELODY ? null : `${MELODIES.some((m) => m.id === id) ? id : "alarmed"}.wav`;

/** Copies rendered with the sound repeated, because a notification plays its file once and stops. */
export const LONGER = [2, 4, 0] as const;
/** Which file a phone notification plays to come closest to "this many times". iOS cuts off at 30 seconds. */
export function phoneSound(id: string, s: { readonly "sound.loops": number }): string | false {
  if (id === NO_MELODY || !isMelody(id)) return false;
  const n = s["sound.loops"];
  const tag = n === 1 ? "" : n === 0 || n > 4 ? "-long" : n === 2 ? "-2" : "-4";
  return tag ? `${id}${tag}.caf` : `${id}.wav`;
}
