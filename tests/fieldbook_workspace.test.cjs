'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const workspacePath = path.join(__dirname, '..', 'fieldbook_sync', 'static', 'review-workspace.js');

function loadWorkspace({ storage = null, destination = null, document = null } = {}) {
  const ctx = {
    localStorage: storage,
    noteChecks: destination ? { destination } : undefined,
    console,
    setTimeout,
  };
  if (document) ctx.document = document;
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
test('mount cleans up listeners, avoids duplicate callbacks or stale drafts, and clears pending timers', () => {
  const listeners = new Map();
  let nextTimerId = 1;
  const activeTimers = new Map();
  const clearedTimers = [];
  let dirty = false;
  let activePipes = [{ dip: 3.5, diameter_in: 12, material: 'PVC', connected_point_raw: '', azimuth_deg: '' }];
  const statusEl = { textContent: '', className: '' };
  let statusWrites = 0;
  const watchedStatus = {
    get textContent() { return statusEl.textContent; },
    set textContent(v) { statusWrites += 1; statusEl.textContent = v; },
    className: '',
  };

  function makeEl(tag = 'div') {
    return {
      tagName: tag.toUpperCase(),
      className: '',
      innerHTML: '',
      textContent: '',
      hidden: false,
      value: '',
      children: [],
      attributes: new Map(),
      setAttribute(k, v) { this.attributes.set(k, String(v)); },
      getAttribute(k) { return this.attributes.get(k) ?? null; },
      remove() {}, before() {}, after() {}, append() {}, prepend() {},
      scrollIntoView() {}, focus() {}, closest() { return null; },
      addEventListener() {}, removeEventListener() {},
      querySelector(sel) {
        if (sel === '[data-status]') return watchedStatus;
        if (sel === '#editPointId') return { value: '03389' };
        return null;
      },
      querySelectorAll() { return []; },
    };
  }

  const layout = {
    attributes: new Map(),
    setAttribute(k, v) { this.attributes.set(k, String(v)); },
    getAttribute(k) { return this.attributes.get(k) ?? null; },
    prepend() {}, append() {},
    querySelector() { return null; },
    querySelectorAll() { return []; },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) { listeners.get(type)?.delete(fn); },
  };

  const doc = { createElement: tag => makeEl(tag) };
  const ctx = {
    document: doc,
    console,
    fieldGuide: { isDirty: () => dirty, review() {} },
    collectPipes: () => activePipes,
    setTimeout(fn) { const tid = nextTimerId++; activeTimers.set(tid, fn); return tid; },
    clearTimeout(tid) { clearedTimers.push(tid); activeTimers.delete(tid); },
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(workspacePath, 'utf8'), ctx, { filename: 'review-workspace.js' });
  const rw = ctx.reviewWorkspace;

  const rowsA = [{ point_id: '03389', review_state: 'UNREVIEWED', pipes: activePipes }];
  const rowsB = [{ point_id: '3394', review_state: 'ACCEPTED', pipes: [{ dip: 4.1 }] }];

  rw.mount(layout, rowsA[0], rowsA, rowsA, () => true);
  assert.equal(listeners.get('input').size, 1);
  assert.equal(listeners.get('click').size, 1);

  const clickHandler = [...listeners.get('click')][0];
  clickHandler({ target: { closest: () => ({}) } });
  assert.equal(activeTimers.size, 1, 'pipe click should schedule a timer');

  dirty = true;
  activePipes = [{ dip: 4.1, diameter_in: 12, material: 'PVC', connected_point_raw: '', azimuth_deg: '' }];
  rw.mount(layout, rowsB[0], rowsB, rowsB, () => true);
  assert.equal(clearedTimers.length, 1, 'remount must clear pending timer');
  assert.equal(activeTimers.size, 0, 'no stale timer should remain after remount');
  assert.equal(listeners.get('input').size, 1, 'input listeners must not accumulate');
  assert.equal(listeners.get('click').size, 1, 'click listeners must not accumulate');

  rw.mount(layout, rowsB[0], rowsB, rowsB, () => true);
  assert.equal(listeners.get('input').size, 1);
  assert.equal(listeners.get('click').size, 1);

  statusWrites = 0;
  for (const fn of listeners.get('input')) fn({});
  assert.equal(statusWrites, 1, 'input event should fire exactly once');
  assert.equal(statusEl.textContent, 'Unsaved changes');
});

