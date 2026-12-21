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
import {atTowEntry,towTrack,TOW_BAR,TOW_APPROACH,TOW_EXIT} from '../src/traffic/arrival-tow.js';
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
    const {line}=towTrack({start,stop,nose});
    let prev=null,rear;
    function tug(p){
     const y=terrainHeight(p.x,p.z,airportId)+.9;
     const a={...p,y},b={...offset(p,0,4),y};
     assert(clear(offset(p,0,2),3),label+' tug bay');
     assert(!cityRay(a,b,airportId,{horizontal:1.2,vertical:.85}),label+' tug obstacle');
     for(const x of [-1,1])for(const z of [.76,3.24]){
      const q=offset(p,x,z);
      assert(surface(q.x,q.z),label+' tug pavement');
     }
    }
    for(let i=0;i<line.length;i++){
     const p=line[i];
     assert(Math.abs(p.steer)<.8,label+' steering '+p.steer);
     const hitch={...offset(p,0,nose),yaw:p.tugYaw};
     const axle=offset(hitch,0,TOW_BAR+3.24);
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
     tug(offset(hitch,0,TOW_BAR));
     if(!i||i===line.length-1)for(let gap=.5;gap<=(i?TOW_APPROACH:TOW_EXIT);gap+=.5)tug(offset(hitch,0,gap+TOW_BAR));
    }
   }
  }
 }
 console.log(base.id,routes,'routes',models,'aircraft routes');
});
