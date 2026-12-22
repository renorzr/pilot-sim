import {landingStrip,surfaceAt} from '../off-field-surface.js';

// Local westbound frame. Dimensions and banks are
// estimates, not a survey. The turf changes to rough beyond the usable reach.
export const frame='michoud-1988-v1';
export const startZ=650,endZ=-1400;
export const west=-440,east=-40;
export const waterAt=x=>x>west&&x<east;
const extent=100000;
const profile=[[east,0],[-16,5],[16,5],[40,1],[extent,1]];
const section=(id,minZ,maxZ,points)=>landingStrip({id,minZ,maxZ,profile:points,material:'grass'});
export const strip=section('levee',-extent,extent,profile);
strip.faces.push(...section('marsh',-extent,extent,[[-extent,1],[west-12,1],[west,0]]).faces);
strip.minX=-extent;
export function zone({x,z}){
 if(waterAt(x))return 'water';
 if(z<endZ||z>startZ||x<east||x>40)return 'rough';
 return Math.abs(x)<=16?'crest':'slope';
}
export const height=(x,z)=>surfaceAt(strip,x,z)?.height??0;
