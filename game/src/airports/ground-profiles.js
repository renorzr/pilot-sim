// Coordinates and offsets in the default runway tangent frame, metres.
// Vehicle paths only. Never displace the OSM paint or pavement.
export const terminalEight={
 defaultStand:'86B',corridors:[
  // C by service building way/413227823. Ramp on/off within the 23 m pavement.
  {name:'C',minSpanM:65,x:[190,210],z:[-1640,-1580,-1465,-1409],offsetX:-3.5}
 ],
 stands:{'86B':{transfer:{lead:'way/1096142912',vertex:0,width:23}}},
};
export const westApron={
 stands:{'9':{setback:40,transverse:{
  lane:'way/632238144',minLength:100,along:60,lead:'way/1011116769',
 }}},
};
export const follow108={stands:{'108':{followLead:true}}};
export const follow612={stands:{'612':{followLead:true}}};
export const standProfile=(airport,stand)=>airport.groundProfile?.stands?.[stand?.ref]??{};
export function apronTransfer(airport,stand,handoff){
 const spec=standProfile(airport,stand).transfer;
 if(!spec||!handoff)return null;
 const lead=airport.data.osm.features.find(f=>f.id===spec.lead);
 return {width:spec.width,points:[handoff,airport.project(...lead.geometry[spec.vertex])]};
}
