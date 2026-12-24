import {pierLayout} from './lax-pier-layout.js';
import plan from './data/lax-santa-monica-pier.json' with {type:'json'};

// Keep source arrays and model caches reusable outside the two affected tiles.
export function pierCityData(data){
 const replaced=new Set(plan.replacedFootprints);
 const tiles=new Set(['5:-7','6:-7']);
 return {...data,
  modelVariant(tile){return (tile.members||[tile]).some(t=>tiles.has(t.id))?'/smp1':'';},
  building(index,includeRings){
   const b=data.building(index,includeRings);
   return replaced.has(b.id)?{...b,height:0}:b;
  },
  *candidates(...args){for(const b of data.candidates(...args))if(!replaced.has(b.id))yield b;},
 };
}

// Bake local primitives directly into three opaque vertex-colour buffers. Each
// owns its material so city batching cannot move parts across visibility groups.
function batch(T,root,name,luminous=false){
 const positions=[],colors=[],indices=[],p=new T.Vector3(),color=new T.Color();
 const cube=new T.BoxGeometry(),pole=new T.CylinderGeometry(.5,.5,1,8);
 const matrix=new T.Matrix4(),q=new T.Quaternion(),up=new T.Vector3(0,1,0);
 function add(shape,paint,warp){
  color.set(paint);
  const start=positions.length/3,vertices=shape.attributes.position;
  for(let i=0;i<vertices.count;i++){
   p.fromBufferAttribute(vertices,i).applyMatrix4(matrix);
   warp?.(p);
   positions.push(p.x,p.y,p.z);
   colors.push(color.r,color.g,color.b);
  }
  for(const i of shape.index.array)indices.push(start+i);
 }
 return {
  box(x,y,z,w,h,d,paint,yaw=0,warp){
   matrix.makeRotationY(-yaw).scale(p.set(w,h,d)).setPosition(x,y,z);
   add(cube,paint,warp);
  },
  post(x,bottom,z,top,width,paint){
   matrix.makeScale(width,top-bottom,width).setPosition(x,(top+bottom)/2,z);
   add(pole,paint);
  },
  bar(a,b,width,paint){
   const delta=new T.Vector3().subVectors(b,a),length=delta.length();
   q.setFromUnitVectors(up,delta.normalize());
   matrix.compose(delta.addVectors(a,b).multiplyScalar(.5),q,p.set(width,length,width));
   add(cube,paint);
  },
  finish(){
   cube.dispose();pole.dispose();
   const geometry=new T.BufferGeometry();
   geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
   geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
   geometry.setIndex(indices);
   if(!luminous)geometry.computeVertexNormals();
   const material=luminous?new T.MeshBasicMaterial({vertexColors:true}):new T.MeshStandardMaterial({vertexColors:true,roughness:.81});
   const mesh=new T.Mesh(geometry,material);
   material.name=mesh.name=name;
   root.add(mesh);
   return mesh;
  },
 };
}

const ivory='#f5ead6',steel='#375266',wood='#84573b',teal='#248998',gold='#ffbc3e',red='#e03838';
const warm='#ffc977',aqua='#38edff',pink='#ff3275',blue='#426aff';
const tau=Math.PI*2;

