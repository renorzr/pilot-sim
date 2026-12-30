import {holdRadioForPlayback} from '../comms/radio.js';
import {advanceFlight}from'../flight.js';
import {isRealAirport}from '../airports/registry.js';
import {createViewState,setViewMode} from './view-state.js';
import {airportIntro}from '../missions/ground.js';
import {createHistoricalIntro,advanceHistoricalPresentation} from '../history/presentation.js';

export const AIRPORT_PRESENTATION_SECONDS=10;
// Standalone arrival practice has no airline/ground preview phase. Its short
// UI-only presentation clock leaves the entire physical flight untouched.
export function createAirportPresentation(flight){
 if(flight.cx780)return null;
 if(flight.ci605?.story)return flight.mission.practice?null:{kind:'ci605-intro',active:true,elapsed:0,duration:22};
 if(flight.sichuan&&!flight.mission.practice)return{kind:'sichuan-intro',active:true,elapsed:0,duration:8,cockpitAt:4,strikeAt:flight.sichuan.crackAt,struck:false,visual:flight,accumulator:0};
 if(flight.qf32&&!flight.mission.practice)return{kind:'qf32-intro',active:true,elapsed:0,duration:17,strikeAt:15,struck:false,visual:flight,accumulator:0};
 if(flight.historical)return createHistoricalIntro(flight);
 return isRealAirport(flight)&&flight.mode==='landing'&&!flight.airline?{active:true,elapsed:0,duration:AIRPORT_PRESENTATION_SECONDS}:null;
}
export function advanceAirportPresentation(presentation,dt,playing=true,options={}){
 // Opening sequences advance the visual flight outside the normal live loop.
 if(playing&&presentation?.active&&presentation.kind?.endsWith('-intro')&&presentation.visual&&options.radioMedia){
  holdRadioForPlayback(presentation.visual,options.radioMedia,Math.min(.5,dt),options.now);
 }
 if(['qf32-intro','sichuan-intro'].includes(presentation?.kind)){const p=presentation;if(!p.active)return false;if(!playing)return true;const step=Math.max(0,Math.min(dt,.5,p.duration-p.elapsed));p.elapsed+=step;p.accumulator+=step;while(p.accumulator>=.01-1e-9){p.accumulator-=.01;advanceFlight(p.visual,{},.01);options.onStep?.(p.visual);}p.struck=p.visual.qf32?.triggered??p.visual.sichuan?.cracked;if(p.elapsed>=p.duration-1e-9)p.active=false;return true;}
 if(presentation?.kind?.startsWith('history-'))return advanceHistoricalPresentation(presentation,dt,playing,options);
 if(!presentation?.active)return false;
 if(!playing)return true;
 presentation.elapsed=Math.min(presentation.duration,presentation.elapsed+Math.max(0,Math.min(presentation.kind==='ci605-intro'?2:.5,Number.isFinite(dt)?dt:0)));
 if(presentation.elapsed>=presentation.duration-1e-9)presentation.active=false;
 return true;
}
export function finishAirportPresentation(presentation){if(!presentation?.active)return false;presentation.active=false;return true;}
export const airportPresentationActive=(flight,presentation)=>!!(airportIntro(flight)||presentation?.active);

// Discard the apron orbit at handoff. Later taxi view changes belong to the pilot.
const apronViews=new WeakMap();
export function onApron(s){
 return s.ground?.stage==='leaving'||s.ground?.stage==='gate'&&!airportIntro(s);
}
export function activeView(s,selected){
 if(!onApron(s)){
  const orbit=apronViews.get(s);
  if(orbit&&s.ground?.stage==='taxi'){
   setViewMode(selected,'cockpit');
   apronViews.delete(s);
  }
  return selected;
 }
 if(!apronViews.has(s))apronViews.set(s,{...createViewState('exterior'),azimuth:1.78,elevation:.55,distance:63});
 return apronViews.get(s);
}
