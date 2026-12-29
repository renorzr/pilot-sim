// Bind synchronous model implementations here, outside the registry (some
// providers sample the heightfield, which itself depends on the registry).
import {towerObstacles} from './tower-sites.js';
import {cityLayout} from './city-layout.js';
import {shuangliuBuildings} from './shuangliu-buildings.js';
import {shanghaiObstacleCandidates} from './shanghai-buildings.js';
import {newYorkBridgeMembers} from '../regions/new-york-bridge.js';
import {historicalObstacleCandidates} from '../history/obstacles.js';
import {kansaiApproachLights,buildKansaiApproachLights} from './kansai-approach-lights.js';

export const staticProviders={
 recordedSolids:base=>base.scenery.solids,
 urbanBlocks:base=>cityLayout(base).all,
 aerodromeBuildings:shuangliuBuildings,
};
export const obstacleProviders={
 controlTowers:towerObstacles,
 terminalLandmarks:shanghaiObstacleCandidates,
 bridgeMembers:newYorkBridgeMembers,
 eventObjects:(_, ...query)=>historicalObstacleCandidates(...query),
};
export const approachFacilities={
 pier:{layout:kansaiApproachLights,build:buildKansaiApproachLights},
};
