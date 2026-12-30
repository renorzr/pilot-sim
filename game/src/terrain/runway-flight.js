import {clamp,wrap,KT} from '../sim/constants.js';
import {runwayOf} from '../airports/registry.js';
import {aircraftDefinition} from '../aircraft/registry.js';

// These envelopes select the prediction policy; they never move the aircraft
// or exclude real terrain/buildings from contact queries.
export function runwayArrival(s,lookahead=Infinity){
 const runway=runwayOf(s);
 if(!(s.mode==='landing'||s.sichuan?.stage==='approach')||s.goAround||s.route?.active&&!s.route.inFinal||s.gearPosition<=.95)return false;
 const v=s.velocity,z=s.z,h=Math.max(0,s.y-runway.ground),track=s.airData.groundTrack;
 // A configured B-165 may be descending over Kowloon on the offset beam
 // or turning over the lead-in lights. Retain closure checks below path.
 const nav=s.kaiTak?.nav;
 if(nav&&nav.distance>0&&nav.distance<8000&&Math.abs(nav.cross)<95&&
    Math.abs(wrap(track-nav.yaw))<.15&&Math.abs(s.roll)<.46&&
    h>=.049*nav.distance+5&&v.y>=-6.5&&s.airData.groundSpeed>40)return true;
 if(z<=-runway.length||z>=11000||v.z>=-20||Math.abs(wrap(track))>25*Math.PI/180)return false;
 if(Math.abs(s.x)>clamp(120+Math.max(z,0)*.12,120,800))return false;
 if(v.y< -(s.mission?.kind==='dual-glide'?10:6.5)||Math.abs(s.roll)>.28)return false;
 if(h<Math.tan(1.5*Math.PI/180)*Math.max(z-200,0)-10)return false;
 const contactTime=h/Math.max(-v.y,.5),contactZ=z+v.z*contactTime;
 if(contactZ < -runway.length-100)return false;
 if(contactZ<=60)return true;
 // On a captured glide slope, a small transient sink-rate error can
 // extrapolate far beyond the DEM forecast. Limit the accumulated error
 // to that horizon only while still above the slope through the threshold.
 // Obstacle rays use the original full projection.
 const slope=Math.tan((runway.navigation?.glideSlopeDeg??3)*Math.PI/180);
 return contactTime>lookahead&&s.gsCaptured===true&&h>=z*slope&&
  contactZ*lookahead/contactTime<=60;
}

export function runwayDeparture(s){
 const runway=runwayOf(s);
 return s.mode==='takeoff'&&s.airborne&&!s.goAround&&!s.landed&&
  s.z<0&&s.z>-runway.length&&Math.abs(s.x)<runway.width/2&&
  s.y-runway.ground<50&&s.velocity.y>=0&&s.pitch>.04&&Math.abs(s.roll)<.18&&
  Math.abs(wrap(s.airData.groundTrack))<15*Math.PI/180&&
  s.airData.groundSpeed*KT>=aircraftDefinition(s).operations.rotationSpeedKt*.9&&
  s.engines.some(e=>e.status==='running');
}
