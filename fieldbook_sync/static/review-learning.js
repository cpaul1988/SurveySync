/* The server returns rules for the active project and client only. Associate
   them with that result snapshot, never with a live preview or a later import. */
(function(root) {
  'use strict';
  const byRows = new WeakMap();
  const norm = value => String(value ?? '').trim().toUpperCase();
  const lookup = (code,profile,template,field,original) =>
    JSON.stringify([code,profile,template,field,original].map(norm));
  function catalog(data) {
    const rules = new Map();
    if (data?.enabled === true && Array.isArray(data.rules)) {
      for (const r of data.rules) {
        if (r.status !== 'ready' && r.status !== 'conflict') continue;
        if (!Number.isInteger(r.count) || r.count < 2 || !Array.isArray(r.examples) ||
            new Set(r.examples).size < 2) continue;
        rules.set(lookup(r.code,r.profile,r.template,r.field,r.original),r);
      }
    }
    return rules;
  }
  function match(rules,row,field,original) {
    if (!rules?.size || row.review_state !== 'UNREVIEWED' || row.manually_overridden ||
        row.point_id_reassigned_from || row.point_id_reassigned_to ||
        row.pipes?.length !== 1 || row.evidence_records?.length !== 1) return;
    const ev = row.evidence_records[0];
    if (!ev.page_id || ev.matched_point_id !== row.point_id || ev.pipes?.length !== 1) return;
    const property = field === 'material' ? 'material' : 'connected_point_raw';
    if (norm(ev.pipes[0][property]) !== norm(original) || norm(row.pipes[0][property]) !== norm(original)) return;
    let token = norm(original);
    if (field === 'destination') {
      const parts = token.match(/^(?:(?:TO\b|POINT\b|PT\b|#)\s*[:=#-]?\s*)?(\d*([A-Z])\d*)$/);
      if (!parts || parts[1].length < 4 || parts[1].length > 16) return;
      token = parts[2];
    }
    const rule = rules.get(lookup(row.code,ev.field_note_profile,ev.field_note_template,field,token));
    if (!rule || rule.examples.includes(row.point_id)) return;
    if (rule.status === 'conflict') return rule;
    if (field === 'destination' ? /^\d$/.test(rule.replacement) : /^[A-Z]{2,12}$/.test(rule.replacement)) return rule;
  }
  function explain(rule) {
    return 'Learned from ' + rule.count + ' accepted points including ' + rule.examples.join(', ') +
      '. Check the original page before using this suggestion.';
  }
  const endpoint = '/api/correction-learning';
  async function load() {
    if (state?.job?.running || state?.import_job?.running) return null;
    try { return await api(endpoint,{timeoutMs:5000}); }
    catch { return null; }
  }
  function show(rows,data) {
    const rules = catalog(data);
    byRows.set(rows,rules);
    const host = $('#localLearning');
    if (!host) return;
    const summary = $('summary',host), panel = $('.learning-body',host);
    panel.replaceChildren();
    const all = data?.enabled && Array.isArray(data.rules) ? data.rules : [];
    const ready = all.filter(r => r.status === 'ready').length;
    const status = !data?.scope ? 'Unavailable' : data.enabled ? 'On · ' + ready + ' ready' : data.stored ? 'Paused' : 'Off';
    summary.textContent = 'Local learning · ' + status;
    if (!data?.scope) {
      panel.textContent = 'Open a project with a client profile and refresh results. Manual review remains available.';
      return;
    }
    const description = document.createElement('p');
    description.textContent = 'For this project and client profile (' + state.selected_profile + ') on this Windows account. ' +
      'Only future accepted single-pipe readings count. Two different points must agree on a material label or misread ID character. Conflicts suspend the suggestion. Nothing is uploaded.';
    panel.append(description);
    const actions = document.createElement('div');
    actions.className = 'guide-row';
    const notice = document.createElement('div');
    notice.setAttribute('role','status');
    panel.append(actions,notice);
    function action(label,kind) {
      const button = document.createElement('button');
      button.className = 'btn secondary';
      button.type = 'button';
      button.textContent = label;
      button.onclick = async () => {
        if (rows !== results || state?.job?.running || state?.import_job?.running) {
          notice.textContent = 'Refresh results after the current job finishes.';
          return;
        }
        if (kind === 'forget' && !confirm('Turn off learning and forget this project and client’s local learning history? Reviewed results and original pages will stay intact.')) return;
        actions.inert = true;
        notice.textContent = 'Updating…';
        try {
          const updated = await api(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
            body:JSON.stringify({scope:data.scope,action:kind})});
          if (rows !== results || !actions.isConnected) return;
          show(rows,updated);
          renderResults();
        } catch (e) { notice.textContent = e.message; }
        finally { actions.inert = false; }
      };
      actions.append(button);
    }
    action(data.enabled ? 'Pause learning' : data.stored ? 'Resume learning' : 'Enable local learning',data.enabled ? 'pause' : 'enable');
    if (data.stored) action('Forget learning','forget');
    if (data.enabled && !all.length) notice.textContent = 'No eligible corrections yet. Save alone does not teach a correction.';
    if (!all.length) return;
    const items = document.createElement('ul');
    for (const rule of all) {
      const item = document.createElement('li');
      const type = rule.field === 'material' ? 'Material' : 'Destination ID';
      const context = [rule.code,rule.profile,rule.template].filter(Boolean).join(' / ');
      item.textContent = type + ' · ' + context + ' · ' + rule.original +
        (rule.status === 'conflict' ? ' · Conflicting readings' : ' → ' + rule.replacement +
          (rule.status === 'pending' ? ' · Needs a second point' : ' · Ready')) +
        ' · ' + rule.count + ' point(s) · ' + rule.examples.join(', ');
      items.append(item);
    }
    panel.append(items);
  }
  root.reviewLearning = {load,show,catalog,match,explain,forRows:rows=>byRows.get(rows)};
})(typeof window === 'undefined' ? globalThis : window);
