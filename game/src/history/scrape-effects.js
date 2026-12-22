import * as T from 'three';
import {bodyPoint} from '../sim/body-transform.js';

// Reconstruct all particles from the current sample. No accumulated render
// state to rewind on a seek, camera change or retry.
export function createScrapeEffects(scene){
 const pool=[],root=new T.Group();
 root.name='ground scrape';
 scene.add(root);
 const pixels=new Uint8Array(32*32*4);
 for(let i=0;i<1024;i++){
  const r=Math.hypot(i%32-15.5,(i>>5)-15.5)/16;
  pixels.set([255,255,255,255*Math.max(0,1-r*r)**2],4*i);
 }
 const map=new T.DataTexture(pixels,32,32);
 map.magFilter=T.LinearFilter;
 map.needsUpdate=true;
 let used;
 function puff(p,x,y,z,w,h,color,opacity,glow){
  if(!pool[used]){
   const sprite=new T.Sprite(new T.SpriteMaterial({map,transparent:true,depthWrite:false}));
   sprite.userData.eventAnimated=true;
   root.add(sprite);
   pool.push(sprite);
  }
  const sprite=pool[used++];
  sprite.visible=true;
  sprite.position.set(p.x+x,p.y+y,p.z+z);
  sprite.scale.set(w,h,1);
  sprite.material.color.setHex(color);
  sprite.material.opacity=opacity;
  sprite.material.blending=glow?T.AdditiveBlending:T.NormalBlending;
 }
 return s=>{
  const heat=s.offField?.heat;
  root.visible=!!heat;
  if(!heat)return;
  used=0;
  const dx=heat.wind.x-s.velocity.x,dz=heat.wind.z-s.velocity.z;
  for(const z of Object.values(heat.zones)){
   const p=bodyPoint(s,z.anchor),time=heat.time+z.anchor.x;
   if(z.slip>6){
    const q=bodyPoint(s,z.contact);
    for(let i=0;i<Math.min(18,z.slip*.32)*Math.sqrt(z.load);i++){
     const a=(Math.abs(time)*5+i*.618)%1;
     puff(q,dx*a*.13+Math.sin(i*7)*a,.08+2*a*(1-a),dz*a*.13+Math.cos(i)*a,.18,.12,0xffab36,1-a,true);
    }
   }
   const smoke=Math.max(z.fire,Math.min(.45,(z.temperature-.62)*.8));
   if(smoke>0)for(let i=0;i<15;i++){
    const a=(Math.abs(time)*.23+i/15)%1,r=1+a*6;
    puff(p,dx*a*1.2+Math.sin(i*5)*a,.3+a*(9+11*smoke),dz*a*1.2+Math.cos(i)*a,r,r,
     z.fire?0x302d2b:0x948e83,(1-a)*Math.sqrt(smoke)*.8,false);
   }
   if(z.fire)for(let i=0;i<14;i++){
    const a=(Math.abs(time)*1.9+i*.618)%1,r=Math.sqrt(1-a)*(1.2+z.fire*2.5);
    puff(p,dx*a*.1+Math.sin(i)*.55,.3+a*(4+4*z.fire),dz*a*.1+Math.cos(i)*.55,
     r,r*1.65,a<.25?0xffcc42:0xff4908,1-a*a,i%3!==0);
   }
  }
  for(let i=used;i<pool.length;i++)pool[i].visible=false;
 };
}
