import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import * as THREE from 'three';
import {AIRPORTS,airportOf,airportRunwayId,runwayOptions} from '../src/airports/registry.js';
import {departureNavigation} from '../src/missions/airline-navigation.js';
import {navigationTurn} from '../src/missions/navigation-turns.js';
import {pathSolution,legOrigin} from '../src/missions/navigation-path.js';
import {regionTerrain,geographicSurface,TILE_SIZE} from '../src/terrain/region-terrain.js';
import {createRegionWorld,tileGeometry} from '../src/terrain/region-world.js';
import {surfaceHeight,sweptContact,terrainRadioAltitude,terrainConfig,terrainHeight,waterAt,continuousCoarseSurface} from '../src/terrain/heightfield.js';
import {bearingSurface} from '../src/sim/runway-contact.js';
import {predictTerrain} from '../src/terrain/awareness.js';
import packs from '../src/terrain/data/regions-v1.json' with {type:'json'};

test('all 66 source runways: native frames, complete grids, coverage and shared MSL',async()=>{
 for(const [id,pack] of Object.entries(packs)){
  const {grid}=regionTerrain(id),bytes=Buffer.from(pack.data,'base64');
  assert.equal(bytes.length,(2*grid.halfWidth/grid.step+1)*(2*grid.halfDepth/grid.step+1)*2);
  assert.equal(createHash('sha256').update(bytes).digest('hex'),pack.sha256,id);
  const nodes=new Uint16Array(bytes.buffer,bytes.byteOffset,bytes.length/2);
  assert.equal(nodes.reduce((n,v)=>n+(v&1),0),pack.waterNodes);
  assert(grid.step>=500&&grid.step<=1000);
  assert.equal(grid.sample(grid.halfWidth+1,0),null);
 }
 for(const a of AIRPORTS)for(const runway of runwayOptions(a)){
  const id=airportRunwayId(a,runway.id),airport=airportOf(id),region=regionTerrain(id),{grid}=region;
  assert(grid===regionTerrain(a).grid);
  assert(region.margin(0,0)>=120000,id);
  const geo=grid.source.unproject(87214,-65894),q=airport.project(geo.longitude,geo.latitude);
  assert(Math.abs(terrainHeight(q.x,q.z,id)+airport.elevationM-terrainHeight(87214,-65894,grid.source)-grid.source.elevationM)<.01,id);
  const state={airportId:id,airline:{continuous:true}};
  assert.equal(continuousCoarseSurface(q.x,q.z,state),null);
  const outside=region.toLocal.point({x:grid.halfWidth+10,z:0});
  assert(Math.abs(continuousCoarseSurface(outside.x,outside.z,state)+airport.elevationM-grid.extended(grid.halfWidth+10,0).msl)<.01);
 }
 await import('../../ops/lib/recorded-airports.mjs');
 for(const id of ['hongkong-2010-v1','hongkong-legacy-v2','us1549','af447','training'])assert.equal(regionTerrain(id),null);
});

