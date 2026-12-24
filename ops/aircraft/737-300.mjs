// Offline authoring only. Run from the repository root with game dependencies installed.
import * as T from '../../game/node_modules/three/build/three.module.js';
import {GLTFExporter} from '../../game/node_modules/three/examples/jsm/exporters/GLTFExporter.js';
import {writeFileSync} from 'node:fs';
import d from '../../game/src/aircraft/definitions/737-300-v2.js';
import uv from '../assets/aircraft/737-300-uv1.json' with {type:'json'};
globalThis.FileReader=class{
 async readAsArrayBuffer(blob){this.result=await blob.arrayBuffer();this.onloadend();}
};
const mat=(color,name='')=>new T.MeshStandardMaterial({name,color,roughness:.43,metalness:.17});
const paint=mat(0xffffff,'TACA'),grey=mat(0xb5bdc6),light=mat(0xf6f6f4),metal=mat(0x687581),black=mat(0x181b23);
const scene=new T.Scene();
function add(parent,name,x=0,y=0,z=0,shape,material){
 const o=shape?new T.Mesh(shape,material):new T.Group();
 o.name=name;o.position.set(x,y,z);parent.add(o);return o;
}
const root=add(scene,'Classic733'),air=add(root,'Airframe');
root.userData.uvLayout=uv.version;
function box(p,x,y,z,w,h,l,m=grey){return add(p,'',x,y,z,new T.BoxGeometry(w,h,l),m);}
function cylinder(p,x,y,z,r,h,m,axis='z'){
 const o=add(p,'',x,y,z,new T.CylinderGeometry(r,r,h,40),m);
 o.rotation[axis==='z'?'x':'z']=Math.PI/2;return o;
}
function atlasUV(side,y,station){
 return [(uv.centerX-side*Math.min(17.25,station)*uv.pixelsPerMetre)/2048,
  (uv.centerY-y*uv.pixelsPerMetre+(side>0?uv.sideHeight:0))/2048];
}
// Indexed strips with a separate atlas half for each side, including fin.
function strip(parent,name,rows,m,side){
 const g=new T.BufferGeometry(),xyz=[],tex=[],indices=[],n=rows[0].length;
 for(const row of rows)for(const [x,y,z] of row){
  const i=xyz.length/3;xyz.push(x,y,z);
  if(side){
   // Reserve space for the full tail title ahead of the rudder edge.
   const station=z+parent.position.z+uv.finShear*Math.max(0,y-uv.finBlendY);
   tex.push(...atlasUV(side,y,station));
  }
  if(i>=n&&i%n)indices.push(i-n-1,i-n,i,i-n-1,i,i-1);
 }
 g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
 if(side)g.setAttribute('uv',new T.Float32BufferAttribute(tex,2));
 g.setIndex(indices);g.computeVertexNormals();

 return add(parent,name,0,0,0,g,m);
}
const stations=d.authoring.fuselageStations;
// Nose datum is 4.01 m ahead of NLG. The atlas uses a local nose at -16.6.
const shell=add(air,'Shell',0,0,1.94);
const fin=add(shell,'Fin'),rudder=add(shell,'Rudder',0,0,14);
// The three panes occupy openings in the skin. All dimensions here are
// metres in the unshifted atlas frame, authored once for the starboard half.
const sill=[[0,.78,-14.99],[.91,.74,-14.46],[1.22,.535,-13.88],[1.41,.74,-13.12]];
const header=[[0,1.23,-14.54],[.83,1.23,-14.02],[1.04,1.25,-13.55],[1.20,1.27,-13.08]];
const glass=mat(0x1c354a,'CockpitGlass'),rim=mat(0xc2c7ca,'WindowFrame'),seal=mat(0x151e28,'WeatherSeal');
glass.roughness=.19;
glass.metalness=.32;
rim.metalness=.55;

