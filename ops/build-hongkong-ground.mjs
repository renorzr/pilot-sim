#!/usr/bin/env node
// Compile the selected edition's centreline graph into complete ground routes.
import {writeFile,readFile} from 'node:fs/promises';
import {HONGKONG_V2,HONGKONG,HONGKONG_2010,airportOf,airportRunwayId,runwayOptions} from '../game/src/airports/registry.js';
import {buildRunwayGround} from './lib/runway-ground.mjs';
const out={schema:1,airports:{}};
// Retain old ground graphs for pinned v1 playback/checkpoint migration.
const legacy=JSON.parse(await readFile(new URL('../game/src/airports/data/hongkong-ground-v1.json',import.meta.url),'utf8'));
for(const[id,value]of Object.entries(legacy.airports))out.airports[id.replace(/^hongkong-2010-v1/,'hongkong-2010-legacy-v1').replace(/^hongkong(?=@|$)/,'hongkong-legacy-v1')]=value;
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z),lerp=(a,b,t)=>({...b,x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t});
function roundTaxi(points){const ps=points.filter((p,i)=>!i||distance(p,points[i-1])>2),out=[ps[0]];for(let i=1;i<ps.length-1;i++){const a=ps[i-1],b=ps[i],c=ps[i+1],u=distance(a,b),v=distance(b,c),cut=Math.min(28,u*.35,v*.35),start=lerp(b,a,cut/u),end=lerp(b,c,cut/v);out.push(start);for(let j=1;j<=8;j++){const t=j/8;out.push({...b,x:(1-t)**2*start.x+2*t*(1-t)*b.x+t*t*end.x,z:(1-t)**2*start.z+2*t*(1-t)*b.z+t*t*end.z});}}out.push(ps.at(-1));return out;}
function alignEntry(dep,airport){const side=Math.sign(dep.hold.x),radius=airport.runway.width/2,raw=dep.entryPoints;let i=raw.findIndex(p=>side*p.x<=radius);if(i<1)throw Error('Missing pavement entry');const a=raw[i-1],b=raw[i],start=lerp(a,b,(side*radius-a.x)/(b.x-a.x)),entry=raw.slice(0,i);entry.push(start);for(let j=1;j<=16;j++){const angle=j/16*Math.PI/2;entry.push({x:side*radius*(1-Math.sin(angle)),z:start.z-radius*(1-Math.cos(angle)),sourceId:'game-vhhh-lineup',kind:'game-lineup-alignment',name:airport.runway.id});}entry.push({...entry.at(-1),x:0,z:entry.at(-1).z-90});dep.entryPoints=entry;dep.lineup={...entry.at(-1),yaw:0,remainingRunwayM:airport.runway.length+entry.at(-1).z};dep.entryDistanceM=entry.slice(1).reduce((n,p,i)=>n+distance(p,entry[i]),0);}

for(const base of [HONGKONG_V2,HONGKONG,HONGKONG_2010]){
 const f=base.data.osm.features.find(f=>f.id==='stand/N24'),points=f.geometry.map(p=>base.project(...p));
 const historic=base.historicalLayout,stop=historic?points.at(-1):points[0],back=historic?points[0]:points.at(-1),yaw=Math.atan2(stop.x-back.x,back.z-stop.z),forward={x:Math.sin(yaw),z:-Math.cos(yaw)};
 const stand={...stop,x:stop.x-forward.x*15,z:stop.z-forward.z*15,yaw,ref:'N24',sourceId:f.id,isPublishedNosewheelStop:false,notes:'Aircraft CG is set back 15m from source nosewheel stop for clearance.'},handoff={...back,yaw,sourceId:f.id,name:'APRON N24'};
 const seed={stand,handoff,sources:base.data.sources,notes:['CAD/OSM centreline geometry; game holding and CG offsets.']},arrival={exits:[{points:[handoff,{x:stand.x-forward.x*30,z:stand.z-forward.z*30},stand]}]};
 for(const option of runwayOptions(base.id)){
  // Keep the A320 nose five metres beyond the protected strip while stopped.
  // A zero-clearance CG anchor can cross the boundary as tyres/suspension settle.
  const id=airportRunwayId(base.id,option.id),result=buildRunwayGround(airportOf(id),base,seed,arrival,{holdMarginM:5});
  if(!result.departure||!result.arrival)throw Error(`${id}: incomplete ground connection (${result.unavailable||'no arrivals'})`);
  const dep=result.departure;dep.taxiPoints=roundTaxi(dep.taxiPoints);const next=dep.taxiPoints.find(p=>distance(p,dep.handoff)>15);dep.handoff={...dep.handoff,yaw:Math.atan2(next.x-dep.handoff.x,dep.handoff.z-next.z)};alignEntry(dep,airportOf(id));
  result.arrival.exits=result.arrival.exits.filter(exit=>{const vacated=exit.points.find(p=>Math.abs(p.x)>airportOf(id).runway.width/2+35);return vacated&&vacated.z<=exit.z+10;});if(!result.arrival.exits.length)throw Error('No forward connected runway exits: '+id);
  for(const exit of result.arrival.exits)exit.points=roundTaxi(exit.points);
  out.airports[id]={...result,layoutId:base.data.layoutId,revision:base.data.revision,semanticHash:base.data.semanticHash};
  console.log(id,result.departure.taxiDistanceM.toFixed(0)+'m taxi',result.arrival.exits.length+' exits');
 }
}
const path=new URL('../game/src/airports/data/hongkong-ground.json',import.meta.url),bytes=JSON.stringify(out)+'\n';
if(process.argv.includes('--check')){if(await readFile(path,'utf8')!==bytes)throw Error('Stale Hong Kong ground routes');}else await writeFile(path,bytes);
