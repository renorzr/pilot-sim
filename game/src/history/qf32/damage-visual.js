import * as T from 'three';

// A380 UV1, metres in aircraft axes. Centre of the opening at the outboard side of Engine_2.
export const breach=Object.freeze({x:-14.81,y:-2.3,z:-5.55});
const V=T.Vector3;
const profile=[[1,.12],[.84,.7],[.36,1],[-.55,.91],[-1,.46],[-.92,-.61],[-.32,-1],[.66,-.84]];
function geometry(points){
 const g=new T.BufferGeometry().setFromPoints(points);
 g.computeVertexNormals();
 return g;
}

// Split the original triangles against a convex aperture. Each rejected strip
// keeps its interpolated UVs and normals. The remaining polygon supplies the
// exact cut edges on both skins, including seams between source triangles.
function cut(source,engine){
 const vertices=[],lip=[],well=[];
 const {position,normal,uv}=source.attributes;
 const project=p=>engine?new T.Vector2(p.y/1.69,(p.z-1.36)/1.79):
  new T.Vector2((p.x+14.32)/.68,(p.z-.46+(p.x+14.32)*.5)/.87);
 const planes=profile.map(([x,y],i)=>{
  const [u,v]=profile[(i+1)%profile.length];
  return p=>(u-x)*(p.y-y)-(v-y)*(p.x-x);
 });
 function emit(poly){
  for(let i=2;i<poly.length;i++)vertices.push(poly[0],poly[i-1],poly[i]);
 }
 function fold({p,d}){
  const phase=Math.atan2(d.y,d.x),wave=Math.sin(phase*17)+.55*Math.cos(phase*31);
  const outward=engine?new V(p.x,p.y,0).normalize():new V(0,Math.sign(p.y),0);
  const radial=engine?new V(0,d.x,d.y):new V(d.x,0,d.y-.5*d.x);
  const size=engine ? .21 : .105;
  const bend=p.clone().addScaledVector(radial,-size*(.95+.59*wave)).addScaledVector(outward,size*.33);
  const tip=bend.clone().addScaledVector(outward,size*(.92+.54*wave)).addScaledVector(radial,size*(.28+.65*wave));
  const inner=p.clone().addScaledVector(outward,engine?-.84:-.25);
  return {p,bend,tip,inner};
 }
 const quad=(list,a,b,c,d)=>list.push(a,b,c,a,c,d);
 for(let i=0;i<source.index.count;i+=3){
  let poly=[0,1,2].map(k=>{
   const id=source.index.getX(i+k),p=new V().fromBufferAttribute(position,id);
   return {p,d:project(p),n:new V().fromBufferAttribute(normal,id),uv:new T.Vector2().fromBufferAttribute(uv,id)};
  });
  if((engine&&poly.every(v=>v.p.x>=0))||planes.some(f=>poly.every(v=>f(v.d)<0))){emit(poly);continue;}
  for(const f of planes){
   const outside=[],inside=[];
   poly.forEach((a,j)=>{
    const b=poly[(j+1)%poly.length],da=f(a.d),db=f(b.d);
    (da>=0?inside:outside).push(a);
    if((da>=0)!==(db>=0)){
     const t=da/(da-db),v={};
     for(const key of ['p','n','uv','d'])v[key]=a[key].clone().lerp(b[key],t);
     outside.push(v);inside.push(v);
    }
   });
   emit(outside);poly=inside;
  }
  poly.forEach((a,j)=>{
   const b=poly[(j+1)%poly.length];
   if(!planes.some(f=>Math.abs(f(a.d))+Math.abs(f(b.d))<1e-6))return;
   const count=Math.ceil(a.p.distanceTo(b.p)/(engine ? .14 : .085));
   const step=t=>fold({p:a.p.clone().lerp(b.p,t),d:a.d.clone().lerp(b.d,t)});
   for(let k=0;k<count;k++){
   const l=step(k/count),r=step((k+1)/count);
   quad(lip,l.p,r.p,r.bend,l.bend);
   quad(lip,l.bend,r.bend,r.tip,l.tip);
   quad(well,l.p,r.p,r.inner,l.inner);
   }
  });
  if(!engine)for(let j=2;j<poly.length;j++)well.push(...[poly[0],poly[j-1],poly[j]].map(v=>fold(v).inner));
 }
 const skin=geometry(vertices.map(v=>v.p));
 for(const [name,key,size] of [['normal','n',3],['uv','uv',2]])
  skin.setAttribute(name,new T.Float32BufferAttribute(vertices.flatMap(v=>v[key].toArray()),size));
 return {skin,lip:geometry(lip),well:geometry(well)};
}

