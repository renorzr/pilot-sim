import {birdAt,birdCount} from './encounter.js';
import * as T from 'three';

// A one-metre mask clips both the long crop rows and the canopy. Replace
// crushed areas with horizontal stalks rather than moving entire row quads.
export function cropTrail(scene,meshes,field,heightAt){
 const [left,right,start,end]=field.bounds,w=right-left,h=end-start;
 const pixels=new Uint8Array(w*h),mask=new T.DataTexture(pixels,w,h,T.RedFormat);
 mask.needsUpdate=true;
 for(const mesh of meshes){
  mesh.material.onBeforeCompile=shader=>{
   shader.uniforms.trail={value:mask};
   shader.vertexShader='varying vec2 cropUV;\n'+shader.vertexShader.replace('#include <begin_vertex>',
    `#include <begin_vertex>
     cropUV=(vec2(position.x,-position.z)-vec2(${left}.0,${start}.0))/vec2(${w}.0,${h}.0);`);
   shader.fragmentShader='varying vec2 cropUV; uniform sampler2D trail;\n'+shader.fragmentShader.replace('#include <alphatest_fragment>',
    '#include <alphatest_fragment>\nif(texture2D(trail,cropUV).r>.5) discard;');
  };
 }
 meshes[0].material.addEventListener('dispose',()=>mask.dispose());
 const stalks=new T.InstancedMesh(new T.BoxGeometry(.45,.14,2.9),new T.MeshStandardMaterial({color:0xc1a550}),24000);
 stalks.name='flattened maize';stalks.count=0;stalks.frustumCulled=false;scene.add(stalks);
 const matrix=new T.Matrix4();
 let last=[];
 return (track=[])=>{
  if(track.length===last.length&&last.every((p,i)=>p.x===track[i].x&&p.z===track[i].z))return;
  if(!last.every((p,i)=>p.x===track[i]?.x&&p.z===track[i]?.z)){
   pixels.fill(0);stalks.count=0;last=[];
  }
  for(let i=last.length;i<track.length;i++){
   const p=track[i],q=track[i-1]??track[i+1]??p;
   for(let x=Math.floor(p.x)-10;x<=p.x+10;x++)for(let s=Math.floor(-p.z)-10;s<=-p.z+10;s++){
    if(x<left||x>=right||s<start||s>=end||Math.abs(s-field.ditchStation)<=field.ditchWidth/2)continue;
    const k=(s-start)*w+x-left;
    if(pixels[k]||Math.hypot(x-p.x,s+p.z)>9+Math.sin(k*1.9))continue;
    pixels[k]=255;
    if(stalks.count<stalks.instanceMatrix.count){
     matrix.makeRotationY(Math.atan2(p.x-q.x,p.z-q.z)+.2*Math.sin(k));
     matrix.setPosition(x+.5,heightAt(x,-s)+.15,-s-.5);
     stalks.setMatrixAt(stalks.count++,matrix);
    }
   }
  }
  last=track.slice();mask.needsUpdate=true;stalks.instanceMatrix.needsUpdate=true;
 };
}

export function eventEffects(scene,airport,trail){
 const birds=new T.Group(),wing=new T.ConeGeometry(.13,.86,3),plumage=new T.MeshBasicMaterial({color:0x423e38});
 for(let i=0;i<birdCount;i++){
  const bird=new T.Group();
  for(const side of [-1,1]){
   const part=new T.Mesh(wing,plumage);part.userData.eventAnimated=true;part.position.x=side*.38;bird.add(part);
  }
  birds.add(bird);
 }
 birds.name='U6 flock';birds.visible=false;scene.add(birds);
 return (s,camera)=>{
  const u=s.ural178;
  trail(u?.track,camera,s.time,s);
  const f=u?.flock;
  birds.visible=!!f&&(!s.ground||s.ground.takeoffCleared)&&s.time>=f.start&&s.time<f.time+3;
  if(!birds.visible)return;
  const fade=Math.min(1,(s.time-f.start)*3,(f.time+3-s.time)*2);
  birds.children.forEach((b,i)=>{
   const p=birdAt(f,i,s.time);
   b.position.set(p.x,p.y,p.z);
   b.scale.setScalar(fade);
   b.rotation.y=-1.98;
   b.children.forEach((m,j)=>m.rotation.z=(j?1:-1)*(1.35+.48*Math.sin(i+s.time*15)));
  });
 };
}
