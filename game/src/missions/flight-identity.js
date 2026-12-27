import allocations from './flight-numbers.json' with {type:'json'};

// Published allocations are append-only. Neither the menu order nor runway
// variants, aircraft selection or the operational destination own the number.
const flights=new Map();
for(const [a,b,outbound,inbound] of allocations){
 for(const [from,to,value] of [[a,b,outbound],[b,a,inbound]]){
  const digits=String(value);
  flights.set(from+':'+to,Object.freeze({digits,number:'YJ'+digits,planId:'YJI'+digits}));
 }
}
export function flightIdentity(origin,destination){
 const flight=flights.get(origin+':'+destination);
 if(!flight)throw Error('Missing flight allocation '+origin+' → '+destination);
 return flight;
}

// Lesson IDs own these allocations. Reordering a menu must not renumber a flight.
const trainingFlights=new Map(Object.entries({
 taxi:'9101',takeoff:'9102',handling:'9103',energy:'9104','basic-landing':'9105',goaround:'9106',
 autopilot:'9201','ils-approach':'9202',circuit:'9203','night-landing':'9204',crosswind:'9205','low-visibility':'9206',
 'rejected-takeoff':'9301','athr-failure':'9302','flap-jam':'9303',windshear:'9304','engine-out':'9305','dual-glide':'9306'
}).map(([id,digits])=>[id,Object.freeze({training:true,digits,number:'YJ'+digits})]));
export function trainingIdentity(id){
 const flight=trainingFlights.get(id);
 if(!flight)throw Error('Missing training allocation '+id);
 return flight;
}