// Shade the actual surface, without a second coplanar decal or depth bias.
function scorched(original,engine){
 const material=original.clone();
 material.customProgramCacheKey=()=>engine?'qf32-cowl':'qf32-wing';
 material.onBeforeCompile=shader=>{
  shader.vertexShader='varying vec3 skinPoint;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nskinPoint=position;');
  shader.fragmentShader='varying vec3 skinPoint;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
   #include <color_fragment>
   vec2 p=${engine?'vec2(skinPoint.y*.43,skinPoint.z-.45)':'vec2(skinPoint.x+14.32,skinPoint.z-.46)'};
   float aft=max(0.,p.y);
   float striation=.82+.09*sin(p.x*17.+sin(p.y*3.))+.06*sin(p.x*62.-p.y)+.03*sin(p.x*132.+p.y);
   float plume=length(vec2((p.x+.085*aft)/(1.24+.14*aft),p.y/(p.y<0.?1.45:4.25)));
   float soot=(1.-smoothstep(.38,1.,plume))*striation;
   ${engine?'soot*=1.-smoothstep(-1.,0.,skinPoint.x);':''}
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.035,.026,.023),soot);
  `);
 };
 return material;
}

export function prepareQf32Damage(named){
 const intact=[named.get('Nacelle_outer_2'),named.get('Swept_main_wing_L')];
 if(intact.some(m=>!m))return null;
 const damaged=[];
 const metal=(color,metalness=.35)=>new T.MeshStandardMaterial({color,metalness,roughness:.64,side:T.DoubleSide});
 const edge=metal(0xb7a999),lining=metal(0x312c2b),steel=metal(0x736f68),copper=metal(0xbc8150);
 for(const [i,mesh] of intact.entries()){
  const engine=i===0,group=new T.Group();
  group.name=engine?'QF32-engine-core':'QF32-wing-puncture';
  mesh.parent.add(group);group.position.copy(mesh.position);group.quaternion.copy(mesh.quaternion);group.scale.copy(mesh.scale);
  damaged.push(group);
  const add=(g,m)=>{const part=new T.Mesh(g,m);group.add(part);return part;};
  const {skin,lip,well}=cut(mesh.geometry,engine);
  add(skin,scorched(mesh.material,engine));add(lip,edge);add(well,lining);
  if(engine){
   const drum=(radius,length,z,m)=>{
    const part=add(new T.CylinderGeometry(radius,radius,length,40),m);
    part.rotation.x=Math.PI/2;part.position.z=z;
   };
   drum(1.28,3.85,.86,lining);
   drum(1.34,.85,1.91,steel);
   drum(1.36,.12,1.61,lining);
   drum(1.31,.26,2.57,steel);
   for(const z of [-.39,-.28,.19,.24,.76,1.15,1.37,2.25,2.39])drum(1.38,.043,z,edge);
   for(let k=0;k<7;k++){
    const path=[-.65,-.15,.24,.67,1.04,1.48,1.65].map((z,j)=>{
     const angle=(k-3)*.236+.11*Math.sin(j*1.5+k)+.17*Math.cos(k*5+j*.91);
     if(j===6)return new V(-1.3*Math.cos(angle),1.3*Math.sin(angle),z);
     return new V(-1.49*Math.cos(angle),1.49*Math.sin(angle),z);
    });
    add(new T.TubeGeometry(new T.CatmullRomCurve3(path),18,.018+(k%3)*.009,6),k===2?copper:k%2?steel:edge);
   }
  }
 }
 // The aft fairings separated. Keep the cascade vanes in one dedicated
 // batch so neighbouring engines and the animated reverse joint stay intact.
 const engine=named.get('Engine_2'),vanes=new T.Group();
 for(const child of [...engine.children])if(child.name.startsWith('Reverser_cascade'))vanes.add(child);
 engine.add(vanes);vanes.name='QF32-cascades';vanes.updateMatrixWorld(true);
 const sleeve=named.get('Reverser_cowl_2');
 const show=on=>{vanes.visible=!on;sleeve.visible=!on;intact.forEach(m=>m.visible=!on);damaged.forEach(m=>m.visible=on);};
 show(false);
 return {show,vanes,isolated:new Set([...intact,sleeve,...damaged.flatMap(g=>g.children)])};
}
