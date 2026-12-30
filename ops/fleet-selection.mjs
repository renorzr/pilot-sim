// Use the same arrows and keyboard activation as a player. Wait for the
// rendered identity, so a late result from an earlier click cannot pass.
import {aircraftIdentity} from '../game/src/aircraft/catalog.js';
import {airlineLiveries} from '../game/src/missions/aircraft-selection.js';

export async function selectFleet(browser,{model,livery}){
 const current=()=>browser.evaluate('({...document.querySelector(".fleet-preview").dataset})');
 await browser.waitFor('!!document.querySelector(".fleet-preview")');
 let state=await current();
 if(model){
  const first=state.model;
  while(state.model!==model){
   await browser.evaluate('document.querySelector(".fleet-next").scrollIntoView({block:"nearest"})');
   await browser.click('.fleet-next');
   await browser.waitFor('document.querySelector(".fleet-preview").dataset.model!=='+JSON.stringify(state.model));
   state=await current();
   if(state.model===first)throw Error('Unknown aircraft '+model);
  }
 }
 if(livery){
  const paints=airlineLiveries(state.model);
  if(!paints.some(p=>p.id===livery))throw Error('Unknown livery '+livery);
  while(state.livery!==livery){
   await browser.evaluate('document.querySelector(".fleet-model").focus()');
   await browser.key('Enter','Enter');await browser.key('Enter','Enter','keyUp');
   await browser.waitFor('document.querySelector(".fleet-preview").dataset.livery!=='+JSON.stringify(state.livery));
   state=await current();
  }
 }
 const identity=aircraftIdentity({model:state.model,livery:state.livery});
 await browser.waitFor('document.querySelector(".fleet-model canvas")?.dataset.appearance==='+JSON.stringify(identity));
 return state;
}
