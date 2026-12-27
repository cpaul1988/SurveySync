(function (root) {
  'use strict';

  const preference = 'fbs-review-workspace';
  const maximizePreference = 'fbs-review-maximized';
  const pageSize = 40;
  const names = { book: 'Field book', map: 'Pipe map', table: 'Review table' };
  const fields = [
    ['Dip', 'dip', '.p-dip'],
    ['Size (in)', 'diameter_in', '.p-dia'],
    ['Material', 'material', '.p-mat'],
    ['To point', 'connected_point_raw', '.p-to'],
    ['Written azimuth (°)', 'azimuth_deg', '.p-az'],
  ];

  const id = v => String(v ?? '').trim().toUpperCase();
  const located = p => Number.isFinite(p?.easting) && Number.isFinite(p?.northing);
  const display = v => (v == null || v === '' ? '—' : String(v));

  function esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, ch => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    })[ch]);
  }

  function preferred() {
    try {
      const view = root.localStorage?.getItem(preference);
      return view && Object.hasOwn(names, view) ? view : 'book';
    } catch {
      return 'book';
    }
  }

  function savePreference(view) {
    if (!Object.hasOwn(names, view)) return;
    try {
      root.localStorage?.setItem(preference, view);
    } catch {
      // Ignore storage denial/quota errors.
    }
  }

  function preferredMaximized() {
    try {
      return root.localStorage?.getItem(maximizePreference) === 'true';
    } catch {
      return false;
    }
  }

  function saveMaximized(maximized) {
    try {
      root.localStorage?.setItem(maximizePreference, maximized ? 'true' : 'false');
    } catch {
      // Ignore storage denial/quota errors.
    }
  }

  function destOf(value) {
    const fn = root.noteChecks?.destination;
    if (typeof fn === 'function') return fn(value);
    const cleaned = String(value ?? '').trim();
    const match = cleaned.match(/^(?:(?:to\b|point\b|pt\b|#)\s*[:=#-]?\s*)?([a-z0-9][a-z0-9_.-]*)$/i);
    return match ? id(match[1]) : '';
  }

  function neighborhood(rows, current) {
    const points = new Map();
    const incoming = new Set();
    const currentKey = id(current?.point_id);
    for (const row of rows || []) {
      const key = id(row?.point_id);
      if (!key) continue;
      if (points.has(key)) points.set(key, null);
      else points.set(key, row);
    }
    for (const row of rows || []) {
      const rowKey = id(row?.point_id);
      if (!rowKey || rowKey === currentKey) continue;
      for (const p of row?.pipes || []) {
        const dest = destOf(p?.connected_point_raw);
        if (dest && dest === currentKey) incoming.add(rowKey);
      }
    }

    return function resolve(pipes, assignment) {
      const originKey = id(assignment);
      const origin = originKey && points.has(originKey) ? points.get(originKey) : current;
      const originLocated = located(origin);
      const links = [];
      const unresolved = [];
      const seen = new Set();
      const effectiveKey = originKey || currentKey;

      for (const p of pipes || []) {
        const raw = String(p?.connected_point_raw ?? '').trim();
        const dest = destOf(raw);
        if (!dest || dest === effectiveKey) continue;
        if (seen.has(dest)) continue;
        seen.add(dest);
        if (!points.has(dest)) {
          unresolved.push({ id: dest, raw: raw || dest, reason: 'missing' });
          continue;
        }
        const target = points.get(dest);
        if (!target) {
          unresolved.push({ id: dest, raw: raw || dest, reason: 'duplicate' });
          continue;
        }
        if (!originLocated || !located(target)) {
          unresolved.push({ id: dest, raw: raw || dest, reason: 'unlocated' });
          continue;
        }
        const coincident = origin.easting === target.easting && origin.northing === target.northing;
        if (coincident) {
          unresolved.push({ id: dest, raw: raw || dest, reason: 'coincident' });
          continue;
        }
        links.push({
          from: effectiveKey,
          to: dest,
          raw: raw || dest,
          x1: origin.easting,
          y1: origin.northing,
          x2: target.easting,
          y2: target.northing,
          target,
        });
      }

      const incomingLinks = [];
      if (effectiveKey === currentKey) {
        for (const srcKey of incoming) {
          if (seen.has(srcKey)) continue;
          const src = points.get(srcKey);
          if (!src || !originLocated || !located(src)) continue;
          if (origin.easting === src.easting && origin.northing === src.northing) continue;
          incomingLinks.push({
            from: srcKey,
            to: effectiveKey,
            raw: srcKey,
            x1: src.easting,
            y1: src.northing,
            x2: origin.easting,
            y2: origin.northing,
            target: src,
            incoming: true,
          });
        }
      }

      return { origin, originKey: effectiveKey, originLocated, links, incomingLinks, unresolved };
    };
  }

  function plot(links, width = 600, height = 360, pad = 48) {
    if (!links?.length) return { items: [], width, height, scale: 1 };
    const xs = [], ys = [];
    for (const link of links) { xs.push(link.x1, link.x2); ys.push(link.y1, link.y2); }
    const minX = Math.min(...xs), maxX = Math.max(...xs);
    const minY = Math.min(...ys), maxY = Math.max(...ys);
    const spanX = Math.max(maxX - minX, 1e-6), spanY = Math.max(maxY - minY, 1e-6);
    const scale = Math.min(Math.max(width - pad * 2, 1) / spanX, Math.max(height - pad * 2, 1) / spanY);
    const midX = (minX + maxX) / 2, midY = (minY + maxY) / 2;
    const px = x => width / 2 + (x - midX) * scale;
    const py = y => height / 2 - (y - midY) * scale;
    return {
      width, height, scale,
      items: links.map(link => ({
        ...link,
        sx1: Number(px(link.x1).toFixed(2)),
        sy1: Number(py(link.y1).toFixed(2)),
        sx2: Number(px(link.x2).toFixed(2)),
        sy2: Number(py(link.y2).toFixed(2)),
      })),
    };
  }

  function formatField(field, value) {
    const text = display(value);
    if (field === 'azimuth_deg' && value != null && value !== '') {
      const num = Number(value);
      if (!Number.isFinite(num) || num < 0 || num > 360) {
        return `<strong class="rw-warning">Check ${esc(text)}</strong>`;
      }
    }
    return esc(text);
  }

  function cells(row, active = false) {
    const pointId = display(row?.point_id);
    const pipes = Array.isArray(row?.pipes) && row.pipes.length ? row.pipes : [{}];
    const firstPage = row?.evidence_records?.[0]?.page_number;
    const state = row?.review_state || 'UNREVIEWED';
    const body = fields.map(([, key]) => `<td>${pipes.map(p => formatField(key, p?.[key])).join('<br>')}</td>`).join('');
    return `<tr data-id="${esc(pointId)}" aria-current="${active ? 'true' : 'false'}">` +
      `<th scope="row"><button type="button" data-id="${esc(pointId)}">${esc(pointId)}</button></th>` +
      `<td data-field="review_state">${esc(state)}</td>` +
      body +
      `<td>${esc(display(firstPage))}</td></tr>`;
  }

  function drawMap(panel, current, model, eligible, onJump) {
    const allLinks = [...(model.links || []), ...(model.incomingLinks || [])];
    const plotted = plot(allLinks);
    const originNode = plotted.items[0];
    const svgBody = plotted.items.length
      ? [
          ...plotted.items.map(item =>
            `<line class="rw-link-line" x1="${item.sx1}" y1="${item.sy1}" x2="${item.sx2}" y2="${item.sy2}"` +
            `${item.incoming ? ' stroke-dasharray="5 4"' : ''}></line>`
          ),
          ...plotted.items.map(item => {
            const tx = item.incoming ? item.sx1 : item.sx2;
            const ty = item.incoming ? item.sy1 : item.sy2;
            const label = item.incoming ? item.from : item.to;
            return `<circle class="rw-node" cx="${tx}" cy="${ty}" r="5"></circle><text x="${tx + 8}" y="${ty - 6}">${esc(label)}</text>`;
          }),
          `<circle class="rw-origin" cx="${originNode.incoming ? originNode.sx2 : originNode.sx1}" cy="${originNode.incoming ? originNode.sy2 : originNode.sy1}" r="6.5"></circle>` +
          `<text x="${(originNode.incoming ? originNode.sx2 : originNode.sx1) + 9}" y="${(originNode.incoming ? originNode.sy2 : originNode.sy1) + 15}">${esc(model.originKey || current?.point_id)}</text>`,
        ].join('')
      : `<text x="300" y="180" text-anchor="middle">${esc(model.originLocated ? 'No plottable written pipe links' : 'Current point has no coordinates')}</text>`;

    const legendButtons = allLinks.map(link => {
      const destId = link.incoming ? link.from : link.to;
      const canJump = eligible.has(id(destId));
      const label = link.incoming ? `← ${destId}` : `→ ${destId}`;
      return `<button type="button" data-destination="${esc(destId)}"${canJump ? '' : ' disabled title="Outside current review filter"'}>${esc(label)}</button>`;
    }).join('');

    const unresolvedItems = (model.unresolved || []).map(u => {
      const reasonText = { missing: 'not found', duplicate: 'duplicate ID', unlocated: 'missing coordinates', coincident: 'same coordinates as origin' }[u.reason] || u.reason;
      return `${u.raw} (${reasonText})`;
    });
    const unresolvedNote = unresolvedItems.length
      ? `<p class="rw-note"><span class="rw-warning">Unresolved (${unresolvedItems.length}):</span> ${esc(unresolvedItems.join(', '))}</p>`
      : '';

    panel.innerHTML =
      `<div class="rw-map-head"><h3>Pipe map — north up, equal scale</h3><small>Written links only · no proximity guessing</small></div>` +
      `<div class="rw-canvas"><svg viewBox="0 0 600 360" role="img" aria-label="Equal-scale north-up pipe map">${svgBody}</svg></div>` +
      `<div class="rw-links">${legendButtons || '<span class="rw-note">No linked points to jump to.</span>'}</div>` +
      unresolvedNote;

    panel.querySelectorAll?.('button[data-destination]').forEach(btn => {
      btn.addEventListener('click', () => { if (typeof onJump === 'function') onJump(btn.getAttribute('data-destination')); });
    });
  }

  function makeTable(panel, current, rows, navigate, focusField) {
    const total = rows.length;
    const currentKey = id(current?.point_id);
    const currentIndex = Math.max(0, rows.findIndex(r => id(r?.point_id) === currentKey));
    let page = Math.floor(currentIndex / pageSize);

    function render() {
      const pages = Math.max(1, Math.ceil(total / pageSize));
      page = Math.max(0, Math.min(page, pages - 1));
      const slice = rows.slice(page * pageSize, (page + 1) * pageSize);
      const header = `<tr><th scope="col">Point</th><th scope="col">Review</th>` +
        fields.map(([label]) => `<th scope="col">${esc(label)}</th>`).join('') +
        `<th scope="col">First page</th></tr>`;
      const body = slice.map(row => cells(row, id(row?.point_id) === currentKey)).join('');
      panel.innerHTML =
        `<div class="rw-scroll"><table><thead>${header}</thead><tbody>${body}</tbody></table></div>` +
        `<div class="rw-pager"><span>${total} structures · Page ${page + 1} of ${pages}</span>` +
        `<span><button type="button" data-page="prev"${page === 0 ? ' disabled' : ''}>Prev</button> ` +
        `<button type="button" data-page="next"${page >= pages - 1 ? ' disabled' : ''}>Next</button></span></div>`;

      panel.querySelector('[data-page="prev"]')?.addEventListener('click', () => { page -= 1; render(); });
      panel.querySelector('[data-page="next"]')?.addEventListener('click', () => { page += 1; render(); });
      panel.querySelectorAll('tbody tr').forEach(tr => {
        tr.addEventListener('click', ev => {
          const targetId = tr.getAttribute('data-id');
          if (!targetId) return;
          if (id(targetId) === currentKey) {
            const td = ev.target?.closest?.('td');
            const idx = td ? Array.from(tr.children).indexOf(td) - 2 : -1;
            if (idx >= 0 && idx < fields.length && typeof focusField === 'function') focusField(fields[idx][2]);
          } else if (typeof navigate === 'function') {
            navigate(targetId);
          }
        });
      });
      panel.querySelector('tbody tr[aria-current="true"]')?.scrollIntoView?.({ block: 'nearest' });
      syncActive();
    }

    function syncActive() {
      const active = panel.querySelector('tbody tr[aria-current="true"]');
      if (!active) return;
      const dirty = !!root.fieldGuide?.isDirty?.();
      const stateCell = active.querySelector('td[data-field="review_state"]');
      if (stateCell) stateCell.textContent = dirty ? 'Draft' : (current?.review_state || 'UNREVIEWED');
      const pipes = typeof root.collectPipes === 'function' ? root.collectPipes() : null;
      if (Array.isArray(pipes)) {
        const list = pipes.length ? pipes : [{}];
        fields.forEach(([, key], idx) => {
          const cell = active.children[idx + 2];
          if (cell) cell.innerHTML = list.map(p => formatField(key, p?.[key])).join('<br>');
        });
      }
    }

    render();
    return { syncActive, render };
  }

  // This is a view of the existing review draft, not a new OCR run or save path.
  const readingInputs = '#pipeEditors .p-dip, #pipeEditors .p-dia, #pipeEditors .p-mat, ' +
    '#pipeEditors .p-to, #pipeEditors .p-az, #pipeEditors .p-leader';

  function markReadingFields(form) {
    if (!form) return;
    form.querySelectorAll(readingInputs).forEach(input => {
      const empty = input.value.trim() === '';
      input.setAttribute('data-rw-empty', String(empty));
      // A blank is an unknown/unrecorded value, not a zero or a required value.
      input.placeholder = 'Not recorded';
    });
  }

  function readingStatus(row, dirty) {
    if (dirty) return 'Unsaved changes';
    switch (row?.review_state) {
      case 'ACCEPTED': return 'Accepted';
      case 'REJECTED': return 'Rejected';
      case 'EDITED': return 'Saved · review pending';
      default: return 'Ready to review';
    }
  }

  function makeNavigator(rows, current, canLeave, open) {
    return targetId => {
      const targetKey = id(targetId);
      if (!targetKey || targetKey === id(current?.point_id) || typeof open !== 'function') return;
      // Only navigate to a unique, eligible point; do not normalize away the stored ID.
      const matches = rows.filter(r => id(r?.point_id) === targetKey);
      if (matches.length !== 1 || (typeof canLeave === 'function' && !canLeave())) return;
      open(matches[0].point_id);
    };
  }

  function prepareReadingEditor(layout, current) {
    const form = layout.querySelector('.review-form');
    const evidence = layout.querySelector('.evidence-pane');
    if (!form || form.querySelector('.rw-reading-head')) return;

    const heading = document.createElement('header');
    heading.className = 'rw-reading-head';
    heading.innerHTML = '<h3 id="rwReadingTitle">Editable readings</h3>' +
      '<p>Prefilled from the current result. Correct the values against the original page; blanks are not recorded.</p>';
    // The original result can include previous human edits; never relabel those as new AI predictions.
    form.setAttribute('role', 'region');
    form.setAttribute('aria-labelledby', 'rwReadingTitle');
    form.prepend(heading);

    if (evidence && !evidence.querySelector('.rw-evidence-head')) {
      const title = document.createElement('h3');
      title.className = 'rw-evidence-head';
      title.id = 'rwEvidenceTitle';
      title.textContent = 'Original handwriting';
      evidence.setAttribute('role', 'region');
      evidence.setAttribute('aria-labelledby', title.id);
      evidence.prepend(title);
      // Keep the actual image above secondary relationship diagnostics.
      const imageFrame = evidence.querySelector('.image-frame');
      if (imageFrame) {
        const relationshipInfo = ['.relationship-verdicts', '.relationship-legend', '.relationship-evidence-details']
          .map(selector => evidence.querySelector(selector)).filter(Boolean);
        imageFrame.after(...relationshipInfo);
      }
    }

    const actions = form.querySelector('.review-actions');
    const pipes = form.querySelector('#pipeEditors')?.parentElement;
    const notes = form.querySelector('#editNotes')?.closest('label');
    if (pipes && notes) pipes.after(notes);

    // Keep field-level checks available without making the operator scroll through
    // their entire diagnostic list before reaching the editable values.
    const checks = form.querySelector('.note-checks');
    if (notes && checks) notes.after(checks);

    const details = document.createElement('details');
    details.className = 'rw-details rw-reading-diagnostics';
    const summary = document.createElement('summary');
    const flags = Array.isArray(current?.qc_flags) ? current.qc_flags.length : 0;
    summary.textContent = 'Evidence, confidence & QC details' + (flags ? ' · ' + flags + (flags === 1 ? ' flag' : ' flags') : '');
    details.append(summary);
    const diagnostics = [
      form.querySelector(':scope > .review-summary'),
      form.querySelector(':scope > .note-box[style]'),
      form.querySelector(':scope > .factor-list'),
      form.querySelector(':scope > .qc-list'),
    ].filter(Boolean);
    if (actions && diagnostics.length) {
      actions.before(details);
      details.append(...diagnostics);
    }

    // Keep the raw OCR observation immutable and separate from the fields the
    // user edits. Full-page OCR can contain text belonging to other points.
    const raw = evidence?.querySelector(':scope > details > .raw-ocr')?.closest('details');
    if (actions && raw) {
      raw.classList.add('rw-details');
      raw.querySelector('summary').textContent = 'Raw OCR observation (read-only)';
      actions.before(raw);
    }

    if (checks) {
      const jump = document.createElement('button');
      jump.type = 'button';
      jump.className = 'btn subtle rw-check-jump';
      jump.textContent = 'Review checks';
      jump.onclick = () => {
        checks.scrollIntoView({block:'start'});
        checks.setAttribute('tabindex', '-1');
        checks.focus({preventScroll:true});
      };
      heading.append(jump);
    }
    markReadingFields(form);
  }

  function mount(layout, current, rows, all, canLeave) {
    if (!layout || typeof document === 'undefined') return null;
    if (typeof layout.__rwCleanup === 'function') layout.__rwCleanup();
    layout.querySelector(':scope > .rw-bar')?.remove();
    layout.querySelector(':scope > .rw-map')?.remove();
    layout.querySelector(':scope > .rw-table')?.remove();

    const list = Array.isArray(rows) ? rows : [];
    const scopeRows = Array.isArray(all) ? all : list;
    const eligible = new Set(list.map(r => id(r?.point_id)).filter(Boolean));
    const resolve = neighborhood(scopeRows, current);
    const reviewed = scopeRows.filter(r => r?.review_state === 'ACCEPTED').length;
    const total = scopeRows.length;
    const modalPanel = layout.closest?.('#modal.review-modal .modal-panel') || layout.closest?.('.modal-panel') || null;
    let maximized = preferredMaximized();

    const bar = document.createElement('div');
    bar.className = 'rw-bar';
    bar.innerHTML =
      `<div class="rw-tools" role="group" aria-label="Review view">` +
      Object.entries(names).map(([k, label]) => `<button type="button" data-view="${k}" aria-pressed="false">${esc(label)}</button>`).join('') +
      `</div><div class="rw-edit"><span data-status class="rw-saved-flag">Saved</span>` +
      `<span>${reviewed}/${total} reviewed</span>` +
      `<progress max="${Math.max(total, 1)}" value="${reviewed}" aria-label="Reviewed structures"></progress>` +
      `<button type="button" class="rw-max-btn" data-rw-maximize aria-pressed="false" aria-label="Maximize review workspace">Maximize</button></div>`;

    const mapPanel = document.createElement('section');
    mapPanel.className = 'rw-map';
    mapPanel.setAttribute('aria-label', 'Pipe map');

    const tablePanel = document.createElement('section');
    tablePanel.className = 'rw-table';
    tablePanel.setAttribute('aria-label', 'Review table');

    layout.prepend(bar);
    const evidence = layout.querySelector('.evidence-pane');
    if (evidence) { evidence.after(mapPanel); mapPanel.after(tablePanel); }
    else { layout.append(mapPanel, tablePanel); }

    const qcList = layout.querySelector('.qc-list');
    if (qcList && !qcList.textContent.trim()) qcList.hidden = true;

    const notesGroup = layout.querySelector('#editNotes')?.closest?.('label,.field,.form-group');
    const pipesList = layout.querySelector('#pipesList,.pipes-list');
    if (notesGroup && pipesList) pipesList.after(notesGroup);

    layout.querySelectorAll('.evidence-sources,.confidence-factors').forEach(el => {
      if (el.closest('details.rw-details')) return;
      const details = document.createElement('details');
      details.className = 'rw-details';
      const summary = document.createElement('summary');
      summary.textContent = el.getAttribute('data-title') || 'Sources & factors';
      el.before(details);
      details.append(summary, el);
    });

    const maxBtn = bar.querySelector('[data-rw-maximize]');

    function applyMaximized(next) {
      maximized = Boolean(next);
      if (modalPanel) {
        modalPanel.setAttribute('data-rw-maximized', maximized ? 'true' : 'false');
        modalPanel.classList.toggle('rw-maximized', maximized);
      }
      if (maxBtn) {
        maxBtn.setAttribute('aria-pressed', maximized ? 'true' : 'false');
        maxBtn.textContent = maximized ? 'Restore' : 'Maximize';
        maxBtn.setAttribute('aria-label', maximized ? 'Restore review workspace' : 'Maximize review workspace');
      }
    }

    const onMaxClick = () => {
      maximized = !maximized;
      saveMaximized(maximized);
      applyMaximized(maximized);
    };
    maxBtn?.addEventListener('click', onMaxClick);

    const navigate = makeNavigator(list, current, canLeave, root.openResultReview);

    function focusField(selector) { layout.querySelector(`.pipe-card ${selector}`)?.focus?.(); }
    function currentPipes() { return typeof root.collectPipes === 'function' ? root.collectPipes() : (current?.pipes || []); }
    function currentAssignment() { return layout.querySelector('#editPointId')?.value ?? current?.point_id; }

    function updateStatus() {
      const dirty = !!root.fieldGuide?.isDirty?.();
      const status = bar.querySelector('[data-status]');
      if (status) {
        status.textContent = readingStatus(current, dirty);
        status.className = dirty ? 'rw-dirty-flag' : current?.review_state === 'ACCEPTED' ? 'rw-saved-flag' : 'rw-ready-flag';
      }
    }

    function refreshMap() { drawMap(mapPanel, current, resolve(currentPipes(), currentAssignment()), eligible, navigate); }
    const table = makeTable(tablePanel, current, list, navigate, focusField);

    function setView(view) {
      const chosen = Object.hasOwn(names, view) ? view : 'book';
      layout.setAttribute('data-workspace', chosen);
      savePreference(chosen);
      bar.querySelectorAll('button[data-view]').forEach(btn => {
        btn.setAttribute('aria-pressed', String(btn.getAttribute('data-view') === chosen));
      });
      if (chosen === 'map') refreshMap();
      if (chosen === 'table') table.syncActive();
      updateStatus();
    }

    bar.querySelectorAll('button[data-view]').forEach(btn => {
      btn.addEventListener('click', () => setView(btn.getAttribute('data-view')));
    });

    let sketch;
    const onChange = () => {
      markReadingFields(layout.querySelector('.review-form'));
      updateStatus();
      if (layout.getAttribute('data-workspace') === 'map') refreshMap();
      if (layout.getAttribute('data-workspace') === 'table') table.syncActive();
    };
    let pendingTimer = null;
    const onPipeClick = ev => {
      if (!ev.target?.closest?.('#addPipeBtn,.remove-pipe,.pipe-remove')) return;
      if (pendingTimer != null) clearTimeout(pendingTimer);
      pendingTimer = setTimeout(() => { pendingTimer = null; onChange(); }, 0);
    };
    layout.addEventListener('input', onChange);
    layout.addEventListener('click', onPipeClick);
    layout.__rwCleanup = () => {
      if (pendingTimer != null) { clearTimeout(pendingTimer); pendingTimer = null; }
      layout.removeEventListener('input', onChange);
      layout.removeEventListener('click', onPipeClick);
      maxBtn?.removeEventListener('click', onMaxClick);
      sketch?.destroy();
      delete layout.__rwCleanup;
    };

    applyMaximized(maximized);
    const initial = preferred();
    setView(initial);
    refreshMap();
    if (initial === 'map') layout.querySelector('#reviewImage')?.scrollIntoView?.({ block: 'center' });

    return {
      prepareReadings() {
        prepareReadingEditor(layout, current);
        const form = layout.querySelector('.review-form');
        sketch = root.fieldBookSketch?.mount(form);
        if (sketch) {
          form.querySelector('#rwReadingTitle').textContent = 'Digital field book';
          form.querySelector('.rw-reading-head p').textContent =
            'Edit the point in the circle. Select a pipe number to correct its azimuth.';
        }
      },
      showEvidence() { setView('book'); },
      setMaximized(next) {
        saveMaximized(Boolean(next));
        applyMaximized(next);
      },
    };
  }

  root.reviewWorkspace = {
    preference, maximizePreference, pageSize, names, fields, id, located, display, esc,
    preferred, preferredMaximized, neighborhood, plot, cells, drawMap, makeTable, mount,
    markReadingFields, readingStatus, makeNavigator, prepareReadingEditor,
  };
})(globalThis);