function glazing(parent,k,s){
 const points=row=>row.map(([x,y,z])=>new T.Vector3(s*x,y,z));
 const low=points(sill),high=points(header);
 for(const [i,name] of ['Windshield','SlidingWindow','AftWindow'].entries()){
  const corners=[low[i],high[i],high[i+1],low[i+1]];
  const plane=new T.Plane().setFromCoplanarPoints(corners[0],corners[1],corners[3]);
  // Finish each plane before starting the next, keeping the common post.
  const axis=i===0?'z':'x';
  high[i+1][axis]-=plane.distanceToPoint(high[i+1])/plane.normal[axis];
  const normal=plane.normal.multiplyScalar(s);
  const frame=add(parent,name+'Frame_'+k);
  // Mitre equal-width offsets of the four edges in the plane of the pane.
  // Round the outer corners of the fixed rear light more generously.
  function ring(inset,depth){
   return corners.flatMap((p,j)=>{
    const a=corners[(j+3)%4].clone().sub(p).normalize();
    const b=corners[(j+1)%4].clone().sub(p).normalize();
    const q=p.clone().addScaledVector(a.clone().add(b),inset/(1+a.dot(b))).addScaledVector(normal,depth);
    const r=i===2&&j>=2?.089:.024;
    return Array.from({length:6},(_,n)=>{
     const t=n/5;
     return q.clone().addScaledVector(a,r*(1-t)**2).addScaledVector(b,r*t*t);
    });
   });
  }
  const lip=ring(.026,.009),rubber=ring(.032,.008),pane=ring(.042,-.005);
  const outer=corners.flatMap(p=>Array(6).fill(p));
  function band(owner,id,outside,inside,material){
   const faces=[];
   for(let n=0;n<outside.length;n++){
    const next=(n+1)%outside.length;
    const a=outside[n],b=outside[next],c=inside[next],d=inside[n];
    if(a!==b)faces.push(a,b,c);
    if(c!==d)faces.push(a,c,d);
   }
   if(s<0)faces.reverse();
   const geometry=new T.BufferGeometry().setFromPoints(faces);
   geometry.computeVertexNormals();
   add(owner,id,0,0,0,geometry,material);
  }
  band(frame,'',outer,lip,rim);
  band(frame,'',lip,rubber,light);
  band(frame,'',rubber,pane,seal);
  const center=corners.reduce((v,p)=>v.add(p),new T.Vector3()).multiplyScalar(.25).addScaledVector(normal,-.005);
  band(parent,name+'_'+k,pane,pane.map(()=>center),glass);
 }
 return [low,high].map(row=>row.map(p=>[s*p.x,p.y,p.z]));
}

