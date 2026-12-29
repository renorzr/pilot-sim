// Original, opaque facade panels. The RGB lamp mask is sampled with the same
// mip level as the mullions so that a distant bank of windows keeps its mean
// luminance without switching meshes or leaving subpixel lights behind.
function panel(THREE,width,height,paint){
 const pixels=new Uint8Array(width*height*4);
 for(let y=0,i=0;y<height;y++)for(let x=0;x<width;x++){
  const [r,g,b]=paint(x,y);
  pixels[i++]=r;pixels[i++]=g;pixels[i++]=b;pixels[i++]=255;
 }
 const map=new THREE.DataTexture(pixels,width,height);
 map.colorSpace=THREE.SRGBColorSpace;
 map.wrapS=THREE.RepeatWrapping;
 map.generateMipmaps=true;
 map.minFilter=THREE.LinearMipmapLinearFilter;
 map.magFilter=THREE.LinearFilter;
 map.anisotropy=4;
 map.needsUpdate=true;
 return map;
}

export function concoursePanels(THREE){
 // 32 panes, in banks of two to four. Black in the mask represents
 // unoccupied lounges, floor edges, ceiling reveals and exterior framing.
 const zones=[1,1,1,0,0,2,2,2,2,0,3,3,0,0,0,1,1,2,2,0,0,0,3,3,3,3,0,1,1,1,0,0];
 function curtain(x,y,lamps){
  const pane=x>>5,u=x%32,zone=zones[pane];
  // Solid service piers interrupt the curtain wall at circulation cores.
  if(pane%16===13||pane%16===14){
   const v=u<2||y%32<2?99:177;
   return lamps?[0,0,0]:[v,v+7,v+12];
  }
  const post=u<2||x%128<4,rail=y<5||y>121||y===36||y===37||y===94||y===95;
  if(post||rail)return lamps?[0,0,0]:post&&u===1?[172,185,188]:[69,84,94];
  if(!lamps){
   const reflection=Math.round(y*.22)+8*(pane%3);
   return [26+reflection,59+reflection,76+reflection];
  }
  if(!zone||u<4||y<13||y>113)return [0,0,0];
  // Shadows behind the sill, irregular partitions and short ceiling fixtures.
  const light=y>=100&&y<105&&u>6&&u<28;
  const shade=y<21+(pane*7)%16||x%83<4||y>106;
  const k=light ? 1 : shade ? .17 : .43+.26*y/128;
  const colour=zone===1?[255,209,150]:zone===2?[199,231,255]:[255,240,203];
  return colour.map(c=>c*k);
 }
 const map=panel(THREE,1024,128,(x,y)=>curtain(x,y,false));
 const glazing={map,metalness:.3,roughness:.26,side:THREE.DoubleSide};
 const windows=new THREE.MeshStandardMaterial(glazing);
 const lounge=new THREE.MeshStandardMaterial({...glazing,emissiveMap:panel(THREE,1024,128,(x,y)=>curtain(x,y,true))});
 const cladding=new THREE.MeshStandardMaterial({
  side:THREE.DoubleSide,metalness:.2,roughness:.6,
  map:panel(THREE,128,64,(x,y)=>{
   const v=x%32===0||y%32===0?113:y>54?144:186+6*(x>>5);
   return [v,v+6,v+8];
  }),
 });
 return {windows,lounge,cladding};
}

// A shared, mipmapped sign atlas also works in headless scene builders.
const digits=[
 [14,17,19,21,25,17,14],[4,12,4,4,4,4,14],[14,17,1,2,4,8,31],
 [30,1,1,14,1,1,30],[2,6,10,18,31,2,2],[31,16,16,30,1,1,30],
 [14,16,16,30,17,17,14],[31,1,2,4,8,8,8],[14,17,17,14,17,17,14],
 [14,17,17,15,1,1,14],[14,17,17,31,17,17,17],[30,17,17,30,17,17,30],
];
export function gateBoards(THREE){
 const map=panel(THREE,192,20,(x,y)=>{
  const col=Math.floor(x%16/2)-1,row=8-Math.floor(y/2);
  const ink=col<5&&col>=0&&digits[x>>4][row]&(16>>col);
  return ink?[9,19,30]:[244,244,230];
 });
 const material=new THREE.MeshStandardMaterial({map,emissiveMap:map});
 function face(ref){
  const positions=[],uv=[],width=ref.length===1?1.85:1.25;
  for(const side of [1,-1])for(let i=0;i<ref.length;i++){
   const n=parseInt(ref[i],12);
   for(const [x,y] of [[0,0],[1,0],[0,1],[1,0],[1,1],[0,1]]){
    positions.push(side*(i+x-ref.length/2)*width,2*y,side*.09);
    uv.push((n+x)/12,y);
   }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geometry.computeVertexNormals();
  const sign=new THREE.Mesh(geometry,material);
  sign.name='JFK-gate-'+ref;
  return sign;
 }
 return {material,face};
}
