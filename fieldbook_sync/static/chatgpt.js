/* Credentials remain in the backend OS vault. No browser persistence. */
(() => {
  const el = id => document.getElementById(id);
  if (!el('continueWithChatGPTBtn')) return;
  let csrf = '', preview = null, timer = null, revision = 0, expires = null, canSignIn = true;
  const progress = el('previewProgress');
  const prepareButton = el('chatgptPreview');
  const idleLabel = prepareButton.textContent;
  let pendingPreview = null;
  function report(message, error = false) {
    progress.textContent = message;
    progress.style.color = error ? 'var(--warn, #a6381d)' : '';
  }
  function invalidate() {
    if (pendingPreview) {
      pendingPreview.abort();
      report('Selection changed. Prepare the selected page again.');
    } else report('');
    ++revision;
    el('surveyAzimuths').replaceChildren();
    clearTimeout(expires);
    preview = null;
    el('chatgptImage').hidden = true;
    el('chatgptImage').removeAttribute('src');
    el('chatgptApproval').disabled = true;
    el('chatgptReviewResult').textContent = '';
    el('chatgptApproval').checked = false;
    el('chatgptReview').disabled = true;
    el('chatgptPreviewText').textContent = '';
  }
  async function call(path, body, options = {}) {
    if (!csrf && body !== undefined) await refresh();
    return api('/api/chatgpt/' + path, body === undefined ? {} : {
      ...options, method: 'POST', headers: {'Content-Type': 'application/json', 'X-SurveySync-AI': csrf}, body: JSON.stringify(body)
    });
  }
  async function refresh() {
    const status = await call('status');
    csrf = status.csrf;
    el('chatgptPlanNotice').textContent = status.message;
    canSignIn = status.available && !status.pending;
    el('continueWithChatGPTBtn').disabled = !canSignIn;
    if (status.pending || !status.connected || el('chatgptAccount').value !== (status.active || '')) {
      invalidate();
      el('chatgptModel').replaceChildren();
      el('chatgptPage').replaceChildren();
    }
    const select = el('chatgptAccount');
    select.replaceChildren(new Option('Add an account', ''));
    for (const p of status.profiles) select.add(new Option(`${p.label} (${p.id.slice(-8)})`, p.id));
    select.value = status.active || '';
    clearTimeout(timer);
    if (status.pending) timer = setTimeout(() => refresh().catch(showError), 1500);
    return status;
  }
  const reasons = {
    missing_id: 'Check the PointID', self_reference: 'Same PointID at both ends',
    no_survey_points: 'Import survey points', coincident_points: 'Coincident coordinates',
    missing_source: 'Source point missing', missing_target: 'Destination point missing',
    duplicate_source: 'Conflicting source PointID', duplicate_target: 'Conflicting destination PointID',
    invalid_source_coordinates: 'Check source coordinates', invalid_target_coordinates: 'Check destination coordinates',
    non_projected_crs: 'Use projected eastings and northings', unknown_crs: 'Check the coordinate system',
    invalid_baseline: 'Invalid coordinate difference', unclear_reference: 'Check reference or written angle'
  };
  const degrees = angle => Number.isFinite(angle) ? (Number(angle.toFixed(4)) % 360).toFixed(4) + '°' : '—';
  const basisLabel = basis => basis === 'local_grid' ? 'Local grid assumed. Verify axes and units.' :
    basis === 'projected_grid' ? 'Projected grid north.' : 'Verify the coordinate system.';
  function renderDirections(data) {
    const host = el('surveyAzimuths');
    host.replaceChildren();
    if (!data) return;
    if (!data.rows.length) { host.textContent = 'No labeled azimuths found.'; return; }
    const note = document.createElement('p');
    note.className = 'hint';
    note.textContent = basisLabel(data.basis) + ' Angles run clockwise from north. Check each point and pipe against the original.';
    const table = document.createElement('table');
    table.style.width = '100%';
    const header = table.createTHead().insertRow();
    for (const title of ['From', 'To', 'Note', 'Written', 'Calculated', 'Check']) {
      const th = document.createElement('th');
      th.scope = 'col'; th.textContent = title; header.append(th);
    }
    const body = table.createTBody();
    for (const r of data.rows) {
      const row = body.insertRow();
      const check = r.status === 'calculated' ? (r.reverse_reference_present ? 'Reverse reference found' : 'One way') :
        r.status === 'written' ? 'As recorded' : reasons[r.status] || 'Review';
      const values = [r.from_point || '—', r.to_point || '—', r.raw,
        r.written_deg == null ? '—' : r.written_deg + '°', degrees(r.calculated_deg), check];
      for (const value of values) row.insertCell().textContent = value;
    }
    host.append(note, table);
  }

  // Reuse a previous transcription without calling a provider or sending an image.
  async function localCall(path, body) {
    if (!csrf) csrf = (await call('status')).csrf;
    return call(path, body);
  }
  action('recheckAzimuths', async () => {
    const saved = el('savedReviewJson').value.trim() || el('chatgptReviewResult').textContent;
    let entries;
    try { entries = JSON.parse(saved).entries; } catch { entries = null; }
    if (!Array.isArray(entries) || !entries.length) {
      el('surveyAzimuths').textContent = 'Paste a review with an entries list first.';
      return;
    }
    invalidate();
    const current = revision;
    const data = await localCall('azimuths', {entries: entries.map(({point_id, text, measurements}) =>
      ({point_id, text, measurements}))});
    if (current !== revision) return;
    renderDirections(data);
    el('chatgptReviewResult').textContent = JSON.stringify({...JSON.parse(saved), azimuths: data}, null, 2);
  });
  el('savedReviewJson').addEventListener('input', invalidate);

  // The separate read-only preview never populates the written angle field.
  const requests = new WeakMap();
  function updatePipe(input) {
    const output = input.closest('.pipe-card').querySelector('.p-grid');
    const origin = el('editPointId') || el('manualPointId');
    const source = origin?.value.trim(), destination = input.value.trim();
    clearTimeout(requests.get(input));
    requests.delete(input);
    // Notify the sketch with numeric values from this same local lookup.
    // Discard the previous bearing immediately, including when a field is cleared.
    const announce = detail => input.dispatchEvent(new CustomEvent('survey-grid-reading', {bubbles:true, detail}));
    announce(null);
    output.textContent = '';
    if (!source || !destination) return;
    const task = setTimeout(async () => {
      const active = () => input.isConnected && requests.get(input) === task &&
        origin.value.trim() === source && input.value.trim() === destination;
      try {
        const r = await localCall('pipe-azimuth', {source, destination});
        if (active()) {
          output.textContent = 'Grid azimuth · ' + (r.status === 'calculated' ?
            degrees(r.calculated_deg) + ' · ' + basisLabel(r.basis) : reasons[r.status] || 'Review');
          announce({source, destination, result:r});
        }
      } catch { if (active()) output.textContent = 'Grid azimuth unavailable'; }
    }, 220);
    requests.set(input, task);
  }
  function refreshPipes() { document.querySelectorAll('#modalBody .p-to').forEach(updatePipe); }
  document.addEventListener('survey-pipes-ready', refreshPipes);
  document.addEventListener('input', e => {
    if (e.target.matches('.p-to')) updatePipe(e.target);
    else if (e.target.matches('#editPointId, #manualPointId')) refreshPipes();
  });
  function showError(error) {
    const message = error.message || 'Action failed. Check the connection and try again.';
    el('chatgptPlanNotice').textContent = message;
    report(message, true);
  }
  function action(id, fn) {
    el(id).addEventListener('click', async () => {
      el(id).disabled = true;
      try { await fn(); } catch (error) { showError(error); }
      finally { el(id).disabled = id === 'chatgptReview' ? !preview || !el('chatgptApproval').checked : id === 'continueWithChatGPTBtn' && !canSignIn; }
    });
  }
  action('chatgptRefresh', refresh);
  action('continueWithChatGPTBtn', async () => {
    invalidate(); await call('signin', {profile_id: el('chatgptAccount').value}); await refresh();
  });
  action('chatgptCancel', async () => { await call('cancel', {}); await refresh(); });
  action('chatgptDisconnect', async () => {
    invalidate(); el('chatgptReviewResult').textContent = ''; await call('disconnect', {}); await refresh();
  });
  el('chatgptAccount').addEventListener('change', async () => {
    invalidate();
    el('chatgptModel').replaceChildren();
    el('chatgptPage').replaceChildren();
    if (el('chatgptAccount').value) {
      try { await call('select', {profile_id: el('chatgptAccount').value}); } catch (error) { showError(error); }
    }
    el('chatgptModel').replaceChildren();
  });
  action('chatgptModels', async () => {
    invalidate();
    if (!csrf) await refresh();
    if (!el('chatgptAccount').value) throw new Error('Select or connect an account first.');
    const current = revision;
    const models = await call('models', {}), pages = await call('pages');
    if (current !== revision) return;
    el('chatgptModel').replaceChildren(...models.models.map(m => new Option(m.display_name, m.slug)));
    el('chatgptPage').replaceChildren(...pages.pages.map(p => new Option(p.label, p.id)));
    if (!models.models.length) report('No models available. Check ChatGPT plan access.', true);
    else if (!pages.pages.length) report('No pages in this project. Import a field book and load again.', true);
    else report('Select the page to preview. No page has been sent.');
  });
  for (const id of ['chatgptModel', 'chatgptPage']) el(id).addEventListener('change', invalidate);
  action('chatgptPreview', async () => {
    invalidate();
    const current = revision, model = el('chatgptModel').value, page_id = el('chatgptPage').value;
    if (!model || !page_id) throw new Error('Choose Load models & pages, then select a model and page.');
    const image = el('chatgptImage');
    const controller = new AbortController();
    pendingPreview = controller;
    const start = Date.now();
    let phase = 'Opening local page';
    function tick() {
      if (revision !== current) return;
      const seconds = Math.floor((Date.now() - start) / 1000);
      prepareButton.textContent = phase + '… ' + seconds + 's';
      report((seconds >= 15 ? 'The first OCR run can take several minutes. ' : '') +
        'Working locally. No page sent. Approval stays locked until preview is ready.');
    }
    prepareButton.setAttribute('aria-busy', 'true');
    tick();
    const clock = setInterval(tick, 1000);
    const limit = setTimeout(() => controller.abort(), 300000);
    const post = path => call(path, {model, page_id}, {signal: controller.signal});
    try {
      const initial = await post('preview-image');
      if (current !== revision) return;
      if (initial.page_id !== page_id || !initial.image_png) throw new Error('Page unavailable. Reload local pages.');
      image.src = 'data:image/png;base64,' + initial.image_png;
      await image.decode();
      if (current !== revision) return;
      image.hidden = false;
      phase = 'Running local OCR';
      tick();
      const prepared = await post('preview');
      if (current !== revision) return;
      if (prepared.page_id !== page_id || prepared.model !== model ||
          prepared.image_png !== initial.image_png || !prepared.approval_token ||
          el('chatgptPage').value !== page_id || el('chatgptModel').value !== model) {
        throw new Error('Page or selection changed. Prepare the preview again.');
      }
      preview = prepared;
    } catch (error) {
      if (current !== revision) return;
      image.hidden = true;
      image.removeAttribute('src');
      if (controller.signal.aborted) throw new Error('Preview timed out. Check PaddleOCR installation and retry. No page sent.');
      if (error.name === 'EncodingError') throw new Error('Cannot display the selected page. Reload local pages and try again.');
      throw error;
    } finally {
      clearInterval(clock);
      clearTimeout(limit);
      pendingPreview = null;
      prepareButton.removeAttribute('aria-busy');
      prepareButton.textContent = idleLabel;
    }
    const localStatus = {
      available: 'Page text available. Verify which point each measurement belongs to.',
      no_text: 'No readable text returned. Check the page image.',
      missing_runtime: 'PaddleOCR runtime missing. Use Check installation in Local OCR.',
      missing_bridge: 'PaddleOCR worker missing. Check the SurveySync installation.',
      timeout: 'PaddleOCR timed out. Check the local engine before submitting.',
      worker_error: 'PaddleOCR failed. Use Check installation in Local OCR.'
    }[preview.local_ocr_status] || 'Unavailable. Verify the page manually.';
    report('Preview ready. ' + localStatus + ' No page sent.', !preview.local_ocr_available);
    el('chatgptApproval').checked = false;
    el('chatgptApproval').disabled = false;
    expires = setTimeout(() => { invalidate(); el('chatgptPreviewText').textContent = 'Approval expired. Prepare a new preview.'; }, 300000);
    el('chatgptPreviewText').textContent = `${el('chatgptPage').selectedOptions[0]?.textContent}\n${preview.provider} · ${preview.model} · ${preview.bytes} bytes\n${preview.notice}\nLocal OCR: ${localStatus}\n${preview.cached ? 'Matching result cached locally; no new upload needed.' : 'Approval expires in five minutes.'}`;
  });
  prepareButton.disabled = false;
  report('Choose a model and page to prepare a local preview.');
  el('chatgptApproval').addEventListener('change', () => {
    el('chatgptReview').disabled = !preview || !el('chatgptApproval').checked;
  });
  action('chatgptReview', async () => {
    if (!preview || !el('chatgptApproval').checked) return;
    const selected = preview;
    invalidate();
    const current = revision;
    report(selected.cached ? 'Opening saved review…' : 'Sending approved page for review…');
    const result = await call('review', {approval_token: selected.approval_token, page_id: selected.page_id, approved: true});
    if (current !== revision) return;
    el('savedReviewJson').value = '';
    report('Review ready. Compare these suggestions with your field notes.');
    renderDirections(result.azimuths);
    el('chatgptReviewResult').textContent = JSON.stringify(result, null, 2);
  });
})();
