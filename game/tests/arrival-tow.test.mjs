import {bodyPoint} from '../src/sim/body-transform.js';
import {tractors} from '../src/traffic/tractors.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {departureOf} from '../src/missions/ground.js';
import {ARRIVAL_TAXI} from '../src/missions/taxi-in.js';
import {AIRPORTS,airportOf,airportRunwayId,runwayOptions,runwayOf} from '../src/airports/registry.js';
import {AIRLINE_AIRCRAFT,airportSupportsAircraft} from '../src/missions/aircraft-selection.js';
import {aircraftArrival} from '../src/missions/aircraft-ground.js';
import {aircraftDefinition} from '../src/aircraft/registry.js';
import {cityRay,sweptCityContact} from '../src/terrain/city-obstacles.js';
import {buildings} from './ground-buildings.mjs';
import {pavement,wheelCheck} from '../../ops/lib/arrival-clearance.mjs';
import {atTowEntry,towTrack,beginDock,TOW_APPROACH,TOW_EXIT} from '../src/traffic/arrival-tow.js';
import {aircraftContacts} from '../src/aircraft/contact-anchors.js';
import {offset} from '../src/traffic/routes.js';
import {terrainHeight} from '../src/terrain/heightfield.js';
import inventory from '../src/airports/data/airport-operations.json' with {type:'json'};
import {sceneryFrame} from '../src/regions/scenery-frame.js';

function pickup(points,stop,aircraft){
 let remaining=0;
 for(let i=points.length-1;i>0&&remaining<50;i--){
  const a=points[i-1],b=points[i],length=Math.hypot(a.x-b.x,a.z-b.z);
  const yaw=Math.atan2(b.x-a.x,a.z-b.z);
  for(let d=Math.min(length,50-remaining);d>=0;d-=.5){
   const s={...offset({...b,yaw},0,d),airData:{groundSpeed:3},
    aircraft,ground:{stand:stop.ref,stage:'taxi-in',arrival:true,runwayVacated:true,routeIndex:i,points,stop}};
   if(atTowEntry(s))return s;
  }
  remaining+=length;
 }
}

test('tow capture requires low speed, route progress, heading and room to stop',()=>{
 const {exits,stand}=ARRIVAL_TAXI.hongkong;
 const s=pickup(exits[0].points,stand);
 assert(s);
 for(const patch of [{airborne:true},{airData:{groundSpeed:7}},{yaw:s.yaw+Math.PI},
  {...offset(s,9,0)},{...offset(stand,0,12)},{ground:{...s.ground,routeIndex:1}},
  {ground:{...s.ground,runwayVacated:false}}])assert(!atTowEntry({...s,...patch}));
});

for(const base of AIRPORTS)test('tow clearance '+base.id,()=>{
 let routes=0,models=0;
 for(const option of runwayOptions(base.id)){
  const airportId=airportRunwayId(base.id,option.id),airport=airportOf(airportId);
  const pack=ARRIVAL_TAXI[airportId],surface=pavement(airport,departureOf(airportId)?.handoff);
  const contact=buildings(airport),checked=new Set();
  const bays=inventory[base.id].stands.map(sceneryFrame(base,airport).point)
   .filter(p=>Math.hypot(p.x-pack.stand.x,p.z-pack.stand.z)<200);
  const clear=(p,r)=>bays.every(b=>Math.hypot(p.x-b.x,p.z-b.z)>b.radius+r);
  routes+=pack.exits.length;
  for(const {model} of AIRLINE_AIRCRAFT){
   if(!airportSupportsAircraft(airportId,model))continue;
   const aircraft={model},nose=aircraftContacts(model).nose[0].z;
   const {stand:stop,exits}=aircraftArrival(pack,aircraft);
   const off=wheelCheck(surface,model),geometry=aircraftDefinition(model).geometry.cityEnvelope;
   for(const {ref,points} of exits){
    const entry=pickup(points,stop,aircraft),label=[airportId,model,ref].join(' ');
    assert(entry,label+' capture');
    models++;
    const start=offset(entry,0,-2.5),key=[model,start.x,start.z,start.yaw].join('/');
    if(checked.has(key))continue;
    checked.add(key);
    const state={...entry,...start,airportId};
    beginDock(state);
    const {line}=towTrack(state.ground.tow),spec=tractors[state.ground.tow.tractor];
    let prev=null,rear;
    function tug(p){
     const y=terrainHeight(p.x,p.z,airportId)+.9;
     const a={...p,y},b={...offset(p,0,spec.length),y};
     assert(clear(offset(p,0,spec.length/2),Math.hypot(spec.length,spec.width)/2),label+' tug bay');
     assert(!cityRay(a,b,airportId,{horizontal:spec.width/2,vertical:spec.height/2}),label+' tug obstacle');
     for(const x of [-spec.track/2,spec.track/2])for(const z of [spec.front,spec.rear]){
      const q=offset(p,x,z);
      assert(surface(q.x,q.z),label+' tug pavement');
     }
    }
    for(let i=0;i<line.length;i++){
     const p=line[i];
     assert(Math.abs(p.steer)<spec.limit,label+' steering '+p.steer);
     const hitch={...offset(p,0,nose),yaw:p.tugYaw};
     const body={...offset({...hitch,yaw:p.barYaw},0,spec.pin),yaw:p.tugYaw};
     const axle=offset(body,0,spec.rear);
     if(rear){
      const mid=(axle.yaw+rear.yaw)/2;
      assert(Math.abs((axle.x-rear.x)*Math.cos(mid)+(axle.z-rear.z)*Math.sin(mid))<.0005,label+' skid');
     }
     rear=axle;
     if(i%10&&i!==line.length-1)continue;
     for(const [x,,z] of aircraftDefinition(model).geometry.silhouette)
      assert(clear(offset(p,x,z),1),label+' wing or tail');
     const pose={...p,airportId,aircraft,y:runwayOf({airportId,aircraft}).ground,pitch:0,roll:0};
     assert(!off(p.x,p.z,p.yaw),label+' wheels');
     assert(!contact(p,geometry)&&!sweptCityContact(prev??pose,pose),label+' airframe');
     prev=pose;
     tug(body);
     if(!i||i===line.length-1)for(let gap=.5;gap<=(i?TOW_APPROACH:TOW_EXIT);gap+=.5)tug(offset(body,0,gap));
    }
   }
  }
 }
 console.log(base.id,routes,'routes',models,'aircraft routes');
});

