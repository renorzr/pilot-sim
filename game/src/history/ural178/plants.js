import * as T from 'three';

// The two meshes share the stem, folded upper leaves and golden tassel.
// Additional blades and the ear taper away before a tile changes geometry.
function stalk(detailed){
 const vertices=[],colors=[],weights=[],c=new T.Color();
 function triangle(a,b,d,color,extra=0){
  c.set(color);
  for(const p of [a,b,d]){
   vertices.push(...p);colors.push(c.r,c.g,c.b);weights.push(extra);
  }
 }
 function spindle(y,h,r,x,color,extra=0){
  const edge=i=>[x+r*Math.cos(i*2.0944),y+.32*h,r*Math.sin(i*2.0944)];
  for(let i=0;i<3;i++){
   triangle(edge(i),edge(i+1),[x*1.4,y+h,0],color,extra);
   triangle(edge(i+1),edge(i),[0,y,0],color,extra);
  }
 }
 spindle(-.14,2.98,.055,0,0x929644);
 for(let i=0;i<(detailed?9:5);i++){
  const a=i*3.54,y=2.35-i*.21,length=.48+.32*Math.sin(i*.4);
  const point=(r,h,w)=>[Math.cos(a)*r-w*Math.sin(a),y+h,Math.sin(a)*r+w*Math.cos(a)];
  const base=point(0,0,0),tip=point(length,.18-i*.066,0),ridge=point(length*.47,.39,0);
  const extra=i>=5?1:0;
  for(const sign of [-1,1]){
   const edge=point(length*.48,.32,.108*sign);
   if(!detailed){triangle(base,edge,tip,i<3?0x99ad45:0x65852e);continue;}
   triangle(base,edge,ridge,i<3?0x94aa42:0x577930,extra);
   triangle(ridge,edge,tip,i<3?0xa7b44f:0x789133,extra);
  }
 }
 spindle(2.59,.49,.052,0,0xe5c26a);
 if(detailed){
  spindle(1.38,.52,.088,.085,0xd6a534,1);
  for(const side of [-1,1])triangle([0,2.68,0],[side*.16,3,0],[side*.08,2.74,.023],0xdcb55e,1);
 }
 // Low sun contact shadows in chart metres. Project the stem and
 // blades locally instead of rebuilding the airport shadow map in flight.
 for(const side of [-1,1]){
  triangle([0,0,0],[.13*side,0,1.35],[0,0,2.85],0x342f18,2);
  triangle([0,0,.65],[.54*side,0,1.77],[0,0,1.48],0x453c20,2);
 }
 const geometry=new T.BufferGeometry();
 for(const [name,data,size] of [['position',vertices,3],['color',colors,3],['blade',weights,1]])
  geometry.setAttribute(name,new T.Float32BufferAttribute(data,size));
 geometry.computeVertexNormals();
 return geometry;
}

// The near stalks and distant canopy/ditch curtains must agree where
// the aircraft intersects both levels of detail.
export function cropEnvelope(){
 // The standing crop yields temporarily under the low airframe. Keep
 // this separate from the recorded mask: only loaded probes leave ruts.
 const aircraft=new T.Vector3(),heading=new T.Vector4();
 return {
  bind(shader){
   shader.uniforms.planeCenter={value:aircraft};
   shader.uniforms.planeAxes={value:heading};
  },
  update(state){
   if(Number.isFinite(state?.yaw)){
    aircraft.set(state.x,state.y,state.z);
    heading.set(Math.cos(state.yaw),Math.sin(state.yaw),Math.sin(state.pitch||0),Math.sin(state.roll||0));
   }else aircraft.set(0,1e5,0);
  },
  glsl:`uniform vec3 planeCenter;
  uniform vec4 planeAxes;
  float cropClearance(vec3 root){
   // Approximate the swept wing, stabilizer and fuselage in body metres.
   vec2 delta=root.xz-planeCenter.xz;
   float span=dot(delta,planeAxes.xy);
   float aft=dot(delta,vec2(-planeAxes.y,planeAxes.x));
   float lateral=abs(span);
   float clearance=planeCenter.y-root.y-aft*planeAxes.z-span*planeAxes.w;
   float wing=max(lateral-17.,abs(aft-.42*lateral)-4.);
   float tail=max(lateral-6.,abs(aft-18.)-3.);
   float hull=max(lateral-2.4,abs(aft)-20.);
   float engine=max(abs(lateral-5.3)-1.7,abs(aft+3.5)-2.8);
   return min(clearance-2.+max(0.,min(hull,engine)),clearance-.8+max(0.,min(wing,tail)));
  }
  `
 };
}

