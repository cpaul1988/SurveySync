const test = require('node:test');
const assert = require('node:assert/strict');
require('../fieldbook_sync/static/review-learning.js');
require('../fieldbook_sync/static/note-checks.js');
const {build,inspect} = globalThis.noteChecks;
const {catalog} = globalThis.reviewLearning;
const correction = {code:'MH',profile:'BRT',template:'',field:'material',original:'PYC',replacement:'PVC',
  count:2,examples:['3389','3394'],status:'ready'};
const link = {...correction,field:'destination',original:'G',replacement:'6'};
function sample(to='') {
  const p={material:'PYC',connected_point_raw:to,dip:3.65};
  return {point_id:'1000',code:'MH',review_state:'UNREVIEWED',pipes:[p],
    evidence_records:[{page_id:'A',matched_point_id:'1000',field_note_profile:'BRT',pipes:[{...p}]}]};
}
function proposed(row,rule=correction,others=[],enabled=true) {
  const index = build([row,...others]);
  index.rules = catalog({enabled,rules:[rule]});
  return inspect(row,index).filter(i=>i.change);
}
test('Suggest only the matching original material, with provenance and no automatic edits',()=>{
  const a=sample(), [check]=proposed(a);
  assert.deepEqual(check.change.values,{'.p-mat':'PVC'});
  assert.match(check.action,/3389, 3394/);
  assert.equal(a.pipes[0].material,'PYC');
  assert.equal(a.evidence_records[0].pipes[0].material,'PYC');
  for (const patch of [{count:1},{examples:['3389','3389']},{status:'conflict'},{status:'pending'},
      {code:'CB'},{profile:'OTHER'},{template:'TEST'},{examples:['1000','3389']}]) {
    assert.deepEqual(proposed(a,{...correction,...patch}),[]);
  }
  assert.deepEqual(proposed(a,correction,[],false),[]);
  for (const patch of [{review_state:'ACCEPTED'},{manually_overridden:true},{point_id_reassigned_from:'10'},
      {evidence_records:[]},{pipes:[...a.pipes,...a.pipes]}]) assert.deepEqual(proposed({...a,...patch}),[]);
  a.pipes[0].material='RCP';
  assert.deepEqual(proposed(a),[]);
});
test('A learned letter still requires an unambiguous written return and an unknown ID',()=>{
  const a=sample('to 41G8'), b={point_id:'4168',pipes:[{connected_point_raw:'to 1000'}]};
  assert.deepEqual(proposed(a,link,[b])[0].change.values,{'.p-to':'4168'});
  assert.deepEqual(proposed(a,link,[]),[]);
  assert.deepEqual(proposed(a,link,[b,b]),[]);
  assert.deepEqual(proposed(a,link,[b,{point_id:'41G8'}]),[]);
  assert.deepEqual(proposed(a,link,[{...b,pipes:[{connected_point_id:'1000'}]}]),[]);
  assert.deepEqual(proposed(a,{...link,status:'conflict'},[b]),[]);
  assert.deepEqual(proposed(a,link,[b],false),[]);
  assert.deepEqual(proposed(sample('41B8'),{...link,original:'B'},[b]),[]);
});
test('Suspended patterns do not fall back to a conflicting lookalike',()=>{
  const a=sample('41B8'), b={point_id:'4188',pipes:[{connected_point_raw:'to 1000'}]};
  assert.deepEqual(proposed(a,{...link,original:'B',replacement:null,status:'conflict'},[b]),[]);
  assert.deepEqual(proposed(a,{...link,original:'B',replacement:'6'},[b]),[]);
});
