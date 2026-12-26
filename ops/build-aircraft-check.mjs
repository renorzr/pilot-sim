// Native GLB geometry/joint validation. No game state/result setters are used.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import * as THREE from '../game/node_modules/three/build/three.module.js';
import {GLTFLoader}from '../game/node_modules/three/examples/jsm/loaders/GLTFLoader.js';
import {createAircraftVisual}from '../game/src/aircraft/visual.js';
import {resolveAircraft} from '../game/src/aircraft/catalog.js';
import {aircraftDefinition} from '../game/src/aircraft/registry.js';
const file=process.argv[2]?pathToFileURL(process.argv[2]):new URL('../public/'+aircraftDefinition('a320').visual.assetVersions[resolveAircraft().assetVersion].path,import.meta.url),data=await fs.readFile(file),gltf=await new Promise((r,j)=>new GLTFLoader().parse(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'',r,j));
if(gltf.scene.getObjectByName('SkylineA330342')||gltf.scene.getObjectByName('SkylineA330')){
 const d=aircraftDefinition(gltf.scene.getObjectByName('SkylineA330342')?'a330-342':'a330-203'),v=createAircraftVisual({THREE,scene:gltf.scene,appearance:{model:d.id}});
 try{
  const s={aircraft:{model:d.id},time:0,gearPosition:1,flapPosition:0,controls:{},engines:[{status:'running',n1:24},{status:'running',n1:24}]},before=JSON.stringify(s);v.update(s,0);assert.equal(JSON.stringify(s),before);
  const stats=v.stats(),size=stats.bounds.max.map((n,i)=>n-stats.bounds.min[i]);for(const[a,b]of size.map((n,i)=>[n,[60.3,d.id==='a330-342'?16.79:17.39,d.authoring.dimensionsM.length][i]]))assert(Math.abs(a-b)<.001);assert(stats.triangles>30000&&stats.draws<90);
  for(const t of d.visual.rig.transforms)assert(v.group.getObjectByName(t.node),t.node);
  s.gearPosition=0;s.flapPosition=4;s.spoilersDeployed=true;v.update(s,0);assert(!v.group.getObjectByName('MainGear_L').visible);assert(v.group.getObjectByName('Flap_L_0').rotation.x>.6);
  console.log(JSON.stringify({model:d.id,dimensionsM:size,triangles:stats.triangles,draws:stats.draws,contacts:d.geometry.contacts,readOnly:true,rig:true},null,2));
 }finally{v.dispose();}
 process.exit(0);
}
const model=['a320','a319','a321-211'].find(id=>Object.values(aircraftDefinition(id).visual.assetVersions).some(a=>gltf.scene.getObjectByName(a.root)));
if(!model)throw Error('Unrecognized aircraft GLB root');
const appearance=resolveAircraft({model}),definition=aircraftDefinition(appearance),contacts=definition.geometry.contacts;
// Inspect the authored fairing before semantic material batching. It must blend
// around the fuselage, rather than recreate the old wide, suspended slab.
gltf.scene.updateMatrixWorld(true);const fairing=gltf.scene.getObjectByName('Wing_body_canoe_fairing');assert(fairing);const fairingBox=new THREE.Box3().setFromObject(fairing),fairingWidth=fairingBox.max.x-fairingBox.min.x;assert(fairingWidth<4.6&&fairingWidth>3.95);assert(fairingBox.min.y>-1.25&&fairingBox.min.y<-.93);const v=createAircraftVisual({THREE,scene:gltf.scene,appearance});
const state={aircraft:appearance,time:0,gearPosition:1,flapPosition:0,stickPitch:0,stickRoll:0,autoPilot:false,spoilersDeployed:false,controls:{rudderApplied:0,pitchCommand:0,rollCommand:0},engines:[{status:'running',spool:.5,n1:60,thrustN:60000},{status:'failed',spool:0,n1:6,thrustN:0}],airData:{groundSpeed:10},airborne:false,landed:false,throttle:.2};
try{
 const before=JSON.stringify(state);v.update(state,0);assert.equal(JSON.stringify(state),before);const down=v.stats();assert(down.triangles>40000&&down.triangles<100000);assert(down.draws<70);assert(down.materials<=11);assert(Math.abs(down.bounds.min[1]+2.8)<1e-5);assert(Math.abs(down.bounds.max[0]-(appearance.variant==='wingtip-fence'?17.05:17.9))<.005);assert(Math.abs(down.bounds.min[2]+(model==='a319'?14.65:model==='a321-211'?19.47:16.5))<1e-5);assert(Math.abs(down.bounds.max[2]-(model==='a319'?19.19:model==='a321-211'?25.04:21.07))<1e-5);assert(Math.abs(down.bounds.max[1]-8.96)<1e-5);
 let finite=true;v.group.traverse(o=>{if(o.geometry)for(const a of Object.values(o.geometry.attributes))for(const n of a.array)if(!Number.isFinite(n))finite=false;});assert(finite);
 const joint=name=>{const o=v.group.getObjectByName(name);assert(o,name);return o;};for(const n of['Fan_L','Fan_R','Slat_L','Flap_L_0','Spoiler_R_2','NoseGear','NoseSteering','Rudder'])joint(n);
 state.time=.05;v.update(state,.05);const fans=v.stats().fanAngles;assert(Math.abs(fans.L-3.45)<1e-6&&Math.abs(fans.R-.345)<1e-6);v.update(state,0);assert.deepEqual(v.stats().fanAngles,fans);
 state.gearPosition=0;state.flapPosition=4;state.spoilersDeployed=true;state.autoPilot=true;state.controls.pitchCommand=.045;state.controls.rollCommand=.18;v.update(state,0);assert(!joint('MainGear_L').visible&&!joint('NoseGear').visible);assert(joint('Flap_L_0').rotation.x>.6&&joint('Spoiler_L_0').rotation.x<-.9);assert(joint('Elevator_L').rotation.x<0&&joint('Aileron_R').rotation.x<0&&joint('Aileron_L').rotation.x>0);assert(joint('Slat_L').position.z<0);
 state.landed=true;state.reverse=true;state.throttle=0;state.engines[0].thrustN=-30000;v.update(state,0);assert(joint('Reverse_L').position.z>.9);assert.equal(joint('Reverse_R').position.z,.5);
 state.gearPosition=1;state.flapPosition=0;state.spoilersDeployed=false;state.autoPilot=false;state.stickPitch=state.stickRoll=0;v.update(state,0);const pitchDeg=model==='a321-211'?8:12;v.group.rotation.set(pitchDeg*Math.PI/180,0,0,'YXZ');v.group.position.y=2.8;v.group.updateMatrixWorld(true);const footY=Math.min(...contacts.main.map(p=>new THREE.Vector3(p.x,p.y,p.z).applyMatrix4(v.group.matrixWorld).y));v.group.position.y-=footY;v.group.updateMatrixWorld(true);let bodyMin=Infinity;const point=new THREE.Vector3();joint('Airframe').traverse(o=>{if(o.geometry){const p=o.geometry.attributes.position;for(let i=0;i<p.count;i++){point.fromBufferAttribute(p,i).applyMatrix4(o.matrixWorld);bodyMin=Math.min(bodyMin,point.y);}}});assert(bodyMin>.03,`${pitchDeg}-degree rotation belly/tail clearance ${bodyMin}`);
 const report={triangles:down.triangles,drawsGearDown:down.draws,materials:down.materials,bounds:down.bounds,fairing:{widthM:fairingWidth,bottomY:fairingBox.min.y,protrusionBelowPressureShellM:-.93-fairingBox.min.y},finite,actualGearAndFlapJoints:true,autopilotSurfaceCommands:true,failedFanAndReverseIndependent:true,pauseFreezesFans:true,[`bodyClearanceAt${pitchDeg}DegreeRotationM`]:bodyMin,contacts:contacts};await fs.writeFile(new URL(file.pathname.split('/').pop().replace(/\.glb$/, '-validation.json'),file),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));
}finally{v.dispose();}
