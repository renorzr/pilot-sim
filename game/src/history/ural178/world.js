import {createWaterWake} from '../water-wake.js';
import {airfield} from './airfield.js';
import {harvest} from './harvest.js';
import {floodplainMaterial,drawBanks} from './ground.js';
import {section,RIVER_OFFSET} from './floodplain.js';
import {cropTrail,eventEffects} from './effects.js';
import * as T from 'three';
import {surfaceDepth,GROUND_LAYERS} from '../../airports/ground-layers.js';

// Mipmapped, deterministic soil and leaf variation at close range.
function grain(){
 const size=256,pixels=new Uint8Array(size*size*4);
 let seed=2019;
 for(let i=0;i<pixels.length;i+=4){
  seed=(Math.imul(seed,1664525)+1013904223)>>>0;
  const c=138+(seed>>>26)+Math.round(21*Math.sin(i*.042)*Math.cos((i>>10)*.5));
  pixels.set([c,c,c,255],i);
 }
 const map=new T.DataTexture(pixels,size,size);
 map.wrapS=map.wrapT=T.RepeatWrapping;
 map.generateMipmaps=true;map.minFilter=T.LinearMipmapLinearFilter;map.magFilter=T.LinearFilter;map.needsUpdate=true;
 return map;
}

// Quads in chart metres. Offset only paint and surface finishes in the depth
// buffer so runway, embankment and ditch vertices stay on the physical ground.
function batch(scene,name,heightAt,order=0,options={}){
 const positions=[],colors=[],uv=[],indices=[],color=new T.Color();
 function quad(points,tint,scale=25){
  color.set(tint);
  const i=positions.length/3;
  for(const [x,s,h=0,u=x/scale,v=s/scale] of points){
   positions.push(x,heightAt(x,-s)+h,-s);
   colors.push(color.r,color.g,color.b);
   uv.push(u,v);
  }
  indices.push(i,i+1,i+2,i,i+2,i+3);
 }
 function rect(x,u,s,v,tint,h=0){
  quad([[x,s,h],[u,s,h],[u,v,h],[x,v,h]],tint);
 }
 function finish(){
  const g=new T.BufferGeometry();
  for(const [key,array,n] of [['position',positions,3],['color',colors,3],['uv',uv,2]])
   g.setAttribute(key,new T.Float32BufferAttribute(array,n));
  g.setIndex(indices);g.computeVertexNormals();
  const {diffuse,...finish}=options;
  const Material=diffuse?T.MeshLambertMaterial:T.MeshStandardMaterial;
  const m=new Material({vertexColors:true,...(diffuse?{}:{roughness:.94}),side:T.DoubleSide,
   ...(order?surfaceDepth(order*3):{}),...finish});
  const mesh=new T.Mesh(g,m);
  mesh.name=name;mesh.receiveShadow=true;mesh.renderOrder=order;
  scene.add(mesh);
  return mesh;
 }
 return {quad,rect,finish};
}
function land(scene,airport){
 const {data,scenery}=airport,{plain}=scenery;
 const {heightAt,stations}=scenery,{field,embankment,river}=data;
 const [l,r,start,end]=field.bounds;
 const [west,east]=field.ditchEnds??[l,r],[from,to]=embankment.span??[-3500,3500];
 const ground=batch(scene,'shared-DEM-terrain',heightAt,0,{map:grain(),diffuse:!!plain});
 const cuts=(...values)=>[...new Set(values)].sort((a,b)=>a-b);
 const {widthM:width,lengthM:length}=data.runways[0],edge=width/2;
 let xs=cuts(west,west+10,east-10,east,from-100,from,to,to+100,-edge,edge,-14000,-3600,-3500,l,l+10,r-10,r,3500,3600,14000,
  ...Array.from({length:105},(_,i)=>i*75-3900));
 let ss=cuts(...stations,...Array.from({length:189},(_,i)=>-1500+i*75));
 if(scenery.region){
  const lattice=(start,n)=>Array.from({length:n+1},(_,i)=>start+i*250);
  const [x,a,b,w]=data.bridge;
  xs=cuts(...xs.filter(t=>Math.abs(t)<5000),...lattice(-5000,40),x-w,x-w/2,x+w/2,x+w);
  ss=cuts(...ss.filter(t=>t>-5000&&t<15000),...lattice(-5000,80),a-100,a,b,b+100);
 }
 const palette=[0x869749,0x8a9847,0x959853,0x738b49,0x7a8d45,0xa89a62,0x837f4a];
 for(let j=1;j<ss.length;j++)for(let i=1;i<xs.length;i++){
  const x=xs[i-1],u=xs[i],s=ss[j-1],v=ss[j];
  // Cut out the concrete footprint. Coplanar triangles with different
  // tessellations cannot share a reliable depth after Earth curvature.
  if(x>=-edge&&u<=edge&&s>=0&&v<=length)continue;
  let color=v<=4675?0x819052:palette[(Math.floor((x+14000)/385)*5+Math.floor(s/420)*3)%palette.length];
  if(s>=start&&v<=end&&x>=l&&u<=r)color=0x625033;
  if(Math.abs((s+v)/2-embankment.station)<=embankment.width/2&&x>=-3500&&u<=3500)color=0x69665a;
  if(plain)color=0xffffff;
  if(scenery.region&&(x<-2750||u>4000||s<-2250||v>10750)){
   // The extra chart cuts make rectangular cells inside a DEM square.
   // Preserve its diagonal when a cut would otherwise cross the crease.
   const step=scenery.region.step,diagonal=(Math.floor(x/step)-Math.floor(s/step))*step;
   if(x-v<diagonal&&u-s>diagonal){
    const points=[[x,s],[u,s],[u,v],[x,v]];
    for(const side of [-1,1]){
     const poly=[];
     for(let k=0;k<4;k++){
      const a=points[k],b=points[(k+1)%4];
      const p=a[0]-a[1]-diagonal,q=b[0]-b[1]-diagonal;
      if(p*side>=0)poly.push(a);
      if(p*q<0)poly.push(a.map((t,j)=>t+(b[j]-t)*p/(p-q)));
     }
     for(let k=2;k<poly.length;k++)ground.quad([poly[0],poly[k-1],poly[k],poly[k]],color);
    }
    continue;
   }
  }
  ground.rect(x,u,s,v,color);
 }
 const terrain=ground.finish();
 if(plain)floodplainMaterial(terrain,airport);
 const water=batch(scene,'Moskva and drainage',heightAt,1,{roughness:.38});
 if(plain)drawBanks(water,plain,!!scenery.region);
 else for(let i=1;i<river.length;i++){
  const [x,s]=river[i-1],[u,v]=river[i];
  const breaks=[s,...ss.filter(t=>s<t&&t<v),v];
  const at=t=>x+(u-x)*(t-s)/(v-s);
  for(let j=1;j<breaks.length;j++){
   const a=breaks[j-1],b=breaks[j];
   water.quad([[at(a)-65,a],[at(a)+65,a],[at(b)+65,b],[at(b)-65,b]],0x395752);
  }
 }
 const half=field.ditchWidth/2-1;
 for(let x=west+10;x<east-10;x+=50)water.rect(x,Math.min(x+50,east-10),field.ditchStation-half,field.ditchStation+half,0x46594b);
 water.finish().position.y=RIVER_OFFSET;
 if(scenery.region)return terrain;
 const paving=batch(scene,'taxiways and roads',heightAt,1);
 for(const list of [data.pavements,data.roads])for(const [from,s,u,v,w] of list){
  const x=from===0&&s===v&&s>0&&s<length?edge:from;
  const distance=Math.hypot(u-x,v-s),dx=(v-s)*w/(2*distance),ds=(x-u)*w/(2*distance);
  const n=Math.ceil(distance/35);
  const sidePoint=(t,k)=>[x+t*(u-x)+k*dx,s+t*(v-s)+k*ds];
  for(let i=0;i<n;i++)paving.quad([sidePoint(i/n,-1),sidePoint(i/n,1),sidePoint((i+1)/n,1),sidePoint((i+1)/n,-1)],
   list===data.roads?0x827767:0x929187);
 }
 if(plain){
  paving.rect(from,to,embankment.station-4.5,embankment.station+4.5,0x736d62);
  const lines=batch(scene,'apron guidance',heightAt,2);
  for(let s=-700;s<4460;s+=20)lines.rect(216.8,217.2,s,s+20,0xf6c74c,.055);
  for(let s=-623;s<36;s+=61){
   lines.rect(217,380,s,s+.38,0xedc34a,.055);
   lines.rect(379,380,s-6,s+6,0xe9e5cc,.055);
   for(const side of [-24,24])lines.rect(298,396,s+side,s+side+.6,0xe4decd,.055);
  }
  lines.finish();
 }
 paving.finish().position.y=GROUND_LAYERS.road;
 return terrain;
}

