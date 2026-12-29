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
function indexedMask(airport,features,include,polygons=[]){
 const cells=new Map(),cell=x=>Math.floor(x/1000),key=(x,z)=>x+':'+z;
 const project=ring=>ring.map(p=>airport.project(...p));
 for(const {tags,geometry,holes=[]} of features){
  if(include(tags)&&geometry?.length>=3)polygons.push({outer:project(geometry),holes:holes.map(project)});
 }
 for(const polygon of polygons){
  const {outer}=polygon,mask=createPolygonMask([polygon]);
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

export function lightWaterMask(airport){
 return indexedMask(airport,airport.data.osm.features,t=>t?.natural==='water'||t?.water||t?.landuse==='reservoir');
}

// Shanghai supplies apron polygons and runway ends without an aerodrome
// polygon. Keep those clear even where a road crosses under the pavement.
export function airfieldLightMask(airport,features=airport.data.osm.features){
 const strips=[];
 for(const rw of airport.data.sceneRunways||airport.data.runways){
  const [a,b]=rw.ends.map(e=>airport.project(e.longitude,e.latitude));
  const dx=b.x-a.x,dz=b.z-a.z,scale=(rw.widthM/2+8)/Math.hypot(dx,dz);
  const side=(p,s)=>({x:p.x-s*dz*scale,z:p.z+s*dx*scale});
  strips.push({outer:[side(a,1),side(b,1),side(b,-1),side(a,-1)]});
 }
 return indexedMask(airport,features,t=>t?.aeroway==='aerodrome'||t?.aeroway==='apron',strips);
}

// A coprime stride visits each record at most once and spreads even a small
// point budget over a whole tile, independent of camera and model LOD.
function tileStride(count){
 let stride=Math.max(1,Math.round(count*.618));
 for(;;stride--){
  let a=count,b=stride;
  while(b){const r=a%b;a=b;b=r;}
  if(a===1)return stride;
 }
}

export function buildingLights(root,data,water,exclude,profile=cityLights){
 const {windows:w}=profile,batches=new Map();
 for(const tile of data.manifest.tiles){
  if(!tile.count)continue;
  const step=w.perimeter?tileStride(tile.count):Math.max(1,Math.ceil(tile.count/(w.candidates||tile.count)));
  let index=trafficHash(tile.id)%(w.perimeter?tile.count:step),count=0;
  const candidates=w.perimeter?Math.min(tile.count,w.candidates):Math.ceil((tile.count-index)/step);
  function emit(i,b,seed,towerBands){
   const ring=data.building(i).rings[0];
   let length=ring.length;
   if(w.perimeter&&ring[0]===ring[length-2]&&ring[1]===ring[length-1])length-=2;
   const first=2*((seed>>>8)%(length/2)),next=(first+2)%length;
   const spread=w.spread?.(b,ring[first],ring[first+1],ring[next],ring[next+1]);
   const suites=Math.min(spread?.suites??1,towerBands??Infinity);
   for(let n=0;n<suites&&count<w.limit;n++){
    let x,z;
    if(w.perimeter){
     // Distribute floor bands around the outline, away from corners.
     const j=(first+2*Math.floor(n*length/(2*suites)))%length,k=(j+2)%length;
     const t=.2+((seed>>>12)+n*37)%60/100;
     x=ring[j]+(ring[k]-ring[j])*t;
     z=ring[j+1]+(ring[k+1]-ring[j+1])*t;
    }else{
     // Preserve legacy and Los Angeles proxy coordinates exactly.
     const t=(n+.5)/suites;
     x=spread?ring[first]+spread.dx*t:(ring[first]+ring[next])/2;
     z=spread?ring[first+1]+spread.dz*t:(ring[first+1]+ring[next+1])/2;
    }
    if(exclude?.(x,z)||water(x,z))continue;
    const key=Math.floor(x/w.batchSize)+':'+Math.floor(z/w.batchSize);
    if(!batches.has(key))batches.set(key,{positions:[],colors:[]});
    const batch=batches.get(key);
    batch.positions.push(x,w.elevation(b,seed,n,suites),z);
    batch.colors.push(...w.color(b,towerBands?trafficHash(b.id+':'+n):seed));
    // Several floors can fall on one pixel. Grow total energy sublinearly.
    if(w.perimeter)batch.colors.push(Math.min(1,(towerBands?2.1:1.35)/Math.sqrt(suites)));
    count++;
   }
  }
  // Only scan height records in tiles that can contain towers. Share the
  // reservation across the full outline heights before sampling lower roofs.
  const priority=w.towers&&(tile.topY??Infinity)>=w.towers.minHeight;
  const isTower=b=>priority&&b.height>=w.towers.minHeight&&b.kind!=='industrial';
  if(priority){
   const towers=[];
   for(let c=0,j=index;c<tile.count;c++,j=(j+step)%tile.count){
    const i=tile.start+j,b=data.building(i,false);
    if(isTower(b))towers.push([i,b]);
   }
   const bands=Math.max(1,Math.floor(w.towers.reserve/Math.max(1,towers.length)));
   for(const [i,b] of towers){
    if(count>=w.towers.reserve)break;
    emit(i,b,trafficHash(b.id),bands);
   }
  }
  for(let c=0;c<candidates&&count<w.limit;c++,index=(index+step)%tile.count){
   const i=tile.start+index,b=data.building(i,false),seed=trafficHash(b.id);
   if(isTower(b)||b.height<w.minHeight||seed%100>=w.probability(b))continue;
   emit(i,b,seed);
  }
 }
 for(const {positions,colors} of batches.values())districtPoints(root,positions,colors,profile,w.perimeter?4:3);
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
