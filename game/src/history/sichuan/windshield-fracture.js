import{clamp}from'../../sim/constants.js';
export const WINDSHIELD_CRACK_SECONDS=1.6;
// Use recorded flight time rather than a CSS clock, so pause, retries and seeks
// show the same stage of fracture as the original flight.
export function windshieldCrackProgress(s){const q=s.sichuan;if(!q?.cracked||q.broken)return 0;const u=clamp((s.time-q.crackAt)/WINDSHIELD_CRACK_SECONDS,0,1);return u*u*(3-2*u);}
