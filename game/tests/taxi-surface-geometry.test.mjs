import * as THREE from 'three';
import {JFK,LAX,XIAOSHAN} from '../src/airports/registry.js';
import {batchCityGeometry} from '../src/airports/mapped-city-world.js';
import{canvasDocument}from'./canvas-fixture.mjs';
import{runwayFootprints,clipGroundTriangle}from'../src/airports/ground-footprints.js';
import{departureOf}from'../src/missions/ground.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {apronJoins,taxiSurfaceGeometry} from '../src/airports/taxi-surface-geometry.js';

const point=([x,z])=>({x,z});
const path=(width,...points)=>({width,points:points.map(point)});
const grid=p=>({u:p.x/10,v:p.z/10});
const height=(x,z)=>Math.abs(x)+Math.max(0,x+z-10);
const build=(paths,cuts=[])=>taxiSurfaceGeometry(paths,cuts,grid,height,.04);
function area(vertices){
 let total=0;
 for(let i=0;i<vertices.length;i+=9){
  const [x,y,z,a,b,c,d,e,f]=vertices.slice(i,i+9);
  const twice=(c-z)*(d-x)-(a-x)*(f-z);
  assert(twice>0,'upward winding');
  assert(Math.abs((y+b+e)/3-height((x+a+d)/3,(z+c+f)/3)-.04)<1e-6,'follows terrain diagonals');
  total+=twice/2;
 }
 return total;
}

for(const width of [23,.35])test('outer bend closes once across feature boundaries at width '+width,()=>{
 const single=path(width,[-30,0],[0,0],[0,0],[0,30]);
 const split=[path(width,[-30,0],[0,0]),path(width,[0,30],[0,0])];
 const r=width/2,expected=60*width-r*r+3*r*r*Math.sin(Math.PI/12);
 for(const lines of [[single],split,[single,...split]])assert(Math.abs(area(build(lines))-expected)<1e-4);
});

test('fork, crossing, short hairpin and parallel strips preserve their union',()=>{
 const main=path(6,[-20,0],[0,0],[20,0]),branch=path(4,[0,0],[0,20]);
 assert(Math.abs(area(build([main,branch]))-(240+4*17))<1e-6);
 assert(Math.abs(area(build([main,path(4,[0,-20],[0,20])]))-(240+8*17))<1e-6);
 assert(Math.abs(area(build([main,path(6,[-20,6.1],[20,6.1])]))-480)<1e-4);
 const hairpin=build([path(6,[-20,0],[0,0],[1,0],[-20,.5])]);
 assert(hairpin.every((n,i)=>i%3!==0||n<=4));
 assert(area(hairpin)>126&&area(hairpin)<21*6.5+Math.PI*9/2);
});

test('runway cut removes the full width including joins and keeps the terrain datum',()=>{
 const cut=[[-4,-20],[4,-20],[4,20],[-4,20]].map(point);
 const mesh=build([path(6,[-20,0],[0,0],[0,10],[20,10])],[cut]);
 assert(Math.abs(area(mesh)-192)<1e-6);
 assert(mesh.every((v,i)=>i%3!==0||Math.abs(v)>=4-1e-8));
});

test('Xiaoshan way/858383474: outer edge is paved and painted through the fifth vertex',()=>{
 const way=XIAOSHAN.data.osm.features.find(f=>f.id==='way/858383474');
 const points=way.geometry.map(p=>XIAOSHAN.project(...p)),[a,p,b]=points.slice(3);
 const heading=(from,to)=>Math.atan2(to.z-from.z,to.x-from.x);
 const angle=heading(a,p),turn=heading(p,b)-angle;
 const outside=angle+turn/2-Math.sign(turn)*Math.PI/2;
 for(const width of [23,.35]){
  const positions=taxiSurfaceGeometry([{points,width}],runwayFootprints(XIAOSHAN),grid,()=>0,.04);
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  const mesh=new THREE.Mesh(geometry);
  try{
   for(const ratio of [.07,.28,.48]){
    const origin=new THREE.Vector3(p.x+Math.cos(outside)*width*ratio,1,p.z+Math.sin(outside)*width*ratio);
    const hits=new THREE.Raycaster(origin,new THREE.Vector3(0,-1,0)).intersectObject(mesh);
    assert.equal(hits.length,1,'one surface at '+ratio+' of '+width+' m');
   }
  }finally{geometry.dispose();mesh.material.dispose();}
 }
});

test('JFK apron joins only the connected lead at the holding point',()=>{
 const source=id=>JFK.data.osm.features.find(f=>f.id==='way/'+id).geometry.map(p=>JFK.project(...p));
 const way={points:source(1355369212),width:23},lane=source(551554030),apron=source(448170247);
 const joins=apronJoins([way],[lane],[apron]);
 assert.equal(joins.length,1);
 const [p,q]=joins[0].points,gap=Math.hypot(q.x-p.x,q.z-p.z);
 assert(gap>.5&&gap<2);
 assert.equal(apronJoins([way],[lane.map(p=>({...p,x:p.x+.1}))],[apron]).length,0);
});

