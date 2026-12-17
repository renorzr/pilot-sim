import assert from 'node:assert/strict';
import {writeFileSync,mkdirSync} from 'node:fs';
import {performance} from 'node:perf_hooks';
import {createFlight,advanceFlight} from '../../src/flight.js';
import {canSkipCruise} from '../../src/missions/airline.js';
import {pilotInput} from '../pilot.mjs';
function stable(value,seen=new Set()){
 if(value===null||typeof value==='string'||typeof value==='boolean')return value;
 if(typeof value==='number'){assert(Number.isFinite(value),'Fixture key numbers must be finite');return value;}
 assert(value&&typeof value==='object'&&(Array.isArray(value)||Object.getPrototypeOf(value)===Object.prototype),'Fixture keys must contain plain deterministic data');
 assert(!seen.has(value),'Fixture keys cannot contain cycles');seen.add(value);
 const result=Array.isArray(value)?value.map(v=>stable(v,seen)):Object.fromEntries(Object.keys(value).sort().map(k=>[k,stable(value[k],seen)]));
 seen.delete(value);return result;
}
function freeze(value,seen=new Set()){
 if(!value||typeof value!=='object'||seen.has(value))return value;
 // Flight states are plain structured-clone data. Refuse a mutable container
 // rather than pretending Object.freeze makes Map/Set/typed array data readonly.
 assert(Object.getPrototypeOf(value)===Object.prototype||Array.isArray(value),'Only plain flight state data may be shared');
 seen.add(value);for(const child of Object.values(value))freeze(child,seen);return Object.freeze(value);
}
const instances=[];
process.once('exit',()=>{if(process.env.PILOT_FIXTURE_TIMINGS){mkdirSync(process.env.PILOT_FIXTURE_TIMINGS,{recursive:true});writeFileSync(process.env.PILOT_FIXTURE_TIMINGS+'/'+process.pid+'.json',JSON.stringify({file:process.argv[1],fixtures:instances.map(f=>({...f.metrics,scenes:[...f.states.keys()]}))}));}});
export class IntegratedFixtures {
 constructor(){instances.push(this);this.states=new Map();this.metrics={builds:0,captures:0,hits:0,preparationMs:0};}
 key(spec){assert.doesNotThrow(()=>structuredClone(spec));return JSON.stringify(stable(spec));}
 remember(spec,state){const key=this.key(spec);if(!this.states.has(key)){this.states.set(key,freeze(structuredClone(state)));this.metrics.captures++;}}
 get(spec,prepare){
  const key=this.key(spec);let state=this.states.get(key);
  if(state)this.metrics.hits++;
  else{const start=performance.now();state=prepare();assert(state&&typeof state==='object');this.remember(spec,state);state=this.states.get(key);this.metrics.builds++;this.metrics.preparationMs+=performance.now()-start;}
  return structuredClone(state);
 }
}
// Scope is one Node test worker and one invocation. No disk snapshots, no old
// runs, no shared Three/Audio objects, and no identity rewrites during preparation.
export const integratedFixtures=new IntegratedFixtures();
export const cruiseSpec=(options={}, {skip=true}={})=>({scenario:'eligible-cruise-v1',options:{randomEvents:false,levelId:'kix-pkx',pilotVoice:'e',towerVoice:'g',destinationTowerVoice:'g',...options},dt:.02,maxTicks:75000,driver:'pilotInput-v1/skip-'+skip,weather:'mission-default',seed:'mission-default',faults:'mission-default',language:'zh'});
export function integratedCruise(options={},policy={}){
 const spec=cruiseSpec(options,policy);
 return integratedFixtures.get(spec,()=>{
  const s=createFlight(null,spec.options);
  for(let i=0;i<spec.maxTicks&&!s.result&&!canSkipCruise(s);i++)advanceFlight(s,pilotInput(s,{skip:!spec.driver.endsWith('false')}),spec.dt);
  assert(canSkipCruise(s),JSON.stringify({spec,time:s.time,result:s.result}));return s;
 });
}
