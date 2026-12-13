import fs from 'node:fs';
import path from 'node:path';
import {compileFreeform,freeformInput} from './freeform.js';
import {sketchInput,editInput,compileSketch,compileChanges} from './sketch.js';
import {compileSurface,surfaceInput} from './surface.js';
import {mouseFeatures} from './mouse.js';
import {z} from 'zod';
import {serve, submit, localFile, required, tail} from './jobs.js';

const base = process.env.UGII_BASE_DIR || 'C:/Program Files/Siemens/NX 10.0';
const exe = path.join(process.env.UGII_ROOT_DIR || path.join(base,'UGII'),'run_journal.exe');
const settings = path.join(base,'STEP214UG','ugstep214.def');
const mm = z.number().min(0.001).max(1e6);
const coord = z.number().min(-1e6).max(1e6);
const xyz = z.array(coord).length(3);
const common = {origin:xyz, op:z.enum(['new','add','cut'])};
const shape = z.discriminatedUnion('type',[
  z.strictObject({...common,type:z.literal('block'),size:z.array(mm).length(3)}),
  z.strictObject({...common,type:z.literal('cylinder'),diameter:mm,height:mm,axis:z.enum(['X','Y','Z'])})
]);
const vec = v => 'New Double() {' + v.map(x=>x.toFixed(8)).join(',') + '}';
const length = x => '"' + x.toFixed(8) + '"';

function feature(s) {
  const sign = 'FeatureSigns.' + ({new:'Nullsign',add:'Positive',cut:'Negative'})[s.op];
  const args = sign + ', ' + vec(s.origin) + ', ';
  if (s.type === 'block')
    return 'uf.Modl.CreateBlock1(' + args + 'New String() {' + s.size.map(length).join(',') + '}, feat)';
  const axis = {X:[1,0,0],Y:[0,1,0],Z:[0,0,1]}[s.axis];
  return 'uf.Modl.CreateCyl1(' + args + length(s.height) + ', ' + length(s.diameter) + ', ' + vec(axis) + ', feat)';
}

function freeform({features,step}) {
  return run({geometry:compileFreeform(features),step});
}

