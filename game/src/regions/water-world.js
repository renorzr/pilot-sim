import {surfaceTriangles} from '../terrain/surface-triangles.js';
import * as THREE from 'three';
import {isSeaLevelWater} from '../airports/water-surfaces.js';
// Both scene variants triangulate the very same bank/island faces. The only
// vertical transform is the scene's MSL datum; masks and contact use these faces.
export function buildRegionalWater({root,airport,material,name='sea-surface',surfaceOffset=0,source=airport,waterLevel=-airport.elevationM}){
 for(const f of source.data.osm.features.filter(isSeaLevelWater)){
  const ring=coords=>coords.map(q=>{const p=airport.project(...q);return new THREE.Vector2(p.x,-p.z);}),outer=ring(f.geometry),holes=(f.holes||[]).map(ring),triangles=THREE.ShapeUtils.triangulateShape(outer,holes),all=[...outer,...holes.flat()],vertices=[];
  for(const tri of triangles)for(const n of tri)vertices.push(all[n].x,waterLevel+surfaceOffset,-all[n].y);
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(surfaceTriangles(vertices).vertices,3));geometry.computeVertexNormals();const mesh=new THREE.Mesh(geometry,material);mesh.name=name;root.add(mesh);
 }
}

export function waterLighting(material,{scale,glow}){
 const color=material.color.clone(),emissive=material.emissive.clone();
 return night=>{
  material.color.copy(color).multiplyScalar(night?scale:1);
  if(night&&glow!=null)material.emissive.setHex(glow);
  else material.emissive.copy(emissive);
 };
}
