import test from 'node:test';
import assert from 'node:assert/strict';
import {session} from './client.js';

test('NX MCP handshake, schema and validation without a license',async ()=>{
  delete process.env.NX_TRUSTED_JOURNALS;
  await session('nx10',async ({call,client})=>{
    const names = (await client.listTools()).tools.map(t=>t.name);
    assert.deepEqual(names.sort(), ['nx10_create','nx10_info','nx10_inspect','nx10_job']);
    assert.equal((await call('info')).customJournals,false);
    await assert.rejects(call('job',{id:'../'}));
    await assert.rejects(call('inspect',{part:'part.prt'}));
    const block = {type:'block',origin:[0,0,0],size:[1,1,1],op:'cut'};
    await assert.rejects(call('create',{features:[block]}),/First feature/);
    await assert.rejects(call('create',{features:[{...block,op:'new',size:[1,0,2]}]}));
    await assert.rejects(call('create',{features:[{...block,op:'new',origin:[1,2,'x']}]}));
    assert.deepEqual((await call('info')).active,[]);
  });
});
