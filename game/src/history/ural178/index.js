import manifest from './manifest.json' with {type:'json'};
import {prepareRecordedAirport} from '../../replay/recorded-airports.js';
import {layoutIdentity} from '../../airports/layout-identity.js';

// History-only descriptor. Do not expose an incomplete flight in the mission menu.
export const ural178Scene=Object.freeze({id:manifest.levelId,stage:'history',airportId:manifest.id,recordedAirport:true});
export async function prepareUral178Scene(previous,read){
 const frame={levelId:ural178Scene.id,airportId:ural178Scene.airportId,airportLayout:previous?.airportLayout};
 const airport=await prepareRecordedAirport(frame,read);
 return {...frame,airportLayout:layoutIdentity(airport)};
}
