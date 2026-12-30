import * as T from 'three';
import {rainCell,echo} from './weather.js';

// Translucent vertical slices through the same ellipse sampled by WXR.
// Depth-test against Kowloon so the leading edge passes behind rooftops.
export function createCurtain(scene){
 const group=new T.Group();
 group.name='Victoria Harbour showers';
 group.userData.eventAnimated=true;
 const geometry=new T.PlaneGeometry(2.7,980);
 for(let row=-5;row<=5;row++){
  const z=row*.23,width=256,height=32,pixels=new Uint8Array(width*height*4);
  for(let i=0;i<width;i++){
   const x=2.7*(i/width-.5),v=echo({x:0,z:0,rx:1,rz:1,peak:1},x,z);
   for(let j=0;j<height;j++){
    const n=(j*width+i)*4;
    pixels.set([255,255,255,Math.round(85*v*Math.min(1,j/5,(height-1-j)/6)*(.8+.2*Math.sin(i*13+row)))],n);
   }
  }
  const map=new T.DataTexture(pixels,width,height);
  map.magFilter=map.minFilter=T.LinearFilter;map.needsUpdate=true;
  const sheet=new T.Mesh(geometry,new T.MeshBasicMaterial({map,color:0x526275,transparent:true,side:T.DoubleSide,depthWrite:false}));
  sheet.position.set(0,440,z);group.add(sheet);
 }
 scene.add(group);
 return s=>{
  group.visible=!!s.weather?.storm;
  if(!group.visible)return;
  const cell=rainCell(s.weather.storm,s.time);
  group.position.set(cell.x,0,cell.z);group.scale.set(cell.rx,1,cell.rz);
  for(const sheet of group.children)sheet.material.opacity=cell.peak;
 };
}
