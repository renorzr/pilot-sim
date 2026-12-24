import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {FOOT,PANEL_HEIGHT} from './lax-hollywood-layout.js';

// Outlines in feet, looking uphill. The cropped corners and flat crowns
// distinguish the three Os and the D from rounded typeface glyphs.
function outline(letter,width){
 const w=width/FOOT,m=w/2;
 const path=points=>points.map(([x,y])=>new THREE.Vector2((x-m)*FOOT,y*FOOT));
 const shape=points=>new THREE.Shape(path(points));
 switch(letter){
  case 'H': return shape([[0,0],[11,0],[11,18],[w-11,18],[w-11,0],[w,0],
   [w,45],[w-11,45],[w-11,28],[11,28],[11,45],[0,45]]);
  case 'L': return shape([[0,0],[w,0],[w,10],[11,10],[11,45],[0,45]]);
  case 'Y': return shape([[m-6.5,0],[m+6.5,0],[m+6.5,14],[w,45],[w-11,45],
   [m,27],[11,45],[0,45],[m-6.5,14]]);
  case 'W': return shape([[0,45],[5,0],[11.5,0],[m,16],[w-12,0],[w-6,0],
   [w,45],[w-8.75,45],[w-11,22],[m+2.75,45],[m-2.75,45],[12,22],[11,45]]);
  case 'O':
  case 'D': {
   const round=letter==='O';
   const panel=shape([...(round?[[0,6],[10,0]]:[[0,0]]),[w-10,0],[w,6],
    [w,39],[w-10,45],...(round?[[10,45],[0,39]]:[[0,45]])]);
   panel.holes.push(new THREE.Path(path([...(round?[[11,11],[15,9]]:[[11,9]]),
    [w-15,9],[w-11,11],[w-11,34],[w-15,36],...(round?[[15,36],[11,34]]:[[11,36]])])));
   return panel;
  }
 }
}

function paintedMetal(){
 // One repeating 27-inch sheet, with a narrow seam and shallow ribs.
 const pixels=new Uint8Array(64*4);
 for(let i=0;i<64;i++){
  const v=i===0?216:Math.round(249+5*Math.cos(i*Math.PI/4));
  pixels.set([v,v,v,255],4*i);
 }
 const map=new THREE.DataTexture(pixels,64,1);
 map.wrapS=THREE.RepeatWrapping;
 map.generateMipmaps=true;
 map.minFilter=THREE.LinearMipmapLinearFilter;
 map.magFilter=THREE.LinearFilter;
 map.repeat.x=1/(2.25*FOOT);
 map.needsUpdate=true;
 return new THREE.MeshStandardMaterial({map,vertexColors:true,roughness:.76});
}

export function buildHollywoodSign(group,letters){
 const root=new THREE.Group(),mid=letters[4],h=PANEL_HEIGHT;
 root.name='Hollywood Sign';
 root.position.set(mid.x,mid.bottom+h/2,mid.z);
 group.add(root);
 const sheets=[],frame=[],detail=[];
 const unit=new THREE.BoxGeometry(),up=new THREE.Vector3(0,1,0);
 const white=new THREE.Color('#fffefa'),back=new THREE.Color('#b8b9b6');
 for(const {letter,x,z,width,angle,bottom,posts} of letters){
  const matrix=new THREE.Matrix4().makeRotationY(-angle)
   .setPosition(x-root.position.x,bottom-root.position.y,z-root.position.z);
  const sheet=new THREE.ExtrudeGeometry(outline(letter,width),{depth:.08,bevelEnabled:false});
  const normal=sheet.attributes.normal,colors=[];
  for(let i=0;i<normal.count;i++)colors.push(...(normal.getZ(i)<-.5?back:white).toArray());
  sheet.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  sheets.push(sheet.translate(0,0,-.08).applyMatrix4(matrix));

  // Local beams share their endpoints so the truss always meets the post.
  function beam(parts,a,b,size,depth=size){
   const start=new THREE.Vector3(...a),end=new THREE.Vector3(...b);
   const delta=end.clone().sub(start);
   const rotation=new THREE.Quaternion().setFromUnitVectors(up,delta.clone().normalize());
   parts.push(unit.clone().scale(size,delta.length(),depth).applyQuaternion(rotation)
    .translate(...start.lerp(end,.5).toArray()).applyMatrix4(matrix));
  }
  const span=posts.at(-1).foot.u;
  for(let j=0;j<=6;j++){
   const y=.09+(h-.18)*j/6;
   beam(frame,[-span,y,-.205],[span,y,-.205],.105,.065);
   // Standoff clips prevent a grazing rail edge showing through the sheet
   // on multisampled log-depth renderers. Keep clips inside the strokes.
   const clips=letter==='Y'?(j<3?[0]:[-1,1].map(s=>s*(1.4+(j-3)*.86))):
    letter==='L'?[-span]:letter==='W'?[-1,1].map(s=>s*(3+j*.24)):[-span,span];
   for(const u of clips)beam(frame,[u,y,-.18],[u,y,-.075],.11);
  }
  for(const {foot,anchor} of posts){
   const {u,v}=foot,a=foot.y-bottom,b=anchor.y-bottom;
   for(const p of [foot,anchor]){
    const y=p.y-bottom;
    beam(frame,[u,y-.25,p.v],[u,y+.18,p.v],.48);
   }
   beam(frame,[u,a,v],[u,h,v],.21);
   beam(frame,[u,b,anchor.v],[u,h*.82,v],.145);
   beam(detail,[u,h*.17,v],[u,b,anchor.v],.075);
   // Ladder and ties along the back of the rectangular steel column.
   for(const offset of [-.18,.18])beam(detail,[u+offset,0,v-.21],[u+offset,h,v-.21],.038);
   for(let y=.12;y<h;y+=.36)
    beam(detail,[u-.2,y,v-.21],[u+.2,y,v-.21],.035);
   for(let y=.12;y<h;y+=2.24)
    beam(detail,[u,y,v],[u,y,v-.21],.07);
  }
 }
 unit.dispose();
 let triangles=0,vertices=0;
 function batch(name,parts,material){
  const geometry=mergeGeometries(parts);
  for(const part of parts)part.dispose();
  vertices+=geometry.attributes.position.count;
  triangles+=(geometry.index?.count??geometry.attributes.position.count)/3;
  const mesh=new THREE.Mesh(geometry,material);
  mesh.name=material.name='hollywood-'+name;
  return mesh;
 }
 const steel=new THREE.MeshStandardMaterial({color:'#8a9194',roughness:.68,metalness:.26});
 const faces=batch('panels',sheets,paintedMetal()),supports=batch('frame',frame,steel);
 // A separate material keeps the rungs independent through city batching.
 // THREE.LOD uses camera distance in world space, also on alternate runways.
 const lod=new THREE.LOD();
 lod.addLevel(batch('ladders',detail,steel.clone()),0);
 lod.addLevel(new THREE.Group(),400,.1);
 root.add(faces,supports,lod);
 return {root,lod,faces,supports,triangles,vertices};
}
