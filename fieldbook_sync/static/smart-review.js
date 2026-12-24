/* Compare a draft with the original evidence. No inference from the other pipe end. */
(function(root) {
  'use strict';
  const fields = [
    {field:'.p-dip',key:'dip',name:'Depth',unit:'',max:80,tolerance:0.08,
      read:/^(?:DIP|DEPTH)\s*[:=]?\s*(\d{1,2}(?:\.\d{1,3})?)\s*(?:FT|['′])?$/i},
    {field:'.p-dia',key:'diameter_in',name:'Diameter',unit:' in',max:144,tolerance:0.75,
      read:/^(?:(?:DIA(?:METER)?|Ø)\s*[:=]?\s*)?(\d{1,3}(?:\.\d{1,2})?)\s*(?:IN|["″])(?:\s+[A-Z]{2,8})?$/i},
    {field:'.p-az',key:'azimuth_deg',name:'Written azimuth',unit:'°',max:360,tolerance:3,
      read:/^(?:AZ|AZIMUTH)\s*[:=]?\s*(\d{1,3}(?:\.\d{1,4})?)\s*(?:°|DEG)$/i}
  ];
  const box = b => Array.isArray(b) && b.length===4 &&
    b.every(n=>Number.isFinite(n) && n>=0 && n<=1000) && b[0]<b[2] && b[1]<b[3];
  const list = v => Array.isArray(v) ? v : [];
  function read(field,text) {
    const f=fields.find(x=>x.field===field);
    if (!f || typeof text!=='string' || text.length>100) return null;
    // Accept one clearly labelled line, including a depth followed by pipe size and material.
    const whole=text.trim();
    if (/[\r\n;]/.test(whole)) return null;
    const combined=whole.match(/^((?:DIP|DEPTH)\s*[:=]?\s*\d{1,2}(?:\.\d{1,3})?\s*(?:FT|['′])?)\s+(\d{1,3}(?:\.\d{1,2})?\s*(?:IN|["″])(?:\s+(?:PVC|HDPE|CMP|RCP|VCP|DIP))?)(?:\s+(AZ(?:IMUTH)?\s*[:=]?\s*\d{1,3}(?:\.\d{1,4})?\s*(?:°|DEG)))?$/i);
    const match=f.read.exec(combined ? combined[fields.indexOf(f)+1]||'' : whole);
    if (!match) return null;
    const n=Number(match[1]);
    return n<=f.max && (field!=='.p-dia'||n>0) ? n : null;
  }
  // A display index alone cannot identify a pipe after a deletion or reassignment.
  function linked(row,ev) {
    if (!ev?.page_id || ev.matched_point_id!==row.point_id || row.point_id_reassigned_from ||
        row.point_id_reassigned_to || row.pipes?.length!==1 || row.evidence_records?.length!==1 ||
        row.evidence_records[0]?.page_id!==ev.page_id || ev.pipes?.length!==1) return null;
    const pipe=ev.pipes[0], graph=ev.spatial_evidence;
    if (!pipe || pipe.source_page_id!==ev.page_id || pipe.association_status!=='supported' ||
        graph?.source?.page_id!==ev.page_id || graph.status!=='complete' || graph.truncated!==false ||
        list(pipe.association_text_ids).length!==1) return null;
    const id=pipe.association_text_ids[0];
    if (typeof id!=='string'||!id) return null;
    const matches=list(graph.associations).filter(a=>a?.text_id===id);
    const link=matches[0];
    if (matches.length!==1 || link?.status!=='supported' || link.point_id!==row.point_id ||
        !list(link.path_ids).length) return null;
    for (const pathId of link.path_ids) {
      const paths=list(graph.paths).filter(p=>p?.id===pathId);
      if (!pathId || paths.length!==1 || paths[0].evidence!=='original_pixels' ||
          paths[0].original_resolution_verified!==true || paths[0].branched) return null;
    }
    const regions=list(graph.text_regions).filter(r=>r?.id===id);
    const region=regions[0];
    if (regions.length!==1 || region.source!=='ocr' || region.source_view!=='original' ||
        !box(region.bbox) || typeof region.text!=='string' || region.text.length>240) return null;
    return region;
  }
  function inspect(draft,original,ev,unique=true) {
    const issues=[];
    if (!unique || !ev || original.manually_overridden || original.review_state!=='UNREVIEWED' ||
        draft.point_id!==original.point_id || ev.matched_point_id!==original.point_id) return issues;
    const disagreement=ev.numerical_agreement===false || ev.pipe_record_agreement===false ||
      ev.relationship_status==='conflict' || ev.model_agreement===false;
    const region=linked(original,ev);
    const pagePipe = ev.pipes?.[0];
    const single=original.evidence_records?.length===1 && ev.page_id && original.pipes?.length===1 &&
      ev.pipes?.length===1 && pagePipe && pagePipe.source_page_id===ev.page_id &&
      !original.point_id_reassigned_from && !original.point_id_reassigned_to;
    if (draft.pipes?.length===1 && single) {
      for (const f of fields) {
        const ocr=read(f.field,region?.text);
        const recorded=pagePipe[f.key];
        const value=ocr??recorded;
        if (!Number.isFinite(value) || value<0 || value>f.max || (value===0 && f.field==='.p-dia')) continue;
        const current=draft.pipes[0][f.key], saved=original.pipes[0][f.key];
        if (current===value || current!==saved || !Number.isFinite(current)) continue;
        // Keep point IDs out of angles and never derive a missing survey measurement.
        if (f.field==='.p-az' && (current<0 || current>360)) continue;
        const proposed=value+f.unit;
        const consistent=(recorded===value || recorded===current) && Math.abs(current-value)<=f.tolerance+1e-9;
        const supported=ocr!==null && consistent && ev.relationship_status==='supported' &&
          !disagreement && (f.field!=='.p-dip' || draft.dip_status==='YES');
        issues.push({i:0,field:f.field,region,
          reason:f.name+' differs from the linked page reading.',
          comparison:[current+f.unit,proposed],source:ocr!==null?'Page OCR':'Page record',
          action:supported?'Check the handwriting before using this reading.':'Verify the difference manually on the original page.',
          change:supported ? {label:'Try '+proposed+' in draft',values:{[f.field]:String(value)}} : null});
      }
    }
    if (disagreement && !issues.length) issues.push({i:-1,field:ev.relationship_status==='conflict'?'#editPointId':'#editDipStatus',region,
      reason:ev.relationship_status==='conflict'?'The sketch points to a different structure.':'The readings disagree.',
      action:'Check the point ID, pipe and measurements on page '+(ev.page_number??'?')+' before accepting.'});
    return issues;
  }
  root.smartReview={inspect,linked,read};
})(typeof window==='undefined'?globalThis:window);
