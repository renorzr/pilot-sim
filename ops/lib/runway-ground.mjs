import {arrivalApron} from '../../game/src/airports/arrival-apron.js';
// Routes follow bundled taxiways with estimated runway and apron connections.
import {clearanceFor} from './arrival-clearance.mjs';
import {arrivalPaths} from './arrival-path.mjs';
import {sceneryFrame} from '../../game/src/regions/scenery-frame.js';
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
// Match ground.js pointSet. A fixed lookahead can aim across the first turn.
export const cleanRoute=points=>points.filter((p,i)=>!i||distance(p,points[i-1])>2);
export function taxiHandoff(handoff,points,{rounded=false}={}){
 const [,next,following]=cleanRoute(points);
 if(!next)throw Error('Missing outbound taxi segment');
 const heading=p=>Math.atan2(p.x-handoff.x,handoff.z-p.z);
 const yaw=heading(next),aligned=angle=>Math.cos(yaw-angle)>Math.cos(.25*Math.PI/180);
 // On a rounded route, retain the longer tangent only when the short
 // initial sample and its neighbour belong to the same straight.
 if(rounded){
  const tangent=following&&distance(next,handoff)<14&&aligned(heading(following))?following:next;
  return {...handoff,yaw:heading(tangent)};
 }
 // Retain already aligned surveyed headings (including frame rounding).
 return aligned(handoff.yaw)?handoff:{...handoff,yaw};
}

