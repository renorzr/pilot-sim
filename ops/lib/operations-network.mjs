import {addServiceRoads} from './service-roads.mjs';
import {TMX,apronGear} from '../../game/src/traffic/tractors.js';
import {taxiNetwork} from './taxi-network.mjs';
import {pavement} from './arrival-clearance.mjs';
import {aircraftPose,offset,roadPose} from '../../game/src/traffic/routes.js';

// Intersect the stand axis with an at-grade taxi lane. No topology is
// inferred from projected highway crossings (including Shanghai underpasses).
function* joins(s,lanes){
 const c=Math.cos(s.yaw),t=Math.sin(s.yaw);
 const local=p=>({x:(p.x-s.x)*c+(p.z-s.z)*t,z:(p.z-s.z)*c-(p.x-s.x)*t});
 for(const {id,line} of lanes){
  let a=local(line[0]);
  for(let i=1;i<line.length;i++){
   const b=local(line[i]);
   if(a.x*b.x<=0&&Math.abs(b.x-a.x)>.01&&Math.abs(b.z-a.z)<.35*Math.abs(b.x-a.x)){
    const d=a.z-a.x*(b.z-a.z)/(b.x-a.x);
    if(d>=s.radius+19&&d<160)yield {id,d,line};
   }
   a=b;
  }
 }
}