test('preferredMaximized persists toggle state, handles invalid or denied storage, and cleans up click listeners across remount', () => {
  const store = new Map();
  const storage = {
    getItem: k => store.get(k) ?? null,
    setItem: (k, v) => { store.set(k, String(v)); },
  };
  const rwDefault = loadWorkspace({ storage });
  assert.equal(rwDefault.maximizePreference, 'fbs-review-maximized');
  assert.equal(rwDefault.preferredMaximized(), false);

  store.set('fbs-review-maximized', 'true');
  assert.equal(rwDefault.preferredMaximized(), true);

  store.set('fbs-review-maximized', 'maybe');
  assert.equal(rwDefault.preferredMaximized(), false);

  const denied = loadWorkspace({
    storage: {
      getItem() { throw new Error('denied'); },
      setItem() { throw new Error('denied'); },
    },
  });
  assert.equal(denied.preferredMaximized(), false);

  const classes = new Set();
  const modalAttrs = new Map();
  const modalPanel = {
    setAttribute(k, v) { modalAttrs.set(k, String(v)); },
    getAttribute(k) { return modalAttrs.get(k) ?? null; },
    classList: {
      toggle(name, force) {
        if (force) classes.add(name);
        else classes.delete(name);
      },
      contains(name) { return classes.has(name); },
    },
  };

  const maxBtnListeners = new Set();
  const maxBtn = {
    textContent: 'Maximize',
    attributes: new Map([['aria-pressed', 'false']]),
    setAttribute(k, v) { this.attributes.set(k, String(v)); },
    getAttribute(k) { return this.attributes.get(k) ?? null; },
    addEventListener(type, fn) { if (type === 'click') maxBtnListeners.add(fn); },
    removeEventListener(type, fn) { if (type === 'click') maxBtnListeners.delete(fn); },
  };

  function makeEl(tag = 'div') {
    return {
      tagName: tag.toUpperCase(),
      className: '',
      innerHTML: '',
      textContent: '',
      hidden: false,
      value: '',
      children: [],
      attributes: new Map(),
      setAttribute(k, v) { this.attributes.set(k, String(v)); },
      getAttribute(k) { return this.attributes.get(k) ?? null; },
      remove() {}, before() {}, after() {}, append() {}, prepend() {},
      scrollIntoView() {}, focus() {}, closest() { return null; },
      addEventListener() {}, removeEventListener() {},
      querySelector(sel) {
        if (sel === '[data-rw-maximize]') return maxBtn;
        if (sel === '[data-status]') return { textContent: '', className: '' };
        if (sel === '#editPointId') return { value: '03389' };
        return null;
      },
      querySelectorAll() { return []; },
    };
  }

  const layout = {
    attributes: new Map(),
    setAttribute(k, v) { this.attributes.set(k, String(v)); },
    getAttribute(k) { return this.attributes.get(k) ?? null; },
    closest(sel) { return sel.includes('.modal-panel') ? modalPanel : null; },
    prepend() {}, append() {},
    querySelector() { return null; },
    querySelectorAll() { return []; },
    addEventListener() {}, removeEventListener() {},
  };

  store.clear();
  const ctx = {
    document: { createElement: tag => makeEl(tag) },
    localStorage: storage,
    console,
    fieldGuide: { isDirty: () => false, review() {} },
    collectPipes: () => [],
    setTimeout,
    clearTimeout,
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(workspacePath, 'utf8'), ctx, { filename: 'review-workspace.js' });
  const rw = ctx.reviewWorkspace;
  const rows = [{ point_id: '03389', review_state: 'UNREVIEWED', pipes: [] }];

  rw.mount(layout, rows[0], rows, rows, () => true);
  assert.equal(modalPanel.getAttribute('data-rw-maximized'), 'false');
  assert.equal(modalPanel.classList.contains('rw-maximized'), false);
  assert.equal(maxBtn.getAttribute('aria-pressed'), 'false');
  assert.equal(maxBtn.textContent, 'Maximize');
  assert.equal(maxBtnListeners.size, 1);

  for (const fn of [...maxBtnListeners]) fn();
  assert.equal(store.get('fbs-review-maximized'), 'true');
  assert.equal(modalPanel.getAttribute('data-rw-maximized'), 'true');
  assert.equal(modalPanel.classList.contains('rw-maximized'), true);
  assert.equal(maxBtn.getAttribute('aria-pressed'), 'true');
  assert.equal(maxBtn.textContent, 'Restore');

  rw.mount(layout, rows[0], rows, rows, () => true);
  assert.equal(maxBtnListeners.size, 1, 'remount must remove previous maximize click listener');
  assert.equal(modalPanel.getAttribute('data-rw-maximized'), 'true');
  assert.equal(modalPanel.classList.contains('rw-maximized'), true);
  assert.equal(maxBtn.textContent, 'Restore');

  for (const fn of [...maxBtnListeners]) fn();
  assert.equal(store.get('fbs-review-maximized'), 'false');
  assert.equal(modalPanel.getAttribute('data-rw-maximized'), 'false');
  assert.equal(modalPanel.classList.contains('rw-maximized'), false);
  assert.equal(maxBtn.getAttribute('aria-pressed'), 'false');
  assert.equal(maxBtn.textContent, 'Maximize');
});

