import assert from 'node:assert/strict';
import fs from 'node:fs';
import {session} from './client.js';

const shell=JSON.parse(fs.readFileSync(new URL('./mouse-shell.json',import.meta.url),'utf8'));
function checkShell(result) {
  assert.deepEqual(result.visible,{solids:1,sheets:0});
  assert.match(result.summary,/solid=True faces=22\b/);
  const history=result.history;
  assert.equal(history.filter(row=>/^Sketch .* WellConstrained dof=0$/.test(row)).length,12);
  assert.equal(history.filter(row=>row.includes('DatumPlaneFeature')).length,9);
  assert.ok(history.includes('Feature Crown ThroughCurves parents=9'));
  assert.ok(history.includes('Feature Shell Thicken parents=1'));
  assert.equal(history.filter(row=>row.includes('Extrude parents=2')).length,3);
  return Number(history.find(row=>row.startsWith('Envelope ')).split(' ')[3]);
}
const spline=(name,plane,offset,poles)=>({name,plane,offset,poles});
const a=spline('A','XZ',0,[[-20,5],[-10,20],[10,20],[20,5]]);
const b=spline('B','XZ',30,[[-20,5],[-10,25],[10,25],[20,5]]);
const side=[[0,5],[10,6],[20,6],[30,5]];
await session('nx10',async ({execute})=>{
  const {result:base}=await execute('surface',shell);
  const original=fs.readFileSync(base.part);
  const height=checkShell(base);
  const {result:edited}=await execute('edit_dimensions',{part:base.part,step:true,changes:[
    {name:'Palm_4_Y',value:51},{name:'Rear_Offset',value:-32},{name:'Shell_Wall',value:1.8}
  ]});
  assert.notEqual(edited.part,base.part);
  assert.deepEqual(fs.readFileSync(base.part),original);
  assert.ok(checkShell(edited)>height+2);
  assert.ok(edited.history.some(row=>/^Expression dim_Shell_Wall=.* value=1\.8$/.test(row)));
  assert.ok(edited.history.includes('Pole SK_PALM 4 -7.00000 -15.00000 51.00000'));
  assert.ok(edited.history.includes('Pole SK_REAR 1 -34.00000 -32.00000 14.00000'));
  const reopened=await execute('inspect',{part:edited.part});
  assert.match(reopened.result.summary,/solid=True faces=22\b/);
  const {result:grid}=await execute('surface',{step:true,sketches:[
    a,b,spline('L','YZ',-20,side),spline('R','YZ',20,side),
    spline('Sec','XZ',0,[[40,5],[50,8],[60,8],[70,5]]),
    spline('Rail','YZ',40,[[0,5],[10,6],[20,7],[35,5]])
  ],operations:[
    {type:'mesh',name:'Grid',sections:['A','B'],cross:['L','R']},
    {type:'sweep',name:'Path',sections:['Sec'],guides:['Rail']}
  ]});
  assert.deepEqual(grid.visible,{solids:0,sheets:2});
  assert.ok(grid.history.includes('Feature Grid ThroughCurveMesh parents=4'));
  assert.ok(grid.history.includes('Feature Path Swept parents=2'));
  const {result:trimmed}=await execute('surface',{step:true,sketches:[
    a,b,spline('C','XZ',50,b.poles),spline('D','XZ',80,a.poles),
    spline('Cut','XY',0,[[-25,12],[-12,12],[10,12],[25,12]])
  ],operations:[
    {type:'loft',name:'One',sections:['A','B']},
    {type:'loft',name:'Two',sections:['C','D']},
    {type:'bridge',name:'Span',first:'One',firstNear:[0,30,5],second:'Two',secondNear:[0,50,5]},
    {type:'sew',name:'Joined',sheets:['One','Span','Two']},
    {type:'trim',name:'Trimmed',sheet:'Joined',boundary:'Cut',keep:[-20,2,5],direction:[0,0,1]}
  ]});
  assert.deepEqual(trimmed.visible,{solids:0,sheets:1});
  for (const name of ['Span','Joined','Trimmed'])
    assert.ok(trimmed.history.some(row=>row.startsWith('Feature '+name+' ')));
  assert.ok(trimmed.history.some(row=>/^Envelope 40\.00000 12\.00000 /.test(row)));
});
