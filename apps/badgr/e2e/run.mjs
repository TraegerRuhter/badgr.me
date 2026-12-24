/**
 * Drives the built app in a real browser, the way a person would.
 *   node e2e/run.mjs [chromium|webkit] [only these words]
 */
import './ts.mjs';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';

const [, , engine = 'chromium', only = ''] = process.argv;
const tests = [];
globalThis.test = (name, f, where) => tests.push({ name, f, where });
for (const f of readdirSync(new URL('.', import.meta.url)).filter((x) => x.endsWith('.e2e.mjs')).sort()) await import(`./${f}`);

let bad = 0;
let ran = 0;
for (const { name, f, where } of tests) {
  if ((only && !name.includes(only)) || (where && where !== engine)) continue;
  const at = Date.now();
  const ends = [];
  ran++;
  try {
    await Promise.race([f({ engine, assert, onEnd: (g) => ends.push(g) }), new Promise((_, no) => setTimeout(() => no(new Error('took over 3 minutes')), 180_000).unref())]);
    console.log(`✓ ${name} (${((Date.now() - at) / 1000).toFixed(1)}s)`);
  } catch (e) {
    bad++;
    console.log(`✗ ${name}\n    ${String(e.message ?? e).split('\n').slice(0, 40).join('\n    ')}\n    ${(e.stack ?? '').split('\n').find((l) => l.includes('.e2e.mjs'))?.trim() ?? ''}`);
  }
  for (const g of ends) await Promise.resolve().then(g).catch(() => {});
}
console.log(`\n${ran - bad} of ${ran} passed in ${engine}`);
process.exit(bad ? 1 : 0);