export function buildNetwork(a,{taxiOut,departures,stands,features,obstacles,generated,runways,routes,nearest,inside,distance,apron}){
 const lanes=features.filter(({tags:t})=>['taxiway','taxilane'].includes(t.aeroway)&&
  !t.bridge&&!t.tunnel&&!Number(t.layer)).map(f=>({id:f.id,line:f.geometry.map(p=>a.project(...p))}));
 const surface=pavement(a);
 const structures=[...obstacles,...generated];
 if(a.id==='hongkong')for(const b of Object.values(a.data.structures.bridges)){
  if(b.posts)structures.push(b.posts.map(p=>a.project(...p)));
 }
 const links=[],rejected={};
 // Midfield pier apron between the fixed sleeve posts and the surveyed
 // east/west taxilane. Modelled bounds in the modern 07R source frame.
 const midfield=(x,z)=>a.id==='hongkong'&&x>-1175&&x< -385&&
  ((z> -2210&&z< -2050)||(z> -2470&&z< -2340));
 // Clip the search, never the protected geometry. Preserve segments
 // crossing the search window even if both endpoints lie outside it.
 function nearby(s,lines){
  const result=[];
  for(const line of lines)for(let i=1;i<line.length;i++){
   const p=line[i-1],q=line[i];
   if(Math.min(p.x,q.x)<s.x+300&&Math.max(p.x,q.x)>s.x-300&&
      Math.min(p.z,q.z)<s.z+300&&Math.max(p.z,q.z)>s.z-300)result.push([p,q]);
  }
  return result;
 }
 function validate(s,link,local){
  const wide=s.maxSpan>36,r=wide?35:23;
  const others=stands.filter(b=>b!==s&&distance(b,s)<280);
  const clear=(p,margin)=>{
   if(runways.some(ring=>inside(p,ring))||nearest(p,runways,150)<margin+85)return 'runway';
   if(nearest(p,local.routes,100)<margin+48)return 'player';
   if(nearest(p,local.structures,60)<margin+2)return 'structure';
   if(others.some(b=>distance(p,b)<margin+b.radius+2))return 'neighbour';
  };
  const paved=(p,road=false)=>midfield(p.x,p.z)||(road?apron:surface)(p.x,p.z);
  // Convex enclosing discs include both wingtips, engines and tail at
  // every yaw. Sample spacing <=1m, with at least 2m separation.
  const samples=[];
  // Normalised gear offsets from operations-models.js, scaled to both
  // fuselage lengths in each eligible span class.
  const gear=[[0,0]];
  for(const [span,length,type] of [[35.8,37.6,'a320'],[35.8,39.5,'b738'],[60.3,58.8,'a330'],[60.1,56.7,'b787']]){
   if(span>s.maxSpan)continue;
   gear.push([0,apronGear[type].z]);
   for(const [x,z] of [[-3,2.3],[3,2.3]])gear.push([x*span/36,z*length/38]);
  }
  for(let i=0;i<=Math.ceil(link.length);i++){
   const d=Math.min(i,link.length),p=aircraftPose(s,link,d);
   const issue=clear(p,r);
   if(issue)return issue;
   if(d>=link.length-link.taxi&&nearest(p,local.taxi,15)>6)return 'taxilane';
   for(const [x,z] of gear){
    if(!paved(offset(p,x,z)))return 'wheels';
   }
   samples.push({...p,r});
  }
  // Straight single track, no articulated turns. Check both tails at
  // staging including a 10m train and the full two-sided wheel track.
  for(let i=-10;i<=2*link.half+10;i++){
   const p=roadPose(s,link,i,1),issue=clear(p,2);
   if(issue)return issue;
   for(const x of [-1.5,0,1.5])if(!paved(offset(p,x,0),true))return 'road';
   samples.push({...p,r:2});
  }
  // Independent blocks must also be separated while BOTH are moving.
  for(const other of links)if(distance(other.stand,s)<450&&samples.some(p=>
   other.samples.some(q=>distance(p,q)<p.r+q.r+3)))return 'overlap';
  links.push({stand:s,link,samples});
 }
 for(const s of stands){
  let issue='no join';
  const radius=s.maxSpan>36?32:22,taxi=14;
  const local={routes:nearby(s,routes),structures:nearby(s,structures),taxi:nearby(s,lanes.map(l=>l.line))};
  outer:for(const {id,d,line} of [...joins(s,lanes)].sort((a,b)=>a.d-b.d)){
   const straight=d-radius;
   for(const side of [-1,1]){
    const link={stand:s.id,lane:id,straight,radius,side,taxi,length:straight+radius*Math.PI/2+taxi,
     cross:s.radius+6,half:s.radius+8,span:s.maxSpan,zone:'cross/'+s.id};
    // An adjacent OSM way can be close without being the selected
    // lead's actual join. Require contact with the named source lane.
    if(nearest(aircraftPose(s,link,link.length-taxi),[line],10)>=6){
     issue='join gap';
     continue;
    }
    issue=validate(s,link,local);
    if(issue==='road'||issue==='neighbour'||issue==='structure'){
     link.half=16;
     link.cross=s.radius;
     issue=validate(s,link,local);
    }
    if(!issue)break outer;
   }
  }
  if(issue)rejected[issue]=(rejected[issue]||0)+1;
 }
 console.log('network',a.id,links.length,JSON.stringify(rejected));
 if(!links.length)throw Error('No safe ground routes for '+a.id);
 // Reserve complete straight bays including the rear cart. A bay is
 // exclusive in both directions. Beyond its own stand it must also
 // clear every other bay and every mobile block, even in a different draw.
 const bays={},players={},used=[],locals=new Map();
 const proximity=new Map(stands.map(s=>[s,nearest(s,routes)]));
 const priority=stands.slice().sort((a,b)=>proximity.get(a)-proximity.get(b));
 function strip(s,z,side,dock,tail,player=false){
  if(!locals.has(s))locals.set(s,{local:nearby(s,structures),path:nearby(s,routes)});
  const {local,path}=locals.get(s);
  const others=stands.filter(b=>b!==s&&distance(s,b)<135);
  const moving=links.filter(b=>distance(s,b.stand)<320);
  const prior=used.filter(b=>distance(s,b.s)<190);
  const points=[];
  for(let i=dock;i<=tail;i++){
   const p=offset(s,i*side,z);
   if(![-1.5,0,1.5].every(d=>{
    const q=offset(p,0,d);
    return apron(q.x,q.z)||midfield(q.x,q.z)||(player&&surface(q.x,q.z))||
     (s.bridge&&Math.hypot(i,z+d)<s.radius-1);
   }))break;
   if(player||Math.hypot(i,z)>s.radius-2){
    if(nearest(p,local,6)<3||nearest(p,runways,100)<88||
       others.some(b=>distance(p,b)<b.radius+3)||
       (!player&&nearest(p,path,60)<51)||
       moving.some(b=>b.samples.some(q=>distance(p,q)<q.r+4))||
       prior.some(b=>b.points.some(q=>distance(p,q)<3.5)))break;
   }
   points.push(p);
  }
  return points;
 }
 for(const [ref,s] of Object.entries(departures)){
  const lanes=players[ref]=[];
  // Base lead coordinates (before the model-specific setback). The
  // forward lane is beyond the nose. Short parking strips use a van.
  for(const z of [-28,-24,-22,-16,-20,-12]){
   if(lanes.some(l=>Math.abs(z-l.z)<4))continue;
   for(const side of [1,-1]){
    const ahead=z<=-22;
    const dock=ahead?0:4;
    const points=strip(s,z,side,dock,24,true);
    const room=dock+points.length-1;
    const lengths={tug:TMX.length,baggage:10,belt:6,van:5};
    const order=ahead?['van','tug']:['baggage','belt','van','tug'];
    const kind=order.find(k=>!lanes.some(l=>l.kind===k)&&room>=dock+2+lengths[k]);
    if(!kind)continue;
    const length=lengths[kind];
    const home=Math.min(14,room-length);
    if(home<dock+2)continue;
    lanes.push({kind,z,side,dock,home});
    break;
   }
   if(lanes.length===3)break;
  }
  if(lanes.length<2)throw Error('Cannot clear player gate '+a.id+' '+ref);
  console.log('gate',a.id,ref,lanes.map(l=>[l.kind,l.z,l.side,l.home]));
 }
 for(const s of priority){
  const lanes=bays[s.id]=[];
  const wide=s.maxSpan>36;
  const rows=[[1,-10,10,'baggage'],[1,-14,7,'catering'],[1,-18,8,'fuel'],
   [-1,-10,10,'bus'],[-1,-14,6,'stairs'],[1,wide?-32:-22,TMX.length,'tug']];
  for(const [side,z,length,kind] of rows){
   if(s.bridge&&side<0)continue;
   const dock=z<=-22?0:wide?4:3;
   const points=strip(s,z,side,dock,50);
   const home=dock+points.length-1-length;
   if(home<dock+4)continue;
   used.push({s,points});
   lanes.push({kind,side,z,home,dock});
  }
  if(lanes.length<2)throw Error('Insufficient bays '+s.id);
 }
 // Seek independent response strips beside the initial departure route.
 // The apron mask, not projected road crossings, supplies the surface.
 const response=[];
 const fixed=priority.filter(s=>!links.some(b=>b.stand===s));
 function along(d){
  for(let i=1;i<taxiOut.length;i++){
   const p=taxiOut[i-1],q=taxiOut[i],l=distance(p,q);
   if(l>=d)return {x:p.x+(q.x-p.x)*d/l,z:p.z+(q.z-p.z)*d/l};
   d-=l;
  }
  return taxiOut.at(-1);
 }
 function roadside(kind,length){
  for(const d of [100,35,200,350,500,800]){
   const p=along(d),q=along(d+28);
   if(distance(p,q)<2)continue;
   const origin={...p,yaw:Math.atan2(q.x-p.x,p.z-q.z)};
   for(let f=125;f<=400;f+=25)for(let x=0;x<f*.55;x+=12)for(const side of [1,-1]){
    const s=offset(origin,x*side,-f,Math.PI/2);
    if(!apron(s.x,s.z)||nearest(s,routes,55)<51||nearest(s,runways,100)<88||
       stands.some(b=>distance(s,b)<b.radius+3)||
       obstacles.some(r=>distance(r[0],r.at(-1))<1&&inside(s,r)))continue;
    s.radius=0;
    const points=strip(s,0,1,0,65);
    if(points.length<length+28)continue;
    used.push({s,points});
    return {base:s,kind,dock:0,home:points.length-length-1,side:1,z:0};
   }
  }
 }
 for(const [kind,length] of [['patrol',4.5],['fire',8]]){
  const road=roadside(kind,length);
  if(road){response.push(road);continue;}
  // A constrained apron can instead dedicate an unused nose bay on a
  // static stand. Remove it from the service pool in every draw.
  const candidates=fixed.flatMap(s=>bays[s.id].filter(l=>l.kind==='tug')
   .map(l=>({s,l,home:l.home+TMX.length-length}))).filter(c=>c.home>=3);
  const {s,l,home}=candidates.find(c=>c.home>20)??candidates[0];
  response.push({base:{x:s.x,z:s.z,yaw:s.yaw},...l,home,kind});
  bays[s.id].splice(bays[s.id].indexOf(l),1);
 }
 const gates=Object.values(departures);
 const toGate=s=>Math.min(...gates.map(p=>distance(p,s)));
 const close=stands.slice().sort((a,b)=>toGate(a)-toGate(b));
 const taxi=taxiNetwork({lanes,links,stands,runways,structures,routes,used,nearest,distance,paved:p=>surface(p.x,p.z)||midfield(p.x,p.z)});
 addServiceRoads({stands,bays,departures,players,response,links,taxi,nearby,runways,structures,routes,nearest,distance,apron,surface,midfield});
 const preferred=[priority.find(s=>bays[s.id].some(l=>l.kind==='bus')),
  stands.find(s=>s.id===taxi.stand),...close.slice(0,2),...priority];
 console.log('bays',a.id,Object.values(bays).flat().length,'response',response.map(r=>r.home));
 return {taxi,version:1,frame:a.runway.id,links:links.map(x=>x.link),bays,players,response,priority:[...new Set(preferred.map(s=>s.id))].slice(0,5)};
}
