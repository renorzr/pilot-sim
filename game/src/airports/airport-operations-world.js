import {runwayPose,runwayView} from '../traffic/runway-movements.js';
import {tractors,TMX,apronGear} from '../traffic/tractors.js';
import * as THREE from 'three';
import {terrainHeight} from '../terrain/heightfield.js';
import {operationsPlan,liveries,vehicleLengths} from './airport-operations.js';
import {playerService,playerTug,responseFleet} from '../traffic/service.js';
import {guideGround,guideSUV} from '../traffic/guide-suv.js';
import {guideEligible,guideOnDuty} from '../traffic/follow-me.js';
import {standTraffic} from '../traffic/dispatch.js';
import {airliner,airbridge,apronNose,tractorBody,tugWheel,serviceVehicle,followPanel,registration,footprint,cabinWindows,equipmentBay} from './operations-models.js';

// Complementary screen-door masks keep the depth buffer opaque. During
// a transition exactly one of the two templates owns each shared pixel.
function masked(material){
 material.onBeforeCompile=shader=>{
  shader.vertexShader='attribute float coverage; varying float mask;\n'+
   shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nmask=coverage;');
  shader.fragmentShader='varying float mask;\n'+shader.fragmentShader.replace('#include <clipping_planes_fragment>',`
   #include <clipping_planes_fragment>
   float noise=fract(52.982 * fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
   if(mask<0.0 ? noise < 1.0+mask : noise >= mask) discard;`);
 };
 return material;
}
export function vehicleLod(distance,previous=distance){
 // Dead band for slow reversals and camera jitter, no frame-clock dependency.
 const d=Math.max(distance-10,Math.min(distance+10,previous));
 const ramp=(start,width)=>Math.min(1,Math.max(0,(d-start)/width));
 return {d,mid:ramp(380,80),far:ramp(870,160),visible:1-ramp(2400,240)};
}

