import{clamp,KT}from'../../sim/constants.js';
import{msl}from'./geometry.js';
// Authored game estimates, not medical timings or core-temperature simulation.
export function windshieldBuffet(s){const q=s.sichuan;if(!q?.broken||!s.airborne)return 0;const age=s.time-q.brokenAt;if(age<0)return 0;return clamp((s.airData?.ias??s.speed)/145,.15,1.3)*(1+.8*Math.exp(-age*2));}
// IAS already accounts for density. Keep high-speed emergency handling, taper
// smoothly into the final-approach band, and never assign/level aircraft attitude.
export function windshieldUpsetFactor(s){if(!s.sichuan?.broken||!s.airborne)return 0;const u=clamp(((s.airData?.ias??s.speed)*KT-175)/105,0,1);return u*u*(3-2*u);}
export function updateSichuanEnvironment(s,dt,random=Math.random){const q=s.sichuan,alt=msl(s);
 const clear=clamp((alt-1800)/4500,0,1);s.weather.visibility=80000+40000*clear*clear*(3-2*clear);s.weather.overcast=0;s.weather.rain=0;
 if(!q.broken)return;
 const buffet=windshieldBuffet(s),upset=windshieldUpsetFactor(s),working=s.airborne&&!q.controlling;
 q.handsAway=working&&!q.stabilizing?Math.min(1.17,(q.handsAway||0)+dt):Math.max(0,(q.handsAway||0)-dt*2);
 // Latch both signs for this unattended episode. Sustained correction rearms
 // the next episode; frame timing, light buffet and speed changes cannot flip it.
 if(q.handsAway===0)q.upsetDirection=null;
 if(q.handsAway>.12&&upset>0&&!q.upsetDirection)q.upsetDirection={pitch:random()<.5?-1:1,roll:random()<.5?-1:1};
 const away=clamp(((q.handsAway||0)-.12)/1.05,0,1);
 const tendency=s.airborne?buffet*upset:0,direction=q.upsetDirection;
 const pitchShake=.0025*Math.sin(s.time*3.7)+.001*Math.sin(s.time*7.1),rollShake=.005*Math.sin(s.time*2.3)+.002*Math.sin(s.time*5.7);
 // Keep immediate light buffeting, but it can only vary the magnitude once an
 // unattended direction is latched, never reverse that episode's tendency.
 s.systems.pitchBuffetRate=tendency?tendency*(direction?direction.pitch*(away*.13+Math.abs(pitchShake)):pitchShake):0;
 s.systems.rollBuffetRate=tendency?tendency*(direction?direction.roll*(away*.34+Math.abs(rollShake)):rollShake):0;
 const target=clamp(30-(alt-512)*.0065,-24,22);q.cabinTemperature+=(target-q.cabinTemperature)*(1-Math.exp(-dt/(target<q.cabinTemperature?4.5:35)));
 const exposure=clamp((-q.cabinTemperature-1)/23,0,1)*clamp(buffet,.35,1.2);
 q.coldStress=clamp(q.coldStress+(exposure>0?exposure/180:-1/420)*dt,0,1);q.maxColdStress=Math.max(q.maxColdStress,q.coldStress);
 // Frost has its own slow recovery; altitude changes do not clear it instantly.
 const frostTarget=clamp((-q.cabinTemperature-3)/21,0,1)*(.3+q.coldStress*.65);
 q.frost=(q.frost||0)+(frostTarget-(q.frost||0))*(1-Math.exp(-dt/(frostTarget>(q.frost||0)?35:90)));
 return q.coldStress>=1?'cold':null;
}
// Slow the established stick ramp/release together. This preserves precision
// limits, pointer behaviour and the normal control law instead of replacing it.
export function coldControlScale(s){const c=clamp(((s.sichuan?.coldStress||0)-.12)/.88,0,1);return 1/(1+c*4);}
export function sichuanSymptoms(s){const q=s.sichuan;if(!q)return{blur:0,desaturation:1,darkness:0,cold:0,frost:0,breath:0};const age=s.time-q.brokenAt,shock=q.broken&&age>=0?Math.exp(-age/3)*.6:0,wind=q.broken&&!q.maskFitted?windshieldBuffet(s)*.16:0,cold=q.coldStress??0,temp=clamp((-(q.cabinTemperature??22)-2)/22,0,1),shiver=Math.max(0,cold-.45)*Math.max(0,Math.sin(s.time*1.3))**8;
 const clarity=clamp(((q.awakeUntil??-Infinity)-s.time)/12,0,1),perceived=q.hypoxia*(1-.6*clarity);
 return{blur:perceived*7+shock+wind+shiver*1.6,desaturation:1-Math.min(.8,perceived*.6+cold*.2),darkness:Math.min(.98,perceived*.96+Math.max(0,cold-.75)*.8),cold:clamp(temp*.22+cold*.55,0,.7),frost:q.frost||0,breath:q.broken?temp*(q.maskFitted?.3:1)*Math.max(0,Math.sin(s.time*1.6))**6*.25:0};
}
