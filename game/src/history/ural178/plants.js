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
  shader.uniforms.trailOrigin={value:new T.Vector2(left,start)};
  shader.vertexShader=crop.glsl+'uniform vec2 trailOrigin; attribute float blade; uniform sampler2D trail;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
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

// The unit tuft has its root at the origin. Cut straw has blunt stems,
// grain carries a seed head and the two grasses have different fans.
const tones={corn:0x899d40,stubble:0xc39b54,cereal:0xb5ab51,meadow:0x7f9e44,pasture:0x708c36};
function tuft(kind,fine){
 const vertices=[],colors=[],tone=new T.Color(tones[kind]);
 function face(a,b,c,k){
  for(const p of [a,b,c]){
   vertices.push(...p);
   colors.push(tone.r*k,tone.g*k,tone.b*k);
  }
 }
 const grain=kind==='cereal',straw=kind==='stubble';
 const n=fine?grain?7:9:4;
 for(let i=0;i<n;i++){
  const t=i*2.4,x=Math.cos(t),z=Math.sin(t);
  const r=(grain||straw?.11:kind==='meadow'?.26:.32)*(1+i/n)*.5;
  const h=1-.5*i/n,w=straw?.018:.045;
  const a=[-z*w,-.07,x*w],b=[z*w,-.07,-x*w],tip=[x*r,h,z*r];
  if(straw){
   const u=[tip[0]+w,h,tip[2]],v=[tip[0]-w,h,tip[2]];
   face(a,b,u,.75);face(a,u,v,1);
  }else{
   face(a,b,tip,.65+i%3*.19);
   if(grain&&i%2===0)face([x*r*.75-w*.55,h*.74,z*r*.75],[x*r*.75+w*.55,h*.74,z*r*.75],tip,1.7);
  }
 }
 return plantGeometry(vertices,colors);
}

// A peaked row segment with two differently lit slopes. Unlike a billboard
// it has a footprint and relief both from above and along the drill.
function ridge(){
 const a=[-.5,-.06,-.5],b=[.5,-.06,-.5],c=[-.5,-.06,.5],d=[.5,-.06,.5];
 const u=[.04,.9,-.5],v=[-.06,1,.5];
 const faces=[[a,u,c],[c,u,v],[u,b,v],[b,d,v],[a,b,u],[c,v,d]];
 return plantGeometry(faces.flat(2),faces.flatMap((_,i)=>Array(9).fill(i<2?.76:i<4?1.13:.68)));
}
function plantGeometry(vertices,colors){
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
 g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
 g.setAttribute('blade',new T.Float32BufferAttribute(new Float32Array(vertices.length/3),1));
 g.computeVertexNormals();
 return g;
}

