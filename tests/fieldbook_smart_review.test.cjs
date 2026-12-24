const test = require('node:test');
const assert = require('node:assert/strict');
require('../fieldbook_sync/static/smart-review.js');
require('../fieldbook_sync/static/note-checks.js');
const {read,inspect,linked}=globalThis.smartReview;

function example() {
  const pipe={dip:3.68,diameter_in:12,azimuth_deg:130};
  const ev={page_id:'p',matched_point_id:'3389',page_number:2,relationship_status:'supported',
    pipes:[{...pipe,association_status:'supported',association_text_ids:['t'],source_page_id:'p'}],
    spatial_evidence:{status:'complete',truncated:false,source:{page_id:'p'},
      paths:[{id:'a',evidence:'original_pixels',original_resolution_verified:true}],
      associations:[{text_id:'t',point_id:'3389',status:'supported',path_ids:['a']}],
      text_regions:[{id:'t',text:'DIP 3.65 12" PVC AZ 130°',source:'ocr',source_view:'original',bbox:[1,2,100,40]}]}};
  const row={point_id:'3389',review_state:'UNREVIEWED',dip_status:'YES',pipes:[pipe],evidence_records:[ev]};
  return {row,ev,g:ev.spatial_evidence};
}
test('only explicit measurement labels and unambiguous units are eligible',()=>{
  assert.equal(read('.p-dip','DIP 0'),0);
  assert.equal(read('.p-dia','12" DIP'),12);
  assert.equal(read('.p-dip','12" DIP'),null);
  assert.equal(read('.p-az','AZ 130°'),130);
  for (const bad of ['AZ 3394','AZ 0123°','AZ 3394°','to 3389','AZ 361°','AZ 90/180°','130']) {
    assert.equal(read('.p-az',bad),null);
  }
  for (const bad of ['DIP 3.65?','DIP 3.65 m','DIP 3.6\nDIP 4.5','DIP 3.6 8" PVC 12" RCP','BOS 10.22','TOW 7.82']) {
    assert.equal(read('.p-dip',bad),null);
  }
});
test('compare a single page with the draft and leave saved measurements intact',()=>{
  const {row,ev}=example(), before=JSON.stringify(row);
  const [item]=inspect(row,row,ev);
  assert.deepEqual(item.comparison,['3.68','3.65']);
  assert.deepEqual(item.change.values,{'.p-dip':'3.65'});
  assert.equal(globalThis.noteChecks.scan([row]).flagged.size,1);
  assert.equal(JSON.stringify(row),before);
  assert.deepEqual(inspect({...row,pipes:[{dip:3.72}]},row,ev),[]);
  assert.deepEqual(inspect(row,row,ev,false),[]);
});
test('partial, competing, unrelated or transformed evidence cannot offer a reading',()=>{
  for (const corrupt of [
    ({g})=>g.source.page_id='wrong', ({g})=>g.truncated=true, ({g})=>g.status='partial',
    ({g})=>g.paths[0].original_resolution_verified=false, ({g})=>g.paths[0].branched=true,
    ({g})=>g.associations[0].point_id='3394', ({g})=>g.associations.push(g.associations[0]),
    ({g})=>g.text_regions[0].bbox=[0,50,10,10], ({g})=>g.text_regions[0].source_view='enhanced',
    ({g})=>g.text_regions.push(g.text_regions[0]), ({g})=>g.paths=[null],
    ({ev})=>ev.pipes[0].association_status='ambiguous', ({ev})=>ev.matched_point_id='03389',
    ({row})=>row.pipes.push({}), ({row})=>row.evidence_records.push(row.evidence_records[0]),
    ({row})=>row.point_id_reassigned_from='3394'
  ]){
    const sample=example();corrupt(sample);
    const {row,ev}=sample;
    assert.equal(linked(row,ev),null);
    assert.ok(inspect(row,row,ev).every(item=>!item.change));
  }
});
test('preserve human edits, recorded zeros and unresolved differences',()=>{
  const {row,ev,g}=example();
  for (const patch of [{review_state:'ACCEPTED'},{review_state:'REJECTED'},{manually_overridden:true}]) {
    assert.deepEqual(inspect(row,{...row,...patch},ev),[]);
  }
  ev.numerical_agreement=false;
  assert.equal(inspect(row,row,ev)[0].change,null);
  ev.numerical_agreement=true;
  row.pipes[0].dip=null;
  assert.equal(inspect(row,row,ev).length,0);
  row.pipes[0].dip=0;
  assert.equal(inspect(row,row,ev)[0].change,null);
  delete g.text_regions;
  assert.equal(inspect(row,row,ev)[0].source,'Page record');
  assert.equal(inspect(row,row,ev)[0].change,null);
});

test('keep inch marks and degrees distinct and never suggest large changes',()=>{
  const {row,ev}=example();
  for (const pipe of [row.pipes[0],ev.pipes[0]]) Object.assign(pipe,{dip:3.65,diameter_in:11.5,azimuth_deg:129});
  const both=inspect(row,row,ev);
  assert.deepEqual(both.map(i=>i.change.label),['Try 12″ in draft','Try 130° in draft']);
  row.pipes[0].azimuth_deg=3389;
  row.pipes[0].diameter_in=24;
  ev.pipes[0].diameter_in=12;
  assert.ok(inspect(row,row,ev).every(item=>!item.change));
});
