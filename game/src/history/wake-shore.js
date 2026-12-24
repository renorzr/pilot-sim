import * as THREE from 'three';

// A toroidal metre grid covers the eight-second trail. Populate only tiles
// touched by visible quads. Sampling in chart space clips both long foam
// patches and camera-facing mist without dropping whole near-shore cells.
const SIZE=1024,TILE=16;
export function wakeShore(waterAt){
 const pixels=new Uint8Array(SIZE*SIZE),tiles=new Map();
 const texture=new THREE.DataTexture(pixels,SIZE,SIZE,THREE.RedFormat);
 texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
 texture.minFilter=texture.magFilter=THREE.LinearFilter;
 let dirty=false,coast=false;
 function cover(x,z,radius){
  const r=radius+1;
  for(let a=Math.floor((x-r)/TILE)*TILE;a<=x+r;a+=TILE){
   for(let b=Math.floor((z-r)/TILE)*TILE;b<=z+r;b+=TILE){
    const index=(a&(SIZE-1))+(b&(SIZE-1))*SIZE;
    const old=tiles.get(index);
    if(old?.a===a&&old.b===b){coast||=old.hasLand;continue;}
    const tile={a,b,hasLand:false};
    tiles.set(index,tile);
    for(let j=0;j<TILE;j++)for(let i=0;i<TILE;i++){
     const wet=waterAt(a+i+.5,b+j+.5);
     pixels[index+j*SIZE+i]=wet?255:0;
     if(!wet)tile.hasLand=true;
    }
    coast||=tile.hasLand;
    dirty=true;
   }
  }
 }
 return {texture,cover,tiles,flush(){
   // In open water no fragment needs clipping. Avoid uploading a megabyte
   // for every new strip of river. Keep changes pending until shore appears.
   const clip=coast;
   coast=false;
   if(clip&&dirty){texture.needsUpdate=true;dirty=false;}
   return clip;
  },
  dispose(){tiles.clear();texture.dispose();}};
}