export function createAirportOperations(root,airport){
 const group=new THREE.Group();
 group.name='apron-operations';
 root.add(group);
 const solid=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
 const fleetMaterial=masked(solid.clone());
 const lamp=masked(new THREE.MeshBasicMaterial({toneMapped:false}));
 const distances=new Map();
 const windows=new THREE.MeshBasicMaterial({side:THREE.DoubleSide,toneMapped:false});
 const shadow=new THREE.MeshBasicMaterial({color:0x111522,opacity:.24,transparent:true,
  depthWrite:false,polygonOffset:true,polygonOffsetUnits:-10,side:THREE.DoubleSide});
 const batches=new Map(),frustum=new THREE.Frustum(),sphere=new THREE.Sphere();
 const local=new THREE.Matrix4(),world=new THREE.Matrix4(),color=new THREE.Color();
 const roads=airport.scenery?.roadFleet?.(group,airport);
 let plan,key,replaying;
 function batch(name,geometry,material=solid){
  if(!batches.has(name)){
   // Five berths plus a crossing, two response units and a player crew.
   const fleet=plan.eligible*6+6;
   const capacity=name.startsWith('runway-')?36:name==='lights'?fleet*6:name.startsWith('tug-wheel')?fleet*4:name.startsWith('tow-')?fleet*3:name==='equipment'?fleet:plan.eligible*2+5;
   const mesh=new THREE.InstancedMesh(geometry(),material,capacity);
   if(material===lamp||material===fleetMaterial){
    const attr=new THREE.InstancedBufferAttribute(new Float32Array(capacity),1);
    mesh.geometry.setAttribute('coverage',attr.setUsage(THREE.DynamicDrawUsage));
   }
   mesh.name=name;
   mesh.frustumCulled=false; // Per stand, before submitting either LOD.
   mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
   mesh.count=0;
   group.add(mesh);
   batches.set(name,mesh);
  }
  return batches.get(name);
 }
 function put(mesh,matrix,tint,coverage=1){
  mesh.geometry.attributes.coverage?.setX(mesh.count,coverage);
  mesh.setMatrixAt(mesh.count,matrix);
  if(tint!==undefined)mesh.setColorAt(mesh.count,color.setHex(tint));
  mesh.count++;
 }
 function place(s,x,y,z,rotation=0,w=1,h=1,l=1){
  local.makeRotationY(rotation).scale(scale.set(w,h,l)).setPosition(x,y,z);
  return world.multiplyMatrices(s.base,local);
 }
 const scale=new THREE.Vector3();
 function prepare(seed,night,recorded){
  distances.clear();
  // Only the rendering copy owns matrices and mutable LOD state. The
  // recorded roster already includes the chosen stands, routes and teams.
  plan=recorded?{...recorded,stands:recorded.stands.map(stand=>({...stand}))}:operationsPlan(airport,seed,night)??(airport.event?{eligible:0,stands:[],response:[]}:null);
  for(const s of plan?.stands??[]){
   s.y=terrainHeight(s.x,s.z,airport.id)+.07;
   s.base=new THREE.Matrix4().makeRotationY(-s.yaw).setPosition(s.x,s.y,s.z);
   s.airframe=place(s,0,0,0,0,s.span/36,s.span>36?1.45:1,s.length/38).clone();
   s.parking=s.bays.map(l=>{
    const length=vehicleLengths[l.kind];
    return place(s,l.side*l.home,.02,l.z,l.side*Math.PI/2,1,1,length).clone();
   });
   if(s.bridge){
    const point=airport.project(...airport.data.structures.bridges[s.bridge].posts.at(-1));
    const fixed=airport.data.osm.features.find(f=>f.id===s.bridge).architecture;
    const pier=terrainHeight(point.x,point.z,airport.id)+fixed.baseAboveGroundM+fixed.heightM/2-s.y;
    const end=new THREE.Vector3(point.x,0,point.z).applyMatrix4(s.base.clone().invert());
    const door=-s.length*.346,dx=-s.span/18-end.x,dz=door-end.z;
    // Shear, keeping the two end faces vertical at different sill levels.
    const cabin=s.span>36?5.8:4.32;
    s.link=place(s,end.x+dx/2,(pier+cabin)/2,door-dz/2,-Math.atan2(dz,dx),Math.hypot(dx,dz)).clone();
    s.link.elements[1]=cabin-pier;
   }
  }
 }
 const base=new THREE.Matrix4(),spin=new THREE.Matrix4();
 let vehicles=0,playerVehicles=0,playerTow=null,playerCrew=[];
 const heights={bus:3.3,baggage:1.72,tug:1.72,patrol:1.85,belt:3.6,stairs:3.6,fire:3.15};
 function drawVehicle(camera,v,night,player=false){
  sphere.center.set(v.x,v.deck??(terrainHeight(v.x,v.z,airport.id)+(v.kind==='tug'?0:.07)),v.z);
  sphere.radius=v.length+(v.bar||2);
  const distance=camera.position.distanceTo(sphere.center);
  if(distance>2650||!frustum.intersectsSphere(sphere))return;
  const {d,mid,far,visible}=vehicleLod(distance,replaying?distance:distances.get(v.id));
  distances.set(v.id,d);
  if(!visible)return;
  vehicles++;
  if(player)playerVehicles++;
  base.makeRotationY(-v.yaw).setPosition(sphere.center);
  const guide=v.kind==='follow';
  if(guide){
   const {y,dx,dz}=guideGround(v,airport.id);
   base.elements[13]=y;
   base.elements[1]=dx;
   base.elements[9]=dz;
  }
  const s={base};
  const spec=v.kind==='tug'?(tractors[v.tractor]??TMX):null;
  function body(suffix,mask){
   const name=spec&&spec!==TMX?spec.id:v.kind;
   const mesh=batch(name+suffix,()=>spec?tractorBody(spec,!suffix):serviceVehicle(v.kind,v.length,!suffix,suffix==='-far'),fleetMaterial);
   // Reflective fleet paint keeps the outline readable under apron lights.
   if(guide)mesh.setColorAt(mesh.count,color.setScalar(night?4:1));
   put(mesh,base,undefined,mask*(v.coverage??1));
  }
  if(spec){
   const {front,rear,track,wheelbase,radius,opening,pin}=spec;
   const mask=visible*(v.coverage??1);
   for(const side of [-1,1])for(const axle of [front,rear]){
    const x=side*track/2,tangent=Math.tan(v.steer??0);
    const angle=axle===rear?0:Math.atan2(wheelbase*tangent,wheelbase-x*tangent);
    const m=place(s,x,0,axle,-angle);
    if(v.travel)m.multiply(spin.makeTranslation(0,radius,0)).multiply(spin.makeRotationX(v.travel/radius)).multiply(spin.makeTranslation(0,-radius,0));
    put(batch('tug-wheel-'+spec.id,()=>tugWheel(spec),fleetMaterial),m,undefined,mask);
   }
   if(v.bar){
    const h=2*v.r+.12;
    const joint={base:base.clone().multiply(spin.makeRotationY(-(v.hinge??0)))};
    const bar=batch('tow-bar',()=>new THREE.BoxGeometry(),lamp);
    put(bar,place(joint,0,h,-pin/2,0,.125,.11,pin),0xffb120,mask);
    // Clevis cheeks bridge the rake of the steering strut above the tyre.
    // The split socket closes around the eye only after the approach.
    for(const side of [-1,1]){
     put(bar,place(joint,side*(.12+.06*(1-v.clamp)),h,-pin-.035,0,.04,.13,.36),0x66737f,mask);
    }
    for(const z of [-pin,0])put(batch('tow-joint',()=>new THREE.CylinderGeometry(.095,.095,.2,12),lamp),
     place(joint,0,h,z),0x87949b,mask);
   }else if(opening){
    // Opposed rollers tangent to the tyre. Split rear gate retracts into
    // the arms before the vehicle moves away. Both supports rise together.
    const roller=batch('tow-roller',()=>new THREE.CylinderGeometry(.09,.09,1,16).rotateZ(Math.PI/2),lamp);
    const d=Math.sqrt((v.r+.09)**2-(v.r-.13)**2),y=.13+v.lift;
    put(roller,place(s,0,y,-pin+d,0,opening+.16),0xe8a123,mask);
    for(const side of [-1,1]){
     const span=.08+opening/2*v.clamp;
     put(roller,place(s,side*(opening/2+.08-span/2),y,-pin-d,0,span),0xe8a123,mask);
     put(batch('tow-lift',()=>new THREE.BoxGeometry(),lamp),
      place(s,side*(opening/2+.085),y+.06,-pin,0,.16,.24,2*d+.23),0x586670,mask);
    }
   }
  }
  if(mid<1)body('',1-mid);
  if(mid>0&&far<1)body('-mid',mid<1?-mid:1-far);
  if(far>0)body('-far',far<1?-far:visible);
  if(guide){
   const {bar,headlamp,tailLamp,halfWidth,length}=guideSUV;
   const mask=visible*(v.coverage??1),active=v.state!=='standby';
   if(!mid&&mask===1)put(batch('follow-shadow',()=>new THREE.PlaneGeometry(halfWidth*2,length-.18).rotateX(-Math.PI/2),shadow),
    place(s,0,.032,length/2));
   if(!active){
    put(batch('follow-stencil',followPanel,fleetMaterial),base,0xa59b67,mask);
    return;
   }
   put(batch('follow-panel',followPanel,lamp),base,0xffed59,mask);
   const bottom=bar.bottom+bar.base;
   put(batch('follow-bar',()=>new THREE.BoxGeometry(),lamp),
    place(s,0,(bottom+bar.top)/2,(bar.front+bar.rear)/2,0,bar.width,bar.top-bottom,bar.rear-bar.front),
    v.beacon?0xffb800:0xa55100,mask);
   if(v.lights&&far<1)for(const side of [-1,1])for(const light of [headlamp,tailLamp]){
    const {x,y,z,w,h,d}=light;
    put(batch('lights',()=>new THREE.BoxGeometry(),lamp),place(s,side*x,y,z,0,w,h,d),
     light===headlamp?0xfff9d0:0xff2412,mask*(1-far));
   }
   return;
  }
  if(!v.lights&&!v.beacon)return;
  const bulbs=batch('lights',()=>new THREE.BoxGeometry(1,1,1),lamp);
  const size=Math.min(2,Math.max(.24,distance*.00135));
  function light(along,y,cross,rgb,k=1,mask=visible){
   const r=size*k;
   put(bulbs,place(s,cross,y,along,0,r*1.3,r,r),rgb,mask*(v.coverage??1));
  }
  if(v.lights&&far<1)for(const side of [-1,1]){
   light(-.06,.83,side*(spec?spec.width/2-.27:.81),0xfff9d0,1,1-far);
   light(v.length,.73,side*(spec?spec.width/2-.27:.81),v.state==='reverse'?0xffffff:0xff2412,1,1-far);
  }
  if(v.beacon||night){
   const rgb=v.kind==='fire'?0xff2812:v.kind==='patrol'?0x249cff:0xffa000;
   light(spec?(spec.bar?1.45:spec.lift>.2?4.5:3.87):.86,spec?spec.height+.12:heights[v.kind]??2.68,0,v.beacon?rgb:0x89430b,v.beacon&&night?1.65:1);
  }
  if(v.work&&night&&far<1)light(-.08,1.34,0,0xffcf68,1,1-far);
 }
 let runways=[];
 const inView=p=>{
  sphere.center.set(p.x,terrainHeight(p.x,p.z,airport.id)+5,p.z);
  sphere.radius=45;
  return frustum.intersectsSphere(sphere);
 };
 function drawRunway(state,camera,m){
  if(!m||m.kind==='arrival'&&m.start==null)return;
  const p=runwayPose(m,state.time);
  const y=terrainHeight(p.x,p.z,airport.id)+.07;
  sphere.center.set(p.x,y+p.height+5,p.z);
  sphere.radius=23;
  const d=camera.position.distanceTo(sphere.center);
  // Approach starts outside the camera range. Ramp from the horizon as
  // separation closes. A departing aircraft keeps climbing out of view.
  const range=m.horizon?Math.min(16000,m.horizon+(state.time-m.start)*110):16000;
  const mask=Math.min(1,(range-d)/(m.horizon?450:1800));
  const runway={...p,id:m.id,strip:m.strip,kind:m.kind,primary:m.primary,d,visible:false};
  runways.push(runway);
  if(mask<=0||!frustum.intersectsSphere(sphere))return;
  runway.visible=true;
  // Rotate about the main tyres, including the nose gear and paint.
  base.makeRotationY(-p.yaw).setPosition(p.x,y+p.height,p.z)
   .multiply(spin.makeTranslation(0,0,2.3))
   .multiply(spin.makeRotationX(p.pitch))
   .multiply(spin.makeTranslation(0,0,-2.3));
  const near=d<1800;
  put(batch('runway-body-'+near,()=>airliner(near,false,false),fleetMaterial),base,undefined,mask);
  put(batch('runway-paint-'+near,()=>airliner(near,true),fleetMaterial),base,liveries[plan.stands[0]?.carrier]??liveries.CA,mask);
  if(near){
   const gear=apronGear.a320;
   put(batch('runway-nose',()=>apronNose(gear,false),fleetMaterial),place({base},0,0,gear.z),undefined,mask);
  }
  // Keep the tail strobe and navigation lights legible at approach ranges.
  const lights=batch('runway-lamps',()=>new THREE.BoxGeometry(),lamp);
  const size=Math.min(5,Math.max(.24,d*.00048));
  for(const x of [-18,18]){
   const flash=state.time%1.3<.12;
   put(lights,place({base},x,4.4,7,0,size,size,size),flash?0xffffff:x<0?0xff2712:0x20ff91,mask);
  }
  put(lights,place({base},0,6,18,0,size,size,size),0xfff5e2,mask);
  if(p.height<15&&d<3000){
   local.makeRotationY(-p.yaw).setPosition(p.x,y,p.z);
   put(batch('runway-shadow',footprint,shadow),local);
  }
 }
 function update(state,camera,night){
  const replay=state.recordedTraffic;
  if(replay&&state.airportId!==airport.id){
   for(const mesh of batches.values()){mesh.count=0;mesh.visible=false;}
   runways=[];vehicles=playerVehicles=0;playerCrew=[];playerTow=null;
   return;
  }
  replaying=!!replay;
  if(replay)night=replay.night;
  const seed=state.operationsSeed??0,next=replay?(replay.plan??null):seed+'/'+night;
  if(next!==key){
   if(replay&&!replay.plan)plan={eligible:replay.eligible??0,stands:[],response:[]};
   else prepare(seed,night,replay?.plan);
   key=next;
  }
  if(!plan)return;
  roads?.update(state,camera,night);
  for(const mesh of batches.values())mesh.count=0;
  frustum.setFromProjectionMatrix(local.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  vehicles=playerVehicles=0;
  const tow=replay?replay.tow:playerTug(state,night);
  playerTow=tow;
  if(tow)drawVehicle(camera,tow,night,true);
  playerCrew=replay?replay.crew??[]:playerService(state,night);
  for(const job of playerCrew)drawVehicle(camera,job,night,true);
  const traffic=state.traffic;
  runways=[];
  if(state.airportId===airport.id){
   if(!replay)runwayView(state,inView);
   const movements=state.recordedRunways??traffic?.runways??[];
   for(const m of movements)drawRunway(state,camera,m);
  }
  if(traffic?.guide&&traffic.airport===state.airportId&&(replay||guideOnDuty(state)))
   drawVehicle(camera,traffic.guide,night,true);
  if(traffic?.parkedGuides&&traffic.airport===state.airportId&&(replay||guideEligible(state)))
   for(const parked of traffic.parkedGuides)drawVehicle(camera,parked,night);
  if(traffic?.airport===state.airportId&&traffic||!replay&&!traffic&&state.ground&&!state.historical){
   for(const crew of responseFleet(plan,(traffic?.ticks??0)*.1,night))drawVehicle(camera,crew,night);
  }
  for(const s of plan.stands){
   const {plane,jobs,road,tug,queued,vacant}=standTraffic(s,state,night);
   if(tug)drawVehicle(camera,{...tug,deck:terrainHeight(plane.x,plane.z,airport.id)+.07},night);
   if(queued)drawAircraft(s,queued);
   if(road)drawVehicle(camera,road,night);
   if(jobs)for(const job of jobs)drawVehicle(camera,job,night);
   if(!vacant)drawAircraft(s,plane,jobs,tug);
  }
  function drawAircraft(s,plane,jobs,tug){
   let body=s.airframe;
   const p=plane??s;
   const y=plane?terrainHeight(p.x,p.z,airport.id)+.07:s.y;
   sphere.center.set(p.x,y+5,p.z);
   sphere.radius=s.radius+2;
   const d=camera.position.distanceToSquared(sphere.center);
   if(d>6200**2||!frustum.intersectsSphere(sphere))return;
   if(plane)body=local.makeRotationY(-p.yaw).scale(scale.set(s.span/36,s.span>36?1.45:1,s.length/38)).setPosition(p.x,y,p.z);
   const near=d<850**2,detail=d<360**2;
   if(near){
    const gear=apronGear[s.type];
    base.makeRotationY(-p.yaw).setPosition(p.x,y+(tug?.lift??0),p.z);
    const nose=base.multiply(spin.makeTranslation(0,0,gear.z));
    put(batch('nose-'+s.type,()=>apronNose(gear,s.span>36)),nose);
   }
   put(batch(near&&!detail?'body-mid':'body'+near,()=>airliner(near,false,detail)),body);
   put(batch('paint'+near,()=>airliner(near,true)),body,liveries[s.carrier]);
   if(detail)put(batch(s.carrier,()=>registration(s.carrier)),body);
   if(d<1900**2)put(batch('contact',footprint,shadow),body);
   if(s.link&&!plane)put(batch('link',airbridge),s.link);
   if(detail&&!plane)for(const bay of s.parking)put(batch('equipment',equipmentBay),bay);
   if(d<1150**2){
    if(night)put(batch('cabin',cabinWindows,windows),body,
     jobs?.some(v=>v.work)?0xffdda3:jobs?.length?0xb99c7c:0x514939);
   }
  }
  for(const mesh of batches.values()){
   mesh.visible=mesh.count>0;
   if(!mesh.visible)continue;
   const coverage=mesh.geometry.attributes.coverage;
   if(coverage)coverage.needsUpdate=true;
   mesh.instanceMatrix.needsUpdate=true;
   if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
  }
 }
 return {update,stats(){
  if(!plan)return null;
  const {stands,response,...counts}=plan;
  return {...counts,runways,roads:roads?.stats(),vehicles,playerVehicles,playerTow,playerCrew,calls:group.children.filter(m=>m.visible).length};
 },dispose(){
  roads?.dispose();
  group.removeFromParent();
  for(const mesh of batches.values()){mesh.dispose();mesh.geometry.dispose();}
  solid.dispose();fleetMaterial.dispose();lamp.dispose();windows.dispose();shadow.dispose();batches.clear();
 }};
}
