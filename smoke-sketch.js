import assert from 'node:assert/strict';
import fs from 'node:fs';
import {session} from './client.js';

const plate=JSON.parse(fs.readFileSync(new URL('./plate.json',import.meta.url),'utf8'));
await session('nx10',async ({execute})=>{
  const {result:base} = await execute('sketch',plate);
  assert.match(base.summary,/faces=10\b/);
  assert.equal(base.history.filter(line=>line.includes('WellConstrained dof=0')).length,2);
  assert.equal(base.history.filter(line=>line.includes('Extrude parents=')).length,2);
  const original=fs.readFileSync(base.part);
  const changes = [{name:'Plate_W',value:220},{name:'Plate_H',value:110},
    {name:'A1_D',value:12},{name:'Base_End',value:18}];
  const {result:edited}=await execute('edit_dimensions',{part:base.part,changes,step:true});
  assert.notEqual(edited.part,base.part);
  assert.deepEqual(fs.readFileSync(base.part),original);
  assert.match(edited.summary,/Bounds: 0 0 0 to 220 110 18/);
  assert.match(edited.summary,/faces=10\b/);
  for (const x of [15,205]) for (const y of [15,95])
    assert.ok(edited.history.includes('Circle '+x+' '+y+' 0 D=12'));
  const reopened=await execute('inspect',{part:edited.part});
  assert.equal(reopened.result.summary,edited.summary);
  const ring=await execute('sketch',{steps:[
    {type:'revolve',name:'Ring',op:'new',plane:'XZ',axis:'V',
      profiles:[{type:'rectangle',name:'Band',origin:[15,0],size:[10,20]}]},
    {type:'extrude',name:'Bore',op:'cut',plane:'YZ',start:-40,end:40,
      profiles:[{type:'circle',name:'Hole',center:[0,10],diameter:3}]}
  ]});
  assert.match(ring.result.summary,/faces=6\b/);
  const boss=await execute('sketch',{steps:[
    {type:'extrude',name:'Body',op:'new',end:15,
      profiles:[{type:'polygon',name:'Outline',points:[[0,0],[60,0],[70,25],[35,40],[0,30]]}]},
    {type:'extrude',name:'Boss',op:'add',start:'Body_End',end:'Body_End+5',
      profiles:[{type:'circle',name:'Post',center:[20,20],diameter:8}]}
  ]});
  assert.match(boss.result.summary,/faces=9\b/);
});
