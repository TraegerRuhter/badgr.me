/**
 * Notes as a checklist, over plain text: `- [ ] item` and `- [x] item`. The older apps wrote it
 * without the dash; both are read, one is written.
 */
export interface CheckItem {
  line: number;
  text: string;
  done: boolean;
}

const LINE = /^(\s*)(?:[-*]\s*)?\[([ xX])\]\s?(.*)$/;

export function parseChecklist(notes: string): CheckItem[] {
  const items: CheckItem[] = [];
  notes.split("\n").forEach((raw, line) => {
    const m = LINE.exec(raw);
    if (m) items.push({ line, text: m[3], done: m[2] !== " " });
  });
  return items;
}

/** Every non-empty line is an item, so it can be edited as a list without losing prose. */
export function isChecklist(notes: string): boolean {
  const written = notes.split("\n").filter((l) => l.trim());
  return written.length > 0 && written.every((l) => LINE.test(l));
}

export function checklistProgress(notes: string): { done: number; total: number } {
  const items = parseChecklist(notes);
  return { done: items.filter((i) => i.done).length, total: items.length };
}

export const writeItem = (text: string, done = false): string => `- [${done ? "x" : " "}] ${text}`;

export function writeChecklist(items: readonly Pick<CheckItem, "text" | "done">[]): string {
  return items.map((i) => writeItem(i.text, i.done)).join("\n");
}

/** More items on the end, one to a line. */
export function addItems(notes: string, text: string): string {
  const more = text.split("\n").map((l) => l.trim()).filter(Boolean);
  if (!more.length) return notes;
  const have = parseChecklist(isChecklist(notes) || !notes.trim() ? notes : toChecklist(notes));
  return writeChecklist([...have, ...more.map((t) => ({ text: t, done: false }))]);
}

/** A line that isn't an item any more (edited elsewhere) is left alone. */
export function toggleItem(notes: string, line: number): string {
  const rows = notes.split("\n");
  const m = rows[line] === undefined ? null : LINE.exec(rows[line]);
  if (!m) return notes;
  rows[line] = `${m[1]}${writeItem(m[3], m[2] === " ")}`;
  return rows.join("\n");
}

export const resetChecklist = (notes: string): string =>
  notes
    .split("\n")
    .map((raw) => {
      const m = LINE.exec(raw);
      return m && m[2] !== " " ? `${m[1]}${writeItem(m[3])}` : raw;
    })
    .join("\n");

export const toChecklist = (notes: string): string =>
  notes
    .split("\n")
    .filter((l) => l.trim())
    .map((l) => (LINE.test(l) ? l : writeItem(l.trim())))
    .join("\n");

export const toPlain = (notes: string): string =>
  notes
    .split("\n")
    .map((l) => {
      const m = LINE.exec(l);
      return m ? m[1] + m[3] : l;
    })
    .join("\n");
