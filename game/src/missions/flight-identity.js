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
