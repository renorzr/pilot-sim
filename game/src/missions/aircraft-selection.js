import {aircraftDefinition} from '../aircraft/registry.js';
import {resolveAircraft,aircraftLiveries} from '../aircraft/catalog.js';
import {aircraftArrival,aircraftDeparture} from './aircraft-ground.js';
import {groundRestriction} from './dispatch-clearance.js';
import {departureOf} from './ground.js';
import {ARRIVAL_TAXI} from './taxi-in.js';
import {airportRunwayId,runwayOptions,airportOf} from '../airports/registry.js';

// Validated gameplay loads, rather than aircraft dispatch/performance limits.
// The A380 uses the existing 380 t landing calibration for the whole flight;
// a cruise cut never removes mass or repairs the selected aircraft.
export const AIRLINE_AIRCRAFT=Object.freeze([
 Object.freeze({model:'a319',massTonnes:64.5,departureMinKt:165,departureMaxKt:225,enrouteMinKt:165}),
 Object.freeze({model:'a320',massTonnes:64,departureMinKt:165,departureMaxKt:225,enrouteMinKt:165}),
 Object.freeze({model:'a321-211',massTonnes:76,departureMinKt:170,departureMaxKt:230,enrouteMinKt:170}),
 Object.freeze({model:'a330-342',massTonnes:173,departureMinKt:180,departureMaxKt:230,enrouteMinKt:180}),
 Object.freeze({model:'a380',massTonnes:380,departureMinKt:190,departureMaxKt:245,enrouteMinKt:190}),
 Object.freeze({model:'b747-400',massTonnes:265,departureMinKt:185,departureMaxKt:245,enrouteMinKt:185,livery:'yunji-b747-400'}),
 Object.freeze({model:'737-300',massTonnes:51,departureMinKt:165,departureMaxKt:225,enrouteMinKt:165}),
]);
export const aircraftSelectionAvailable=level=>level?.stage==='airline'&&['airline','takeoff','landing'].includes(level.kind);
export const airlineAircraftPreset=source=>AIRLINE_AIRCRAFT.find(p=>p.model===aircraftDefinition(source).id);
function wingspan(model){
 const xs=aircraftDefinition(model).geometry.silhouette.map(p=>p[0]);
 return Math.max(...xs)-Math.min(...xs);
}
export function airportSupportsAircraft(airport,model,standRef){
 if(!AIRLINE_AIRCRAFT.some(p=>p.model===model))return false;
 const a=airportOf(airport);
 if(a.groundMaxSpanM&&wingspan(model)>a.groundMaxSpanM)return false;
 if(standRef){
  const stand=a.data?.osm.features.find(f=>f.tags?.aeroway==='parking_position'&&f.tags.ref===standRef);
  if(!stand||wingspan(model)>stand.maxSpanM)return false;
 }
 const limits=aircraftDefinition(model).airportCompatibility;
 return !!a.data&&(!limits||a.runway.length>=limits.minimumRunwayLengthM&&a.runway.width>=limits.minimumRunwayWidthM);
}
export function airportAircraftAvailability(airport,model,{takeoff=false}={}){
 const ap=airportOf(airport);
 if(ap.groundMaxSpanM&&AIRLINE_AIRCRAFT.some(p=>p.model===model)&&wingspan(model)>ap.groundMaxSpanM)return {available:false,reason:'翼展超过机场地面限制'};
 if(!airportSupportsAircraft(airport,model))return {available:false,reason:'跑道长度或宽度不足'};
 const limits=aircraftDefinition(model).airportCompatibility,d=departureOf(ap.id);
 if(limits?.requireGroundClearance){
  const base=takeoff?d:ARRIVAL_TAXI[ap.id];
  if(!base)return {available:false,reason:takeoff?'缺少起飞滑行路线':'缺少到港滑行路线'};
  if(takeoff&&!(base.lineup.remainingRunwayM>=limits.minimumLineupRemainingM))return {available:false,reason:'起飞对正后可用距离不足'};
  if(!base.stand)return {available:false,reason:'机位缺失或翼展超过机位限制'};
  const pack=takeoff?aircraftDeparture(base,model):aircraftArrival(base,model);
  const reason=groundRestriction(ap,pack,model,takeoff);
  return {available:!reason,reason};
 }
 if(limits?.requireConnectedGround&&!ARRIVAL_TAXI[airportOf(airport).id])return {available:false,reason:'缺少到港滑行路线'};
 if(takeoff&&(!d||d.lineup.remainingRunwayM<(limits?.minimumLineupRemainingM??0)))return {available:false,reason:'起飞对正后可用距离不足或缺少滑行路线'};
 return {available:true,reason:''};
}
// Menu and launch checks use the actual runway frames. Mission records keep
// the older, less restrictive definition-level contract below.
export function runwayAvailability(id,model,runway,departure,takeoff){
 const frame=airportRunwayId(id,runway);
 const ap=airportOf(frame);
 let {reason}=airportAircraftAvailability(frame,model,{takeoff});
 if(takeoff&&!departureOf(frame))reason='缺少起飞滑行路线';
 if(!departure&&!ARRIVAL_TAXI[frame])reason='缺少到港滑行路线';
 if(reason)return {available:false,reason,airport:id,iata:ap.iata,runway:ap.runway.id,model,takeoff};
 return {available:true,reason:''};
}
export function dispatchAvailability(level,model,{runways={},runwayId}={}){
 if(!level)return {available:false,reason:'该航线尚未开放'};
 const origin=level.origin??level.airportId;
 for(const id of [origin,level.destination].filter(Boolean)){
  const departure=id===origin,takeoff=departure&&level.mode==='takeoff';
  const status=runwayAvailability(id,model,(departure?runwayId:undefined)??runways[id],departure,takeoff);
  if(!status.available)return status;
 }
 if(!aircraftSelectionAvailable(level)&&!missionSupportsAircraft(level,model,{runways,runwayId}))return {available:false,model,reason:'机型不适用于此任务'};
 return {available:true,reason:''};
}
export function missionSupportsAircraft(level,model,{runways={},runwayId}={}){
 if(!level)return false;
 if(!aircraftSelectionAvailable(level))return model===(level.aircraftModel??'a320');
 const origin=level.origin??level.airportId;
 // Preserve older definition admission contracts; their menu still checks
 // actual lineup availability. New geometry profiles require the full check.
 if(!aircraftDefinition(model).airportCompatibility?.requireConnectedGround)return [origin,...(level.destination?[level.destination]:[])].every(id=>airportSupportsAircraft(airportRunwayId(id,(id===origin?runwayId:undefined)??runways[id]),model));
 const frame=id=>airportRunwayId(id,(id===origin?runwayId:undefined)??runways[id]);
 return airportAircraftAvailability(frame(origin),model,{takeoff:level.mode==='takeoff'}).available&&(!level.destination||airportAircraftAvailability(frame(level.destination),model).available);
}
// Scores are per mission/model, so normalization must retain a result earned
// on an admitted non-default runway even when the default direction is closed.
export function missionOffersAircraft(level,model){
 if(!level)return false;if(!aircraftSelectionAvailable(level))return model===(level.aircraftModel??'a320');
 if(!AIRLINE_AIRCRAFT.some(p=>p.model===model))return false;
 const origin=level.origin??level.airportId,available=(id,takeoff)=>runwayOptions(id).some(r=>airportAircraftAvailability(airportRunwayId(id,r.id),model,{takeoff}).available);
 return available(origin,level.mode==='takeoff')&&(!level.destination||available(level.destination,false));
}
export function airlineSpeedRange(s,enroute=false){
 const p=airlineAircraftPreset(s);
 return enroute?[p?.enrouteMinKt??165,300]:[p?.departureMinKt??165,Math.min(p?.departureMaxKt??225,s.airline?.navigation?.speedLimit??Infinity)];
}
const KEY='pilot-sim.airline-aircraft.v1';
export function readAirlineAircraft(storage,fallback='a320'){try{const model=storage?.getItem(KEY);if(AIRLINE_AIRCRAFT.some(p=>p.model===model))return model;}catch{}return AIRLINE_AIRCRAFT.some(p=>p.model===fallback)?fallback:'a320';}
export function saveAirlineAircraft(storage,model){try{if(AIRLINE_AIRCRAFT.some(p=>p.model===model))storage?.setItem(KEY,model);}catch{}}
export function aircraftMissionBriefing(s,level){
 const d=aircraftDefinition(s),model=d.id.toUpperCase();
 if(d.id==='b747-400'){
  if(level.kind==='airline')return 'B747-400 · 推出后按地面指引滑行，按 F 选襟翼 5。获准起飞后 TOGA，154 kt 抬轮，正爬升收轮。离地后按 U 接通 A/T，按 ND / FD 离场并收襟翼。手动选 CL 会断开 A/T。可连续飞行或在稳定后跳过巡航。到港后襟翼 30，目标 152 kt，手动着陆后滑行入位。';
  if(level.kind==='landing')return 'B747-400 · 机场以上 3000 ft、220 kt，起落架和襟翼收起。按 I 预位进近，逐档放襟翼，确认五绿灯和着陆检查。襟翼 30，目标 152 kt，200 ft 以下手动接管，接地后制动停稳。';
 }
 if(d.flaps.manualDeparture&&level.mode==='takeoff')return `驾驶 ${model} 从机位出发，手动选择起飞襟翼（F / Shift+F，建议 Flaps 5）。取得许可后进入跑道并对正，获准起飞后约 ${d.operations.rotationSpeedKt} kt 抬轮。正爬升收轮，按 ND / FD 离场并逐档收襟翼。`;
 if(level.kind==='airline')return `驾驶 ${model} 从始发机位出发，按 F 设置起飞襟翼，按需用 U 开启自动推力，取得地面及起飞许可。抬轮参考 ${d.operations.rotationSpeedKt} kt，正爬升收轮并按 ND / FD 离场。默认连续飞往目的机场，也可在稳定后跳过剩余航程。到港后完成进近、构型、检查和手动着陆，再滑行停靠机位。`;
 if(level.kind==='takeoff')return `驾驶 ${model} 从机位开始，自动推出，按 F 设置起飞襟翼。按地面导航滑行，或跳至跑道外等待点。取得进入许可后手动对正、停稳，等待单独的起飞许可。抬轮参考 ${d.operations.rotationSpeedKt} kt；正爬升收轮，在500 ft以上保持稳定。`;
 if(d.flaps.manualDeparture)return `驾驶 ${model} 从跑道侧方开始，3000 ft / ${d.operations.arrivalSpeedKt} kt，起落架和襟翼收起。逐档放襟翼，按所选着陆构型完成检查，200 ft 以下手动接管。`;
 return `驾驶 ${model} 从跑道侧方开始，机场以上3000 ft、空速 ${d.operations.arrivalSpeedKt} kt，起落架收起、襟翼0。按 ND / FD 截获进近，逐级完成构型和检查。AP1可选，200 ft以下手动接管，通过稳定检查点后接地、制动停稳。`;
}

const PAINT_KEY='pilot-sim.airline-livery.v1.';
// A historical paint can remain addressable by a recording without being
// selectable for dispatch. Enforce this for draft restores and direct starts.
export function airlineLiveries(model){
 const approved=airlineAircraftPreset(model)?.livery;
 return aircraftLiveries(model).filter(p=>!approved||p.id===approved);
}
export function airlineAppearance(spec){
 const approved=airlineAircraftPreset(spec)?.livery;
 return approved&&spec.livery!==approved?resolveAircraft({model:spec.model,livery:approved}):resolveAircraft(spec);
}
export function readAirlineAppearance(storage,model){
 let livery;try{livery=storage?.getItem(PAINT_KEY+model);}catch{}
 const paints=airlineLiveries(model);
 const paint=paints.find(l=>l.id===livery)??paints.find(l=>l.id==='yunji'||l.id==='yunji-'+model);
 return paint?resolveAircraft({model,livery:paint.id,liveryVersion:paint.version}):resolveAircraft({model});
}
export function saveAirlineAppearance(storage,spec){
 const a=airlineAppearance(spec);try{storage?.setItem(PAINT_KEY+a.model,a.livery);}catch{}
}
