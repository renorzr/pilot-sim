import {selectFleet} from './fleet-selection.mjs';
import {AIRPORTS} from '../game/src/airports/registry.js';
// Drive the same city -> airport -> practice flow as the player. No pose or
// result mutation; callers retain their own loading and flight checks.
export async function chooseAirportPractice(browser,levelId,{keyboard=false,night=false,runway,model}={}){
 const airportId=levelId.replace(/-(takeoff|landing)$/,''),airport=AIRPORTS.find(a=>a.id===airportId);
 if(!airport)throw new Error('Unknown practice airport: '+airportId);
 async function click(selector){
  await browser.evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'nearest'})`);
  await browser.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
  await browser.click(selector);
 }
 if(!await browser.evaluate('!!document.querySelector(".world-route-map")')){
  if(await browser.evaluate('!!document.querySelector(".menu-home")'))await click('.menu-home');
  await click('[data-stage-id="airline"]');
 }
 await browser.waitFor('!!document.querySelector(".world-route-map")');
 const marker=`[data-city-id="${airport.cityId||airport.id}"] circle:last-of-type`;
 if(!await browser.evaluate(`!!document.querySelector(${JSON.stringify(marker)})`))await click('.map-zoom');
 const alreadySelected=await browser.evaluate(`document.querySelector('.practice-entry')?.dataset.selectedAirport===${JSON.stringify(airportId)}`);
 if(!alreadySelected&&keyboard){
  // Close markers can share a hit area on small landscape maps.
  await browser.evaluate(`document.querySelector(${JSON.stringify(marker)}).closest('[data-city-id]').focus()`);
  await browser.key('Enter','Enter');await browser.key('Enter','Enter','keyUp');
 }else if(!alreadySelected)await click(marker);
 const option=`[data-airport-option="${airportId}"]`;
 if(await browser.evaluate(`!!document.querySelector(${JSON.stringify(option)})`))await click(option);
 if(!await browser.evaluate('document.querySelector(".practice-entry").open'))await click('.practice-entry summary');
 const mission=`[data-level-id="${levelId}"]`;
 await browser.waitFor(`!!document.querySelector(${JSON.stringify(mission)})`);
 async function select(selector,value){
  const index=await browser.evaluate(`Array.from(document.querySelector('${selector}').options).findIndex(o=>o.value===${JSON.stringify(value)})`);
  if(index<0)throw Error('Missing option '+value);
  await browser.evaluate(`document.querySelector('${selector}').focus()`);
  for(const key of ['Home',...Array(index).fill('ArrowDown'),'Enter']){
   await browser.key(key,key);await browser.key(key,key,'keyUp');
  }
 }
 if(runway)await select('[data-practice-runway]',runway);
 if(model)await selectFleet(browser,{model});
 if(night&&await browser.evaluate(`!!document.querySelector('[data-lighting="practice"]')`))
  await click('[data-lighting="practice"]:last-child');
 await click(mission);
}

export async function chooseMapAirport(browser,airportId){
 const airport=AIRPORTS.find(a=>a.id===airportId);if(!airport)throw Error('Unknown airport: '+airportId);
 const settle=()=>browser.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
 async function click(selector){await browser.evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'nearest'})`);await settle();await browser.click(selector);await settle();}
 const marker=`[data-city-id="${airport.cityId||airport.id}"] circle:last-of-type`;
 if(!await browser.evaluate(`!!document.querySelector(${JSON.stringify(marker)})`))await click('.map-zoom');
 await click(marker);
 const option=`[data-airport-option="${airportId}"]`;if(await browser.evaluate(`!!document.querySelector(${JSON.stringify(option)})`))await click(option);
}