const tile=8,range=40,diagonal=tile/Math.SQRT2;
export function maizePlants(scene,field,heightAt,surfaceAt,map,uv,crop){
 const [left,right,start,end]=field.bounds,spacing=field.rowSpacing;
 const group=new T.Group();scene.add(group);
 const coarse=stalk(false),fine=stalk(true);
 const material=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
 material.customProgramCacheKey=()=>'maize-stalk-v2-'+field.bounds;
 material.onBeforeCompile=shader=>{
  crop.bind(shader);
  shader.uniforms.trail={value:map};
  shader.vertexShader=crop.glsl+'attribute float blade; uniform sampler2D trail;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
   #include <begin_vertex>
   vec3 root=instanceMatrix[3].xyz;
   float d=distance(cameraPosition,root);
   float cut=texture2D(trail,${uv.replaceAll('position','root')}).r;
   float fade=1.-smoothstep(30.+6.*fract(root.z*7.1),40.,d);
   if(blade>1.5){
    vec2 sun=normalize(vec2(3670.,2850.));
    vec2 offset=position.x*sun.yx*vec2(1.,-1.)+position.z*sun*instanceMatrix[1].y;
    transformed.xz=vec2(dot(offset,instanceMatrix[0].xz),dot(offset,instanceMatrix[2].xz));
    transformed.y=.026;
   }else if(blade>.5)transformed.xz*=1.-smoothstep(9.,15.,d);
   float limit=cropClearance(root);
   float bend=clamp(1.-limit/(3.*instanceMatrix[1].y),0.,.95);
   if(blade<1.5){
    transformed.y*=1.-bend;
    transformed.xz+=vec2(dot(instanceMatrix[0].xz,vec2(-planeAxes.y,planeAxes.x)),dot(instanceMatrix[2].xz,vec2(-planeAxes.y,planeAxes.x)))*bend*max(position.y,0.)*.45;
   }
   transformed.xz*=fade;
   transformed.y*=min(1.,fade*3.);
   if(cut>.42)transformed=vec3(0.);
  `);
 };
 const view=new T.Frustum(),projection=new T.Matrix4(),bounds=new T.Box3();
 const cells=new Map(),pool=[],matrix=new T.Matrix4(),color=new T.Color();
 function populate(x,z){
  const mesh=pool.pop()??new T.InstancedMesh(coarse,material,Math.ceil(tile/spacing)*tile*2);
  if(!mesh.parent)group.add(mesh);
  mesh.name='standing maize';mesh.count=0;mesh.visible=true;mesh.receiveShadow=true;
  for(let i=x;i<x+tile;i+=spacing)for(let j=z;j<z+tile;j+=.5){
   const seed=Math.imul(i,73856093)^Math.imul(j*2,19349663);
   const hash=Math.imul(seed^(seed>>>13),1597334677)>>>0;
   const X=i+((hash&255)-128)*.0009,Z=j+.14+((hash>>>8)&255)*.0008;
   if(surfaceAt(X,Z)!=='corn')continue;
   const size=.79+.22*(hash>>>24)/255;
   matrix.makeRotationY(hash*.00001);
   matrix.elements[5]=size*field.cropHeight/3;
   matrix.setPosition(X,heightAt(X,Z),Z);
   mesh.setMatrixAt(mesh.count,matrix);
   mesh.setColorAt(mesh.count++,color.setScalar(.69+.43*((hash>>>16)&255)/255));
  }
  mesh.instanceMatrix.needsUpdate=true;
  if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
  mesh.boundingSphere=new T.Sphere(new T.Vector3(x+tile/2,heightAt(x+tile/2,z+tile/2)+1,z+tile/2),diagonal+3);
  return mesh;
 }
 return camera=>{
  const eye=camera.position;
  for(const [key,cell] of cells){
   if(eye.distanceTo(cell.center)>range+diagonal+4){
    cell.mesh.visible=false;pool.push(cell.mesh);cells.delete(key);
   }
  }
  if(eye.x<left-range||eye.x>right+range||eye.z>range-start||eye.z< -end-range)return;
  if(camera.isCamera){
   camera.updateMatrixWorld();
   view.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  }
  // Cache roots through a turn, but submit only the intersection of the
  // camera frustum and the 40 m detail sphere. In particular, an oblique
  // chase view often sees no ground at all in its nearest tiles.
  for(const cell of cells.values())cell.mesh.visible=false;
  for(let x=Math.floor((eye.x-range)/tile)*tile;x<=eye.x+range;x+=tile)
   for(let z=Math.floor((eye.z-range)/tile)*tile;z<=eye.z+range;z+=tile){
    const key=x+':'+z;
    const ground=heightAt(x+tile/2,z+tile/2);
    bounds.min.set(x-1,ground-2,z-1);
    bounds.max.set(x+tile+1,ground+4,z+tile+1);
    if(camera.isCamera&&!view.intersectsBox(bounds))continue;
    bounds.min.set(x,ground-2,z);bounds.max.set(x+tile,ground+1,z+tile);
    if(bounds.distanceToPoint(eye)>range)continue;
    let cell=cells.get(key);
    if(!cell){
     const center=new T.Vector3(x+tile/2,heightAt(x+tile/2,z+tile/2),z+tile/2);
     if(eye.distanceTo(center)>range+diagonal+2)continue;
     cell={center,mesh:populate(x,z)};cells.set(key,cell);
    }
    cell.mesh.visible=true;
    cell.mesh.geometry=bounds.distanceToPoint(eye)<15?fine:coarse;
   }
 };
}
