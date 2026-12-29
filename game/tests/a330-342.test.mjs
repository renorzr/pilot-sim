import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {aircraftDefinition,validateAircraftDefinition} from '../src/aircraft/registry.js';
import {usesGroundAttitude} from '../src/sim/runway-contact.js';
import {aircraftFocusLocal} from '../src/replay/shot-geometry.js';
import {resolveAircraft,aircraftResources,aircraftIdentity,aircraftLiveries} from '../src/aircraft/catalog.js';
import {createAircraftVisual} from '../src/aircraft/visual.js';
import {createFlight,advanceFlight,restoreCheckpoint,setEngineStatus,setDetent,beginGoAround} from '../src/flight.js';
import {wheelSupportHeight,bodyGroundContact} from '../src/aircraft/ground-contact.js';
import {placeAircraft} from '../src/views/aircraft-pose.js';
import {stepEngines} from '../src/sim/engines.js';
import {stepAttitude} from '../src/sim/controls.js';
import {AIRPORTS,runwayOptions,airportRunwayId} from '../src/airports/registry.js';
import {airportAircraftAvailability,missionSupportsAircraft,readAirlineAppearance,saveAirlineAppearance,readAirlineAircraft,saveAirlineAircraft} from '../src/missions/aircraft-selection.js';
import {normalizeProgress,recordResult,missionRecord} from '../src/missions/progress.js';
import {getLevel} from '../src/missions/catalog.js';
import {FlightRecording} from '../src/replay/flight-recording.js';
const spec={model:'a330-342'},d=aircraftDefinition(spec),read=p=>readFile(new URL('../../'+p,import.meta.url));
const close=(a,b,t=1e-4)=>assert(Math.abs(a-b)<t,`${a} != ${b}`);
test('independent A330-342 definition, Trent rating, load, UV and immutable old identity',async()=>{
 assert.equal(d.visual.assetVersions[1].root,'SkylineA330342');assert.equal(d.defaultAppearance.uvLayout,'a330-342-uv1');assert.equal(d.operations.defaultMassTonnes,173);assert.equal(d.engines[0].maxThrustN,316300);assert.equal(d.authoring.engines.type,'Rolls-Royce Trent 772-60');
 const modelBytes=await read('public/'+d.visual.assetVersions[d.defaultAppearance.assetVersion].path),metadata=JSON.parse(await read('public/'+d.visual.assetVersions[d.defaultAppearance.assetVersion].path.replace('.glb','-metadata.json')));assert.equal(metadata.sha256,createHash('sha256').update(modelBytes).digest('hex'));
 assert.equal(d.authoring.dimensionsM.length,63.66);assert.equal(d.authoring.dimensionsM.span,60.3);assert.notDeepEqual(d.geometry.contacts,aircraftDefinition('a330-203').geometry.contacts);
 assert.equal(createFlight(null,{levelId:'history-af447'}).aircraft.model,'a330-203');
 const hashes=JSON.parse(await read('ops/assets/aircraft/af447-preserved.json'));
 for(const[path,hash]of Object.entries(hashes))assert.equal(createHash('sha256').update(await read(path)).digest('hex'),hash,path);
 assert.deepEqual(aircraftLiveries(spec).map(p=>p.id),['yunji-a330-342','cathay-bhll-2010']);
 for(const livery of aircraftLiveries(spec))for(const size of[2048,4096]){const r=aircraftResources({...spec,livery:livery.id},size),b=await read('public/'+r.paint.path);assert.equal(createHash('sha256').update(b).digest('hex'),r.paint.sha256);assert.equal(b.readUInt32LE(20),size);assert.equal(b.readUInt32LE(40),Math.log2(size)+1);assert(!r.model.startsWith('https:'));}
 assert.throws(()=>resolveAircraft({...spec,livery:'air-france-fgzcp-2009'}));assert.throws(()=>resolveAircraft({...spec,uvLayout:'a330-uv1'}));
});
test('authored dimensions, Trent parts, tyres, support pose, joints and read-only animation agree',async()=>{
 const b=await read('public/'+d.visual.assetVersions[d.defaultAppearance.assetVersion].path),g=await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');g.scene.updateMatrixWorld(true);
 const bounds=new THREE.Box3().setFromObject(g.scene),size=bounds.getSize(new THREE.Vector3());close(size.z,63.66);close(size.x,60.3);close(size.y,16.79);
 for(const name of ['Trent_700_nacelle','Trent_700_rolled_intake_lip','Trent_core_nozzle','Trent_exhaust_cone'])assert(g.scene.getObjectByName(name),name);
 const tyreFeet=[];g.scene.traverse(o=>{if(o.name.startsWith('Main_tyre')||o.name.startsWith('Nose_tyre')){const box=new THREE.Box3().setFromObject(o);tyreFeet.push({x:(box.min.x+box.max.x)/2,y:box.min.y,z:(box.min.z+box.max.z)/2});}});
 for(const p of [...d.geometry.contacts.main,...d.geometry.contacts.nose])assert(tyreFeet.some(q=>Math.hypot(q.x-p.x,q.y-p.y,q.z-p.z)<1e-4),JSON.stringify(p));
 const v=createAircraftVisual({THREE,scene:g.scene,appearance:spec}),s=createFlight(null,{levelId:'daxing-takeoff',aircraft:spec});
 try{
  const before=structuredClone(s);v.update(s,0);assert.deepEqual(s,before);const stats=v.stats();assert(stats.triangles>30000&&stats.triangles<100000);assert(stats.draws<90);
  s.gearPosition=0;s.flapPosition=4;s.slatAngle=23;s.spoilersDeployed=true;s.controls.rudderApplied=.5;s.ground.steering=.6;s.stickPitch=.5;s.stickRoll=.5;s.engines[0].n1=90;s.engines[1].n1=0;s.engines[1].status='failed';v.update(s,0);s.time+=.05;v.update(s,.05);
  const joint=n=>v.group.getObjectByName(n);assert(!joint('MainGear_L').visible);close(joint('Flap_L_0').rotation.x,32*Math.PI/180);assert(joint('Slat_L').position.z<3);assert(joint('Rudder').rotation.y!==0);assert(joint('NoseSteering').rotation.y!==0);assert(v.stats().fanAngles.L>0);assert.equal(v.stats().fanAngles.R,0);
  s.landed=true;s.throttle=0;s.reverse=true;s.engines[0].status='running';s.engines[0].spool=.5;s.engines[0].thrustN=-50000;v.update(s,0);assert(joint('Reverse_L').position.z>1);close(joint('Reverse_R').position.z,.65);
  s.gearPosition=1;s.pitch=.175;s.y=wheelSupportHeight(s);s.roll=0;assert.equal(bodyGroundContact(s),null);assert.equal(placeAircraft(v.group,s,d.geometry.contacts,()=>0),0);close(v.group.position.y,s.y);v.group.updateMatrixWorld(true);let bottom=Infinity;const point=new THREE.Vector3();joint('Airframe').traverse(o=>{if(o.geometry){const p=o.geometry.attributes.position;for(let i=0;i<p.count;i++){point.fromBufferAttribute(p,i).applyMatrix4(o.matrixWorld);bottom=Math.min(bottom,point.y);}}});assert(bottom>0,`actual mesh clearance ${bottom}`);s.pitch=.3;s.y=wheelSupportHeight(s);assert(bodyGroundContact(s));
 }finally{v.dispose();}
});
test('per-model paint preference, denied storage, strict replay identity and checkpoints',()=>{
 const m=new Map(),store={getItem:k=>m.get(k),setItem:(k,v)=>m.set(k,v)},a=resolveAircraft({...spec,livery:'cathay-bhll-2010'});saveAirlineAircraft(store,'a330-342');saveAirlineAppearance(store,a);assert.equal(readAirlineAircraft(store),'a330-342');assert.deepEqual(readAirlineAppearance(store,'a330-342'),a);assert.equal(readAirlineAppearance(store,'a319').livery,'yunji-a319');
 const denied={getItem(){throw Error('denied')},setItem(){throw Error('denied')}};assert.equal(readAirlineAppearance(denied,'a330-342').livery,'yunji-a330-342');assert.doesNotThrow(()=>saveAirlineAppearance(denied,a));m.set('pilot-sim.airline-livery.v1.a330-342','bad');assert.equal(readAirlineAppearance(store,'a330-342').livery,'yunji-a330-342');
 const s=createFlight(null,{levelId:'daxing-takeoff',aircraft:a}),r=new FlightRecording();r.observe(s);assert.equal(aircraftIdentity(r.sample(0,0).aircraft),aircraftIdentity(a));assert.equal(aircraftIdentity(restoreCheckpoint(s).aircraft),aircraftIdentity(a));assert.throws(()=>resolveAircraft({...a,definitionVersion:99}));assert.equal(resolveAircraft().model,'a320');
});
test('Trent spool takes actual time, N1 follows spool and failed reverse remains unavailable',()=>{
 const s=createFlight(null,{levelId:'daxing-takeoff',aircraft:spec});s.ground=null;for(let i=0;i<2;i++)setEngineStatus(s,i,'running');setDetent(s,'TOGA');stepEngines(s,80,.01);assert(s.engines[0].spool<.01);for(let i=0;i<420;i++)stepEngines(s,80,.01);assert(s.engines[0].spool>.60&&s.engines[0].spool<.70);close(s.engines[0].n1,24+s.engines[0].spool*74);assert(s.totalThrustN>350000);setEngineStatus(s,0,'failed');s.airborne=false;s.landed=true;s.throttle=0;s.reverse=true;for(let i=0;i<1500;i++)stepEngines(s,0,.01);assert.equal(s.engines[0].thrustN,0);assert(s.engines[1].thrustN<0);assert(s.propulsion.asymmetricMoment!==0);
});
test('selected runway admission enforces length, width, lineup and connected ground paths',()=>{
 for(const a of AIRPORTS)for(const r of runwayOptions(a.id))for(const takeoff of[false,true]){const id=airportRunwayId(a.id,r.id),answer=airportAircraftAvailability(id,'a330-342',{takeoff});if(answer.available){assert(r.length>=2600&&r.width>=45);const s=createFlight(null,{levelId:a.id+(takeoff?'-takeoff':'-landing'),runwayId:r.id,aircraft:spec});assert.equal(s.airportId,id);}else{assert(answer.reason);assert.throws(()=>createFlight(null,{levelId:a.id+(takeoff?'-takeoff':'-landing'),runwayId:r.id,aircraft:spec}));}}
 assert(!missionSupportsAircraft(getLevel('lga-jfk'),'a330-342'));
});

