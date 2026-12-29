import {gateBoards} from './jfk-panels.js';

const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const key=p=>p.x+','+p.z;

// OSM ways may be drawn in either direction, split at a swivel, or share
// a fixed pier. A swivel is not a second aircraft door.
export function buildJfkBridges({THREE,root,features,terminals,ring,terrainHeight,box,beam,silver,dark,white,equipment}){
 const gates=new Map(),stands=[],degree=new Map(),ways=[];
 for(const f of features){
  const type=f.tags?.aeroway;
  if(type==='gate'&&f.geometry.length&&/^[AB]?\d{1,3}[AB]?$/.test(f.tags.ref)){
   gates.set(key(ring(f.geometry)[0]),f);
  }
  if(type==='parking_position'&&f.geometry.length>=2&&f.tags.ref){
   const p=ring(f.geometry);
   stands.push({id:f.id,ref:f.tags.ref,nose:p.at(-1),approach:p[0]});
  }
  if(type!=='jet_bridge'||f.geometry.length<2)continue;
  const p=ring(f.geometry);
  ways.push({p,id:f.id});
  p.forEach((q,i)=>{
   const k=key(q);
   degree.set(k,(degree.get(k)||0)+(i===0||i===p.length-1?1:2));
  });
 }
 const walls=terminals.map(f=>ring(f.geometry));
 const anchors=new Set(walls.flat().map(key));
 const boards=gateBoards(THREE),caps=new Set(),posts=new Set();
 const rubber=new THREE.MeshStandardMaterial({color:0x21272b});
 const hinge=new THREE.CylinderGeometry(1.73,1.73,2.96,12);
 const wheel=new THREE.CylinderGeometry(.47,.47,.36,12);
 let count=0;
 function support(q,deck,angle,id,mobile=false){
  if(posts.has(key(q)))return;
  posts.add(key(q));
  const ground=terrainHeight(q.x,q.z);
  const base=ground+(mobile ? .47 : .22);
  const mount=box(2.2,.3,mobile ? .42 : 1.4,dark,q.x,base-(mobile ? .15 : .3),q.z);
  mount.name=mobile?'JFK-bridge-axle':'JFK-bridge-foot';
  mount.userData.sourceId=id;
  mount.rotation.y=angle;
  for(const side of [-.72,.72]){
   const x=q.x+Math.cos(angle)*side,z=q.z-Math.sin(angle)*side;
   box(.38,deck-base-.2,.48,equipment,x,base,z).rotation.y=angle;
   if(mobile){
    const roller=new THREE.Mesh(wheel,rubber);
    roller.name='JFK-bridge-wheel';
    roller.rotation.set(0,angle,Math.PI/2,'YXZ');
    roller.position.set(x,ground+.47,z);root.add(roller);
    box(.55,.86,.64,silver,x,ground+.78,z).rotation.y=angle;
   }
  }
  box(2.85,.2,.84,dark,q.x,deck-.2,q.z).rotation.y=angle;
 }
 function placard(gate,end,at,deck){
  if(!gate)return;
  // Gate references repeat at JFK. Require a matching parking lead-in
  // within this bridge's reach, not just the same number at another terminal.
  const stand=stands.filter(s=>s.ref===gate.tags.ref&&distance(end,s.nose)<40)
   .sort((a,b)=>distance(end,a.nose)-distance(end,b.nose))[0];
  if(!stand)return;
  const ref=gate.tags.ref,angle=Math.atan2(stand.approach.x-stand.nose.x,stand.approach.z-stand.nose.z);
  const face=boards.face(ref);
  face.userData={gate:gate.id,stand:stand.id};
  face.rotation.y=angle;
  face.position.set(at.x,deck+3.17,at.z);
  root.add(face);
  box(.22,.28,.18,dark,at.x,deck+2.84,at.z).rotation.y=angle;
  box(Math.max(1.85,ref.length*1.25)+.17,2.16,.16,dark,at.x,deck+3.09,at.z).rotation.y=angle;
 }
 for(const {p,id} of ways){
  if(p.length<2)continue;
  const first=key(p[0]),last=key(p.at(-1));
  const branch=degree.get(last)>1&&degree.get(first)===1&&!gates.has(first);
  if(anchors.has(last)||gates.has(last)||(branch&&!anchors.has(first)))p.reverse();
  // This T5 way begins out on the apron. Complete only its missing fixed
  // section, along the original centreline back to the source wall.
  if(id==='way/1010408720'){
   const a=p[0],dx=a.x-p[1].x,dz=a.z-p[1].z;
   const wall=walls[terminals.findIndex(f=>f.id==='way/284907689')];
   for(let j=0;j<wall?.length;j++){
    const u=wall[j],v=wall[(j+1)%wall.length],ex=v.x-u.x,ez=v.z-u.z;
    const det=dx*ez-dz*ex;
    if(Math.abs(det)<1e-6)continue;
    const t=((u.x-a.x)*ez-(u.z-a.z)*ex)/det;
    const r=((u.x-a.x)*dz-(u.z-a.z)*dx)/det;
    if(t>0&&t*Math.hypot(dx,dz)<15&&r>=0&&r<=1){
     p.unshift({x:a.x+t*dx,z:a.z+t*dz});break;
    }
   }
  }
  const deck=terrainHeight(p[0].x,p[0].z)+3.65;
  const end=p.at(-1),gate=gates.get(key(p[0]));
  for(let i=1;i<p.length;i++){
   const a=p[i-1],b=p[i],length=distance(a,b);
   if(length<.01)continue;
   const angle=Math.atan2(b.x-a.x,b.z-a.z),dx=(b.x-a.x)/length,dz=(b.z-a.z)/length;
   const back=d=>({x:b.x-dx*d,z:b.z-dz*d});
   const tip=i===p.length-1&&degree.get(key(b))===1&&!anchors.has(key(b));
   const boot=tip?Math.min(length*.75,1.75):0;
   const stop=back(boot);
   beam(a,stop,3.16,.24,dark,deck);
   beam(a,stop,2.92,2.46,equipment,deck+.24);
   beam(a,stop,3.16,.2,silver,deck+2.7);
   for(let j=3;j<length-boot-.5;j+=3){
    const q=back(j+boot);
    box(3,2.46,.105,white,q.x,deck+.24,q.z).rotation.y=angle;
   }
   if(tip){
    // Retracted rubber canopy ends at the original door anchor. All ribs
    // and the bearing yoke sit behind that plane, clear of the lead-in.
    const canopy=beam(stop,b,2.74,2.55,rubber,deck+.08);
    canopy.name='JFK-bridge-boot';
    canopy.userData.sourceId=id;
    for(let j=0;j<4;j++){
     const q=back(boot*(j+.5)/4);
     box(2.98,2.8,boot*.09,dark,q.x,deck,q.z).rotation.y=angle;
    }
    const q=back(Math.min(length,boot+1.35));
    support(q,deck,angle,id,true);
    placard(gate,end,q,deck);
   }else if(!caps.has(key(b))){
    caps.add(key(b));
    const hub=new THREE.Mesh(hinge,silver);
    // Keep the turntable behind short final stubs, leaving the folds visible.
    const centre=i===p.length-2&&distance(b,end)<3.4&&length>4?back(1.2):b;
    hub.position.set(centre.x,deck+1.48,centre.z);root.add(hub);
    if(length>4&&distance(b,end)>5)support(b,deck,angle,id);
   }
   count++;
  }
 }
 return {count,signs:boards.material};
}