function dispose(root){const gs=new Set(),ms=new Set();root.traverse(o=>{if(o.geometry)gs.add(o.geometry);if(o.material)ms.add(o.material);});gs.forEach(g=>g.dispose());ms.forEach(m=>{m.map?.dispose();m.dispose();});}
test('runway clipping removes only the covered ground and preserves sloped surface interpolation',()=>{
 const triangle=[{x:-10,y:-3,z:-10},{x:10,y:17,z:-10},{x:0,y:17,z:10}],cut=[{x:-1,z:-1},{x:1,z:-1},{x:1,z:1},{x:-1,z:1}],fragments=clipGroundTriangle(triangle,[cut]),area=t=>Math.abs((t[1].x-t[0].x)*(t[2].z-t[0].z)-(t[1].z-t[0].z)*(t[2].x-t[0].x))/2;
 assert(Math.abs(fragments.reduce((s,t)=>s+area(t),0)-(area(triangle)-4))<1e-7);
 for(const t of fragments)for(const p of t)assert(Math.abs(p.y-(p.x+p.z*.5+12))<1e-7);
 assert.deepEqual(clipGroundTriangle([{x:-.5,y:0,z:-.5},{x:.5,y:0,z:-.5},{x:0,y:0,z:.5}],[cut]),[]);
 const angle=.73,co=Math.cos(angle),si=Math.sin(angle),rotate=p=>({...p,x:p.x*co-p.z*si,z:p.x*si+p.z*co});
 assert(Math.abs(clipGroundTriangle(triangle.map(rotate),[cut.map(rotate)]).reduce((s,t)=>s+area(t),0)-(area(triangle)-4))<1e-7);
});
test('actual LAX taxi surfaces and shoulder rings leave every runway interior open before and after render batching',async()=>{
 const{buildRealAirportWorld}=await import('../src/airports/real-airport-world.js'),previous=globalThis.document,root=new THREE.Group(),sourceGeometries=new Set();
 globalThis.document=canvasDocument();
 try{
  buildRealAirportWorld({scene:root,airport:LAX,asphalt:new THREE.Texture(),departurePlan:departureOf('lax'),mat:(color,extra={})=>new THREE.MeshStandardMaterial({color,...extra})});root.updateMatrixWorld(true);
  const strips=[],shoulders=[];root.traverse(o=>{if(o.name==='source-ground-strip')strips.push(o);if(o.name==='source-runway-shoulder')shoulders.push(o);});
  for(const color of ['777c78','d1b35a']){
   assert(strips.some(m=>m.material.color.getHexString()===color&&m.geometry.attributes.position.count>1000),'joined pavement and paint are both present');
  }
  assert.equal(shoulders.length,LAX.data.runways.length);assert.equal(runwayFootprints(LAX).length,LAX.data.runways.length);
  const reserved=[...strips,...shoulders];
  for(const r of LAX.data.runways){const a=LAX.project(r.ends[0].longitude,r.ends[0].latitude),b=LAX.project(r.ends[1].longitude,r.ends[1].latitude),len=Math.hypot(b.x-a.x,b.z-a.z),dx=(b.x-a.x)/len,dz=(b.z-a.z)/len;
   for(let along=100;along<len-100;along+=160)for(const cross of[-r.widthM*.3,0,r.widthM*.3]){const origin=new THREE.Vector3(a.x+dx*along-dz*cross,100,a.z+dz*along+dx*cross);assert.equal(new THREE.Raycaster(origin,new THREE.Vector3(0,-1,0)).intersectObjects(reserved,false).length,0,'lower roads/taxiways/shoulders cannot cover the runway');}
   const cross=r.widthM/2+4,origin=new THREE.Vector3(a.x+dx*len/2-dz*cross,100,a.z+dz*len/2+dx*cross);assert(new THREE.Raycaster(origin,new THREE.Vector3(0,-1,0)).intersectObjects(shoulders,false).length,'shoulder paving is still connected to the runway edge');
  }
  // Ground surfaces sharing one material retain their empty runway regions
  // after the same merge used by scene rendering.
  const stripRoot=new THREE.Group();strips.forEach(m=>stripRoot.add(m));batchCityGeometry(stripRoot,sourceGeometries);assert(stripRoot.children.length<strips.length);root.add(stripRoot);root.updateMatrixWorld(true);
  const r=LAX.runway;assert.equal(new THREE.Raycaster(new THREE.Vector3(0,100,-r.length/2),new THREE.Vector3(0,-1,0)).intersectObject(stripRoot,true).length,0);
 }finally{globalThis.document=previous;dispose(root);sourceGeometries.forEach(g=>g.dispose());}
});