function boardwalk({T,layout,main,trim,light,bulb}){
 const {panels,level}=layout,V=(...a)=>new T.Vector3(...a);
 function railing(a,b,l,r){
  const n=Math.ceil(Math.hypot(b-a,r-l)/2.8);
  let prev;
  for(let i=0;i<=n;i++){
   const x=a+(b-a)*i/n,z=l+(r-l)*i/n,y=level(x),top=V(x,y+1.1,z);
   trim.box(x,y+.55,z,.12,1.1,.12,ivory);
   if(prev){
    main.bar(prev,top,.16,ivory);
    trim.bar(prev.clone().add(V(0,-.52,0)),top.clone().add(V(0,-.52,0)),.09,teal);
   }
   if(i%7===3){
    main.post(x,y,z,y+4.1,.16,steel);
    main.box(x,y+4.58,z,.75,.14,.75,teal);
    light.box(x,y+4.25,z,.49,.54,.49,warm);
    bulb(x,y+4.25,z,warm);
   }
   prev=top;
  }
 }
 // Split edges at every adjoining panel so rails never partition the deck.
 function edge(from,to,fixed,across,side){
  let spans=[[from,to]];
  for(const o of panels){
   const [a,b,l,r]=across?[o.l,o.r,o.a,o.b]:[o.a,o.b,o.l,o.r];
   if((side>0?l:r)!==fixed)continue;
   spans=spans.flatMap(([x,y])=>[[x,Math.min(y,a)],[Math.max(x,b),y]].filter(([p,q])=>p<q));
  }
  for(const [x,y] of spans)across?railing(fixed,fixed,x,y):railing(x,y,fixed,fixed);
 }
 for(const {a,b,l,r,rows} of panels){
  const ramp=a===panels[0].a;
  const warp=p=>{p.y+=level(p.x);};
  const slab=(z,w,y,h,color)=>main.box((a+b)/2,y,z,b-a,h,w,color,0,warp);
  slab((l+r)/2,r-l,-.32,.64,ramp?'#a49d92':'#bf956d');
  if(ramp){
   slab(l+1.6,3,.09,.18,ivory);
   slab(27,.16,.025,.05,gold);
   main.box(a+1,level(a)-2,26,2,4,12,'#96887b');
  }
  for(const z of [l+.45,r-.45])slab(z,.43,-.84,.42,wood);
  for(const [i,{u,top,piles}] of rows.entries()){
   main.box(u,top,(l+r)/2,.52,.52,r-l,'#593d31');
   for(const {v,bottom} of piles){
    main.post(u,bottom,v,top,ramp?1:.51,i%3?'#866d55':'#776050');
   }
   if(i&&i%2&&top-piles[0].bottom>5){
    for(const z of [l+1,r-1]){
     const x=rows[i-1].u;
     trim.bar(V(u,top-3.2,z),V(x,top,z),.23,wood);
     trim.bar(V(u,top,z),V(x,top-3.2,z),.23,wood);
    }
   }
  }
  edge(a,b,l,false,-1);edge(a,b,r,false,1);
  if(!ramp)edge(l,r,a,true,-1);
  edge(l,r,b,true,1);
 }
 const x=panels[0].a+3,y=level(x);
 for(const z of [20,32])main.post(x,y,z,y+4.8,.45,teal);
 for(let i=-6;i<6;i++){
  const arch=j=>V(x,y+5.6-.03*j*j,26+j);
  main.bar(arch(i),arch(i+1),.84,teal);
  light.box(x-.45,arch(i).y,26+i+.4,.12,.3,.55,warm);
 }
}

