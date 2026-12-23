import * as T from 'three';
import {taxiSurfaceGeometry} from '../../airports/taxi-surface-geometry.js';
import {runwayTaxiMarkings,runwayPaintPaths} from '../../airports/runway-taxi-markings.js';
import {runwayStripes,runwayEdgeLights,runwayEndLights} from '../../airports/runway-furniture.js';
import {GROUND_LAYERS as G,surfaceDepth} from '../../airports/ground-layers.js';
import {recordedDepartures} from '../../missions/ground.js';

const paths=lines=>lines.map(([x,s,u,v,width])=>({points:[{x,z:-s},{x:u,z:-v}],width}));
export function airfield(scene,airport,asphalt){
 const {data,scenery:{heightAt,departurePavement},runway:{length,width}}=airport;
 const edge=width/2;
 const strip=[{x:-edge,z:0},{x:-edge,z:-length},{x:edge,z:-length},{x:edge,z:0}];
 function surface(name,ways,color,rank,offset,reservations=[],map=null){
  const positions=taxiSurfaceGeometry(ways,reservations,p=>({u:p.x/50,v:p.z/50}),heightAt,offset);
  const geometry=new T.BufferGeometry(),uv=[];
  for(let i=0;i<positions.length;i+=3)uv.push(positions[i]/80,positions[i+2]/3000);
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geometry.computeVertexNormals();
  const mesh=new T.Mesh(geometry,new T.MeshStandardMaterial({color,map,roughness:.94,...surfaceDepth(rank)}));
  if(map){
   // Keep aggregate detail from the common asphalt map on pale concrete.
   const depth=mesh.material.onBeforeCompile;
   mesh.material.onBeforeCompile=shader=>{
    depth(shader);
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',
     'diffuseColor.rgb*=.53+.85*texture2D(map,vMapUv).rgb;');
   };
   mesh.material.customProgramCacheKey=()=>'uubw-concrete-'+rank;
  }
  mesh.name=name;mesh.receiveShadow=true;mesh.renderOrder=rank;scene.add(mesh);
  return mesh.material;
 }
 const [bridgeX,start,end]=data.bridge;
 const roads=data.roads.flatMap(([x,s,u,v,w])=>{
  if(x===bridgeX&&u===x&&s===start)return [[x,s,u,s-100,w],[u,s-100,u,v,w]];
  // Preserve the near ramp toe at the change of grade as well.
  if(x===bridgeX&&u===x&&s>end+100&&v<end+100)
   return [[x,s,u,end+100,w],[u,end+100,u,v,w]];
  return [[x,s,u,v,w]];
 });
 const {station,span:[from,to],width:roadWidth}=data.embankment;
 roads.push([from,station,to,station,roadWidth]);
 surface('local roads',paths(roads),0x857e71,2,G.road);
 const roadPaint=[];
 for(let x=from+3;x<to-4;x+=12)roadPaint.push([x,station,x+4,station,.17]);
 for(const d of [-3.85,3.85])roadPaint.push([from,station+d,to,station+d,.13]);
 surface('road markings',paths(roadPaint),0xdddacb,5,G.paint);
 surface('taxiways and roads',paths(data.pavements),0x8e8e86,3,G.taxi,[strip],asphalt);
 const pavement=surface('12/30',paths([[0,0,0,length,width]]),0xc3c3bd,5,0,[],asphalt);
 const yellow=[],white=[],joint=[],wear=[];
 function stripe(s,x,w,l){
  white.push([x,s-l/2,x,s+l/2,w]);
 }
 runwayStripes(width,length,stripe);
 for(let s=10;s<length;s+=10)joint.push([-edge,s,edge,s,.043]);
 for(let x=-30;x<=30;x+=5)joint.push([x,0,x,length,.04]);
 for(const sign of [-1,1]){
  const at=s=>sign>0?s:length-s;
  stripe(at(2),0,width,2);
  for(const side of [-1,1]){
   for(let i=0;i<8;i++)stripe(at(24),side*(3+i*4),1.9,30);
   stripe(at(400),side*14,6,50);
   for(const s of [150,300,600,750,900])for(let i=0;i<(s<390?3:s<750?2:1);i++)
    stripe(at(s),side*(11+i*3),1.8,23);
   for(let j=0;j<9;j++)wear.push([side*(4+j*.24),at(240+j*18),side*(4+j*.24),at(1200-j*47),.12]);
  }
  for(const [x,digit] of [[-6,sign>0?1:3],[6,sign>0?2:0]]){
   const segments=[[0,0,8,3],[0,14,8,3],[0,28,8,3],[-3,7,2,14],[3,7,2,14],[-3,21,2,14],[3,21,2,14]];
   for(const i of ['023456','46','01236','01246'][digit]){
    const [a,b,w,d]=segments[i];stripe(at(62+b),sign*(x+a),w,d);
   }
  }
 }
 const route=recordedDepartures[airport.id];
 const departure=route?.runwayId===airport.runway.id?route:null;
 const exits=data.exits.filter(s=>-s!==departure?.hold.z)
  .map(s=>({points:[{x:0,z:-s},{x:230,z:-s}]}));
 const leads=runwayPaintPaths(runwayTaxiMarkings(airport,departure,{exits}),[]);
 // Both kinds start at the shoulder cut. Extend each stroke from the
 // apron so the straight and the turn share the exact clipped vertex.
 for(const {points} of leads)points.unshift({x:230,z:points[0].z});
 for(const s of data.exits){
  for(const x of [88,89])yellow.push([x,s-13,x,s+13,.38]);
 }
 yellow.push([230,220,230,3330,.35],[230,210,690,210,.35],[270,-140,270,360,.35]);
 // Stand 3 lead and apron connection to the runway 12 holding point.
 if(departurePavement)yellow.push([300,257,300,285,.35],[295,257,305,257,.48],[230,220,270,220,.35]);
 for(const x of [215,245]){
  let start=246;
  for(const s of data.exits.slice(1,-1)){
   yellow.push([x,start,x,s-22,.2]);
   start=s+22;
  }
 }
 for(let s=-122;s<380;s+=58){
  if(Math.abs(s-210)<45)continue;
  yellow.push([270,s,351,s,.38],[351,s-5,351,s+5,.55]);
  white.push([285,s+25,374,s+25,.6]);
 }
 surface('slab joints',paths(joint),0x656362,6,.006);
 surface('rubber',paths(wear),0x66635c,7,.008);
 surface('runway paint',paths(white),0xf6f3e5,10,G.paint);
 surface('apron guidance',paths(yellow).concat(leads),0xffc743,11,G.paint);
 const lights=[];
 const lamp=(x,z,c,y=.28)=>lights.push([x,heightAt(x,z)+y,z,c]);
 runwayEdgeLights(width,length,(s,x)=>{
  if(x<0||!data.exits.some(t=>Math.abs(s-t)<18))lamp(x,-s,0xffefcb);
 });
 runwayEndLights(airport.runway,(x,z,start)=>lamp(x,z,start?0x75ffb1:0xff5940));
 for(let s=15;s<length;s+=15)lamp(0,-s,0xffefcb,.055);
 for(let s=300;s<3300;s+=60)for(const x of [212,248])
  if(!data.exits.some(t=>Math.abs(s-t)<22))lamp(x,-s,0x498eff);
 const lamps=new T.InstancedMesh(new T.SphereGeometry(1,6,4),new T.MeshBasicMaterial({toneMapped:false}),lights.length);
 lamps.name='airfield lights';
 lights.forEach(([x,y,z,c],i)=>{
  lamps.setMatrixAt(i,new T.Matrix4().makeScale(.28,x===0?.06:.26,.28).setPosition(x,y,z));
  lamps.setColorAt(i,new T.Color(c));
 });
 scene.add(lamps);
 return pavement;
}