// [fade in, full, taper, exit, target row width, target segment length].
// All steps are integral multiples of the drill lattice, including across
// negative tile indices. Distance is per root, independent of tile turnover.
const bands=[[0,0,38,56,0,0],[35,53,125,170,1,2],[120,165,410,540,3,7],[400,530,1200,1600,10,24]];
const side=24,capacity=side*side;
export function fieldPlants(scene,{fields,heightAt,landing},map,origin,crop){
 const group=new T.Group(),matrix=new T.Matrix4(),tint=new T.Color();
 group.name='field rows';scene.add(group);
 const geometries=new Map(),bundle=ridge();
 for(const kind of Object.keys(tones))
  geometries.set(kind,[false,true].map(fine=>kind==='corn'?stalk(fine):tuft(kind,fine)));
 const materials=bands.map(([start,full,taper,end],level)=>{
  const material=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  material.customProgramCacheKey=()=>'field-v4-'+level;
  material.onBeforeCompile=shader=>{
   crop.bind(shader);
   shader.uniforms.trail={value:map};
   shader.uniforms.trailOrigin={value:origin};
   shader.vertexShader=crop.glsl+'attribute float blade; varying vec2 fieldPoint;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
    #include <begin_vertex>
    vec3 root=instanceMatrix[3].xyz;
    float d=distance(cameraPosition,root);
    float weight=(1.-smoothstep(${taper}.,${end}.,d))*${level?`smoothstep(${start}.,${full}.,d)`:'1.'};
    float bend=clamp(1.-cropClearance(root)/max(.1,instanceMatrix[1].y*${level?'1.':'3.'}),0.,.95);
    if(blade>1.5)transformed.y=.026;
    else if(blade>.5)transformed.xz*=1.-smoothstep(10.,18.,d);
    transformed.y*=min(1.,weight*2.)*(1.-bend);
    transformed.x*=weight;
    ${level?'':'transformed.z*=weight;'}
    vec3 point=(instanceMatrix*vec4(transformed,1.)).xyz;
    fieldPoint=vec2(point.x,-point.z);
    if(weight<=0.)transformed=vec3(0.);
   `);
   shader.fragmentShader='varying vec2 fieldPoint; uniform sampler2D trail; uniform vec2 trailOrigin;\n'+shader.fragmentShader.replace('#include <alphatest_fragment>',`
    #include <alphatest_fragment>
    vec2 trailUV=(fieldPoint-trailOrigin)/vec2(${map.image.width}.,${map.image.height}.);
    if(all(greaterThanEqual(trailUV,vec2(0.)))&&all(lessThan(trailUV,vec2(1.)))&&texture2D(trail,trailUV).r>.42)discard;
   `);
  };
  return material;
 });
 function dispose(){
  for(const pair of geometries.values())for(const g of pair)g.dispose();
  bundle.dispose();
  for(const m of materials)m.dispose();
  for(const m of group.children)m.dispose();
 }
 const cells=new Map(),pool=[],view=new T.Frustum(),projection=new T.Matrix4(),sphere=new T.Sphere();
 function populate(p,level,i,j,di,dj){
  const mesh=pool.pop()??new T.InstancedMesh(bundle,materials[level],capacity);
  if(!mesh.parent)group.add(mesh);
  mesh.count=0;mesh.frustumCulled=false;mesh.receiveShadow=!level;
  mesh.name=level?'row bundles':p.crop==='corn'?'standing maize':'standing '+p.crop;
  mesh.userData.plot=p.id;mesh.userData.level=level;
  mesh.material=materials[level];
  const {cos,sin,spacing,step,low,high}=p;
  for(let a=0;a<side;a++)for(let b=0;b<side;b++){
   const row=(i*side+a)*di,col=(j*side+b)*dj;
   const seed=Math.imul(row,73856093)^Math.imul(col,19349663);
   const hash=Math.imul(seed^(seed>>>13),1597334677)>>>0;
   const u=spacing*(row+((hash&255)-128)*.0009),v=step*(col+.3+((hash>>>8)&255)*.0016);
   const x=cos*u-sin*v,z=-sin*u-cos*v;
   if(fields.at(x,z)!==p)continue;
   const h=low+(high-low)*(hash>>>24)/255;
   if(level){
    const w=spacing*di*.92,l=step*dj*1.04,radius=Math.hypot(w,l)/2;
    const fit=fields.clearance(x,z,radius)/radius;
    if(fit<.025)continue;
    matrix.makeRotationY(p.angle*Math.PI/180).scale(scale.set(w*fit,h,l*fit));
   }else{
    matrix.makeRotationY(hash*.00001);
    matrix.elements[5]=p.crop==='corn'?h/3.08:h;
   }
   matrix.setPosition(x,heightAt(x,z),z);
   mesh.setMatrixAt(mesh.count,matrix);
   mesh.setColorAt(mesh.count++,tint.set(level?tones[p.crop]:0xffffff).multiplyScalar(.76+.4*((hash>>>16)&255)/255));
  }
  mesh.userData.total=mesh.count;
  mesh.instanceMatrix.needsUpdate=true;
  if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
  return mesh;
 }
 // A far tile can span hundreds of metres. Reject individual instances
 // before vertex processing. Partition in place so stationary views
 // neither repopulate roots nor re-upload the matrix and colour buffers.
 function swap(attr,i,j){
  const a=attr.array,n=attr.itemSize;
  for(let k=0;k<n;k++){
   const tmp=a[i*n+k];a[i*n+k]=a[j*n+k];a[j*n+k]=tmp;
  }
 }
 function select(mesh,eye,frustum){
  const {level,total}=mesh.userData,[start,,,end,width,length]=bands[level];
  const a=mesh.instanceMatrix.array;
  sphere.radius=level?Math.hypot(width+1,length*1.04+1,5)/2:3.5;
  let n=0,changed=false;
  for(let i=0;i<total;i++){
   const root=sphere.center.fromArray(a,i*16+12);
   const d2=root.distanceToSquared(eye);
   if(d2>=end*end||d2<start*start)continue;
   root.y+=1.5;
   if(frustum&&!frustum.intersectsSphere(sphere))continue;
   if(i!==n){
    swap(mesh.instanceMatrix,i,n);swap(mesh.instanceColor,i,n);
    changed=true;
   }
   n++;
  }
  mesh.count=n;
  if(changed)mesh.instanceMatrix.needsUpdate=mesh.instanceColor.needsUpdate=true;
 }
 const scale=new T.Vector3(),stats=group.userData;
 function update(camera){
  const eye=camera.position;
  if(camera.isCamera){
   camera.updateMatrixWorld();
   view.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  }
  const wanted=[];
  for(const p of fields.plots){
   const [x,s,u,v]=p.bounds;
   const gap=Math.hypot(Math.max(0,x-eye.x,eye.x-u),Math.max(0,s+eye.z,-eye.z-v));
   if(gap>1600)continue;
   const X=p.cos*eye.x-p.sin*eye.z,Z=-p.sin*eye.x-p.cos*eye.z;
   for(const [level,[start,,,end,width,length]] of bands.entries()){
    if(Math.hypot(gap,Math.max(0,eye.y-landing.strip.ceiling-4))>end)continue;
    const di=Math.max(1,Math.round(width/p.spacing)),dj=Math.max(1,Math.round(length/p.step));
    const w=side*di*p.spacing,h=side*dj*p.step,r=Math.hypot(w,h)*.55+4;
    for(let i=Math.floor((X-end)/w);i<=Math.floor((X+end)/w);i++)
     for(let j=Math.floor((Z-end)/h);j<=Math.floor((Z+end)/h);j++){
      const a=(i+.5)*w,b=(j+.5)*h,c=p.cos*a-p.sin*b,d=p.sin*a+p.cos*b;
      if(c+r<x||c-r>u||d+r<s||d-r>v)continue;
      sphere.center.set(c,heightAt(c,-d)+1,-d);sphere.radius=r;
      const distance=eye.distanceTo(sphere.center);
      if(distance-r>end||distance+r<start||camera.isCamera&&!view.intersectsSphere(sphere))continue;
      wanted.push({key:[p.id,level,i,j].join('/'),p,level,i,j,di,dj,near:distance-r});
     }
   }
  }
  wanted.sort((a,b)=>a.level-b.level||a.near-b.near);
  wanted.length=Math.min(wanted.length,360);
  const keep=new Set(wanted.map(t=>t.key));
  for(const [key,m] of cells)if(!keep.has(key)){
   m.visible=false;pool.push(m);cells.delete(key);
  }
  stats.tiles=stats.instances=0;stats.levels=[0,0,0,0];
  for(const {key,p,level,i,j,di,dj,near} of wanted){
   let m=cells.get(key);
   if(!m){m=populate(p,level,i,j,di,dj);cells.set(key,m);}
   select(m,eye,camera.isCamera?view:null);
   m.visible=m.count>0;
   m.geometry=level?bundle:geometries.get(p.crop)[near<18?1:0];
   if(m.visible){stats.tiles++;stats.instances+=m.count;stats.levels[level]++;}
  }
 }
 update.dispose=dispose;
 return update;
}
