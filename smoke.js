import assert from 'node:assert/strict';
import {session} from './client.js';

await session('nx10',async ({call,execute})=>{
  console.log(await call('info'));
  const {result} = await execute('create',{features:[
    {type:'block',op:'new',origin:[0,0,0],size:[80,40,10]},
    {type:'cylinder',op:'cut',origin:[40,20,-1],axis:'Z',diameter:12,height:12}
  ],step:true});
  assert.match(result.summary,/faces=7\b/);
  assert.match(result.summary,/Bodies: 1\b/);
  const inspected = await execute('inspect',{part:result.part});
  assert.equal(inspected.result.summary,result.summary);
});