function buildings({layout,main,trim,light,bulb}){
 for(const {name,u,v,w,d,base,top,wall,roof} of layout.buildings){
  const ornate=name==='Looff Hippodrome',eave=top-(ornate?4:1);
  main.box(u,(eave+base)/2,v,w,eave-base,d,wall);
  main.box(u,eave,v,w+.65,.32,d+.65,ivory);
  main.box(u,eave+.34,v,w+.38,.4,d+.38,roof);
  if(ornate){
   for(const dx of [-13,13])for(const dz of [-13,13]){
    main.post(u+dx,base,v+dz,eave+1.5,5,ivory);
    for(let i=0;i<4;i++)main.post(u+dx,eave+1.5+i*.6,v+dz,eave+2.1+i*.6,5-i,roof);
   }
   for(let i=0;i<5;i++)main.box(u,eave+.85+i*.67,v,24-i*3,.7,24-i*3,roof);
  }else{
   for(let i=-1;i<=1;i+=2)trim.box(u+i*w*.23,eave+.75,v,1.8,.46,1.6,'#9d9993');
  }
  for(let i=0;i<4;i++){
   const along=i<2,side=i%2?1:-1,length=along?w:d;
   const face=(part,t,offset,y,width,height,depth,color)=>{
    const normal=side*((along?d:w)/2+offset);
    part.box(u+(along?t:normal),y,v+(along?normal:t),along?width:depth,height,along?depth:width,color);
   };
   const n=Math.max(1,Math.floor(length/3));
   for(let j=0;j<n;j++){
    const t=length*((j+.5)/n-.5);
    face(main,t,.06,eave-1.95,2.15,1.65,.16,'#284756');
    face(light,t,.16,eave-1.88,1.83,1.19,.07,j%4?warm:'#ffecbb');
    face(trim,t,.21,eave-1.88,.1,1.3,.08,ivory);
    face(trim,t,.53,eave-.83,length/n-.03,.24,1.12,j%2?ivory:roof);
   }
   face(light,0,.39,eave,length,.12,.12,warm);
   if(length>12)for(const sign of [-1,1]){
    const t=sign*length*.4;
    bulb(u+(along?t:side*(w/2+.6)),eave,v+(along?side*(d/2+.6):t),warm);
   }
  }
 }
 // Painted stalls and parked cars on the broad south apron.
 for(const u of [1,18,35,56,88,105,125,145]){
  for(let i=0;i<9;i++){
   const x=u+Math.sin(i)*.25,z=-55+i*3,y=layout.level(x);
   if((i+u)%4===0)continue;
   main.box(x,y+.59,z,4.3,1.05,1.9,[ivory,red,steel,'#84969f','#46516c'][(i+u)%5]);
   main.box(x,y+1.23,z,2.6,.52,1.7,'#404957');
   trim.box(x,y+1.52,z,2.2,.12,1.7,ivory);
  }
 }
}

function pacificWheel({T,layout,main,trim,light,bulb}){
 const {u,v,hub,radius:r,yaw,gondolas}=layout.wheel,y=layout.deck+hub;
 const c=Math.cos(yaw),s=Math.sin(yaw);
 const local=(x,h,z)=>new T.Vector3(u+c*x-s*z,y+h,v+s*x+c*z);
 const rim=(a,d,z)=>local(d*Math.cos(a),d*Math.sin(a),z);
 main.box(u,layout.deck+.6,v,22,1.2,9,teal,yaw);
 for(const side of [-1,1]){
  const center=local(0,0,side*2);
  for(const foot of [-8,8])main.bar(local(foot,-hub,side*4),center,.77,ivory);
  for(let i=0;i<gondolas;i++){
   const a=tau*i/gondolas,b=tau*(i+1)/gondolas,z=side*1.35;
   const p=rim(a,r,z),q=rim(b,r,z),inner=rim(a,r-1.5,z);
   main.bar(p,q,.31,ivory);
   main.bar(center,p,.19,ivory);
   trim.bar(inner,rim(b,r-1.5,z),.15,ivory);
   trim.bar(inner,q,.12,ivory);
   const f=side*1.64;
   light.bar(rim(a,r,f),rim(b,r,f),.24,aqua);
   light.bar(rim(a,1,f),rim(a,6,f),.26,i%2?blue:pink);
   light.bar(rim(a,6,f),rim(a,10,f),.28,i%2?aqua:gold);
   light.bar(rim(a,10,f),rim(a,r,f),.29,i%2?pink:blue);
   bulb(...rim(a,r,f).toArray(),i%2?pink:aqua);
  }
 }
 main.bar(local(0,0,-2.8),local(0,0,2.8),2.2,gold);
 for(let i=0;i<gondolas;i++){
  const a=tau*i/gondolas,p=rim(a,r,0),color=[red,gold,'#fe782f',teal][i%4];
  main.bar(rim(a,r,-1.45),rim(a,r,1.45),.21,steel);
  main.post(p.x,p.y-2,p.z,p.y-1,2,color);
  main.post(p.x,p.y-1,p.z,p.y-.06,1.43,steel);
  main.post(p.x,p.y-.06,p.z,p.y+.23,2.12,gold);
 }
}

