import {airportOf,sourcePoint,terrainSource} from '../airports/registry.js';
import {defaultMountainPatch as defaultPatch} from '../airports/scenery-config.js';

// Defaults preserve the standalone geometry API. Runtime callers pass the source patch.
export const mountainPatch=Object.freeze({...defaultPatch,heights:undefined});
export function inMountainPatch(x,z,value){
 const airport=airportOf(value),source=terrainSource(airport),p=sourcePoint(airport,source,x,z);
 return patchContains(p.x,p.z,source.scenery?.mountainPatch);
}
export function patchContains(x,z,patch){
 if(!patch)return false;
 // Projection round trips can move an edge point by a few nanometres.
 const [left,top,right,bottom]=patch.bounds;
 return x>=left-1e-6&&x<=right+1e-6&&z>=top-1e-6&&z<=bottom+1e-6;
}
export function mountainSurfaceHeight(x,z,patch=defaultPatch){
 const [left,top]=patch.bounds,n=patch.columns;
 const gx=Math.max(0,Math.min(n-1.000001,(x-left)/patch.stepM)),gz=Math.max(0,Math.min(patch.rows-1.000001,(z-top)/patch.stepM));
 const i=Math.floor(gx),j=Math.floor(gz),u=gx-i,v=gz-j,k=j*n+i;
 const a=patch.heights[k],b=patch.heights[k+n],c=patch.heights[k+n+1],d=patch.heights[k+1];
 return u+v<=1?a+(d-a)*u+(b-a)*v:c+(b-c)*(1-u)+(d-c)*(1-v);
}
export function createMountainPatchGeometry(THREE,patch=defaultPatch){
 const [left,top,right,bottom]=patch.bounds,g=new THREE.PlaneGeometry(right-left,bottom-top,patch.columns-1,patch.rows-1);g.rotateX(-Math.PI/2);g.translate((left+right)/2,0,(top+bottom)/2);
 const p=g.attributes.position;for(let i=0;i<p.count;i++)p.setY(i,mountainSurfaceHeight(p.getX(i),p.getZ(i),patch));g.computeVertexNormals();return g;
}
export function cutMountainPatchHole(geometry,patch=defaultPatch){
 const p=geometry.attributes.position,indices=geometry.index.array,keep=[];
 for(let i=0;i<indices.length;i+=3){const a=indices[i],b=indices[i+1],c=indices[i+2],x=(p.getX(a)+p.getX(b)+p.getX(c))/3,z=(p.getZ(a)+p.getZ(b)+p.getZ(c))/3;if(!patchContains(x,z,patch))keep.push(a,b,c);}
 geometry.setIndex(keep);return geometry;
}
