import {lamps,staticLightRange} from './city-night-lighting.js';

// Use the existing glass surface so reflections stay intact and a second
// coplanar pane cannot fight the depth buffer. Mipmaps average the mullions
// and unoccupied bays as the windows approach pixel size.
function lightMap(THREE,bays){
 const width=256,height=32,pixels=new Uint8Array(width*height*4);
 const levels=[.86,.69,0,.48,.81,0,.58,.77];
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const u=(x+.5)/width,v=(y+.5)/height,bay=u*bays,i=Math.floor(bay);
  const dx=Math.abs(bay-i-.5),dy=Math.abs(v-.5);
  const pane=dx<.45&&dy<.38?levels[i%levels.length]*(1-.7*dx-.8*dy):0;
  // Narrow, upward washes on the shaft. Both ends fall back into shadow.
  const wash=Math.sin(v*Math.PI)**2*(.2+.8*Math.cos(u*4*Math.PI)**8);
  const value=255*(bays?pane:wash),k=(y*width+x)*4;
  pixels[k]=value;
  pixels[k+1]=value*(bays&&i%3===0?.83:1);
  pixels[k+2]=value*(bays&&i%3===0?.66:1);
  pixels[k+3]=255;
 }
 const texture=new THREE.DataTexture(pixels,width,height);
 texture.generateMipmaps=true;
 texture.minFilter=THREE.LinearMipmapLinearFilter;
 texture.magFilter=THREE.LinearFilter;
 texture.needsUpdate=true;
 return texture;
}

function surface(THREE,mesh,bays){
 const material=mesh.material=mesh.material.clone();
 material.name=bays?'ATC-glazing':'ATC-uplight';
 material.emissive.setHex(0);
 material.emissiveMap=lightMap(THREE,bays);
 material.emissiveMap.wrapS=THREE.RepeatWrapping;
 // Retain UVs through static batching. Never illuminate horizontal caps.
 material.defines.USE_UV='';
 material.onBeforeCompile=shader=>{
  shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',`
   #include <emissivemap_fragment>
   totalEmissiveRadiance*=1.-smoothstep(.65,.9,abs(transformDirectionByInverseViewMatrix(normal,viewMatrix).y));
  `);
 };
 return material;
}

function marker(parent,position,cab,rim){
 // On a broad flat roof the parapet hides a central light at taxi height.
 // Use the actual outer vertices, in the same local frame as the cab.
 const positions=rim?rim.flatMap(p=>[p.x-position.x,0,p.z-position.z]):[0,0,0];
 const colours=Array.from({length:positions.length/3},()=>cab?[1,.84,.63]:[1,.025,.008]).flat();
 const point=lamps(parent,positions,colours,cab?6:3,cab?5:6,cab?.72:1);
 point.name=cab?'ATC-distant-windows':'ATC-obstruction';
 point.position.copy(position);
 point.visible=false;
 const {material}=point,compile=material.onBeforeCompile;
 material.customProgramCacheKey=()=>point.name;
 material.onBeforeCompile=shader=>{
  compile(shader);
  // Move the distant aggregate to the near face along the view ray, without
  // changing its screen position. Keep depth testing against other buildings.
  if(cab)shader.vertexShader=shader.vertexShader.replace('#include <project_vertex>',`
   #include <project_vertex>
   mvPosition.xyz-=normalize(mvPosition.xyz)*min(24.,length(mvPosition.xyz)*.02);
   gl_Position=projectionMatrix*mvPosition;
  `);
  staticLightRange(shader,[10500,16500],cab?[900,2400]:null);
 };
 return point;
}

export function towerLighting(THREE){
 const towers=[];
 function add(owner,sourceId,stem,cabs,top,rim){
  const panes=cabs.map(mesh=>surface(THREE,mesh,mesh.geometry.type==='CylinderGeometry'?24:8));
  const shaft=surface(THREE,stem,0);
  const main=cabs[0],windows=marker(main.parent,main.position,true);
  const beacon=marker(main.parent,main.position.clone().setY(top+.45),false,rim);
  windows.userData={owner,sourceId};
  beacon.userData={owner,sourceId};
  const tower={shaft,panes,windows,beacon};
  towers.push(tower);
  return tower;
 }
 function setNight(night){
  for(const {shaft,panes,windows,beacon} of towers){
   for(const material of panes)material.emissive.setHex(night?0xffe5bd:0);
   shaft.emissive.setHex(night?0x60738a:0);
   windows.visible=beacon.visible=night;
  }
 }
 return {add,setNight,get count(){return towers.length;}};
}

// Extrude an existing obstacle outline without moving its sides. Local UV
// intervals per wall keep window spacing independent of world coordinates.
export function towerTier(THREE,group,points,cx,cz,lo,hi,material){
 const shape=new THREE.Shape(points.map(p=>new THREE.Vector2(p.x-cx,cz-p.z)));
 const geometry=new THREE.ExtrudeGeometry(shape,{depth:hi-lo,bevelEnabled:false,UVGenerator:{
  generateTopUV:()=>[0,1,2].map(()=>new THREE.Vector2()),
  generateSideWallUV:(_,vertices,a,b)=>{
   const length=Math.hypot(vertices[a*3]-vertices[b*3],vertices[a*3+1]-vertices[b*3+1]);
   const u=Math.max(1,Math.round(length/3))/8;
   return [[0,0],[u,0],[u,1],[0,1]].map(([x,y])=>new THREE.Vector2(x,y));
  }
 }});
 geometry.rotateX(-Math.PI/2);
 geometry.translate(0,(lo-hi)/2,0);
 const mesh=new THREE.Mesh(geometry,material);
 mesh.position.set(cx,(lo+hi)/2,cz);
 mesh.castShadow=mesh.receiveShadow=true;
 group.add(mesh);
 return mesh;
}
