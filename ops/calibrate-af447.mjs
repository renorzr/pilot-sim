// Reproducible game-state calibration, never an accident/FDR reconstruction.
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {createFlight,advanceFlight,KT,FT,RAD,setMotion} from '../game/src/flight.js';
import {createEngines,stepEngines} from '../game/src/sim/engines.js';
import {createFlightEnvelope} from '../game/src/sim/flight-envelope.js';
import {recoveryPilot} from '../game/tests/helpers/af447-pilot.mjs';
import {createVisibleRecoveryPilot,visibleObservation} from '../game/tests/helpers/af447-visible-pilot.mjs';
import {AF447_CHALLENGE_SNAPSHOT} from '../game/src/history/af447/profile.js';
export function originalChallenge(){
 const s=createFlight(null,{levelId:'history-af447',af447:{mode:'challenge'}});
 Object.assign(s,{time:0,x:0,z:0,y:37000/FT,pitch:12*RAD,roll:6*RAD,yaw:0,pitchRate:0,rollRate:0,yawRate:0,stickPitch:0,stickRoll:0,speed:202/KT,verticalSpeed:-18,throttle:.78});
 s.weather.timeOffset=0;s.flightEnvelope=createFlightEnvelope();s.engines=createEngines(.78,s);s.systems.heldCommands=[.78,.78];s.systems.thrustLocked=true;
 setMotion(s);stepEngines(s,0,0);s.airDataSensors.age=42;Object.assign(s.af447,{startAltitude:s.y,minimumAltitude:s.y,stableSeconds:0,stallSeen:false,recoverySeen:false,wasStalled:false,stallEntries:0,stallSeconds:0,maxAlpha:s.airData.alpha});
 return s;
}
export function candidate(seconds){const s=originalChallenge();for(let i=0;i<seconds*100;i++)advanceFlight(s,{stick:{pitch:.12,roll:0}},.01);return s;}
export function trajectory({delay=0,visible=false,strategy='alpha',wrong}={}){
 const s=createFlight(null,{levelId:'history-af447',af447:{mode:'challenge'}}),pilot=createVisibleRecoveryPilot();let maximumOverspeed=0;
 for(let i=0;i<30000&&!s.result;i++){
  const u=wrong?wrong(s):s.time<delay?{stick:{pitch:.12,roll:0}}:visible?pilot(visibleObservation(s)):recoveryPilot(s,strategy);
  advanceFlight(s,u,.01);maximumOverspeed=Math.max(maximumOverspeed,...s.flightEnvelope.exposure.structure);
 }
 return{success:!!s.result?.success,reason:s.result?.reason,time:s.time,loss:s.af447.startAltitude-s.af447.minimumAltitude,minimumAltitude:s.af447.minimumAltitude,stallSeconds:s.af447.stallSeconds,stallEntries:s.af447.stallEntries,damage:s.flightEnvelope.damage.structure,maximumOverspeed,score:s.result?.score};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const c=candidate(15);for(const key of ['x','y','z','pitch','pitchRate','roll','yaw'])assert(Math.abs(c[key]-AF447_CHALLENGE_SNAPSHOT[key])<1e-9,key);
 const report={integration:{dt:.01,stickPitch:.12,thrustLocked:.78},candidates:[15,30,45].map(seconds=>{const s=candidate(seconds);return{seconds,altitudeFt:s.y*FT,iasKt:s.speed*KT,alphaDeg:s.airData.alpha/RAD,pitchDeg:s.pitch/RAD,sinkMps:s.verticalSpeed,q:s.airData.q,damage:s.flightEnvelope.damage.structure};}),trajectories:[...['alpha','attitude'].map(strategy=>({strategy,...trajectory({strategy})})),{strategy:'visible',...trajectory({visible:true})},...[5,15,30,45,60].map(delay=>({delay,...trajectory({delay})})),...Object.entries({aft:()=>({pitch:1,throttle:1}),thrust:()=>({throttle:1}),dive:()=>({pitch:-1,throttle:1}),earlyPull:s=>s.time<30?recoveryPilot(s):{pitch:1,throttle:1}}).map(([wrong,pilot])=>({wrong,...trajectory({wrong:pilot})}))]};
 console.log(JSON.stringify(report,null,2));
}
