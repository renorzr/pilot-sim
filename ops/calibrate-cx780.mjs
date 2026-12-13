import {flyCx780} from '../game/tests/helpers/cx780-pilot.mjs';

const {s,stop,evidence}=flyCx780({brakeDelay:4,reverseDelay:9});
console.log(JSON.stringify({
 result:s.result,touchdown:s.touchdown,stop,
 stoppingDistanceM:stop?s.touchdown.z-stop.z:null,
 energyMJ:s.cx780.wheels.map(wheel=>wheel.energyJ/1e6),
 ...evidence,
},null,2));
if(!s.result?.success)process.exitCode=1;
