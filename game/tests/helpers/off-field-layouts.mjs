import {landingStrip} from '../../src/history/off-field-surface.js';

// Synthetic SI profiles only. The training frame supplies an existing test
// aircraft and weather, never a production airport or geographic boundary.
export const farm=landingStrip({
 id:'cornfield-fixture/v1',material:'farmland',minZ:-2400,maxZ:100,
 profile:[[-200,0],[200,0]]
});
export const levee=landingStrip({
 id:'levee-fixture/v1',material:'grass',minZ:-2400,maxZ:100,
 profile:[[-30,0],[-12,4],[12,4],[30,0]]
});
export const ural178={
 id:'uubw/2019-v1',levelId:'history-ural178',airportId:'training',strip:farm,
 hazards:[{type:'ditch',minX:-200,maxX:200,minZ:-2102,maxZ:-2100}]
};
export const taca110={
 id:'taca110-test/v1',levelId:'history-taca110-test',airportId:'training',strip:levee,
 hazards:[[-500,-30],[30,500]].map(([minX,maxX])=>({
  type:'water',minX,maxX,minZ:levee.minZ,maxZ:levee.maxZ
 }))
};
