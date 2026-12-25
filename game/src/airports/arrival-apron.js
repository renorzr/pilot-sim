export function arrivalApron(airport){
 const lead=airport.arrivalLead;
 if(!lead)return null;
 return {...lead,points:lead.geometry.map(p=>airport.project(p.longitude,p.latitude))};
}

// Estimated service hardstand beyond the 410 lead endpoint. The shared
// Shanghai scene also draws this strip in the Pudong terrain frame.
export function tugApron(airport){
 if(!['hongqiao','pudong','hongqiao-source'].includes(airport.baseAirportId??airport.id))return null;
 return {width:26,points:[airport.project(121.32727091,31.20723361),airport.project(121.32682015,31.20720934)]};
}