test('A330-342 paint UVs have separate readable left/right longitudinal projections',async()=>{
 const b=await read('public/'+d.visual.assetVersions[d.defaultAppearance.assetVersion].path),g=await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');const sides={left:[],right:[]};let surfaces=0;
 g.scene.traverse(o=>{if(!o.isMesh||o.material.name!==d.visual.assetVersions[1].paintMaterial)return;const p=o.geometry.attributes.position,uv=o.geometry.attributes.uv;assert(uv);surfaces++;for(let i=0;i<uv.count;i++)assert(Number.isFinite(uv.getX(i))&&Number.isFinite(uv.getY(i))&&uv.getX(i)>=0&&uv.getX(i)<=1&&uv.getY(i)>=0&&uv.getY(i)<=1);
  if(!o.name.includes('pressure_shell'))return;for(let i=0;i<p.count;i++)if(Math.abs(p.getX(i))>2&&Math.abs(p.getY(i)-1)<.3&&Math.abs(p.getZ(i))<15)sides[p.getX(i)<0?'left':'right'].push({z:p.getZ(i),u:uv.getX(i),v:uv.getY(i)});
 });assert(surfaces>20);for(const[side,p]of Object.entries(sides)){p.sort((a,b)=>a.z-b.z);assert(p.length>20);assert(side==='left'?p.at(-1).u>p[0].u:p.at(-1).u<p[0].u);assert(p.every(q=>side==='left'?q.v<.24:q.v>.24&&q.v<.48));}
});

