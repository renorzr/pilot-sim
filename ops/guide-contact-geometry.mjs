// Regenerate the low airframe convex parts from the pinned GLBs. Keep
// separate hulls for each wing, nacelle and fairing so the gaps remain open.
import {readFile,writeFile} from 'node:fs/promises';
import {Vector3} from '../game/node_modules/three/build/three.module.js';
import {GLTFLoader} from '../game/node_modules/three/examples/jsm/loaders/GLTFLoader.js';
import {aircraftRegistry} from '../game/src/aircraft/registry.js';

const only=process.argv[2];
const target=new URL('../game/src/traffic/guide-hulls.json',import.meta.url);
const result=only?JSON.parse(await readFile(target,'utf8')):{};
for(const d of aircraftRegistry.list()){
 if(only&&only!==d.id)continue;
 const bytes=await readFile(new URL('../public/'+d.visual.assetVersions[d.defaultAppearance.assetVersion].path,import.meta.url));
 const {scene}=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
 scene.updateMatrixWorld(true);
 const parts=result[d.id]={};
 scene.traverse(o=>{
  const classic=d.id==="737-300"&&(/^Skin_/.test(o.name)||/Gear/.test(o.parent?.name));
  const jumbo=d.id==='b747-400'&&/Stretched_upper_deck|Oleo|Chrome_piston|Truck_beam|Flap_track_canoe|Polished_intake_lip/.test(o.name);
  if(!o.geometry||!classic&&!jumbo&&!/tyre|strut|sharklet|wingtip_fence|pressure_shell|nacelle|wing_body|wing_fairing|main_wing|swept_wing|_slat_|_flap_|flap_track_boat|reverser_sleeve|reverser_cowl|exhaust_nozzle|outboard_aileron/i.test(o.name))return;
  const attr=o.geometry.attributes.position,points=[];
  for(let i=0;i<attr.count;i++)points.push(new Vector3().fromBufferAttribute(attr,i).applyMatrix4(o.matrixWorld));
  if(points.every(p=>p.y+d.airframe.referenceHeight>4.5))return;
  // Sample support directions, with extra shallow slopes along the belly.
  const selected=new Map();
  for(const slope of [-Infinity,-8,-4,-2,-1,-.5,-.25,0,.5,1,Infinity]){
   for(let i=0;i<48;i++){
    const angle=i*Math.PI/24;
    const axis=Number.isFinite(slope)?new Vector3(Math.sin(angle),slope,Math.cos(angle)):new Vector3(0,Math.sign(slope),0);
    const point=points.reduce((a,b)=>a.dot(axis)>b.dot(axis)?a:b).toArray().map(x=>Math.round(x*1000)/1000);
    selected.set(point.join(),point);
   }
  }
  parts[o.name]=[...selected.values()];
 });
}
const json=JSON.stringify(result,null,1).replace(/\[\s*(-?[\d.]+),\s*(-?[\d.]+),\s*(-?[\d.]+)\s*\]/g,'[$1,$2,$3]');
await writeFile(target,json+'\n');
