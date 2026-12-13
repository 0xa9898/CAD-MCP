import test from 'node:test';
import assert from 'node:assert/strict';
import {session} from './client.js';

test('NX MCP handshake, schema and validation without a license',async ()=>{
  delete process.env.NX_TRUSTED_JOURNALS;
  await session('nx10',async ({call,client})=>{
    const names = (await client.listTools()).tools.map(t=>t.name);
    assert.deepEqual(names.sort(), ['nx10_create','nx10_edit_dimensions','nx10_freeform','nx10_info','nx10_inspect','nx10_job','nx10_mouse','nx10_sketch','nx10_surface']);
    assert.equal((await call('info')).customJournals,false);
    await assert.rejects(call('job',{id:'../'}));
    await assert.rejects(call('inspect',{part:'part.prt'}));
    const block = {type:'block',origin:[0,0,0],size:[1,1,1],op:'cut'};
    await assert.rejects(call('create',{features:[block]}),/First feature/);
    await assert.rejects(call('create',{features:[{...block,op:'new',size:[1,0,2]}]}));
    await assert.rejects(call('create',{features:[{...block,op:'new',origin:[1,2,'x']}]}));
    const sketch = {type:'extrude',op:'new',name:'Base',end:12,profiles:[
      {type:'circle',center:[0,0],diameter:12,name:'Disc'}
    ]};
    await assert.rejects(call('sketch',{steps:[{...sketch,op:'cut'}]}),/first step/);
    await assert.rejects(call('sketch',{steps:[{...sketch,end:'Missing_D'}]}),/Unknown/);
    await assert.rejects(call('sketch',{steps:[{...sketch,end:'Disc_D" & vbCrLf'}]}));
    await assert.rejects(call('edit_dimensions',{part:'x.prt',changes:[{name:'Bad"',value:1}]}));
    const poles = [[[0,0,0],[1,0,0]],[[0,1,0],[1,1,1]]];
    const surface = {type:'surface',name:'Patch',poles};
    const invalid = features => assert.rejects(call('freeform',{features}));
    await invalid([{...surface,name:'bad\nname'}]);
    await invalid([{...surface,poles:[poles[0],poles[1].concat([[2,1,0]])]}]);
    await invalid([{...surface,color:[1,2,3]}]);
    await invalid([{...surface,script:'file.vb'}]);
    await invalid([{type:'skin',name:'Test',layers:[poles,poles.concat([poles[0]])]}]);
    await invalid([surface,{...surface,name:'PATCH'}]);
    await invalid([surface,{type:'cut',target:'Patch',tool:'Other',results:['Cut']}]);
    await assert.rejects(call('mouse',{scale:0}));
    assert.deepEqual((await call('info')).active,[]);
  });
});
