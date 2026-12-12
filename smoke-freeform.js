import assert from 'node:assert/strict';
import fs from 'node:fs';
import {session} from './client.js';

await session('nx10',async ({execute})=>{
  const poles = [0,10,20].map(y=>[0,10,20].map(x=>[x,y,x===10 && y===10 ? 7 : 2]));
  const bottom = poles.map(row=>row.map(([x,y])=>[x,y,0]));
  const offset = poles.map(row=>row.map(([x,y,z])=>[x+40,y,z]));
  const mixed = await execute('freeform',{features:[
    {type:'surface',name:'Canopy',poles:offset},
    {type:'skin',name:'Cover',layers:[bottom,poles]}
  ],step:true});
  assert.equal(mixed.result.geometry.solids,1);
  assert.equal(mixed.result.geometry.sheets,1);
  const sheet = await execute('freeform',{features:[{type:'surface',name:'Patch',poles}],step:true});
  assert.equal(sheet.result.geometry.solids,0);
  assert.equal(sheet.result.geometry.sheets,1);
  const block = {type:'block',origin:[0,0,0],size:[20,20,10]};
  const overlap = await execute('freeform',{features:[
    {...block,name:'First'}, {...block,name:'Second',origin:[10,10,5]}
  ]});
  assert.deepEqual(overlap.result.geometry.interference,[['First','Second']]);
  const {result} = await execute('mouse',{step:true});
  assert.equal(result.geometry.solids,12);
  assert.equal(result.geometry.sheets,0);
  assert.deepEqual(result.geometry.interference,[]);
  assert.equal(fs.readFileSync(result.step,'ascii').match(/MANIFOLD_SOLID_BREP\s*\(/g)?.length,12);
  const reopened = await execute('inspect',{part:result.part});
  assert.equal(reopened.result.summary.match(/solid=True/g)?.length,12);
});
