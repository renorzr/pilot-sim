import {padTerrainBounds} from './earth-render-frame.js';
import * as THREE from 'three';
import {landColor,slope,terrainMaterial,splitCoast} from '../terrain/region-world.js';
import {regionTerrain,arrivalGrid} from '../terrain/region-terrain.js';
import {surfaceCoordinates} from '../terrain/surface-color.js';
import {flightSurface} from '../terrain/heightfield.js';
import {GLOBAL_RADIUS,navigationAnchor,terrainGeo,tileKey} from '../terrain/global-terrain.js';
import {createTileLoader} from '../terrain/global-tiles.js';
import {airportOf} from '../airports/registry.js';
import {geoMove,geoDistance,geoBearing} from '../missions/route-geography.js';

const size=50000,edge=500,rad=Math.PI/180;

// Every block has a 500 m perimeter even at the distant 2.5 km LOD.
// Fan only cells adjoining a finer edge. No skirts, overlapping water or
// T-junctions, and level changes never move the neighbour's shared vertices.
export function globalGeometry(frame,left,top,step,elevation){
 const indices=[],positions=[],normals=[],fade=[],marine=[],lookup=new Map();
 const color=new THREE.Color(),normal=new THREE.Vector3(),keys=new Set();
 const {grid,geoAt,sample}=frame;
 let maxMSL=0; // splitCoast may add vertices at sea level.
 const field={step:edge,extended:sample};
 function vertex(x,z){
  const key=(z-top)*(size+1)+x-left;
  if(lookup.has(key))return lookup.get(key);
  const index=positions.length/3;
  lookup.set(key,index);
  const {msl,wet,sea}=sample(x,z);
  maxMSL=Math.max(maxMSL,msl);
  marine.push(+!!sea);
  positions.push(x,msl-elevation,z);
  slope(field,x,z,normal);
  normals.push(normal.x,normal.y,normal.z);
  landColor(color,msl);
  fade.push(color.r,color.g,color.b,1-2*wet);
  return index;
 }
 for(let z=top;z<top+size;z+=step)for(let x=left;x<left+size;x+=step){
  const r=x+step,b=z+step;
  if(grid&&grid.margin(x+step/2,z+step/2)>0)continue;
  const split=(x,z)=>step>edge&&(x===left||x===left+size||z===top||z===top+size||grid?.margin(x,z)===0);
  const sides=[[x,z],[x,b],[r,b],[r,z]];
  const ring=[];
  for(let i=0;i<4;i++){
   const [a,c]=sides[i],[d,e]=sides[(i+1)%4];
   ring.push(vertex(a,c));
   if(split((a+d)/2,(c+e)/2))for(let n=edge;n<step;n+=edge)
    ring.push(vertex(a+(d-a)*n/step,c+(e-c)*n/step));
  }
  if(ring.length===4)indices.push(ring[0],ring[1],ring[3],ring[1],ring[2],ring[3]);
  else{
   const center=vertex(x+step/2,z+step/2);
   for(let i=0;i<ring.length;i++)indices.push(center,ring[i],ring[(i+1)%ring.length]);
  }
 }
 const geometry=new THREE.BufferGeometry();
 geometry.setIndex(indices);
 geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
 geometry.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
 geometry.setAttribute('terrainFade',new THREE.Float32BufferAttribute(fade,4));
 geometry.userData.keys=keys;
 geometry.userData.maxMSL=maxMSL;
 splitCoast(geometry,marine,elevation);
 // Include the new coastline vertices in the cover coordinates and tile lookup.
 surfaceCoordinates(geometry,(x,z)=>{
  const geo=geoAt(x,z);
  keys.add(tileKey(geo));
  // Keep date-line triangles local while tile lookup uses wrapped longitude.
  const turns=frame.anchor?Math.round((frame.anchor.longitude-geo.longitude)/360):0;
  return turns?{longitude:geo.longitude+360*turns,latitude:geo.latitude}:geo;
 });
 return geometry;
}

