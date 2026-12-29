export function arrivalApron(airport){
 const lead=airport.arrivalLead;
 if(!lead)return null;
 return {...lead,points:lead.geometry.map(p=>airport.project(p.longitude,p.latitude))};
}

export function tugApron(airport){
 const apron=airport.scenery?.tugApron;
 return apron?{width:apron.width,points:apron.geometry.map(p=>airport.project(...p))}:null;
}
