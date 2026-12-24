// Stations u run seaward along Colorado Avenue, v points up the coast.
// Heights are airport-relative metres. The pier is a structure above the DEM.
import plan from './data/lax-santa-monica-pier.json' with {type:'json'};

export function pierLayout({project,heightAt,elevationM}){
 const origin=project(...plan.hippodrome),arcade=project(...plan.arcade);
 const angle=Math.atan2(arcade.z-origin.z,arcade.x-origin.x),c=Math.cos(angle),s=Math.sin(angle);
 const point=(u,v)=>({x:origin.x+c*u-s*v,z:origin.z+s*u+c*v});
 const ground=(u,v)=>{const {x,z}=point(u,v);return heightAt(x,z);};
 const sea=-elevationM,deck=sea+plan.deckMSL;
 const [[,start,landing,left,right],,,[,flat]]=plan.panels;
 const grade=u=>Math.max(ground(u,left),ground(u,right));
 // Ocean Avenue crosses the landing on a raised segment (regional route 197409446).
 const entry=grade(start)+2.97,apron=Math.max(deck,grade(landing)+.85);
 const mix=(a,b,t)=>a+(b-a)*t;
 const level=u=>u<landing?mix(entry,apron,(u-start)/(landing-start)):
  u<flat?mix(apron,deck,(u-landing)/(flat-landing)):deck;
 const obstacles=[];
 function envelope(name,u,v,width,depth,baseY,topY,rotation=0){
  const {x:cx,z:cz}=point(u,v);
  obstacles.push({id:'santa-monica-'+obstacles.length,name,cx,cz,width,depth,angle:angle+rotation,
   kind:'landmark',baseY,topY,height:topY-baseY});
 }
 const panels=plan.panels.map(([name,a,b,l,r])=>{
  const rows=[],n=Math.ceil((b-a)/4.6),m=Math.ceil((r-l-2)/4.6);
  for(let i=0;i<n;i++){
   const u=mix(a,b,(i+.5)/n),top=level(u)-.78,piles=[];
   for(let j=0;j<=m;j++){
    const v=mix(l+1,r-1,j/m),bottom=ground(u,v)-1.6;
    piles.push({v,bottom});
   }
   rows.push({u,top,piles});
  }
  const sections=Math.ceil(Math.abs(level(a)-level(b))/.45)||1;
  for(let i=0;i<sections;i++){
   const from=mix(a,b,i/sections),to=mix(a,b,(i+1)/sections);
   envelope(name,(from+to)/2,(l+r)/2,to-from,r-l,Math.min(sea,level(to)-1),level(from)+1.1);
  }
  return {name,a,b,l,r,rows};
 });
 const buildings=plan.buildings.map(([name,u,v,w,d,h,wall,roof])=>{
  const base=level(u+w/2),top=level(u-w/2)+h;
  envelope(name,u,v,w,d,base,top);
  return {name,u,v,w,d,base,top,wall,roof};
 });
 const wheel={...plan.wheel,radius:plan.wheel.diameterFt*.3048/2,yaw:plan.wheel.yawDegrees*Math.PI/180};
 envelope('Pacific Wheel',wheel.u,wheel.v,2*wheel.radius+2,9,deck,deck+wheel.hub+wheel.radius+1,wheel.yaw);
 const track=westCoaster();
 for(let i=0;i<track.length;i++){
  const [u,y,v]=track[i],[x,h,z]=track[(i+1)%track.length];
  envelope('West Coaster',(u+x)/2,(v+z)/2,Math.hypot(u-x,v-z)+1.6,2.6,deck,deck+Math.max(y,h)+.8,Math.atan2(z-v,x-u));
 }
 envelope('Pier arch',start+3,26,2,13,entry-.3,entry+6);
 return {origin,angle,point,level,sea,deck,panels,buildings,wheel,track,obstacles};
}

// Relative to the park deck. Lift, descending turn, two hills, return helix and brakes.
function westCoaster(){
 const path=[[239,2,-18],[224,2,-18],[211,3,-18],[188,12,-22],[178,16,-23]];
 function helix(u,v,r,from,turns,top,low){
  const n=turns*16;
  for(let i=0;i<=n;i++){
   const a=from+2*Math.PI*turns*i/n;
   path.push([u+r*Math.cos(a),top+(low-top)*i/n,v+r*Math.sin(a)]);
  }
 }
 helix(171,-37,14,Math.PI/2,1.5,55*.3048,4);
 path.push([183,4,-52],[200,12,-53],[219,4,-53],[237,10,-54],[257,5,-55],[275,10,-48],[281,12,-36]);
 helix(269,-28,12,0,1.25,12,4);
 path.push([255,1.3,-16]);
 return path;
}