function runway(scene,{runway,scenery}){
 const {length,width}=runway,edge=width/2;
 const strip=batch(scene,'12/30',scenery.heightAt,2,{color:0x888886});
 const paint=batch(scene,'runway paint',scenery.heightAt,3);
 const white=0xf4f1db;
 const lamps=batch(scene,'inset runway lights',scenery.heightAt,4,{emissive:0xffedbb,emissiveIntensity:1.6});
 for(let s=0;s<=length;s+=15){
  lamps.rect(-.16,.16,s,s+.32,white,.012);
  if(s%60===0)for(const x of [-34.8,34.8])lamps.rect(x-.15,x+.15,s,s+.32,white,.012);
 }
 lamps.finish();
 for(let s=0;s<length;s+=10){
  for(let x=-edge;x<edge;x+=5){
   const k=Math.round(214+8*Math.sin(x*41+s*87)-26*Math.exp(-((Math.abs(x+2.5)-5)**2)/6));
   strip.rect(x,x+5,s,s+10,k*0x010101);
  }
  paint.rect(-edge,edge,s,s+.04,0x55554e);
 }
 for(let s=0;s<length;s+=50)for(let x=-edge;x<=edge;x+=5)
  paint.rect(x,x+.04,s,s+50,0x55554e);
 for(let s=150;s<length-155;s+=60)paint.rect(-.55,.55,s,s+30,white);
 for(const sign of [-1,1]){
  const mark=(x,s,w,d)=>paint.rect(sign*(x-w/2),sign*(x+w/2),sign>0?s:length-s,sign>0?s+d:length-s-d,white,.008);
  for(let s=0;s<length;s+=50)mark(34,s,.9,50);
  mark(0,1,width,2);
  for(let i=0;i<8;i++)for(const k of [-1,1])mark(k*(3+i*4),7,1.9,30);
  for(const k of [-1,1]){
   mark(k*14,390,6,55);
   for(const s of [150,300,600,750,900])for(let i=0;i<(s<390?3:s<750?2:1);i++)mark(k*(11+i*3),s,1.8,23);
  }
  // Threshold designators, read from the respective approach.
  for(const [x,digit] of [[-6,sign>0?'1':'3'],[6,sign>0?'2':'0']]){
   const segments=[[0,0,8,3],[0,14,8,3],[0,28,8,3],[-3,0,2,16],[3,0,2,16],[-3,15,2,16],[3,15,2,16]];
   for(const i of ['023456','46','01236','01246'][digit]){
    const [a,b,w,d]=segments[i];mark(x+a,60+b,w,d);
   }
  }
 }
 paint.finish();
 return strip.finish().material;
}