test('continuous surface joins global terrain in both directions at all four source edges in each runway frame',()=>{
 let probes=0;
 for(const base of AIRPORTS)for(const runway of runwayOptions(base)){
  const airportId=airportRunwayId(base,runway.id),airport=airportOf(airportId);
  const state={airportId,airline:{continuous:true}},region=regionTerrain(state);
  const {grid}=region,{source,halfWidth,halfDepth}=grid;
  // Cross the source boundary through WGS84, independently of the affine
  // transform used by the renderer and the continuous surface queries.
  const distances=[-15001,-15000,-14999,-7500,-1,1,500,10001];
  for(const sign of [-1,1])for(const axis of ['x','z']){
   const forward=[];
   for(const direction of [1,-1]){
    let last;
    for(const offset of direction===1?distances:[...distances].reverse()){
     const [x,z]=axis==='x'?[sign*(halfWidth+offset),9520]:[12580,sign*(halfDepth+offset)];
     const geo=source.unproject(x,z),p=airport.project(geo.longitude,geo.latitude);
     const label=airportId+' at '+x+','+z;
     const coarse=continuousCoarseSurface(p.x,p.z,state);
     const h=surfaceHeight(p.x,p.z,state),height=h+airport.elevationM;
     const sample=grid.extended(x,z),water=waterAt(p.x,p.z,state,h);
     assert(Number.isFinite(height),label);
     assert.equal(water,sample.water,label);
     assert(Math.abs(height-terrainHeight(p.x,p.z,airport)-airport.elevationM)<.01,label);
     if(offset<0)assert.equal(coarse,null,label);
     else assert(Math.abs(coarse-h)<.01,label);
     if(!source.mountainous||offset>=0)assert(Math.abs(height-sample.msl)<.01,label);
     if(last&&Math.abs(offset-last.offset)<=2)assert(Math.abs(height-last.height)<5,label);
     if(direction===1)forward.push({height,water});
     else{
      const back=forward.pop();
      assert.equal(back.height,height,label);assert.equal(back.water,water,label);
     }
     last={height,offset};probes++;
    }
   }
  }
 }
 assert.equal(probes,66*4*2*8);
});

test('660 departures: route, vector, intercept and turn paths plus 900 m clearance corridor',async()=>{
 const report=[],hash=createHash('sha256');
 for(const airport of AIRPORTS)for(const runway of runwayOptions(airport))for(const dest of AIRPORTS){
  if(airport===dest)continue;
  const id=airportRunwayId(airport,runway.id),region=regionTerrain(id),n=departureNavigation(id,dest.id);
  const tiles=new Set(),legs=[];
  let margin=Infinity;
  function segment(a,b){
   const dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz)||1,steps=Math.ceil(len/400);
   for(let i=0;i<=steps;i++)for(const side of [-900,0,900]){
    const x=a.x+dx*i/steps+side*dz/len,z=a.z+dz*i/steps-side*dx/len,q=region.point(x,z);
    const sample=region.grid.sample(q.x,q.z);
    if(!Number.isFinite(sample?.msl)||!Number.isFinite(terrainHeight(x,z,id)))
     assert.fail(id+' to '+dest.id+' leg '+n.index+' missing terrain');
    margin=Math.min(margin,region.grid.margin(q.x,q.z));
    tiles.add(Math.floor(q.x/TILE_SIZE)+','+Math.floor(q.z/TILE_SIZE));
   }
  }
  for(const [i,p] of n.points.entries()){
   n.index=i;
   const a=legOrigin(n),s={airportId:id,x:a.x,z:a.z,speed:115,airData:{groundSpeed:115,horizontal:115}};
   const leg=pathSolution(s,n);
   segment(a,p);
   if(leg.headingMode)segment(leg.a,leg.b);
   const turn=navigationTurn(s,n);
   if(turn?.lead)for(let j=1;j<turn.path.length;j++)segment(turn.path[j-1],turn.path[j]);
   legs.push(leg.contract.id);
   if(p.kind==='track'&&n.points[i-1]?.kind==='vector')assert(Math.abs(leg.length-30000)<.01);
   hash.update(JSON.stringify([id,dest.id,p.kind,p.id,p.x,p.z,p.headingTrue]));
  }
  report.push({id,runway:runway.id,destination:dest.id,source:region.grid.source.id,legs,marginM:Math.floor(margin),tiles:[...tiles]});
 }
 assert.equal(report.length,660);
 // Baseline f8e99dbf, excluding altitudes which depend on the actual DEM.
 assert.equal(hash.digest('hex'),'5d02c29c2f63add4d8d70a35d9e498cdffd5de3bca9a8c38073c53cf6f306250');
 console.log('Minimum terrain margin (m)',Math.min(...report.map(r=>r.marginM)));
 if(process.env.REGION_REPORT){
  const dir=new URL('../../qa/',import.meta.url);await mkdir(dir,{recursive:true});
  await writeFile(new URL('departures.ndjson',dir),report.map(r=>JSON.stringify(r)).join('\n')+'\n');
 }
});

