import {z} from 'zod';
import {id,pair,literal,quoted,sketchInput,compileSketch} from './sketch.js';

const vector = z.array(z.number().min(-1e6).max(1e6)).length(3);
const ids = z.array(id).min(2).max(24);
const spline = z.strictObject({
  name:id, plane:z.enum(['XY','XZ','YZ']), offset:z.number().min(-1e6).max(1e6).default(0),
  poles:z.array(pair).min(4).max(24)
});
const operation = z.discriminatedUnion('type',[
  z.strictObject({type:z.literal('loft'),name:id,sections:ids}),
  z.strictObject({type:z.literal('mesh'),name:id,sections:ids,cross:ids}),
  z.strictObject({type:z.literal('sweep'),name:id,sections:z.array(id).min(1).max(24),guides:z.array(id).min(1).max(3)}),
  z.strictObject({type:z.literal('bridge'),name:id,first:id,second:id,firstNear:vector,secondNear:vector}),
  z.strictObject({type:z.literal('sew'),name:id,sheets:ids}),
  z.strictObject({type:z.literal('trim'),name:id,sheet:id,boundary:id,keep:vector,direction:vector}),
  z.strictObject({type:z.literal('thicken'),name:id,sheet:id,wall:z.number().min(-1e5).max(1e5)})
]);
export const surfaceInput = {
  sketches:z.array(spline).min(2).max(32),
  operations:z.array(operation).min(1).max(32),
  finish:sketchInput.steps.optional(),
  step:z.boolean().default(false)
};

const array = names => 'New String(){'+names.map(quoted).join(',')+'}';
const point = xyz => 'New Point3d('+xyz.map(literal).join(',')+')';

export function compileSurface({sketches,operations,finish}) {
  const lines=[], names=new Set(), curves=new Set(), sheets=new Set();
  function reserve(name) {
    if (names.has(name.toUpperCase())) throw Error('Duplicate name: '+name);
    names.add(name.toUpperCase());
    return quoted(name);
  }
  function take(pool,ref) {
    if (!pool.delete(ref)) throw Error('Missing or already used '+(pool===curves?'sketch: ':'sheet: ')+ref);
    return quoted(ref);
  }
  function sections(refs) {
    for (const ref of refs) take(curves,ref);
    return array(refs);
  }
  for (const s of sketches) {
    const name=reserve(s.name);
    if (Math.hypot(s.poles[0][0]-s.poles.at(-1)[0],s.poles[0][1]-s.poles.at(-1)[1])<.001)
      throw Error('Only open splines are supported: '+s.name);
    for (let i=1;i<s.poles.length;i++) {
      const [x,y]=s.poles[i], [a,b]=s.poles[i-1];
      if (Math.hypot(x-a,y-b)<.001) throw Error('Repeated spline pole in '+s.name);
    }
    const xy=s.poles.flat().map(literal).join(',');
    lines.push('beginProfile('+[name,quoted(s.plane),literal(s.offset)].join(',')+')',
      'splineProfile('+name+',New Double(){'+xy+'})','finishProfile('+name+')');
    curves.add(s.name);
  }
  for (const op of operations) {
    const name=reserve(op.name);
    const emit=(method,...args)=>lines.push(method+'('+[name,...args].join(',')+')');
    switch (op.type) {
      case 'loft': emit('loft',sections(op.sections)); break;
      case 'mesh': emit('meshSurface',sections(op.sections),sections(op.cross)); break;
      case 'sweep': emit('sweepSurface',sections(op.sections),sections(op.guides)); break;
      case 'bridge':
        if (!sheets.has(op.first) || !sheets.has(op.second) || op.first===op.second)
          throw Error('Bridge needs two existing sheets');
        emit('bridge',quoted(op.first),point(op.firstNear),quoted(op.second),point(op.secondNear));
        break;
      case 'sew':
        for (const ref of op.sheets) take(sheets,ref);
        emit('joinSheets',array(op.sheets));
        break;
      case 'trim':
        if (!Math.hypot(...op.direction)) throw Error('Missing trim direction');
        emit('trimSurface',take(sheets,op.sheet),take(curves,op.boundary),point(op.keep),
          'New Vector3d('+op.direction.map(literal).join(',')+')');
        break;
      case 'thicken':
        if (Math.abs(op.wall)<.001) throw Error('Minimum wall thickness is 0.001 mm');
        if (op!==operations.at(-1) || sheets.size!==1) throw Error('Thicken the final sheet only');
        emit('thicken',take(sheets,op.sheet),literal(op.wall));
        continue;
    }
    sheets.add(op.name);
  }
  if (curves.size) throw Error('Unused sketch: '+[...curves].join(', '));
  if (finish) {
    if (operations.at(-1).type!=='thicken') throw Error('Finish requires a thickened solid');
    for (const step of finish) {
      reserve(step.name);
      step.profiles.forEach(p=>reserve(p.name));
    }
    lines.push(compileSketch(finish,true));
  }
  return lines.join('\n            ');
}
