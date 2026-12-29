import {terrainHeight} from '../terrain/heightfield.js';

// The NYC and Shanghai feature lists can contain more than one airfield.
// Keep ownership with the source footprint, never the current runway.
// Heights without source tags and all radii are visual estimates.
const sites=[
 {owner:'lga',id:'way/647215656',shell:'way/284852152',sides:12,radius:12,foot:10,neck:5},
 {owner:'pudong',id:'way/469352132',height:80,sides:16,radius:12,foot:5.5,neck:4.6},
 {owner:'pudong',id:'way/958378356',height:64,sides:12,radius:11,foot:7,neck:5},
 {owner:'hongqiao',id:'way/1576039982',height:46,sides:8,radius:10,foot:8,neck:6},
];
const cached=new WeakMap();
export function towerSites(airport){
 if(cached.has(airport))return cached.get(airport);
 const result=[];
 for(const site of sites){
  const f=airport.data.osm.features.find(f=>f.id===site.id);
  if(!f)continue;
  const points=f.geometry.map(p=>airport.project(...p));
  const center=axis=>{
   const values=points.map(p=>p[axis]);
   return (Math.min(...values)+Math.max(...values))/2;
  };
  const cx=center('x'),cz=center('z'),baseY=terrainHeight(cx,cz,airport.id);
  const topY=baseY+(parseFloat(f.tags.height)||site.height);
  result.push({...site,cx,cz,baseY,topY});
 }
 cached.set(airport,result);
 return result;
}

export function* towerObstacles(airport,a,b,margin=0,vertical=0){
 for(const site of towerSites(airport)){
  const {id,cx,cz,foot,neck,radius,baseY,topY}=site;
  if(cx+radius+margin<Math.min(a.x,b.x)||cx-radius-margin>Math.max(a.x,b.x)||
     cz+radius+margin<Math.min(a.z,b.z)||cz-radius-margin>Math.max(a.z,b.z)||
     topY+vertical<Math.min(a.y,b.y)||baseY-vertical>Math.max(a.y,b.y))continue;
  function section(name,r,lo,hi){
   const ring=[];
   for(let i=0;i<=site.sides;i++){
    const angle=2*Math.PI*i/site.sides;
    ring.push(cx+r*Math.sin(angle),cz+r*Math.cos(angle));
   }
   return {id:id+'/'+name,kind:'building',cx,cz,width:2*r,depth:2*r,angle:0,baseY:lo,topY:hi,rings:[ring]};
  }
  yield section('shaft',Math.max(foot,neck),baseY,topY-14);
  yield section('cab',radius,topY-14,topY);
 }
}

export function buildSiteTowers(THREE,root,airport,lighting,wall,glass,trim){
 if(!airport)return [];
 const ids=[];
 for(const site of towerSites(airport)){
  const {owner,id,cx,cz,baseY,topY,foot,neck,radius,sides}=site;
  const tower=new THREE.Group(),h=topY-baseY;
  tower.position.set(cx,baseY,cz);
  tower.name=owner+'-control-tower-'+id;
  root.add(tower);
  function tier(top,bottom,y,height,material){
   const mesh=new THREE.Mesh(new THREE.CylinderGeometry(top,bottom,height,sides),material);
   mesh.position.y=y+height/2;
   mesh.castShadow=mesh.receiveShadow=true;
   tower.add(mesh);
   return mesh;
  }
  const stem=tier(neck,foot,0,h-14,wall);
  tier(radius*.87,neck,h-14,5,trim);
  tier(radius, radius,h-9,1,wall);
  const cab=tier(radius*.96,radius*.84,h-8,6,glass);
  tier(radius,radius,h-2,2,trim);
  const rim=[{x:radius,z:0},{x:-radius,z:0},{x:0,z:radius},{x:0,z:-radius}];
  lighting.add(owner,id,stem,[cab],h,rim);
  // Some aeroway outlines also have a full-height building envelope.
  if(site.shell)ids.push(site.shell);
  ids.push(id);
 }
 return ids;
}
