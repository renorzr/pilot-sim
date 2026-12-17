import {airPocket} from './cabin-motion.js';
import {KT,RAD,SEA_LEVEL_DENSITY,clamp} from './constants.js';

export function createWeather(options={}){
 return {...(options.routeGust?{routeGust:{...options.routeGust}}:{}),referenceHeading:options.referenceHeading??270,ambientTurbulence:options.ambientTurbulence??0,visibility:options.visibility??42000,cloudBase:options.cloudBase??10000,rain:options.rain??0,overcast:options.overcast??0,disturbances:structuredClone(options.disturbances||[]),wind:{speedKt:5,directionDeg:270,vertical:0,...options.wind},gust:{amplitude:0,period:8,seed:27,...options.gust},...(options.approach?{approach:structuredClone(options.approach)}:{}),...(options.timeOffset?{timeOffset:options.timeOffset}:{}),...(options.densityOffset?{densityOffset:options.densityOffset}:{}),...(options.noiseRotation?{noiseRotation:options.noiseRotation}:{}),shear:options.shear?structuredClone(options.shear):null,runwayFriction:clamp(options.runwayFriction??1,.1,1)};
}
const smooth=value=>{const t=clamp(value,0,1);return t*t*(3-2*t);};
export function windVector(speedKt,relativeBearing,vertical=0){
 const angle=relativeBearing*RAD,v=speedKt/KT;
 return {x:-Math.sin(angle)*v,y:vertical,z:Math.cos(angle)*v};
}

function sampleApproachWind(approach,position,time,wind){
 if(!approach||approach.startedAt==null)return 0;
 const elapsed=time-approach.startedAt;
 if(elapsed<=0||elapsed>=approach.duration)return 0;
 const envelope=smooth(elapsed/approach.fadeIn)*smooth((approach.duration-elapsed)/approach.fadeOut);
 const h=position.y-approach.runwayGround;
 // Different parts of the seed locate the cell and phase the gust independently.
 const seed=approach.seed>>>0;
 const offsetX=((seed%251)/250-.5)*.24,offsetZ=(((seed>>>8)%251)/250-.5)*.16;
 const phase=elapsed*2*Math.PI/approach.gust.period+(Math.imul(seed,2654435761)>>>0)/2**32*2*Math.PI;
 const gust=approach.gust.amplitude;
 const extra={x:0,y:0,z:0};
 for(const field of approach.fields){
  const x=(position.x-field.x)/field.radiusX-offsetX,z=(position.z-field.z)/field.radiusZ-offsetZ;
  const space=smooth(1-Math.hypot(x,z))*smooth((h-field.bottom)/(field.base-field.bottom))*
    smooth((field.top-h)/(field.top-field.ceiling));
  const blend=envelope*space;
  const variation=field.modulation==null?1:1-field.modulation*(1+Math.sin(phase))/2;
  extra.x+=blend*(field.wind.x*variation+gust*Math.sin(phase)*.8);
  extra.y+=blend*(field.wind.y*variation+gust*Math.sin(phase*.73+1)*.35);
  extra.z+=blend*(field.wind.z*variation+gust*Math.sin(phase*.91+2));
 }
 const horizontal=Math.hypot(extra.x,extra.z);
 const horizontalScale=horizontal>approach.horizontalLimit?approach.horizontalLimit/horizontal:1;
 const vertical=clamp(extra.y,-approach.verticalLimit,approach.verticalLimit);
 wind.x+=extra.x*horizontalScale;wind.y+=vertical;wind.z+=extra.z*horizontalScale;
 return Math.hypot(horizontal*horizontalScale,vertical);
}

// Analytic fields are reproducible at any position/time: no frame-based randomness.
export function sampleWeather(weather,position,time){
 const simulationTime=time;
 time+=weather.timeOffset||0;
 const w=weather.wind,wind=windVector(w.speedKt,w.directionDeg-(weather.referenceHeading??270),w.vertical);
 const gust=weather.gust,phase=time*2*Math.PI/Math.max(gust.period,1)+gust.seed;
 const extra={x:gust.amplitude*Math.sin(phase)*.8,z:gust.amplitude*Math.sin(phase*.91+2)};
 wind.y+=gust.amplitude*Math.sin(phase*.73+1)*.35;
 if(weather.shear){
  const shear=weather.shear,t=clamp((position.y-shear.base)/Math.max(1,shear.depth),0,1),blend=t*t*(3-2*t);
  for(const axis of ['x','y','z'])wind[axis]+=(shear.delta[axis]||0)*blend;
 }
 const pocket=airPocket(time,gust.seed)*(weather.ambientTurbulence||0)*clamp((position.y-300)/200,0,1);
 extra.x+=pocket*Math.sin(time*4.3);wind.y+=pocket*Math.sin(time*6.1+1);extra.z+=pocket*Math.sin(time*3.7+2);
 const rotation=weather.noiseRotation||0,c=Math.cos(rotation),s=Math.sin(rotation);wind.x+=extra.x*c+extra.z*s;wind.z+=-extra.x*s+extra.z*c;
 let disturbanceStrength=0;
 for(const field of weather.disturbances||[]){
  const x=position.x-field.x,z=position.z-field.z,c=Math.cos(field.rotation||0),s=Math.sin(field.rotation||0),radius=Math.hypot((x*c-z*s)/field.radiusX,(x*s+z*c)/field.radiusZ);
  const u=clamp(1-radius,0,1),h=clamp((position.y-field.base)/(field.top-field.base),0,1);
  const blend=u*u*(3-2*u)*(1-h*h*(3-2*h))*clamp(field.strength??1,0,1);
  disturbanceStrength=Math.max(disturbanceStrength,blend);
  for(const axis of ['x','y','z'])wind[axis]+=(field.wind[axis]||0)*blend;
 }
 if(weather.routeGust){
  const t=simulationTime-weather.routeGust.start;
  const strength=smooth(t/3)*smooth((weather.routeGust.duration-t)/4);
  wind.x+=strength*4*Math.sin(t*1.2);
  wind.y+=strength*.9*Math.sin(t*1.6);
 }
 const density=SEA_LEVEL_DENSITY*Math.exp(-Math.max(0,position.y+(weather.densityOffset||0))/10000);
 const approachWindStrength=sampleApproachWind(weather.approach,position,simulationTime,wind);
 return {wind,density,disturbanceStrength,approachWindStrength};
}
// Changing weather preserves inertial velocity. A wind change changes airspeed,
// not ground velocity instantaneously. Initial placement is handled by setMotion.
export function setWeather(s,patch){
 const old=s.weather;
 s.weather=createWeather({...old,...patch,wind:{...old.wind,...patch.wind},gust:{...old.gust,...patch.gust}});
 s.headwind=s.weather.wind.speedKt*Math.cos((s.weather.wind.directionDeg-(s.weather.referenceHeading??270))*RAD);
 s.windDirection=s.weather.wind.directionDeg;
}

// Convert the local world-vector back to the compass bearing it comes from.
export function windReadout(wind,referenceHeading=270){
 const speedKt=Math.hypot(wind.x,wind.z)*KT;
 const directionDeg=speedKt<.01?0:(referenceHeading+Math.atan2(-wind.x,wind.z)/RAD+360)%360;
 return {speedKt,directionDeg,verticalFpm:wind.y*196.85};
}