test('shared fine edges and adjacent outer triangles agree across seams and runway changes',()=>{
 for(const a of AIRPORTS){
  if(a.mountainous)continue;
  const region=regionTerrain(a),{grid}=region,t=terrainConfig(grid.source);
  const edge=t.width/2;
  for(const sign of [-1,1])for(let v=-edge;v<=edge;v+=t.width/t.columns){
   for(const [x,z] of [[sign*edge,v],[v,sign*edge]]){
    const q=region.toLocal.point({x,z});
    assert(Math.abs(terrainHeight(q.x,q.z,a)+a.elevationM-grid.sample(x,z).msl)<.01,a.id+' '+x+','+z);
   }
  }
  const geometry=tileGeometry(grid,edge,0,a.elevationM),mesh=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial());
  mesh.matrixAutoUpdate=false;mesh.matrix.fromArray(region.toLocal.elements);mesh.updateMatrixWorld(true);
  for(const [x,z] of [[edge+80,345],[edge+470,343],[edge+9876,9543]]){
   const p=region.toLocal.point({x,z}),hit=new THREE.Raycaster(new THREE.Vector3(p.x,9000,p.z),new THREE.Vector3(0,-1,0)).intersectObject(mesh)[0];
   assert(hit&&Math.abs(hit.point.y-surfaceHeight(p.x,p.z,a))<.01,a.id);
  }
  const neighbour=tileGeometry(grid,edge+TILE_SIZE,0,a.elevationM),n=TILE_SIZE/grid.step;
  for(let j=0;j<=n;j++)for(const attr of ['position','normal','terrainFade','surfaceGeo']){
   const left=geometry.attributes[attr],right=neighbour.attributes[attr];
   for(let k=0;k<left.itemSize;k++)assert.equal(left.getComponent(j*(n+1)+n,k),right.getComponent(j*(n+1),k),a.id+' '+attr);
  }
  neighbour.dispose();geometry.dispose();mesh.material.dispose();
 }
});

test('hand-picked offshore, island, lake and mountain points: collision, radio height, GPWS and mesh cache',()=>{
 for(const [id,lon,lat,water,min] of [
  ['lax',-118.6,33.6,true,0],['lax',-118.42,33.385,false,100],
  ['lax',-117.646,34.289,false,2500],['hongqiao',120.18,31.18,true,0],
  ['kansai',135.1,33.99,false,50],['kansai',134.9,33.99,true,0],['hongkong',114.15,21.85,true,0]
 ]){
  const airport=airportOf(id),{x,z}=airport.project(lon,lat),region=regionTerrain(id),sample=region.sample(x,z);
  assert.equal(sample.water,water,id+' '+lon);assert(sample.msl>=min,id+' '+sample.msl);
  const height=surfaceHeight(x,z,id);
  assert(Math.abs(height+airport.elevationM-sample.msl)<.01);
  const state={airportId:id,x,z,y:height+airport.runway.ground+25,pitch:0,roll:0,yaw:0,yawRate:0,
   velocity:{x:0,y:-6,z:0},airData:{groundSpeed:0,groundTrack:0}};
  assert.equal(!bearingSurface(x,z,state),water);
  assert(Math.abs(terrainRadioAltitude(state)-25)<.001);
  assert.equal(predictTerrain(state).level,2);
  assert.equal(sweptContact(state,{...state,y:height-50})?.type,water?'water':'terrain');
 }
 const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(50,1,1,30000);
 const world=createRegionWorld(scene,airportOf('lax'));
 camera.position.set(75000,3000,0);world.update(camera);
 const first=world.root.children[0];assert(first);
 world.update(camera);assert(world.root.children.includes(first));
 camera.position.x=-75000;world.update(camera);assert(!first.parent);
 world.dispose();assert.equal(scene.children.length,0);
});

