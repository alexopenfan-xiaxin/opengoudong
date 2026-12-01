#!/usr/bin/env node
// Build the committed round-45 overlay from the finished merged tree.
//
// usage: node mkoverlay.mjs <final-tree> <our-tree> <upstream-base-tree> <overlay-root>
//
// Layout written (only these two entries are touched; the tooling/ dir is left alone):
//   <overlay>/files/**     files to copy over the patched tree (descriptor-aware for smali)
//   <overlay>/delete.txt   class files to remove
//
// smali is keyed by class descriptor: 2.12.18 re-partitioned packages across dex files, so a
// path-keyed diff would report ~900 fake moves. A class whose bytes are unchanged is skipped
// even if it now lives in another dex folder; a class that upstream deleted is listed in
// delete.txt (and any of our files at the old path removed).
//
// res/: a resource upstream did not touch is left to the patch chain (palette, window
// background, app name). colors.xml is merged by name so upstream's new entries arrive
// without losing our palette.

import { readFileSync, writeFileSync, existsSync, readdirSync, statSync, mkdirSync, rmSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';

const [finArg, ourArg, baseArg, theirsArg, outArg] = process.argv.slice(2);
if (!finArg || !ourArg || !baseArg || !theirsArg || !outArg) {
  console.error('usage: mkoverlay.mjs <final-tree> <our-tree> <old-upstream-tree> <new-upstream-tree> <overlay-root>');
  process.exit(2);
}
const FIN = resolve(finArg), OUR = resolve(ourArg), BASE = resolve(baseArg), OUT = resolve(outArg);
const THEIRS = resolve(theirsArg);
const FILES = join(OUT, 'files');
rmSync(FILES, { recursive: true, force: true });
mkdirSync(FILES, { recursive: true });

const SMALI = /^smali(_classes\d+)?$/;
const SKIP = new Set(['apktool.yml', 'original', 'build', 'AndroidManifest.xml']);

function walk(root, rel = '') {
  const out = [];
  for (const n of readdirSync(join(root, rel))) {
    if (!rel && SKIP.has(n)) continue;
    const r = rel ? `${rel}/${n}` : n;
    if (statSync(join(root, r)).isDirectory()) out.push(...walk(root, r));
    else out.push(r);
  }
  return out;
}
function descOf(rel) {
  const parts = rel.split('/');
  const name = parts[parts.length - 1].slice(0, -'.smali'.length);
  return 'L' + [...parts.slice(1, -1), name].join('/') + ';';
}
function byDesc(root) {
  const m = new Map();
  for (const rel of walk(root)) {
    if (!SMALI.test(rel.split('/')[0]) || !rel.endsWith('.smali')) continue;
    m.set(descOf(rel), rel);
  }
  return m;
}

const finFiles = walk(FIN);
const ourFiles = walk(OUR);
const finDesc = byDesc(FIN), ourDesc = byDesc(OUR);

const copied = [];
const skipped = new Set(); // ours' relative paths that the overlay supersedes
function put(rel, bytes) {
  const dest = join(FILES, rel);
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, bytes);
  copied.push(rel);
}

// ---- classes (descriptor keyed) ----
for (const [desc, relFin] of finDesc) {
  const relOur = ourDesc.get(desc);
  const bytes = readFileSync(join(FIN, relFin));
  if (!relOur) { put(relFin, bytes); continue; }
  if (readFileSync(join(OUR, relOur)).equals(bytes)) continue; // same content, maybe another dex
  put(relOur, bytes);          // keep our dex placement, refresh content
  if (relFin !== relOur) skipped.add(relFin);
}
const del = [];
for (const [desc, relOur] of ourDesc) {
  if (!finDesc.has(desc)) del.push(relOur);
}
writeFileSync(join(OUT, 'delete.txt'), del.join('\n') + (del.length ? '\n' : ''));

// ---- resources (path keyed, upstream-unchanged files belong to the chain) ----
function pick(txt) {
  return new Map([...txt.matchAll(/<color\s+name="([^"]+)"\s*>([^<]*)<\/color>/g)].map((m) => [m[1], m[2]]));
}
const COLOR_MERGE = new Set(['res/values/colors.xml', 'res/values-night/colors.xml']);
for (const rel of finFiles) {
  if (SMALI.test(rel.split('/')[0]) || rel.endsWith('.smali')) continue;
  const o = join(OUR, rel);
  const base = join(BASE, rel), theirs = join(THEIRS, rel);
  // did upstream touch this resource between 2.11.49 and 2.12.18?
  const theirsUnchanged = existsSync(base) && existsSync(theirs)
    && readFileSync(base).equals(readFileSync(theirs));
  if (COLOR_MERGE.has(rel) && existsSync(o)) {
    const t = readFileSync(join(FIN, rel), 'utf8');
    const ot = pick(t), oo = pick(readFileSync(o, 'utf8'));
    const keys = [...ot.keys(), ...[...oo.keys()].filter((k) => !ot.has(k))];
    const body = keys.map((k) => `    <color name="${k}">${oo.has(k) ? oo.get(k) : ot.get(k)}</color>\n`).join('');
    put(rel, t.replace(/(<resources[^>]*>\n)([\s\S]*?)(<\/resources>)/, (_m, a, _b, c) => a + body + c));
    continue;
  }
  if (theirsUnchanged) continue;             // only our chain changed it
  if (existsSync(o) && readFileSync(o).equals(readFileSync(join(FIN, rel)))) continue;
  put(rel, readFileSync(join(FIN, rel)));
}

const byTop = {};
for (const rel of copied) byTop[rel.split('/')[0]] = (byTop[rel.split('/')[0]] || 0) + 1;
console.log(`overlay: files=${copied.length} deletions=${del.length}`);
console.log(JSON.stringify(byTop, null, 1));
