// Original right-handed Contour design. +Y points toward the nose.
// y, half-width, edge y, height, crown fall, roll, center offset, thumb relief
const stations = [
  [-61,23.4,-52,9.8,1.1,0,0,0],
  [-60.6,25.6,-48.2,13,3,0.4,0,0],
  [-56,29.2,-41,21,7,1.3,0,0],
  [-46,33.6,-34,32.4,13,2.7,.2,0],
  [-33,35.1,-26,40,17,4.2,.6,.5],
  [-20,35.3,-17,44.8,19.7,5,1,2],
  [-8,34.4,-8,45,19.4,5.4,1.3,4.9],
  [3,32.2,3,42.1,16.9,5.1,1.4,6],
  [14,31.2,14,37.7,13.7,4,1.1,5.7],
  [25,30.9,25,32.9,10,3,.9,4],
  [36,31.3,35,28.6,7.2,2.4,.7,1.8],
  [47,31.7,44,24.8,5.6,2,.4,.3],
  [55,31.3,51,22.1,5,1.5,.2,0],
  [60,28.7,54.1,20.2,4.8,1.2,0,0],
  [61.5,26,57.7,16.5,3,.8,0,0]];
// width positions, fraction of height lost due to curvature, key scallop
const across = [[0,0,0],[.14,.006,.4],[.32,.036,1.5],[.52,.116,1.9],[.70,.232,1.1],[.83,.37,.2],[.94,.59,0],[.995,.785,0],[1,1,0]];
const sections = [...across.slice(1).reverse().map(([a,b,c])=>[-a,b,c]),...across];
const ivory=[.83,.86,.89], rubber=[.13,.16,.2], trim=[.08,.58,.61];
const ink=[.055,.065,.085], metal=[.42,.49,.54];

function pole([y,w,edge,h,drop,roll,offset,relief], [u,fall,dish], zone, [dx,dy,v,thumb]) {
  const a = Math.abs(u);
  const x = (w-dx)*u + offset;
  const edgeY = (y+(edge-y)*a**(y<0 ? 2 : 3.3))*(1-dy/61.5);
  const key = Math.max(0,Math.min(1,(y-7)/17));
  const z = h-drop*fall-roll*u*(1.17-.17*a*a)-dish*key;
  const thickness = 1.65+1.45*(1-fall)*Math.min(1,(y+61)/8,(61.5-y)/6);
  const bottom = z-thickness;
  switch (zone) {
    case 'cap': return [x,edgeY,bottom+v*thickness];
    case 'rim': return [x,edgeY,bottom-v];
    case 'sole': return [x-(u<0 ? .94*relief*a*a : 0),edgeY,v];
    case 'grip': return [x+(u<0 ? 1 : -.24)*thumb*relief*a*a,edgeY,3.7+(bottom-.86-3.7)*v];
  }
}

function switchLayers(center,clearance) {
  const reach=6.65+clearance, height=2.16+clearance;
  const profile = [[0,.55],[.02,.18],[.25,.01],[.66,0],[4.9+2*clearance,0]];
  return profile.map(([depth,inset])=>[-1,-.9,0,.9,1].map(t=>
    [-1,-.96,-.8,-.43,0,.43,.8,.96,1].map(s=>{
      const y = center+(reach-inset)*s*(1-.125*t*t);
      const dz = (height-inset)*t*(1-.24*s**8);
      return [-30.6+.345*y-.011*y*y+depth-clearance-.21*dz,y,20.65-.184*y-.0028*y*y+dz];
    })));
}

// Use exactly the same public feature vocabulary as nx10_freeform.
export function mouseFeatures(scale=1) {
  const features = [];
  const vector = p => p.map(n=>n*scale);
  function skin(name,color,layers) {
    features.push({type:'skin',name,color,layers:layers.map(g=>g.map(r=>r.map(vector)))});
  }
  function panel(name,color,zone,controls) {
    skin(name,color,controls.map(k=>stations.map(row=>sections.map(u=>pole(row,u,zone,k)))));
  }
  function block(name,origin,size,round) {
    features.push({type:'block',name,origin:vector(origin),size:vector(size),fillet:round && round*scale});
  }
  function cyl(name,color,origin,height,diameter,round) {
    features.push({type:'cylinder',name,color,axis:'X',origin:vector(origin),
      height:height*scale,diameter:diameter*scale,fillet:round && round*scale});
  }
  function cut(target,tool,...results) {
    features.push({type:'cut',target,tool,results});
  }

  panel('GlideBase',ink,'sole',[[3.3,3.6,.0],[1.6,1.9,.08],[.6,.9,.9],[.12,.18,2.1],[.14,.2,2.85],[.4,.5,3.08]]);
  panel('SeaGlass',trim,'sole',[[.42,.55,3.10],[.32,.42,3.28],[.42,.55,3.67]]);
  panel('ThumbSaddle',rubber,'grip',[[.4,.5,0,-.94],[.20,.3,.06,-.98],[.18,.3,.14,-.8],[.48,.36,.27,-.05],[.95,.5,.50,.87],[.90,.48,.72,.92],[.55,.4,.86,.20],[.45,.32,.95,0],[.45,.32,1,0]]);
  panel('ShadowLine',ink,'rim',[[.45,.32,.74],[.45,.32,.04]]);
  panel('Lid',ivory,'cap',[[.45,.32,0],[.09,.08,.06],[0,0,.22],[0,0,.84],[.06,.1,1]]);
  block('CrossGap',[-45,7.6,-2],[90,.85,60]);
  cut('Lid','CrossGap','Keys','Palm');
  block('Split',[-.55,6,3],[1.1,64,53]);
  cut('Keys','Split','KeyOne','KeyTwo');
  for (const side of ['One','Two']) {
    block('Window',[-5,24,4],[10,24,55],3.8);
    cut('Key'+side,'Window','Button'+side);
  }
  for (const [target,result] of [['ShadowLine','Reveal'],['ThumbSaddle','Grip']]) {
    block('Well',[-4.3,25,10],[8.6,22,42],3.3);
    cut(target,'Well',result);
  }
  cyl('Wheel',ink,[-3.35,36,24.3],6.7,16,.85);
  cyl('SpindleL',trim,[-3.9,36,24.3],.55,14.6,.21);
  cyl('SpindleR',trim,[3.35,36,24.3],.55,14.6,.21);
  for (const [name,center] of [['Back',.1],['Forward',14.65]]) {
    skin('Pocket',ink,switchLayers(center,.18));
    cut('Grip','Pocket','Grip');
    skin(name,metal,switchLayers(center,0));
  }
  for (let i=0;i<28;i++) {
    const a=(i+.5)*2*Math.PI/28;
    cyl('Flute',ink,[-4,36+8.11*Math.sin(a),24.3+8.11*Math.cos(a)],8,.85);
    cut('Wheel','Flute','Wheel');
  }
  return features;
}