test('distant image prioritises extent then coarse GSD and shares the existing texture',async()=>{
 const {distantImage,createSurfaceColor}=await import('../src/terrain/surface-color.js');
 const wide={bounds:[33.63,-118.76,34.25,-118],width:2048,height:2048};
 const detail={bounds:[33.87,-118.53,34.09,-118.13],width:4000,height:2650};
 for(const other of [detail,{...wide,width:4096,height:4096},{...detail,width:512,height:512}]){
  for(const pair of [[wide,other],[other,wide]])assert.equal(distantImage(pair),wide);
 }
 const atlas=new THREE.Texture(),photo=new THREE.Texture(),surface=createSurfaceColor({load:()=>atlas});
 const release=surface.bind([wide,detail],[photo,new THREE.Texture()],new THREE.Color());
 assert.equal(surface.uniforms.distantMap.value,photo);
 const rect=surface.uniforms.distantRect.value;
 assert(Math.abs((wide.bounds[3]-rect.x)*rect.z-1)<1e-6);
 assert(Math.abs((wide.bounds[2]-rect.y)*rect.w-1)<1e-6);
 release();
 assert.equal(surface.uniforms.distantMap.value,null);
 surface.dispose();
});

test('shared source geography survives NYC runway rotation and translation',async()=>{
 const {blendFineEdge}=await import('../src/terrain/region-world.js');
 for(const base of ['jfk','lga'])for(const runway of runwayOptions(airportOf(base))){
  const airport=airportOf(airportRunwayId(airportOf(base),runway.id));
  const region=regionTerrain(airport),{grid}=region;
  const geometry=new THREE.PlaneGeometry(grid.near.width,grid.near.depth,4,4).rotateX(-Math.PI/2);
  blendFineEdge(geometry,region);
  geometry.applyMatrix4(new THREE.Matrix4().fromArray(region.toLocal.elements));
  const {position:p,surfaceGeo:g}=geometry.attributes;
  for(let i=0;i<p.count;i++){
   const q=airport.project(g.getX(i),g.getY(i));
   assert(Math.hypot(q.x-p.getX(i),q.z-p.getZ(i))<1,airport.id);
  }
  geometry.dispose();
 }
});

test('cover atlas matches the complete pinned WorldCover tile set',async()=>{
 const {readFile}=await import('node:fs/promises');
 const json=async path=>JSON.parse(await readFile(new URL(path,import.meta.url)));
 const cover=await json('../src/terrain/data/cover-v1.json');
 const lock=await json('../../ops/assets/region-sources-v1.json');
 const tiles=new Set(Object.values(lock.regions).flatMap(r=>Object.entries(r.worldCover)
  .filter(([,digest])=>digest.length===64).map(([name])=>name)));
 assert.equal(cover.tiles.length,tiles.size);
 for(const [x,y] of cover.tiles){
  const label=(v,a,b,n)=>(v<0?a:b)+String(Math.abs(v)).padStart(n,'0');
  assert(tiles.delete(label(y,'S','N',2)+label(x,'W','E',3)));
 }
 const bytes=await readFile(new URL('../../public/'+cover.path,import.meta.url));
 assert.equal(createHash('sha256').update(bytes).digest('hex'),cover.sha256);
 assert(cover.path.includes(cover.sha256.slice(0,16)));
});

