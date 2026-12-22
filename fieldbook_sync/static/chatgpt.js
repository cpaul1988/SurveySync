/* Credentials remain in the backend OS vault. No browser persistence. */
(() => {
  const el = id => document.getElementById(id);
  if (!el('continueWithChatGPTBtn')) return;
  let csrf = '', preview = null, timer = null, revision = 0, expires = null, canSignIn = true;
  function invalidate() {
    ++revision;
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
  async function call(path, body) {
    if (!csrf && body !== undefined) await refresh();
    return api('/api/chatgpt/' + path, body === undefined ? {} : {
      method: 'POST', headers: {'Content-Type': 'application/json', 'X-SurveySync-AI': csrf}, body: JSON.stringify(body)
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
  function showError(error) { el('chatgptPlanNotice').textContent = error.message; }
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
  });
  for (const id of ['chatgptModel', 'chatgptPage']) el(id).addEventListener('change', invalidate);
  action('chatgptPreview', async () => {
    invalidate();
    const current = revision, model = el('chatgptModel').value, page_id = el('chatgptPage').value;
    if (!model || !page_id) throw new Error('Load and select a model and page first.');
    const prepared = await call('preview', {model, page_id});
    if (current !== revision || prepared.page_id !== page_id || prepared.model !== model) return;
    const image = el('chatgptImage');
    image.src = 'data:image/png;base64,' + prepared.image_png;
    await image.decode();
    if (current !== revision) return;
    image.hidden = false;
    preview = prepared;
    const localStatus = {
      available: 'Page text available. Verify which point each measurement belongs to.',
      no_text: 'No readable text returned. Check the page image.',
      missing_runtime: 'PaddleOCR runtime missing. Use Check installation in Local OCR.',
      missing_bridge: 'PaddleOCR worker missing. Check the SurveySync installation.',
      timeout: 'PaddleOCR timed out. Check the local engine before submitting.',
      worker_error: 'PaddleOCR failed. Use Check installation in Local OCR.'
    }[preview.local_ocr_status] || 'Unavailable. Verify the page manually.';
    el('chatgptApproval').checked = false;
    el('chatgptApproval').disabled = false;
    expires = setTimeout(() => { invalidate(); el('chatgptPreviewText').textContent = 'Approval expired. Prepare a new preview.'; }, 300000);
    el('chatgptPreviewText').textContent = `${el('chatgptPage').selectedOptions[0]?.textContent}\n${preview.provider} · ${preview.model} · ${preview.bytes} bytes\n${preview.notice}\nLocal OCR: ${localStatus}\n${preview.cached ? 'Matching result cached locally; no new upload needed.' : 'Approval expires in five minutes.'}`;
  });
  el('chatgptApproval').addEventListener('change', () => {
    el('chatgptReview').disabled = !preview || !el('chatgptApproval').checked;
  });
  action('chatgptReview', async () => {
    if (!preview || !el('chatgptApproval').checked) return;
    const selected = preview;
    invalidate();
    const current = revision;
    const result = await call('review', {approval_token: selected.approval_token, page_id: selected.page_id, approved: true});
    if (current === revision) el('chatgptReviewResult').textContent = JSON.stringify(result, null, 2);
  });
})();
