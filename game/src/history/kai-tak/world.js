import {rescueWorld} from '../ci605/rescue-world.js';
import {createPreceding} from '../ci605/preceding.js';
import * as T from 'three';
import {createCurtain} from './curtain.js';
import {airfield} from './airfield.js';

const shades=[0xd9c7ae,0xb3ada1,0xe8dfcf,0xd9bda9,0xcaba9e,0xc1cbbb,0xbebbb7,0xbfcfd1,0xd8d3bc];
const signs=['KOWLOON','JADE','GOLD STAR','PEARL','LUCKY','MING'];
function texture(width,height,paint){
 if(typeof document==='undefined')return null;
 const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
 paint(canvas.getContext('2d'));
 const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
 map.wrapS=map.wrapT=T.RepeatWrapping;
 return map;
}
function windows(){
 const map=texture(512,512,c=>{
  c.fillStyle='#eee9df';c.fillRect(0,0,512,512);
  for(let y=0;y<512;y+=32)for(let x=0;x<512;x+=48){
   c.fillStyle='#aaa699';c.fillRect(x,y+1,46,3);
   c.fillStyle=['#706f6a','#40545e','#546466','#363f45','#929898'][(x/48+y/16)%5];
   c.fillRect(x+4,y+6,36,20);
   c.fillStyle='#b7bab4';c.fillRect(x+21,y+6,2,20);
   c.fillStyle='#f1efe3';c.fillRect(x+5,y+24,38,3);
   if((x+y)%7<3){c.fillStyle='#737b7a';c.fillRect(x+27,y+22,12,9);c.fillStyle='#d4cec0';c.fillRect(x+27,y+22,11,7);}
  }
 });
 const mat=new T.MeshLambertMaterial({map});
 // Window bays stay the same size on towers of different heights.
 mat.onBeforeCompile=shader=>{
  shader.vertexShader=shader.vertexShader.replace('#include <uv_vertex>',`#include <uv_vertex>
   #ifdef USE_MAP
    vec3 span=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
    vMapUv=uv*vec2(abs(normal.x)>.5?span.z:span.x,span.y)/vec2(42.,51.);
    if(abs(normal.y)>.5)vMapUv=vec2(.001,.001);
   #endif`);
 };
 return mat;
}

