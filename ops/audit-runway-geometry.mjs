// Audit pinned GLBs without rebuilding assets or changing materials/UVs.
// --write freezes visible-variant support vertices into the geometry contract.
import {readFile,writeFile} from 'node:fs/promises';
import * as THREE from '../game/node_modules/three/build/three.module.js';
import {GLTFLoader} from '../game/node_modules/three/examples/jsm/loaders/GLTFLoader.js';
import {aircraftRegistry} from '../game/src/aircraft/registry.js';
const report=[];
const modelIndex=process.argv.indexOf('--model');
const definitions=modelIndex<0?aircraftRegistry.list():[aircraftRegistry.resolve(process.argv[modelIndex+1]??'')];
for(const d of definitions){
 // geometry-v1 models retain their separate GLB/tyre audit in a330-342.test.mjs.
 if(d.geometry.groundContact==='geometry-v1'&&!d.geometry.runwayContact){report.push({model:d.id,profile:'geometry-v1',audit:'game/tests/a330-342.test.mjs'});continue;}
 const path=new URL('../public/'+d.visual.assetVersions[d.defaultAppearance.assetVersion].path,import.meta.url),bytes=await readFile(path),scene=(await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'')).scene;
 scene.updateMatrixWorld(true);const all=[],v=new THREE.Vector3(),owners=new Map();
 for(const [variant,spec]of Object.entries(d.visual.variants))for(const name of spec.nodes)owners.set(name,variant);
 scene.getObjectByName('Airframe').traverse(o=>{
  if(!o.geometry)return;let node=o,variant=null;while(node){if(owners.has(node.name)){variant=owners.get(node.name);break;}node=node.parent;}
  const p=o.geometry.attributes.position;for(let i=0;i<p.count;i++){v.fromBufferAttribute(p,i).applyMatrix4(o.matrixWorld);all.push({x:v.x,y:v.y,z:v.z,mesh:o.name,variant});}
 });
 const generated={};
 for(const variant of Object.keys(d.visual.variants)){
  const points=all.filter(p=>!p.variant||p.variant===variant),selected=new Map(),probes=d.geometry.runwayContact.bodyByVariant?.[variant]??d.geometry.runwayContact.body;let error=0;
  for(let pitch=-20;pitch<=40;pitch++)for(let roll=-50;roll<=50;roll+=2){
   const sp=Math.sin(pitch*Math.PI/180),cp=Math.cos(pitch*Math.PI/180),sr=Math.sin(roll*Math.PI/180),cr=Math.cos(roll*Math.PI/180);let min=Infinity,best;
   for(const p of points){const y=(-p.x*sr+p.y*cr)*cp-p.z*sp;if(y<min){min=y;best=p;}}
   selected.set([best.x,best.y,best.z].map(x=>x.toFixed(5)).join('/'),best);
   let probe=Infinity;for(const p of probes)probe=Math.min(probe,(-p.x*sr+p.y*cr)*cp-p.z*sp);error=Math.max(error,Math.abs(probe-min));
  }
  generated[variant]=[...selected.values()].map((p,i)=>({id:(/engine|cowl|nacelle|fan|pylon/i.test(p.mesh)?'engine':Math.abs(p.x)>d.authoring.dimensionsM.span*.2?'wing':p.z>Math.max(...d.geometry.runwayContact.groups.flatMap(g=>g.axles.map(a=>a.z)))+3?'tail':'belly')+'-'+i,x:p.x,y:p.y,z:p.z}));
  // Nacelles can mask the keel in a whole-aircraft support sweep. Keep
  // local low points for runway edges and uneven terrain as well.
  for(const z of d.authoring.bellyStationsM??[]){
   const p=points.filter(p=>Math.abs(p.x)<.1&&Math.abs(p.z-z)<.25).sort((a,b)=>a.y-b.y||Math.abs(a.z-z)-Math.abs(b.z-z))[0];
   if(!p)throw Error('Missing keel vertex near '+z);
   generated[variant].push({id:'belly-keel-'+z,x:p.x,y:p.y,z:p.z});
   error=Math.max(error,Math.min(...probes.map(q=>Math.hypot(q.x-p.x,q.y-p.y,q.z-p.z))));
  }
  if((d.version!==1||!process.argv.includes('--write'))&&error>.01)throw Error(d.id+'/'+variant+' visible body/model support mismatch '+error+' m');
  report.push({model:d.id,variant,vertices:points.length,probes:generated[variant].length,maximumSupportErrorM:error});
 }
 if(process.argv.includes('--write')&&d.version===1){
  const file=new URL('../game/src/aircraft/definitions/'+d.id+'.json',import.meta.url),definition=JSON.parse(await readFile(file));
  definition.geometry.runwayContact.body=generated[d.visual.defaultVariant];delete generated[d.visual.defaultVariant];
  definition.geometry.runwayContact.bodyByVariant=generated;
  definition.geometry.runwayContact.source='Axles, radii, tyre profiles and articulation from ops/aircraft and pinned GLB v1. Body support vertices audited from each visible GLB structural variant by ops/audit-runway-geometry.mjs (pitch -20..40, roll ±50 degrees); hidden wingtip meshes are excluded. Suspension travel, stiffness, inertias and damage thresholds are game estimates. Legacy main/nose markers remain for independent water/replay.';
  await writeFile(file,JSON.stringify(definition,null,2)+'\n');
 }
}
console.log(JSON.stringify(report,null,2));