import {beforeTaxiInPhysics,skipTow} from '../src/missions/taxi-in.js';
import {createFlight,saveCheckpoint,restoreCheckpoint} from '../src/flight.js';
import {playerTug} from '../src/traffic/service.js';
import {FlightRecording} from '../src/replay/flight-recording.js';

for(const model of [...AIRLINE_AIRCRAFT.map(a=>a.model),'a330-203'])test('arrival coupling '+model,()=>{
 // Deterministic stopped pickup on a real stand lead. Include the historical
 // A330 definition at the component boundary without enabling new missions.
 const s=createFlight('takeoff',{airportId:'daxing',aircraft:{model},operationsSeed:11});
 const {stand:stop,exits}=aircraftArrival(ARRIVAL_TAXI.daxing,s);
 const entry=pickup(exits[0].points,stop,s.aircraft);
 Object.assign(s,offset(entry,0,-2.5),{ground:{...entry.ground,stage:'tow-stop',since:0}});
 beforeTaxiInPhysics(s,.02);
 const spec=tractors[s.ground.tow.tractor];
 assert.equal(spec.id,model==='a380'?'tpx500-v1':model==='737-300'?'tmx150-v1':'tpx200-v1');
 const stages=new Set();
 for(let i=0;i<2000&&s.ground.tow;i++){
  s.time+=.02;
  beforeTaxiInPhysics(s,.02);
  const g=s.ground,v=playerTug(s,false);
  if(!v)break;
  if(v.lift)assert.equal(v.clamp,1);
  if(g.stage==='tow-in'){
   assert.equal(v.lift,spec.lift);
   const pin=offset({...v,yaw:v.yaw+v.hinge},0,-spec.pin),anchor=aircraftContacts(s).nose[0];
   const nose=bodyPoint(s,{x:0,y:anchor.y+v.r+spec.lift+(s.runwayContact?.compression?.NoseGear??0),z:anchor.z});
   assert(Math.abs(v.deck+spec.lift+v.r-nose.y)<1e-6);
   assert(Math.hypot(pin.x-nose.x,pin.z-nose.z)<1e-6);
  }
  if(stages.has(g.stage)||s.time-g.since<.3)continue;
  stages.add(g.stage);
  saveCheckpoint(s,'tow');
  const retry=restoreCheckpoint(s),rec=new FlightRecording();
  rec.observe(s);
  for(const q of [retry,rec.sample(0,s.time)]){
   const restored=playerTug(q,false);
   assert.equal(restored.tractor,v.tractor);
   assert.equal(restored.lift,v.lift);
   assert(Math.hypot(restored.x-v.x,restored.z-v.z)<.0001);
  }
  assert(skipTow(retry)&&!skipTow(retry));
  assert(!retry.ground.coupling&&!playerTug(retry,false));
  assert.equal(retry.x,stop.x);assert.equal(retry.z,stop.z);
 }
 assert.equal(stages.size,3);
 assert.equal(s.ground.stage,'parking');
 assert(!s.ground.coupling&&!playerTug(s,false));
 assert(Math.hypot(s.x-stop.x,s.z-stop.z)<.001);
});
