import {z} from 'zod';

export const id = z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,17}$/);
const number = z.number().min(-1e6).max(1e6);
export const pair = z.array(number).length(2);
const dimName = /^[A-Za-z][A-Za-z0-9_]{0,24}$/;
const length = z.union([number,z.string().max(55).regex(/^[A-Za-z][A-Za-z0-9_]*(?:[+-](?:[A-Za-z][A-Za-z0-9_]*|\d+(?:\.\d+)?))?$/)]);
const location = z.array(length).length(2);
const profile = z.discriminatedUnion('type',[
  z.strictObject({type:z.literal('rectangle'),name:id,origin:location,size:location}),
  z.strictObject({type:z.literal('circle'),name:id,center:location,diameter:length}),
  z.strictObject({type:z.literal('polygon'),name:id,points:z.array(pair).min(3).max(32)})
]);
const common = {
  name:id,plane:z.enum(['XY','XZ','YZ']).default('XY'),op:z.enum(['new','add','cut']),
  profiles:z.array(profile).min(1).max(24)
};
const step = z.discriminatedUnion('type',[
  z.strictObject({...common,type:z.literal('extrude'),start:length.default(0),end:length}),
  z.strictObject({...common,type:z.literal('revolve'),axis:z.enum(['U','V']),angle:z.number().min(.01).max(360).default(360)})
]);
export const sketchInput = {steps:z.array(step).min(1).max(32),step:z.boolean().default(false)};
export const editInput = {
  part:z.string().min(1),
  changes:z.array(z.strictObject({name:z.string().regex(dimName),value:number})).min(1).max(100),
  step:z.boolean().default(false)
};

export function literal(x) {
  if (!Number.isFinite(x) || Math.abs(x)>1e6 || (x!==0 && Math.abs(x)<1e-8))
    throw Error('Dimension out of range');
  return x.toFixed(8);
}

// Only serialize whitelisted names and numbers. References resolve to earlier
// dimensions, so expressions cannot inject code, call functions or form cycles.
export function quoted(s) {
  if (!/^[A-Za-z0-9_.+\-]*$/.test(s)) throw Error('Invalid dimension token');
  return '"'+s+'"';
}

export function compileSketch(steps,afterSolid=false) {
  const lines = [];
  const dims = new Map(), names = new Set();
  let curves = 0;
  function unique(name) {
    if (names.has(name.toUpperCase())) throw Error('Duplicate name: '+name);
    names.add(name.toUpperCase());
  }
  function resolve(x) {
    if (typeof x === 'number') return {value:x,formula:''};
    const [left,op,right] = x.split(/([+-])/);
    const lookup = key => {
      if (!dims.has(key)) throw Error('Unknown or forward dimension: '+key);
      return dims.get(key);
    };
    const a = lookup(left);
    const b = !op ? 0 : /^\d/.test(right) ? Number(right) : lookup(right);
    return {value:a+(op==='-' ? -b : b),formula:'dim_'+left+(op ? op+(/^\d/.test(right) ? literal(b) : 'dim_'+right) : '')};
  }
  function remember(label,d) {
    if (dims.has(label)) throw Error('Duplicate dimension: '+label);
    dims.set(label,d.value);
    return quoted(d.formula || literal(d.value));
  }
  for (const [i,s] of steps.entries()) {
    if ((i===0 && !afterSolid) !== (s.op==='new')) throw Error('Use new only for the first step');
    unique(s.name);
    const label=quoted(s.name);
    lines.push('beginProfile('+label+','+quoted(s.plane)+')');
    for (const p of s.profiles) {
      unique(p.name);
      const name=quoted(p.name);
      if (p.type==='polygon') {
        curves+=p.points.length;
        for (const [j,[x,y]] of p.points.entries()) {
          const next=p.points[(j+1)%p.points.length];
          if (Math.hypot(x-next[0],y-next[1])<.001) throw Error('Duplicate polygon vertex');
          if (x || y) {
            remember(p.name+'_'+(j+1)+'_X',{value:Math.abs(x)});
            remember(p.name+'_'+(j+1)+'_Y',{value:Math.abs(y)});
          }
        }
        lines.push('polygon('+name+',New Double(){'+p.points.flat().map(literal).join(',')+'})');
        continue;
      }
      const rect = p.type==='rectangle';
      curves+=rect ? 4 : 1;
      const values=(rect ? [...p.origin,...p.size] : [...p.center,p.diameter]).map(resolve);
      const [x,y]=values;
      if (values.slice(2).some(d=>d.value<.001)) throw Error('Size and diameter must be positive');
      const fixed = x.value===0 && y.value===0 && !x.formula && !y.formula;
      values.forEach((d,j)=>{
        if (j<2 && fixed) return;
        if (j<2 && d.formula && d.value<0) throw Error('Use positive dimension references for offsets');
        remember(p.name+'_'+['X','Y',rect?'W':'D','H'][j],{value:Math.abs(d.value)});
      });
      lines.push(p.type+'('+[name,...values.map(d=>literal(d.value)),...values.map(d=>quoted(d.formula))].join(',')+')');
    }
    if (curves>256) throw Error('At most 256 sketch curves');
    const args=[label,quoted(s.op)];
    if (s.type==='extrude') {
      const a=resolve(s.start), b=resolve(s.end);
      if (b.value-a.value<.001) throw Error('Extrusion end must exceed start');
      args.push(remember(s.name+'_Start',a),remember(s.name+'_End',b));
    } else {
      args.push(quoted(s.axis),quoted(literal(s.angle)));
    }
    lines.push(s.type+'('+args.join(',')+')');
  }
  return lines.join('\n            ');
}

export function compileChanges(changes) {
  const seen = new Set();
  return changes.map(({name,value})=>{
    if (seen.has(name.toUpperCase())) throw Error('Duplicate dimension: '+name);
    seen.add(name.toUpperCase());
    return 'change('+quoted(name)+','+quoted(literal(value))+')';
  }).join('\n            ');
}
