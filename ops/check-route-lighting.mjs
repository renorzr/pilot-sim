// Same local Vite inputs and CDP connection as check-night-views.mjs.
import assert from 'node:assert/strict';
import {connect} from './cdp.mjs';
import {AIRLINE_ROUTES} from '../game/src/missions/catalog.js';

const base=new URL(process.argv[2]);
assert(['localhost','127.0.0.1'].includes(base.hostname));
for(const [levelId,minutes] of [['sha-pvg',25],['pkx-sin',340]]){
 const route=AIRLINE_ROUTES.find(r=>r.id===levelId);
 assert.equal(route.estimatedMinutes,minutes);
 const skip=minutes>180;
 for(const airport of [route.origin,route.destination]){
  if(process.argv.length>3&&!process.argv.slice(3).includes(airport))continue;
  const start=Date.now(),b=await connect(new URL('scripts/night-views.html?airport='+airport,base).href,640,360);
  try{
   await b.waitFor('typeof routeFrames==="function"',90000);
   const values={};
   for(const day of [true,false]){
    const draws=day?[0,.5]:[.5,0];
    const rows=await b.evaluate('routeFrames('+JSON.stringify(levelId)+','+JSON.stringify(draws)+','+skip+')');
    console.log(airport,(Date.now()-start)/1000,rows);
    const departure=airport===route.origin;
    assert.deepEqual(rows.map(r=>r.stage),departure?['departure']:['preview',skip?'skipped':'continuous']);
    const expected=(departure||!skip?day:!day)?'day':'night';
    for(const row of rows){
     assert.equal(row.timeOfDay,expected);
     assert.equal(row.error,0);
     assert(row.triangles>10000);
     (values[row.stage]??={})[expected]=row.brightness;
    }
   }
   for(const [stage,v] of Object.entries(values))assert(v.day>v.night+20,airport+' '+stage+' '+JSON.stringify(v));
  }finally{await b.close();}
 }
}
