const test = require('node:test'), assert=require('node:assert/strict'), fs=require('node:fs'),vm=require('node:vm');
function setup() {
 const win={}, map={}, calls=[];
 const $=key => map[key]??={dataset:{},removeAttribute(){},value:'',files:[],classList:{contains:()=>true}};
 const state={project_context:{project_id:'abc'},settings:{}, job:{}, review_counts:{},status_counts:{}, survey_count:0,page_count:0, result_count:0};
 const ctx={state,window:win,$,startAnalysis(){},closeModal(){calls.push('close')},toast(){},filteredResults:()=>ctx.rows,openResultReview(id){calls.push(id)},confirm:()=>false};
 vm.runInNewContext(fs.readFileSync(require('node:path').join(__dirname,'../fieldbook_sync/static/guide.js'),'utf8'),ctx);
 return {g:win.fieldGuide,ctx,calls,state,$};
}
test('Follow all six stages and distinguish stale completion after reimport',()=>{
 const {g,state,$}=setup();
 for(const [step,data] of [
 [0,{}],[1,{selected_profile:'demo'}],[2,{survey_count:1}],[3,{page_count:1,job:{complete:true}}],
 [4,{result_count:5,review_counts:{ACCEPTED:3,EDITED:2}}],[5,{review_counts:{ACCEPTED:4,REJECTED:1}}]
 ]){Object.assign(state,data);g.render();assert.equal($('#guideSteps').dataset.step,step);}
 $('#surveyFiles').files=[{name:'new.csv'}];g.render();assert.equal($('#guideSteps').dataset.step,1);assert.ok($('#analyzeBtn').disabled);assert.equal(g.begin(),false);
});
test('Zero depth is present and blank depth is missing',()=>{
 const {g,$}=setup();$('#focusFilter').value='dips';
 for(const [dip,expected] of [[0,false],[3.65,false],[null,true],['',true]])assert.equal(g.matches({pipes:[{dip}]}),expected);
});
test('Exceptions include pipe flags, missing records and uncertain dip status',()=>{
 const {g,$}=setup();$('#focusFilter').value='issues';
 for(const row of [{pipes:[{qc_flags:['CHECK']}]},{status:'NOT_FOUND'},{qa_needs_review:true},{dip_status:'REVIEW'}])assert.equal(g.matches(row),true);
 assert.equal(g.matches({status:'YES',pipes:[]}),false)
});
test('Filtered advancement and reassignment skip accepted, rejected and unrelated rows',async()=>{
 const {g,ctx,calls}=setup();
 ctx.rows=['a','b','c','d','e','new'].map((point_id,i)=>({point_id,review_state:['EDITED','ACCEPTED','REJECTED','ACCEPTED','UNREVIEWED','EDITED'][i]}));
 await g.advance(['a','b','c','d','e'],'b','b');assert.deepEqual(calls,['e']);
 await g.advance(['a','b','c','d','e'],'e','e');assert.deepEqual(calls,['e','a']);
 await g.advance(['a','b','c','d','e'],'a','e');assert.deepEqual(calls,['e','a','close']);
});
test('A running analysis cannot be duplicated or accepted',()=>{
 const {g,state}=setup();state.job.running=true;assert.equal(g.lock(),false);assert.equal(g.begin(),false);
});
