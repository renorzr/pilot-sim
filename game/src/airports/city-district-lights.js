import {cityLights} from './city-light-profile.js';
import * as THREE from 'three';
import {createPolygonMask} from './polygon-mask.js';
import {trafficHash} from './road-data.js';
import {loadRegionalTile,prepareRegionalRoute,isMajorRoad} from './regional-traffic-data.js';
import {regionalLightSections,roadLamps,districtPoints} from './city-night-lighting.js';

export function imageryWaterMask(airport,imagery,sea,coast){
 // Same south-up texture storage and water threshold as the terrain shader.
 function masked({longitude,latitude},record,texture){
  if(!record)return false;
  const [s,w,n,e]=record.bounds,{width,height,data}=texture.image;
  const x=Math.floor(width*(longitude-w)/(e-w)),y=Math.floor(height*(latitude-s)/(n-s));
  return x>=0&&x<width&&y>=0&&y<height&&data[y*width+x]>249;
 }
 return (x,z)=>{
  const geo=airport.unproject(x,z);
  return masked(geo,imagery.seaMask,sea)||masked(geo,imagery.coastMask,coast);
 };
}

// Same OSM polygons as the ground, including inland water and island holes.
// Index once in the source frame instead of testing every shoreline per lamp.
export function lightWaterMask(airport){
 const cells=new Map(),cell=x=>Math.floor(x/1000),key=(x,z)=>x+':'+z;
 const project=ring=>ring.map(p=>airport.project(...p));
 for(const {tags,geometry,holes=[]} of airport.data.osm.features){
  if(!(tags?.natural==='water'||tags?.water||tags?.landuse==='reservoir')||!geometry||geometry.length<3)continue;
  const outer=project(geometry),mask=createPolygonMask([{outer,holes:holes.map(project)}]);
  const xs=outer.map(p=>cell(p.x)),zs=outer.map(p=>cell(p.z));
  const x1=Math.max(...xs),z1=Math.max(...zs),z0=Math.min(...zs);
  for(let x=Math.min(...xs);x<=x1;x++)for(let z=z0;z<=z1;z++){
   const k=key(x,z);
   if(!cells.has(k))cells.set(k,[]);
   cells.get(k).push(mask);
  }
 }
 return (x,z)=>cells.get(key(cell(x),cell(z)))?.some(test=>test(x,z))??false;
}

export function buildingLights(root,data,water,exclude,profile=cityLights){
 const {windows:w}=profile,batches=new Map();
 for(const tile of data.manifest.tiles){
  // Spread the bounded candidate set across dense residential tiles.
  const step=w.candidates?Math.max(1,Math.ceil(tile.count/w.candidates)):1;
  let count=0;
  for(let i=tile.start+trafficHash(tile.id)%step;i<tile.start+tile.count&&count<w.limit;i+=step){
   const b=data.building(i,false),seed=trafficHash(b.id);
   if(b.height<w.minHeight||seed%100>=w.probability(b))continue;
   const ring=data.building(i).rings[0],j=2*((seed>>>8)%(ring.length/2)),k=(j+2)%ring.length;
   const x0=ring[j],z0=ring[j+1],x1=ring[k],z1=ring[k+1];
   const spread=w.spread?.(b,x0,z0,x1,z1);
   const suites=spread?.suites??1;
   for(let n=0;n<suites&&count<w.limit;n++){
    const t=(n+.5)/suites;
    const x=spread?x0+spread.dx*t:(x0+x1)/2;
    const z=spread?z0+spread.dz*t:(z0+z1)/2;
    if(exclude?.(x,z)||water(x,z))continue;
    const key=Math.floor(x/w.batchSize)+':'+Math.floor(z/w.batchSize);
    if(!batches.has(key))batches.set(key,{positions:[],colors:[]});
    const batch=batches.get(key);
    batch.positions.push(x,w.elevation(b,seed,n),z);
    batch.colors.push(...w.color(b,seed));
    count++;
   }
  }
 }
 for(const {positions,colors} of batches.values())districtPoints(root,positions,colors,profile);
}

