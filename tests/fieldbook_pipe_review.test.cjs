const test=require('node:test'),assert=require('node:assert/strict');
require('../fieldbook_sync/static/pipe-review.js');
const {analyze,coordinates,sideHtml}=globalThis.pipeReview;
const pipe=(to,extra={})=>({connected_point_raw:to,dip:0,diameter_in:12,material:'PVC',...extra});
const pt=(id,...pipes)=>({point_id:id,pipes,easting:0,northing:100});
const link=(a,b,extra={})=>({from_point:a,to_point:b,from_pipe_index:1,status:'STRONG',...extra});
const pair=(a,b,edges=[link('3389','3394')])=>analyze({structures:[a,b],edges})[0];
test('Reciprocal rows are grouped, retaining distinct depths, written links and all flags',()=>{
  const a=pt('3389',pipe('to 3394')), b=pt('3394',pipe('pt 3389',{dip:4.75,material:'pvc'}));
  const data={structures:[a,b],edges:[link('3389','3394'),link('3394','3389')]};
  const before=JSON.stringify(data),rows=analyze(data);
  assert.equal(JSON.stringify(data),before);
  assert.equal(rows.length,1);
  assert.equal(rows[0].level,0);
  assert.equal(rows[0].edges.length,2);
  b.pipes[0].diameter_in=18;
  b.pipes[0].material='RCP';
  const flagged=analyze(data)[0];
  assert.equal(flagged.level,2);
  assert.equal(flagged.reasons.length,2);
  assert.match(flagged.reasons.join(' '),/diameters.*materials/);
});
test('A reverse angle candidate cannot prove a written return or justify a material comparison',()=>{
  const a=pt('3389',pipe('3394')),b=pt('3394',pipe(null,{connected_point_id:'3389',material:'RCP'}));
  const r=pair(a,b,[link('3389','3394',{to_pipe_index:1})]);
  assert.equal(r.level,1);
  assert.match(r.reasons.join(' '),/No written connection at 3394/);
  assert.equal(r.sides[1].related.size,0);
  assert.equal(pair(a,b,[link('3394','3389',{status:'REVIEW',notes:'Bearing disagreement'})]).level,2);
});
test('Parallel pipes remain separate even when the engine reports one edge',()=>{
  const r=pair(pt('3389',pipe('3394'),pipe('#3394')),pt('3394',pipe('3389',{diameter_in:18})));
  assert.equal(r.sides[0].related.size,2);
  assert.match(r.reasons.join(' '),/Multiple pipes/);
  assert.doesNotMatch(r.reasons.join(' '),/diameters/);
});
test('Manual links stay manual, preserve zero coordinates and handle missing point data',()=>{
  const e=link('3389','3394',{manual:true,status:'MANUAL',from_pipe_index:-1});
  const r=pair(pt('3389'),pt('3394'),[e]);
  assert.equal(r.level,0);
  assert.equal(r.basis,'Manual link');
  assert.ok(coordinates(r,false));
  assert.equal(coordinates(r,true),null);
  const [missing]=analyze({structures:[pt('3389')],edges:[e]});
  assert.equal(coordinates(missing,false),null);
  assert.equal(missing.level,1);
});
test('ID boundaries, duplicate IDs, empty networks and flags on the second pipe',()=>{
  assert.deepEqual(analyze({}),[]);
  const a=pt('3389',pipe('3394'),pipe('9999',{qc_flags:['Verify']})), b=pt('3394',pipe('03389'));
  assert.equal(pair(a,b).level,1);
  const d=analyze({structures:[a,a,b],edges:[link('3389','3394')]})[0];
  assert.equal(d.sides[0].point,null);
  const r=pair(a,pt('9999',pipe('3389')),[link('3389','9999',{from_pipe_index:2})]);
  assert.match(r.reasons.join(' '),/Verify/);
});
test('Endpoint HTML escapes field labels and preserves measured zero',()=>{
  globalThis.esc=s=>String(s).replaceAll('<','&lt;').replaceAll('>','&gt;');
  const r=pair(pt('3389',pipe('3394',{material:'<img onerror=bad>'})),pt('3394',pipe('3389')));
  const html=sideHtml(r.sides[0],0);
  assert.match(html,/&lt;img/);
  assert.doesNotMatch(html,/<img/);
  assert.match(html,/Dip<\/dt><dd>0</);
});
