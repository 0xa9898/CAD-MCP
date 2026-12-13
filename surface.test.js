import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {z} from 'zod';
import {surfaceInput,compileSurface} from './surface.js';

const schema=z.strictObject(surfaceInput);
const a={name:'A',plane:'XZ',poles:[[-10,0],[-5,3],[5,5],[10,0]]};
const b={...a,name:'B',offset:-20};
const loft={name:'Top',type:'loft',sections:['A','B']};
const wall={name:'Shell',type:'thicken',sheet:'Top',wall:-2};
const compile=(operations=[loft],sketches=[a,b],finish)=>
  compileSurface(schema.parse({sketches,operations,finish}));

test('native spline sketches precede their sheet and signed wall',()=>{
  const code=compile([loft,wall]);
  assert.ok(code.includes('beginProfile("A","XZ",0.00000000)'));
  assert.ok(code.includes('beginProfile("B","XZ",-20.00000000)'));
  assert.ok(code.includes('loft("Top",New String(){"A","B"})'));
  assert.ok(code.endsWith('thicken("Shell","Top",-2.00000000)'));
});

test('invalid and closed splines cannot enter a journal',()=>{
  for (const change of [{poles:a.poles.slice(1)}, {name:'A"'}, {plane:'UV'}, {offset:Infinity}, {script:'code'}])
    assert.throws(()=>compile([loft],[{...a,...change},b]),z.ZodError);
  assert.throws(()=>compile([loft],[{...a,poles:[...a.poles,a.poles[0]]},b]),/open splines/);
  assert.throws(()=>compile([loft],[{...a,poles:[...a.poles,a.poles[3]]},b]),/Repeated/);
});

test('reject conflicting labels, invalid references and incomplete operations',()=>{
  assert.throws(()=>compile([{...loft,name:'a'}]),/Duplicate/);
  assert.throws(()=>compile([{...loft,sections:['A','A']}]),/already used/);
  assert.throws(()=>compile([loft],[a,b,{...a,name:'C'}]),/Unused/);
  assert.throws(()=>compile([loft,{...wall,sheet:'Missing'}]),/Missing/);
  assert.throws(()=>compile([loft,{...wall,wall:0}]),/thickness/);
  assert.throws(()=>compile([loft,wall,loft]),/final sheet/);
  const trim={type:'trim',name:'Trim',sheet:'Top',boundary:'C',keep:[0,0,1],direction:[0,0,0]};
  assert.throws(()=>compile([loft,trim],[a,b,{...a,name:'C'}]),/direction/);
});

test('mouse shell cuts are associative finish operations on a thickened solid',()=>{
  const shell=schema.parse(JSON.parse(fs.readFileSync(new URL('./mouse-shell.json',import.meta.url))));
  const code=compileSurface(shell);
  assert.equal(code.match(/splineProfile\(/g).length,9);
  assert.ok(code.indexOf('beginProfile("Slot"')>code.indexOf('thicken('));
  assert.throws(()=>compile([loft],[a,b],shell.finish),/thickened/);
  assert.throws(()=>compile([loft,wall],[a,b],[{...shell.finish[0],op:'new'}]),/first step/);
});
