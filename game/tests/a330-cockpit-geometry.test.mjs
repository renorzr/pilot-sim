import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {aircraftDefinition} from '../src/aircraft/registry.js';
import {resolveAircraft,aircraftResources} from '../src/aircraft/catalog.js';
import {createAircraftVisual} from '../src/aircraft/visual.js';
import {createFlight,advanceFlight,restoreCheckpoint} from '../src/flight.js';
import {initializeAf447} from '../src/history/af447/runtime.js';
import {FlightRecording} from '../src/replay/flight-recording.js';
const read=p=>readFile(new URL('../../'+p,import.meta.url));
const json=async p=>JSON.parse(await read(p));
const loader=new GLTFLoader();
async function scene(path){const b=await read('public/'+path);const g=(await loader.parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'')).scene;g.updateMatrixWorld(true);return g;}
const near=(a,b,t=3e-5)=>assert(Math.abs(a-b)<t,`${a} != ${b}`);
const key=p=>p.map(n=>Math.round(n*1e5)).join(',');
function vertices(o){const p=o.geometry.attributes.position;return Array.from({length:p.count},(_,i)=>new THREE.Vector3().fromBufferAttribute(p,i).applyMatrix4(o.matrixWorld).toArray());}
function triangles(o){const vs=vertices(o),ix=o.geometry.index?.array??vs.map((_,i)=>i);return Array.from({length:ix.length/3},(_,i)=>[0,1,2].map(j=>new THREE.Vector3(...vs[ix[i*3+j]])));}
const cockpit=o=>o.name.startsWith('Cockpit_');
for(const model of ['a330-203','a330-342']){
 test(`${model}: six planar, mirrored panes; closed shared frame/skin boundary; no skin occlusion`,async()=>{
  const d=aircraftDefinition(model),asset=d.visual.assetVersions[2],s=await scene(asset.path),stem=asset.path.replace('.glb',''),meta=await json('public/'+stem+'-metadata.json');
  assert.equal(meta.assetVersion,2);assert.equal(meta.sha256,createHash('sha256').update(await read('public/'+asset.path)).digest('hex'));assert.equal(s.getObjectByName(asset.root).userData.assetRevision,2);
  const report={model,sha256:meta.sha256,panes:[],edgeCount:0,occlusionRays:0};
  const surfaces=[];s.traverse(o=>{if(o.isMesh&&(cockpit(o)||o.name==='A330_single_deck_pressure_shell')){o.material.side=THREE.DoubleSide;surfaces.push(o);}});
  for(const o of surfaces){
   for(const attribute of Object.values(o.geometry.attributes))assert(attribute.array.every(Number.isFinite),o.name+' finite attributes');
   const normals=o.geometry.attributes.normal;for(let i=0;i<normals.count;i++)near(Math.hypot(normals.getX(i),normals.getY(i),normals.getZ(i)),1,.001);
  }
  const edges=new Map();for(const o of surfaces)for(const tri of triangles(o)){
   for(const p of tri)assert(p.toArray().every(Number.isFinite));
   const area=new THREE.Vector3().subVectors(tri[1],tri[0]).cross(new THREE.Vector3().subVectors(tri[2],tri[0])).length()/2;assert(area>1e-10,o.name+' zero area');
   const ks=tri.map(v=>key(v.toArray()));for(let i=0;i<3;i++){const k=[ks[i],ks[(i+1)%3]].sort().join('/');edges.set(k,(edges.get(k)??0)+1);}
  }
  const bad=[...edges].filter(([,n])=>n!==2);assert.equal(bad.length,0,JSON.stringify(bad.slice(0,12)));report.edgeCount=edges.size;
  const panes=surfaces.filter(o=>o.name.startsWith('Cockpit_glass_'));assert.equal(panes.length,6);
  for(const name of ['windshield','sliding','fixed']){
   const right=s.getObjectByName('Cockpit_glass_R_'+name),left=s.getObjectByName('Cockpit_glass_L_'+name);assert(right&&left);
   const rv=vertices(right),lv=vertices(left),unique=[...new Map(rv.map(p=>[key(p),p])).values()];assert.equal(unique.length,name==='fixed'?5:4);
   for(const p of rv)assert(lv.some(q=>Math.hypot(p[0]+q[0],p[1]-q[1],p[2]-q[2])<3e-5),'mirror');
   const normal=new THREE.Vector3(...meta.cockpit.panes[name].normal),plane=new THREE.Plane().setFromNormalAndCoplanarPoint(normal,new THREE.Vector3(...unique[0]));
   unique.forEach(p=>near(plane.distanceToPoint(new THREE.Vector3(...p)),0));
   const rake=Math.asin(Math.abs(normal.y))*180/Math.PI;assert(name==='windshield'?rake>35&&rake<44:rake>15&&rake<30);
   near(meta.cockpit.panes[name].rakeFromVerticalDeg,rake);assert(meta.cockpit.panes[name].areaM2>.8&&meta.cockpit.panes[name].areaM2<2);
   const p=right.geometry.attributes.normal;for(let i=0;i<p.count;i++)assert(new THREE.Vector3().fromBufferAttribute(p,i).dot(normal)>.999,'outward normal');
   // Cover interiors and near edges from both front and oblique directions.
   for(const tri of triangles(right))for(let a=1;a<9;a++)for(let b=1;b<10-a;b++){
    const point=tri[0].clone().multiplyScalar(a/10).addScaledVector(tri[1],b/10).addScaledVector(tri[2],1-(a+b)/10);
    for(const direction of [normal,normal.clone().add(new THREE.Vector3(0,.2,-.1)).normalize()]){
     const ray=new THREE.Raycaster(point.clone().addScaledVector(direction,.2),direction.clone().negate(),0,.202),hits=ray.intersectObjects(surfaces,false);
     assert.equal(hits[0]?.object,right,`${name} hidden by ${hits[0]?.object.name}`);near(hits[0].distance,.2);report.occlusionRays++;
    }
   }
   report.panes.push({name,vertices:unique.length,areaM2:meta.cockpit.panes[name].areaM2,rakeDeg:rake});
  }
  // Distances between neighbouring outer frame boundaries stay positive.
  const panels=meta.cockpit.panes;for(const [a,b]of [['windshield','sliding'],['sliding','fixed']]){
   let minimum=Infinity;for(const p of panels[a].outer)for(let i=0;i<panels[b].outer.length;i++){const line=new THREE.Line3(new THREE.Vector3(...panels[b].outer[i]),new THREE.Vector3(...panels[b].outer[(i+1)%panels[b].outer.length]));minimum=Math.min(minimum,line.closestPointToPoint(new THREE.Vector3(...p),true,new THREE.Vector3()).distanceTo(new THREE.Vector3(...p)));}
   assert(minimum>.04&&minimum<.20,`post spacing ${minimum}`);report[a+'To'+b+'PostM']=minimum;
  }
  // Native and runtime-batched geometry must both retain the complete glazing.
  const v=createAircraftVisual({THREE,scene:s,appearance:{model}});const flight=createFlight(null,{levelId:model==='a330-203'?'history-af447':'daxing-takeoff',aircraft:{model}}),before=structuredClone(flight);v.update(flight,0);assert.deepEqual(flight,before);assert(v.stats().draws<90);report.runtime=v.stats();
  const batched=[];v.group.traverse(o=>{if(o.isMesh)batched.push(o);});
  for(const pane of Object.values(meta.cockpit.panes))for(const side of [-1,1]){
   const points=pane.glass.map(p=>new THREE.Vector3(side*p[0],p[1],p[2])),n=new THREE.Vector3(side*pane.normal[0],pane.normal[1],pane.normal[2]);
   for(let i=1;i<points.length-1;i++)for(const weights of [[.6,.2,.2],[.2,.6,.2],[.2,.2,.6]]){
    const point=points[0].clone().multiplyScalar(weights[0]).addScaledVector(points[i],weights[1]).addScaledVector(points[i+1],weights[2]);
    const hits=new THREE.Raycaster(point.clone().addScaledVector(n,.2),n.clone().negate(),0,.202).intersectObjects(batched,false);
    assert.equal(hits[0]?.object.material.name,'A330 glazing','runtime batch pane obstruction');near(hits[0].distance,.2);
   }
  }
  report.runtimeBatchOcclusion=true;v.dispose();
  if(process.env.A330_WRITE_REPORT==='1')await writeFile(new URL('../../public/'+stem+'-validation.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
 });
 test(`${model}: unrelated meshes, UV projections, dimensions, joints and v1 resources are preserved`,async()=>{
  const d=aircraftDefinition(model),old=await scene(d.visual.assetVersions[1].path),next=await scene(d.visual.assetVersions[2].path);
  const a=new THREE.Box3().setFromObject(old),b=new THREE.Box3().setFromObject(next);a.min.toArray().forEach((v,i)=>near(v,b.min.toArray()[i]));a.max.toArray().forEach((v,i)=>near(v,b.max.toArray()[i]));
  let compared=0;old.traverse(o=>{
   if(!o.isMesh||o.name.startsWith('Flight_deck_glass')||o.name==='A330_single_deck_pressure_shell')return;
   const n=next.getObjectByName(o.name);assert(n,o.name);assert.deepEqual(vertices(n),vertices(o),o.name);for(const attr of ['uv','normal'])assert.deepEqual(n.geometry.attributes[attr]?.array,o.geometry.attributes[attr]?.array,o.name+' '+attr);compared++;
  });assert(compared>100);
  const oldShell=old.getObjectByName('A330_single_deck_pressure_shell'),newShell=next.getObjectByName(oldShell.name),cut=JSON.parse(await read('public/'+d.visual.assetVersions[2].path.replace('.glb','-metadata.json'))).cockpit.shellCutZ;
  const outside=p=>{const st=d.authoring.fuselageStations;let cy=st[0][3];for(let i=0;i<st.length-1;i++)if(p[2]>=st[i][0]&&p[2]<=st[i+1][0]){const f=(p[2]-st[i][0])/(st[i+1][0]-st[i][0]);cy=st[i][3]+f*(st[i+1][3]-st[i][3]);break;}return p[2]<cut[0]-.001||p[2]>cut[1]+.001||p[1]<cy-.001;};
  const signatures=o=>triangles(o).filter(t=>t.every(v=>outside(v.toArray()))).map(t=>t.map(p=>key(p.toArray())).sort().join('/')).sort();assert.deepEqual(signatures(newShell),signatures(oldShell));
  const uvSignature=o=>{const ps=vertices(o),uv=o.geometry.attributes.uv;return [...new Set(ps.flatMap((p,i)=>outside(p)?[key(p)+'/'+key([uv.getX(i),uv.getY(i)])]:[]))].sort();};assert.deepEqual(uvSignature(newShell),uvSignature(oldShell));
 });
}
test('AF447 visual-only allowlist preserves original definition, faults, physics and old byte hashes',async()=>{
 const baseline=await json('ops/assets/aircraft/af447-definition-v1.json'),current=structuredClone(aircraftDefinition('a330-203'));
 assert.equal(current.defaultAppearance.assetVersion,2);assert.equal(current.visual.assetVersions[2].path,'assets/aircraft/skyline-a330-uv1-v2.glb');
 current.defaultAppearance.assetVersion=1;delete current.visual.assetVersions[2];assert.deepEqual(current,baseline);
 const hashes=await json('ops/assets/aircraft/af447-preserved.json');for(const [path,hash]of Object.entries(hashes))assert.equal(createHash('sha256').update(await read(path)).digest('hex'),hash,path);
});
test('new flights and retries use v2; explicit v1 checkpoint/replay appearances stay v1',()=>{
 for(const model of ['a330-203','a330-342'])for(const version of [1,2])for(const mode of ['guided','challenge']){
  const s=createFlight(null,{levelId:model==='a330-203'?'history-af447':'daxing-takeoff',aircraft:{model,assetVersion:version}});if(model==='a330-203')initializeAf447(s,{mode});
  assert.equal(resolveAircraft({model}).assetVersion,2);assert(aircraftResources(s.aircraft).model.endsWith(version===2?'-v2.glb':'-uv1.glb'));assert.equal(restoreCheckpoint(s).aircraft.assetVersion,version);
  const r=new FlightRecording();r.observe(s);advanceFlight(s,{stick:{pitch:-.1,roll:0}},.1);r.observe(s);assert.equal(r.sample(0,0).aircraft.assetVersion,version);assert.equal(r.sample(0,s.time).aircraft.model,model);
 }
});
