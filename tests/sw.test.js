// The offline cache (public/sw.js) must list every file of the site, and only files that exist,
// otherwise a game opened from the iPhone home screen breaks without internet.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const pub = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const src = fs.readFileSync(path.join(pub, 'sw.js'), 'utf8');
const list = [...src.match(/const PRECACHE = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? walk(path.join(dir, d.name)) : [path.relative(pub, path.join(dir, d.name)).split(path.sep).join('/')]);
}

test('every file of the site is in the offline cache list', () => {
  const missing = walk(pub).filter((f) => f !== 'sw.js' && !list.includes(f));
  assert.deepEqual(missing, [], 'add these to PRECACHE in public/sw.js and bump VERSION');
});

test('every cache entry exists', () => {
  for (const entry of list) {
    const p = entry.endsWith('/') ? path.join(pub, entry, 'index.html') : path.join(pub, entry);
    assert.ok(fs.existsSync(p), `${entry} is listed in sw.js but does not exist`);
  }
});

test('the manifest points at real icons and is installable', () => {
  const m = JSON.parse(fs.readFileSync(path.join(pub, 'manifest.webmanifest'), 'utf8'));
  assert.equal(m.display, 'standalone');
  assert.equal(m.start_url, './');
  for (const icon of m.icons) assert.ok(fs.existsSync(path.join(pub, icon.src)), icon.src);
  assert.ok(m.icons.some((i) => i.sizes === '512x512') && m.icons.some((i) => i.sizes === '192x192'));
});