test('reading labels mark only blank fields, preserve zero and exact values, and never populate guesses', () => {
  const rw = loadWorkspace();
  const inputs = ['', '0', '03389', '12', 'PVC', '130', '  '].map(value => ({
    value, attributes: new Map(),
    setAttribute(k,v) { this.attributes.set(k,v); },
  }));
  const form = { querySelectorAll() { return inputs; } };
  rw.markReadingFields(form);
  assert.deepEqual(inputs.map(i => i.attributes.get('data-rw-empty')), ['true','false','false','false','false','false','true']);
  assert.deepEqual(inputs.map(i => i.value), ['', '0', '03389', '12', 'PVC', '130', '  ']);
  assert.equal(inputs[0].placeholder, 'Not recorded');
  inputs[0].value = '3.65';
  rw.markReadingFields(form);
  assert.equal(inputs[0].attributes.get('data-rw-empty'), 'false');
  inputs[0].value = '';
  rw.markReadingFields(form);
  assert.equal(inputs[0].attributes.get('data-rw-empty'), 'true');
});

test('review status distinguishes unreviewed recognition from accepted and unsaved data', () => {
  const rw = loadWorkspace();
  assert.equal(rw.readingStatus({ review_state: 'UNREVIEWED' }, false), 'Ready to review');
  assert.equal(rw.readingStatus({ review_state: 'EDITED' }, false), 'Saved · review pending');
  assert.equal(rw.readingStatus({ review_state: 'ACCEPTED' }, false), 'Accepted');
  assert.equal(rw.readingStatus({ review_state: 'ACCEPTED' }, true), 'Unsaved changes');
  assert.equal(rw.readingStatus({ review_state: 'REJECTED' }, false), 'Rejected');
});

test('review navigation uses exact stored IDs and respects cancellation, filters and ambiguity', () => {
  const rw = loadWorkspace();
  const rows = [{point_id:'03389'}, {point_id:'mh-2'}, {point_id:'3392'}, {point_id:'3392'}];
  const opened = [];
  let allow = false;
  let confirmations = 0;
  const go = rw.makeNavigator(rows, rows[0], () => { confirmations++; return allow; }, point => opened.push(point));
  go('MH-2');
  assert.equal(confirmations,1);
  assert.deepEqual(opened,[]);
  allow = true;
  go('MH-2');
  assert.deepEqual(opened,['mh-2']);
  go('03389');
  go('3389');
  go('3392');
  assert.equal(confirmations,2);
  assert.deepEqual(opened,['mh-2']);
});

