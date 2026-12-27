'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const path = require('node:path');
const fs = require('node:fs');
const ctx = {};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../fieldbook_sync/static/fieldbook-sketch.js'),'utf8'),ctx);
const {bearing,ray,drawing} = ctx.fieldBookSketch;
const near = (a,b) => assert.ok(Math.abs(a-b) < 1e-8, a + ' should equal ' + b);
const grid = {status:'calculated',basis:'projected_grid',calculated_deg:78.690068};

test('north-up clockwise angles start at the structure rim and reach the right quadrant', () => {
  for (const [angle,x,y] of [[0,0,-1],[90,1,0],[180,0,1],[270,-1,0],[360,0,-1]]) {
    const {start,end} = ray(angle);
    near(start.x,130+57*x); near(start.y,130+57*y);
    near(end.x,130+106*x); near(end.y,130+106*y);
  }
  assert.ok(ray(130).end.x>130 && ray(130).end.y>130);
  for (let a=0; a<360; a+=0.25) {
    const {start,end} = ray(a);
    near(Math.hypot(start.x-130,start.y-130),57);
    near((Math.atan2(end.x-130,130-end.y)*180/Math.PI+360)%360,a);
  }
});
test('explicit 0 and 360 stay valid and a written angle takes precedence over the calculated angle', () => {
  for (const a of [0,'0','360','130','130.125','007','.5']) {
    const r = bearing(a,false,grid);
    assert.equal(r.source,'written');
    assert.equal(r.degrees,Number(a));
  }
  assert.equal(bearing('',false,grid).degrees,78.690068);
  assert.equal(bearing(null,false,{...grid,basis:'local_grid',calculated_deg:0}).label,'Local grid');
});
test('out-of-range, incomplete and four-digit inputs are never plotted or silently replaced', () => {
  for (const a of ['3394','0130','0000','1e2','-1','360.1','NaN','Infinity','<img>']) {
    const r = bearing(a,false,grid);
    assert.equal(r.source,'invalid');
    assert.equal(ray(r.degrees),null);
  }
  assert.equal(bearing('',true,grid).source,'invalid');
  for (const g of [null,{...grid,status:'duplicate_target'},{...grid,basis:'unknown_crs'},
    {...grid,calculated_deg:null},{...grid,calculated_deg:Infinity},{...grid,calculated_deg:361}]) {
    assert.equal(bearing('',false,g).source,'missing');
  }
});
test('multiple pipes retain their numbers and exact azimuths, even for coincident lines', () => {
  const readings = [bearing(''),bearing('130'),bearing('',false,grid),bearing('130'),bearing('3394')];
  const svg = drawing(readings,3);
  assert.equal((svg.match(/class="fb-ray"/g)||[]).length,3);
  assert.equal((svg.match(/class="fb-marker"/g)||[]).length,2);
  assert.match(svg,/fb-marker" data-pipe-number="4" data-source="written" data-active="true"/);
  assert.match(svg,/fb-ray" data-pipe-number="3" data-source="grid"/);
  assert.doesNotMatch(svg,/data-pipe-number="[15]"/);
  assert.equal(drawing([], -1),'');
});
