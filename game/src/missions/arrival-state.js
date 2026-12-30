import {layoutIdentity} from '../airports/layout-identity.js';
import {airportOf} from '../airports/registry.js';
import {RAD} from '../sim/constants.js';
import {rotateFlightVector} from './route-geography.js';

// Continuous flight keeps the live aircraft. Only a manual cut has to carry
// these flight-owned records into a fresh set of approach controls and timers.
const flightRecords=[
 'airborneSeconds','airborneMeters',
 'levelId','operationsSeed','timeOfDay','mission','airline','aircraft','weight','landingConfig','vapp','runways',
 'weather','systems','engines','flightEnvelope','alerts','taxiAssessment','approachAttempts','landingAttempts',
];

export const arrivalTimeOfDay=s=>s?.airline?.timePlan?.arrival??s?.timeOfDay;

export function preserveDeparture(s,a=s.airline){
 a.departureEvidence??=structuredClone(s.ground);
 a.departureRouteEvidence??=structuredClone(a.navigation);
 a.departureCut??={x:s.x,y:s.y,z:s.z,time:s.time};
}

// Game estimates at 830 km/h, in kg/hour for the whole aircraft. This
// ledger is independent of the calibrated landing mass and flight controls.
const cruiseKgPerHour={a319:2300,a320:2500,'a321-211':2800,'737-300':2400,'a330-342':5800,a380:12000,'b747-400':10500};
export function prepareCruiseCut(s,preset,remainingM,transitionRadio){
 // The transition camera retains a shallow source frame through black.
 // Detach flight records before changing navigation or rotating weather.
 for(const key of flightRecords)if(key in s)preset[key]=structuredClone(s[key]);
 const a=preset.airline;
 preserveDeparture(s,a);
 const hours=remainingM/830000,skipped=hours*3600;
 preset.time=s.time+skipped;
 preset.mission.stableSeconds=0;
 Object.assign(a,{cruiseSkipped:true,cruiseSkipMode:'manual',skippedCruiseSeconds:skipped,
  skippedCruiseDistanceM:remainingM,skippedCruiseFuelKg:hours*cruiseKgPerHour[s.aircraft.model],
  previewStarted:preset.time,introSkipped:false,stableSeconds:0});
 preset.autoThrust=preset.autoThrustActive=s.autoThrust&&s.systems.autoThrustAvailable;
 if(s.systems.flapsJammed||s.flightEnvelope?.flapJam!=null){
  for(const key of ['flaps','flapPosition','slatAngle','highLiftLever','plusF'])preset[key]=s[key];
 }
 if(s.flightEnvelope?.gearJam!=null)preset.gearPosition=s.flightEnvelope.gearJam;
 const radio=transitionRadio??s.radio;
 Object.assign(preset.radio,{contacts:structuredClone(radio.contacts),sequence:radio.sequence,language:s.radio.language,
  emergency:structuredClone(s.radio.emergency),monitor:structuredClone(s.radio.monitor),
  history:structuredClone([...s.radio.history,...(transitionRadio?.history??[])].slice(-12))});
 // Keep unfinished emergency calls, but discard obsolete route clearances.
 for(const line of [s.radio.active,...s.radio.pending]){
  if(!line?.emergency)continue;
  preset.radio.pending.push({...structuredClone(line),expires:preset.time+120});
 }
 if(s.radio.emergency)preset.radio.fired[s.radio.emergency.event]=true;
 enterDestination(preset,airportOf(s),'skipped');
}

// Environment settings and runtime seeds belong to weather. Compass wind
// stays absolute; local vectors and cells follow the runway frame. Only the
// approach pulse is destination-owned, installed when guidance actually starts.
export function enterDestination(s,from,mode){
 const a=s.airline,to=airportOf(a.destination),angle=(to.runway.heading-from.runway.heading)*RAD;
 const elevationDelta=from.elevationM-to.elevationM,w=s.weather;
 Object.assign(s,{airportId:to.id,timeOfDay:arrivalTimeOfDay(s),airportLayout:layoutIdentity(to),runwayId:to.runway.id,
  mode:'enroute',scenario:'full',ground:null});
 Object.assign(a,{arrivalReached:true,arrivalMode:mode,phase:mode==='continuous'?'arrival':'arrival-preview',waitingForArrival:false});
 s.radio.towerVoice=s.radio.towerVoices?.[a.destination]??s.radio.towerVoice;
 delete w.approach;
 w.referenceHeading=to.runway.heading;
 if(mode==='continuous')w.densityOffset=(w.densityOffset||0)-elevationDelta;
 w.noiseRotation=(w.noiseRotation||0)+angle;
 if(w.shear)w.shear={...w.shear,base:w.shear.base+elevationDelta,delta:rotateFlightVector({x:0,z:0,...w.shear.delta},angle)};
 w.disturbances=w.disturbances.map(f=>{
  const p=from.unproject(f.x,f.z);
  return {...f,...to.project(p.longitude,p.latitude),base:f.base+elevationDelta,top:f.top+elevationDelta,
   rotation:(f.rotation||0)+angle,wind:rotateFlightVector({x:0,z:0,...f.wind},angle)};
 });
 s.headwind=w.wind.speedKt*Math.cos((w.wind.directionDeg-w.referenceHeading)*RAD);
 s.windDirection=w.wind.directionDeg;
 return {angle,elevationDelta};
}
