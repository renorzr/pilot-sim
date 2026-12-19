import runways from './runway-catalogue.json' with {type:'json'};
import supplement from './hongkong-radio.json' with {type:'json'};

export const banks=[runways,supplement];
export const scripts=Object.assign({},...banks.map(bank=>bank.scripts));
export const localScripts={hongkong:supplement.preparation};
export const selectedRunway=airport=>airport.radioProfile&&airport.radioProfile.recordedEnd!==airport.runway.id?
 airport.runway.id.replace(/^(\d)([LRC]?)$/,'0$1$2'):null;
