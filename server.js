import fs from 'node:fs';
import path from 'node:path';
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

function run({features,part,step=false}) {
  if (features && features[0].op !== 'new') throw Error('First feature must use new');
  if (step && !fs.existsSync(settings)) throw Error('STEP settings unavailable: ' + settings);
  const source = part ? localFile(part,['.prt']) : '';
  return submit(features ? 'create' : 'inspect', exe, dir => {
    const template = fs.readFileSync(path.join(import.meta.dirname,'model.vb'),'utf8');
    const journal = template.replace("' FEATURES", features?.map(feature).join('\n') || '');
    fs.writeFileSync(path.join(dir,'run.vb'),journal);
    return {args:['run.vb'],env:{MCP_PART:source,MCP_STEP:step ? settings : ''}};
  }, dir => {
    const output = {part:source || required(dir,'model.prt'),
      summary:tail(required(dir,'summary.txt'),16384)};
    if (step) {
      output.step = required(dir,'model.stp');
      if (!tail(output.step,256).includes('END-ISO-10303-21')) throw Error('Incomplete STEP');
      const fd = fs.openSync(output.step,'r');
      const buf = Buffer.alloc(65536);
      let prev = '';
      let found = false;
      try {
        let n;
        while ((n = fs.readSync(fd,buf,0,buf.length,null)) > 0) {
          const chunk = buf.toString('ascii',0,n);
          if (/(MANIFOLD_SOLID_BREP|BREP_WITH_VOIDS)\s*\(/i.test(prev + chunk)) { found = true; break; }
          prev = chunk.slice(-64);
        }
      } finally { fs.closeSync(fd); }
      if (!found) throw Error('No solid BREP in STEP. Check model.log');
    }
    return output;
  });
}

const tools = [
  ['create','Create a millimetre NX part. Ordered features, first op new. Use add/cut on a single solid. Block size XYZ from minimum corner, cylinder from base center along positive axis. Poll nx10_job.',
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
