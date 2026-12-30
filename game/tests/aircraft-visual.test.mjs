import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile}from 'node:fs/promises';
import * as THREE from 'three';
import {GLTFLoader}from 'three/addons/loaders/GLTFLoader.js';
import {createAircraftVisual,AIRCRAFT_CONTACTS}from '../src/aircraft/visual.js';
import {createFlight}from '../src/flight.js';
import {aircraftResources} from '../src/aircraft/catalog.js';
import {placeCockpitCamera}from '../src/views/aircraft-pose.js';
async function model(){const b=await readFile(new URL('../../public'+aircraftResources().model,import.meta.url));const gltf=await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');return createAircraftVisual({THREE,scene:gltf.scene});}
for(const [id,version,eye] of [
 ['a319',3,[-.55,2.3,-11.55]],['a320',2,[-.55,2.3,-13.4]],['a321-211',2,[-.55,2.32,-16.37]]
])test(id+' cockpit panes follow the shell, mirror across X and remain in the captain sightline',async()=>{
 const appearance={model:id},resource=aircraftResources(appearance);
 assert.equal(resource.appearance.assetVersion,version);
 const b=await readFile(new URL('../../public'+resource.model,import.meta.url));
 const {scene}=await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');
 const root=scene.getObjectByName(resource.asset.root);
 assert.equal(root.userData.assetRevision,version);
 assert.equal(root.userData.uvLayout,resource.asset.uvLayout);
 const shell=scene.getObjectByName('Fuselage_shaped_pressure_shell');
 scene.updateMatrixWorld(true);
 const panes=[];
 for(const name of ['Forward','Sliding','Aft']){
  const left=scene.getObjectByName('Flight_deck_'+name+'_L');
  const right=scene.getObjectByName(id==='a319'&&name==='Forward'?'Sichuan_right_windshield':'Flight_deck_'+name+'_R');
  const a=left.geometry.attributes,b=right.geometry.attributes;
  assert.equal(a.position.count,b.position.count);
  const mirror=new THREE.Vector3(-1,1,1);
  const vertices=new Map();
  const key=p=>p.toArray().map(x=>Math.round(x*1e5)).join(',');
  for(let i=0;i<a.position.count;i++){
   const p=new THREE.Vector3().fromBufferAttribute(a.position,i).multiply(mirror);
   vertices.set(key(p),new THREE.Vector3().fromBufferAttribute(a.normal,i).multiply(mirror));
  }
  for(let i=0;i<b.position.count;i++){
   const p=new THREE.Vector3().fromBufferAttribute(b.position,i);
   const n=new THREE.Vector3().fromBufferAttribute(b.normal,i);
   assert(vertices.get(key(p))?.dot(n)>.999,name+' mirror');
   assert(n.dot(new THREE.Vector3(p.x,p.y-1,-1))>0,name+' outward normal');
   // The port shell is intact even on the A319.
   const ray=new THREE.Raycaster(p.multiply(mirror),n.multiply(mirror).negate(),0,.03);
   const hit=ray.intersectObject(shell)[0];
   assert(hit&&hit.distance>.002,name+' surface clearance');
  }
  panes.push(new THREE.Box3().setFromObject(right));
 }
 const [front,sliding,aft]=panes;
 assert(front.min.x>.03&&front.min.x<.07&&front.max.x<1);
 const heights=panes.map(p=>p.max.y-p.min.y);
 assert(Math.min(...heights)>.48&&Math.max(...heights)<.69);
 assert(sliding.max.z<aft.min.z+.10&&aft.max.z-aft.min.z>.6);
 const cam=new THREE.PerspectiveCamera();
 placeCockpitCamera(cam,{aircraft:appearance,x:0,y:0,z:0,pitch:0,roll:0,yaw:0});
 assert.deepEqual(cam.position.toArray(),eye);
 const ray=new THREE.Raycaster(cam.position,cam.getWorldDirection(new THREE.Vector3()));
 const pane=scene.getObjectByName('Flight_deck_Forward_L');
 pane.material.side=THREE.DoubleSide;
 const hit=ray.intersectObject(pane)[0];
 assert(hit&&hit.distance>1&&hit.distance<3);
});
test('aircraft batching preserves authored UV channels, tangent frames and vertex colours',()=>{
 const scene=new THREE.Group(),airframe=new THREE.Group();airframe.name='Airframe';scene.add(airframe);airframe.rotation.y=.3;
 const material=new THREE.MeshStandardMaterial(),expected=[];
 for(let i=0;i<2;i++){
  const geometry=new THREE.PlaneGeometry(2,1);
  geometry.setAttribute('uv1',geometry.attributes.uv.clone());
  geometry.attributes.uv1.setXY(0,.2+i*.1,.7);
  geometry.computeTangents();
  geometry.setAttribute('color',new THREE.Uint8BufferAttribute([255,0,0,0,255,0,0,0,255,255,255,255],3,true));
  const mesh=new THREE.Mesh(geometry,material);mesh.position.x=i*3;mesh.rotation.z=i*.4;airframe.add(mesh);mesh.updateMatrix();
  expected.push(geometry.toNonIndexed().applyMatrix4(mesh.matrix));
 }
 const sources=airframe.children.map(m=>({geometry:m.geometry,uv:[...m.geometry.attributes.uv.array]}));
 const v=createAircraftVisual({THREE,scene});
 try{
  assert.equal(airframe.children.length,1);
  const geometry=airframe.children[0].geometry;
  for(const name of ['position','normal','uv','uv1','tangent','color']){
   const attribute=geometry.getAttribute(name);assert(attribute,`missing ${name}`);
   const values=expected.flatMap(g=>[...g.getAttribute(name).array]);
   assert.equal(attribute.array.length,values.length);
   for(let i=0;i<values.length;i++)assert(Math.abs(attribute.array[i]-values[i])<1e-6,`${name}[${i}]`);
  }
  assert.equal(geometry.attributes.color.normalized,true);
  assert(geometry.attributes.color.array instanceof Uint8Array);
  for(const source of sources)assert.deepEqual([...source.geometry.attributes.uv.array],source.uv);
 }finally{v.dispose();expected.forEach(g=>g.dispose());}
});
test('aircraft batching keeps incompatible UV layouts and storage formats in separate batches',()=>{
 const scene=new THREE.Group(),material=new THREE.MeshStandardMaterial();scene.name='Airframe';
 for(const variant of ['plain','uv','uv1','tangent','uv16'])for(let i=0;i<2;i++){
  const geometry=new THREE.PlaneGeometry(1,1);
  if(variant==='plain')geometry.deleteAttribute('uv');
  if(variant==='uv1')geometry.setAttribute('uv1',geometry.attributes.uv.clone());
  if(variant==='tangent')geometry.computeTangents();
  if(variant==='uv16')geometry.setAttribute('uv',new THREE.Uint16BufferAttribute([0,65535,65535,65535,0,0,65535,0],2,true));
  scene.add(new THREE.Mesh(geometry,material));
 }
 const v=createAircraftVisual({THREE,scene});
 try{
  assert.equal(scene.children.length,5);
  assert(scene.children.every(m=>m.geometry.attributes.position.count===12));
  assert.equal(scene.children.filter(m=>!m.geometry.attributes.uv).length,1);
  assert.equal(scene.children.filter(m=>m.geometry.attributes.uv1).length,1);
  assert.equal(scene.children.filter(m=>m.geometry.attributes.tangent).length,1);
  const quantized=scene.children.find(m=>m.geometry.attributes.uv?.array instanceof Uint16Array);
  assert(quantized);assert.equal(quantized.geometry.attributes.uv.normalized,true);
  const triangleUvs=[0,65535,0,0,65535,65535,0,0,65535,0,65535,65535];
  assert.deepEqual([...quantized.geometry.attributes.uv.array],[...triangleUvs,...triangleUvs]);
 }finally{v.dispose();}
});
test('self-hosted exterior model has airliner dimensions, finite geometry and named moving systems',async()=>{const v=await model();try{const s=createFlight(null,{levelId:'takeoff'});v.update(s,0);const st=v.stats();assert(st.triangles>20000&&st.triangles<120000);assert(st.draws<100);const width=st.bounds.max[0]-st.bounds.min[0],length=st.bounds.max[2]-st.bounds.min[2];assert(width>35&&width<37);assert(length>37&&length<39);for(const name of['NoseGear','NoseSteering','MainGear_L','MainGear_R','Flap_L_0','Rudder','Fan_L','Fan_R'])assert(st.joints.includes(name),name);v.group.traverse(o=>{if(o.geometry)for(const name of Object.keys(o.geometry.attributes))assert([...o.geometry.attributes[name].array].every(Number.isFinite),o.name);});for(const p of[...AIRCRAFT_CONTACTS.main,...AIRCRAFT_CONTACTS.nose])assert.equal(p.y,-2.8);}finally{v.dispose();}});
test('visual animation follows actual actuator positions and cannot repair or change engine state',async()=>{const v=await model();try{const s=createFlight(null,{levelId:'ils-approach'});s.gear=true;s.gearPosition=.35;s.flaps=4;s.flapPosition=1.6;s.engines[0].status='failed';s.engines[0].spool=0;s.engines[0].n1=0;s.time=5;const before=structuredClone(s);v.update(s,.02);assert.deepEqual(s,before);const st=v.stats();assert.equal(st.gearPosition,.35);assert.equal(st.flapPosition,1.6);assert.equal(st.engines[0].status,'failed');assert.equal(st.engines[0].spool,0);s.time+=.1;v.update(s,.1);const later=v.stats();assert.equal(later.fanAngles.L,st.fanAngles.L);assert.notEqual(later.fanAngles.R,st.fanAngles.R);const paused=structuredClone(later.fanAngles);v.update(s,0);assert.deepEqual(v.stats().fanAngles,paused);}finally{v.dispose();}});

import {aircraftDefinition} from '../src/aircraft/registry.js';
import {chooseTractor,noseRadius} from '../src/traffic/tractors.js';
for(const id of ['a319','a320','a321-211','737-300','a330-203','a330-342','a380','b747-400']){
 test('authored nose tyres stay centred during coupling '+id,async()=>{
  const d=aircraftDefinition(id),appearance=d.defaultAppearance;
  const asset=d.visual.assetVersions[appearance.assetVersion];
  const bytes=await readFile(new URL('../../public/'+asset.path,import.meta.url));
  const {scene}=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
  const v=createAircraftVisual({THREE,scene,appearance});
  try{
   const steering=scene.getObjectByName(d.visual.rig.transforms.find(t=>t.signal==='steer').node);
   const carriers=d.visual.rig.wheels.map(w=>scene.getObjectByName(w.node)).filter(w=>w.parent===steering);
   assert(carriers.length);
   const anchor=v.anchors.nose[0],r=noseRadius(id);
   for(const op of ['push','arrival']){
    const spec=chooseTractor(id,op);
    for(const t of [0,.5,1,.5,0]){
     const lift=t*spec.lift,angle=spec.bar?t*.86:0;
     v.update({gear:true,gearPosition:1,ground:{coupling:{lift,angle,spin:0}}});
     const bounds=new THREE.Box3();
     for(const mesh of carriers)bounds.expandByObject(mesh,true);
     const center=bounds.getCenter(new THREE.Vector3());
     assert(Math.abs(center.x)<.01&&Math.abs(center.z-anchor.z)<.01,id+' axle');
     assert(Math.abs(center.y-anchor.y-lift-r)<.005,id+' height');
     assert(Math.abs(bounds.min.y-anchor.y-lift)<.006,id+' support');
     if(spec.opening)assert(bounds.max.x<spec.opening/2-.1&&bounds.min.x> -spec.opening/2+.1);
    }
   }
  }finally{v.dispose();}
 });
}

import {stepFlaps} from '../src/flight.js';
import {stepConfiguration} from '../src/sim/configuration.js';
for(const id of ['a320','a330-342','a380','a319','a321-211','a330-203'])test(id+' swept hinges retain the authored span during extension and ARS',async()=>{
 const d=aircraftDefinition(id),s=createFlight('takeoff',{aircraft:{model:id}});
 const path=d.visual.assetVersions[s.aircraft.assetVersion].path.split('?')[0];
 const b=await readFile(new URL('../../public/'+path,import.meta.url));
 const {scene}=await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');
 const v=createAircraftVisual({THREE,scene,appearance:s.aircraft});
 try{
  stepFlaps(s);stepConfiguration(s,10);v.update(s);
  for(const side of ['L','R'])for(const node of ['Slat_'+side,'Flap_'+side+'_0','Flap_'+side+'_1']){
   const joint=v.group.getObjectByName(node),mesh=joint.children[0],p=mesh.geometry.attributes.position;
   const slat=node.startsWith('Slat'),angle=joint.rotation.x;
   assert(Math.abs(angle-(slat?-s.slatAngle*Math.PI/180:d.flaps.angles[1]))<1e-6);
   const sections=new Map();
   for(let i=0;i<p.count;i++){
    const x=p.getX(i),prev=sections.get(x);
    if(prev==null||(slat?p.getZ(i)>p.getZ(prev):p.getZ(i)<p.getZ(prev)))sections.set(x,i);
   }
   assert(sections.size>10);
   for(const i of sections.values()){
    const before=new THREE.Vector3().fromBufferAttribute(p,i);
    const after=mesh.getVertexPosition(i,new THREE.Vector3()).applyQuaternion(joint.quaternion);
    // Only the skin thickness should rotate around the local hinge.
    assert(before.distanceTo(after)<.35,node+' at '+before.x);
   }
  }
  s.airborne=true;s.speed=120;stepConfiguration(s,10);v.update(s);
  assert.equal(v.stats().flapAngle,0);assert(v.stats().slatAngle>0);
 }finally{v.dispose();}
});

test('737-300 has mirrored forward glazing, sealed frames and unobstructed side panes',async()=>{
 const d=aircraftDefinition('737-300'),appearance=d.defaultAppearance;
 const asset=d.visual.assetVersions[appearance.assetVersion];
 const bytes=await readFile(new URL('../../public/'+asset.path,import.meta.url));
 const {scene}=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
 scene.updateMatrixWorld(true);
 const centers=[];
 for(const name of ['Windshield','SlidingWindow','AftWindow']){
  const panes=['L','R'].map(k=>{
   assert(scene.getObjectByName(name+'Frame_'+k)?.children.length);
   const o=scene.getObjectByName(name+'_'+k);
   assert.equal(o.material.name,'CockpitGlass');
   const box=new THREE.Box3().setFromObject(o,true);
   centers.push(box.getCenter(new THREE.Vector3()));
   return box;
  });
  const [left,right]=panes;
  for(const point of [left.min,left.max])point.x*=-1;
  [left.min.x,left.max.x]=[left.max.x,left.min.x];
  assert(left.equals(right),name);
  if(name==='Windshield'){
   assert(right.min.x>.02&&right.min.x<.06,'narrow centre post');
   assert(right.max.x>.8&&right.min.z<-12.9);
  }
 }
 // Join by physical position across material and UV seams. Each edge
 // around the nose must occur twice with opposite winding.
 const edges=new Map();
 for(const k of ['L','R'])scene.getObjectByName('Fuselage_'+k).traverse(o=>{
  if(!o.isMesh)return;
  const g=o.geometry,p=g.attributes.position;
  const at=i=>new THREE.Vector3().fromBufferAttribute(p,g.index?g.index.getX(i):i).applyMatrix4(o.matrixWorld);
  for(let i=0;i<(g.index?.count??p.count);i+=3){
   const points=[at(i),at(i+1),at(i+2)];
   if(points.every(v=>v.z>-10))continue;
   for(let j=0;j<3;j++){
    const a=points[j],b=points[(j+1)%3];
    if(a.z>-10&&b.z>-10)continue;
    const x=a.toArray().join(),y=b.toArray().join();
    assert.notEqual(x,y);
    const key=x<y?x+'/'+y:y+'/'+x;
    const pair=edges.get(key)??[0,0];
    pair[x<y?0:1]++;
    edges.set(key,pair);
   }
  }
 });
 for(const [edge,[forward,reverse]] of edges)assert(forward===1&&reverse===1,edge);
 const v=createAircraftVisual({THREE,scene,appearance});
 try{
  const hit=(origin,direction)=>new THREE.Raycaster(origin,direction.normalize()).intersectObject(v.group)[0]?.object.material.name;
  const {x,y,z}=d.geometry.cockpitEye;
  assert.equal(hit(new THREE.Vector3(x,y,z),new THREE.Vector3(0,0,-1)),'CockpitGlass');
  for(const center of centers){
   const outward=new THREE.Vector3(Math.sign(center.x),.25,Math.abs(center.x)<.6?-2:-.4);
   assert.equal(hit(center.clone().add(outward),outward.negate()),'CockpitGlass');
  }
 }finally{v.dispose();}
});

test('A380 forward glazing spans the nose and follows the shell on both sides',async()=>{
 const d=aircraftDefinition('a380'),asset=d.visual.assetVersions[d.defaultAppearance.assetVersion];
 const bytes=await readFile(new URL('../../public/'+asset.path,import.meta.url));
 const {scene}=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
 scene.updateMatrixWorld(true);
 const shell=scene.getObjectByName('Double_deck_pressure_shell');
 const panes=[];
 for(const name of ['Windshield','SlidingWindow','AftWindow']){
  const boxes=[];
  for(const side of [-1,1]){
   const pane=scene.getObjectByName(name+(side<0?'_L':'_R'));
   assert.equal(pane.material.name,'Blue black glazing');
   panes.push(pane);
   const box=new THREE.Box3().setFromObject(pane,true);
   if(side<0)[box.min.x,box.max.x]=[-box.max.x,-box.min.x];
   boxes.push(box);
   // From just outside each pane, the front face must precede the
   // pressure shell by only a few millimetres, including at the sides.
   const g=pane.geometry,p=g.attributes.position;
   const at=i=>new THREE.Vector3().fromBufferAttribute(p,g.index.getX(i)).applyMatrix4(pane.matrixWorld);
   for(let i=0;i<g.index.count;i+=3){
    const triangle=new THREE.Triangle(at(i),at(i+1),at(i+2));
    const center=triangle.getMidpoint(new THREE.Vector3()),normal=triangle.getNormal(new THREE.Vector3());
    assert(normal.dot(new THREE.Vector3(side,1,-1))>0,pane.name+' winding');
    const hit=new THREE.Raycaster(center,normal.negate(),0,.015).intersectObject(shell)[0];
    assert(hit&&hit.distance>.002,pane.name+' shell clearance');
   }
  }
  assert(boxes[0].equals(boxes[1]),name);
 }
 const front=(x,y)=>new THREE.Raycaster(new THREE.Vector3(x,y,-35),new THREE.Vector3(0,0,1)).intersectObjects([shell,...panes])[0]?.object;
 for(const y of [1.15,1.4,1.65]){
  assert(front(0,y)===shell,'continuous centre post');
  for(const side of [-1,1])for(const x of [.075,.5,.85,1.1]){
   assert.equal(front(side*x,y)?.name,side<0?'Windshield_L':'Windshield_R');
  }
 }
});

import {frameAircraft} from '../src/views/fleet-preview.js';
import {AIRLINE_AIRCRAFT,readAirlineAppearance} from '../src/missions/aircraft-selection.js';
for(const {model} of AIRLINE_AIRCRAFT)test(model+' Cloudline preview frames and releases the actual paint surface',async()=>{
 const appearance=readAirlineAppearance(null,model);
 const asset=aircraftDefinition(appearance).visual.assetVersions[appearance.assetVersion];
 const bytes=await readFile(new URL('../../public/'+asset.path,import.meta.url));
 const {scene}=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
 const paint=new THREE.Texture();
 let disposals=0,painted=0;
 paint.addEventListener('dispose',()=>disposals++);
 const v=createAircraftVisual({THREE,scene,appearance,paint});
 try{
  v.update({gearPosition:0,airborne:true});
  const {radius,height}=frameAircraft(v.group);
  assert(radius>14&&radius<50&&height>4&&height<28);
  v.group.updateMatrixWorld(true);
  v.group.traverseVisible(o=>{
   if(o.material?.name===asset.paintMaterial){painted++;assert(o.material.map===paint);}
  });
  assert(painted>0);
  for(const angle of [0,Math.PI/2,Math.PI,2.05]){
   const eye=new THREE.Vector3(Math.sin(angle),Math.tan(.32),Math.cos(angle)).multiplyScalar(100);
   assert(new THREE.Raycaster(eye,eye.clone().negate().normalize()).intersectObject(v.group).length,angle);
  }
 }finally{v.dispose();v.dispose();}
 assert.equal(disposals,1);
});
