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

export function buildNetwork(a,{stands,features,obstacles,generated,runways,routes,nearest,inside,distance,apron}){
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
  for(const [span,length] of [[35.8,37.6],[35.8,39.5],[60.3,58.8],[60.1,56.7]]){
   if(span>s.maxSpan)continue;
   for(const [x,z] of [[0,-13],[-3,2.3],[3,2.3]])gear.push([x*span/36,z*length/38]);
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
 return {version:1,frame:a.runway.id,links:links.map(x=>x.link)};
}