test('non-default-runway achievements survive normalization when the default A330 departure is unavailable',()=>{
 const s=createFlight(null,{levelId:'pudong-takeoff',runwayId:'16L',aircraft:spec});
 // Isolated persistence fixture; control-integrated completion is tested separately.
 s.result={success:true,levelCleared:true,score:96};const p=recordResult(normalizeProgress({}),s);assert.equal(missionRecord(p,'pudong-takeoff','a330-342').bestScore,96);assert.deepEqual(normalizeProgress(p),p);assert(!missionRecord(p,'pudong-takeoff','a320'));
});


test('geometry-v1 and suspension definitions coexist with independent physical and replay contracts',()=>{
 for(const model of ['a330-342','a320']){
  const s=createFlight(null,{levelId:'daxing-takeoff',aircraft:{model}}),suspension=model==='a320';
  assert.equal(usesGroundAttitude(s),suspension);
  assert.equal(!!s.runwayContact,suspension);
  assert(aircraftFocusLocal('main-tyre',s).every(Number.isFinite));
  assert(aircraftFocusLocal('nose-wheel',s).every(Number.isFinite));
  const recording=new FlightRecording();recording.observe(s);
  const segment=recording.segments[0];assert.equal(segment.runwayContactChannelVersion,suspension?1:undefined);
  const replay=recording.sample(0,s.time);assert.equal(replay.aircraft.model,model);assert.equal(!!replay.runwayContact,suspension);
  const malformed=structuredClone(aircraftDefinition(s));
  delete malformed.geometry.runwayContact;delete malformed.geometry.groundContact;
  assert.throws(()=>validateAircraftDefinition(malformed),/Missing runway contact geometry/);
 }
});


test('geometry-v1 retains nose lowering after landing without affecting suspension aircraft',()=>{
 const s=createFlight(null,{levelId:'daxing-landing',aircraft:spec});
 Object.assign(s,{airborne:false,landed:true,pitch:.12,pitchRate:0,noseWheelDown:false});
 for(let i=0;i<400;i++)stepAttitude(s,.01);
 close(s.pitch,0);assert.equal(s.noseWheelDown,true);assert.equal(s.pitchRate,0);
});

