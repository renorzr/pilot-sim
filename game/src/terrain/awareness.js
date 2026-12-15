// Game terrain predictor; deliberately not a certified GPWS/EGPWS envelope.
import {FT,RUNWAY,clamp} from '../sim/constants.js';
import {surfaceHeight,terrainRadioAltitude} from './heightfield.js';
import {runwayOf} from '../airports/registry.js';
import {predictCityObstacles}from './city-obstacles.js';
import {runwayArrival,runwayDeparture} from './runway-flight.js';
export {runwayArrival} from './runway-flight.js';
export const createTerrainAwareness=()=>({level:0,clearanceFt:0,aheadClearanceFt:9999,timeToImpact:null,escapeAltitudeFt:0,nextCheck:0,lastSpoken:-100,clearSeconds:0,airborneSince:null,events:[]});
// Distinguish expected runway contact from terrain closure. The corridor
// narrows toward the threshold and requires a closing runway track;
// gear alone or being in a landing lesson cannot inhibit a terrain warning.
export function predictTerrain(s,heightAt=(x,z)=>surfaceHeight(x,z,s)){
 const RUNWAY=runwayOf(s);
 const ground=heightAt(s.x,s.z),clearance=terrainRadioAltitude(s),speed=s.airData.groundSpeed;
 const horizon=30,landingCorridor=runwayArrival(s,horizon);
 let closest=Infinity,impact=Infinity,peak=ground,caution=false,urgent=false;
 const track=s.airData.groundTrack,turn=clamp(s.yawRate,-.12,.12);
 for(let t=1;t<=horizon;t++)for(const angle of [-.12,0,.12]){
  const h=track+angle;
  const dx=Math.abs(turn)>.003?speed*(Math.cos(h)-Math.cos(h+turn*t))/turn:Math.sin(h)*speed*t;
  const dz=Math.abs(turn)>.003?-speed*(Math.sin(h+turn*t)-Math.sin(h))/turn:-Math.cos(h)*speed*t;
  const x=s.x+dx,z=s.z+dz,surface=heightAt(x,z),height=s.y+s.velocity.y*t-RUNWAY.ground;
  // Only the low airport surface is expected contact. Raised terrain remains
  // in the prediction, even for a fully configured, correctly aligned final.
  const airportSurface=surface<=5;
  if((landingCorridor&&airportSurface)||(surface<=5&&s.velocity.y>=0&&ground<=5))continue;
  const gap=height-surface;peak=Math.max(peak,surface);closest=Math.min(closest,gap);if(gap<=0)impact=Math.min(impact,t);
  // A fixed 150 m buffer is inappropriate while deliberately descending onto
  // a real airport plain: a 6 m DEM undulation must not demand a go-around.
  // Every raised sample still participates. Scale clearance with predicted
  // height only inside the validated landing envelope; collision and imminent
  // terrain closure retain their independent warning paths.
  const margin=landingCorridor?Math.min(150,Math.max(20,height*.5)):150;
  if(gap<margin)caution=true;
  if(t<=15&&gap<(landingCorridor?Math.min(45,margin*.3):45))urgent=true;
 }
 let obstacle=predictCityObstacles(s);
 // Vertical speed is only just developing at rotation. Confirm a distant
 // obstacle forecast through the first two seconds of a valid runway climb.
 // Near obstacles (<=8 s), sinking/slow/off-axis departures and all DEM
 // threats remain immediate. No geometry or physical contact is suppressed.
 const settling=s.terrain?.airborneSince!=null&&s.time-s.terrain.airborneSince<2&&runwayDeparture(s);
 if(settling&&obstacle?.timeToImpact>8)obstacle=null;
 if(obstacle){impact=Math.min(impact,obstacle.timeToImpact);peak=Math.max(peak,obstacle.peakHeight);}
 const level=Math.max(impact<=15||urgent?2:impact<=horizon||caution?1:0,obstacle?.level??0);
 return{level,landingCorridor,clearanceFt:clearance*FT,aheadClearanceFt:Number.isFinite(closest)?closest*FT:9999,timeToImpact:Number.isFinite(impact)?impact:null,peakHeight:peak,obstacleId:obstacle?.obstacleId??null,escapeAltitudeFt:Math.ceil(((peak-RUNWAY.ground)*FT+1000)/500)*500};
}
export function updateTerrainAwareness(s,dt,emit){
 const a=s.terrain;if(!a||s.result)return;
 a.clearanceFt=terrainRadioAltitude(s)*FT;
 if(!s.airborne||s.landed){a.level=0;a.airborneSince=null;return;}
 a.airborneSince??=s.time;
 if(s.time<a.nextCheck)return;a.nextCheck=s.time+.1;
 const prediction=predictTerrain(s),old=a.level;
 if(prediction.level<old){a.clearSeconds+=.1;if(a.clearSeconds<2)prediction.level=old;}else a.clearSeconds=0;
 Object.assign(a,prediction);
 if(a.level!==old){a.events.push({level:a.level,time:s.time,x:s.x,z:s.z});if(a.events.length>20)a.events.shift();}
 if(a.level&&(a.level>old||s.time-a.lastSpoken>(a.level===2?6:12))){
  a.lastSpoken=s.time;
  emit(s,a.level===2?'TERRAIN · PULL UP · 立即避开地形':'TERRAIN AHEAD · 前方地形升高',a.level===2?'Terrain, terrain, pull up':'Terrain ahead','warning');
 }
}
