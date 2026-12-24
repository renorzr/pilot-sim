import {createFlight,FT,KT} from '../src/flight.js';
import {advanceAirlineNavigation,airportAltitude} from '../src/missions/airline-navigation.js';
import {lateralFixture} from './lateral-fixture.mjs';

// Isolated crossing samples for navigation and result-card checks.
export function headingClimbMiss(){
 const s=createFlight(null,{levelId:'lax-sha',runways:{lax:'25L'},aircraft:{model:'737-300'},randomEvents:false});
 Object.assign(s,{airborne:true,x:0,z:-5000,speed:329/KT,yaw:0});
 s.y+=(3094-airportAltitude(s))/FT;
 advanceAirlineNavigation(s,3);
 return s;
}

export function arrivalMiss(limits){
 const s=lateralFixture(),n=s.airline.navigation;
 n.origin={x:0,z:19500,alt:5000};
 n.points=[{x:0,z:18500,alt:5000,name:'FIX01',...limits}];
 // The gate is halfway between samples, at 5000 ft MSL and 220 kt.
 for(const d of [-1,1]){
  s.z=18500-d*10;
  s.y+=(5000+d*10-airportAltitude(s))/FT;
  s.speed=(220+d*2)/KT;
  advanceAirlineNavigation(s,.02);
 }
 return s;
}
