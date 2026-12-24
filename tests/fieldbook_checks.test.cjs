const test = require('node:test');
const assert = require('node:assert/strict');
require('../fieldbook_sync/static/note-checks.js');
const {build,inspect,scan} = globalThis.noteChecks;
const row = (point_id, ...pipes) => ({point_id, pipes, dip_status:'YES'});
const pipe = (to,more={}) => ({dip:0,material:'PVC',diameter_in:12,connected_point_raw:to,...more});
function check(a,...others) {
  const rows = [a,...others], before = JSON.stringify(rows);
  const result = inspect(a,build(rows));
  assert.equal(JSON.stringify(rows),before);
  return result;
}
const fixes = (...rows) => check(...rows).filter(r=>r.change).map(r=>r.change.values);
test('Written ID in the angle box can move only to its own existing destination',()=>{
  const a = row('3389',pipe('',{azimuth_deg:3394}));
  const b = row('3394',pipe('to 3389',{azimuth_deg:130,dip:4.75}));
  assert.deepEqual(fixes(a,b),[{'.p-az':'','.p-to':'3394'}]);
  assert.deepEqual(fixes(a),[]);
  assert.deepEqual(fixes(a,b,b),[]);
  assert.deepEqual(fixes(a,b,row('03394')),[]);
  a.pipes[0].connected_point_raw='to 3394';
  assert.deepEqual(fixes(a,b),[{'.p-az':''}]);
  a.pipes[0].connected_point_raw='to 3395';
  assert.deepEqual(fixes(a,b),[]);
  assert.deepEqual(fixes(row('3389',pipe('',{azimuth_deg:3389}))),[]);
});
test('Keep valid directions, zero depth and distinct end measurements',()=>{
  const a = row('3389',pipe('to 3394',{azimuth_deg:359,leader_direction_deg:2}));
  const b = row('3394',pipe('#3389',{azimuth_deg:130,dip:4.75}));
  assert.deepEqual(check(a,b),[]);
  assert.deepEqual(check(b,a),[]);
  assert.deepEqual(check(row('3000',pipe('',{azimuth_deg:360}))),[]);
  a.pipes[0].leader_direction_deg=179;
  assert.match(check(a,b)[0].reason,/180.0°/);
  assert.deepEqual(fixes(a,b),[]);
});
test('An inferred reverse edge cannot validate a misread character',()=>{
  const a = row('3394',pipe('to 33B9'));
  const b = row('3389',pipe(null,{connected_point_id:'3394'}));
  assert.deepEqual(fixes(a,b),[]);
  b.pipes[0].connected_point_raw = 'pt 3394';
  assert.deepEqual(fixes(a,b),[{'.p-to':'3389'}]);
  assert.deepEqual(fixes(a,b,row('33B9')),[]);
  assert.deepEqual(fixes(a,b,b),[]);
  assert.deepEqual(fixes(row('3394',pipe('33B9'),pipe('3389')),b),[]);
  assert.deepEqual(fixes(row('3394',pipe('33B9 or 3389')),b),[]);
  assert.deepEqual(fixes(row('3394',pipe('33B9'),pipe('33B9')),b),[]);
  b.pipes.push(pipe('3394'));
  assert.deepEqual(fixes(a,b),[]);
});
test('Only single explicit return links can produce material and diameter comparisons',()=>{
  const a = row('010',pipe('011'));
  const b = row('011',pipe('010',{material:'RCP',diameter_in:18}));
  assert.deepEqual(check(a,b).map(x=>x.field),['.p-dia','.p-mat']);
  assert.deepEqual(fixes(a,b),[]);
  b.pipes.push(pipe('010'));
  assert.deepEqual(check(a,b).map(x=>x.field),['.p-to']);
  assert.match(check(row('010',pipe('010')))[0].reason,/own structure/);
  assert.match(check(row('010',pipe('10')))[0].reason,/No imported/);
});
test('Only suggest REVIEW for a conflict and never supply a depth',()=>{
  const a = row('3389',pipe(''));
  for (const status of ['NO','CNA','CNL','NOT_FOUND']) {
    a.dip_status=status;
    assert.deepEqual(fixes(a),[{'#editDipStatus':'REVIEW'}]);
  }
  a.dip_status='YES';
  a.pipes[0].dip=null;
  assert.deepEqual(check(a).map(x=>x.field),['.p-dip']);
  assert.deepEqual(fixes(a),[]);
  assert.deepEqual(check(row('3389',pipe('',{dip:-2,diameter_in:0,leader_direction_deg:-50}))).map(x=>x.field),
      ['.p-dip','.p-dia','.p-leader']);
});
test('Recheck after a new snapshot, including previously accepted records',()=>{
  const a = {...row('010',pipe('011')),review_state:'ACCEPTED'};
  const b = row('011',pipe(''));
  const first = scan([a,b]);
  assert.deepEqual([...first.flagged],[a]);
  assert.equal(scan([a,row('011',pipe('010'))]).flagged.size,0);
});
