import atlas from './data/global-v1.json' with {type:'json'};
import {longitudeWrapped,geoMove} from '../missions/route-geography.js';
import {airportOf} from '../airports/registry.js';

export const GLOBAL_RADIUS=450000;
export const TRANSITION=15000;
export const globalAtlas=atlas;
let nodes;
export function globalNodes(){
 if(nodes)return nodes;
 const raw=atob(atlas.data),grid=new Uint16Array(atlas.columns*atlas.rows);
 let k=0;
 for(let i=0;i<raw.length;i+=2){
  const word=raw.charCodeAt(i)|(raw.charCodeAt(i+1)<<8);
  if(word&32768){
   const end=k+(word&32767);
   grid.fill(1,k,end);k=end;
  }else grid[k++]=word;
 }
 if(k!==grid.length)throw Error('Incomplete global terrain');
 return nodes=grid;
}

export function tileKey({longitude,latitude}){
 const i=Math.floor((longitudeWrapped(longitude)+180)/atlas.tileDegrees);
 const j=Math.min(17,Math.floor((latitude+90)/atlas.tileDegrees));
 return i+'-'+j;
}

// Keep the fractional water vote through the regional fade and GPU interpolation.
export function surface(msl,wet,sea=false){
 return {msl,wet,water:wet>=.5,sea};
}
export function globalSample({longitude,latitude}){
 const {columns,rows,samplesPerDegree}=atlas,g=globalNodes();
 const x=(longitudeWrapped(longitude)+180)*samplesPerDegree;
 const y=Math.min(rows-1,Math.max(0,(latitude+90)*samplesPerDegree));
 const i=Math.floor(x),j=Math.min(rows-2,Math.floor(y)),u=x-i,v=y-j;
 const left=j*columns+i,right=j*columns+(i+1)%columns;
 const a=g[left],b=g[right],c=g[left+columns],d=g[right+columns];
 const mix=(a,b,c,d)=>(a*(1-u)+b*u)*(1-v)+(c*(1-u)+d*u)*v;
 const wet=mix(+(a%4!==0),+(b%4!==0),+(c%4!==0),+(d%4!==0));
 // Start the shore slope at the water line, not at the centre of an ocean cell.
 const sea=mix(+(a%4===1),+(b%4===1),+(c%4===1),+(d%4===1));
 const h=mix(a>>2,b>>2,c>>2,d>>2);
 return surface(sea>=.5?0:h*(1-2*sea)/(1-sea),wet,sea>=.5);
}

export function navigationAnchor(state){
 const nav=state?.airline?.navigation;
 return nav?.kind==='enroute'&&state.airline.arrivalMode!=='skipped'?nav.geo:null;
}
export function terrainGeo(state,x,z){
 const anchor=navigationAnchor(state),airport=airportOf(state);
 if(!anchor)return airport.unproject(x,z);
 const dx=x-state.x,dz=z-state.z;
 return dx||dz?geoMove(anchor,airport.runway.heading+Math.atan2(dx,-dz)*180/Math.PI,Math.hypot(dx,dz)):
  {longitude:longitudeWrapped(anchor.longitude),latitude:anchor.latitude};
}