class Heap{
 constructor(){this.items=[];}
 push(x){const a=this.items;let i=a.length;a.push(x);while(i){const p=(i-1)>>1;if(a[p][0]<=x[0])break;a[i]=a[p];i=p;}a[i]=x;}
 pop(){const a=this.items,top=a[0],x=a.pop();if(a.length){let i=0;while(i*2+1<a.length){let j=i*2+1;if(j+1<a.length&&a[j+1][0]<a[j][0])j++;if(a[j][0]>=x[0])break;a[i]=a[j];i=j;}a[i]=x;}return top;}
}
export function buildRunwayGround(airport,base,departure,{holdMarginM=0}={}){
 const frame=sceneryFrame(base,airport),angle=(base.runway.heading-airport.runway.heading)*Math.PI/180;
 const transform=p=>base===airport&&base.sceneryFamily!=='hongkong'?p:({...p,...frame.point(p),...(p.yaw!==undefined?{yaw:p.yaw+angle}:{})});
 let stand=transform(departure.stand);
 const handoff=transform(departure.handoff),nodes=[],edges=[],keys=new Map(),segments=[],axis=new Set(),holds=new Set(),B=airport.runway.width/2+65+holdMarginM,L=airport.runway.length;
 const protectedPoint=p=>Math.abs(p.x)<B-.05&&p.z<0&&p.z> -L;
 function node(p){const key=p.x.toFixed(1)+':'+p.z.toFixed(1);if(keys.has(key))return keys.get(key);const i=nodes.length;nodes.push(p);edges.push([]);keys.set(key,i);if(Math.abs(Math.abs(p.x)-B)<.2&&p.z<0&&p.z> -L)holds.add(i);return i;}
 function edge(a,b,source,oneway=false){const cost=distance(nodes[a],nodes[b]);if(cost<.01)return;edges[a].push({to:b,cost,source});if(!oneway)edges[b].push({to:a,cost,source});}
 for(const f of airport.data.osm.features){if(!['taxiway','taxilane'].includes(f.tags?.aeroway)||f.geometry.length<2)continue;
  const points=f.geometry.map(p=>airport.project(...p)),source={sourceId:f.id,name:f.tags.ref||'TAXI'},reverse=f.tags.oneway==='-1',oneway=f.tags.oneway==='yes'||reverse;
  for(let j=1;j<points.length;j++){
   const a=points[j-1],b=points[j],dx=b.x-a.x,dz=b.z-a.z,cuts=[0,1];
   if(Math.abs(dx)>.001)for(const x of[-B,0,B]){const t=(x-a.x)/dx,z=a.z+dz*t;if(t>0&&t<1&&z<0&&z> -L)cuts.push(t);}
   cuts.sort((x,y)=>x-y);const ids=cuts.map(t=>node({x:a.x+dx*t,z:a.z+dz*t}));
   for(const id of ids)if(Math.abs(nodes[id].x)<15&&nodes[id].z< -45&&nodes[id].z> -L+65)axis.add(id);
   for(let k=1;k<ids.length;k++){const u=reverse?ids[k]:ids[k-1],v=reverse?ids[k-1]:ids[k];edge(u,v,source,oneway);segments.push({a:u,b:v,source,oneway});}
  }
 }
 // A local spatial index repairs surveyed endpoint rounding and T junctions.
 const cell=40,cells=new Map(),cellKey=(x,z)=>x+':'+z;
 nodes.forEach((p,i)=>{const key=cellKey(Math.floor(p.x/cell),Math.floor(p.z/cell));if(!cells.has(key))cells.set(key,[]);cells.get(key).push(i);});
 const near=(minX,maxX,minZ,maxZ)=>{const out=new Set();for(let x=Math.floor(minX/cell);x<=Math.floor(maxX/cell);x++)for(let z=Math.floor(minZ/cell);z<=Math.floor(maxZ/cell);z++)for(const i of cells.get(cellKey(x,z))||[])out.add(i);return out;};
 for(let i=0;i<nodes.length;i++){const p=nodes[i];for(const j of near(p.x-2,p.x+2,p.z-2,p.z+2))if(j>i&&distance(p,nodes[j])<1.6)edge(i,j,{name:'JUNCTION',sourceId:'source-endpoint-snap'});}
 const splits=new Map();
 for(const e of segments){const a=nodes[e.a],b=nodes[e.b],dx=b.x-a.x,dz=b.z-a.z,l2=dx*dx+dz*dz;if(l2<.01)continue;for(const i of near(Math.min(a.x,b.x)-1,Math.max(a.x,b.x)+1,Math.min(a.z,b.z)-1,Math.max(a.z,b.z)+1)){if(i===e.a||i===e.b)continue;const p=nodes[i],t=((p.x-a.x)*dx+(p.z-a.z)*dz)/l2;if(t<=.001||t>=.999||Math.hypot(p.x-a.x-dx*t,p.z-a.z-dz*t)>1)continue;if(!splits.has(e))splits.set(e,[]);splits.get(e).push({t,i});edge(e.a,i,e.source,e.oneway);edge(i,e.b,e.source,e.oneway);}}
 const gate=node(handoff);let nearest=null;
 for(const e of segments){const a=nodes[e.a],b=nodes[e.b],dx=b.x-a.x,dz=b.z-a.z,l2=dx*dx+dz*dz,t=Math.max(0,Math.min(1,((handoff.x-a.x)*dx+(handoff.z-a.z)*dz)/l2)),p={x:a.x+dx*t,z:a.z+dz*t},d=distance(p,handoff);if(!nearest||d<nearest.d)nearest={...e,p,d};}
 if(!nearest||nearest.d>45)return{unavailable:'机位与滑行道网络不连通'};
 const join=node(nearest.p);edge(nearest.a,join,nearest.source,nearest.oneway);edge(join,nearest.b,nearest.source,nearest.oneway);edge(join,gate,{sourceId:handoff.sourceId,name:'APRON'});
 const reversed=nodes.map(()=>[]);edges.forEach((es,i)=>es.forEach(e=>reversed[e.to].push({...e,to:i})));
 function search(start,graph,allowed){const costs=new Float64Array(nodes.length).fill(Infinity),previous=Array(nodes.length),heap=new Heap();costs[start]=0;heap.push([0,start]);while(heap.items.length){const[cost,i]=heap.pop();if(cost!==costs[i])continue;for(const e of graph[i]){if(!allowed(nodes[e.to]))continue;const value=cost+e.cost;if(value>=costs[e.to])continue;costs[e.to]=value;previous[e.to]={from:i,source:e.source};heap.push([value,e.to]);}}return{costs,previous};}
 const outside=p=>!protectedPoint(p),inside=p=>protectedPoint(p)||Math.abs(Math.abs(p.x)-B)<.2;
 const outbound=search(gate,edges,outside),inbound=search(gate,reversed,outside);
 function path(tree,target){const points=[];let i=target;for(let guard=0;guard<nodes.length;guard++){const p=tree.previous[i];points.push({...nodes[i],...(p?.source||{})});if(!p)break;i=p.from;}return points.reverse();}
 function pair(center){const inner=search(center,reversed,inside),outer=outbound;let best=null;for(const hold of holds){const cost=inner.costs[hold]+outer.costs[hold];if(!Number.isFinite(cost)||inner.costs[hold]>900)continue;if(!best||cost<best.cost)best={hold,cost,inner,outer};}return best;}
 const takeoff=[];for(const center of axis){const p=nodes[center];if(p.z< -Math.min(1400,L*.38)||L+p.z-175<Math.min(1500,L*.60))continue;const candidate=pair(center);if(candidate)takeoff.push({center,...candidate});}
 takeoff.sort((a,b)=>nodes[b.center].z-nodes[a.center].z||a.cost-b.cost);let dep=null;
 if(takeoff.length){const best=takeoff[0],taxi=path(best.outer,best.hold),entry=path(best.inner,best.hold).reverse();
  // A snapped junction can briefly double back inside the 14 m waypoint
  // capture radius. Drop only a reversed spur, not a genuine first turn.
  const [,first,second]=cleanRoute(taxi);
  if(second&&distance(first,handoff)<14&&
     (first.x-handoff.x)*(second.x-handoff.x)+(first.z-handoff.z)*(second.z-handoff.z)<0){
   taxi.splice(1,taxi.indexOf(first));
  }
  const p=entry.at(-1),before=entry.at(-2)||{x:p.x-50,z:p.z},dx=p.x-before.x,dz=p.z-before.z,len=Math.hypot(dx,dz)||1;
  // Smooth the surveyed entry tangent to the operational centreline, entirely on pavement.
  const controls=[p,{x:p.x+dx/len*30,z:p.z+dz/len*30},{x:0,z:p.z-75},{x:0,z:p.z-125}];
  for(let n=1;n<=12;n++){const t=n/12,w=[(1-t)**3,3*(1-t)**2*t,3*(1-t)*t*t,t**3];entry.push({x:controls.reduce((v,c,i)=>v+c.x*w[i],0),z:controls.reduce((v,c,i)=>v+c.z*w[i],0),name:airport.runway.id,sourceId:'game-runway-alignment',kind:'game-lineup-alignment'});}
  entry.push({x:0,z:p.z-175,name:airport.runway.id,sourceId:'game-runway-alignment',kind:'runway-centerline'});const hold={...nodes[best.hold],yaw:Math.atan2(entry[1].x-entry[0].x,entry[0].z-entry[1].z),sourceId:entry[1].sourceId,isPublishedHoldingPosition:false},lineup={...entry.at(-1),yaw:0,remainingRunwayM:L+entry.at(-1).z};
  dep={schemaVersion:1,airportId:airport.id,runwayId:airport.runway.id,coordinateFrame:'Selected runway tangent frame',stand,handoff:taxiHandoff(handoff,taxi),taxiPoints:taxi,hold,entryPoints:entry,lineup,taxiDistanceM:taxi.slice(1).reduce((n,p,i)=>n+distance(p,taxi[i]),0),entryDistanceM:entry.slice(1).reduce((n,p,i)=>n+distance(p,entry[i]),0),routeReferences:[...new Set([stand.ref,...taxi.map(p=>p.name).filter(Boolean),airport.runway.id])],sourceFeatureIds:[...new Set([...taxi,...entry].map(p=>p.sourceId).filter(Boolean))],sources:departure.sources,notes:['Bundled OSM taxiway graph; no earlier entry into the selected runway protected strip.','Holding CG offset and final in-runway alignment are game estimates, not published procedures.']};
 }
 const apron=arrivalApron(airport);
 if(apron&&base.data.layoutId==='vhhh/2010-v1'){
  const [,elbow,nose]=apron.points,yaw=Math.atan2(nose.x-elbow.x,elbow.z-nose.z);
  stand={...stand,x:nose.x-Math.sin(yaw)*15,z:nose.z+Math.cos(yaw)*15,yaw};
 }
 const lead=stand.sourceLeadInId||stand.sourceId;
 const setback=base.id==='jfk'?40:36;
 const pre={x:stand.x-Math.sin(stand.yaw)*setback,z:stand.z+Math.cos(stand.yaw)*setback,name:stand.ref,sourceId:lead};
 const tail=[pre,stand];
 if(['pudong','shuangliu'].includes(base.id)){
  const feature=base.data.osm.features.find(f=>f.id===lead);
  const line=feature.geometry.map(p=>({...airport.project(...p),name:stand.ref,sourceId:lead}));
  if(distance(line.at(-1),handoff)<distance(line[0],handoff))line.reverse();
  tail.unshift(...line.filter(p=>distance(p,handoff)>3&&(stand.x-p.x)*Math.sin(stand.yaw)-(stand.z-p.z)*Math.cos(stand.yaw)>setback+2));
 }
 let inboundGate=nearest.d<3?join:gate;
 if(apron){
  // The 2010 diagram has crossing centrelines without shared vertices.
  // Split only the at-grade taxiway junctions used by inbound traffic.
  function intersection(left,right){
   const l=segments.filter(e=>e.source.name===left),r=segments.filter(e=>e.source.name===right);
   for(const u of l)for(const v of r){
    const a=nodes[u.a],b=nodes[u.b],c=nodes[v.a],d=nodes[v.b];
    const dx=b.x-a.x,dz=b.z-a.z,ex=d.x-c.x,ez=d.z-c.z,det=dx*ez-dz*ex;
    if(Math.abs(det)<.001)continue;
    const t=((c.x-a.x)*ez-(c.z-a.z)*ex)/det,w=((c.x-a.x)*dz-(c.z-a.z)*dx)/det;
    if(t<=0||t>=1||w<=0||w>=1)continue;
    const i=node({x:a.x+t*dx,z:a.z+t*dz});
    reversed[i]??=[];
    for(const [edge,fraction] of [[u,t],[v,w]]){
     if(!splits.has(edge))splits.set(edge,[]);
     splits.get(edge).push({i,t:fraction});
     for(const j of [edge.a,edge.b]){
      const cost=distance(nodes[j],nodes[i]),source=edge.source;
      if(!edge.oneway||j===edge.a)reversed[i].push({to:j,cost,source});
      if(!edge.oneway||j===edge.b)reversed[j].push({to:i,cost,source});
     }
    }
   }
  }
  intersection('A','A10');
  for(const taxi of ['U','V'])intersection('H',taxi);
  for(const taxi of ['J2','J8','J9'])intersection('J',taxi);
  const [start,elbow]=apron.points;
  inboundGate=node(start);
  reversed[inboundGate]=[];
  const lane=segments.find(e=>e.source.sourceId==='taxi/B');
  // Only approach from the A10 side. The A11 end overlaps Terminal 1.
  for(const i of [lane.a,...splits.get(lane).map(p=>p.i)]){
   if(distance(nodes[i],nodes[lane.a])<distance(start,nodes[lane.a])){
    reversed[inboundGate].push({to:i,cost:distance(nodes[i],start),source:lane.source});
   }
  }
  tail.unshift({...elbow,name:apron.name,sourceId:apron.sourceId});
 }
 // JFK stand 9 has a second apron lead. Approach from the west along
 // its transverse lane so even the A380 can align before its CG stop.
 if(base.id==='jfk'){
  const lane=segments.find(e=>e.source.sourceId==='way/632238144'&&distance(nodes[e.a],nodes[e.b])>100);
  const a=nodes[lane.a],b=nodes[lane.b],t=60/distance(a,b);
  inboundGate=node({x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t});
  reversed[inboundGate]=reversed[lane.a].filter(e=>e.source===lane.source&&e.cost>60).map(e=>({...e,cost:e.cost-60}));
  pre.sourceId='way/1011116769';
 }
 // Consecutive T junctions on a long surveyed segment also connect
 // directly. Going via an endpoint would force a reversal (e.g. VHHH B).
 for(const [e,list] of splits){
  list.sort((a,b)=>a.t-b.t);
  for(let k=1;k<list.length;k++){
   const a=list[k-1].i,b=list[k].i,cost=distance(nodes[a],nodes[b]);
   if(cost<1)continue;
   reversed[b].push({to:a,cost,source:e.source});
   if(!e.oneway)reversed[a].push({to:b,cost,source:e.source});
  }
 }
 const exits=arrivalPaths({airport,nodes,reversed,gate:inboundGate,clearance:clearanceFor(airport,stand,handoff),tail,Heap});
 return{...(process.env.PILOT_RUNWAY_DEBUG?{debug:{axis:[...axis].map(i=>nodes[i]),holds:[...holds].map(i=>({...nodes[i],out:outbound.costs[i],in:inbound.costs[i]})),gate:handoff}}:{}),departure:dep,arrival:exits.length?{schemaVersion:1,airportId:airport.id,runwayId:airport.runway.id,stand,exits,notes:'Bundled source taxiways; game holding/stand offsets. Target runway protected strip is not re-entered.'}:null,...(!dep?{unavailable:'暂无连通且具备足够剩余长度的起飞入口'}:{})};
}
