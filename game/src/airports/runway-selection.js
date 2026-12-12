import{AIRPORTS,runwayOptions}from'./registry.js';
export const RUNWAY_CHOICE_KEY='pilot-sim.runways.v1';
export function readRunwayChoices(storage){try{const value=JSON.parse(storage?.getItem(RUNWAY_CHOICE_KEY)||'{}');if(!value||Array.isArray(value)||typeof value!=='object')return{};return Object.fromEntries(AIRPORTS.filter(ap=>runwayOptions(ap.id).some(r=>r.id===value[ap.id])).map(ap=>[ap.id,value[ap.id]]));}catch{return{};}}
export function saveRunwayChoices(storage,choices){try{storage?.setItem(RUNWAY_CHOICE_KEY,JSON.stringify(choices));}catch{}}

// Directional declared length is the useful menu value. The centre-runway
// pavement union also contains sections unavailable in that takeoff direction.
export function runwayDisplayLength(airport,option){
 return airport.data?.runways.find(r=>r.ends.some(e=>e.id===option.id))?.publishedDirectionalLengthM??option.length;
}
