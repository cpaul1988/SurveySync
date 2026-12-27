/* Project-local guidance. No new transport, inference, or approval path. */
window.fieldGuide = (() => {
  'use strict';
  let starting = false, importing = false, saving = false, baseline = '';
  const prefs = {
    read(key) { try { return localStorage.getItem(key); } catch { return null; } },
    write(key, value) { try { localStorage.setItem(key,value); } catch { /* Optional. */ } }
  };
  const positionKey = () => {
    const id = state?.project_context?.project_id;
    return id && id !== '__none__' ? 'fbs-place:' + id : null;
  };
  const unfinished = r => !['ACCEPTED','REJECTED'].includes(r.review_state);
  const flagged = r => r.qa_needs_review || r.qc_flags?.length ||
    ['REVIEW','NOT_FOUND'].includes(r.status) || r.dip_status === 'REVIEW' ||
    r.pipes?.some(p => p.qc_flags?.length);
  const matches = (r,focus = $('#focusFilter').value) => {
    switch (focus) {
      case 'issues': return !!flagged(r);
      case 'todo': return unfinished(r);
      case 'dips': return !r.pipes?.length || r.pipes.some(p => p.dip == null || p.dip === '');
      case 'links': return !!r.pipes?.some(p => !p.connected_point_id);
      case 'photos': return !r.evidence_records?.some(ev => ev.page_id);
      default: return true;
    }
  };
  const error = message => { $('#guideError').textContent = message || ''; };
  function reveal(selector) {
    const node = $(selector);
    node.scrollIntoView({block:'center'});
    node.focus({preventScroll:true});
  }
  function render() {
    if (!state) return;
    const job = state.job || {};
    const busy = job.running || starting || importing || state.import_job?.running;
    const profile = !!state.selected_profile;
    const survey = state.survey_count > 0, pages = state.page_count > 0;
    const hasResults = state.result_count != null ? state.result_count > 0 :
      Object.values(state.status_counts || {}).some(n => n > 0);
    const done = state.review_counts && (state.review_counts.ACCEPTED || 0) +
      (state.review_counts.REJECTED || 0) === state.result_count;
    const pendingSurvey = $('#surveyFiles').files.length > 0;
    const pendingPages = $('#fieldbookFiles').files.length > 0;
    const next = !profile ? 0 : !survey || pendingSurvey ? 1 : !pages || pendingPages ? 2 :
      !hasResults || busy || job.error ? 3 : done ? 5 : 4;
    const labels = ['Profile','Survey points','Field book','Analyze','Review','Export'];
    const steps = $('#guideSteps');
    if (steps.dataset.step !== String(next)) {
      steps.dataset.step = next;
      steps.innerHTML = labels.map((name,i) =>
        `<li ${i === next ? 'aria-current="step"' : ''}><span>${i < next ? '✓' : i+1}</span>${name}</li>`).join('');
    }
    const action = $('#nextAction');
    const inputs = [null,'survey','fieldbook'];
    const kind = inputs[next], input = kind && $('#' + kind + 'Files');
    const staged = input?.files.length;
    const ready = profile && survey && pages && !busy && !pendingSurvey && !pendingPages;
    const description = [
      ['Choose a client profile','The profile identifies structure codes in your survey.','Choose profile',() => reveal('#profileSelect')],
      ['Add survey points','Choose a point file or drag it into Survey data.'],
      ['Add your field book','Choose a PDF or photos of your handwritten notes.'],
      ['Ready to analyze',state.survey_count + ' targets · ' + state.page_count + ' pages. Check your inputs below.','Analyze field book',startAnalysis],
      ['Review the results',(state.qa_review_count || 0) + ' flagged for QA · Check the source pages before exporting.','Review structures',() => switchTab('review')],
      ['Check before export','All structures have a review decision. Check remaining flags and unmatched notes.',
        'Check full project',() => {switchTab('review'); preflight();}]
    ][next];
    if (kind) {
      description[2] = staged ? 'Import selected files (' + staged + ')' : 'Choose files';
      description[3] = () => staged ? $('#import' + (next === 1 ? 'Survey' : 'Fieldbook') + 'Btn').click() : input.click();
    }
    if (busy) {
      description[0] = starting ? 'Starting analysis…' : job.running ?
        (job.paused ? 'Analysis paused' : 'Analyzing field book…') : 'Importing files…';
      description[1] = job.running ? (job.message || 'See progress below.') : 'Please wait for this step to finish.';
      description[2] = job.running ? 'View progress' : 'Working…';
      description[3] = () => reveal('#analysisStep');
    } else if (job.error && next === 3) {
      description[0] = 'Analysis stopped';
      description[1] = job.error;
      description[2] = 'Try again';
    }
    $('#nextTitle').textContent = description[0];
    $('#nextHint').textContent = description[1];
    action.textContent = description[2];
    action.disabled = !!busy && !job.running;
    action.onclick = description[3];
    $('#goResume').hidden = !!busy || !state.reliability?.resumable_job;
    $('#folderPick').disabled = !!busy;
    $('#clearStaged').hidden = !!busy || !(pendingSurvey || pendingPages);
    $('#surveyFiles').disabled = $('#fieldbookFiles').disabled = !!busy;
    $('#analyzeHeroBtn').disabled = $('#analyzeBtn').disabled = !ready;
    $('#importSurveyBtn').disabled = $('#importFieldbookBtn').disabled = !!busy;
    $('#profileSelect').disabled = !!busy;
    updateResume(positionKey() && prefs.read(positionKey()),next);
  }
  function updateResume(id,next) {
    const resume = $('#continueReview');
    resume.hidden = !id || next < 4;
    if (!resume.hidden) {
      resume.textContent = 'Continue · ' + id;
      resume.onclick = async () => {
        resume.disabled = true;
        try {
          await refreshResults();
          switchTab('review');
          if (results.some(r => r.point_id === id)) await openResultReview(id);
          else toast('That point is no longer in this project. Select a result.');
        } catch (e) { error(e.message); } finally { resume.disabled = false; }
      };
    }
  }
  function begin() {
    if (starting || importing || state?.job?.running || state?.import_job?.running) return false;
    if ($('#surveyFiles').files.length || $('#fieldbookFiles').files.length) {
      error('Import or clear the selected files before analyzing.');
      return false;
    }
    if (state?.result_count && !confirm('Running analysis again will replace the current review results. Continue?')) return false;
    starting = true;
    error('');
    render();
    return true;
  }
  function finish() { starting = false; render(); }
  function importBusy(value) { importing = value; if (value) error(''); render(); }
  function counts(rows) {
    const checkCount = $('#checkCount');
    const busy = !!(state?.job?.running || state?.import_job?.running);
    checkCount.textContent = busy ? '' : '· ' + globalThis.noteChecks.scan(results).flagged.size;
    checkCount.parentElement.disabled = busy;
    const todo = rows.filter(unfinished).length;
    $('#remainingCount').textContent = todo + ' awaiting review · ' + rows.length + ' shown';
    $('#reviewFirst').disabled = !todo || !!state?.job?.running;
  }
  function clearFilters(focus = '') {
    for (const id of ['resultSearch','reviewFilter','statusFilter']) $('#' + id).value = '';
    $('#exactPoint').value = $('#surveyQuestion').value = $('#surveyAnswer').textContent = '';
    $('#onlyManholes').checked = $('#qcOnly').checked = false;
    $('#focusFilter').value = focus;
    renderResults();
  }
  async function preflight() {
    const button = $('#checkPackage');
    if (button.disabled) return;
    button.disabled = true;
    button.textContent = 'Checking…';
    try {
      await loadState();
      await refreshResults();
      const pending = results.filter(unfinished).length;
      const issues = results.filter(flagged).length;
      const checks = globalThis.noteChecks.scan(results).flagged.size;
      const blocked = !results.length || state.job?.running || state.import_job?.running || importing || starting;
      if (!$('#tab-review.active') || !$('#modal.hidden')) return;
      const formats = [
        ['/api/export','QA/GIS package'],['/api/export/dxf','CAD drawing (DXF)'],
        ['/api/export/geojson','GeoJSON'],['/api/export/kml','Google Earth (KML)']
      ];
      openModal('Check before export', `
        <h2>${results.length} structures in the full project</h2>
        <p>Export uses the full project. Screen filters only change the review list.</p>
        <p>${pending} awaiting review · ${issues} with flags · ${unmatched.length} unmatched observations</p>
        <p>${blocked ? 'Finish imports and analysis before exporting.' : 'Check flags, coordinate settings and units before delivery.'}</p>
        <div class="guide-row">
          <button class="btn secondary" id="seeChecks">Field-note checks · ${checks}</button>
          <button class="btn secondary" id="seeFlags">View exceptions</button>
          <button class="btn secondary" id="seePending">Awaiting review</button>
        </div>
        <p>${state.survey_issue_count || 0} survey import issues · ${state.rod_height_bust_count || 0} possible rod-height errors</p>
        ${blocked ? '' : `<div class="guide-row">
          <label>Export format<select id="deliveryFormat" class="control">${formats.map(([url,name]) =>
            `<option value="${url}">${name}</option>`).join('')}</select></label>
          <a id="deliverNow" class="btn primary" href="/api/export">Export full project</a>
        </div><p class="hint">Confirm your coordinate system and units. KML requires geographic coordinates for map placement.</p>`}`, 'DELIVERY');
      if (!blocked) {
        const format = $('#deliveryFormat');
        const key = state.project_context?.project_id && 'fbs-export:' + state.project_context.project_id;
        const last = key && prefs.read(key);
        if (formats.some(([url]) => url === last)) format.value = last;
        const link = $('#deliverNow');
        format.onchange = () => { link.href = format.value; };
        format.onchange();
        link.onclick = () => { if (key) prefs.write(key,format.value); };
      }
      $('#seeChecks').onclick = () => { closeModal(); clearFilters('checks'); };
      $('#seeFlags').onclick = () => { closeModal(); clearFilters('issues'); };
      $('#seePending').onclick = () => { closeModal(); clearFilters('todo'); };
    } catch (e) { toast(e.message,'error'); }
    finally { button.disabled = false; button.textContent = 'Check before export'; }
  }
  function tour() {
    let index = 0;
    const steps = [
      ['Choose the right files','Pick the client profile that matches your survey codes. Choose a job folder to sort possible point files and field notes. Confirm each file before importing.'],
      ['Read the field book','Import the points and pages, then select Analyze field book. Use Check local OCR to check the reader on this PC. ChatGPT review is optional and requires approval for each upload.'],
      ['Check a sample structure','Example only · Point 3394 has a 4.75 ft dip and a 12-inch PVC pipe to point 3389. Which entry belongs in Written destination PointID?'],
      ['Review and deliver','Use Exceptions only to check questionable results. Accept & next saves and accepts one record. Check before export counts issues across the full project.']
    ];
    function show() {
      const [title,copy] = steps[index];
      openModal(title,`<p>${copy}</p><div class="guide-row">
        ${index ? '<button class="btn secondary" id="tourBack">Back</button>' : ''}
        ${index === 2 ? '<button class="btn secondary" id="tourWrong">130°</button>' : ''}
        <button class="btn primary" id="tourNext">${['Next','Try an example','3389','Done'][index]}</button>
        </div><p id="tourHint" role="status"></p>`,'QUICK TOUR · ' + (index+1) + ' / 4');
      if (index) $('#tourBack').onclick = () => { index--; show(); };
      if (index === 2) $('#tourWrong').onclick = () => {
        $('#tourHint').textContent = '130° is an angle. Keep it separate from the point number.';
      };
      $('#tourNext').onclick = () => ++index < steps.length ? show() : closeModal();
    }
    show();
  }

  // File names alone cannot establish ownership. Stage only explicitly chosen candidates.
  const paths = new WeakMap();
  function chooseFiles(files) {
    const all = [...files], choices = [];
    for (const f of all) {
      const ext = fileExt(f.name);
      if (SURVEY_EXTS.has(ext) || FIELD_EXTS.has(ext)) choices.push({file:f,kind:SURVEY_EXTS.has(ext) ? 'survey' : 'fieldbook'});
    }
    if (!choices.length) return error('No supported survey files or field-book pages found. Choose a different folder.');
    // Organize suggestions by relative folder and conservative filename prefixes.
    // This only changes the picker. Never move the crew's source files.
    for (const item of choices) {
      const file = item.file;
      const path = (file.webkitRelativePath || paths.get(file) || file.name).replace(/^\//,'');
      const folder = path.slice(0,path.lastIndexOf('/')+1);
      const prefix = file.name.match(/^((?:[A-Za-z]{1,5}[-_ ]?)?\d{4,})(?=[-_. ])/);
      item.path = path;
      item.group = [folder || 'Selected folder',prefix ? prefix[1] : 'Unassigned'].join(' · ');
    }
    choices.sort((a,b) => a.group.localeCompare(b.group,undefined,{numeric:true}) ||
      b.kind.localeCompare(a.kind) || a.path.localeCompare(b.path,undefined,{numeric:true}));
    const groups = [...new Set(choices.map(item => item.group))];
    openModal('Choose project files',`
      <p>Check the files for this job. Staging replaces the current file selections. Imported data stays unchanged.</p>
      <p>${choices.length} candidates · ${all.length - choices.length} other files ignored</p>
      <div class="guide-row">
        <select id="jobGroup" class="control" aria-label="Folder and job prefix">
          <option value="">All folders and job numbers</option>
          ${groups.map((g,i) => `<option value="${i}">${esc(g)}</option>`).join('')}
        </select>
        <input type="search" id="findFile" class="control" placeholder="Filter by filename" aria-label="Filter by filename">
        <button type="button" class="btn subtle" id="clearFiles">Clear checks</button>
      </div>
      <p class="hint">Groups are suggestions from folders and filename prefixes. Verify each source before importing.</p>
      <div class="job-files">${choices.map(({path,kind},i) =>
        `<label class="check"><input type="checkbox" value="${i}"><b>${kind === 'survey' ? 'Points' : 'Pages'}</b> ${esc(path)}</label>`).join('')}</div>
      <p id="fileCount" role="status"></p>
      <p role="alert" id="choiceProblem"></p><button class="btn primary" id="stageJob">Stage selected files</button>`,'JOB FOLDER');
    const boxes = $$('.job-files input');
    function updateChoices() {
      const query = $('#findFile').value.trim().toLowerCase();
      const group = groups[$('#jobGroup').value];
      let shown = 0, hidden = 0, survey = 0, notes = 0;
      boxes.forEach((box,i) => {
        const item = choices[i];
        const visible = (!group || group === item.group) && item.path.toLowerCase().includes(query);
        box.closest('label').hidden = !visible;
        if (visible) shown++;
        if (box.checked) {
          if (!visible) hidden++;
          if (item.kind === 'survey') survey++; else notes++;
        }
      });
      $('#fileCount').textContent = shown + ' shown · Selected ' + survey + ' survey files and ' + notes + ' field books' +
        (hidden ? ' · ' + hidden + ' checked files hidden. Clear filters to verify them before staging.' : '');
      $('#stageJob').disabled = !!hidden || !(survey+notes);
      $('#choiceProblem').textContent = '';
    }
    $('#jobGroup').onchange = $('#findFile').oninput = $('.job-files').onchange = updateChoices;
    $('#clearFiles').onclick = () => { boxes.forEach(b => b.checked = false); updateChoices(); };
    updateChoices();
    $('#stageJob').onclick = () => {
      const selected = $$('.job-files input:checked').map(e => choices[Number(e.value)]);
      const names = selected.map(c => c.file.name.toLowerCase());
      if (!selected.length || new Set(names).size !== names.length) {
        $('#choiceProblem').textContent = selected.length ? 'Choose one file per filename to avoid ambiguous sources.' : 'Select at least one file.';
        return;
      }
      if (new Set(selected.map(item => item.group)).size > 1 &&
          !confirm('The selected files come from different folders or job groups. Stage them together for this project?')) return;
      for (const kind of ['survey','fieldbook']) {
        const dt = new DataTransfer();
        for (const item of selected) if (item.kind === kind) dt.items.add(item.file);
        const input = $('#' + kind + 'Files');
        input.files = dt.files;
        input.dispatchEvent(new Event('change'));
      }
      closeModal();
      error('');
      toast('Files selected. Check the inputs and click Import.');
      render();
    };
  }
  async function readDrop(entries) {
    const files = [];
    async function visit(entry) {
      if (entry.isFile) {
        const file = await new Promise((ok,fail) => entry.file(ok,fail));
        paths.set(file,entry.fullPath);
        files.push(file);
      }
      else if (entry.isDirectory) {
        const reader = entry.createReader();
        while (true) {
          const block = await new Promise((ok,fail) => reader.readEntries(ok,fail));
          if (!block.length) break;
          for (const child of block) await visit(child);
        }
      }
    }
    for (const entry of entries) await visit(entry);
    return files;
  }
  function setupDashboard() {
    const advanced = $('#advancedView');
    const apply = () => document.body.classList.toggle('guided-mode',!advanced.checked);
    advanced.checked = prefs.read('fbs-advanced') === '1';
    advanced.onchange = () => { apply(); prefs.write('fbs-advanced', advanced.checked ? '1' : '0'); };
    apply();
    $('#walkthrough').onclick = tour;
    $('#goSettings').onclick = () => switchTab('engine');
    $('#goChat').onclick = () => { switchTab('engine'); reveal('#chatgptRefresh'); };
    $('#goPaddle').onclick = () => { switchTab('engine'); reveal('#testPaddleBtn'); $('#testPaddleBtn').click(); };
    $('#goResume').onclick = () => $('#resumeJobBtn').click();
    $('#focusFilter').onchange = renderResults;
    $('#resetFilters').onclick = () => clearFilters();
    $('#reviewFirst').onclick = () => {
      const r = filteredResults().find(unfinished);
      if (r && !state?.job?.running) openResultReview(r.point_id);
    };
    $('#checkPackage').onclick = preflight;
    $('#clearStaged').onclick = () => {
      for (const input of [$('#surveyFiles'),$('#fieldbookFiles')]) {
        input.value = '';
        input.dispatchEvent(new Event('change'));
      }
      error('');
    };
    $('#folderPick').onclick = () => $('#jobFolder').click();
    $('#jobFolder').onchange = e => {
      if (e.target.files.length) chooseFiles(e.target.files);
      e.target.value = '';
    };
    document.addEventListener('drop',async e => {
      if (!$('#tab-dashboard.active') || !e.dataTransfer?.items) return;
      const entries = [...e.dataTransfer.items].map(i => i.webkitGetAsEntry?.()).filter(Boolean);
      if (!entries.some(i => i.isDirectory)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      setDropOverlay(false);
      globalDragDepth = 0;
      if ($('#folderPick').disabled || !$('#modal.hidden')) return toast('Finish the current task before adding a folder.');
      const button = $('#folderPick');
      button.textContent = 'Reading folder…';
      try {
        const files = await readDrop(entries);
        if ($('#tab-dashboard.active') && $('#modal.hidden') && !button.disabled) chooseFiles(files);
      } catch { error('Unable to read that folder. Choose individual files instead.'); }
      finally { button.textContent = 'Choose job folder'; }
    },true);
    for (const id of ['surveyFiles','fieldbookFiles']) $('#' + id).addEventListener('change',render);
  }

  function saved() { baseline = JSON.stringify(captureReviewDraft()); }
  function isDirty() { return !!baseline && baseline !== JSON.stringify(captureReviewDraft()); }
  function canLeave() {
    if (!currentReviewPoint || !$('#modal.review-modal:not(.hidden) #editPointId')) return true;
    if (saving) return false;
    return !isDirty() ||
      confirm('Discard the unsaved changes to this structure?');
  }
  function lock() {
    if (saving || state?.job?.running || !$('#modal.review-modal:not(.hidden) #editPointId')) return false;
    saving = true;
    const layout = $('.review-layout');
    layout.inert = true;
    layout.setAttribute('aria-busy','true');
    $('#modalEyebrow').textContent = 'SAVING…';
    return true;
  }
  function unlock() {
    saving = false;
    const layout = $('.review-layout');
    if (layout) {
      layout.inert = false;
      layout.removeAttribute('aria-busy');
      $('#modalEyebrow').textContent = 'STRUCTURE REVIEW';
    }
  }
  async function advance(order, oldId, savedId) {
    const pos = order.indexOf(oldId);
    const eligible = new Set(filteredResults().filter(unfinished).map(r => r.point_id));
    const next = [...order.slice(pos+1), ...order.slice(0,Math.max(pos,0))]
      .find(id => id !== savedId && eligible.has(id));
    if (next != null) return openResultReview(next);
    unlock();
    closeModal();
    toast('Accepted. No remaining points in this review list. Clear filters to see all structures.');
  }

  function zoomTools(ev) {
    const image = $('#reviewImage');
    if (!image) return;
    const frame = image.closest('.image-frame'), stage = image.closest('.image-stage');
    const tools = document.createElement('div');
    tools.className = 'guide-row image-tools';
    tools.innerHTML = '<button class="btn subtle" data-zoom="out" aria-label="Zoom out">−</button>' +
      '<button class="btn subtle" data-zoom="fit">Fit width</button>' +
      '<button class="btn subtle" data-zoom="in" aria-label="Zoom in">+</button>' +
      '<button class="btn secondary" data-zoom="point">Find point</button><output></output>';
    frame.before(tools);
    const box = ev.bbox;
    const valid = Array.isArray(box) && box.length === 4 &&
      box.every(n => Number.isFinite(n) && n >= 0 && n <= 1000) && box[2] > box[0] && box[3] > box[1];
    $('[data-zoom="point"]',tools).disabled = !valid;
    let level = 1;
    function zoom(mode) {
      const x = (frame.scrollLeft + frame.clientWidth/2) / Math.max(1,stage.clientWidth);
      const y = (frame.scrollTop + frame.clientHeight/2) / Math.max(1,stage.clientHeight);
      level = mode === 'point' && valid ? Math.max(1,Math.min(4,540/(box[2]-box[0]))) :
        mode === 'in' ? Math.min(6,level*1.4) : mode === 'out' ? Math.max(1,level/1.4) : 1;
      stage.style.width = (level*100) + '%';
      $('output',tools).textContent = Math.round(level*100) + '%';
      frame.scrollLeft = (mode === 'point' && valid ? (box[0]+box[2])/2000 : x)*stage.clientWidth - frame.clientWidth/2;
      frame.scrollTop = mode === 'fit' ? 0 :
        (mode === 'point' && valid ? (box[1]+box[3])/2000 : y)*stage.clientHeight - frame.clientHeight/2;
    }
    tools.onclick = e => { if (e.target.dataset.zoom) zoom(e.target.dataset.zoom); };
    const ready = () => zoom(valid ? 'point' : 'fit');
    const selector = $('#relationshipPipeSelect');
    if (selector && ev.spatial_evidence?.status === 'complete') {
      selector.addEventListener('change', () => {
        const pipe = ev.pipes?.[Number(selector.value)];
        const ids = new Set(pipe?.association_text_ids || []);
        const region = ev.spatial_evidence.text_regions?.find(item => ids.has(item.id));
        const b = region?.bbox;
        if (!Array.isArray(b) || b.length !== 4 || !b.every(n => Number.isFinite(n) && n >= 0 && n <= 1000) ||
            b[0] >= b[2] || b[1] >= b[3]) return ready();
        $('.img-mode[data-mode="original"]').click();
        const toggle = $('#relationshipOverlayToggle');
        if (!toggle.checked) toggle.click();
        level = Math.min(5,Math.max(1,650/(b[2]-b[0])));
        stage.style.width = (level*100) + '%';
        $('output',tools).textContent = 'Linked text · ' + Math.round(level*100) + '%';
        frame.scrollLeft = (b[0]+b[2])/2000*stage.clientWidth - frame.clientWidth/2;
        frame.scrollTop = (b[1]+b[3])/2000*stage.clientHeight - frame.clientHeight/2;
      });
    }
    if (image.complete && image.naturalWidth) ready();
    else image.addEventListener('load',ready,{once:true});
    image.onerror = () => { $('output',tools).textContent = 'Page unavailable. Check the source file.'; };
    return region => {
      const original=$('.img-mode[data-mode="original"]');
      function locate() {
        if (!image.isConnected || !stage.classList.contains('original-mode')) return;
        stage.querySelector('.smart-ink')?.remove();
        if (!region) ready();
        else {
          const [x,y,right,bottom]=region.bbox;
          const marker=document.createElement('span');
          marker.className='smart-ink';
          marker.setAttribute('aria-hidden','true');
          Object.assign(marker.style,{left:x/10+'%',top:y/10+'%',width:(right-x)/10+'%',height:(bottom-y)/10+'%'});
          stage.append(marker);
          level=Math.min(6,Math.max(1,Math.min(720/(right-x), 720*frame.clientHeight/Math.max(1,stage.clientHeight/level)/(bottom-y))));
          stage.style.width=level*100+'%';
          frame.scrollLeft=(x+right)/2000*stage.clientWidth-frame.clientWidth/2;
          frame.scrollTop=(y+bottom)/2000*stage.clientHeight-frame.clientHeight/2;
          $('output',tools).textContent='Linked handwriting · '+Math.round(level*100)+'%';
        }
        frame.scrollIntoView({block:'nearest'});
      }
      if (!stage.classList.contains('original-mode')) original.click();
      if (image.complete && image.naturalWidth) locate();
      else image.addEventListener('load',locate,{once:true});
    };
  }
  function review(r,ev,preserve) {
    if (!preserve) saved();
    if (positionKey()) {
      // The dashboard stays mounted across module switches. Update both the
      // button and its click target even if the user just inspected a record.
      prefs.write(positionKey(),r.point_id);
      updateResume(r.point_id,Number($('#guideSteps').dataset.step));
    }
    const layout = $('.review-layout');
    const rail = document.createElement('aside');
    rail.className = 'point-rail';
    rail.innerHTML = '<strong>Review list</strong><input class="control" type="search" placeholder="Find a point" aria-label="Find a point in this list"><small></small><div class="point-options"></div>';
    layout.prepend(rail);
    const rows = filteredResults();
    function show(query) {
      const q = query.trim().toLowerCase();
      const list = q ? rows.filter(row => String(row.point_id).toLowerCase().includes(q)) : rows;
      const at = list.findIndex(row => row.point_id === r.point_id);
      const offset = Math.max(0,Math.min(at - 12,list.length - 40));
      $('small',rail).textContent = list.length > 40 ?
        (offset+1) + '–' + (offset+40) + ' of ' + list.length + ' · Search for more' : list.length + ' points';
      const options = $('.point-options',rail);
      options.innerHTML = list.slice(offset,offset+40).map(row =>
        `<button type="button" data-point="${esc(row.point_id)}" aria-current="${row.point_id === r.point_id}">
          <b>${esc(row.point_id)}</b><small>${esc(row.review_state || 'UNREVIEWED')}${flagged(row) ? ' · QA' : ''}</small></button>`).join('');
      const active = $('[aria-current="true"]',options);
      if (active) {
        options.scrollTop = active.offsetTop - options.clientHeight / 2;
        options.scrollLeft = active.offsetLeft - options.clientWidth / 2;
      }
    }
    $('input',rail).oninput = e => show(e.target.value);
    rail.onclick = e => {
      const id = e.target.closest('button')?.dataset.point;
      if (id && id !== r.point_id && canLeave()) openResultReview(id);
    };
    show('');
    const workspace = globalThis.reviewWorkspace?.mount(layout,r,rows,results,canLeave);
    const locate = zoomTools(ev);
    globalThis.noteChecks.mount(r,results,ev,locate && (region => { workspace?.showEvidence(); locate(region); }));
    workspace?.prepareReadings?.();
    $('#prevResultBtn').setAttribute('aria-label','Previous point');
    $('#nextResultBtn').setAttribute('aria-label','Next point');
    $('#acceptNext').disabled = !!state?.job?.running;
    $('#acceptNext').onclick = () => acceptCurrentReview(true);
    if (state?.job?.running) {
      $$('.review-form button:not(#prevResultBtn):not(#nextResultBtn),.review-form input,.review-form select,.review-form textarea')
        .forEach(el => el.disabled = true);
    }
  }

  return {clearFilters,setupDashboard,render,begin,finish,error,importBusy,matches,counts,review,canLeave,lock,unlock,saved,isDirty,advance,busy:()=>saving};
})();
