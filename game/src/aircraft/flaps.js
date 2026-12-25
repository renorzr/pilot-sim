import {aircraftDefinition} from './registry.js';

export function curve(values,position){
 const p=Math.max(0,Math.min(position,values.length-1)),i=Math.min(values.length-2,Math.floor(p));
 return values[i]+(values[i+1]-values[i])*(p-i);
}

// Catalog presets predate versioned detents. Live checkpoints and recordings
// stay on their pinned definition and never pass through this conversion.
export const presetFlapPosition=(f,p)=>f.legacyIndices&&p!=null?curve(f.legacyIndices,p):p;
export const flapsJammed=s=>s.systems?.flapsJammed||s.flightEnvelope?.flapJam!=null;
export const departureLimit=s=>aircraftDefinition(s).flaps.departureMax??1;
export function takeoffHighLift(s){
 const f=aircraftDefinition(s).flaps,p=s.flapPosition;
 const selected=f.takeoffConfigurations.includes(s.flaps);
 const jam=!!flapsJammed(s);
 const trailing=selected?Math.abs(p-s.flaps)<.001:f.takeoffConfigurations.some(i=>Math.abs(p-i)<.001);
 // With an invalid selection still report retracted/moving leading edges.
 // Old coupled Airbus frames and the simplified v1 Classic have no separate sensor.
 const allowed=selected?[s.flaps]:f.takeoffConfigurations;
 let leading;
 if(f.confOne){
  const schedule=f.confOne.slatDegrees,angle=s.slatAngle??curve(schedule,p);
  leading=allowed.some(i=>Math.abs(angle-schedule[i])<.01);
 }else if(f.leadingFlap){
  const actual=flapSurfaces(f,p);
  leading=allowed.some(i=>Math.abs(actual.leadingFlap-f.leadingFlap[i])<.001&&Math.abs(actual.slatFraction-f.slatFraction[i])<.001);
 }else leading=flapSurfaces(f,p).slatFraction>=.999;
 return {selected,trailing,leading,jam};
}
export function takeoffFlapsReady(s){
 const {selected,trailing,leading,jam}=takeoffHighLift(s);
 return selected&&trailing&&leading!==false&&!jam;
}

// All three wing surfaces are mechanically sequenced from actual travel.
// No separate clock can advance while paused, jammed or seeking backwards.
export function flapSurfaces(f,p){
 return {
  flapAngle:curve(f.angles,p),
  flapTravel:f.flapTravel?curve(f.flapTravel,p):0,
  leadingFlap:f.leadingFlap?curve(f.leadingFlap,p):0,
  slatFraction:f.slatFraction?curve(f.slatFraction,p):Math.max(0,Math.min(p,1)),
 };
}
export function flapIndication(s){
 const f=aircraftDefinition(s).flaps,p=s.flapPosition;
 const {flapAngle,leadingFlap,slatFraction}=flapSurfaces(f,p);
 const selected=f.labels[s.flaps],moving=Math.abs(p-s.flaps)>.001;
 const actual=Math.abs(p-Math.round(p))<.001?f.labels[Math.round(p)]:(flapAngle*180/Math.PI).toFixed(1)+'°';
 const status=flapsJammed(s)?'JAM':moving?'TRANSIT':'';
 const leading=leadingFlap===0?'UP':leadingFlap===1?'EXT':'MOV';
 const slats=slatFraction===0?'UP':slatFraction===.5?'EXT':slatFraction===1?'FULL':'MOV';
 return {selected,actual,status,leading,slats};
}
