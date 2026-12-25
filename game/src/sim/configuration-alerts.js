import {aircraftDefinition} from '../aircraft/registry.js';
import {warningProfiles} from '../aircraft/warning-profiles.js';
import {takeoffHighLift} from '../aircraft/flaps.js';
import {terrainRadioAltitude} from '../terrain/heightfield.js';
import {groundDevices} from './configuration.js';
import {FT,KT} from './constants.js';

function warning(key,label,sound){
 return {key:'config-'+key,label,sound,configuration:true,level:'warning',repeat:sound==='gearHorn'?1:sound==='master'?2:3};
}

function takeoff(s,classic){
 const {selected,trailing,leading,jam}=takeoffHighLift(s);
 const {parkBrake,speedBrake}=groundDevices(s);
 const faults=[];
 const add=(key,label)=>faults.push(warning(key,label,classic?'takeoffHorn':'master'));
 if(!selected)add('selection','襟翼档位不适用');
 if(jam)add('jam','襟翼卡阻');
 else if(!trailing)add('position','襟翼未到位');
 if(leading===false)add('leading',classic?'前缘装置未到位':'缝翼未到位');
 if(speedBrake)add('speedbrake','减速板伸出');
 if(parkBrake)add('parking','停留刹车未松开');
 return faults;
}

function classicHorn(f,p,levers,r){
 // The Classic horn uses actual TE travel, independent of the GPWS RA gates.
 const fifteen=f.labels.indexOf('15');
 if(p>fifteen+.001)return true;
 if(p<=.001)return false;
 return levers.some(v=>v<=r.idleLever)||p>=fifteen-.001&&levers.every(v=>v<=r.reducedLever);
}

function airbusGearWarning(s,levers,r,ra){
 if(ra>=r.gearWarningFt)return false;
 if(r.fullOverride&&s.flaps===4&&Number.isFinite(ra))return true;
 const power=levers.map((lever,i)=>{
  const engine=s.engines?.[i];
  if(engine&&engine.status!=='running')return 0;
  return s.autoThrustActive?engine?.command??lever:lever;
 });
 if(s.flaps>=r.gearConf)return !r.belowTakeoff||power.filter(v=>v<r.takeoffLever).length>=r.belowTakeoff;
 return Number.isFinite(ra)&&r.lowPower!=null&&power.every(v=>v<=r.lowPower);
}

function landingFlaps(s,f,classic){
 if(classic){
  // A planned reduced-flap landing stands in for the flap override switch.
  const minimum=f.landingConfigurations.includes(s.landingConfig)?Math.min(s.landingConfig,f.labels.indexOf('30')):f.labels.indexOf('30');
  return s.flapPosition>=minimum-.001;
 }
 return s.flapPosition>=3-.001&&(s.slatAngle==null||s.slatAngle>=f.confOne.slatDegrees[3]-.01);
}

// Shared physical inputs only. No destination, mission or training-assist gates.
export function configurationAlerts(s){
 if(s.result||s.water||s.presentationKind||s.airborne==null)return [];
 const d=aircraftDefinition(s),f=d.flaps,r=warningProfiles[d.warningProfile],classic=d.warningProfile==='classic';
 if(s.airborne&&(s.landed||s.goAround||s.verticalSpeed>.5||s.mode==='takeoff'&&s.verticalSpeed>=0))return [];
 const levers=s.engines?.length?s.engines.map(e=>e.lever??s.throttle):[s.throttle];
 if(!s.airborne)return !s.reverse&&levers.some(v=>v>=r.takeoffLever)?takeoff(s,classic):[];

 const ra=s.systems?.radioAltitudeValid===false?NaN:terrainRadioAltitude(s)*FT;
 const kt=(s.airData?.ias??s.speed)*KT;
 const gearDown=s.gearPosition>.98;
 const alerts=[];
 if(!gearDown){
  const warn=classic?classicHorn(f,s.flapPosition,levers,r):airbusGearWarning(s,levers,r,ra);
  if(warn)alerts.push(warning(s.gear?'gear-unlocked':'gear-up',s.gear?'起落架未锁定':'起落架未放下',classic?'gearHorn':'master'));
 }
 if(ra>=r.floorFt){
  if(!gearDown&&ra<r.gearFt&&kt<r.gearKt)alerts.push(warning('low-gear','TOO LOW GEAR','gear'));
  if(gearDown&&ra<r.flapsFt&&kt<r.flapsKt&&!landingFlaps(s,f,classic))alerts.push(warning('low-flaps','TOO LOW FLAPS','flaps'));
 }
 return alerts;
}
