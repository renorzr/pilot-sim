export const FAST_FORWARD_STOPS=Object.freeze([{rate:2,distance:0},{rate:4,distance:20},{rate:8,distance:90}].map(Object.freeze));
export function fastForwardRate(distance){let rate=2;for(const stop of FAST_FORWARD_STOPS)if(distance>=stop.distance)rate=stop.rate;return rate;}
