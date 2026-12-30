// One solid per structural volume. Yaw measured in the x,z plane, as in cityRay.
export function populate(airport){
 const {data,scenery}=airport,{heightAt,waterAt,lights}=scenery;
 const solids=scenery.solids=[],blocks=scenery.blocks=[];
 function add(id,cx,cz,width,depth,topY,baseY=0,angle=0,style='airfield',shade=0){
  solids.push({id,cx,cz,width,depth,topY,baseY,angle,style,shade,kind:style==='ship'?'ship':style==='tree'?'tree':'building'});
 }
 for(const b of data.buildings)add(...b);
 for(const {x,z,d,y} of lights)if(y>1)add('light-'+d,x,z,.46,.46,y,0,0,'mast');
 for(const [x,z,a,l] of data.ships){
  const id='junk-'+x,sea=-airport.elevationM;
  add(id,x,z,l,l*.21,sea+l*.075,sea,a,'ship');
  add(id+'-bridge',x+.3*l*Math.cos(a),z+.3*l*Math.sin(a),l*.19,l*.17,sea+l*.17,sea+l*.075,a,'ship',1);
 }
 const skyline=data.skyline.map(([id,lon,lat,width,h])=>{
  const p=airport.project(lon,lat);
  add(id,p.x,p.z,width,width,h,heightAt(p.x,p.z),.48,'office');
  add(id+'-spire',p.x,p.z,2,2,h+52,h,0,'mast');
  return p;
 });
 let seed=19931104;
 const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 for(const [left,back,right,front,angle,dx,dz,near] of data.districts){
  const co=Math.cos(angle),si=Math.sin(angle),r=Math.hypot(right-left,front-back)/2;
  for(let i=-Math.ceil(r/dx);i<=r/dx;i++)for(let j=-Math.ceil(r/dz);j<=r/dz;j++){
   const x=(left+right)/2+co*i*dx-si*j*dz,z=(back+front)/2+si*i*dx+co*j*dz;
   if(x<left+dx/2||x>right-dx/2||z<back+dz/2||z>front-dz/2)continue;
   if(x<245&&x>-1440&&z<885&&z>-2090||Math.abs(x)<410&&z<1000)continue;
   const point=(u,v)=>[x+u*co-v*si,z+u*si+v*co];
   const corners=[[-1,-1],[1,-1],[-1,1],[1,1]].map(([u,v])=>point(u*dx*.5,v*dz*.5));
   if(heightAt(x,z)!==0||corners.some(p=>heightAt(...p)!==0))continue;
   blocks.push({x,z,dx,dz,angle});
   const estate=random()<.13;
   for(const u of [-1,1])for(const v of [-1,1]){
    const [cx,cz]=point(u*dx*.218,v*dz*.216);
    if(waterAt(cx,cz)||random()<.074||skyline.some(p=>Math.hypot(p.x-cx,p.z-cz)<85))continue;
    const width=dx*(.28+random()*.128),depth=dz*(.26+random()*.135);
    if(lights.some(p=>Math.hypot(p.x-cx,p.z-cz)<Math.hypot(width,depth)/2+(p.bar?30:3)))continue;
    const id='block-'+solids.length,shade=Math.floor(random()*9);
    const floors=near?6+Math.floor(random()*(estate?16:9)):10+Math.floor(random()*(estate?37:21));
    const h=Math.min(floors*3.1,near?22+Math.max(0,cz-650)*.027+Math.abs(cx)*.014:175);
    add(id,cx,cz,width,depth,h,0,angle,near?'flat':'distant',shade);
    if(!near)continue;
    const roof=(name,u,v,w,d,rise,style)=>add(id+name,cx+u*co-v*si,cz+u*si+v*co,w,d,h+rise,h,angle,style,shade);
    roof('-lift',-6,3,9,7,3.3,'lift');
    if(random()<.76)roof('-tank',5,4,4,4,4.2,'tank');
    if(random()<.65)roof('-aerial',-4,-7,.16,.16,5+random()*3,'mast');
    if(random()<.24)roof('-sign',1,depth/2-.6,19,1,5.8,'sign');
   }
  }
 }

 // Infill the seam between the two street grids. Keep the hillside,
 // light supports, and a clear strip along the avenue free of buildings.
 const nearby=solids.filter(b=>b.style==='flat'&&Math.abs(b.cx)<390&&b.cz<3110);
 const avenue=scenery.avenue=[];
 for(let z=900;z<3010;z+=39){
  avenue.push([145,z]);
  for(const side of [-1,1]){
   const x=145+side*10;
   if(!lights.some(p=>Math.hypot(p.x-x,p.z-z)<20)&&!nearby.some(b=>Math.hypot(b.cx-x,b.cz-z)<29))
    add('tree-'+x+'-'+z,x,z,8,8,7+random()*5,0,0,'tree');
  }
  for(const x of [20,55,94,188,222,256]){
   if(heightAt(x,z)||nearby.some(b=>Math.hypot(b.cx-x,b.cz-z)<47)||
      lights.some(p=>Math.hypot(p.x-x,p.z-z)<(p.bar?45:22)))continue;
   const h=12+random()*12,id='shops-'+x+'-'+z;
   add(id,x,z,27,29,h,0,0,'flat',Math.floor(random()*9));
   add(id+'-tank',x+6,z-6,4,4,h+3,h,0,'tank',1);
  }
 }
}
