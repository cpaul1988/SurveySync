/* Local, explainable checks. Only explicit written references can corroborate
   another endpoint. Calculated connections and angles never become observations. */
(function(root) {
  'use strict';
  const clean = value => String(value ?? '').trim();
  const key = id => clean(id).toUpperCase();
  function destination(value) {
    const match = clean(value).match(/^(?:(?:to\b|point\b|pt\b|#)\s*[:=#-]?\s*)?([a-z0-9][a-z0-9_.-]*)$/i);
    return match ? key(match[1]) : '';
  }
  function references(pipes) {
    const refs = new Map();
    for (const p of pipes) {
      const id = destination(p.connected_point_raw);
      if (id) refs.set(id,refs.has(id) ? null : p);
    }
    return refs;
  }
  function build(rows) {
    const points = new Map(), padded = new Set();
    for (const row of rows) {
      const id = key(row.point_id);
      if (/^0\d+$/.test(id)) padded.add(id.replace(/^0+/,''));
      points.set(id,points.has(id) ? null : {row,refs:references(row.pipes || [])});
    }
    return {points,padded,rules:root.reviewLearning?.forRows(rows)};
  }
  const lookalikes = {B:'8',I:'1',L:'1',O:'0',S:'5',Z:'2'};
  function possibleId(id) {
    if (!/^(?=[0-9BILOSZ]{4,16}$)\d*[BILOSZ]\d*$/.test(id)) return '';
    return id.replace(/[BILOSZ]/,letter => lookalikes[letter]);
  }
  function inspect(row,index,original=row) {
    const {points,padded} = index;
    const src = key(row.point_id), pipes = row.pipes || [];
    const own = points.get(src), refs = references(pipes);
    const issues = [];
    const add = (i,field,reason,action,change=null) => issues.push({i,field,reason,action,change});
    if (!src || !own) add(-1,'#editPointId','Point ID is missing or ambiguous.','Check the survey import and assignment.');
    const hasDip = pipes.some(p => Number.isFinite(p.dip));
    if (hasDip && ['NO','NOT_FOUND','CNA','CNL'].includes(row.dip_status)) {
      add(-1,'#editDipStatus','A measured depth conflicts with dip status ' + row.dip_status.replace('_',' ') + '.',
        'Check the page or mark the dip for review.',{label:'Set dip to REVIEW',values:{'#editDipStatus':'REVIEW'}});
    } else if (!hasDip && row.dip_status === 'YES' && !pipes.length) {
      add(-1,'#addPipeBtn','Dip status is YES but there are no pipes.','Check for a depth or revise the dip status.');
    }
    pipes.forEach((p,i) => {
      const az = p.azimuth_deg, leader = p.leader_direction_deg;
      const raw = clean(p.connected_point_raw), id = destination(raw);
      const target = points.get(id);
      const learned = (field,value) => own && pipes.length === 1 &&
        root.reviewLearning?.match(index.rules,original,field,value);
      const material = learned('material',p.material);
      if (material?.status === 'ready') {
        add(i,'.p-mat','You previously corrected ' + material.original + ' to ' + material.replacement + '.',
          root.reviewLearning.explain(material),
          {label:'Use ' + material.replacement,values:{'.p-mat':material.replacement}});
      }
      if (p.dip == null && row.dip_status === 'YES') {
        add(i,'.p-dip','Dip is marked YES but the depth is blank.','Read the depth at this end of the pipe.');
      } else if (p.dip < 0 || p.dip > 80) {
        add(i,'.p-dip','Depth ' + p.dip + ' is outside the usual range.','Verify the sign, units and decimal point.');
      }
      if (p.diameter_in != null && (p.diameter_in <= 0 || p.diameter_in > 144)) {
        add(i,'.p-dia','Check the recorded diameter of ' + p.diameter_in + ' in.','Confirm the inch mark and units on the page.');
      }
      if (az != null && (az < 0 || az > 360)) {
        const number = String(az);
        const known = /^[1-9]\d{3,15}$/.test(number) && Number.isSafeInteger(az) && points.get(number);
        const movable = known && src && own && src !== number && !padded.has(number) &&
          (!raw || id === number) && (!refs.has(number) || refs.get(number) === p);
        add(i,'.p-az',known ? number + ' matches an imported point and is outside the azimuth range.' :
          number + ' is outside 0–360°.', 'Verify the written angle and destination on the page.',
          movable ? {label:raw ? 'Clear invalid angle' : 'Move ' + number + ' to destination',
            values:raw ? {'.p-az':''} : {'.p-az':'','.p-to':number}} : null);
      }
      if (leader != null && (leader < 0 || leader > 360)) {
        add(i,'.p-leader','Sketch direction is outside 0–360°.','Check the north arrow and leader.');
      } else if (Number.isFinite(az) && az >= 0 && az <= 360 && Number.isFinite(leader)) {
        const delta = Math.abs((az - leader + 540) % 360 - 180);
        if (delta > 35) add(i,'.p-az','Sketch and written directions differ by ' + delta.toFixed(1) + '°.',
          'Check the north arrow and confirm which pipe the angle belongs to.');
      }
      if (!raw) return;
      if (!id || !points.has(id)) {
        const rule = learned('destination',raw);
        const candidate = rule?.status === 'ready' ? id.replace(rule.original,rule.replacement) : '';
        const standard = possibleId(id);
        const disputed = rule?.status === 'conflict' || (standard && candidate && candidate !== standard);
        const guess = disputed ? '' : candidate || standard, match = points.get(guess);
        const corroborated = src && own && guess && src !== guess && match?.refs.get(src) &&
          refs.get(id) === p && !refs.has(guess) &&
          (candidate || pipes.filter(other => possibleId(destination(other.connected_point_raw)) === guess).length === 1);
        add(i,'.p-to',!id ? 'The destination is unclear.' : 'No imported point matches “' + raw + '”.',
          disputed ? 'Local corrections disagree. Check both pages manually.' :
          corroborated ? 'Point ' + guess + ' has a written return to ' + src + '. ' +
            (candidate ? root.reviewLearning.explain(rule) : 'Check both pages for a misread character.') :
          'Check the written ID and the imported point list.',
          corroborated ? {label:'Use point ' + guess,values:{'.p-to':guess}} : null);
        return;
      }
      if (id === src) return add(i,'.p-to','This pipe points back to its own structure.','Check the destination label.');
      if (!target || !own || !refs.get(id) || target.refs.get(src) === null) {
        add(i,'.p-to','Several records could describe this connection.','Compare each pipe with the original sketch.');
        return;
      }
      const reverse = target.refs.get(src);
      if (!reverse) {
        add(i,'.p-to','Point ' + id + ' has no written return to ' + src + '.','Check the opposite page. A connection may be recorded at only one end.');
        return;
      }
      if (p.diameter_in > 0 && reverse.diameter_in > 0 && p.diameter_in !== reverse.diameter_in) {
        add(i,'.p-dia','Diameter is ' + p.diameter_in + ' in here and ' + reverse.diameter_in + ' in at ' + id + '.',
          'Check both labels and look for a reducer.');
      }
      if (key(p.material) && key(reverse.material) && key(p.material) !== key(reverse.material)) {
        add(i,'.p-mat','Material is ' + p.material + ' here and ' + reverse.material + ' at ' + id + '.',
          'Verify abbreviations and any material transition.');
      }
    });
    return issues;
  }

  // refreshResults and refreshLiveViews replace the full results array.
  let previous, snapshot;
  function scan(rows) {
    if (rows === previous && snapshot.index.rules === root.reviewLearning?.forRows(rows)) return snapshot;
    const index = build(rows), flagged = new Set();
    for (const row of rows) {
      const unique=!!index.points.get(key(row.point_id));
      if (inspect(row,index).length || row.evidence_records?.some(ev =>
        root.smartReview?.inspect(row,row,ev,unique).length)) flagged.add(row);
    }
    snapshot = {index,flagged};
    previous = rows;
    return snapshot;
  }
  function mount(row,rows,ev,locate) {
    if (state?.job?.running || state?.import_job?.running) return;
    const {index} = scan(rows);
    const form = $('.review-form'), host = document.createElement('section');
    host.className = 'note-checks';
    host.setAttribute('aria-label','Field-note checks');
    $('.review-summary',form).after(host);
    let undo = null;
    const originalCard = $('.pipe-card',$('#pipeEditors'));
    const labelFor = {'.p-dip':'Depth','.p-dia':'Diameter','.p-az':'Azimuth','.p-to':'Destination',
      '.p-mat':'Material','.p-leader':'Leader','#editDipStatus':'Dip status','#editPointId':'Point ID'};
    const region = root.smartReview?.linked(row,ev);
    let verifiedView = false;
    const draft = () => ({point_id:$('#editPointId').value.trim(),dip_status:$('#editDipStatus').value,pipes:collectPipes()});
    const stale = () => !host.isConnected || index.rules !== root.reviewLearning?.forRows(rows) || results !== rows || state?.job?.running || state?.import_job?.running ||
      (state?.project_revision != null && resultsRevision !== state.project_revision);
    function button(parent,label,fn,style='subtle') {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn ' + style;
      b.textContent = label;
      b.onclick = fn;
      parent.append(b);
    }
    function write(fields) {
      for (const [el,value] of fields) el.value = value;
      for (const [el] of fields) el.dispatchEvent(new Event('input',{bubbles:true}));
    }
    function paint() {
      const cards = $$('.pipe-card',$('#pipeEditors'));
      cards.forEach((c,i) => $('.row strong',c).textContent = 'Pipe ' + (i+1));
      for (const el of $$('.smart-flag',form)) {
        el.classList.remove('smart-flag');
        el.removeAttribute('aria-description');
      }
      const current = draft();
      host.replaceChildren();
      if (stale() || current.point_id !== row.point_id || cards.length!==1 || cards[0]!==originalCard) {
        verifiedView=false;
        $('#reviewImage')?.closest('.image-stage')?.querySelector('.smart-ink')?.remove();
      }
      if (stale() || current.point_id !== row.point_id) {
        host.textContent = 'Reopen the current point after saving or refreshing to run checks on its latest connections.';
        return;
      }
      const samePipe=cards.length===1 && cards[0]===originalCard;
      const list = inspect(current,index,row);
      const unique=!!index.points.get(key(row.point_id));
      if (samePipe || !cards.length) list.unshift(...(root.smartReview?.inspect(current,row,ev,unique)||[]));
      const heading = document.createElement('strong');
      heading.textContent = list.length ? 'Smart Review · ' + list.length + ' to review' : 'No conflicts found by local checks';
      host.append(heading);
      if (list.length && locate) {
        const target=samePipe && unique ? region : null;
        button(host,target?'Show handwriting':'Show original page',()=>{
          if (!stale()) { locate(target); verifiedView=!!target; paint(); }
        });
        if (target) {
          const reading=document.createElement('p');
          reading.className='smart-reading';
          reading.textContent='Page '+ev.page_number+' · OCR “'+target.text+'”';
          host.append(reading);
        }
      }
      host.classList.toggle('has-findings',!!list.length);
      if (undo && undo.after === JSON.stringify(current)) {
        const restore = undo;
        const info = document.createElement('div');
        info.className = 'guide-row';
        info.setAttribute('role','status');
        info.textContent = 'Draft only · ' + restore.label;
        button(info,'Undo suggestion',() => {
          if (!stale() && restore.after === JSON.stringify(draft()) && restore.fields.every(([el]) => el.isConnected)) write(restore.fields);
          undo = null;
          paint();
        });
        host.append(info);
      }
      if (!list.length) return;
      const body = document.createElement('div');
      body.className = 'check-list';
      host.append(body);
      const fingerprint = JSON.stringify(current);
      for (const issue of list) {
        const container = issue.i < 0 ? form : cards[issue.i];
        const item = document.createElement('div'), desc = document.createElement('p');
        desc.textContent = (issue.i < 0 ? '' : 'Pipe ' + (issue.i+1) + ' · ') + issue.reason + ' ' + issue.action;
        const field = $(issue.field,container);
        if (field) {
          field.classList.add('smart-flag');
          field.setAttribute('aria-description',issue.reason);
        }
        item.append(desc);
        if (issue.comparison) {
          const pair=document.createElement('div');
          pair.className='smart-pair';
          const [before,after]=issue.comparison;
          for (const text of ['Current · '+before,issue.source+' · '+after]) {
            const part=document.createElement('strong');
            part.textContent=text;
            pair.append(part);
          }
          item.append(pair);
        } else if (issue.change && labelFor[issue.field] && field?.value) {
          const before=document.createElement('small');
          before.textContent=labelFor[issue.field]+' now · '+field.value;
          item.append(before,document.createElement('br'));
        }
        button(item,'Go to field',() => {
          if (!field || stale()) return;
          if (samePipe && unique && region && locate) locate(region);
          field.scrollIntoView({block:'center'});
          field.focus({preventScroll:true});
        });
        // A number input can normalize 003394 or 3.394e3 to 3394.
        // Never turn that normalization into an ID suggestion.
        const angle = issue.field === '.p-az' ? $('.p-az',container).value : '';
        const plain = issue.field !== '.p-az' || (issue.comparison ?
          /^\d{1,3}(?:\.\d+)?$/.test(angle) :
          /^\d+$/.test(angle) && angle === String(current.pipes[issue.i].azimuth_deg));
        if (issue.change && plain && issue.comparison && locate && !verifiedView) {
          const hint = document.createElement('small');
          hint.textContent='Choose Show handwriting to compare before trying this value.';
          item.append(hint);
        }
        if (issue.change && plain && (!issue.comparison || (locate && verifiedView))) {
          const {values,label} = issue.change;
          button(item,label,() => {
            if (stale() || fingerprint !== JSON.stringify(draft()) || !container.isConnected) return paint();
            if (issue.comparison) {
              const img=$('#reviewImage');
              if (!img?.complete || !img.naturalWidth || !img.getClientRects().length || !img.closest('.original-mode')?.querySelector('.smart-ink')) {
                locate(issue.region);
                toast('The original page must be visible. Check the image and try again.','info');
                return;
              }
            }
            const changes = Object.entries(values).map(([selector,value]) => [$(selector,container),value]);
            const fields = changes.map(([el]) => [el,el.value]);
            write(changes);
            undo = {fields,label,after:JSON.stringify(draft())};
            paint();
          },'secondary');
        }
        body.append(item);
      }
    }
    function refresh() { undo = null; paint(); }
    form.addEventListener('input',e => {
      if (e.target.matches('#editDipStatus,#editPointId,.pipe-card input')) refresh();
    });
    form.addEventListener('click',e => {
      if (e.target.closest('#addPipeBtn,.remove-pipe')) refresh();
    });
    paint();
  }
  root.noteChecks = {build,inspect,scan,mount,destination};
})(typeof window === 'undefined' ? globalThis : window);