test('handwriting layout moves existing controls and diagnostics without changing the draft or source', () => {
  function el(name) {
    return {
      name, className: '', children: [], parentElement: null, attributes: new Map(),
      queries: {}, inputList: [],
      setAttribute(k,v) { this.attributes.set(k,v); },
      classList: { add() {} },
      querySelector(sel) {
        if (sel === '.rw-reading-head' || sel === '.rw-evidence-head') {
          return this.children.find(c => c.className === sel.slice(1)) || null;
        }
        return this.queries[sel] ?? null;
      },
      querySelectorAll() { return this.inputList; },
      closest() { return this.parentElement; },
      append(...nodes) { this.insert(this.children.length, nodes); },
      prepend(...nodes) { this.insert(0,nodes); },
      insert(i,nodes) {
        for (const node of nodes) {
          if (node.parentElement) {
            const at = node.parentElement.children.indexOf(node);
            node.parentElement.children.splice(at,1);
            if (node.parentElement === this && at < i) i--;
          }
          node.parentElement = this;
          this.children.splice(i++,0,node);
        }
      },
      before(...nodes) {
        this.parentElement.insert(this.parentElement.children.indexOf(this),nodes);
      },
      after(...nodes) {
        this.parentElement.insert(this.parentElement.children.indexOf(this)+1,nodes);
      },
    };
  }
  const rw = loadWorkspace({ document: { createElement: el } });
  const [layout, form, evidence, image, summary, sources, factors, qc, point, pipes, pipeInputs, notes, noteInput, checks, actions, raw, rawText, rawSummary] =
    ['layout','form','evidence','image','summary','sources','factors','qc','point','pipes','pipeInputs','notes','noteInput','checks','actions','raw','rawText','rawSummary'].map(el);
  noteInput.value = 'B.O.S. 10.22';
  pipeInputs.value = '3.65';
  rawText.textContent = 'DIP 3.68';
  notes.append(noteInput);
  pipes.append(pipeInputs);
  raw.append(rawSummary,rawText);
  evidence.append(image,raw);
  form.append(summary,checks,sources,factors,qc,point,notes,pipes,actions);
  layout.append(evidence,form);
  layout.queries = {'.review-form':form,'.evidence-pane':evidence};
  form.queries = {
    '.review-actions':actions,'#pipeEditors':pipeInputs,'#editNotes':noteInput,'.note-checks':checks,
    ':scope > .review-summary':summary,':scope > .note-box[style]':sources,
    ':scope > .factor-list':factors,':scope > .qc-list':qc,
  };
  form.inputList = [pipeInputs];
  raw.queries = {summary:rawSummary};
  evidence.queries = {'.image-frame':image,':scope > details > .raw-ocr':rawText};
  rw.prepareReadingEditor(layout,{qc_flags:['CHECK']});
  assert.deepEqual(form.children.map(n => n.name), ['header','point','pipes','notes','checks','details','raw','actions']);
  assert.deepEqual(form.querySelector('.rw-reading-head').children.map(n=>n.name),['button']);
  assert.equal(rawSummary.textContent,'Raw OCR observation (read-only)');
  assert.equal(pipeInputs.value,'3.65');
  assert.equal(noteInput.value,'B.O.S. 10.22');
  assert.equal(rawText.textContent,'DIP 3.68');
  assert.equal(evidence.children[1],image);
  assert.equal(form.children[5].children[0].textContent,'Evidence, confidence & QC details · 1 flag');
  rw.prepareReadingEditor(layout,{});
  assert.equal(form.children.filter(n=>n.className==='rw-reading-head').length,1);
});