function buildings(scene,airport){
 const {solids,board,center,heightAt}=airport.scenery;
 const cube=new T.BoxGeometry(),groups=new Map();
 const materials={facade:windows(),solid:new T.MeshLambertMaterial(),glass:new T.MeshStandardMaterial({roughness:.22,metalness:.48}),
  tree:new T.MeshLambertMaterial(),tank:new T.MeshLambertMaterial()};
 function box(x,y,z,w,h,d,color,angle=0,key='solid',id){
  const sector=key==='facade'?Math.floor(x/1750)+','+Math.floor(z/1750):'';
  const name=key+sector;
  if(!groups.has(name))groups.set(name,{key,parts:[]});
  groups.get(name).parts.push({x,y,z,w,h,d,color,angle,id});
 }
 function sign(label,fg,bg){
  if(!materials[label])materials[label]=new T.MeshBasicMaterial({toneMapped:false,map:texture(512,96,c=>{
   c.fillStyle=bg;c.fillRect(0,0,512,96);c.strokeStyle=fg;c.lineWidth=3;c.strokeRect(6,6,500,84);
   c.fillStyle=fg;c.textAlign='center';c.font='bold 64px sans-serif';c.fillText(label,256,72,480);
  })});
  return label;
 }
 for(const b of solids){
  const {id,cx:x,cz:z,style,shade,width:w,depth:d,topY:h,baseY:base,angle:a}=b;
  const flat=style==='flat'||style==='distant';
  let material='solid',color=0xc9c3ae;
  if(flat){material='facade';color=shades[shade];}
  if(style==='tree'){
   material='tree';color=h>9?0x3c6234:0x668343;
   box(x,2,z,.58,4,.58,0x594b35);
  }
  if(style==='tank'){material='tank';color=shade%2?0x955d45:0x777e78;}
  if(style==='mast')color=0x514f49;
  if(style==='ship')color=shade?0xe6dfca:0x873b23;
  if(style==='office'||id==='tower'){material='glass';color=0x416673;}
  if(style==='sign'){
   const k=shade%signs.length;
   material=sign(signs[k],k%2?'#fff5c2':'#ffdb76',['#a4141b','#096b66','#1d377a'][k%3]);
   color=0xffffff;
  }
  box(x,(h+base)/2,z,w,h-base,d,color,a,material,id);
  if(style==='flat'){
   box(x,h-.18,z,w+.4,.36,d+.4,0x8b887e,a);
   box(x,h+.08,z,w-.9,.18,d-.9,0x989890,a);
  }
  if(style==='tank'){
   for(const y of [base+.65,h-.48])box(x,y,z,4.09,.14,4.09,0x3f4140,a,'tank');
  }
  if(id.endsWith('-aerial'))for(const y of [h-.25,h-1])box(x,y,z,2,.12,.12,0x514f49,a);
  if(style==='office')for(let i=10;i<h;i+=14)box(x,i,z,w+.5,.8,d+.5,0xb2bfbd,a);
  if(id==='terminal'||id==='pier'||id==='atc'||id.startsWith('hangar')){
   for(let y=3;y<h-1;y+=5){
    box(x,y,z-d/2-.2,w,3,.5,0x284454,0,'glass');
    box(x,y+2,z-d/2-1,w,.5,2.4,0xf2e9d6);
   }
   for(let u=4;u<w;u+=10)box(x-w/2+u,h/2,z-d/2-1,1,h,1,0xece2cd);
   for(let u=6;u<w;u+=16)box(x-w/2+u,h+.3,z,3,.6,d,0xb5ad99);
  }
 }
 box(-429,17,623,149,6,1,0xffffff,0,sign('HONG KONG','#fff8e9','#263a4b'));
 for(let i=0;i<6;i++){
  const x=-205-69*i;
  box(x,6,601,5,4,25,0xc4c2b7);
  box(x,5,587,7,6,7,0x6c7772);
  box(x,2,595,1,4,1,0x494949);
 }
 for(const h of [35,42])box(-191,h,641,28,1,26,0xece7da);
 for(let x=-203;x<-176;x+=4)box(x,38.5,629,.42,7,.42,0xdcd8cb);
 box(-191,47,641,.42,10,.42,0xd44333);
 box(-191,50,641,8,.8,1,0xddd6c6);
 for(let i=0;i<12;i++)box(-191,42.7,641,27,.45,2,i%2?0xc03928:0xffffff,i*Math.PI/12);

 // Paint directly on the physical hill triangles, following the southern
 // and western slopes. Sheet coordinates address the centre of each cell.
 const {columns,rows,square}=airport.data.checker;
 const south=Math.atan2(board.z-center.z,board.x-center.x);
 const radius=Math.hypot(board.x-center.x,board.z-center.z);
 const positions=[],colors=[],indices=[];
 for(const angle of [south,south+Math.PI/2]){
  for(let i=0;i<columns;i++)for(let j=0;j<rows;j++){
   const n=positions.length/3,tint=new T.Color((i+j)%2?0xffffff:0xe10b10);
   for(const [u,v] of [[i,j],[i+1,j],[i+1,j+1],[i,j+1]]){
    const a=angle+(u-columns/2)*square/radius,r=radius+(v-rows/2)*square*.84;
    const x=center.x+Math.cos(a)*r,z=center.z+Math.sin(a)*r;
    positions.push(x,heightAt(x,z)+.32,z);
    colors.push(...tint.toArray());
   }
   indices.push(n,n+1,n+2,n,n+2,n+3);
  }
 }
 const pattern=new T.BufferGeometry();
 pattern.setAttribute('position',new T.Float32BufferAttribute(positions,3));
 pattern.setAttribute('color',new T.Float32BufferAttribute(colors,3));
 pattern.setIndex(indices);
 const checker=new T.Mesh(pattern,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,toneMapped:false}));
 checker.name='checkerboard';scene.add(checker);
 const matrix=new T.Matrix4(),color=new T.Color(),tank=new T.CylinderGeometry(.5,.5,1,10);
 const crown=new T.IcosahedronGeometry(.5,1);
 for(const [name,{key,parts}] of groups){
  const mesh=new T.InstancedMesh(key==='tank'?tank:key==='tree'?crown:cube,materials[key],parts.length);
  mesh.name=name;mesh.receiveShadow=true;mesh.castShadow=true;
  mesh.userData.ids=parts.map(({x,y,z,w,h,d,color:c,angle,id},i)=>{
   matrix.makeRotationY(-angle).scale(new T.Vector3(w,h,d)).setPosition(x,y,z);
   mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,color.set(c));return id;
  });
  scene.add(mesh);
 }
}

