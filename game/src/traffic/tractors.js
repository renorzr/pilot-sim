// Metres, radians. Local +Z goes from coupling bumper to cab end.
// Gameplay estimates (including steering stops), see AIRPORT-OPERATIONS.md.
function tractor(id,length,width,height,front,rear,track,limit,pin,opening,lift,radius){
 return Object.freeze({id,length,width,height,front,rear,track,limit,pin,opening,lift,radius,
  wheelbase:rear-front,bar:Math.max(0,pin)});
}
export const TMX=tractor('tmx150-v1',4.6,2.35,1.68,.92,3.68,1.96,1.16,2.7,0,0,.44);
export const TPX=tractor('tpx200-v1',7.15,3.15,1.78,2.96,5.88,2.66,1.21,-1.15,1.66,.18,.47);
export const HEAVY=tractor('tpx500-v1',8.55,4.1,1.96,3.36,7,3.42,1.24,-1.4,2.04,.24,.58);
export const tractors=Object.freeze(Object.fromEntries([TMX,TPX,HEAVY].map(v=>[v.id,v])));
// Tyre radii measured at the authored nose wheel carriers (not main gear).
const radii={a319:.4,a320:.4,'a321-211':.4,'737-300':.36,'a330-203':.55,'a330-342':.55,a380:.52,'b747-400':.622};
export const noseRadius=model=>radii[model??'a320'];
export function chooseTractor(model='a320',operation,clear=()=>true,where=''){
 // The classic 737 GLB has insufficient belly clearance over the TPX cab.
 const choices=model==='737-300'?[TMX]:['a380','b747-400'].includes(model)?[HEAVY]:['a330','b787','a330-203','a330-342'].includes(model)?[TPX,HEAVY]:
  ['a319','a320','a321-211','b738'].includes(model)?operation==='push'?[TMX,TPX]:[TPX,TMX]:[];
 const chosen=choices.find(clear);
 if(!chosen)throw Error(`No compatible tractor: ${where} ${operation} ${model}`);
 return chosen;
}
// The background airliner has its own authored gear in world metres.
export const apronGear={
 a320:{z:-12.3,r:.4},b738:{z:-13.75,r:.38},a330:{z:-22,r:.55},b787:{z:-21.2,r:.54}
};
export function coupling(spec,r,u=1){
 const ramp=x=>Math.max(0,Math.min(1,x));
 const clamp=ramp(u*2),lift=spec.lift*ramp(u*2-1);
 return {tractor:spec.id,length:spec.length,width:spec.width,bar:spec.bar,r,clamp,lift};
}

// Only the nose oleo moves. Main gear loading and the flight reference stay
// unchanged. Restore the authored neutral pose immediately on release.
export function gearMotion(v){
 return {lift:v.lift,angle:v.bar?v.noseAngle:0,spin:v.bar?-v.noseTravel/v.r:0};
}