for(const model of ['a330-342','a330-203'])for(const assetVersion of [1,2,3]){
 test(`${model} GLB v${assetVersion} rolls each main axle around its fixed centre`, async()=>{
  const definition=aircraftDefinition(model), appearance={model,assetVersion};
  const b=await read('public/'+definition.visual.assetVersions[assetVersion].path);
  const {scene}=await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');
  const visual=createAircraftVisual({THREE,scene,appearance});
  const joint=name=>scene.getObjectByName(name);
  const s=createFlight('takeoff',{aircraft:appearance});
  const sides=['L','R'].map(side=>{
   const gear=joint('MainGear_'+side), carrier=joint('MainWheels_'+side);
   return {gear,carrier,restY:gear.position.y,restRotation:carrier.quaternion.clone()};
  });
  try{
   s.time=0;s.airData.groundSpeed=0;
   visual.update(s,0);
   s.airData.groundSpeed=7;s.time+=.1;
   visual.update(s,.1);
   const axles=sides.flatMap(({carrier,restRotation})=>{
    close(carrier.quaternion.angleTo(restRotation),0);
    const tyres=[];
    carrier.traverse(mesh=>{
     if(!mesh.isMesh||mesh.material.name!=='Tyre')return;
     // Each tyre batch contains the two wheels on one axle. Measure both
     // wheel centres in the actual batch geometry after the rig update.
     const positions=mesh.geometry.attributes.position;
     mesh.geometry.computeBoundingBox();
     const split=mesh.geometry.boundingBox.getCenter(new THREE.Vector3()).x;
     const bounds=[new THREE.Box3(),new THREE.Box3()],vertex=new THREE.Vector3();
     for(let i=0;i<positions.count;i++){
      vertex.fromBufferAttribute(positions,i);
      bounds[Number(vertex.x>split)].expandByPoint(vertex);
     }
     assert(bounds.every(box=>!box.isEmpty()));
     tyres.push({mesh,centres:bounds.map(box=>box.getCenter(new THREE.Vector3()))});
    });
    assert.equal(tyres.length,2);
    return tyres.map(({mesh,centres})=>({carrier,mesh,centres}));
   });
   function checkAxles(phase){
    for(const {carrier,restRotation} of sides){
     close(carrier.quaternion.angleTo(restRotation),0);
     const offsets=axles.filter(axle=>axle.carrier===carrier).map(({mesh,centres})=>{
      const relative=carrier.matrixWorld.clone().invert().multiply(mesh.matrixWorld);
      const rotation=new THREE.Quaternion().setFromRotationMatrix(relative);
      const expected=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),phase);
      close(rotation.angleTo(expected),0);
      const points=centres.map(p=>p.clone().applyMatrix4(relative));
      for(const point of points){close(point.y,0);close(Math.abs(point.z),.8);}
      close(points[0].z,points[1].z);
      assert(points[0].x<points[1].x);
      return points[0].z;
     });
     close(Math.min(...offsets),-.8);close(Math.max(...offsets),.8);
    }
   }
   const radius=definition.visual.rig.wheelRadius;
   let phase=.7/radius;
   checkAxles(phase);
   for(const speed of [3.5,0]){
    s.airData.groundSpeed=speed;s.time+=.2;
    visual.update(s,.2);
    phase+=speed*.2/radius;
    checkAxles(phase);
   }

   const steer=joint('NoseSteering'), neutral=steer.rotation.y;
   if(s.ground)s.ground.steering=.6;
   s.controls.rudderApplied=.6;
   if(model==='a330-203')assert(s.runwayContact);
   if(s.runwayContact){
    for(const {gear} of sides)s.runwayContact.compression[gear.name]=.12;
   }
   visual.update(s,0);
   assert.notEqual(steer.rotation.y,neutral);
   for(const {gear,restY} of sides)close(gear.position.y,restY+(s.runwayContact?.compression[gear.name]??0));
   checkAxles(phase);

   const deployed=sides.map(({carrier})=>carrier.getWorldPosition(new THREE.Vector3()));
   s.gearPosition=.5;
   visual.update(s,0);
   for(const [i,{gear,carrier}] of sides.entries()){
    assert(gear.visible);
    assert(carrier.getWorldPosition(new THREE.Vector3()).distanceTo(deployed[i])>1);
   }
   checkAxles(phase);
   s.gearPosition=0;
   visual.update(s,0);
   for(const {gear} of sides)assert(!gear.visible);
   s.gearPosition=1;
   visual.update(s,0);
   for(const [i,{gear,carrier}] of sides.entries()){
    assert(gear.visible);
    close(carrier.getWorldPosition(new THREE.Vector3()).distanceTo(deployed[i]),0);
   }
   checkAxles(phase);
  }finally{visual.dispose();}
 });
}