test('marine words and the largest confirmed source errors in every pack',async()=>{
 const {regions}=JSON.parse(await readFile(new URL('../../ops/assets/region-sources-v1.json',import.meta.url)));
 // Original peak locations in the source lattices, plus an alpine lake.
 const controls={
  daxing:[-110000,-68000,24],xiaoshan:[124500,-75500,734],changi:[-77500,-123500,6105],
  kansai:[26000,70500,1984],jfk:[-19000,-103000,647],lax:[-56500,52500,333],
  pudong:[5000,-157500,2109],hongkong:[27500,8000,2947],shuangliu:[-119500,-38000,0]
 };
 for(const [id,pack] of Object.entries(packs)){
  const [x,z,count]=controls[id],{audit}=regions[id],{grid}=regionTerrain(id);
  assert.equal(pack.sha256,audit.sha256,id);
  assert.equal(audit.raisedSea,count,id);
  assert.equal(audit.remainingRaisedSea,0,id);
  const bytes=Buffer.from(pack.data,'base64');
  let total=0;
  for(let i=0;i<bytes.length;i+=2){
   const word=bytes.readUInt16LE(i);
   if(!(word&2))continue;
   if(word!==3)assert.fail(id+' raised or dry marine node '+i/2);
   total++;
   const k=i/2,x=k%grid.stride*grid.step-grid.halfWidth,z=Math.floor(k/grid.stride)*grid.step-grid.halfDepth;
   // The near survey owns the inner rectangle. Outside, check the composed
   // vertices too, including overlaps and the final shared atlas row.
   if(Math.abs(x)<=grid.near.width/2&&Math.abs(z)<=grid.near.depth/2)continue;
   const vertex=grid.sample(x,z);
   if(!vertex.sea||!vertex.water||vertex.msl!==0)assert.fail(id+' lost marine vertex '+x+','+z);
  }
  assert.equal(total,pack.seaNodes,id);
  const q=grid.sample(x,z,true);
  assert(q.water,id);
  assert.equal(q.sea,count>0,id);
  assert.equal(q.msl,count?0:4626,id);
 }
 assert.equal(regions.changi.audit.isolated,70);
 assert.equal(regions.changi.audit.isolatedSea,43);
 // A small forested island outvoted by the original 3x3 water mask.
 const island=regionTerrain('changi').grid.sample(-10500,75500,true);
 assert(!island.water&&island.msl===386);
 // Conversely, a coarse ocean vote must not swallow actual terrain in the
 // outer blend band or flatten inland water on the last shared vertex.
 for(const [id,x,z,msl,water] of [
  ['kansai',-72500,-125500,335,false],['pudong',57000,-163500,445,false],
  ['changi',125500,115000,121,false],['daxing',-93000,-130000,3,true]
 ]){
  const q=regionTerrain(id).grid.sample(x,z);
  assert(!q.sea&&q.water===water&&q.msl===msl,id+' coastline');
 }
});

test('overlapping shore grids retain surveyed sea on departure, arrival and remote overflight',()=>{
 const {grid}=regionTerrain('xiaoshan');
 for(const [x,z] of [[121000,-128500],[126000,-57000]]){
  const geo=grid.source.unproject(x,z);
  const surface=geographicSurface(geo);
  assert(surface.sea&&surface.water&&surface.msl===0);
  const tile=tileGeometry(grid,Math.floor(x/TILE_SIZE)*TILE_SIZE,Math.floor(z/TILE_SIZE)*TILE_SIZE,grid.source.elevationM);
  const mesh=new THREE.Mesh(tile,new THREE.MeshBasicMaterial());
  try{
   for(const [dx,dz] of [[0,0],[50,30],[-40,-80]]){
    const p=grid.source.unproject(x+dx,z+dz);
    const [hit]=new THREE.Raycaster(new THREE.Vector3(x+dx,2000,z+dz),new THREE.Vector3(0,-1,0)).intersectObject(mesh);
    assert(hit&&Math.abs(hit.point.y+grid.source.elevationM)<.001);
    for(const [airportId,destination] of [['xiaoshan','lax'],['lax','xiaoshan']]){
     const s={airportId,x:0,z:0,airline:{continuous:true,destination,navigation:{kind:'enroute',geo:p}}};
     const h=surfaceHeight(0,0,s);
     assert.equal(h+airportOf(s).elevationM,0);
     assert(waterAt(0,0,s,h));
    }
   }
  }finally{mesh.material.dispose();tile.dispose();}
 }
});

