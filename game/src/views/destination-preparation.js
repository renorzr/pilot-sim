import {arrivalTimeOfDay} from '../missions/arrival-state.js';
import {createFlight} from '../flight.js';
import {airportBaseId,runwayOf,airportOf} from '../airports/registry.js';

// Mission IDs belong to the airport; the selected runway is a separate frame.
// Appending "-landing" to e.g. jfk@04L is not a mission and falls back to the
// training airport, so the world manager can never warm that destination.
export function createDestinationPreview(airportId,flight){
 const baseId=airportBaseId(airportId);
 return createFlight('landing',{
  ...(airportOf(baseId).historicalLayout?{airportId:baseId,scenario:'full'}:{levelId:airportId==='us1549'?'history-us1549':baseId+'-landing'}),
  operationsSeed:flight?.operationsSeed,timeOfDay:arrivalTimeOfDay(flight),
  runwayId:runwayOf(airportId).id,
  ...(flight?.airline?{aircraft:flight.aircraft,weight:flight.weight,landingConfig:flight.landingConfig}:{}),
 });
}

// Touch browsers keep just the departure during taxi and initial climb.
// Once stable, both continuous flight and the optional cut use the same
// preparation path. Retain short transfers that enter enroute directly.
export function canPrepareDestination(airline,touch){
 if(!airline||airline.arrivalReached||airline.cruiseSkipped||airline.arrivalMode==='return')return false;
 return !touch||!['departure','climb'].includes(airline.phase);
}
