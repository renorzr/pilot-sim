import data from './new-york-bridges.json' with {type:'json'};
export const newYorkBridge=data;
const cache=new WeakMap();
// Rendering and clearance/contact queries share the same source-aligned members.
export function newYorkBridgeMembers(airport){
 const data=airport.region?.roadStructures;
 if(!data)return[];
 if(cache.has(airport))return cache.get(airport);
 const west=airport.project(...data.west),east=airport.project(...data.east),dx=east.x-west.x,dz=east.z-west.z,length=Math.hypot(dx,dz),angle=Math.atan2(dz,dx),elevation=airport.elevationM;
 const make=(id,cx,cz,width,depth,base,height)=>({id,name:'乔治华盛顿大桥',kind:'bridge',cx,cz,width,depth,angle,baseY:base-elevation,topY:base+height-elevation,height});
 const x=(west.x+east.x)/2,z=(west.z+east.z)/2,result=[make('GWB-deck',x,z,length,data.deckWidth,data.deckMSL-4,4),make('GWB-lower-deck',x,z,length,data.deckWidth-5,data.lowerDeckMSL-2,2)];
 for(const u of[.21,.79])for(const side of[-1,1])result.push(make('GWB-tower-'+u+'-'+side,west.x+dx*u-Math.sin(angle)*side*17,west.z+dz*u+Math.cos(angle)*side*17,9,8,-2,184));
 cache.set(airport,result);return result;
}
export function roadBridgeProfile(record,airport){
 const data=airport.region?.roadStructures;
 if(!data)return null;
 const profile=data.profiles[record.id];if(!profile)return null;
 // A changed OSM way must be re-authored rather than accepting unrelated points.
 if(profile.points.length!==record.points.length||profile.points.some((p,i)=>p.slice(0,3).some((v,j)=>Math.abs(v-record.points[i][j])>1e-8)))throw Error('New York bridge road source changed: '+record.id);
 return{heights:profile.points.map(p=>p[3]===null?null:p[3]-airport.elevationM),suspension:profile.suspension};
}
