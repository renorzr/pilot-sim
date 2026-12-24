import test from 'node:test';
import assert from 'node:assert/strict';
import {airbusFcu,fcuFamily,toggleFcuPower} from '../src/aircraft/airbus-fcu.js';
import {createFlight,FT,toggleApproach} from '../src/flight.js';
import {airportOf} from '../src/airports/registry.js';

for(const model of ['a319','a320','a321-211','a330-203','a330-342','a380']){
 test(model+' independent FCU channels, commands and power',()=>{
  const s=createFlight('landing',{aircraft:{model},operationsSeed:32});
  assert.equal(s.aircraft.model,model);
  assert.equal(fcuFamily[model],model.startsWith('a330')?'a330':model==='a380'?'a380':'a320');
  const read=()=>airbusFcu(s);
  assert.deepEqual(read(),{powered:true,spd:{digits:'---',dot:true},hdg:{digits:'---',dot:true},
   alt:{digits:'03000',dot:true},vs:{digits:'----',dot:false}});
  s.speedMode='selected';s.selectedSpeed=95;
  assert.deepEqual(read().spd,{digits:'095',dot:false});
  assert.equal(read().hdg.dot,true);
  toggleApproach(s);
  s.speedMode='managed';
  for(const [heading,digits] of [[-5,'355'],[4,'004'],[359.7,'000'],[725,'005']]){
   s.selectedHeading=heading;
   assert.deepEqual(read().hdg,{digits,dot:false});
   assert.equal(read().spd.dot,true);
  }
  s.apprArmed=true;
  assert.equal(read().hdg.dot,false);
  assert.equal(read().alt.dot,false);
  s.locCaptured=true;
  assert.equal(read().hdg.dot,true);
  assert.equal(read().alt.dot,false);
  s.verticalSpeed=10;
  for(const [command,digits] of [[800,'+0800'],[-1250,'-1250'],[0,'+0000'],[-.1,'+0000'],[10000,'----'],[NaN,'----']]){
   s.guidance.verticalSpeed=command/(FT*60);
   assert.equal(read().vs.digits,digits);
  }
  s.guidance.verticalSpeed=3;s.flightDirector=false;
  assert.equal(read().vs.digits,'----');
  s.autoPilot=true;
  assert.equal(read().vs.digits,'+0591');
  const before=read();
  toggleFcuPower(s);
  assert.equal(s.systems.power,undefined);
  for(const key of ['spd','hdg','alt','vs'])assert.deepEqual(read()[key],{digits:'',dot:false});
  toggleFcuPower(s);assert.deepEqual(read(),before);
  s.systems.emergencyPower=true;assert.equal(read().powered,false);
  s.selectedAltitude=14000;s.systems.emergencyPower=false;
  assert.equal(read().alt.digits,'14000');
 });
}

test('QF32 overrides are visible immediately, including zero heading',()=>{
 const s=createFlight(null,{levelId:'history-qf32'});
 assert.equal(airbusFcu(s).hdg.dot,true);
 Object.assign(s.qf32,{speedOverride:205,headingOverride:0,altitudeOverride:6000});
 const r=airbusFcu(s);
 assert.deepEqual(r.spd,{digits:'205',dot:false});
 assert.deepEqual(r.hdg,{digits:'000',dot:false});
 assert.deepEqual(r.alt,{digits:'06000',dot:false});
});

test('airline navigation keeps selected MSL altitude visible while managing the path',()=>{
 const s=createFlight('landing',{airportId:'shuangliu',scenario:'full'});
 s.airline={phase:'arrival',navigation:{kind:'arrival',complete:false}};
 const r=airbusFcu(s);
 assert.equal(r.hdg.dot,true);
 assert.equal(r.alt.dot,true);
 assert.equal(r.alt.digits,String(Math.round(3000+airportOf(s).elevationM*FT)).padStart(5,'0'));
 assert.equal(r.vs.digits,'----');
 s.airline.navigation.complete=true;
 assert.equal(airbusFcu(s).hdg.dot,false);
});
