import {airportOf} from '../airports/registry.js';
import {FT,KT} from '../sim/constants.js';
import {starsFor} from './catalog.js';

export function flightReport(s){
 const {airline,result}=s;
 const cleared=!!result.levelCleared&&!s.mission.practice;
 const score=result.success&&!result.disposition&&Number.isFinite(result.score)?result.score:null;
 const route=airline&&{
  number:airline.flight.number,
  origin:airportOf(airline.origin),
  destination:airportOf(airline.destination),
  diversion:airline.diversion?.kind,
  planned:airline.diversion&&airportOf(airline.diversion.original)
 };
 // Taxiing and checkpoint retries can continue long after the landing.
 const contact=airline?.landingEvidence?.touchdown??s.touchdown;
 const metrics=[];
 if(Number.isFinite(contact?.descent))metrics.push(['接地下降率',Math.round(contact.descent*FT*60),'ft/min']);
 if(Number.isFinite(contact?.offset))metrics.push(['中心线偏差',contact.offset.toFixed(1),'m']);
 if(Number.isFinite(contact?.speed))metrics.push(['着陆速度',Math.round(contact.speed*KT),'kt']);
 const gates=airline?.landingEvidence?.gates??s.gates;
 return {number:route?.number??s.trainingFlight?.number,route,cleared,hasContact:!!contact,gates,score,stars:cleared&&score!==null?starsFor(score):0,metrics};
}
