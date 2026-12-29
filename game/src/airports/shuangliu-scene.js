import {towerLighting,towerTier} from './tower-lighting.js';
import{shuangliuBuildings}from'./shuangliu-buildings.js';
import{SHUANGLIU}from'./registry.js';
import{sceneryFrame}from'../regions/scenery-frame.js';
// Source-derived T1/T2 massing with original repeated facade/roof detail.
// All solid detail stays within the shared obstacle envelope.
export function buildShuangliuScenery({THREE,group,airport=SHUANGLIU}){
 const lighting=towerLighting(THREE);
 if(airport.baseAirportId){const root=new THREE.Group();root.name='Shuangliu-source-frame';root.matrixAutoUpdate=false;root.matrix.fromArray(sceneryFrame(SHUANGLIU,airport).elements);group.add(root);group=root;}
 const materials={wall:new THREE.MeshStandardMaterial({color:'#c8c9c3',roughness:.78}),roof:new THREE.MeshStandardMaterial({color:'#bcc6c9',metalness:.42,roughness:.48}),glass:new THREE.MeshStandardMaterial({color:'#355768',metalness:.48,roughness:.25}),steel:new THREE.MeshStandardMaterial({color:'#e3e0d4',metalness:.3,roughness:.53}),dark:new THREE.MeshStandardMaterial({color:'#656c6e',roughness:.8})},batches={};
 const boxes=(material,x,y,z,w,h,d,angle=0)=>{(batches[material]??=[]).push({x,y,z,w,h,d,angle});};
 for(const b of shuangliuBuildings()){
  if(b.tower){
   // The bounding centre of this L-shaped roof is over the courtyard.
   // Place the distant cab light on the elbow and the red lamps at the rim.
   const [a,,,d]=b.points;
   const elbow=b.id==='way/588616650';
   const x=elbow?(a.x+d.x)/2:b.cx,z=elbow?(a.z+d.z)/2:b.cz;
   const tower=new THREE.Group();
   tower.name='Shuangliu-source-terminal-'+b.id;
   group.add(tower);
   const tier=(lo,hi,material)=>towerTier(THREE,tower,b.points,x,z,lo,hi,material);
   const stem=tier(b.baseY,b.topY-7,materials.wall);
   const cab=tier(b.topY-7,b.topY-2,materials.glass);
   tier(b.topY-2,b.topY,materials.roof);
   const rim=(elbow?[0,1,2,5,6]:[0,5,10,14]).map(i=>b.points[i]);
   const {beacon}=lighting.add(SHUANGLIU.id,b.id,stem,[cab],b.topY,rim);
   group.add(beacon);
   continue;
  }
  const ring=b.points.slice(0,-1),shape=new THREE.Shape(ring.map(p=>new THREE.Vector2(p.x-b.cx,-(p.z-b.cz))));
  const geometry=new THREE.ExtrudeGeometry(shape,{depth:b.height,bevelEnabled:false});geometry.rotateX(-Math.PI/2);
  const mesh=new THREE.Mesh(geometry,materials.wall);mesh.position.set(b.cx,b.baseY,b.cz);mesh.name='Shuangliu-source-terminal-'+b.id;mesh.castShadow=mesh.receiveShadow=true;group.add(mesh);
  const rg=new THREE.ShapeGeometry(shape);rg.rotateX(-Math.PI/2);const cap=new THREE.Mesh(rg,materials.roof);cap.position.set(b.cx,b.topY+.025,b.cz);cap.name='Shuangliu-terminal-roof-'+b.id;cap.receiveShadow=true;group.add(cap);
  // Locate facade detail just inside the mapped outline so glass and mullions
  // never create an unmodelled collision wall on the ramp.
  for(let i=1;i<b.points.length;i++){
   const a=b.points[i-1],p=b.points[i],dx=p.x-a.x,dz=p.z-a.z,len=Math.hypot(dx,dz);if(len<5)continue;
   const angle=-Math.atan2(dz,dx),mx=(a.x+p.x)/2,mz=(a.z+p.z)/2;
   if(b.terminal){
    const floors=Array.from({length:Math.max(1,Math.floor((b.height-4)/5))},(_,k)=>5+k*5);
    for(const y of floors)boxes('glass',mx,y,mz,len,3.2,.14,angle);
    boxes('steel',mx,b.height-1.2,mz,len,.5,.65,angle);
    const count=Math.floor(len/9);for(let k=1;k<count;k++){const u=k/count;boxes('steel',a.x+dx*u,b.height/2,a.z+dz*u,.35,b.height,.35,angle);}
   }else if(b.hangar&&len>30){boxes('dark',mx,b.height*.43,mz,len*.78,b.height*.7,.12,angle);for(let k=1;k<Math.floor(len/12);k++){const u=k/Math.floor(len/12);boxes('steel',a.x+dx*u,b.height*.43,a.z+dz*u,.4,b.height*.7,.2,angle);}}
  }
  // Roof ribs and skylights follow interior cross-sections of the real outline.
  // Intersections clip every strip, including concave piers and courtyards.
  if(b.terminal){
   const step=b.width>300?14:10;
   for(let x=b.minX+step/2;x<b.maxX;x+=step){const hits=[];for(let i=1;i<b.points.length;i++){const a=b.points[i-1],p=b.points[i];if((a.x>x)!==(p.x>x))hits.push(a.z+(p.z-a.z)*(x-a.x)/(p.x-a.x));}hits.sort((a,b)=>a-b);
    for(let k=0;k+1<hits.length;k+=2){const length=hits[k+1]-hits[k]-2;if(length<3)continue;boxes('steel',x,b.topY-.1,(hits[k]+hits[k+1])/2,.45,.28,length);if(length>35&&Math.round(x/step)%3===0)boxes('glass',x+2,b.topY+.035,(hits[k]+hits[k+1])/2,2.5,.025,length*.58);}
   }
  }
 }
 const geometry=new THREE.BoxGeometry(1,1,1),dummy=new THREE.Object3D();
 for(const[key,items]of Object.entries(batches)){const mesh=new THREE.InstancedMesh(geometry,materials[key],items.length);mesh.name='Shuangliu-'+key+'-details';for(const[p,t]of items.entries()){dummy.position.set(t.x,t.y,t.z);dummy.rotation.set(0,t.angle,0);dummy.scale.set(t.w,t.h,t.d);dummy.updateMatrix();mesh.setMatrixAt(p,dummy.matrix);}mesh.castShadow=key==='steel';mesh.receiveShadow=true;group.add(mesh);}
 return{setNight:lighting.setNight,glass:materials.glass,excludeFeatureIds:shuangliuBuildings().map(b=>b.id)};
}
