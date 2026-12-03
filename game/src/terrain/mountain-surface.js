import patch from '../airports/data/shuangliu-mountains-v1.json' with {type:'json'};

// One fixed, source-derived detail patch for rendering, contact and GPWS.
// Its edge heights are stitched to the existing 500 m surface offline.
export const mountainPatch=Object.freeze({...patch,heights:undefined});
export function inMountainPatch(x,z,airport){return airport==='shuangliu'&&x>=patch.bounds[0]&&x<=patch.bounds[2]&&z>=patch.bounds[1]&&z<=patch.bounds[3];}
export function mountainSurfaceHeight(x,z){
 const [left,top]=patch.bounds,n=patch.columns;
 const gx=Math.max(0,Math.min(n-1.000001,(x-left)/patch.stepM)),gz=Math.max(0,Math.min(patch.rows-1.000001,(z-top)/patch.stepM));
 const i=Math.floor(gx),j=Math.floor(gz),u=gx-i,v=gz-j,k=j*n+i;
 const a=patch.heights[k],b=patch.heights[k+n],c=patch.heights[k+n+1],d=patch.heights[k+1];
 return u+v<=1?a+(d-a)*u+(b-a)*v:c+(b-c)*(1-u)+(d-c)*(1-v);
}
export function createMountainPatchGeometry(THREE){
 const [left,top,right,bottom]=patch.bounds,g=new THREE.PlaneGeometry(right-left,bottom-top,patch.columns-1,patch.rows-1);g.rotateX(-Math.PI/2);g.translate((left+right)/2,0,(top+bottom)/2);
 const p=g.attributes.position;for(let i=0;i<p.count;i++)p.setY(i,mountainSurfaceHeight(p.getX(i),p.getZ(i)));g.computeVertexNormals();return g;
}
export function cutMountainPatchHole(geometry){
 const p=geometry.attributes.position,indices=geometry.index.array,keep=[];
 for(let i=0;i<indices.length;i+=3){const a=indices[i],b=indices[i+1],c=indices[i+2],x=(p.getX(a)+p.getX(b)+p.getX(c))/3,z=(p.getZ(a)+p.getZ(b)+p.getZ(c))/3;if(!inMountainPatch(x,z,'shuangliu'))keep.push(a,b,c);}
 geometry.setIndex(keep);return geometry;
}
