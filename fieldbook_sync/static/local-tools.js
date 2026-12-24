/* Local-only tools. Search reads the currently loaded result snapshot.
   Setup never receives a field-book page or invokes a cloud provider. */
window.fieldTools = (() => {
  'use strict';
  const needs = {
    checks: /^(?:(?:possible )?(?:field[- ]?note )?(?:checks|errors|conflicts|mistakes|corrections|suggestions))$/,
    dips: /^(?:missing (?:dip|depth)(?: measurements?)?s?|(?:without|with no) (?:dips?|depths?))$/,
    reciprocal: /^(?:(?:missing|without|with no) (?:a )?(?:matching )?(?:reciprocal|return)(?: (?:links?|pipes?|connections?))?|one[- ]way (?:links?|pipes?|connections?))$/,
    links: /^(?:unresolved (?:pipes?|destinations?|connections?)|(?:missing|without) (?:a )?(?:pipe )?destinations?)$/,
    photos: /^(?:(?:missing|without) (?:page evidence|evidence|pages?|photos?))$/,
    issues: /^(?:exceptions(?: only)?|qc (?:issues?|flags?)|flagged (?:points|structures)|needs? review)$/,
    todo: /^(?:unreviewed|awaiting (?:review|acceptance)|not yet (?:accepted|reviewed))$/
  };
  function parseQuestion(text) {
    let q = String(text).trim().replace(/[?.!]+$/, '').trim().replace(/\s+/g,' ');
    if (q.length > 160) return null;
    q = q.replace(/^(?:please )?(?:find|show(?: me)?|list|which|how many) (?:all (?:the )?|the )?/i,'');
    const id = q.match(/^(?:point(?: ?id)?|structure|pt)(?:\s+#?|#)([a-z0-9_.-]+)$/i);
    if (id && !/^(?:without|missing|unreviewed|needs)$/i.test(id[1])) return {point:id[1]};
    if (/^\d+$/.test(q)) return {point:q};
    const group = q.match(/^(manholes?|structures?|pipes?|points?|records?) (?:that |which )?(?:(?:are |have |have a |with )(?=missing|unresolved|qc |no |not |unreviewed))?/i);
    if (group) q = q.slice(group[0].length);
    q = q.toLowerCase().replace(/^no /,'without ').replace(/^don't have /,'without ');
    const key = Object.keys(needs).find(k => needs[k].test(q));
    return key ? {focus:key,manholes:/^manhole/i.test(group?.[1] || '')} : null;
  }

  function reciprocalIssues(rows) {
    // Endpoint-level check only. Matching reverse IDs cannot establish whether
    // parallel pipes, elevations or surveyed geometry agree.
    const edges = new Map();
    for (const r of rows) {
      const id = String(r.point_id);
      const dest = new Set((r.pipes || []).map(p => p.connected_point_id)
        .filter(v => v != null && String(v).trim()).map(String));
      if (edges.has(id)) edges.set(id,null);
      else edges.set(id,dest);
    }
    const issues = new Set();
    for (const [id,to] of edges) {
      if (to === null || [...to].some(other => other === id || !edges.get(other)?.has(id))) issues.add(id);
    }
    return issues;
  }

  function matchQuery(rows,focus) {
    const checks = focus === 'checks' ? globalThis.noteChecks.scan(rows).flagged : null;
    const reciprocal = focus === 'reciprocal' ? reciprocalIssues(rows) : null;
    const mh = $('#onlyManholes').checked;
    const id = $('#exactPoint').value.trim();
    return r => (!checks || checks.has(r)) && (!id || String(r.point_id) === id) &&
      (!mh || /\b(?:[a-z]{0,5}mh|mh[a-z]{1,4}|man[ -]?hole)s?\b/i.test([r.code,r.category].join(' '))) &&
      (!reciprocal || reciprocal.has(String(r.point_id)));
  }

  function ask(value) {
    const answer = $('#surveyAnswer');
    const query = parseQuestion(value);
    if (!query) {
      answer.textContent = 'Try “field-note checks”, “point 3394”, “manholes missing dips”, “missing reciprocal connections” or “QC flags”. No filters changed.';
      return;
    }
    if (!resultsLoaded || (state?.project_revision != null && resultsRevision !== state.project_revision)) {
      answer.textContent = 'Refresh results before searching this project.';
      return;
    }
    $('#exactPoint').value = query.point || '';
    $('#onlyManholes').checked = !!query.manholes;
    $('#resultSearch').value = $('#reviewFilter').value = $('#statusFilter').value = '';
    $('#qcOnly').checked = false;
    $('#focusFilter').value = query.focus || '';
    renderResults();
    const n = resultVirtual.rows.length;
    const label = query.point ? 'Exact point ID ' + query.point :
      $('#focusFilter').selectedOptions[0].textContent + (query.manholes ? ' · manhole codes and categories' : '');
    answer.textContent = label + ' · ' + n + ' of ' + results.length + ' structures.' +
      (query.focus === 'checks' ? ' Open a structure to compare the flagged fields with the original notes.' : '') +
      (query.focus === 'reciprocal' ? ' Compares destination IDs in both directions. Check unresolved destinations separately.' : '') +
      (query.manholes ? ' Matches MH-style codes and manhole labels only.' : '');
  }

  const settingsFields = [
    'provider','ollama_base_url','ollama_model','ollama_profile','ollama_batch_pages',
    'gemini_model','openai_model','anthropic_model','gemini_batch_pages','confidence_threshold',
    'status_rule','elevation_is_rim','network_max_distance','network_bearing_tolerance',
    'performance_mode','ocr_mode','spotting_model_dir','rod_bust_enabled','rod_bust_search_radius',
    'rod_bust_max_slope_percent','rod_bust_increment_tolerance','rod_bust_min_neighbors'
  ];
  function configuration(snapshot,provider) {
    if (!['auto','manual','paddle'].includes(provider)) throw new Error('Choose a local processing mode.');
    if (!settingsFields.every(k => snapshot[k] != null)) throw new Error('Settings incomplete. Open Processing settings before making changes.');
    const payload = Object.fromEntries(settingsFields.map(k => [k,snapshot[k]]));
    payload.provider = provider;
    if (provider === 'auto') {
      payload.ollama_profile = 'auto';
      payload.performance_mode = 'auto';
    }
    return payload;
  }
  function recommendation(ai,paddle,hardware) {
    const engine = ai?.automatic_plan?.effective_provider;
    const verified = !!(paddle?.verified && paddle.installed && paddle.bridge_ready);
    const windows = !!ai?.windows_ocr?.ready;
    const vision = (ai?.ollama?.models || []).some(m => /^qwen(?:3-vl|2\.5vl):/i.test(m) && !/cloud/i.test(m));
    const compatible = {
      windows_ocr: windows, microsoft_auto: windows && ai?.foundry_local?.ready,
      windows_ocr_ollama: windows && vision, hybrid: verified && vision, paddle: verified, ollama: vision
    };
    const provider = Object.hasOwn(compatible,engine) && compatible[engine] && ai.no_cloud_fallback === true ?
      'auto' : verified ? 'paddle' : 'manual';
    const small = hardware.nvidia_vram_gb > 0 && hardware.nvidia_vram_gb < 6;
    const description = provider === 'manual' ? 'Review pages manually until a reader is ready.' :
      provider === 'paddle' ? 'Use verified PaddleOCR for point IDs and check measurements manually.' :
      'Automatic uses available local engines. Performance and model selection will both switch to Auto.';
    return {verified,provider,small,description};
  }

  async function setup() {
    if (state?.job?.running || state?.import_job?.running) return toast('Finish the current job before checking setup.','warn');
    openModal('Set up local processing',`
      <div class="setup-flow">
        <p>No field notes are sent. Checks use the installed programs on this computer. Downloads and setting changes require your action.</p>
        <div id="setupSummary" role="status">Checking this computer…</div>
        <div id="deviceSummary"></div>
        <div id="setupOptions" class="guide-row"></div>
        <p role="alert" id="setupError"></p>
        <div class="guide-row"><button class="btn secondary" id="repeatCheck" disabled>Check again</button>
        <button class="btn subtle" id="keepSettings">Keep current settings</button></div>
      </div>`,'LOCAL SETUP');
    const summary = $('#setupSummary'), options = $('#setupOptions'), notice = $('#setupError');
    $('#keepSettings').onclick = closeModal;
    $('#repeatCheck').onclick = setup;
    const [system,reader] = await Promise.allSettled([
      api('/api/ai/status?refresh=true',{timeoutMs:30000}),
      api('/api/paddle/status?verify=true&refresh=true',{timeoutMs:60000})
    ]);
    if (!summary.isConnected) return;
    const ai = system.value || {}, paddle = reader.value || {};
    const hw = state?.performance?.hardware || {};
    const rec = recommendation(ai,paddle,hw);
    const lines = [
      ['Computer', hw.nvidia_gpu_name ? hw.nvidia_gpu_name + ' · ' + (hw.nvidia_vram_gb || '?') + ' GB VRAM' : 'No dedicated NVIDIA memory reported'],
      ['Windows OCR',ai.windows_ocr?.ready ? 'Ready' : ai.windows_ocr?.needs_download ? 'Download available' : 'Unavailable'],
      ['PaddleOCR',rec.verified ? 'Verified · ' + (paddle.device || 'local') : paddle.message || 'Could not verify installation'],
      ['Ollama',ai.ollama?.ready ? (ai.ollama.models || []).length + ' installed models' : 'No local models detected'],
      ['Current mode',state?.settings?.provider || 'Unknown'],
      ['Suggested mode',rec.provider + ' · ' + rec.description]
    ];
    summary.innerHTML = lines.map(([k,v]) => `<div class="device-line"><strong>${esc(k)}</strong><span>${esc(v)}</span></div>`).join('');
    $('#deviceSummary').textContent = rec.small ?
      'Under 6 GB VRAM · Auto prefers the installed 2B Qwen3-VL model when available. One vision worker runs at a time. No model will be downloaded automatically.' : '';
    notice.textContent = [system,reader].filter(r => r.status === 'rejected').map(r => r.reason.message).join(' ');
    $('#repeatCheck').disabled = false;
    function action(label,kind,fn) {
      const button = document.createElement('button');
      button.className = 'btn ' + kind;
      button.textContent = label;
      button.onclick = fn;
      options.append(button);
      return button;
    }
    const original = state?.settings || {};
    const projectId = state?.project_context?.project_id;
    async function apply(provider) {
      if (!confirm('Apply ' + provider + ' processing to this project and update the shared AI preference?' +
        (provider === 'auto' ? ' This also sets local model and performance profiles to Auto.' : ''))) return;
      const panel = summary.closest('.setup-flow');
      panel.inert = true;
      notice.textContent = 'Checking saved preferences…';
      try {
        const latest = await api('/api/state');
        if (!summary.isConnected) return;
        if (latest.job?.running || latest.import_job?.running || latest.project_context?.project_id !== projectId ||
            settingsFields.some(k => latest.settings?.[k] !== original[k])) {
          throw new Error('The project or settings changed. Check again before applying.');
        }
        const body = JSON.stringify(configuration(latest.settings,provider));
        notice.textContent = 'Saving local settings…';
        await api('/api/settings',{method:'POST',headers:{'Content-Type':'application/json'},body,timeoutMs:120000});
        if (summary.isConnected) closeModal();
        toast('Processing mode saved · ' + provider);
        await loadState();
      } catch (e) {
        if (summary.isConnected) notice.textContent = e.message;
        else toast(e.message,'error');
      } finally { panel.inert = false; }
    }
    if (system.status === 'fulfilled' && reader.status === 'fulfilled') {
      action('Apply ' + rec.provider,'primary',() => apply(rec.provider));
    }
    if (rec.provider !== 'manual' || reader.status === 'rejected' || system.status === 'rejected')
      action('Use manual review','secondary',() => apply('manual'));
    if (reader.status === 'fulfilled' && !rec.verified && paddle.bridge_ready && !paddle.environment_installed) {
      action('Install PaddleOCR…','secondary',async () => {
        if (!confirm('Open the bundled Windows installer? It may download OCR software to this computer.')) return;
        closeModal();
        await installPaddle();
      });
    }
    action('Processing settings','subtle',() => { closeModal(); switchTab('engine'); });
  }

  function bind() {
    $('#setupLocal').onclick = setup;
    $('#surveyAsk').onsubmit = event => {event.preventDefault();ask($('#surveyQuestion').value);};
    $$('#surveyAsk [data-question]').forEach(b => b.onclick = () => {
      $('#surveyQuestion').value = b.dataset.question;
      ask(b.dataset.question);
    });
    for (const id of ['focusFilter','resultSearch','reviewFilter','statusFilter','qcOnly','onlyManholes','exactPoint']) {
      $('#' + id).addEventListener('input',() => {
        $('#surveyAnswer').textContent = '';
        if (['onlyManholes','exactPoint'].includes(id)) renderResults();
      });
    }
  }
  return {bind,parseQuestion,reciprocalIssues,matchQuery,configuration,recommendation};
})();
