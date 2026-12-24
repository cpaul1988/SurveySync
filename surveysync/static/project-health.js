/* Project health is a preview. No automatic QA run, workflow execution or sign-off. */
globalThis.projectHealth = (() => {
  'use strict';
  const destinations = {
    qa:['Home','qa','See all checks'], project:['Home','project','Check project settings'],
    data:['Home','projectData','Inspect project data'], audit:['Home','audit','Check audit trail'],
    visual:['Home','visualQa','Review points'], workflow:['Home','reviewWorkflow','Review delivery'],
    issues:['Home','operations','Open Review Center'], export:['ReportSync','reportsAdvanced','View deliverables'],
    control:['ControlSync','control','Check controls'], levels:['ControlSync','controlAdvanced','Inspect level runs'],
    book:['FieldBookSync','fieldbook:dashboard','Open field book'],
    todo:['FieldBookSync','fieldbook:review','Review pending points'],
    unmatched:['FieldBookSync','fieldbook:review','See unmatched notes'],
    map:['FieldBookSync','fieldbook:map','Open pipe map']
  };
  const rules = {
    MANIFEST:'project', CRS:'project', HORIZONTAL_UNITS:'project', VERTICAL_UNITS:'project',
    AUDIT_CHAIN:'audit', DUPLICATE_POINT_IDS:'visual', MISSING_COORDINATES:'visual',
    MISSING_ELEVATIONS:'visual', UNREVIEWED_POINTS:'visual', COORDINATE_SANITY:'visual',
    CONTROL_FAILURES:'control', LEVEL_QC:'levels', FAILED_TASKS:'issues', STALE_OUTPUTS:'export',
    FIELDBOOK_WORKSPACE:'book'
  };
  const deliveryLabels = {
    coordinate_context:['Confirm the coordinate system and units','project'],
    revision_matches_resolved:['Resolve ambiguous point matches','workflow'],
    findings_reviewed:['Review the remaining survey findings','visual'],
    rechecks_returned:['Collect outstanding field rechecks','workflow'],
    range_conflicts:['Resolve reserved point number conflicts','workflow'],
    report_present:['Generate a current review report','workflow'],
    reviewer_acknowledged:['Record the reviewer’s acknowledgment','workflow']
  };
  function summarize(data) {
    const {book:b,delivery:d} = data;
    const tasks = [], other = [];
    function add(rank,title,message,to,examples=[]) {
      tasks.push({rank,title,message,to,examples});
    }
    for (const c of data.checks) {
      const title = c.name.replaceAll('_',' ');
      if (['PASS','SKIP','INFO'].includes(c.status)) other.push(c.status + ' · ' + title);
      else add(c.status==='ERROR'?0:2,title,c.message,rules[c.code.slice(7)] || 'data',c.examples);
    }
    for (const [level,count] of Object.entries(data.issues)) {
      if (count) add(level==='ERROR'?0:2,'Open findings · ' + level,
        count + ' saved findings outside the automated preflight. Check the evidence and disposition.','issues');
    }
    if (!b) add(1,'Field book unavailable','Reopen the project to reconnect its field-book workspace.','book');
    else if (b.running || b.failed) add(1,b.running?'Processing field data':'Field processing stopped',
      b.running?'Check again when processing finishes.':'Review the last job and retry it.','book');
    else {
      if (b.pages && !b.results) add(1,'Unprocessed field pages',b.points?'Run the analysis to match your notes.':'Import survey points to match your pages.','book');
      if (b.pending) add(2,'Unfinished field reviews',b.pending+' of '+b.results+' records still need a decision.','todo',b.examples);
      if (b.unmatched) add(2,'Unmatched notes',b.unmatched+' observations need a point match.','unmatched');
      if (b.connections) add(2,'Check pipe connections',b.connections+' suggested or flagged links. Choose Review pipes on the map.','map');
    }
    const empty = !data.points && !b?.results && !b?.pages && !b?.points;
    if (empty) add(1,'No survey data yet','Import points or open a field book to begin.','data');
    const required = d ? Object.keys(d.checks).filter(k=>d.required[k]) : [];
    const passed = required.filter(k=>d.checks[k]).length;
    if (!d) add(1,'Delivery checks unavailable','Open delivery review for details. Large surveys or unreadable files may prevent review.','workflow');
    else for (const [key,ok] of Object.entries(d.checks)) {
      const [title,to] = deliveryLabels[key] || [key.replaceAll('_',' '),'workflow'];
      if (ok || !d.required[key]) other.push((d.required[key]?'PASS':'OPTIONAL') + ' · ' + title);
      else add(d.enforced?0:3,title,key==='findings_reviewed' ? d.unresolved+' findings awaiting review.' :
        (d.enforced?'Required for delivery.':'On the delivery checklist. Enforcement is off.'),to);
    }
    tasks.sort((a,b)=>a.rank-b.rank);
    const blocks = tasks.filter(t=>t.rank===0).length;
    const incomplete = !b || b.running || b.failed || !d || empty || !data.checks.length ||
      !required.length || data.checks.some(c=>c.status==='SKIP') || (b.pages && !b.results);
    const headline = blocks ? 'Blocking issues' : incomplete ? 'Checks incomplete' :
      tasks.length ? 'Needs attention' : 'No open checks';
    return {tasks,other,blocks,headline,incomplete,passed,total:required.length};
  }
  let generation=0, current='', timer;
  const key = p => JSON.stringify([p?.project_id,p?.root]);
  const button = (id,label,primary=false) => '<button type="button" class="'+(primary?'primary':'secondary')+
    '" data-health="'+id+'">'+esc(label)+'</button>';
  function show(node,data,detail) {
    const {tasks,other,blocks,headline,incomplete,passed,total} = summarize(data);
    const b = data.book;
    const progress = total ? passed+' of '+total+' delivery checks passed' :
      data.delivery?'No delivery checks required':'Delivery unavailable';
    const label = tasks.length ? tasks.length+(tasks.length===1?' item':' items')+' · '+blocks+' blocking' :
      incomplete?'Check skipped rules and delivery settings':'Confirm final deliverables';
    const rows = (detail?tasks:tasks.slice(0,1)).map((t,i)=>
      '<div class="ph-row"><div><b>'+(t.rank===0?'Blocking · ':'')+esc(t.title)+'</b><p>'+esc(t.message)+
      (t.examples.length?' · '+esc(t.examples.join(', ')):'')+'</p></div>'+
      button(t.to,destinations[t.to][2],i===0)+'</div>').join('');
    const stamp = new Date(data.checked).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'});
    node.dataset.tone = blocks?'bad':tasks.length||incomplete?'warn':'good';
    node.innerHTML = '<div class="ph-row"><div><span class="eyebrow">PROJECT HEALTH · '+esc(stamp)+
      '</span><h3>'+headline+'</h3></div><div class="row">'+
      (detail?'':button('qa','See all checks'))+button('refresh','Refresh')+'</div></div>'+
      '<div class="ph-progress"><strong>'+label+'</strong><span>'+progress+'</span>'+
      (total?'<progress aria-label="Required delivery checks passed" value="'+passed+'" max="'+total+'"></progress>':'')+
      (b?.results?'<span>'+b.pending+' pending · '+b.accepted+' accepted · '+b.rejected+' rejected</span>':'')+'</div>'+
      rows+(detail?'<p>Local preview only. Delivery enforcement is '+(data.delivery?(data.delivery.enforced?'on':'off'):'unknown')+
      '. Refresh after changes. Run preflight below to record findings and start configured workflows.</p>'+
      '<details><summary>Passed, optional and skipped checks ('+other.length+')</summary><ul>'+
      other.map(v=>'<li>'+esc(v)+'</li>').join('')+'</ul></details>':'');
  }
  function go(id) {
    const [module,view] = destinations[id];
    if (id==='todo'||id==='unmatched') window.ssFieldBook.queueReview(id,statusData.project.project_id);
    activeModule = module;
    $$('.module-tab').forEach(b=>b.classList.toggle('active',b.dataset.module===module));
    switchView(view,modules[module].nav.find(n=>n[2]===view)?.[1]);
    history.replaceState(null,'',module==='Home'?'/':'/?module='+encodeURIComponent(module));
  }
  async function enter(view,project) {
    const version=++generation, scope=key(project);
    clearTimeout(timer);
    if (current!==scope) {
      current=scope;
      $('#qaResult').replaceChildren();
      for (const n of [$('#healthHome'),$('#healthDetail')]) { n.hidden=true; n.replaceChildren(); }
    }
    if (!project?.project_id || !['qa','dashboard'].includes(view)) return;
    const node = $(view==='qa'?'#healthDetail':'#healthHome');
    const valid=()=>version===generation && scope===key(statusData.project) && activeView===view;
    node.hidden=false;
    node.dataset.tone='loading';
    node.textContent='Checking project health locally…';
    node.onclick=e=>{
      const id=e.target.closest('[data-health]')?.dataset.health;
      if (!id || !valid()) return;
      if (id==='refresh') enter(view,project);
      else if (Object.hasOwn(destinations,id)) go(id);
    };
    try {
      const data=await api('/api/v9/project-health',{cache:'no-store',headers:{'X-SurveySync-Project':project.project_id}});
      if (!valid()) return;
      if (key(data)!==scope) throw new Error('Project changed');
      show(node,data,view==='qa');
      if (data.book?.running) timer=setTimeout(()=>{ if (valid()) enter(view,project); },30000);
    } catch {
      if (!valid()) return;
      node.dataset.tone='warn';
      node.innerHTML='<div class="ph-row">Project health unavailable. Recheck or reopen the project.'+button('refresh','Retry')+'</div>';
    }
  }
  return {enter,summarize};
})();