function lights(scene,{scenery,data,runway}){
 const lamps=[],lead=[],beacons=[],papi=[],taxiLights=[];
 const white=0xfff8e4;
 function lamp(x,y,z,c=white){lamps.push([x,y,z,c]);}
 for(const p of scenery.lights){
  const {x,y,z,d,yaw,bar}=p;
  beacons.push([x,y,z]);
  for(let i=bar?-8:-1;i<=(bar?8:1);i++){
   const u=i*(bar?2.8:1.4);
   lead.push([x+u*Math.cos(yaw),y,z+u*Math.sin(yaw),d===data.approach.bars.at(-1)&&Math.abs(i)===8?0xff841a:white]);
  }
 }
 for(let s=0;s<runway.length;s+=30){
  lamp(0,.12,-s,s>runway.length-300?0xff3422:white);
  if(s%60===0)for(const side of [-1,1])lamp(side*31,.26,-s);
 }
 for(let x=-30;x<=30;x+=3){lamp(x,.32,0,0x20ff80);lamp(x,.32,-runway.length,0xff2719);}
 for(const t of scenery.taxi)for(let i=0;i<t.length;i+=28){
  const x=t.x+i*t.dx;
  if(Math.abs(x)>32)taxiLights.push([x,.15,t.z+i*t.dz,0x29b783]);
 }
 function points(name,items,size){
  const g=new T.BufferGeometry(),positions=[],colors=[];
  for(const [x,y,z,c] of items){positions.push(x,y,z);colors.push(...new T.Color(c).toArray());}
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  const mesh=new T.Points(g,new T.PointsMaterial({size,vertexColors:true,toneMapped:false,sizeAttenuation:false}));
  mesh.name=name;scene.add(mesh);return mesh;
 }
 points('curved lead-in lights',lead,3.3);
 points('airfield lamps',lamps,1.65);
 points('taxiway centreline',taxiLights,1);
 const strobes=points('lead-in sequencer',beacons,6);
 for(let i=0;i<4;i++){
  const mat=new T.MeshBasicMaterial({toneMapped:false});
  for(const side of [-1,1]){
   const unit=new T.Mesh(new T.BoxGeometry(2,.85,1.1),mat);
   unit.position.set(side*(44+i*6),.8,-data.approach.papi);unit.name='PAPI';
   unit.userData.eventAnimated=true;scene.add(unit);
   if(side===1)papi.push(unit);
  }
 }
 let lastVisible;
 return {papi,updateEvent(s,camera,renderer,visible){
  // Static airport shadows can be reused for ground observation points.
  if(renderer){
   renderer.shadowMap.autoUpdate=visible;
   if(lastVisible!==visible)renderer.shadowMap.needsUpdate=true;
   lastVisible=visible;
  }
  strobes.geometry.setDrawRange(beacons.length-1-Math.floor(s.time*36)%beacons.length,1);
 }};
}
export function buildWorld({scene,airport,asphalt}){
 const ground=airfield(scene,airport,asphalt);
 buildings(scene,airport);
 const lamps=lights(scene,airport),curtain=createCurtain(scene),traffic=createPreceding(scene),rescue=rescueWorld(scene,airport);
 return {...ground,...lamps,updateEvent(s,camera,renderer,visible,sample,time){
  traffic(time);rescue(s);curtain(s);lamps.updateEvent(s,camera,renderer,visible);
 }};
}
