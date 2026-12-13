import assert from 'node:assert/strict';
import {flyCx780} from '../game/tests/helpers/cx780-pilot.mjs';

const scenarios=[
 ['historical reference',{brakeDelay:4,reverseDelay:9,cycleRight:true},'hot'],
 ['delayed reverse',{reverseDelay:16},'fire'],
 ['glide from final',{cutAt:3200},'hot'],
 ['insufficient glide energy',{cutAt:20000},null],
 ['no brakes',{noBrakes:true},null],
];
for(const [name,inputs,thermalOutcome] of scenarios){
 const {s,stop,evidence}=flyCx780(inputs);
 console.log(JSON.stringify({
  name,result:s.result,touchdown:s.touchdown,stop,
  stoppingDistanceM:stop?s.touchdown.z-stop.z:null,
  energyMJ:s.cx780.wheels.map(wheel=>wheel.energyJ/1e6),
  ...evidence,
 }));
 assert.equal(s.result?.thermalOutcome??null,thermalOutcome,name);
 if(inputs.cutAt===3200)assert.equal(s.result.disposition,'glide');
 if(inputs.cutAt===20000)assert.equal(s.cx780.failure,'water');
 if(inputs.noBrakes)assert.equal(s.cx780.failure,'overrun');
}
