import * as THREE from 'three';
import {terrainHeight} from './heightfield.js';

// Compact height lookup for sunlight occlusion, sampled from the exact shared
// physical surface. RG packs quarter-metres; linear filtering preserves height.
export function createMountainHeightTexture(){
 const width=1281,height=1041,data=new Uint8Array(width*height*4);
 for(let j=0;j<height;j++)for(let i=0;i<width;i++){
  const y=terrainHeight(-160000+i*250,-130000+j*250,'shuangliu'),encoded=Math.max(0,Math.min(65535,Math.round((y+2000)*4))),k=(j*width+i)*4;
  data[k]=encoded>>8;data[k+1]=encoded&255;data[k+3]=255;
 }
 const texture=new THREE.DataTexture(data,width,height,THREE.RGBAFormat);texture.minFilter=texture.magFilter=THREE.LinearFilter;texture.generateMipmaps=false;texture.needsUpdate=true;return texture;
}