function westCoaster({T,layout,main,trim,light,bulb}){
 const {deck,track}=layout,V=T.Vector3;
 const path=new T.CatmullRomCurve3(track.map(([x,y,z])=>new V(x,y+deck,z)),true);
 const n=320,rails=[[],[]];
 for(let i=0;i<n;i++){
  const t=i/n,p=path.getPointAt(t),tangent=path.getTangentAt(t);
  const cross=new V(tangent.z,0,-tangent.x).normalize();
  for(let k=0;k<2;k++)rails[k].push(p.clone().addScaledVector(cross,k? .68:-.68));
  if(i%2===0)trim.bar(rails[0][i],rails[1][i],.17,'#ea4a28');
  if(i%6===0){
   main.post(p.x,deck,p.z,p.y-.1,.49,teal);
   main.bar(rails[0][i],rails[1][i],.38,red);
   if(p.y>deck+8){
    const foot=p.clone().addScaledVector(cross,i%12?2.3:-2.3);
    foot.y=deck;
    main.bar(foot,p,.31,teal);
   }
   bulb(p.x,p.y+.21,p.z,gold);
  }
 }
 for(const rail of rails)for(let i=0;i<n;i++){
  const a=rail[i],b=rail[(i+1)%n];
  main.bar(a,b,.33,'#cf3422');
  const lift=new V(0,.22,0);
  light.bar(a.clone().add(lift),b.clone().add(lift),.16,gold);
 }
 for(const x of [171,269]){
  const z=x===171?-37:-28;
  main.post(x,deck,z,deck+1,13,red);
  main.post(x,deck+1,z,deck+5,1.4,gold);
  for(let i=0;i<8;i++){
   const end=new V(x+5*Math.sin(i*tau/8),deck+2,z+5*Math.cos(i*tau/8));
   main.bar(new V(x,deck+3,z),end,.4,ivory);
   main.box(end.x,end.y,end.z,2,1,1.6,i%2?gold:teal);
  }
 }
}

export function buildSantaMonicaPier({THREE:T,group,airport,project,heightAt}){
 const layout=pierLayout({project,heightAt,elevationM:airport.elevationM});
 const root=new T.Group();
 root.name='Santa Monica Pier';
 root.position.set(layout.origin.x,0,layout.origin.z);
 root.rotation.y=-layout.angle;
 group.add(root);
 const main=batch(T,root,'Pier structure'),trim=batch(T,root,'Pier detailing');
 const light=batch(T,root,'Pier lighting',true),positions=[],colors=[];
 function bulb(x,y,z,color){
  positions.push(x,y,z);
  colors.push(...new T.Color(color).toArray());
 }
 const parts={T,layout,main,trim,light,bulb};
 boardwalk(parts);
 buildings(parts);
 pacificWheel(parts);
 westCoaster(parts);
 const body=main.finish(),details=trim.finish(),lamps=light.finish();
 const geometry=new T.BufferGeometry();
 geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
 geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
 const glow=new T.PointsMaterial({size:4,transparent:true,depthWrite:false,blending:T.AdditiveBlending,vertexColors:true});
 glow.onBeforeCompile=shader=>{
  shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',
   'diffuseColor.a *= pow(max(0.,1.-2.*length(gl_PointCoord-.5)),2.);\n#include <opaque_fragment>');
 };
 const halos=new T.Points(geometry,glow);
 root.add(halos);
 function setNight(on){lamps.visible=halos.visible=on;}
 setNight(false);
 lamps.material.color.setScalar(4);
 // Only thin braces, mullions, ties and intermediate rails switch. Keep the
 // deck, piles, silhouettes and lights continuously depth-tested in one copy.
 const {x,z}=layout.point(218,-12);
 const stats={triangles:[body,details,lamps].reduce((sum,m)=>sum+m.geometry.index.count/3,0),
  piles:layout.panels.reduce((sum,p)=>sum+p.rows.reduce((n,r)=>n+r.piles.length,0),0),near:true};
 return {root,stats,setNight,wheel:layout.obstacles.find(o=>o.name==='Pacific Wheel'),update(camera){
  const p=camera.position,d=Math.hypot(p.x-x,p.y-layout.deck,p.z-z);
  stats.near=details.visible=d<(details.visible?690:640);
 }};
}
