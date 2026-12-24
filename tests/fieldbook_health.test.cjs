const test = require('node:test');
const assert = require('node:assert/strict');
require('../surveysync/static/project-health.js');
const {summarize,enter} = globalThis.projectHealth;
function sample() {
  return {points:2,issues:{},book:{results:2,accepted:2,rejected:0,pending:0},
    checks:[{code:'HEALTH_CRS',name:'crs',status:'PASS'}],
    delivery:{enforced:false,checks:{coordinate_context:true,report_present:false},
      required:{coordinate_context:true,report_present:false}}};
}

test('only required delivery checks count, and enforcement changes priority',()=>{
  const d=sample();
  const ok=summarize(d);
  assert.deepEqual([ok.passed,ok.total,ok.blocks,ok.headline],[1,1,0,'No open checks']);
  d.delivery.required.report_present=true;
  assert.equal(summarize(d).total,2);
  assert.equal(summarize(d).blocks,0);
  d.delivery.enforced=true;
  assert.equal(summarize(d).blocks,1);
  assert.equal(summarize(d).tasks[0].to,'workflow');
});

test('empty, busy and missing evidence never show an all-clear',()=>{
  for (const override of [{points:0,book:{}},{book:null},{book:{running:true}},
    {book:{failed:true}},{book:{pages:1}},{delivery:null},{checks:[]},
    {checks:[{name:'test',status:'SKIP'}]}]) {
    assert.equal(summarize({...sample(),...override}).headline,'Checks incomplete');
  }
});

test('blocking checks lead to controls before a pending field review',()=>{
  const d=sample();
  d.book={results:2,pending:1,examples:['3394'],unmatched:1,connections:1};
  d.checks.push({status:'ERROR',code:'HEALTH_CONTROL_FAILURES',name:'control_failures',examples:['A']});
  assert.deepEqual(summarize(d).tasks.map(t=>t.to),['control','todo','unmatched','map']);
});

test('late preview from another project cannot overwrite the current card', async()=>{
  const node={dataset:{},replaceChildren(){}};
  const old={root:'a',project_id:'p'}, next={root:'b',project_id:'p'};
  globalThis.$=()=>node;
  globalThis.activeView='dashboard';
  globalThis.statusData={project:old};
  globalThis.esc=String;
  let resolve;
  globalThis.api=()=>new Promise(r=>{resolve=r});
  const request=enter('dashboard',old);
  statusData.project=next;
  globalThis.api=async()=>({...sample(),...next});
  await enter('dashboard',next);
  assert.equal(node.dataset.tone,'good');
  resolve({...sample(),...old,delivery:null});
  await request;
  assert.equal(node.dataset.tone,'good');
  globalThis.api=async()=>{throw Error('offline')};
  await enter('dashboard',next);
  assert.match(node.innerHTML,/Retry/);
});
