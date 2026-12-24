/* Read-only map review. A pair is a navigation unit, never a merged pipe record. */
(function(root) {
  'use strict';
  const key = value => String(value ?? '').trim().toUpperCase();
  const number = (x, suffix='') => Number.isFinite(x) ? String(+x.toFixed(3)) + suffix : '—';
  const endId = pipe => {
    const match = key(pipe?.connected_point_raw).match(/^(?:(?:TO\b|PT\b|POINT\b|#)\s*[:=#-]?\s*)?([A-Z0-9][A-Z0-9_.-]*)$/);
    return match ? match[1] : '';
  };
  function analyze(data) {
    const points = new Map(), byName = new Map(), grouped = new Map();
    for (const p of data.structures || []) {
      points.set(p.point_id,points.has(p.point_id) ? null : p);
      const id = key(p.point_id);
      byName.set(id,byName.has(id) ? null : p);
    }
    for (const edge of data.edges || []) {
      const ids = [edge.from_point,edge.to_point].sort();
      const id = JSON.stringify(ids);
      if (!grouped.has(id)) grouped.set(id,{id,ids,edges:[]});
      grouped.get(id).edges.push(edge);
    }
    const pairs = [...grouped.values()];
    for (const pair of pairs) {
      const conflicts = new Set(), checks = new Set();
      const manual = e => e.manual || e.status === 'MANUAL';
      const automatic = pair.edges.filter(e=>!manual(e));
      pair.manual = pair.edges.some(manual);
      const sides = pair.ids.map((id,i)=>{
        const point = points.get(id), other = pair.ids[1-i], pipes = point?.pipes || [];
        const links = automatic.filter(e=>e.from_point===id);
        const written = [], related = new Set();
        pipes.forEach((p,j)=>{
          if (endId(p) && endId(p)===key(other) && byName.get(key(other))) {
            written.push(j);
            related.add(j);
          }
        });
        for (const e of links) {
          const j = e.from_pipe_index - 1;
          if (!Number.isInteger(j) || !pipes[j]) { checks.add('Check the source pipe at ' + id); continue; }
          related.add(j);
          if (!written.includes(j)) {
            if (key(pipes[j].connected_point_raw)) conflicts.add('Verify written destination at ' + id);
            else checks.add('Inferred from geometry at ' + id);
          }
        }
        if (!point) checks.add('Missing or duplicate map point ' + id);
        if (related.size>1) checks.add('Multiple pipes at ' + id + ' · match them on the sketch');
        for (const j of related) {
          for (const flag of pipes[j].qc_flags || []) conflicts.add(id + ' · ' + flag);
        }
        return {id,point,related,written};
      });
      if (pair.ids[0]===pair.ids[1]) conflicts.add('Both ends reference the same point');
      for (const e of automatic) {
        if (e.status==='REVIEW') conflicts.add(e.from_point + ' · ' + (e.notes || 'Network direction or distance needs review'));
        if (e.status==='SUGGESTED') checks.add('Suggested connection');
      }
      if (automatic.length) {
        for (const s of sides) if (s.point && !s.written.length) checks.add('No written connection at ' + s.id);
      }
      const unique = pair.ids[0]!==pair.ids[1] && sides.every(s=>s.written.length===1 && s.related.size===1);
      if (unique) {
        const [a,b] = sides.map(s=>s.point.pipes[s.written[0]]);
        if (a.diameter_in>0 && b.diameter_in>0 && a.diameter_in!==b.diameter_in)
          conflicts.add('Different diameters · check for a reducer');
        if (key(a.material) && key(b.material) && key(a.material)!==key(b.material))
          conflicts.add('Different materials · check for a transition');
      }
      pair.sides = sides;
      pair.reasons = [...conflicts,...checks];
      pair.level = conflicts.size ? 2 : checks.size ? 1 : 0;
      pair.basis = !automatic.length ? 'Manual link' : unique ? 'Written at both ends' :
        sides.some(s=>s.written.length) ? 'Check written links' : 'Inferred link';
      if (pair.manual && automatic.length) pair.basis += ' + manual link';
    }
    pairs.sort((a,b)=>b.level-a.level);
    return pairs;
  }

  let source, pairs=[], visible=[], active=false, selected='', offset=0;
  const batch = 40;
  function sync() {
    if (source!==network) {
      source=network;
      pairs=network.live_preview ? [] : analyze(network);
      offset=0;
      selected='';
    }
    const n=pairs.filter(p=>p.level).length;
    const toggle=$('#pipeToggle');
    toggle.disabled=!!network.live_preview || !pairs.length;
    toggle.textContent=network.live_preview ? 'Pipe review after analysis' : 'Review pipes · ' + n + ' flagged';
    if (toggle.disabled) active=false;
    toggle.setAttribute('aria-pressed',String(active));
    $('#pipeQueue').hidden=!active;
    $('.map-network-panel').hidden=active;
    if (active) list();
  }
  function list() {
    const q=key($('#pipeFind').value), mode=$('#pipeScope').value;
    visible=pairs.filter(p=>(mode==='all'||(mode==='conflict'?p.level===2:p.level>0)) && p.ids.some(id=>key(id).includes(q)));
    if (offset>=visible.length) offset=0;
    const end=Math.min(visible.length,offset+batch);
    $('#pipeRange').textContent=visible.length ? (offset+1)+'–'+end+' of '+visible.length+' pairs' : 'No matching pairs';
    $('#pipeBack').disabled=!offset;
    $('#pipeMore').disabled=end>=visible.length;
    $('#pipeItems').innerHTML=visible.slice(offset,end).map((p,i)=>
      '<article class="pair-card severity-'+p.level+'" data-pair="'+(offset+i)+'" aria-current="'+(p.id===selected)+'">'+
      '<strong>'+p.ids.map(esc).join(' ↔ ')+'</strong><small>'+esc(p.basis)+'</small>'+
      '<p>'+esc(p.reasons[0] || 'No pair flags')+(p.reasons.length>1?' (+'+(p.reasons.length-1)+')':'')+'</p>'+
      '<div class="guide-row"><button type="button" class="btn secondary" data-compare>Compare</button>'+
      '<button type="button" class="btn subtle" data-locate>Locate</button></div></article>').join('') ||
      '<p class="hint">Try All pairs or clear the point search.</p>';
    mapHint();
  }
  function mapHint() {
    $('#pipeHint').textContent=!$('#mapShowNetwork').checked ? 'Turn on Network connections to see pipe lines.' :
      !$('#mapShowQa').checked ? 'Turn on QA highlighting for colored lines.' :
      'Solid red · conflict   /   Dashed amber · verify';
  }
  function coordinates(pair,geo) {
    const pts=pair.sides.map(s=>s.point);
    return pts.every(p=>p && (geo ? Number.isFinite(p.lon)&&Number.isFinite(p.lat) :
      Number.isFinite(p.easting)&&Number.isFinite(p.northing))) ? pts : null;
  }
  function overlay() {
    if (!active || source!==network) return '';
    mapHint();
    if (!$('#mapShowNetwork').checked || !$('#mapShowQa').checked) return '';
    let html='';
    for (let i=visible.length-1;i>=0;i--) {
      const p=visible[i], chosen=p.id===selected, pts=coordinates(p,mapView.geo);
      if (!pts || (!p.level && !chosen)) continue;
      const [a,b]=pts.map(pointScreen);
      const d='M'+a.x+','+a.y+' L'+b.x+','+b.y;
      const stroke=p.level===2?'#dc3439':p.level===1?'#da8000':'#098bab';
      html+='<g class="pipe-mark" data-pair="'+i+'"><title>'+esc(p.ids.join(' ↔ ')+' · '+(p.reasons[0]||p.basis))+'</title>'+
        '<path d="'+d+'" stroke="'+(chosen?'#18cdec':'#fff')+'" stroke-width="'+(chosen?10:7)+'"/>'+
        '<path d="'+d+'" stroke="'+stroke+'" stroke-width="4" '+(p.level===1?'stroke-dasharray="9 5"':'')+'/>'+
        '<path d="'+d+'" stroke="transparent" stroke-width="15"/></g>';
    }
    return html;
  }
  function locate(pair) {
    const pts=coordinates(pair,mapView.geo);
    if (!pts) return toast('Mapping coordinates are unavailable for this pair. Compare its records instead.','warn');
    pushExtentHistory();
    const [a,b]=pts, {w,h}=mapSize();
    if (mapView.geo) {
      const A=lonLatWorld(a.lon,a.lat,0), B=lonLatWorld(b.lon,b.lat,0);
      const mid=worldLonLat((A.x+B.x)/2,(A.y+B.y)/2,0);
      mapView.centerLon=mid.lon;
      mapView.centerLat=mid.lat;
      mapView.zoom=Math.max(1,Math.min(20,Math.floor(Math.log2(Math.min(
        w*.62/Math.max(1e-10,Math.abs(A.x-B.x)),h*.62/Math.max(1e-10,Math.abs(A.y-B.y)))))));
    } else {
      mapView.centerX=(a.easting+b.easting)/2;
      mapView.centerY=(a.northing+b.northing)/2;
      mapView.localScale=Math.max(Math.abs(a.easting-b.easting)/(w*.62),Math.abs(a.northing-b.northing)/(h*.62)) || 1;
    }
    mapView.initialized=true;
    selected=pair.id;
    closeMapPopup();
    list();
    renderMapCanvas();
    $('#networkMap').scrollIntoView({block:'nearest'});
  }

  function sideHtml(side,i) {
    const point=side.point, pipes=point?.pipes || [];
    const line=(label,value)=>'<dt>'+label+'</dt><dd>'+esc(value ?? '—')+'</dd>';
    function pipeHtml(p,j) {
      const tag=side.written.includes(j)?'Written link':side.related.has(j)?'Network candidate':'Other pipe';
      return '<section class="end-pipe"><strong>Pipe '+(j+1)+' · '+tag+'</strong><dl>'+
        line('Written destination',p.connected_point_raw || '—')+
        line('Diameter',number(p.diameter_in,' in'))+line('Material',p.material || '—')+
        line('Dip',number(p.dip))+line('Invert elevation',number(p.invert_elevation))+
        line('Written azimuth',number(p.azimuth_deg,'°'))+line('Sketch direction',number(p.leader_direction_deg,'°'))+
        '</dl></section>';
    }
    const listed=pipes.map((p,j)=>side.related.has(j)?pipeHtml(p,j):'').join('');
    const other=pipes.map((p,j)=>!side.related.has(j)?pipeHtml(p,j):'').join('');
    return '<article class="pipe-end"><div class="guide-row"><h3>Point '+esc(side.id)+'</h3>'+
      '<button class="btn secondary" data-end="'+i+'">Review point</button></div>'+
      (point?'<dl>'+line('Structure',point.code || '—')+line('Elevation',number(point.elevation))+
        line('Easting',number(point.easting))+line('Northing',number(point.northing))+'</dl>':
        '<p>No unique mapped structure.</p>')+
      (listed||'<p>No matching pipe identified at this end.</p>')+
      (other?'<details><summary>Other pipes at this point</summary>'+other+'</details>':'')+'</article>';
  }
  function pageView(panel,row) {
    const pages=(row?.evidence_records || []).filter(ev=>ev.page_id);
    if (!pages.length) { panel.textContent='No linked page.'; return; }
    const select=document.createElement('select');
    select.className='control';
    select.setAttribute('aria-label','Evidence for point '+row.point_id);
    for (const [i,ev] of pages.entries()) select.add(new Option((ev.source_name||'Field book')+' · Page '+ev.page_number,i));
    const frame=document.createElement('div');
    frame.className='pair-image';
    function change() {
      const ev=pages[Number(select.value)], img=document.createElement('img');
      img.alt='Original page for point '+row.point_id;
      img.src='/api/page/'+encodeURIComponent(ev.page_id);
      img.title='Click to zoom';
      const zoom=document.createElement('button');
      zoom.className='btn subtle';
      zoom.textContent='Zoom in';
      zoom.onclick=img.onclick=()=>{ zoom.textContent=img.classList.toggle('enlarged')?'Fit page':'Zoom in'; };
      img.onerror=()=>{ if (img.isConnected) panel.textContent='Page unavailable. Check the source file.'; };
      frame.replaceChildren(img);
      panel.replaceChildren(select,zoom,frame);
    }
    select.onchange=change;
    change();
  }
  function compare(i) {
    const pair=visible[i];
    if (!pair || source!==network) return;
    const captured=source;
    selected=pair.id;
    offset=Math.floor(i/batch)*batch;
    closeMapPopup();
    list();
    renderMapCanvas();
    const headline=pair.ids.join(' ↔ ');
    const details=pair.edges.map(e=>'<div>'+esc(e.from_point)+' → '+esc(e.to_point)+' · '+
      esc(e.status || 'Link')+' · Distance '+number(e.distance)+' · Bearing error '+number(e.bearing_error_deg,'°')+
      ' · Return error '+number(e.reciprocal_error_deg,'°')+'</div>').join('');
    openModal('Compare '+headline,'<section id="pairDetail">'+
      '<div class="guide-row pair-nav"><button class="btn subtle" id="pairPrev" '+(i?'':'disabled')+'>← Previous</button>'+
      '<span>'+(i+1)+' of '+visible.length+'</span><button class="btn subtle" id="pairNext" '+(i+1<visible.length?'':'disabled')+'>Next →</button>'+
      '<button class="btn secondary" id="pairLocate">Locate on map</button>'+
      '<button class="btn primary" id="pairPages">Show original pages</button></div>'+
      '<div class="pair-note severity-'+pair.level+'"><strong>'+esc(pair.basis)+'</strong>'+
      (pair.reasons.length?'<ul>'+pair.reasons.map(r=>'<li>'+esc(r)+'</li>').join('')+'</ul>':'<p>No pair flags. Verify the sketch before relying on the connection.</p>')+
      '<div class="hint">'+details+'<div>Lengths use project units unless labeled. Arrows show references, not flow.</div></div></div>'+
      '<div class="pair-grid" id="pairEvidence" hidden><section></section><section></section></div>'+
      '<div class="pair-grid">'+pair.sides.map(sideHtml).join('')+'</div></section>','PIPE REVIEW');
    const host=$('#pairDetail');
    const current=()=>host.isConnected && !$('#modal').classList.contains('hidden') &&
      captured===network && !state?.job?.running && !state?.import_job?.running;
    async function withRecords(button,fn) {
      button.disabled=true;
      try {
        if (!current()) return toast('Refresh the map after processing finishes.','warn');
        await refreshResults();
        if (!current()) return;
        const endpoints=pair.ids.map(id=>{
          const found=results.filter(r=>r.point_id===id);
          return found.length===1 ? found[0] : null;
        });
        await fn(endpoints);
      } catch(e) { if(current()) toast(e.message,'error'); }
      finally { button.disabled=false; }
    }
    $('#pairPrev').onclick=()=>{if(current()) compare(i-1);};
    $('#pairNext').onclick=()=>{if(current()) compare(i+1);};
    $('#pairLocate').onclick=()=>{if(current()){closeModal();locate(pair);}};
    $('#pairPages').onclick=event=>withRecords(event.currentTarget,rows=>{
      const area=$('#pairEvidence');
      for (let j=0;j<2;j++) {
        const cell=area.children[j], body=document.createElement('div');
        cell.textContent='Point '+pair.ids[j];
        cell.append(body);
        pageView(body,rows[j]);
      }
      area.hidden=false;
      $('#pairPages').hidden=true;
    });
    $$('[data-end]',host).forEach(b=>b.onclick=()=>withRecords(b,async rows=>{
      const row=rows[Number(b.dataset.end)];
      if (!row) return toast('No unique field-book result for this point.','warn');
      closeModal();
      switchTab('review');
      await openResultReview(row.point_id);
    }));
    $('#modalBody').scrollTop=0;
  }
  function bind() {
    $('#pipeToggle').onclick=()=>{
      active=!active;
      if (active) {
        $('#pipeScope').value=pairs.some(p=>p.level)?'flags':'all';
        $('#pipeFind').value='';
        offset=0;
      }
      sync();
      renderMapCanvas();
    };
    $('#pipeDone').onclick=()=>$('#pipeToggle').click();
    $('#pipeFind').oninput=$('#pipeScope').onchange=()=>{offset=0;list();renderMapCanvas();};
    $('#pipeMore').onclick=()=>{offset+=batch;list();};
    $('#pipeBack').onclick=()=>{offset=Math.max(0,offset-batch);list();};
    $('#pipeItems').onclick=e=>{
      const card=e.target.closest('[data-pair]');
      if (!card || source!==network) return;
      const i=Number(card.dataset.pair);
      if(e.target.closest('[data-locate]')) locate(visible[i]);
      if(e.target.closest('[data-compare]')) compare(i);
    };
    const svg=$('#mapOverlay');
    function hit(e) {
      return active && source===network && ['pan','identify'].includes(mapTool) && e.target.closest('.pipe-mark');
    }
    svg.addEventListener('pointerdown',e=>{ if(hit(e)) e.stopPropagation(); });
    svg.addEventListener('click',e=>{
      const mark=hit(e);
      if (mark) { e.stopPropagation(); compare(Number(mark.dataset.pair)); }
    });
  }
  root.pipeReview={analyze,bind,sync,overlay,coordinates,sideHtml};
})(typeof window==='undefined'?globalThis:window);
