import {griffithDetailRange} from './lax-griffith.js';

export function buildGriffith({THREE,group,airport},site){
 const {origin,grade,angle,decks,domes,point}=site;
 const root=new THREE.Group();
 root.name='Griffith-Observatory';
 root.position.set(origin.x,grade,origin.z);
 root.rotation.y=-angle;
 group.add(root);

 // Separate detail materials survive city-wide batching. The silhouette is
 // drawn exactly once at every range, including through the LOD transition.
 const materials=[],detail=[];
 function finish(label,color,emission,near=false){
  const m=new THREE.MeshStandardMaterial({color,roughness:.72});
  m.name='Griffith-'+label;
  materials.push([m,emission]);
  if(near)detail.push(m);
  return m;
 }
 const stone=finish('stucco',0xeae3d2,0x76614a),trim=finish('cornice',0xfff7e4,0xa3845d);
 const bronze=finish('copper',0x506665,0x233839),roof=finish('roof',0x928e83,0x261f1b);
 const paving=finish('paving',0xc6b8a4,0x40332d),base=finish('retaining',0xa69985,0x332a25);
 const shadow=finish('reveals',0x354044,0x100f0e),window=finish('windows',0x485658,0xffbf73,true);
 const post=finish('piers',0xe7decb,0x947451,true),seam=finish('seams',0x364c4c,0x192323,true);
 const unit=new THREE.BoxGeometry();
 function mesh(g,m,x,y,z,label){
  const o=new THREE.Mesh(g,m);
  o.position.set(x,y,z);
  o.name=label||m.name;
  root.add(o);
  return o;
 }
 function box(x,z,w,d,b,t,m,yaw=0){
  const o=mesh(unit,m,x,(b+t)/2,z);
  o.scale.set(w,t-b,d);
  o.rotation.y=yaw;
  return o;
 }
 function drum(x,z,r,b,t,m){
  return mesh(new THREE.CylinderGeometry(r,r,t-b,48),m,x,(b+t)/2,z);
 }
 function cap(x,z,r,b,h,m,label){
  const o=mesh(new THREE.SphereGeometry(r,48,14,0,2*Math.PI,0,Math.PI/2),m,x,b,z,label);
  o.scale.y=h/r;
 }
 for(const {x,z,w,d,y,round,low} of decks){
  const slab=(b,t,m)=>round?drum(x,z,w/2,b,t,m):box(x,z,w,d,b,t,m);
  slab(low-grade,y-.45,base);
  slab(y-.45,y,paving);
 }
 // Follow the changing DEM beyond the level entry plaza, blending the first
 // few metres into its lip. Survey detail below a metre is unavailable here.
 const lawn=finish('lawn',0x71804b,0x111712);
 const {ground,monumentBase}=site;
 function strip(x0,x1,m,skirt=false){
  const positions=[],indices=[];
  for(let i=0;i<=24;i++){
   const z=-20-i*2;
   for(const x of [x0,x1]){
    const h=ground(x,z)-grade+.12;
    const below=skirt&&(x===x0?x<0:x>0);
    positions.push(x,below?h-.65:Math.max(h,-.25+(z+20)*.42),z);
   }
   const j=2*i;
   if(i<24)indices.push(j,j+1,j+2,j+2,j+1,j+3);
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  g.setIndex(indices);
  g.computeVertexNormals();
  mesh(g,m,0,0,0);
 }
 for(const [a,b] of [[-16,-14],[-14,-8],[-8,-6],[-6,6],[6,8],[8,14],[14,16]]){
  strip(a,b,b-a>3?lawn:paving);
 }
 for(const sign of [-1,1]){
  strip(sign<0?-16.3:16,sign<0?-16:16.3,base,true);
  box(sign*10,-15,10,7,-.25,-.18,lawn);
  box(sign*26,-9.6,19,.35,0,.84,stone);
  box(sign*26,-9.6,19,.47,.84,1,post);
  for(let j=0;j<7;j++)box(sign*(15+j*3.6),-10.03,.6,.3,-9,-.35,base);
 }
 // Astronomers Monument, simplified to the stepped plinth, shaft and sphere.
 drum(0,-57,4,monumentBase-.7,monumentBase+.8,paving);
 drum(0,-57,2.65,monumentBase+.8,monumentBase+1.1,trim);
 mesh(new THREE.CylinderGeometry(.5,1.85,8,6),stone,0,monumentBase+5.1,-57);
 for(const a of [0,Math.PI/2]){
  mesh(new THREE.TorusGeometry(.93,.08,5,20),bronze,0,monumentBase+10,-57).rotation.y=a;
 }
 // West cafe terrace, east gallery, and the public roof above the wings.
 box(-16,18,7,14,-3.6,7.9,stone);
 box(29,17,13,12,-.3,4,stone);
 box(29,17,13.2,12.2,4,4.25,roof);
 box(0,14,32,12,-.1,8,stone);
 box(0,14,32.2,12,8,8.2,roof);
 for(const sign of [-1,1]){
  box(sign*20,0,19,12.6,0,8,stone);
  box(sign*20,0,19,12.9,7.6,7.85,shadow);
  box(sign*20,0,19,13,7.85,8.5,trim);
  box(sign*20,0,18.7,12,8.5,8.56,roof);
  for(let i=0;i<6;i++){
   const x=sign*(11.6+i*2.05);
   box(x,-6.35,1.16,.16,1.65,6.85,shadow);
   box(x,-6.45,.86,.08,2,6.55,window);
   for(let j=0;j<3;j++)box(x,-6.51,.9,.06,3+j*1.25,3.1+j*1.25,seam);
   box(x+.91,-6.46,.42,.36,.35,7.5,post);
  }
  box(sign*17,-6.52,13,.48,1.3,1.6,trim);
  box(sign*17,-6.52,13,.48,6.95,7.23,trim);
  box(sign*19.8,6.45,6,.25,1,7,shadow);
  for(let j=0;j<4;j++)box(sign*(17.3+j*1.64),6.62,.4,.4,.2,7.5,post);
  // Paired stair flights framing the recessed entrance.
  for(let i=0;i<24;i++){
   const z=-9+(i+.5)*.73;
   box(sign*8,z,4.9,.74,0,(i+1)*.37,paving);
  }
  for(const x of [5.65,10.45])box(sign*x,0,.57,18,0,10.5,stone);
  box(sign*8,8.4,5.2,1.2,8.85,9.5,trim);
 }
 box(0,-1,11,14,0,10.35,stone);
 box(0,-8.06,9,.15,.15,7.85,shadow);
 for(let i=-2;i<=2;i++){
  box(i*1.8,-8.17,1.5,.1,.4,7.4,window);
  box(i*1.8,-8.25,1.58,.1,3.25,3.54,seam);
 }
 for(let i=-3;i<3;i++)box((i+.5)*1.8,-8.46,.44,1,0,8.35,trim);
 box(0,-8.5,11,1.2,8,9.6,stone);
 box(0,-8.53,11.3,1.3,9.58,9.95,trim);
 drum(0,0,6.5,9.7,11,trim);
 cap(0,0,6.3,11,2,bronze,'Griffith-rotunda');

 for(const {x,z,r,h,rise} of domes){
  const y=h-rise;
  drum(x,z,r,-.25,y,stone);
  drum(x,z,r+.05,y-1.6,y-1.25,shadow);
  drum(x,z,r+.33,y-1.25,y-.55,trim);
  drum(x,z,r+.18,y-.55,y,bronze);
  cap(x,z,r,y,rise,bronze,'Griffith-dome-'+x);
  // Raised meridian seams and a broader shutter on each telescope.
  for(let j=0;j<24;j++){
   const a=j*Math.PI/12,curve=[];
   for(let k=0;k<=16;k++){
    const t=k*Math.PI/32,u=(r+.025)*Math.sin(t);
    curve.push(new THREE.Vector3(u*Math.sin(a),rise*Math.cos(t),u*Math.cos(a)));
   }
   const g=new THREE.TubeGeometry(new THREE.CatmullRomCurve3(curve),16,.045,4,false);
   mesh(g,seam,x,y,z);
  }
  if(x){
   const shutter=new THREE.TorusGeometry(r,.15,6,32,Math.PI);
   for(const dx of [-.8,.8]){
    const rail=mesh(shutter,seam,x+dx,y,z);
    rail.rotation.y=Math.PI/2;
    rail.scale.y=rise/r;
   }
  }
  const n=x?16:36;
  for(let j=0;j<n;j++){
   const a=j*2*Math.PI/n;
   const bay=(u,w,d,b,t,m)=>box(x+u*Math.sin(a),z+u*Math.cos(a),w,d,b,t,m,a);
   if(x){
    bay(r,1.12,.14,2,7.1,shadow);
    bay(r+.09,.78,.09,2.3,6.7,window);
    bay(r+.05,1.36,.27,7.08,7.4,post);
   }else if(Math.cos(a)>-.25){
    // Recessed arched bays around the promenade and lower gallery.
    bay(r,1.75,.18,.3,6.45,shadow);
    const arch=mesh(new THREE.CircleGeometry(.87,16,0,Math.PI),shadow,
     x+(r+.09)*Math.sin(a),6.44,z+(r+.09)*Math.cos(a));
    arch.rotation.y=a;
    bay(18.97,1.55,.16,-5.8,-1.65,shadow);
    bay(19.07,1.39,.08,-5.5,-1.86,window);
    bay(19.11,1.48,.08,-3.3,-3.18,seam);
    bay(19,3.36,.34,-1.2,-.88,trim);
    bay(r+.11,1.34,.12,.7,6.35,window);
    bay(r+.1,2,.36,7.55,7.9,post);
    bay(18.72,3.36,.42,-.25,.85,stone);
    bay(18.72,3.36,.55,.85,1,post);
   }
  }
 }
 for(const [x,z,w,d,y] of [[-35,11.8,8,.35,0],[35,11.8,8,.35,0],[-38.25,18,.4,14,-3.6],[-30,24.8,17,.4,-3.6],[37.2,17,.4,12,-.3],[29.5,22.8,16,.4,-.3]]){
  box(x,z,w,d,y,y+.87,stone);
  box(x,z,w+.12,d+.12,y+.87,y+1.04,post);
 }
 for(let j=0;j<6;j++)box(-19.51,12+j*2,.4,1.98,-3.35,-.5,window);

 const geometry=[[-39,-10],[39,-10],[39,24],[19,24],[19,48],[-19,48],[-19,25],[-39,25],[-39,-10]].map(([u,v])=>{
  const {x,z}=point(u,v),p=airport.unproject(x,z);
  return[p.longitude,p.latitude];
 });
 return{root,materialCount:materials.length,exclusions:[{id:'griffith-terraces',tags:{building:'yes'},geometry}],
  update(camera){
   const near=camera.position.distanceTo(root.position)<griffithDetailRange;
   for(const m of detail)m.visible=near;
  },
  setNight(enabled){for(const [m,color] of materials)m.emissive.setHex(enabled?color:0);},
 };
}
