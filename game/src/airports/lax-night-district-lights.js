import {seaAt} from './registry.js';
import {createPolygonMask} from './polygon-mask.js';
import {trafficHash} from './road-data.js';
import {districtPoints} from './shanghai-night-lighting.js';
import {laxNight} from './scenery-config.js';

export function laxLightMask(airport,imagery,sea,coast){
 const project=ring=>ring.map(p=>airport.project(...p));
 const airfield=createPolygonMask(airport.data.osm.features
  .filter(f=>f.tags?.aeroway==='aerodrome'&&f.geometry)
  .map(f=>({outer:project(f.geometry),holes:(f.holes||[]).map(project)})));
 // Same south-up texture storage and water threshold as the terrain shader.
 function masked({longitude,latitude},record,texture){
  if(!record)return false;
  const [s,w,n,e]=record.bounds,{width,height,data}=texture.image;
  const x=Math.floor(width*(longitude-w)/(e-w)),y=Math.floor(height*(latitude-s)/(n-s));
  return x>=0&&x<width&&y>=0&&y<height&&data[y*width+x]>249;
 }
 return (x,z)=>{
  if(airfield(x,z)||seaAt(airport,x,z))return true;
  const geo=airport.unproject(x,z);
  return masked(geo,imagery.seaMask,sea)||masked(geo,imagery.coastMask,coast);
 };
}

export function laxBuildingLights(root,data,water,exclude){
 const batches=new Map();
 for(const tile of data.manifest.tiles){
  // Bound work in dense residential tiles without favouring the first streets.
  const step=Math.max(1,Math.ceil(tile.count/900));
  let count=0;
  for(let i=tile.start+trafficHash(tile.id)%step;i<tile.start+tile.count&&count<192;i+=step){
   const b=data.building(i,false),seed=trafficHash(b.id);
   const office=b.kind==='commercial'||b.height>=24;
   if(b.height<4||seed%100>=(office?76:b.kind==='industrial'?8:11))continue;
   const ring=data.building(i).rings[0],j=2*((seed>>>8)%(ring.length/2)),k=(j+2)%ring.length;
   const dx=ring[k]-ring[j],dz=ring[k+1]-ring[j];
   const suites=office?Math.min(5,1+Math.floor((Math.hypot(dx,dz)+b.height)/18)):1;
   const floors=Math.max(1,Math.floor(b.height*.64/3.2));
   for(let n=0;n<suites&&count<192;n++){
    const t=(n+.5)/suites,x=ring[j]+dx*t,z=ring[j+1]+dz*t;
    if(exclude(x,z)||water(x,z))continue;
    const key=Math.floor(x/6000)+':'+Math.floor(z/6000);
    if(!batches.has(key))batches.set(key,{positions:[],colors:[]});
    const batch=batches.get(key);
    batch.positions.push(x,b.topY-1.8-3.2*(((seed>>>16)+n*7)%floors),z);
    batch.colors.push(...(office?(seed&1?[1,.74,.42]:[.52,.76,1]):[.35,.19,.08]));
    count++;
   }
  }
 }
 for(const {positions,colors} of batches.values())districtPoints(root,positions,colors,laxNight);
}
