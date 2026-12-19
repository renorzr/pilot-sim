import {buildNewYorkBridge} from '../regions/new-york-bridge-world.js';
import {buildRegionalWater} from '../regions/water-world.js';
import * as THREE from 'three';
import {terrainConfig,vertexHeight} from '../terrain/heightfield.js';
import {eventRunwayStrips} from './event-world.js';
import {historicalObstacles} from './obstacles.js';
// This builder has no runway at the NYC frame origin and never draws JFK's
// terminals as LGA. River polygons are the same source as eventWaterAt().
export function buildHistoricalWorld({scene,airport,grass}){
 const root=new THREE.Group();root.name='NYC-2009-event';scene.add(root);
 const c=terrainConfig(airport.id),geo=new THREE.PlaneGeometry(c.width,c.depth,c.columns,c.rows);geo.rotateX(-Math.PI/2);
 const positions=geo.attributes.position;for(let i=0;i<positions.count;i++)positions.setY(i,vertexHeight(positions.getX(i),positions.getZ(i),airport.id));geo.computeVertexNormals();
 const terrain=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({map:grass,color:'#a5a89c',roughness:1}));terrain.name='shared-DEM-terrain';root.add(terrain);
 const water=new THREE.MeshStandardMaterial({color:'#526b77',roughness:.38,metalness:.16,side:THREE.DoubleSide});
 buildRegionalWater({root,airport,material:water,name:'source-Hudson-and-NYC-water'});
 const runwayMat=new THREE.MeshStandardMaterial({color:'#62686b',roughness:.93});
 for(const r of eventRunwayStrips){
  const m=new THREE.Mesh(new THREE.BoxGeometry(r.widthM,.2,r.length,1,1,Math.ceil(r.length/100)),runwayMat);m.rotation.y=-r.heading;m.position.set((r.a.x+r.b.x)/2,r.elevationM-.1,(r.a.z+r.b.z)/2);m.name=r.airport+'-runway-'+r.id;root.add(m);
  const stripeMat=new THREE.MeshBasicMaterial({color:'#d5d9d2'});for(let d=80;d<r.length-50;d+=80){const u=d/r.length,line=new THREE.Mesh(new THREE.PlaneGeometry(1.1,28),stripeMat);line.rotation.set(-Math.PI/2,0,r.heading);line.position.set(r.a.x+(r.b.x-r.a.x)*u,r.elevationM+.015,r.a.z+(r.b.z-r.a.z)*u);root.add(line);}
 }
 buildNewYorkBridge({scene:root,airport});
 const ship=new THREE.MeshStandardMaterial({color:'#d8dcdb',roughness:.8});
 for(const o of historicalObstacles.filter(o=>o.kind==='ship')){const mesh=new THREE.Mesh(new THREE.BoxGeometry(o.width,o.height,o.depth),ship);mesh.position.set(o.cx,o.baseY+o.height/2,o.cz);mesh.rotation.y=-o.angle;mesh.name=o.id;mesh.castShadow=mesh.receiveShadow=true;root.add(mesh);}
 return{terrain,runwayMat,papi:[]};
}
