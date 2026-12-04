import {airportBaseId,seaAt} from './registry.js';
import {terrainHeight} from '../terrain/heightfield.js';

// Kansai has offshore approach-light maintenance bridges. The existing 720 m
// game light pattern is retained; construction dimensions are visual estimates.
// One layout supplies scenery and its load-bearing obstacle boxes. Light
// masts/arms remain frangible decoration, like the other airfield light units.
const layouts=new WeakMap();
export function kansaiApproachLights(airport){
 if(airportBaseId(airport)!=='kansai')return null;
 if(layouts.has(airport))return layouts.get(airport);
 const seaY=-airport.elevationM+.15,pieces=[],lamps=[],stations=[];
 const ground=(x,z)=>terrainHeight(x,z,airport.id);
 function box(part,x,z,width,depth,baseY,topY,material='steel'){
  if(topY<=baseY)return;
  pieces.push({id:`${airport.id}:approach:${part}:${pieces.length}`,name:'进近灯检修桥',kind:'bridge',part,material,solid:!['mast','crossarm'].includes(part),cx:x,cz:z,width,depth,baseY,topY,angle:0,minX:x-width/2,maxX:x+width/2,minZ:z-depth/2,maxZ:z+depth/2,placement:'game-estimate'});
 }
 let firstWater=null;
 for(let z=4;z<=726;z+=4)if([-4,0,4].some(x=>seaAt(airport.id,x,z))){firstWater=z;break;}
 const pier=firstWater===null?null:{startZ:Math.max(0,firstWater-12),endZ:726,topY:Math.max(.8,ground(0,Math.max(0,firstWater-12))+.8)};
 if(pier){
  const {startZ,endZ,topY}=pier;
  box('deck',0,(startZ+endZ)/2,1.8,endZ-startZ,topY-.18,topY,'concrete');
  const steps=Math.max(1,Math.ceil((topY-ground(0,startZ-12))/.2)-1),landY=ground(0,startZ-steps-1);
  for(let i=0;i<steps;i++){const z=startZ-steps+i+.5,base=ground(0,z);box('steps',0,z,1.8,1,base,landY+(topY-landY)*(i+1)/(steps+1),'concrete');}
  for(const x of[-.82,.82]){
   box('railing',x,(startZ+endZ)/2,.07,endZ-startZ,topY+.72,topY+.79);
   for(let z=startZ;z<=endZ;z+=15)box('railing-post',x,z,.07,.07,topY,topY+.79);
  }
  const positions=[];for(let z=startZ;z<endZ;z+=30)positions.push(z);positions.push(endZ-.2);
  for(const z of positions)for(const x of[-.58,.58])box('pile',x,z,.32,.32,seaAt(airport.id,x,z)?seaY-.6:ground(x,z)-.1,topY-.18,'concrete');
 }
 for(let z=60;z<=720;z+=60){
  const onPier=!!pier&&z>=pier.startZ,base=onPier?pier.topY:ground(0,z),lampY=Math.max(2.4,base+(onPier?1.6:2.4)),beamY=lampY-.75;
  box('mast',0,z,.18,.18,base,beamY-.1);
  box('crossarm',0,z,9.2,.2,beamY-.1,beamY+.1);
  stations.push({z,onPier,lampY});for(const x of[-4,0,4])lamps.push({x,z,y:lampY});
 }
 const layout={airportId:airport.id,runwayId:airport.runway.id,seaY,pier,stations,lamps,pieces};layouts.set(airport,layout);return layout;
}

export function buildKansaiApproachLights({THREE,group,airport,lamp,lightMaterial}){
 const layout=kansaiApproachLights(airport);if(!layout)return null;
 const root=new THREE.Group();root.name='Kansai-approach-light-supports';group.add(root);
 const geometry=new THREE.BoxGeometry(1,1,1),materials={steel:new THREE.MeshStandardMaterial({color:'#8d999c',metalness:.55,roughness:.65}),concrete:new THREE.MeshStandardMaterial({color:'#b5afa1',roughness:.9})};
 for(const p of layout.pieces){const mesh=new THREE.Mesh(geometry,materials[p.material]);mesh.name='approach-light-'+p.part;mesh.position.set(p.cx,(p.baseY+p.topY)/2,p.cz);mesh.scale.set(p.width,p.topY-p.baseY,p.depth);mesh.userData.approachObstacleId=p.id;mesh.receiveShadow=true;root.add(mesh);}
 for(const p of layout.lamps)lamp(p.x,p.z,lightMaterial,p.y);
 return layout;
}
