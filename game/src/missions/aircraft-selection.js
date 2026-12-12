import {aircraftDefinition} from '../aircraft/registry.js';
import {airportOf} from '../airports/registry.js';

// Validated gameplay loads, rather than aircraft dispatch/performance limits.
// The A380 uses the existing 380 t landing calibration for the whole flight;
// a cruise cut never removes mass or repairs the selected aircraft.
export const AIRLINE_AIRCRAFT=Object.freeze([
 Object.freeze({model:'a319',massTonnes:64.5,departureMinKt:165,departureMaxKt:225,enrouteMinKt:165}),
 Object.freeze({model:'a320',massTonnes:64,departureMinKt:165,departureMaxKt:225,enrouteMinKt:165}),
 Object.freeze({model:'a380',massTonnes:380,departureMinKt:190,departureMaxKt:245,enrouteMinKt:190}),
]);
export const aircraftSelectionAvailable=level=>level?.stage==='airline'&&['airline','takeoff','landing'].includes(level.kind);
export const airlineAircraftPreset=source=>AIRLINE_AIRCRAFT.find(p=>p.model===aircraftDefinition(source).id);
export function airportSupportsAircraft(airport,model){
 if(!AIRLINE_AIRCRAFT.some(p=>p.model===model))return false;
 const a=airportOf(airport),span=Math.max(...aircraftDefinition({model}).geometry.silhouette.map(p=>p[0]))-Math.min(...aircraftDefinition({model}).geometry.silhouette.map(p=>p[0]));
 if(a.groundMaxSpanM&&span>a.groundMaxSpanM)return false;
 return !!a.data&&(model!=='a380'||a.runway.length>=3000&&a.runway.width>=45);
}
export function missionSupportsAircraft(level,model){
 if(!level)return false;
 if(!aircraftSelectionAvailable(level))return model===(level.aircraftModel??'a320');
 return [level.origin??level.airportId,...(level.destination?[level.destination]:[])].every(id=>airportSupportsAircraft(id,model));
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
 if(level.kind==='airline')return `驾驶 ${model} 从始发机位出发，取得地面及起飞许可。抬轮参考 ${d.operations.rotationSpeedKt} kt，正爬升收轮并按 ND / FD 离场。默认连续飞往目的机场，也可在稳定后跳过剩余航程。到港后完成进近、构型、检查和手动着陆，再滑行停靠机位。`;
 if(level.kind==='takeoff')return `驾驶 ${model} 从机位开始，机组自动准备离位和起飞构型。按地面导航滑行，或跳至跑道外等待点。取得进入许可后手动对正、停稳，等待单独的起飞许可。抬轮参考 ${d.operations.rotationSpeedKt} kt；正爬升收轮，在500 ft以上保持稳定。`;
 return `驾驶 ${model} 从跑道侧方开始，机场以上3000 ft、空速 ${d.operations.arrivalSpeedKt} kt，起落架收起、襟翼0。按 ND / FD 截获进近，逐级完成构型和检查。AP1可选，200 ft以下手动接管，通过稳定检查点后接地、制动停稳。`;
}
