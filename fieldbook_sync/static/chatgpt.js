/* Credentials remain in the backend OS vault. No browser persistence. */
(() => {
  const el = id => document.getElementById(id);
  if (!el('continueWithChatGPTBtn')) return;
  let csrf = '', preview = null, timer = null;
  function invalidate() {
    preview = null;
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
    el('continueWithChatGPTBtn').disabled = !status.available || status.pending;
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
      finally { el(id).disabled = id === 'chatgptReview' ? !preview || !el('chatgptApproval').checked : false; }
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
    if (el('chatgptAccount').value) {
      try { await call('select', {profile_id: el('chatgptAccount').value}); } catch (error) { showError(error); }
    }
    el('chatgptModel').replaceChildren();
  });
  action('chatgptModels', async () => {
    invalidate();
    const models = await call('models', {}), pages = await call('pages');
    el('chatgptModel').replaceChildren(...models.models.map(m => new Option(m.display_name, m.slug)));
    el('chatgptPage').replaceChildren(...pages.pages.map(p => new Option(p.label, p.id)));
  });
  for (const id of ['chatgptModel', 'chatgptPage']) el(id).addEventListener('change', invalidate);
  action('chatgptPreview', async () => {
    invalidate();
    preview = await call('preview', {model: el('chatgptModel').value, page_id: el('chatgptPage').value});
    el('chatgptPreviewText').textContent = `${el('chatgptPage').selectedOptions[0]?.textContent}\n${preview.provider} · ${preview.model} · ${preview.bytes} bytes\n${preview.notice}\nLocal OCR: ${preview.local_ocr_available ? 'available for comparison' : 'unavailable; all results need manual verification'}\n${preview.cached ? 'Matching result cached locally; no new upload needed.' : 'Approval expires in five minutes.'}`;
  });
  el('chatgptApproval').addEventListener('change', () => {
    el('chatgptReview').disabled = !preview || !el('chatgptApproval').checked;
  });
  action('chatgptReview', async () => {
    if (!preview || !el('chatgptApproval').checked) return;
    const selected = preview;
    invalidate();
    const result = await call('review', {approval_token: selected.approval_token, page_id: selected.page_id, approved: true});
    el('chatgptReviewResult').textContent = JSON.stringify(result, null, 2);
  });
})();