function shade(geometry,frame,loader,elevation){
 const {position:p,terrainFade:f}=geometry.attributes,color=new THREE.Color();
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),z=p.getZ(i);
  const region=frame.grid??frame.arrival;
  const strength=region?THREE.MathUtils.smoothstep(-region.margin(x,z),0,15000):1;
  const factor=loader.shade(frame.geoAt(x,z));
  landColor(color,p.getY(i)+elevation).multiplyScalar(1+strength*(factor-1));
  f.setXYZ(i,color.r,color.g,color.b);
 }
 f.needsUpdate=true;
}

// Keep the departure lattice while its airport can be visible. On long
// routes re-anchor a bounded tangent patch; do not feed accumulated local X/Z
// through the departure projection (especially across the date line).
function cruiseFrame(state,anchor,heading){
 const geoAt=(x,z)=>geoMove(anchor,heading+Math.atan2(x,-z)/rad,Math.hypot(x,z));
 const route={airportId:state.airportId,airline:{destination:state.airline.destination}};
 return {anchor,geoAt,sample:(x,z)=>flightSurface(geoAt(x,z),route)};
}

export function airportTranslation(state,airport){
 const geo=navigationAnchor(state);
 if(!geo)return {x:0,z:0};
 const point=airport.project(geo.longitude,geo.latitude);
 return {x:state.x-point.x,z:state.z-point.z};
}

