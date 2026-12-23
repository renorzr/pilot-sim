import {dimensions} from '../../airports/airport-operations.js';
import {taxiPath} from '../../traffic/routes.js';
import {createRoadTraffic} from '../../airports/road-traffic.js';
import {createVehicleRenderer} from '../../airports/road-vehicles.js';
import {roadPath,TRAFFIC_PROFILES,trafficRandom} from '../../airports/road-data.js';

// Estimated 2019 traffic, in the recorded runway frame. The east-facing
// stands follow the painted 58 m spacing. Leave the lead beside 3 empty.
const parking=[
 [332,-122,'U6'],[332,-64,'SU'],[332,-6,'U6'],[332,52,'S7'],[332,110,'U6'],
 [332,342,'SU'],[370,466,'U6'],[370,544,'S7'],[370,608,'U6']
];
const lanes=[
 {kind:'stairs',side:-1,z:-14,home:16,dock:3},
 {kind:'baggage',side:1,z:-10,home:15,dock:3},
 {kind:'catering',side:1,z:-15,home:17,dock:3},
 {kind:'bus',side:-1,z:-9,home:15,dock:6}
];
export function apronPlan(seed){
 function plane(id,x,station,yaw,carrier,bays){
  const type=carrier==='SU'?'b738':'a320',[span,length]=dimensions[type];
  return {id,x,z:-station,yaw,carrier,type,span,length,radius:24,bays,
   phase:trafficRandom(seed,id)*48,period:48+trafficRandom(id,seed)*8};
 }
 const stands=parking.map(([x,s,c],i)=>plane('remote-'+i,x,s,Math.PI/2,c,i%2?lanes.slice(0,3):lanes));
 // A single through movement between remote holds on the 90 m apron.
 // No push, inbound replacement or link to the active runway.
 const transfer=plane('east',420,90,0,'U6',[]);
 transfer.crossing={half:32,cross:-120,side:1,through:true};
 transfer.outbound=taxiPath(transfer,[{x:420,z:-335}]);
 stands.push(transfer);
 return {stands,response:[],total:stands.length+1,reserved:1,eligible:stands.length,
  occupied:stands.length,occupancy:1};
}

// These are independent, two-way stretches with faded boundary entries.
// The terminal access road stops short of the apron spur. The operations
// building interrupts the perimeter road, so resume south of its footprint.
export function accessGraph({data,scenery:{heightAt}}){
 const [x,a,b,,deck]=data.bridge;
 const roads=[],lanes=[],nodes=[],options=[];
 function stretch(id,points,width){
  const kind='secondary',road=roads.length;
  roads.push({id,kind,width});
  const from=nodes.length;
  nodes.push({boundary:true},{boundary:true});
  for(const reverse of [false,true]){
   const path=reverse?points.slice().reverse():points;
   const positions=[];
   const dx=path.at(-1)[0]-path[0][0],ds=path.at(-1)[1]-path[0][1];
   const scale=width*.22/Math.hypot(dx,ds);
   for(const [u,s] of path){
    const px=u+ds*scale,z=-s+dx*scale;
    const y=id==='bridge'&&s>=a&&s<=b?deck:heightAt(px,z);
    positions.push(px,y+.05,z);
   }
   lanes.push({...roadPath(positions),...TRAFFIC_PROFILES[kind],id:lanes.length,road,reverse,
    slot:0,slots:1,from:from+Number(reverse),to:from+Number(!reverse)});
   options.push([]);
  }
 }
 const access=data.roads.find(([u,,v])=>u===x&&v===x);
 const end=data.roads.find(([u,s])=>u===x&&s===a);
 stretch('bridge',[[x,end[3]],[x,a-100],[x,a],[x,b],[x,b+100],[x,0],[x,165]],access[4]);
 const [[u,s,v,t,w],[,,p,q,width]]=data.roads;
 stretch('access',[[u,s],[v,t]],w);
 stretch('perimeter',[[v+(p-v)*(1450-t)/(q-t),1450],[p,q]],width);
 return {lanes,roads,nodes,options};
}

export function roadFleet(root,airport){
 const graph=accessGraph(airport);
 let traffic,renderer;
 function reset(){
  renderer?.dispose();
  traffic=createRoadTraffic(graph,{maxVehicles:84});
  renderer=createVehicleRenderer(root,traffic,{maxDistance:3000});
 }
 reset();
 return {
  update(state,camera,night){
   const clock=state.traffic;
   // Advance from the same checkpoint clock as the apron. Explicit skips
   // don't age traffic. Rewind only on a retry or replay seek.
   const time=clock?clock.ticks*.1+clock.elapsed:0;
   if(time<traffic.clock)reset();
   traffic.advanceTo(time);
   renderer.update(camera,night);
  },
  stats:()=>({...traffic.stats(),...renderer.stats()}),
  dispose:()=>renderer.dispose()
 };
}
