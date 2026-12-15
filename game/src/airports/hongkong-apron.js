import revisions from './data/hongkong-bridge-revisions.json' with {type:'json'};

// Metres along the wall from each fixed bridge interface. Service bays
// are visual estimates in the canonical frame, never new aircraft stops.
const bays={
 'bridge/way/1113030492':[19,17],
 'bridge/way/1113030456':[17,15],
 'bridge/way/1113030494':[17,12]
};
export function apronFrontage(airport,id,ring){
 if(airport.data.layoutId!=='vhhh/modern-v3'||!['way/772085062','way/155502514'].includes(id))return null;
 const doors=[],services=[];
 for(const [key,entry] of Object.entries(revisions['vhhh/modern-v2'])){
  if(entry.building!==id||!entry.door)continue;
  const p=airport.project(...entry.door);
  doors.push(p);
  if(!bays[key])continue;
  // Follow the door's actual wall even where the bridge turns immediately.
  const post=airport.project(...entry.posts[0]);
  let best=Infinity,angle;
  for(const [i,a] of ring.entries()){
   const b=ring[(i+1)%ring.length],dx=b.x-a.x,dz=b.z-a.z;
   const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.z-a.z)*dz)/(dx*dx+dz*dz||1)));
   const distance=Math.hypot(p.x-a.x-t*dx,p.z-a.z-t*dz);
   if(distance>=best)continue;
   best=distance;
   angle=Math.atan2(dz,dx)+(dx*(post.z-p.z)<dz*(post.x-p.x)?Math.PI:0);
  }
  const [offset,width]=bays[key],c=Math.cos(angle),s=Math.sin(angle);
  const at=(u,v)=>({x:p.x+(offset+u)*c-v*s,z:p.z+(offset+u)*s+v*c});
  services.push({gate:entry.gate,angle,width,at});
 }
 return {doors,services};
}

export function serviceBay(parts,id,{gate,angle,width,at},ground,box){
 const edge=width/2-.55,base=ground(at(0,0));
 function add(name,u,v,w,d,lo,hi,material,detail=false){
  const p=at(u,v);
  parts.push(box(id+'/service/'+gate+'/'+name,p.x,p.z,w,d,lo===0?ground(p):base+lo,base+hi,angle,material,detail));
 }
 add('canopy',0,2.3,width,5,4.35,4.62,'roof');
 add('fascia',0,4.8,width,.22,4.12,4.55,'teal');
 add('shutter',0,.23,4.4,.29,0,3.74,'metal');
 for(let i=1;i<11;i++)add('slat/'+i,0,.39,4.3,.08,i*.33,i*.33+.05,'bridge',true);
 for(const side of [-1,1]){
  const x=edge*side;
  add('post/'+side,x,4.25,.32,.32,0,4.35,'frame');
  add('shoe/'+side,x,4.25,.56,.56,0,.8,'amber');
  add('beam/'+side,x,2.3,.26,4.5,4,4.35,'metal');
  for(const v of [1,2.6,4.2])add('upright/'+side+'/'+v,x,v,.1,.1,0,1.1,'amber',true);
  for(const y of [.5,1])add('rail/'+side+'/'+y,x,2.6,.11,3.3,y,y+.1,'amber',true);
 }
 for(let i=-2;i<=2;i++)add('rib/'+i,i*width/5,2.3,.14,4.95,4.62,4.72,'frame',true);
 // Ground power unit with louvred housing, wheel sets and tow bar.
 const u=-edge+2;
 add('chassis',u,6.6,3.1,1.6,.31,.6,'lining');
 add('power',u,6.6,2.95,1.5,.6,1.96,'frame');
 add('stripe',u,7.37,2.96,.06,.7,.9,'amber',true);
 add('hitch',u+2,6.6,1.1,.18,.32,.46,'metal');
 for(const x of [-1,1])for(const z of [-.76,.76])add('wheel/'+x+'/'+z,u+x,6.6+z,.59,.24,0,.62,'lining');
 for(let i=0;i<7;i++)add('vent/'+i,u-.94+i*.2,7.37,.1,.08,1.1,1.73,'lining',true);
 // Seven-segment bay identifier on the apron face of the sign.
 add('sign',0,4.94,3.8,.16,4.1,6.35,'lining');
 for(const [i,char] of [...gate].entries()){
  const segments={1:'bc',2:'abdeg',4:'bcfg',6:'acdefg',8:'abcdefg'}[char];
  for(const [j,[x,y]] of [[0,1],[1,.5],[1,-.5],[0,-1],[-1,-.5],[-1,.5],[0,0]].entries()){
   if(segments.includes('abcdefg'[j]))add('digit/'+i+'/'+j,(i-.5)*1.36+x*.46,5.05,x?.14:1,.08,5.23+y*.86-(x?.4:.07),5.23+y*.86+(x?.4:.07),'amber',true);
  }
 }
}

// Convert canonical bay coordinates into alternate runway frames as needed.
export function apronPaint(source,target,paint){
 if(target.data.layoutId!=='vhhh/modern-v3')return;
 for(const id of ['way/772085062','way/155502514']){
  const ring=source.data.osm.features.find(f=>f.id===id).geometry.slice(0,-1).map(p=>source.project(...p));
  for(const {at,width} of apronFrontage(source,id,ring).services){
   function mark(style,w,...points){
    paint(style,w,points.map(([u,v])=>{
     const p=at(u,v);
     if(source===target)return p;
     const geo=source.unproject(p.x,p.z);
     return target.project(geo.longitude,geo.latitude);
    }));
   }
   const e=width/2;
   for(let u=-24;u<=24;u+=6)mark('joint',.045,[u,1],[u,52]);
   for(let v=4;v<=52;v+=6)mark('joint',.045,[-24,v],[24,v]);
   mark('white',.14,[-e,1],[-e,9],[e,9],[e,1]);
   for(let u=2;u<e-1;u+=.85)mark('yellow',.18,[u,5.5],[u+1,8.6]);
   for(const v of [12,24,36]){
    mark('joint',.96,[-3.48,v],[-2.52,v]);
    for(let i=0;i<6;i++)mark('white',.045,[-3.36,v-.32+i*.13],[-2.64,v-.32+i*.13]);
   }
  }
 }
}