function fuselage(k,s){
 const body=add(shell,'Fuselage_'+k,0,.46);
 const [bottom,top]=glazing(body,k,s);
 const xyz=[],tex=[],indices=[],vertices=new Map();
 function vertex(point){
  if(vertices.has(point))return vertices.get(point);
  const [x,y,z]=point,id=xyz.length/3;
  xyz.push(s*x,y,z);
  tex.push(...atlasUV(s,y,z));
  vertices.set(point,id);
  return id;
 }
 // Zipper neighbouring contours. Unequal sample counts let the curved
 // radome terminate at the four exact corners of the flat sill.
 const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
 function bridge(a,b){
  let i=0,j=0;
  while(i<a.length-1||j<b.length-1){
   const start=a[i],end=b[j];
   const advanceA=j===b.length-1||i<a.length-1&&distance(a[i+1],end)<=distance(start,b[j+1]);
   const next=advanceA?a[++i]:b[++j];
   const triangle=[vertex(start),vertex(end),vertex(next)];
   indices.push(...(s>0?triangle:triangle.reverse()));
  }
 }
 const rings=stations.map(([z,r,y],i)=>Array.from({length:41},(_,j)=>{
  const a=j*Math.PI/40;
  // Flatten the upper radome into the sill. Keep the lower shell, nose
  // datum and every undercarriage support station at their original xyz.
  const height=j<20?([.04,.435,.635,.82][i]??r*1.066):r*1.066;
  return [j===40?0:r*Math.sin(a),y+height*Math.cos(a),z];
 }));
 bridge([[0,stations[0][2],stations[0][0]]],rings[0]);
 for(let i=1;i<rings.length;i++){
  const first=i>=4&&i<=6?20:0;
  for(let j=first;j<40;j++)bridge(rings[i-1].slice(j,j+2),rings[i].slice(j,j+2));
 }
 const aft=rings[6];
 const cheek=[[0,.708,-15.2],[.37,.668,-15.15],[.73,.582,-15.025],[1.02,.43,-14.88],
  [1.26,.25,-14.72],[1.46,.18,-14.37],[1.61,.235,-13.85],[1.708,.268,-13.32],[1.8,.318,-12.72]];
 const brow=[[0,1.51,-14.1],[.42,1.488,-13.94],[.81,1.445,-13.7],
  [1.03,1.442,-13.35],[1.181,1.45,-12.91]];
 const crown=[[0,1.864,-13.39],[.43,1.819,-13.31],[.82,1.71,-13.12],[1.09,1.61,-12.72]];
 // At the rear, fan the intervening arc samples into the skin so all
 // vertices on the -12 m station are shared with the circular barrel.
 function patch(a,b,start,end){
  bridge([...a,aft[start]],b);
  bridge(aft.slice(end,start+1).reverse(),[b.at(-1)]);
 }
 bridge(rings[3].slice(0,21),cheek.slice(0,5));
 patch([rings[3][20],rings[4][20],rings[5][20]],cheek.slice(4),20,18);
 // Ease the change from the flat rear pane to the circular door section.
 const shoulder=[[1.38,.385,-14.01],[1.49,.452,-13.62],[1.61,.515,-13.1],[1.744,.585,-12.64]];
 const jamb=[[1.661,.8,-12.63],[1.549,1.04,-12.63],[1.386,1.256,-12.63]];
 bridge(cheek.slice(0,6),bottom.slice(0,3));
 bridge([cheek[5],...shoulder],[bottom[2],bottom[3],jamb[0]]);
 patch(cheek.slice(5),shoulder,18,17);
 bridge([shoulder.at(-1),aft[17],aft[16]],[jamb[0]]);
 bridge(jamb,[bottom[3],top[3]]);
 bridge(aft.slice(12,17).reverse(),jamb);
 patch([...top,jamb[2]],brow,12,10);
 patch(brow,crown,10,8);
 bridge(crown,aft.slice(0,9));
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
 g.setAttribute('uv',new T.Float32BufferAttribute(tex,2));
 g.setIndex(indices);
 g.computeVertexNormals();
 const normals=g.attributes.normal;
 for(const [p,id] of vertices)if(p[0]===0){
  const n=new T.Vector3().fromBufferAttribute(normals,id);
  n.x=0;n.normalize();normals.setXYZ(id,n.x,n.y,n.z);
 }
 add(body,'Skin_'+k,0,0,0,g,paint);
}
for(const [i,k] of ['L','R'].entries()){
 const s=i*2-1;
 fuselage(k,s);
 const tail=[[1.55,6.7,15,.22],[2.4,9.7,15.1,.19],[2.8,10.65,15.2,.17],[8.48,13.74,16.1,.065]];
 strip(fin,'Stabilizer_'+k,tail.map(([y,z,end,w])=>[[0,y,z],[s*w,y,z+.3],[s*w*.55,y,end-.55],[0,y,end-.48]]),paint,s);
 strip(rudder,'RudderSkin_'+k,tail.map(([y,z,end,w])=>[[0,y,end-.56],[s*w*.55,y,end-.53],[0,y,end]].map(([x,y,z])=>[x,y,z-14])),paint,s);
 // Swept aerofoil sections. Movable panels start at the hinge.
 function panel(owner,rows,m){
  strip(owner,'',rows.map(([x,y,z,l,h])=>[[0,0],[.07,.7],[.32,1],[1,.06],[1,-.06],[.3,-.7],[.06,-.45],[0,0]].map(([u,v])=>[s*x,y+h*v,z+l*u])),m);
 }
 panel(air,[[1.3,-.8,-3.3,6.1,.48],[5,-.42,-.64,3.42,.29],[10,.28,2.54,1.93,.17],[14.44,.54,5.41,1.1,.08]],grey);
 // Align the local X rotation axis with each swept hinge. Keep the
 // original wing stations in model space, including dihedral.
 function hinge(name,rows,front=false){
  const [x,y,z,l]=rows[0], [end,,tip,last]=rows.at(-1);
  const pivot=z+(front?l:0),sweep=Math.atan2(tip+(front?last:0)-pivot,end-x);
  const frame=add(air,name+'Frame_'+k,s*x,y,pivot);
  frame.rotation.y=-s*sweep;
  const joint=add(frame,name+'_'+k);
  const skin=add(joint,'',-s*x,-y,-pivot);
  const basis=add(joint,'');
  basis.rotation.y=s*sweep;
  basis.add(skin);
  for(let j=1;j<rows.length;j++)panel(skin,rows.slice(j-1,j+1),light);
 }
 hinge('Flap',[[1.85,-.8,2.72,1.1,.08],[5,-.42,2.72,.95,.07]]);
 hinge('OuterFlap',[[5,-.42,2.72,.95,.07],[10,.28,4.44,.64,.055]]);
 hinge('Krueger',[[1.92,-.77,-2.88,.53,.095],[3.25,-.63,-1.93,.48,.085],[4.48,-.49,-1.04,.42,.075]],true);
 hinge('Slat',[[5.23,-.39,-.54,.49,.11],[8,-.0,1.21,.40,.09],[10,.28,2.49,.34,.075],[13.94,.51,5.035,.21,.047]],true);
 for(const [name,x,y,z,rows]of [
  ['Spoiler',0,-.39,1.95,[[3,.02,0,.6,.04],[5,.25,.1,.6,.04],[9,.74,1.52,.48,.03]]],
  ['Aileron',0,.28,4.46,[[10,0,0,.64,.06],[14.44,.26,2.04,.38,.04]]],
  ['Elevator',0,1.8,15.74,[[.55,0,0,.82,.08],[6.35,.6,2.53,.47,.04]]]
 ])panel(add(air,name+'_'+k,x,y,z),rows,light);
 panel(air,[[.35,1.8,12.54,3.2,.24],[6.35,2.4,17.11,1.16,.08]],grey);
 const engine=add(air,'CFM56_'+k,s*4.83,-1.25,-3.66);
 box(engine,0,.67,1.92,.46,.92,2.7,metal).rotation.x=-.17;
 // Classic flat-bottom intake, rounded upper lip and separate reverser.
 function barrel(p,sections,m){
  strip(p,'Nacelle_'+k,sections.map(([z,r])=>Array.from({length:65},(_,j)=>{
   const a=j*Math.PI/32;return [r*Math.sin(a),Math.max(-.84,r*Math.cos(a)),z];
  })),m);
 }
 barrel(engine,[[.28,.79],[.03,.84],[0,.92],[.09,.99],[.23,1.01]],grey);
 barrel(engine,[[.23,1.01],[.8,1.05],[1.55,1.02]],light);
 barrel(add(engine,'Sleeve_'+k),[[1.55,1.02],[2.38,.88],[2.43,.74]],light);
 barrel(engine,[[1.2,.77],[2.42,.76],[2.56,.72],[2.62,.5],[3.35,.34]],metal);
 cylinder(engine,0,0,.35,.81,.1,black);
 const fan=add(engine,'Fan_'+k,0,0,.26);
 for(let a=0;a<24;a++){const b=a*Math.PI/12;box(fan,.43*Math.sin(b),.43*Math.cos(b),0,.063,.7,.035,metal).rotation.z=-b+.18;}
 cylinder(fan,0,0,-.04,.15,.17,grey);
 add(air,'Nav_'+k,14.37*s,.54,5.7,new T.SphereGeometry(.065),mat(i?0x00ff88:0xff1928));
}
cylinder(shell,0,1.8,15.57,.22,.02,black);
add(air,'Beacon',0,2.63,0,new T.SphereGeometry(.09),mat(0xff2100));
for(const g of d.geometry.runwayContact.groups){
 const {x,y,z}=g.pivot,n=g.kind==='nose',a=g.axles[0],mx=(a.x+g.axles[1].x)/2;
 const pivot=add(root,g.node,x,y,z),leg=n?add(pivot,'Steering'):pivot;
 const dx=mx-x,dy=a.y-y;
 box(leg,dx/2,dy/2,0,.155,Math.hypot(dx,dy),.17,metal).rotation.z=-Math.atan(dx/dy);
 box(leg,n?.31:Math.sign(x)*.28,dy*.34,0,.07,.75,.85,light);
 const wheels=add(leg,g.node+'_wheels',dx,dy,0);
 for(const axle of g.axles){
  const w=g.tyreProfile[0].halfWidth*2;
  cylinder(wheels,axle.x-mx,0,0,g.radius,w,black,'x');
  cylinder(wheels,axle.x-mx,0,0,g.radius*.55,w+.012,grey,'x');
  cylinder(wheels,axle.x-mx,0,0,g.radius*.27,w+.016,metal,'x');
 }
}
const bytes=await new GLTFExporter().parseAsync(scene,{binary:true});
writeFileSync('public/'+d.visual.assetVersions[d.defaultAppearance.assetVersion].path,new Uint8Array(bytes));
