import * as THREE from 'three';
import {loadMappedCity}from './mapped-city-world.js';
import {vertexHeight}from '../terrain/heightfield.js';
// The city overlay uses the exact 500 m DEM grid and triangle orientation.
// The larger Himalayan terrain keeps its altitude/slope snow material.
export function createShuangliuCityTerrain(terrain,airport){
 const geometry=new THREE.PlaneGeometry(61000,61000,122,122);geometry.rotateX(-Math.PI/2);
 const p=geometry.attributes.position;for(let i=0;i<p.count;i++)p.setY(i,vertexHeight(p.getX(i),p.getZ(i),airport.id));geometry.computeVertexNormals();
 const material=new THREE.MeshStandardMaterial({roughness:1,polygonOffset:true,polygonOffsetFactor:0,polygonOffsetUnits:3});
 const overlay=new THREE.Mesh(geometry,material);overlay.name='Shuangliu-city-imagery-DEM';overlay.receiveShadow=true;terrain.parent.add(overlay);return overlay;
}
export async function loadShuangliuCity(options){
 const overlay=createShuangliuCityTerrain(options.terrain,options.airport);
 try{const city=await loadMappedCity({...options,terrain:overlay,buildingManifestPath:'assets/cities/shuangliu/buildings-v1.json',imageryManifestPath:'assets/cities/shuangliu/imagery-v1.json',trafficManifestPath:'assets/cities/shuangliu/traffic-v1.json',woodlandSourcePath:'assets/cities/shuangliu/woodlands-v1.json'});return{...city,dispose(){city.dispose();overlay.removeFromParent();overlay.geometry.dispose();overlay.material.dispose();}};}
 catch(error){overlay.removeFromParent();overlay.geometry.dispose();overlay.material.dispose();throw error;}
}
