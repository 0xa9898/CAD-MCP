import test from 'node:test';
import assert from 'node:assert/strict';
import {freeformInput,compileFreeform} from './freeform.js';
import {mouseFeatures} from './mouse.js';

const compile = features => compileFreeform(freeformInput.features.parse(features));
test('rectangular pole lattice generates six oriented patches without changing input',()=>{
  const layers = [0,1,2,3].map(z=>[0,1].map(y=>[0,1,2].map(x=>[x,y,z])));
  const original = structuredClone(layers);
  const {data,solids,sheets} = compile([{type:'skin',name:'Shell',layers}]);
  assert.deepEqual(layers,original);
  assert.equal(solids,1);
  assert.equal(sheets,0);
  const lines = data.trim().split('\n').slice(1);
  assert.deepEqual(lines.filter((_,i)=>i%2===0), ['3 2','3 2','3 4','2 4','3 4','2 4']);
  assert.deepEqual(lines[1].split(' ').slice(0,4).map(Number),[0,1,0,1]);
  assert.deepEqual(lines[3].split(' ').slice(0,4).map(Number),[0,0,3,1]);
});

test('booleans consume their tools and preserve the target color',()=>{
  const base = {type:'block',name:'Main',origin:[0,0,0],size:[2,2,2],color:[0,1,0]};
  const tool = {...base,name:'Tool',color:[1,0,0]};
  const cut = {type:'cut',target:'main',tool:'Tool',results:['Main']};
  assert.match(compile([base,tool,cut]).data,/cut main 0,1,0 Tool Main/);
  assert.throws(()=>compile([base,tool,cut,cut]),/distinct/);
  assert.throws(()=>compile([base,tool,{...cut,results:['a','A']}]),/Duplicate/);
});

test('mouse preset compiles through the ordinary feature schema',()=>{
  for (const scale of [.5,1,2]) {
    const features=mouseFeatures(scale);
    const {solids,sheets} = compile(features);
    assert.equal(solids,12);
    assert.equal(sheets,0);
    assert.equal(features.find(f=>f.name==='Wheel').diameter,16*scale);
  }
});
