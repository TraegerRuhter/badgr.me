/**
 * Builds the web app into dist/: exports it, then writes the list of files the service worker keeps
 * so the whole thing opens with no network.
 *
 * BADGR_BASE   where it will live, if not at the root of its domain
 * BADGR_EXTRA  a file of HTML to put in the page, for whoever is hosting it
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const dist = join(root, 'dist');
const base = (process.env.BADGR_BASE ?? '').replace(/\/$/, '');
rmSync(dist, { recursive: true, force: true });
execFileSync('npx', ['expo', 'export', '--platform', 'web', '--output-dir', 'dist', ...(process.argv.includes('--clear') ? ['--clear'] : [])], { cwd: root, stdio: 'inherit', env: { ...process.env, EXPO_NO_TELEMETRY: '1', BADGR_SITE: '1', EXPO_UNSTABLE_METRO_OPTIMIZE_GRAPH: '1', EXPO_UNSTABLE_TREE_SHAKING: '1' } });

const walk = (dir) => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)]));
const all = walk(dist).map((f) => relative(dist, f)).filter((f) => !['sw.js', 'metadata.json', 'index.html'].includes(f) && !f.endsWith('.map')).sort();

const hidden = all.filter((f) => f.split('/').some((x) => x.startsWith('.')));
if (hidden.length) throw new Error(`Some hosts leave these out: ${hidden.join(', ')}`);

let html = readFileSync(join(dist, 'index.html'), 'utf8');
html = html.replace(/(href|src)="\.\//g, `$1="${base}/`);
// The letters every page starts with, asked for at once instead of after the code has been read.
const first = all.filter((f) => /\/(Sofia|SofiaSemi|SofiaLabel|SofiaCondensed)\.[0-9a-f]+\.woff2$/.test(f));
if (first.length !== 4) throw new Error(`Expected four typefaces to fetch first, found ${first.length}`);
html = html.replace('</head>', `${first.map((f) => `  <link rel="preload" href="${base}/${f}" as="font" type="font/woff2" crossorigin />\n  `).join('')}</head>`);
if (process.env.BADGR_EXTRA) html = html.replace('<div id="root">', () => `${readFileSync(process.env.BADGR_EXTRA, 'utf8').trim()}\n    <div id="root">`);
writeFileSync(join(dist, 'index.html'), html);

const hash = createHash('sha256').update(html);
for (const f of all) hash.update(f).update(readFileSync(join(dist, f)));
const sw = readFileSync(join(root, 'public/sw.js'), 'utf8');
hash.update(sw);
const version = hash.digest('hex').slice(0, 12);
// The icons for other phones and the big ones can wait until they're asked for.
const files = ['./', ...all.filter((f) => !/^icon-(512|mask)\.png$|^apple-touch/.test(f)).map((f) => `./${f}`)];
writeFileSync(join(dist, 'sw.js'), sw.replace('__VERSION__', version).replace('/*__FILES__*/', files.map((f) => JSON.stringify(f)).join(',')));
const bytes = all.reduce((n, f) => n + statSync(join(dist, f)).size, 0);
console.log(`badgr.me ${version}: ${all.length} files, ${(bytes / 1e6).toFixed(1)} MB`);
