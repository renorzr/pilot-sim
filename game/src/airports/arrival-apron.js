export function arrivalApron(airport){
 const lead=airport.arrivalLead;
 if(!lead)return null;
 return {...lead,points:lead.geometry.map(p=>airport.project(p.longitude,p.latitude))};
}
