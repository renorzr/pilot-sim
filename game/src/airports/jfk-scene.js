import {buildSiteTowers} from './tower-sites.js';
import {towerLighting} from './tower-lighting.js';
import {concoursePanels} from './jfk-panels.js';
import {buildJfkBridges} from './jfk-bridges.js';
import {GROUND_LAYERS as G,surfaceDepth,orderGroundPaint} from './ground-layers.js';

// Original exterior geometry anchored to the bundled OSM source plans. Heights,
// facade divisions, shell sections and roof bays are game visual estimates.
export function buildJfkScenery({THREE,group,project,terrainHeight=()=>0,features=[],materials={},airport}){
 const lighting=towerLighting(THREE);
 const root=new THREE.Group();root.name='KJFK-terminal-complex';group.add(root);
 const material=(name,color,extra={})=>materials[name]||new THREE.MeshStandardMaterial({color,roughness:.7,...extra});
 const silver=material('jfkSilver','#d0d3cf',{metalness:.28,roughness:.48,side:THREE.DoubleSide}),white=material('jfkWhite','#eee9da',{side:THREE.DoubleSide}),glass=material('jfkGlass','#36555c',{metalness:.42,roughness:.28,side:THREE.DoubleSide}),concrete=material('jfkConcrete','#aaa79c'),dark=material('jfkDark','#3b4a4e'),red=material('jfkRed','#a32b2c'),apron=material('jfkApron','#aeb0a8',surfaceDepth(1));
 const rooflight=material('jfkRooflight','#6f8d94',{metalness:.35,roughness:.38}),equipment=material('jfkEquipment','#9aa5a5');
 const {windows,lounge,cladding}=concoursePanels(THREE);
 const shadow=material('jfkReveal','#354350',{side:THREE.DoubleSide});
 const unit=new THREE.BoxGeometry(1,1,1),excluded=[];
 function box(w,h,d,mat,x,y,z,parent=root){const m=new THREE.Mesh(unit,mat);m.scale.set(w,h,d);m.position.set(x,y+h/2,z);parent.add(m);return m;}
 function beam(a,b,w,h,mat,y,parent=root){const m=box(w,h,Math.hypot(b.x-a.x,b.z-a.z),mat,(a.x+b.x)/2,y,(a.z+b.z)/2,parent);m.rotation.y=Math.atan2(b.x-a.x,b.z-a.z);return m;}
 function ring(coords){const p=coords.map(v=>project(v[0],v[1]));if(p.length>1&&Math.hypot(p[0].x-p.at(-1).x,p[0].z-p.at(-1).z)<.01)p.pop();return p;}
 function centroid(p){return{x:p.reduce((s,v)=>s+v.x,0)/p.length,z:p.reduce((s,v)=>s+v.z,0)/p.length};}
 function shape(f){return{p:ring(f.geometry),holes:(f.holes||[]).map(ring)};}
 function mesh(ps,mat,name){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(ps,3));g.computeVertexNormals();const m=new THREE.Mesh(g,mat);m.name=name;root.add(m);return m;}
 function upward(ps){const q=[];for(let i=0;i<ps.length;i+=9){const d=(ps[i+5]-ps[i+2])*(ps[i+6]-ps[i])-(ps[i+3]-ps[i])*(ps[i+8]-ps[i+2]);if(Math.abs(d)<1e-6)continue;for(const j of d>0?[0,3,6]:[0,6,3])q.push(ps[i+j],ps[i+j+1],ps[i+j+2]);}return q;}
 // Bisect only the longest edge. Adjacent faces (and the glazing below)
 // then sample the same roof curve, regardless of the opposite vertex.
 const span=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z),mid=(a,b)=>({x:(a.x+b.x)/2,z:(a.z+b.z)/2});
 const roofStep=35;
 function polygon(p,holes,mat,height,name,refine=false){
  const all=[...p,...holes.flat()],triangles=THREE.ShapeUtils.triangulateShape(p.map(v=>new THREE.Vector2(v.x,-v.z)),holes.map(h=>h.map(v=>new THREE.Vector2(v.x,-v.z)))),positions=[];
  function triangle(a,b,c){
   if(refine){
    const ab=span(a,b),bc=span(b,c),ca=span(c,a),longest=Math.max(ab,bc,ca);
    if(longest>roofStep){
     if(longest===bc)[a,b,c]=[b,c,a];
     else if(longest===ca)[a,b,c]=[c,a,b];
     const m=mid(a,b);
     triangle(a,m,c);triangle(m,b,c);return;
    }
   }
   for(const v of[a,b,c])positions.push(v.x,height(v),v.z);
  }
  for(const t of triangles)triangle(...t.map(i=>all[i]));return mesh(upward(positions),mat,name);
 }
 const terminals=features.filter(f=>f.tags?.aeroway==='terminal'&&f.geometry.length>=4&&!f.tags.construction&&!f.tags.proposed&&!/new terminal/i.test(f.tags.name||''));let terminalCount=0,twaCount=0;
 for(const f of features.filter(f=>f.tags?.aeroway==='apron'&&f.geometry.length>=4)){const{p,holes}=shape(f);polygon(p,holes,apron,v=>terrainHeight(v.x,v.z)+G.apron,'source-JFK-apron');}
 for(const f of terminals){
  const {p,holes}=shape(f),c=centroid(p),isT4=/Terminal 4/.test(f.tags.name||''),h=Math.min(32,parseFloat(f.tags.height)||15),base=terrainHeight(c.x,c.z);excluded.push(f.id);
  // Shallow repeating silver barrel bays distinguish T4's roof. Concourses
  // remain within their source plans; no simplified bounding-box roof crosses aprons.
  const roofAt=v=>base+h+(isT4?Math.sin((v.x-c.x)*.027)**2*2.7:1.1*Math.sin((v.z-c.z)*.025)**2);
  polygon(p,holes,silver,roofAt,'source-JFK-terminal-roof',isT4);
  // All bands share the source perimeter. Split the roof edge exactly as
  // polygon() does, then interpolate within each straight piece.
  const bands=new Map();
  function facade(a,b,offset){
   const length=span(a,b);
   if(isT4&&length>roofStep){
    const m=mid(a,b);
    facade(a,m,offset);facade(m,b,offset+length/2);return;
   }
   const yA=roofAt(a),yB=roofAt(b);
   function strip(name,mat,loA,hiA,loB=loA,hiB=hiA,u=offset/8,v=length/8){
    if(!bands.has(name))bands.set(name,{mat,positions:[],uv:[]});
    const band=bands.get(name);
    band.positions.push(a.x,loA,a.z,b.x,loB,b.z,a.x,hiA,a.z,b.x,loB,b.z,b.x,hiB,b.z,a.x,hiA,a.z);
    band.uv.push(u,0,u+v,0,u,1,u+v,0,u+v,1,u,1);
   }
   const foot=base+Math.min(4.3,h*.38),top=base+h-2;
   strip('plinth',cladding,terrainHeight(a.x,a.z)-.2,foot,terrainHeight(b.x,b.z)-.2,foot);
   strip('sill',shadow,foot,foot+.32);
   const floors=h>=20?3:1;
   for(let level=0;level<floors;level++){
    const step=(top-foot-.32)/floors;
    const bottom=foot+.32+step*level,head=bottom+step-.94;
    // A darker upper gallery and offset tenant runs keep consecutive levels
    // distinct. Use a continuous station across the roof subdivisions.
    const lit=level<2;
    strip(lit?'lounge':'glass',lit?lounge:windows,bottom,head,bottom,head,offset/64+level*.5,length/64);
    strip('reveal',shadow,head,head+.32);
    strip('beam',white,head+.32,head+.94);
   }
   strip('crown',cladding,top,yA-1,top,yB-1);
   strip('soffit',shadow,yA-1,yA-.68,yB-1,yB-.68);
   strip('fascia',silver,yA-.68,yA,yB-.68,yB);
  }
  for(const boundary of[p,...holes]){
   let station=0;
   for(let i=0;i<boundary.length;i++){
    const a=boundary[i],b=boundary[(i+1)%boundary.length],len=span(a,b);
    if(len<.01)continue;
    facade(a,b,station);
    station+=len;
   }
  }
  for(const [name,{positions,uv,mat}] of bands){
   const wall=mesh(positions,mat,'JFK-terminal-'+name);
   wall.geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
   wall.userData.sourceId=f.id;
  }
  // Source-clipped roof services and rooflights are estimated construction
  // detail, with no extra terminal footprint or ground surface.
  const inside=(x,z,r)=>{let hit=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const a=r[i],b=r[j];if((a.z>z)!==(b.z>z)&&x<(b.x-a.x)*(z-a.z)/(b.z-a.z)+a.x)hit=!hit;}return hit;};
  const onRoof=(x,z)=>inside(x,z,p)&&!holes.some(r=>inside(x,z,r)),xs=p.map(q=>q.x),zs=p.map(q=>q.z);
  for(let x=Math.ceil(Math.min(...xs)/90)*90;x<Math.max(...xs);x+=90)for(let z=Math.ceil(Math.min(...zs)/90)*90;z<Math.max(...zs);z+=90){
   if(![[x-9,z-9],[x-9,z+9],[x+9,z-9],[x+9,z+9]].every(([x,z])=>onRoof(x,z)))continue;
   const y=roofAt({x,z});polygon([{x:x-4.5,z:z-2},{x:x+4.5,z:z-2},{x:x+4.5,z:z+2},{x:x-4.5,z:z+2}],[],rooflight,v=>roofAt(v)+.15,'JFK-source-rooflight');box(3,1.2,2.4,equipment,x+6,y+.1,z+5);box(1.5,.35,8,concrete,x+6,y+.1,z);
  }
  terminalCount++;
 }
 const bridges=buildJfkBridges({THREE,root,features,terminals,ring,terrainHeight,box,beam,silver,dark,white,equipment});
 // One local apron flood reveals the dark bridge bearings at the T8 tip.
 // Anchor the light to the stand axis so it rotates with the runway frame.
 const lead=features.find(f=>f.id==='way/1011515852');
 let flood;
 if(lead?.geometry.length>=2){
  const p=ring(lead.geometry),nose=p.at(-1),toward=p.at(-2);
  const k=24/span(nose,toward);
  const x=nose.x+(toward.x-nose.x)*k,z=nose.z+(toward.z-nose.z)*k;
  flood=new THREE.PointLight('#e2eeff',1850,125,2);
  flood.name='JFK-T8-apron-flood';
  flood.position.set(x,terrainHeight(x,z)+22,z);
  flood.visible=false;
  root.add(flood);
 }
 function setNight(night){
  lighting.setNight(night);
  if(flood)flood.visible=night;
  lounge.emissive.setHex(night?0xffffff:0);
  bridges.signs.emissive.setHex(night?0xbac7d0:0);
 }
 // JFK's tall concrete shaft supports two offset rectangular glazed cabins.
 const source=features.find(f=>f.id==='node/5561856349');
 if(source){
  const c=project(...source.geometry[0]),base=terrainHeight(c.x,c.z);
  const h=Math.max(80,Math.min(110,parseFloat(source.tags.height)||98));
  // The node sits inside a separate building way. Suppress its generic box.
  excluded.push(source.id,'way/284907735');
  const t=new THREE.Group();t.position.set(c.x,base,c.z);root.add(t);
  const stem=box(11,h-20,11,concrete,0,0,0,t);
  box(20,9,19,concrete,0,h-20,0,t);
  const main=box(22,6,21,glass,0,h-11,0,t);
  box(24,1.5,23,silver,0,h-5,0,t);
  const lower=box(15,10,15,glass,10,h-25,-6,t);
  box(17,1.2,17,silver,10,h-15,-6,t);
  box(5,4,5,concrete,0,h-3.5,0,t);
  box(.7,7.5,.7,dark,0,h+.5,0,t);
  lighting.add('jfk',source.id,stem,[main,lower],h+8);
 }
 const regional=buildSiteTowers(THREE,root,airport,lighting,concrete,glass,silver);
 excluded.push(...regional);

 // Saarinen's TWA Flight Center: four upturned white shell lobes and dark
 // glazing. Native geometry follows the actual footprint and never ships photos.
 const twa=features.find(f=>/TWA Flight Center|Trans World Flight Center|TWA Terminal Building/i.test(f.tags?.name||'')&&f.geometry.length>=4);
 if(twa){const {p,holes}=shape(twa),c=centroid(p),base=terrainHeight(c.x,c.z),xmin=Math.min(...p.map(v=>v.x)),xmax=Math.max(...p.map(v=>v.x)),zmin=Math.min(...p.map(v=>v.z)),zmax=Math.max(...p.map(v=>v.z)),sx=Math.max(1,(xmax-xmin)/2),sz=Math.max(1,(zmax-zmin)/2);excluded.push(twa.id);
  const shellHeight=parseFloat(twa.tags.height)||16;const roofAt=v=>{const x=(v.x-c.x)/sx,z=(v.z-c.z)/sz;return base+shellHeight*(.55+.35*Math.min(1,Math.abs(x)*.75+Math.abs(z)*.6)+.10*Math.cos(x*2)*Math.cos(z*2));};polygon(p,holes,white,roofAt,'TWA-white-shell-roof',true);
  for(let i=0;i<p.length;i++){const a=p[i],b=p[(i+1)%p.length];mesh([a.x,base,a.z,b.x,base,b.z,a.x,roofAt(a)-1,a.z,b.x,base,b.z,b.x,roofAt(b)-1,b.z,a.x,roofAt(a)-1,a.z],glass,'TWA-dark-glazing');}
  box(8,.8,2,red,c.x,roofAt(c)+.1,c.z);twaCount++;
 }
 // Uniform attributes allow the owning world to merge all static geometry into
 // its material batches. No animation hooks or extra aircraft are introduced.
 root.traverse(m=>{if(m.isMesh){m.castShadow=m.material!==apron;m.receiveShadow=true;}});
 const normalized=new Set();root.traverse(m=>{if(!m.isMesh||normalized.has(m.geometry))return;const g=m.geometry,n=g.attributes.position.count;if(!g.index)g.setIndex(Array.from({length:n},(_,i)=>i));if(!g.attributes.uv)g.setAttribute('uv',new THREE.Float32BufferAttribute(new Float32Array(n*2),2));normalized.add(g);});orderGroundPaint(root);
 return{setNight,group:root,terminalCount,terminalSourceIds:terminals.map(f=>f.id),bridgeCount:bridges.count,towerCount:lighting.count,twaCount,excludeFeatureIds:excluded,staticAircraft:0};
}
