// Explicit pre-flight QA placement, also used by the independent browser scene.
// No flight-in-progress state setters or mission success shortcuts are exposed.
import {createFlight,setWeather} from '../../src/flight.js';
import {airportOf} from '../../src/airports/registry.js';
import {initializeRunwayContact} from '../../src/sim/runway-contact.js';
export function runwayFixture({model='a320',airportId='changi',mode='takeoff'}={}){
 const s=createFlight(mode,{aircraft:{model},weather:{wind:{speedKt:0}}}),a=airportOf(airportId);
 Object.assign(s,{airportId,runwayId:a.runway.id,selectedHeading:Math.round(a.runway.heading)});
 setWeather(s,{referenceHeading:a.runway.heading,wind:{speedKt:0,directionDeg:a.runway.heading}});
 if(!s.airborne)initializeRunwayContact(s);return s;
}
