import {AIRPORTS,airportOf,airportBaseId,runwayOf} from '../airports/registry.js';
import {airportSupportsAircraft} from './aircraft-selection.js';
import {continuousCoordinates,startContinuousRoute,routeProfile} from './continuous-route.js';
import {geoBearing,geoDistance} from './route-geography.js';
import {preserveDeparture} from './arrival-state.js';
import {arrivalNavigation} from './airline-navigation.js';
import {archiveApproach} from './arrival.js';
import {clearRadioEvents} from '../comms/radio.js';
import {FT} from '../sim/constants.js';
import {installAirlineApproachWeather} from './approach-weather.js';

// Powered diversions use the existing continuous handoff. The game has no fuel
// model, so offer the nearest compatible alternate in the local terminal area.
export function emergencyOptions(s){
 const a=s.airline;
 if(!a||a.diversion||!s.airborne||s.landed||s.result||!s.engines.some(e=>e.status==='running')||
  !a.eventPlan?.events.some(e=>e.level>=2&&e.status==='active'))return [];
 const altitude=(s.y-runwayOf(s).ground)*FT;
 if(a.phase==='approach'&&!s.goAround&&!s.route?.active||altitude<500||s.goAround&&(altitude<1500||s.verticalSpeed<0))return [];
 const position=continuousCoordinates(s);
 const nearby=ap=>geoDistance(position,ap.data.airport);
 const origin=airportOf(a.origin);
 const alternate=AIRPORTS.filter(ap=>![airportBaseId(origin),airportBaseId(a.destination)].includes(ap.id)&&
  nearby(ap)<=180000&&airportSupportsAircraft(ap,s.aircraft.model)).sort((x,y)=>nearby(x)-nearby(y))[0];
 const options=[];
 if(nearby(origin)<=180000)options.push({kind:'return',airport:origin});
 if(alternate)options.push({kind:'divert',airport:alternate});
 return options;
}
export function redirectFlight(s,id){
 const choice=emergencyOptions(s).find(o=>o.airport.id===id);
 if(!choice)return false;
 const a=s.airline,from=airportOf(s),to=choice.airport,geo=continuousCoordinates(s);
 preserveDeparture(s);
 if(s.mode==='landing')archiveApproach(s,'应急改航');
 s.route=null;s.goAround=false;s.mission.recovery=null;s.ground=null;s.mode='enroute';
 s.landingChecklistConfirmed=false;s.gates=[];s.spokenHeights=[];s.unstableSeconds=0;
 s.phase='enroute';s.routeProtection=null;
 clearRadioEvents(s,'atc-');
 a.diversion={kind:choice.kind,original:a.destination,target:id,time:s.time};
 a.eventPlan.revision++;
 Object.assign(a,{destination:id,arrivalReached:false,cruiseSkipped:false,approachClearance:null,descentStarted:false,waitingForArrival:false,stableSeconds:0,departureStableSeconds:0});
 if(id===from.id){
  const entry={x:s.x,z:s.z,yaw:s.yaw,altitude:(s.y-runwayOf(s).ground)*FT};
  a.navigation=arrivalNavigation(a.origin,id,{entry,aircraft:s.aircraft});
  a.arrivalReached=true;a.phase='arrival';a.arrivalMode='return';
  a.distanceKm=0;installAirlineApproachWeather(s);
  s.arrival={...entry,requiresPreparation:true};s.scenario='full';
  s.selectedAltitude=a.navigation.altitude;
 }else{
  a.distanceKm=geoDistance(geo,to.data.airport)/1000;
  a.profile=routeProfile(from.id,id,a.distanceKm,{altitude:5000});
  const arrival=arrivalNavigation(from.id,id,{arrivalRadial:geoBearing(to.data.airport,geo),aircraft:s.aircraft});
  startContinuousRoute(s,arrival,geo);
 }
 return true;
}

export function emergencyLanding(s){
 const a=s.airline;
 if(!a||!s.landed||!s.touchdown||s.goAround||s.result||s.impact||s.airborne)return;
 const forced=s.engines.every(e=>e.status!=='running')&&a.eventPlan?.events.some(e=>e.type==='dual'&&e.firedAt!=null);
 const kind=forced?'forced':a.diversion?.kind??(s.systems.flapsJammed?'emergency':null);
 if(!kind||!a.arrivalReached||s.airportId!==a.destination||a.diversion&&a.diversion.target!==s.airportId)return;
 const r=runwayOf(s);
 if(Math.abs(s.x)>r.width/2||s.z>5||s.z< -r.length){
  s.result={success:false,physicalSuccess:false,levelCleared:false,title:'滑出跑道',detail:'小幅操纵方向保持中心线，使用刹车减速。',score:0};
 }else if(s.airData.groundSpeed<.6&&s.throttle<=.025){
  a.phase='complete';
  const title={forced:'迫降安全停稳',return:'返航安全停稳',divert:'备降安全停稳',emergency:'应急着陆安全停稳'}[kind];
  s.result={success:true,physicalSuccess:true,levelCleared:false,disposition:kind,title,detail:'已在跑道安全停稳，原航班未完成。',score:0};
 }
 return true;
}