function verifyStep(file, geometry) {
  if (!tail(file,256).includes('END-ISO-10303-21')) throw Error('Incomplete STEP');
  const fd = fs.openSync(file,'r');
  const buf = Buffer.alloc(65536);
  let prev = '', solids = 0, sheets = 0;
  try {
    let n;
    while ((n = fs.readSync(fd,buf,0,buf.length,null)) > 0) {
      const chunk = prev + buf.toString('ascii',0,n);
      for (const match of chunk.matchAll(/\b(MANIFOLD_SOLID_BREP|BREP_WITH_VOIDS|OPEN_SHELL)\s*\(/gi)) {
        if (match.index + match[0].length <= prev.length) continue;
        if (match[1].toUpperCase() === 'OPEN_SHELL') sheets++;
        else solids++;
      }
      prev = chunk.slice(-64);
    }
  } finally { fs.closeSync(fd); }
  if (!geometry && !solids) throw Error('No solid BREP in STEP. Check model.log');
  if (geometry && (solids < geometry.solids || sheets < geometry.sheets))
    throw Error('Missing STEP geometry. Check model.log');
}

function run({features,part,geometry,sketch,step=false}) {
  if (features && features[0].op !== 'new') throw Error('First feature must use new');
  if (step && !fs.existsSync(settings)) throw Error('STEP settings unavailable: ' + settings);
  const source = part ? localFile(part,['.prt']) : '';
  const edit = !!(sketch && source);
  const kind = edit ? 'edit' : sketch ? 'sketch' : geometry ? 'freeform' : features ? 'create' : 'inspect';
  return submit(kind, exe, dir => {
    const template = fs.readFileSync(path.join(import.meta.dirname,'model.vb'),'utf8');
    let journal;
    let input = source;
    if (sketch) {
      if (edit) {
        input = path.join(dir,'model.prt');
        fs.copyFileSync(source,input,fs.constants.COPYFILE_EXCL);
      }
      const builder = fs.readFileSync(path.join(import.meta.dirname,'sketch.vb'),'utf8')
        .replace("' SURFACE METHODS",fs.readFileSync(path.join(import.meta.dirname,'surface.vb'),'utf8'));
      journal = template.replace(edit ? "' EDIT COPY" : "' FEATURES",'SketchModel.Build(p,folder)') +
        '\n' + builder.replace("' STEPS",sketch);
    } else if (geometry) {
      fs.writeFileSync(path.join(dir,'shape.dat'),geometry.data);
      journal = template.replace("' FEATURES",'Freeform.Build(p,folder)') +
        '\n' + fs.readFileSync(path.join(import.meta.dirname,'freeform.vb'),'utf8');
    } else {
      journal = template.replace("' FEATURES", features?.map(feature).join('\n') || '');
    }
    fs.writeFileSync(path.join(dir,'run.vb'),journal);
    return {args:['run.vb'],env:{MCP_PART:input,MCP_EDIT_COPY:edit ? "1" : "0",MCP_SHEETS:geometry?.sheets ? '1' : '0',MCP_STEP:step ? settings : ''}};
  }, dir => {
    const output = {part:source && !edit ? source : required(dir,'model.prt'),
      summary:tail(required(dir,'summary.txt'),16384)};
    if (sketch) {
      const trace = fs.readFileSync(required(dir,'history.txt'),'utf8');
      const visible = trace.match(/^Visible (\d+) (\d+)/m);
      if (!visible) throw Error('No verified sketch output');
      output.visible = {solids:Number(visible[1]),sheets:Number(visible[2])};
      output.history = trace.trim().split(/\r?\n/)
        .filter(line=>/^(Sketch|Feature|Expression|Circle|Pole|Envelope) /.test(line));
    }
    if (geometry) {
      const solids = output.summary.match(/solid=True/g)?.length ?? 0;
      const sheets = output.summary.match(/solid=False/g)?.length ?? 0;
      if (geometry.solids !== solids || geometry.sheets !== sheets) throw Error('Unexpected NX body count');
      const checks = fs.readFileSync(required(dir,'checks.txt'),'utf8').trim().split(/\r?\n/);
      output.geometry = {solids,sheets, bounds:checks.filter(x=>x.includes(' min=')),
        interference:checks.filter(x=>x.startsWith('INTERFERENCE ')).map(x=>x.split(' ').slice(1))};
    }
    if (step) {
      output.step = required(dir,'model.stp');
      verifyStep(output.step,geometry ?? output.visible);
    }
    return output;
  });
}

const tools = [
  ['surface','Preferred for editable curved parts. Named cubic sketch splines with local [u,v] control poles on XY, XZ or YZ planes. Offset is the omitted global coordinate in mm. Use each sketch once. Loft, mesh, sweep, bridge (near edge chord midpoints), sew, projected trim (keep is a point on the sheet), thicken, then optional sketch finish add/cut. Edit with nx10_edit_dimensions, e.g. Palm_4_Y, Palm_Offset or Shell_Wall. Poll nx10_job.',
    surfaceInput,input=>run({sketch:compileSurface(input),step:input.step})],
  ['sketch','Preferred for editable NX parts. One native dimensioned sketch per step then extrude (start/end offsets, mm) or revolve (axis U or V through origin, degrees). First new then add/cut. Plane UV: XY, XZ or YZ. Name profiles and steps uniquely. Lengths accept numbers or previous dimensions with optional + or - term, e.g. Plate_W-Hole_X. Suffixes _X/_Y offsets (omitted for fixed origin), _W/_H, _D, _Start/_End. Poll nx10_job.',
    sketchInput,({steps,step})=>run({sketch:compileSketch(steps),step})],
  ['edit_dimensions','Edit independent named dim_ expressions on a new copy of an nx10_sketch or nx10_surface PRT. Pass the absolute part path and changes like [{name:"Plate_W",value:220}] without dim_ prefix. Formula-driven values follow their sources. Poll nx10_job.',
    editInput,({changes,part,step})=>run({part,step,sketch:compileChanges(changes)})],
  ['freeform','Direct pole grids in mm. Prefer nx10_surface for editable sketch history. surface: rectangular poles[row][column][x,y,z]. skin: layers of matching pole grids, first and last plus side boundaries sewn solid. Clamped uniform B-splines up to cubic. Block/cylinder optional all-edge fillet. Cut consumes target and tool, names results in NX order. RGB 0..1. Poll nx10_job.',
    freeformInput,freeform],
  ['mouse','Build the adult right-hand mouse with 12 bodies, sculpted grip, split buttons and ribbed wheel. Uniform scale defaults to 1 (122 x 74 x 46 mm). Poll nx10_job.',
    {scale:z.number().min(0.5).max(2).default(1),step:z.boolean().default(false)},
    ({scale,step})=>freeform({features:freeformInput.features.parse(mouseFeatures(scale)),step})],
  ['create','Direct block/cylinder primitives. Prefer nx10_sketch when later editing is needed. Ordered mm features, first op new. Use add/cut on a single solid. Block size XYZ from minimum corner, cylinder from base center along positive axis. Poll nx10_job.',
    {features:z.array(shape).min(1).max(100),step:z.boolean().default(false)},run],
  ['inspect','Open an absolute local .prt in a separate NX session without saving. Report units, bodies, approximate XYZ bounds and face counts. Optional STEP AP214 export. Poll nx10_job.',
    {part:z.string().min(1),step:z.boolean().default(false)},run]
];
if (process.env.NX_TRUSTED_JOURNALS) {
  const folder = fs.realpathSync(process.env.NX_TRUSTED_JOURNALS);
  tools.push(['journal','Run an explicitly trusted local VB journal with full user privileges. Poll nx10_job. Exit status only.',
    {name:z.string().regex(/^[A-Za-z0-9_-]+\.vb$/i)},({name})=>{
      const file = localFile(path.join(folder,name),['.vb']);
      if (path.dirname(file) !== folder) throw Error('Outside trusted directory');
      return submit('journal',exe,dir=>{
        fs.copyFileSync(file,path.join(dir,'run.vb'));
        return {args:['run.vb']};
      },()=>({check:'exit code only'}));
    }]);
}
await serve('nx10',()=>({exe,installed:fs.existsSync(exe),stepSettings:fs.existsSync(settings),
  customJournals:!!process.env.NX_TRUSTED_JOURNALS}), tools);
