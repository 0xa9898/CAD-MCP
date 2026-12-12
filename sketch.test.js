import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {compileChanges,compileSketch,sketchInput} from './sketch.js';

const {steps}=JSON.parse(fs.readFileSync(new URL('./plate.json',import.meta.url),'utf8'));
const compile = input=>compileSketch(sketchInput.steps.parse(input));

test('plate retains driving expressions for location, diameter and through cut',()=>{
  const code=compile(steps);
  assert.match(code,/dim_Plate_W-dim_A1_X/);
  assert.match(code,/dim_Plate_H-dim_A1_Y/);
  assert.equal(code.match(/dim_A1_D/g).length,3);
  assert.match(code,/dim_Base_End\+1/);
  assert.equal(code.match(/beginProfile/g).length,2);
  assert.equal(code.match(/extrude/g).length,2);
});

test('invalid profiles and dependency references are rejected before NX starts',()=>{
  const [base,cut]=steps;
  assert.throws(()=>compile([{...base,end:0}]),/end must exceed/);
  assert.throws(()=>compile([base,{...cut,op:'new'}]),/first step/);
  assert.throws(()=>compile([base,{...cut,end:'Plate_X'}]),/Unknown/);
  assert.throws(()=>compile([base,{...cut,name:'base'}]),/Duplicate/);
  assert.throws(()=>compile([{...base,profiles:[{type:'polygon',name:'Tri',points:[[0,0],[1,1],[0,0]]}]}]),/vertex/);
  assert.throws(()=>compileChanges([{name:'Base_End',value:15},{name:'base_end',value:19}]),/Duplicate/);
});

test('revolve defaults to 360 degrees, sketches default to XY',()=>{
  const code=compile([{type:'revolve',op:'new',name:'Ring',axis:'V',
    profiles:[{type:'rectangle',name:'Wall',origin:[5,0],size:[4,10]}]}]);
  assert.match(code,/beginProfile\("Ring","XY"\)/);
  assert.match(code,/revolve\("Ring","new","V","360\.00000000"\)/);
});