test('Kansai and Changi sea peaks stay at MSL through runway transforms, contact and GPWS',()=>{
 for(const [base,points] of [
  ['kansai',[[134.952646,34.637658],[134.863362,34.636254],[134.813193,34.637657]]],
  ['changi',[[103.714497,1.254722]]]
 ]){
  for(const runway of runwayOptions(base)){
   const airportId=airportRunwayId(base,runway.id),ap=airportOf(airportId),region=regionTerrain(ap);
   for(const [lon,lat] of points){
    const p=ap.project(lon,lat),center=region.point(p.x,p.z);
    for(const [dx,dz] of [[0,0],[100,100],[-100,-100],[150,-80],[-80,150],[80,-150],[-150,80]]){
     const x=center.x+dx,z=center.z+dz,local=region.toLocal.point({x,z});
     const label=airportId+' '+x+','+z;
     const q=region.grid.sample(x,z);
     assert(q.water&&q.sea&&q.msl===0,label);
     const h=surfaceHeight(local.x,local.z,ap);
     assert.equal(h+ap.elevationM,0,label);
     assert(waterAt(local.x,local.z,ap,h),label);
     const s={airportId,...local,y:h+ap.runway.ground+30,pitch:0,roll:0,yaw:0,yawRate:0,
      velocity:{x:0,y:0,z:-20},airData:{groundSpeed:20,groundTrack:0}};
     assert(Math.abs(terrainRadioAltitude(s)-30)<1e-6,label);
     assert.equal(predictTerrain(s).level,0,label);
     assert.equal(sweptContact(s,{...s,z:s.z-100}),null,label);
     assert.equal(sweptContact(s,{...s,y:h-5})?.type,'water',label);
     const route={...s,airline:{continuous:true,destination:'lax',navigation:{kind:'enroute',geo:region.grid.source.unproject(x,z)}}};
     assert.equal(surfaceHeight(s.x,s.z,route)+ap.elevationM,0,label);
    }
   }
  }
 }
});

test('mixed regional shore triangles match visible faces on both sides of the waterline',()=>{
 const {grid}=regionTerrain('kansai'),elevation=grid.source.elevationM;
 const material=new THREE.MeshBasicMaterial();
 let mixed=0;
 for(const [left,top] of [[-40000,0],[-50000,10000],[-40000,10000],[20000,70000],[-10000,40000]]){
  const geometry=tileGeometry(grid,left,top,elevation),mesh=new THREE.Mesh(geometry,material);
  const {position,terrainFade}=geometry.attributes,index=geometry.index;
  assert.equal(geometry.attributes.surfaceGeo.count,position.count,'cover coordinates include coastline vertices');
  for(let i=0;i<index.count;i+=3){
   const a=index.getX(i),b=index.getX(i+1),c=index.getX(i+2);
   if(Math.max(a,b,c)<(TILE_SIZE/grid.step+1)**2)continue;
   const center=(attr,k)=>(attr.getComponent(a,k)+attr.getComponent(b,k)+attr.getComponent(c,k))/3;
   const x=center(position,0),z=center(position,2),q=grid.sample(x,z);
   assert(Math.abs(q.msl-center(position,1)-elevation)<.001,x+','+z);
   assert.equal(q.water,center(terrainFade,3)<=0);
   if(q.sea)assert.equal(q.msl,0);
   mixed++;
  }
  for(const [x,z] of [[-35000,4500],[-40000,11000],[-43000,14500]]){
   if(x<left||x>=left+10000||z<top||z>=top+10000)continue;
   const [hit]=new THREE.Raycaster(new THREE.Vector3(x,2000,z),new THREE.Vector3(0,-1,0)).intersectObject(mesh);
   assert(hit&&Math.abs(hit.point.y+elevation)<.001);
  }
  geometry.dispose();
 }
 material.dispose();
 assert(mixed>100);
});
