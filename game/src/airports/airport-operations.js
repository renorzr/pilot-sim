import {TMX} from '../traffic/tractors.js';
import {taxiTrack} from '../traffic/routes.js';
import networks from './data/operations-network.json' with {type:'json'};
import plans from './data/airport-operations.json' with {type:'json'};
import {airportBaseId,airportOf} from './registry.js';
import {sceneryFrame} from '../regions/scenery-frame.js';

// Stylised fleet colours, weighted towards the local base carrier.
export const liveries={
 U6:0x174688,SU:0x254062,S7:0x8ec526,
 CA:0xcb2536,MU:0x234194,CZ:0x38acd7,HU:0xe94329,MF:0x167cc7, '3U':0xd41f37,
 SQ:0x11274b,TR:0xffcc00,JL:0xbd1434,NH:0x1456bd,MM:0xb52e99,CX:0x006558,
 UO:0x803da1,AA:0x839ab4,UA:0x174b99,DL:0x192c54,B6:0x19499a,WN:0x3349af,
};
const fleets={
 daxing:['CZ','MU','MF','CA'],xiaoshan:['MF','CA','CZ','HU'],shuangliu:['3U','CA','CZ','MU'],
 hongqiao:['MU','CA','CZ','MF'],pudong:['MU','CA','CZ','SQ','JL'],hongkong:['CX','UO','MU','SQ','CA'],
 changi:['SQ','TR','CX','NH'],kansai:['MM','JL','NH','CX','MU'],lga:['DL','AA','B6','WN'],
 jfk:['DL','B6','AA','CX','JL'],lax:['UA','AA','DL','WN','NH'],
};
const operators={
 a330:['CZ','MU','CA','HU','3U','CX','DL'],
 b787:['MF','CZ','HU','SQ','TR','NH','JL','UA','AA'],
 b738:['CA','MF','CZ','MU','HU','NH','JL','UA','AA','DL','WN'],
 a320:['MU','CZ','CA','3U','UO','MM','TR','B6','UA','DL','AA','NH'],
};
export const dimensions={a320:[35.8,37.6],b738:[35.8,39.5],a330:[60.3,58.8],b787:[60.1,56.7]};
function randomStream(key){
 let n=2166136261;
 for(const ch of key)n=Math.imul(n^ch.charCodeAt(0),16777619);
 return ()=>{
  n=(Math.imul(n,1664525)+1013904223)>>>0;
  return n/4294967296;
 };
}
export function operationsPlan(airport,seed=0,night=false){
 if(airport.event)return airport.scenery?.apronPlan?.(seed)??null;
 const id=airportBaseId(airport),plan=plans[id];
 if(!plan||airport.data!==airportOf(id).data)return null;
 const frame=sceneryFrame(airportOf(id),airport);
 const key=`1/${seed}/${id}/${night}`,random=randomStream(key);
 const pool=plan.stands.slice(),min=Math.ceil(pool.length*.55),max=Math.floor(pool.length*.75);
 const occupied=min+Math.floor(random()*(max-min+1));
 const stands=[];
 const {bays,response,priority,taxi,links}=networks[id];
 function project(stand){
  const v=frame.vector({x:Math.sin(stand.yaw),z:-Math.cos(stand.yaw)});
  return {...frame.point(stand),yaw:Math.atan2(v.x,-v.z)};
 }
 // Retain the occupancy budget, prioritising the departure corridor,
 // a remote stand and at least one connected aircraft movement.
 for(let i=0;i<occupied;i++){
  let index=Math.floor(random()*pool.length);
  if(i<priority.length)index=pool.findIndex(s=>s.id===priority[i]);
  const [stand]=pool.splice(index,1);
  const roll=randomStream(key+'/'+stand.id),pick=list=>list[Math.floor(roll()*list.length)];
  const longHaul=stand.id!==taxi.stand&&stand.maxSpan>36&&roll()<(night?.76:.55);
  const types=longHaul?['a330','b787']:['a320','b738'];
  const carriers=fleets[id].filter(c=>types.some(type=>operators[type].includes(c)));
  const carrier=roll()<(night?.56:.36)?carriers[0]:pick(carriers);
  const type=pick(types.filter(t=>operators[t].includes(carrier)));
  const [span,length]=dimensions[type];
  stands.push({...project(stand),bays:bays[stand.id],type,carrier,span,length,
   primaryRemote:stand.id===priority[0],phase:roll()*540,period:42+roll()*16});
  if(stand.id===taxi.stand){
   const active=stands.at(-1),link=links.find(l=>l.stand===stand.id);
   [active.inbound,active.outbound]=taxi.paths.map(path=>
    taxiTrack(active,link,path.map(([x,z])=>frame.point({x,z}))));
  }
 }
 const crews=response.map(lane=>({lane,base:project({...lane.base,id:'response'})}));
 return {stands,response:crews,total:pool.length+occupied+plan.reserved.length,reserved:plan.reserved.length,
  eligible:plan.stands.length,occupied,occupancy:occupied/plan.stands.length};
}

const remote=['stairs','bus','baggage','belt','fuel','catering','van','tug','patrol','fire'];
const gate=remote.filter(k=>k!=='stairs'&&k!=='bus');
export const vehicleLengths={stairs:6,bus:10,baggage:10,belt:6,fuel:8,catering:7,van:5,tug:TMX.length,patrol:4.5,fire:8};
// Single-job fallback for legacy recordings without dispatch state.
// Front bumper travels on a straight spur. Reverse out on the same track,
// including both drawbars and carts. Only one job owns a stand at a time.
export function serviceAt(s,time,night){
 const sequence=s.bridge?gate:remote;
 const clock=(time+s.phase)/s.period,index=Math.floor(clock),t=clock-index;
 const kind=sequence[index%sequence.length],length=vehicleLengths[kind];
 const state=t<.23?'enter':t<.62?'work':t<.85?'reverse':'idle';
 const u=state==='enter'?t/.23:state==='work'?1:state==='reverse'?(.85-t)/.23:0;
 const wide=s.span>36,tug=kind==='tug',side=kind==='stairs'||kind==='bus'?-1:1;
 const dock=tug?0:['bus','fire','patrol'].includes(kind)?8:wide?3.6:2.2;
 const start=tug?11-length:wide?18:11;
 const x=side*(start+(dock-start)*u*u*(3-2*u));
 const z=tug?-s.length/2-2.4:-s.length*(kind==='belt'||kind==='baggage'?.28:.346);
 return {kind,state,x,z,side,length,lights:night&&state!=='idle',work:state==='work',
  beacon:state!=='idle'&&(time+s.phase)%1.1<.48};
}
