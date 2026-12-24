const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const controls = {'#onlyManholes':{checked:false},'#exactPoint':{value:''}};
const box = {window:{}, $:id=>controls[id]};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../fieldbook_sync/static/local-tools.js'),'utf8'),box);
const {parseQuestion,reciprocalIssues,matchQuery,configuration,recommendation} = box.window.fieldTools;
test('Search accepts common review requests and keeps leading zeros',()=>{
  assert.equal(parseQuestion('Show me all manholes missing dips.').focus,'dips');
  assert.equal(parseQuestion('Show me all manholes missing dips.').manholes,true);
  assert.equal(parseQuestion("Find pipes that don't have matching reciprocal connections.").focus,'reciprocal');
  assert.equal(parseQuestion('Which structures are missing page evidence?').focus,'photos');
  assert.equal(parseQuestion('Find point 003394').point,'003394');
  assert.equal(parseQuestion('QC flags').focus,'issues');
  for (const unknown of ['delete point 3394','export all unreviewed','upload this book','accept every point','']) {
    assert.equal(parseQuestion(unknown),null);
  }
});
test('Reciprocal check uses full results and exact endpoints, not the current view',()=>{
  const row = (point_id,to) => ({point_id,pipes:to.map(connected_point_id=>({connected_point_id}))});
  const rows = [row('3389',['3394']),row('3394',['3389']),row('03',['3']),row('4',['4']),row('5',[null]),row('6',['8']),row('8',[])];
  assert.deepEqual([...reciprocalIssues(rows)],['03','4','6']);
  controls['#exactPoint'].value='3389';
  assert.equal(rows.filter(matchQuery(rows,'reciprocal')).length,0);
  controls['#exactPoint'].value='';
});
test('Setup recommends only verified local processing',()=>{
  const ai = {automatic_plan:{effective_provider:'hybrid'},no_cloud_fallback:true,ollama:{models:['qwen3-vl:2b-instruct']}};
  const hardware={nvidia_vram_gb:4};
  const paddle={installed:true,bridge_ready:true,verified:true};
  assert.equal(recommendation(ai,paddle,hardware).provider,'auto');
  assert.equal(recommendation(ai,paddle,hardware).small,true);
  assert.equal(recommendation(ai,{...paddle,verified:false},hardware).provider,'manual');
  assert.equal(recommendation({...ai,ollama:{models:['text-only']}},paddle,hardware).provider,'paddle');
  assert.equal(recommendation({...ai,no_cloud_fallback:false},paddle,hardware).provider,'paddle');
  assert.equal(recommendation({}, {}, {}).provider,'manual');
});
test('No credentials are copied and incomplete or cloud settings are refused',()=>{
  const all = new Proxy({},{get:(_,k)=>k==='rod_bust_enabled'?false:'preserved'});
  const p = configuration(all,'auto');
  assert.equal(p.rod_bust_enabled,false);
  assert.equal(p.status_rule,'preserved');
  assert.equal(p.ollama_profile,'auto');
  assert.equal(p.performance_mode,'auto');
  assert.equal(Object.keys(p).some(k=>/key|secret|token|password/.test(k)),false);
  assert.throws(()=>configuration(all,'openai'));
  assert.throws(()=>configuration({},'manual'));
});
