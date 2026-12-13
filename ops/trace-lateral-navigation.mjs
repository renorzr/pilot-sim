// Every 100 Hz physical observation through normal controls. Numerical QA is
// separate from the native browser regression; no flight pose/index setters.
import {evidenceDirectory} from './qa/run.mjs';
import {createWriteStream} from 'node:fs';
import {mkdir,writeFile} from 'node:fs/promises';
import {once} from 'node:events';
import {createFlight,advanceFlight,KT} from '../game/src/flight.js';
import {airlineTarget,airportAltitude} from '../game/src/missions/airline-navigation.js';
import {pilotInput} from '../game/tests/pilot.mjs';
const evidence = await evidenceDirectory('trace-lateral-navigation', 'trace-lateral-navigation');
const route=process.argv[2]||'hgh-ctu',runway=process.argv[3]||'06',label=process.argv[4]||'current';
await mkdir(`${evidence}/lateral-navigation`,{recursive:true});
const s=createFlight(null,{levelId:route,runways:{xiaoshan:runway}}),out=createWriteStream(`${evidence}/lateral-navigation/${label}-${route}-${runway}-ticks.ndjson`),switches=[];let old='',ticks=0,maxCross=0;
for(let i=0;i<1800/.01&&!s.result&&!s.airline.continuous;i++){
 advanceFlight(s,pilotInput(s,{skip:false}),.01);if(!s.airborne)continue;
 const n=s.airline.navigation,t=airlineTarget(s);if(!t)continue;
 const key=n.kind+':'+n.index+':'+(t.mode??(t.headingMode?'HDG':'TRACK'))+':'+!!n.transition;
 if(key!==old){switches.push({time:s.time,key,x:s.x,z:s.z,cross:t.cross});old=key;}
 maxCross=Math.max(maxCross,Math.abs(t.cross));ticks++;
 const sample={time:s.time,airport:s.airportId,index:n.index,mode:t.mode,clearance:s.atc.clearance?.key,contract:t.contract,headingMode:t.headingMode,targetTrack:t.track,targetHeading:s.lateralControl?.heading,heading:s.yaw,groundTrack:s.airData.groundTrack,x:s.x,z:s.z,msl:airportAltitude(s),ias:s.speed*KT,groundSpeed:s.airData.groundSpeed,wind:s.airData.wind,cross:t.cross,along:t.along,turn:!!n.transition,curvature:t.curvature,roll:s.roll,bankCommand:s.guidance.roll,passed:n.visited,restrictionMissed:n.restrictionMissed,monitorDistance:s.routeProtection?.distance,monitorTimers:s.routeProtection?.timers};
 if(!out.write(JSON.stringify(sample)+'\n'))await once(out,'drain');
}
out.end();await once(out,'finish');
const summary={route,runway,label,ticks,maxCross,switches,result:s.result,continuous:!!s.airline.continuous,navigation:s.airline.departureRouteEvidence||s.airline.navigation};
await writeFile(`${evidence}/lateral-navigation/${label}-${route}-${runway}-summary.json`,JSON.stringify(summary,null,2));console.log(JSON.stringify({route,runway,label,ticks,maxCross,switches,result:s.result,continuous:summary.continuous}));
if(label==='current'&&!summary.continuous)process.exitCode=1;
