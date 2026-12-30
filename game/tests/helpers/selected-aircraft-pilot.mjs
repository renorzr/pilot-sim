import{advanceFlight,toggleAutoThrust,setDetent,toggleGear,stepFlaps,radioAltitude,KT}from'../../src/flight.js';
import{aircraftDefinition}from'../../src/aircraft/registry.js';
import{pilotInput,configureTakeoff}from'../pilot.mjs';import{groundPilot}from'../ground-pilot.mjs';import{a380PilotInput}from'./a380-pilot.mjs';
// Observational control driver. Flight motion and successful assessments are
// produced by the shared integrator, never by fixture poses or result setters.
export function selectedAircraftPilot(s,{skip=true,taxiSkip=true}={}){
 const ground=groundPilot(s,{skip:taxiSkip});if(ground)return ground;
 const d=aircraftDefinition(s);
 if(!s.airborne&&!s.landed){configureTakeoff(s);setDetent(s,'TOGA');return{pitch:s.speed*KT>=d.operations.rotationSpeedKt&&s.pitch<(d.operations.rotationPitchRad??.20)?1:0};}
 // On the 747 TOGA and CL are manual takeovers. Engage A/T after liftoff.
 if(d.id==='b747-400'&&s.airline&&s.airborne&&s.mode==='takeoff'&&radioAltitude(s)>150&&!s.autoThrust)toggleAutoThrust(s);
 if(d.id==='a330-342'&&s.airline&&s.airborne&&!s.landed&&s.mode!=='landing'){
  if(radioAltitude(s)>150&&s.throttle>.845)setDetent(s,'CL');
  if(radioAltitude(s)>500&&s.flaps>0&&Math.abs(s.flapPosition-s.flaps)<.05)stepFlaps(s,-1);
 }
 if(d.id==='a380'&&s.mission.kind!=='airline')return a380PilotInput(s);
 // The heavier route preset needs more deceleration distance to sustain
 // stable airspeed before the 1,000 ft gate. Use the normal gear control.
 if(d.id==='a380'&&s.mode==='landing'&&s.airborne&&!s.goAround&&!s.gear&&s.z<12500)toggleGear(s);
 return pilotInput(s,{skip});
}
export function flySelectedAircraft(s,{max=2400,onStep=()=>{},...options}={}){for(let i=0;i<max*50&&!s.result;i++){advanceFlight(s,selectedAircraftPilot(s,options),.02);onStep(s);}return s;}