export function createEnrouteGround(scene,airport,water,onChange=()=>{},request,surface){
 const region=regionTerrain(airport);
 if(!region)return null;
 const {grid,toLocal}=region,heading=airport.runway.heading,elevation=airport.elevationM;
 const home={grid,geoAt:grid.source.unproject,sample:grid.extended};
 const root=new THREE.Group(),blocks=new Map(),material=new THREE.MeshStandardMaterial({roughness:1});
 root.name='global-terrain';root.matrixAutoUpdate=false;scene.add(root);
 terrainMaterial(material,water??{color:new THREE.Color(airport.scenery.waterColor??'#728e8c'),emissive:new THREE.Color()},false,surface);
 let frame=home,last=null;
 const loader=createTileLoader(key=>{
  for(const mesh of blocks.values())if(mesh.geometry.userData.keys.has(key))
   shade(mesh.geometry,frame,loader,elevation);
  last=null;onChange();
 },request);
 function update(state,camera,translation=airportTranslation(state,airport)){
  const anchor=navigationAnchor(state),position=camera.position;
  let x=0,z=0,p,next=home;
  const from=anchor&&geoDistance(anchor,airport.data.airport);
  const arrival=anchor&&arrivalGrid(anchor,from,grid,state.airline.destination);
  if(arrival){
   // Align to the receiving source lattice before the 65 km handoff. This
   // avoids resampling a shoreline along a differently rotated diagonal.
   const {source,near}=arrival,geo=terrainGeo(state,state.x,state.z);
   if(frame.arrival===arrival)next=frame;
   else{
    const route={airportId:state.airportId,airline:{destination:state.airline.destination}};
    next={arrival,geoAt:source.unproject,sample:(a,b)=>
     Math.abs(a)<=near.width/2&&Math.abs(b)<=near.depth/2
      ?flightSurface(source.unproject(a,b),route):arrival.extended(a,b)};
   }
   const center=source.project(geo.longitude,geo.latitude);
   const angle=(source.runway.heading-heading)*rad,c=Math.cos(angle),s=Math.sin(angle);
   x=state.x-center.x*c+center.z*s;z=state.z-center.x*s-center.z*c;
   const dx=position.x-state.x,dz=position.z-state.z;
   p={x:center.x+dx*c+dz*s,z:center.z-dx*s+dz*c};
   root.matrix.makeRotationY(-angle).setPosition(x,0,z);
  }else if(from>750000){
   next=frame.anchor&&geoDistance(anchor,frame.anchor)<150000?frame:cruiseFrame(state,anchor,heading);
   const distance=geoDistance(next.anchor,anchor),angle=(geoBearing(next.anchor,anchor)-heading)*rad;
   x=state.x-distance*Math.sin(angle);z=state.z+distance*Math.cos(angle);
   p={x:position.x-x,z:position.z-z};
   root.matrix.makeTranslation(x,0,z);
  }else{
   // Cull in the shared source frame and draw in the selected runway frame.
   x=translation.x;z=translation.z;
   p=region.point(position.x-x,position.z-z);
   root.matrix.fromArray(toLocal.elements);
   root.matrix.elements[12]+=x;root.matrix.elements[14]+=z;
  }
  root.matrixWorldNeedsUpdate=true;
  // The arrival mesh already uses the receiving lattice. Resolve the
  // geographic basis before the LOD fast path, including between rebuilds.
  const source=next===home?airport:next.arrival?.source;
  const site=next===home?{x:position.x-x,z:position.z-z}:p;
  const offset={x,z,home:next===home,source,site,heading};
  if(next===frame&&last&&Math.hypot(p.x-last.x,p.z-last.z)<10000)return offset;
  const changed=frame!==next;
  frame=next;last=p;
  const wanted=new Map(),keys=new Set(),remove=[];
  const start=a=>Math.floor((a-GLOBAL_RADIUS-20000)/size)*size;
  for(let b=start(p.z);b<p.z+GLOBAL_RADIUS+20000;b+=size)for(let a=start(p.x);a<p.x+GLOBAL_RADIUS+20000;a+=size){
   const distance=Math.hypot(Math.max(0,Math.abs(p.x-a-size/2)-size/2),Math.max(0,Math.abs(p.z-b-size/2)-size/2));
   if(distance>GLOBAL_RADIUS+20000)continue;
   if(frame.grid&&grid.margin(a+size/2,b+size/2)>=size/2)continue;
   // Keep the contact neighbourhood at full resolution. Outside it,
   // verified relief blocks refine the base mesh without moving its rim.
   const id=a+','+b;
   const step=distance<40000?edge:
    distance<120000&&loader.ready(frame.geoAt(a+size/2,b+size/2))?1000:2500;
   let mesh=blocks.get(id);
   if(changed||mesh?.userData.step!==step){
    const geometry=globalGeometry(frame,a,b,step,elevation);
    shade(geometry,frame,loader,elevation);
    mesh=new THREE.Mesh(geometry,material);mesh.userData.step=step;
    mesh.name='global-'+id;root.add(mesh);
   }
   padTerrainBounds(mesh,p,10000);
   wanted.set(id,mesh);
   for(const key of mesh.geometry.userData.keys)keys.add(key);
  }
  for(const [id,mesh] of blocks)if(wanted.get(id)!==mesh)remove.push(mesh);
  blocks.clear();
  for(const [id,mesh] of wanted)blocks.set(id,mesh);
  for(const mesh of remove){mesh.removeFromParent();mesh.geometry.dispose();}
  const focus=terrainGeo(state,position.x,position.z);
  loader.load(tileKey(focus));
  loader.load(tileKey(geoMove(focus,heading+(state.yaw||0)/rad,GLOBAL_RADIUS+size)));
  if(state.airline?.destination)loader.load(tileKey(airportOf(state.airline.destination).data.airport));
  for(const key of keys)loader.load(key);
  return offset;
 }
 // Keep streaming and contact data live. A new block must pass the same
 // conservative height test on its very first frame.
 let hiddenBelow=-Infinity;
 function occlude(below){
  if(below===-Infinity&&hiddenBelow===below)return;
  hiddenBelow=below;
  for(const mesh of blocks.values())mesh.visible=!(mesh.geometry.userData.maxMSL<below);
 }
 return {root,update,occlude,dispose(){
  loader.dispose();root.removeFromParent();
  for(const mesh of blocks.values())mesh.geometry.dispose();
  blocks.clear();material.dispose();
 }};
}
