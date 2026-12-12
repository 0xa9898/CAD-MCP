import {z} from 'zod';

const name = z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,29}$/);
const xyz = z.array(z.number().min(-1e6).max(1e6)).length(3);
const mm = z.number().min(0.001).max(1e6);
const rgb = z.array(z.number().min(0).max(1)).length(3);
const grid = z.array(z.array(xyz).min(2).max(64)).min(2).max(64);
const body = {name, color:rgb.optional()};
const primitive = {...body, fillet:mm.optional()};
const feature = z.discriminatedUnion('type', [
  z.strictObject({...body, type:z.literal('surface'), poles:grid}),
  z.strictObject({...body, type:z.literal('skin'), layers:z.array(grid).min(2).max(32)}),
  z.strictObject({...primitive, type:z.literal('block'), origin:xyz, size:z.array(mm).length(3)}),
  z.strictObject({...primitive, type:z.literal('cylinder'), origin:xyz,
    height:mm, diameter:mm, axis:z.enum(['X','Y','Z'])}),
  z.strictObject({type:z.literal('cut'), target:name, tool:name, results:z.array(name).min(1).max(16)})
]);

export const freeformInput = {
  features:z.array(feature).min(1).max(150),
  step:z.boolean().default(false)
};

// Each patch uses clamped uniform knots. Reverse alternate edges so that the
// six boundary patches of the control lattice have consistent orientations.
function boundary(layers) {
  const reverse = list => list.slice().reverse();
  const sides = [reverse(layers[0]), layers.at(-1)];
  for (const i of [0,-1]) {
    sides.push((i === 0 ? layers : reverse(layers)).map(g => g.at(i)));
    sides.push((i === 0 ? reverse(layers) : layers).map(g => g.map(row => row.at(i))));
  }
  return sides;
}

const vec = v => v.map(x => x.toFixed(8)).join(' ');
const axes = {X:'1 0 0', Y:'0 1 0', Z:'0 0 1'};

// Only data crosses the journal boundary. Never splice caller text into VB.
export function compileFreeform(features) {
  const bodies = new Map();
  const lines = [];
  let count = 0;
  function register(id, kind, color) {
    const key = id.toUpperCase();
    if (bodies.has(key)) throw Error('Duplicate body: ' + id);
    bodies.set(key, {kind,color});
    if (bodies.size > 32) throw Error('At most 32 simultaneous bodies');
  }
  for (const f of features) {
    if (f.type === 'cut') {
      const target = f.target.toUpperCase(), tool = f.tool.toUpperCase();
      if (target === tool || [target,tool].some(id => bodies.get(id)?.kind !== 'solid'))
        throw Error('Cut needs two distinct existing solids');
      const {color} = bodies.get(target);
      bodies.delete(target);
      bodies.delete(tool);
      for (const id of f.results) register(id,'solid',color);
      lines.push(['cut',f.target,color,f.tool,...f.results].join(' '));
      continue;
    }
    const color = (f.color ?? [0.72,0.78,0.84]).join(',');
    register(f.name, f.type === 'surface' ? 'sheet' : 'solid',color);
    const cmd = [f.type,f.name,color];
    if (f.type === 'surface' || f.type === 'skin') {
      const layers = f.layers ?? [f.poles];
      const h = layers[0].length, w = layers[0][0].length;
      if (layers.some(g => g.length !== h || g.some(row => row.length !== w)))
        throw Error(f.name + ': all pole grids must be rectangular and equally sized');
      count += w*h*layers.length;
      if (count > 50000) throw Error('At most 50000 control points per job');
      lines.push(cmd.join(' '));
      for (const patch of f.layers ? boundary(layers) : layers) {
        lines.push(patch[0].length + ' ' + patch.length);
        lines.push(patch.flat().map(p => vec(p) + ' 1').join(' '));
      }
    } else {
      if (f.type === 'block') lines.push(cmd.join(' '),vec(f.origin),vec(f.size));
      else lines.push([...cmd,vec([f.height,f.diameter])].join(' '),vec(f.origin),axes[f.axis]);
      if (f.fillet) lines.push(['round',f.name,color,vec([f.fillet])].join(' '));
    }
  }
  const sheets = [...bodies.values()].filter(b => b.kind === 'sheet').length;
  return {data:lines.join('\n')+'\n', sheets, solids:bodies.size-sheets};
}
