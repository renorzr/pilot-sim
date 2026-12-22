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
 const evacuate=evacuationScene(scene,airport);
 const birds=new T.Group(),wing=new T.ConeGeometry(.09,.67,3),plumage=new T.MeshBasicMaterial({color:0x423e38});
 for(let i=0;i<48;i++){
  const bird=new T.Group();
  for(const side of [-1,1]){
   const part=new T.Mesh(wing,plumage);part.userData.eventAnimated=true;part.position.x=side*.29;bird.add(part);
  }
  bird.position.set(Math.sin(i*71)*23,1+i%6,-i*1.4);birds.add(bird);
 }
 scene.add(birds);
 return (s,camera)=>{
  const u=s.ural178;
  trail(u?.track,camera,s.time,s);
  evacuate(s);
  birds.visible=!!u&&!s.landed&&s.speed>74&&(!u.strikeAt||s.time-u.strikeAt<2);
  if(!birds.visible)return;
  const station=u.strikeZ??Math.min(s.z-40,-2450);
  birds.position.set((station-s.z)*.14,airport.scenery.heightAt(0,station),station);
  birds.children.forEach((b,i)=>b.children.forEach((m,j)=>m.rotation.z=(j?1:-1)*(1.35+.48*Math.sin(i+s.time*15))));
 };
}

// Exit lanes and walking speed are illustrative. Reconstruct every position
// from recorded time so a backwards seek cannot leave a crowd on the ground.
function evacuationScene(scene,{scenery}){
 const group=new T.Group(),mat=new T.MeshStandardMaterial({color:0xe4aa4b});
 scene.add(group);
 const exits=[];
 for(const side of [-1,1])for(const z of [-15,14]){
  const slide=new T.Mesh(new T.BoxGeometry(5.65,.25,1.45),mat);
  slide.userData.eventAnimated=true;slide.rotation.z=-side*.42;slide.position.set(side*4.4,1.35,z);
  group.add(slide);exits.push({side,z});
 }
 const bodies=new T.InstancedMesh(new T.CapsuleGeometry(.23,.8,3,6),new T.MeshStandardMaterial(),233);
 const heads=new T.InstancedMesh(new T.SphereGeometry(.18,6,5),new T.MeshStandardMaterial({color:0x995f42}),233);
 const m=new T.Matrix4(),c=new T.Color();
 for(let i=0;i<233;i++)bodies.setColorAt(i,c.setHSL((i*.383)%1,.45,.32+.15*(i%4)));
 bodies.frustumCulled=heads.frustumCulled=false;
 group.add(bodies,heads);
 return s=>{
  const u=s.ural178;
  group.visible=!!u&&['evacuation','complete'].includes(u.stage);
  if(!group.visible)return;
  group.rotation.y=-s.yaw;group.position.set(s.x,scenery.heightAt(s.x,s.z),s.z);
  bodies.count=heads.count=u.evacuated;
  for(let i=0;i<u.evacuated;i++){
   const {side,z}=exits[i%4],age=s.time-u.stopAt-2-(i+1)*14/233;
   const lane=(i>>2)%5,travel=Math.min(1,age/.85);
   const x=side*(2+5*travel+(lane-2)*.52*travel);
   let y=2.5*(1-travel)+.76;
   const along=z+Math.max(0,age-.85)*1.7+Math.sin(i)*.35;
   if(scenery.plain){
    const c=Math.cos(s.yaw),d=Math.sin(s.yaw);
    y+=(scenery.heightAt(s.x+c*x-d*along,s.z+d*x+c*along)-group.position.y)*travel;
   }
   bodies.setMatrixAt(i,m.makeTranslation(x,y,along));
   heads.setMatrixAt(i,m.makeTranslation(x,y+.76,along));
  }
  bodies.instanceMatrix.needsUpdate=heads.instanceMatrix.needsUpdate=true;
 };
}
