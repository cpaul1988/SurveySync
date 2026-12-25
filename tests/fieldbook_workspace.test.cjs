'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const workspacePath = path.join(__dirname, '..', 'fieldbook_sync', 'static', 'review-workspace.js');

function loadWorkspace({ storage = null, destination = null } = {}) {
  const ctx = {
    localStorage: storage,
    noteChecks: destination ? { destination } : undefined,
    console,
    setTimeout,
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(workspacePath, 'utf8'), ctx, { filename: 'review-workspace.js' });
  return ctx.reviewWorkspace;
}

test('preferred returns stored valid view and falls back on invalid or denied storage', () => {
  const store = new Map([['fbs-review-workspace', 'map']]);
  const rw = loadWorkspace({ storage: { getItem: k => store.get(k) } });
  assert.equal(rw.preferred(), 'map');

  store.set('fbs-review-workspace', 'unknown');
  assert.equal(rw.preferred(), 'book');

  const denied = loadWorkspace({
    storage: {
      getItem() {
        throw new Error('denied');
      },
    },
  });
  assert.equal(denied.preferred(), 'book');
});

test('neighborhood follows exact written links, preserves leading zeroes, and normalizes case', () => {
  const destination = v => {
    const m = String(v ?? '').trim().match(/^(?:to\s+)?([a-z0-9_.-]+)$/i);
    return m ? m[1].trim().toUpperCase() : '';
  };
  const rows = [
    { point_id: '03389', easting: 100, northing: 100, pipes: [{ connected_point_raw: 'to 3394' }] },
    { point_id: '3389', easting: 150, northing: 100, pipes: [] },
    { point_id: '3394', easting: 200, northing: 120, pipes: [] },
  ];
  const rw = loadWorkspace({ destination });
  const resolve = rw.neighborhood(rows, rows[0]);
  const res = resolve(rows[0].pipes, ' 03389 ');
  assert.equal(res.originKey, '03389');
  assert.equal(res.links.length, 1);
  assert.equal(res.links[0].to, '3394');
  assert.equal(res.unresolved.length, 0);

  const selfRes = resolve([{ connected_point_raw: 'ab12' }], 'AB12');
  assert.equal(selfRes.links.length, 0);
  assert.equal(selfRes.unresolved.length, 0);
});

test('neighborhood reports duplicate, missing, coincident, and unlocated destinations by name', () => {
  const rows = [
    { point_id: 'A1', easting: 100, northing: 100, pipes: [] },
    { point_id: 'DUP', easting: 110, northing: 100, pipes: [] },
    { point_id: 'dup', easting: 120, northing: 100, pipes: [] },
    { point_id: 'SAME', easting: 100, northing: 100, pipes: [] },
    { point_id: 'NOLOC', pipes: [] },
  ];
  const rw = loadWorkspace();
  const resolve = rw.neighborhood(rows, rows[0]);
  const res = resolve([
    { connected_point_raw: 'DUP' },
    { connected_point_raw: 'MISSING' },
    { connected_point_raw: 'SAME' },
    { connected_point_raw: 'NOLOC' },
  ], 'A1');
  assert.equal(res.links.length, 0);
  assert.equal(
    res.unresolved.map(u => `${u.id}:${u.reason}`).join(','),
    'DUP:duplicate,MISSING:missing,SAME:coincident,NOLOC:unlocated',
  );
});

test('plot preserves equal scale and north-up orientation', () => {
  const rw = loadWorkspace();
  const result = rw.plot([
    { from: 'A', to: 'B', x1: 0, y1: 0, x2: 100, y2: 0 },
    { from: 'A', to: 'C', x1: 0, y1: 0, x2: 0, y2: 100 },
  ]);
  const [east, north] = result.items;
  assert.ok(east.sx2 > east.sx1, 'east should increase x');
  assert.equal(east.sy2, east.sy1, 'east should keep y equal');
  assert.ok(north.sy2 < north.sy1, 'north should decrease SVG y');
  assert.equal(north.sx2, north.sx1, 'north should keep x equal');
  const dx = Math.abs(east.sx2 - east.sx1);
  const dy = Math.abs(north.sy2 - north.sy1);
  assert.ok(Math.abs(dx - dy) < 0.05, 'horizontal and vertical scales must match');
});

test('cells renders zero, blank, out-of-range azimuth warning, review_state attribute, and escapes XSS', () => {
  const rw = loadWorkspace();
  const html = rw.cells({
    point_id: '03389" onclick="x',
    review_state: 'UNREVIEWED',
    evidence_records: [{ page_number: 2 }],
    pipes: [
      { dip: 0, diameter_in: '', material: '<img src=x>', connected_point_raw: '3394', azimuth_deg: 3394 },
    ],
  }, true);
  assert.match(html, /data-field="review_state"/);
  assert.match(html, /aria-current="true"/);
  assert.match(html, />0</);
  assert.match(html, />—</);
  assert.match(html, /<strong class="rw-warning">Check 3394<\/strong>/);
  assert.ok(!html.includes('<img src=x>'), 'HTML tags must be escaped');
  assert.ok(html.includes('&quot; onclick=&quot;x'), 'double quotes in attributes must be escaped');
});