// Repeating transparent leaf silhouettes on the sides of planted rows.
function foliage(){
 const w=256,h=128,p=new Uint8Array(w*h*4);
 function stroke(x,y,r,c){
  for(let i=-r;i<=r;i++)if(y>=0&&y<h)p.set([c,Math.min(255,c+22),66,255],4*(y*w+((x+i+w)%w)));
 }
 for(let i=0;i<16;i++){
  const x=8+i*16,top=Math.floor(117+10*Math.sin(i*99));
  for(let y=0;y<=top;y++)stroke(x,y,1,y+85);
  for(let j=0;j<10;j++)for(let t=0;t<25;t++)
   stroke(x+(j%2?1:-1)*t,Math.floor(top-14-j*9+12*Math.sin(t/7)),t<19?2:0,172-j*9);
 }
 const map=new T.DataTexture(p,w,h);
 map.wrapS=T.RepeatWrapping;map.magFilter=T.LinearFilter;map.generateMipmaps=true;map.minFilter=T.LinearMipmapLinearFilter;
 map.needsUpdate=true;return map;
}
function corn(scene,{data:{field:f},scenery:{heightAt}}){
 const [l,r,start,end]=f.bounds,h=f.cropHeight,half=f.ditchWidth/2;
 const rows=batch(scene,'maize rows',heightAt,0,{map:foliage(),alphaTest:.38});
 const margins=batch(scene,'maize edges',heightAt,0,{map:foliage(),alphaTest:.38});
 const tops=batch(scene,'maize canopy',heightAt,0,{map:grain()});
 for(const [a,b] of [[start,f.ditchStation-half-2],[f.ditchStation+half,end]]){
  for(let x=l;x<r;x+=2){
   const tint=Math.sin(x*23)>.35?0x748b36:0x647e2e;
   for(let s=a;s<b;s+=65){
    const end=Math.min(s+65,b),y=h-.35+.08*Math.sin(x*39);
    tops.quad([[x,s,y-.2],[x+1,s,y],[x+1,end,y],[x,end,y-.2]],tint,6);
    tops.quad([[x+1,s,y],[x+2,s,y-.2],[x+2,end,y-.2],[x+1,end,y]],tint,6);
   }
   rows.quad([[x,a,0,0,0],[x,b,0,(b-a)/7,0],[x,b,h,(b-a)/7,1],[x,a,h,0,1]],0x88a33b);
  }
  for(const s of [a,b])margins.quad([[l,s,0,0,0],[r,s,0,(r-l)/7,0],[r,s,h,(r-l)/7,1],[l,s,h,0,1]],0x88a33b);
 }
 const detail=rows.finish(),trail=cropTrail(scene,[tops.finish(),detail,margins.finish()],f,heightAt);
 // Beyond the near rows only the canopy and field edges are visible.
 // Each ditch side has the same number of rows in the index buffer.
 const count=(r-l)/2;
 const indices=detail.geometry.index;
 const original=indices.array.slice();
 let column;
 return (track,camera)=>{
  trail(track);
  if(!camera)return;
  const i=Math.floor((camera.position.x-l)/32)*16;
  if(column===i)return;
  column=i;
  const first=Math.max(0,i-64),last=Math.min(count,i+80);
  const size=Math.max(0,last-first)*6;
  detail.geometry.setDrawRange(0,size*2);
  if(!size)return;
  for(const half of [0,1]){
   const from=(half*count+first)*6;
   indices.array.set(original.subarray(from,from+size),half*size);
  }
  indices.needsUpdate=true;
 };
}
// Folds and silhouettes follow the same piecewise linear field as the
// sampler. Keep the whole canopy resident. Row geometry extends beyond
// the shader fade, even when turning across a cell boundary.
function maize(scene,airport){
 const {data:{field:f},scenery:{heightAt}}=airport;
 const [l,r]=f.bounds,[west,east]=f.ditchEnds;
 const h=f.cropHeight,half=f.ditchWidth/2;
 const rows=batch(scene,'maize rows',heightAt,0,{diffuse:true,map:foliage(),alphaTest:.43});
 const rim=batch(scene,'maize edges',heightAt,0,{diffuse:true,map:foliage(),alphaTest:.43});
 const canopy=batch(scene,'maize canopy',heightAt,0,{diffuse:true,map:grain()});
 function curtain(mesh,x,s,u,v){
  const t=Math.hypot(u-x,v-s)/6;
  mesh.quad([[x,s,0,0,0],[u,v,0,t,0],[u,v,h,t,1],[x,s,h,0,1]],0x91a549);
 }
 const index=[];
 for(let x=l;x<r;x+=f.rowSpacing){
  const u=x+f.rowSpacing,[a,b]=section(f.sections,x),[c,d]=section(f.sections,u);
  const near=f.ditchStation-half-2,far=f.ditchStation+half;
  const spans=x>=west&&x<east?[[a,near,c,near],[far,b,far,d]]:[[a,b,c,d]];
  for(const [s,v,t,w] of spans){
   curtain(rows,x,s,x,v);
   curtain(rim,x,s,u,t);curtain(rim,u,w,x,v);
   const y=X=>h-.48+.12*Math.sin(X*71);
   const n=Math.max(1,Math.ceil((v-s)/100));
   for(let j=0;j<n;j++){
    const edge=k=>[[x,s+(v-s)*k/n,y(x)],[u,t+(w-t)*k/n,y(u)]];
    const [p,q]=edge(j),[m,o]=edge(j+1);
    canopy.quad([p,q,o,m],0x889848,9);
   }
  }
  index.push((index.at(-1)??0)+6*spans.length);
 }
 const top=canopy.finish(),detail=rows.finish(),margin=rim.finish();
 const trail=harvest(scene,[top,detail,margin],airport);
 return (track,camera,time,state)=>{
  trail(track,camera,time,state);
  if(!camera)return;
  const x=Math.floor((camera.position.x-l)/f.rowSpacing);
  const first=index[Math.min(index.length-1,x-56)]??0;
  const last=index[Math.min(index.length-1,x+56)]??0;
  detail.geometry.setDrawRange(first,last-first);
 };
}
function structures(scene,{solids,plain,region}){
 const boxes=[],crowns=[],roofs=[];
 for(const o of solids){
  const {id,cx,cz,width,depth,baseY,topY}=o,h=topY-baseY;
  const add=(list,w,d,y,t,c)=>list.push([cx,y+t/2,cz,w,t,d,c,id]);
  if(o.kind==='bridge'||o.kind==='pier'){
   add(boxes,width,depth,baseY,h,o.kind==='bridge'?0x655f57:0x99938a);
   continue;
  }
  if(id==='tower-shaft'){add(boxes,width,depth,baseY,h,0xeee9d8);continue;}
  if(region&&id==='tower'){
   add(boxes,width,depth,topY-6,6,0x2f5261);
   for(const y of [topY-6,topY-.7])add(boxes,width+.2,depth+.2,y,.7,0xe5e1d7);
   continue;
  }
  if(region&&id.startsWith('terminal')){
   add(boxes,width,depth,baseY,h,0x405967);
   for(let y=baseY+1;y<topY-1;y+=4)add(boxes,width+.3,depth+.3,y,.75,0xbfc7c7);
   for(let z=5;z<depth;z+=8)boxes.push([cx,baseY+h/2,cz-depth/2+z,width+.6,h,.65,0xd4d2c9,id+'-frame']);
   add(boxes,width+.8,depth+.8,topY-.8,.8,0xd3d2c6);
   continue;
  }
  if(o.kind==='tree'){
   add(boxes,1,1,baseY,h*.55,0x58422d);
   add(crowns,width,depth,baseY+h*.18,h*.82,[0x405b31,0x526e34,0x5e7639,0x324e31][boxes.length%4]);
  }else{
   const house=id.startsWith('house'),mast=width<15&&!house;
   if(plain&&house){
    const tone=[0x946851,0x605e55,0x55716b,0x803935,0x726351][boxes.length%5];
    add(boxes,width,depth,baseY,h*.77,0xc6b998);
    if(region)add(roofs,width,depth,baseY+h*.77,h*.23,tone);
    else for(let i=0;i<4;i++)add(boxes,width,depth*(1-i*.23),baseY+h*(.77+i*.0575),h*.0575,tone);
    continue;
   }
   if(plain&&!mast){
    for(let x=-width/2+3;x<width/2-1;x+=8){
     boxes.push([cx+x,baseY+h*.49,cz,1,h*.98,depth+.24,0xb1a999,id+'-pier']);
    }
    for(let z=-depth/2+8;z<depth/2-5;z+=14)
     boxes.push([cx,baseY+h*.38,cz+z,width+.15,h*.76,11,id.startsWith('hangar')?0x78878a:0x44616c,id+'-bay']);
   }
   add(boxes,width,depth,baseY,h,mast?0xb3523c:0xc2b9a1);
   add(boxes,width+.02,depth+.02,topY-.65,.65,house?0x874e37:0x51585a);
   if(!house)for(let y=topY-3;y>baseY+1;y-=4)
    add(boxes,width+.03,depth+.03,y,1.4,mast?0xeee4cf:0x405762);
  }
 }
 const parts=[[boxes,new T.BoxGeometry(),'structures'],[crowns,new T.SphereGeometry(.5,4,4),'crowns']];
 if(roofs.length){
  const roof=new T.BufferGeometry();
  roof.setAttribute('position',new T.Float32BufferAttribute([
   -.5,-.5,-.5,.5,-.5,-.5,-.5,-.5,.5,.5,-.5,.5,-.5,.5,0,.5,.5,0
  ],3));
  roof.setIndex([0,4,1,1,4,5,2,3,4,3,5,4,0,2,4,1,5,3]);
  roof.computeVertexNormals();
  parts.push([roofs,roof,'gable roofs']);
 }
 for(const [all,geo,name] of parts){
  // Split along the route to reject entire villages behind the camera.
  const cells=new Map();
  for(const item of all){
   const sector=region?Math.floor(item[0]/2000)+':'+Math.floor(item[2]/2000):plain?Math.floor(-item[2]/1250):0;
   if(!cells.has(sector))cells.set(sector,[]);
   cells.get(sector).push(item);
  }
  const material=new T.MeshStandardMaterial({roughness:1,flatShading:true});
  for(const items of cells.values()){
   const mesh=new T.InstancedMesh(geo,material,items.length);
   const matrix=new T.Matrix4(),color=new T.Color();
   mesh.name=name;mesh.castShadow=mesh.receiveShadow=true;
   mesh.userData.ids=items.map(([x,y,z,w,h,d,c,id],i)=>{
    mesh.setMatrixAt(i,matrix.makeScale(w,h,d).setPosition(x,y,z));
    mesh.setColorAt(i,color.set(c));return id;
   });
   scene.add(mesh);
  }
 }
}
export function buildWorld({scene,airport,asphalt}){
 const terrain=land(scene,airport),runwayMat=airport.scenery.region?airfield(scene,airport,asphalt):runway(scene,airport);
 const effects=eventEffects(scene,airport,airport.scenery.plain?maize(scene,airport):corn(scene,airport));
 structures(scene,airport.scenery);
 // The fixed sunlight covers the terminal only. Reuse the static shadow
 // map between camera cells unless the visible aircraft enters its volume.
 let lastCell;
 const {riverAt,heightAt}=airport.scenery;
 const wake=riverAt&&createWaterWake(scene,{waterAt:riverAt,current:{x:0,z:0},levelAt:(x,z)=>heightAt(x,z)+RIVER_OFFSET});
 function updateEvent(s,camera,renderer,visible,sampleState){
  if(wake&&s.aircraft)wake.update(s,{sampleState});
  effects(s,camera);
  if(!renderer)return;
  const cell=Math.floor(camera.position.x/150)+':'+Math.floor(camera.position.z/150);
  const moving=visible&&Math.abs(s.z-airport.viewCenter.z)<3200;
  renderer.shadowMap.autoUpdate=!!moving;
  if(lastCell!==cell)renderer.shadowMap.needsUpdate=true;
  lastCell=moving?null:cell;
 }
 return {terrain,runwayMat,updateEvent,papi:[]};
}
