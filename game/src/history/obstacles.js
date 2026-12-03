import {eventProject} from './event-world.js';
// Bridge axes follow pinned shared roads. Member dimensions, colours and
// vessel positions are scene estimates; rendering and contact share records.
import {airportOf} from '../airports/registry.js';
import {newYorkBridgeMembers} from '../regions/new-york-bridge.js';
const make=(id,cx,cz,width,depth,baseY,height,kind='bridge')=>({id,name:id,kind,cx,cz,width,depth,angle:0,baseY,topY:baseY+height,height});
export const historicalObstacles=[...newYorkBridgeMembers(airportOf('us1549'))];
for(const [i,geo]of[[-73.9970,40.7850],[-73.9635,40.8353]].entries()){
 const p=eventProject(...geo);historicalObstacles.push({...make('Hudson-ferry-'+i,p.x,p.z,26,9,0,8,'ship'),angle:.7});
}
export function* historicalObstacleCandidates(a,b,margin=0,vertical=0){
 for(const o of historicalObstacles){const radius=Math.hypot(o.width,o.depth)/2+margin;if(o.cx+radius<Math.min(a.x,b.x)||o.cx-radius>Math.max(a.x,b.x)||o.cz+radius<Math.min(a.z,b.z)||o.cz-radius>Math.max(a.z,b.z)||o.topY<Math.min(a.y,b.y)-vertical||o.baseY>Math.max(a.y,b.y)+vertical)continue;yield o;}
}
