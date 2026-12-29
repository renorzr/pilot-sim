import {griffithSite} from './lax-griffith.js';
import {LAX,airportOf}from './registry.js';
import {surfaceHeight}from '../terrain/heightfield.js';
import {hollywoodLayout} from './lax-hollywood-layout.js';
import {pierLayout} from './lax-pier-layout.js';
import {landmarkEnvelopes}from './lax-city-landmarks.js';

// One compact, source-derived layout feeds rendering, camera and flight contact.
// Geometry and atlas data load separately, only when entering the LAX world.
const cache=new WeakMap();
export function cityLayout(airport=LAX.id){
 const source=airportOf(airport);
 const data=source.scenery?.cityPhysics;
 if(!data)return{buildings:[],landmarks:[],all:[]};
 if(!cache.has(source)){
  const heightAt=(x,z)=>surfaceHeight(x,z,source);
  const buildings=data.buildings.map(b=>{const angle=b.angle||0,co=Math.cos(angle),si=Math.sin(angle),gradeY=heightAt(b.cx,b.cz),baseY=Math.min(gradeY,...[[-.5,-.5],[-.5,.5],[.5,-.5],[.5,.5]].map(([u,v])=>heightAt(b.cx+u*b.width*co-v*b.depth*si,b.cz+u*b.width*si+v*b.depth*co)))-.05,topY=gradeY+b.height;return{...b,baseY,topY,height:topY-baseY,angle};});
  const landmarks=landmarkEnvelopes({project:source.project,heightAt,landmarks:data.landmarks}).map(b=>({...b,angle:0,kind:'landmark'}));
  const griffith=source.id===data.airportId?griffithSite(source.project,heightAt):null;
  const sign=hollywoodLayout(source.project,heightAt);
  const pier=source.id===data.airportId?pierLayout({project:source.project,heightAt,elevationM:source.elevationM}).obstacles:[];
  cache.set(source,{buildings,landmarks,griffith,sign,
   all:[...buildings,...landmarks,...(griffith?.colliders||[]),...sign.map(l=>l.obstacle),...pier]});
 }
 return cache.get(source);
}