// A lamp tile owns both its distant subset and its close lamps. Surface
// replacement (major -> full) never replaces this batch or draws it twice.
export function regionalLights({root,manifest,airport,sourceCache,current,heightAt,water,entries,onChange,routes:loaded,nightFlow,exclude,profile=cityLights}){
 const flowLimit=profile.vehicles.arterial[1]+profile.prefetch;
 const limit=Math.max(profile.district[1]+profile.prefetch,flowLimit);
 const localLimit=profile.vehicles.local[1]+profile.prefetch;
 const flowWanted=new Set(),flowReady=new Set();
 const group=new THREE.Group(),tiles=new Map(),retry=new Map();
 root.add(group);
 let disposed=false,queue=[],busy=false,last='',enabled=false,initial=true;
 const wanted=new Set(),localWanted=new Set(),localReady=new Set();
 const complete=id=>tiles.has(id)&&(!flowWanted.has(id)||flowReady.has(id))&&(!localWanted.has(id)||localReady.has(id));
 function mount(id,sections,local=false){
  const points=roadLamps(group,sections,{water,heightAt,regional:true,initial,exclude,profile});
  if(!local)tiles.set(id,points);
  return points;
 }
 async function add(tile){
  if(!wanted.has(tile.id)||complete(tile.id)||disposed||!current())return;
  const routes=new Map(),local=localWanted.has(tile.id);
  const replaced=airport.scenery?.citySource?.replacedRoads?.[tile.id];
  let start=performance.now();
  for(const index of new Set(tile.pieces.map(piece=>piece[0]))){
   if(performance.now()-start>5){
    await new Promise(resolve=>setTimeout(resolve,0));
    if(disposed||!current()||!wanted.has(tile.id))return;
    start=performance.now();
   }
   const r=tile.routes[index];
   if(replaced?.includes(r.id)||(!local&&!isMajorRoad(r)))continue;
   const road=loaded.get(r.id)??nightFlow?.reusable(r.id)??prepareRegionalRoute(r,airport,manifest,heightAt,{lazyLanes:true});
   if(flowWanted.has(tile.id)&&!road.tunnel)nightFlow?.prepare(road);
   routes.set(r.id,road);
  }
  if(complete(tile.id)||!wanted.has(tile.id)||disposed||!current())return;
  if(!tiles.has(tile.id))mount(tile.id,regionalLightSections(tile,routes,manifest,isMajorRoad));
  if(flowWanted.has(tile.id)){
   nightFlow.retain(tile.id,routes.values());
   flowReady.add(tile.id);
  }
  if(local)localReady.add(tile.id);
  else if(localWanted.has(tile.id))queue.push(manifest.tiles.find(t=>t.id===tile.id));
  onChange();
 }
 async function pump(){
  if(busy||disposed||!current()||!enabled)return;
  while(queue.length){
   const record=queue.shift();
   if(complete(record.id)||retry.get(record.id)>performance.now())continue;
   busy=true;
   try{
    await add(await loadRegionalTile(record,airport,sourceCache,current));
    retry.delete(record.id);
   }
   catch{retry.set(record.id,performance.now()+15000);}
   finally{busy=false;}
   // Yield between source tiles; don't compete with surface construction.
   if(!disposed)setTimeout(pump,16);
   return;
  }
 }
 function release(points){
  points.removeFromParent();points.geometry.dispose();points.material.dispose();
 }
 return {
  update(p,night){
   if(disposed||!current())return;
   enabled=group.visible=night;
   if(!enabled)return;
   // A cold arrival already owns validated paths. Publish those lamps
   // without waiting for a second download, decode or cache round trip.
   for(const [id,e] of entries){
    if(e.sections){
     if(nightFlow){
      flowReady.add(id);
      nightFlow.retain(id,e.sections.map(s=>s.road),initial);
      if(e.tier==='full')localReady.add(id);
     }
     if(!tiles.has(id))mount(id,e.sections.filter(s=>s.road.major));
     if(e.tier==='full'){
      const local=e.sections.filter(s=>!s.road.major);
      if(local.length)e.local=mount(id,local,true);
     }
     e.sections=null;
    }
    e.local?.userData.advance(false,true);
   }
   initial=false;
   const key=Math.floor(p.x/500)+':'+Math.floor(p.z/500);
   if(last!==key){
    last=key;
    const distance=({bounds:b})=>Math.hypot(Math.max(b[0]-p.x,0,p.x-b[2]),Math.max(b[1]-p.z,0,p.z-b[3]));
    queue=[];wanted.clear();localWanted.clear();flowWanted.clear();
    for(const record of manifest.tiles){
     const d=distance(record),points=tiles.get(record.id);
     if(nightFlow&&d<flowLimit)flowWanted.add(record.id);
     if(d>flowLimit+profile.eviction&&flowReady.delete(record.id)){
      nightFlow.release(record.id);localReady.delete(record.id);
     }
     if(points&&d>limit+profile.eviction){
      release(points);tiles.delete(record.id);localReady.delete(record.id);
     }
     if(nightFlow&&d<localLimit)localWanted.add(record.id);
     if(!complete(record.id)&&d<limit){
      wanted.add(record.id);
      queue.push(record);
     }
    }
    queue.sort((a,b)=>distance(a)-distance(b));
   }
   if(!busy&&queue.length===0){
    for(const [id,time] of retry)if(time<=performance.now()&&wanted.has(id)){
     queue.push(manifest.tiles.find(t=>t.id===id));
    }
   }
   pump();
   for(const [id,points] of tiles){
    const e=entries.get(id);
    points.userData.advance(e?.ready,e?.ready&&e.tier==='full');
   }
  },
  release(e){if(e.local)release(e.local);},
  stats(){return {loaded:tiles.size,pending:queue.length+Number(busy),failed:retry.size};},
  dispose(){disposed=true;queue=[];wanted.clear();for(const [id,points] of tiles){release(points);nightFlow?.release(id);}tiles.clear();group.removeFromParent();},
 };
}
