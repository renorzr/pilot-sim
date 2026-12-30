import manifest from './manifest.json' with {type:'json'};
import {prepareRecordedAirport} from '../../replay/recorded-airports.js';
import {layoutIdentity} from '../../airports/layout-identity.js';

export const kaiTakScene=Object.freeze({id:manifest.levelId,stage:'history',recordedAirport:true,airportId:manifest.id});
export async function prepareKaiTakScene(previous,read){
 const frame={levelId:kaiTakScene.id,airportId:kaiTakScene.airportId,airportLayout:previous?.airportLayout};
 if(previous&&(previous.airportId!==frame.airportId||previous.levelId!==frame.levelId))throw Error('Incorrect Kai Tak frame');
 const airport=await prepareRecordedAirport(frame,read);
 return {...frame,airportLayout:layoutIdentity(airport)};
}
