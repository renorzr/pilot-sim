import {createFlight} from '../flight.js';
import {airportBaseId,runwayOf} from '../airports/registry.js';

// Mission IDs belong to the airport; the selected runway is a separate frame.
// Appending "-landing" to e.g. jfk@04L is not a mission and falls back to the
// training airport, so the world manager can never warm that destination.
export function createDestinationPreview(airportId,flight){
 return createFlight(null,{
  levelId:airportId==='us1549'?'history-us1549':airportBaseId(airportId)+'-landing',
  runwayId:runwayOf(airportId).id,
  ...(flight?.airline?{aircraft:flight.aircraft,weight:flight.weight,landingConfig:flight.landingConfig}:{}),
 });
}
