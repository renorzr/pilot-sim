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
// Indexed strips with a separate atlas half for each side, including fin.
function strip(parent,name,rows,m,side){
 const g=new T.BufferGeometry(),xyz=[],tex=[],indices=[],n=rows[0].length;
 for(const row of rows)for(const [x,y,z] of row){
  const i=xyz.length/3;xyz.push(x,y,z);
  if(side){
   // Reserve space for the full tail title ahead of the rudder edge.
   const station=parent===shell?z:z+parent.position.z+uv.finShear*Math.max(0,y-uv.finBlendY);
   tex.push((uv.centerX-side*Math.min(17.25,station)*uv.pixelsPerMetre)/2048,
    (uv.centerY-y*uv.pixelsPerMetre+(side>0?uv.sideHeight:0))/2048);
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
for(const [i,k] of ['L','R'].entries()){
 const s=i*2-1;
 strip(shell,'Fuselage_'+k,stations.map(([z,r,y])=>Array.from({length:41},(_,j)=>{
  const a=(s<0?j:40-j)*Math.PI/40;
  return [s*r*Math.sin(a),y+r*1.066*Math.cos(a),z];
 })),paint,s).position.y=.46;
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
