import cityPhysics from './data/lax-city-physics.json' with {type:'json'};
import detail from './data/shuangliu-mountains-v1.json' with {type:'json'};
import imagery from './data/sichuan-ground-v1.json' with {type:'json'};
import {SHANGHAI_REGION} from '../regions/shanghai.js';
import {cityLights,nightProfiles} from './city-light-profile.js';
import {laxNight,laxSource} from './lax-config.js';
import {MAPPED_LIGHTING} from './mapped-lighting.js';

export {detail as defaultMountainPatch};
export const training={lighting:{sun:2.9,ambient:2.1,environment:.35}};
export const atlantic={lighting:{sun:.08,ambient:.28,environment:.35},oceanSky:true};

// City layers supply roads and inland water by default. The airport keeps
// sea polygons and building footprints inside its own aerodrome boundary.
function mapped(cityLoader,airportModel,options={}){
  return {fixedNight:!!options.nightLights,cityLoader,airportModel,lighting:MAPPED_LIGHTING,shadows:true,
    roads:'city',seaLevelMSL:0,water:'sea',buildings:'aerodrome',...options};
}
export const daxing=mapped(()=>import('./daxing-city-world.js').then(m=>m.loadDaxingCity),'daxing',{
  nightLights:nightProfiles.daxing,
});
export const xiaoshan=mapped(()=>import('./xiaoshan-city-world.js').then(m=>m.loadXiaoshanCity),'xiaoshan',{
  nightLights:nightProfiles.xiaoshan,
  roads:'airport',water:'none',
});
export const changi=mapped(()=>import('./changi-city-world.js').then(m=>m.loadChangiCity),'changi',{
  nightLights:nightProfiles.changi,
  buildings:'all',excludeFeatureIds:['way/744520551','way/547383951','way/744653030','way/173010406'],
  treeBaseM:14,qf32Effects:true,
});
export const kansai=mapped(()=>import('./kansai-city-world.js').then(m=>m.loadKansaiCity),'kansai',{
  nightLights:nightProfiles.kansai,
  approachFacility:'pier',roadsManagedExternally:true,
});
export const newYork=mapped(()=>import('./jfk-city-world.js').then(m=>m.loadJfkCity),'jfk',{
  nightLights:nightProfiles.newYork,logarithmicDepthBuffer:true,
  obstacleProviders:['bridgeMembers','controlTowers'],newYorkBridge:true,
});
export const hudson=mapped(()=>import('../history/nyc-city.js').then(m=>m.loadHistoricalCity),null,{
  obstacleProviders:['eventObjects'],eventContacts:true,runwayElevationMSL:true,historicalEffects:true,
});
export function updateNightClip(camera,dayFar,profile,night){
 const far=night?Math.max(dayFar,(profile.maxRange??0)+(profile.clipMargin??0)):dayFar;
 if(camera.far!==far){camera.far=far;camera.updateProjectionMatrix();}
}
export const lax=mapped(()=>import('./lax-city-world.js').then(m=>m.loadLaxCity),'lax',{
  // Resolve the graded DEM, asphalt and markings at grazing angles all
  // the way to the opposite threshold, including reciprocal approaches.
  logarithmicDepthBuffer:true,
  cityPhysics,denseReplacesBlocks:true,staticObstacles:'urbanBlocks',citySource:laxSource,nightLights:laxNight,runwaySegmentLength:60,
  buildings:'all',water:'all',waterColor:'#446c82',
});
export const shuangliu=mapped(()=>import('./shuangliu-city-world.js').then(m=>m.loadShuangliuCity),'shuangliu',{
  nightLights:nightProfiles.shuangliu,
  buildings:'none',water:'all',terrainRevision:'ctu-terrarium-250m-v1',staticObstacles:'aerodromeBuildings',mountainPatch:detail,mountainImagery:imagery,sunOffset:[-5000,3500,5000],
});
export const shanghai=mapped(()=>import('../regions/shanghai-city.js').then(m=>m.loadShanghaiCity),'shanghai',{
  // Estimated service hardstand beyond the 410 lead, in both airport frames.
  tugApron:{width:26,geometry:[[121.32727091,31.20723361],[121.32682015,31.20720934]]},
  obstacleProviders:['terminalLandmarks','controlTowers'],citySource:SHANGHAI_REGION,nightLights:nightProfiles.shanghai,runwaySegmentLength:60,water:'all',logarithmicDepthBuffer:true,
});
export const pudong={...shanghai,diagonalHold:true};
// The packed terrain has one source frame per edition. Its buildings and
// obstacle index are prepared directly in the selected runway's frame.
export function surveyed(airport){
 const {layoutId,revision,manifestPath,manifestHash,semanticHash,defaultRunwayId}=airport.data;
 if(airport.runway.id!==defaultRunwayId)throw Error('City source runway mismatch');
 const {longitude,latitude}=airport.unproject(0,0);
 const frame=Object.freeze({threshold:Object.freeze([longitude,latitude]),heading:airport.runway.heading});
 const citySource=Object.freeze({
  id:airport.data.airportId+':'+layoutId,sourceAirportId:airport.id,frame,layoutId,revision,manifestPath,manifestHash,semanticHash,
  regionalDetail:!!airport.data.region,
 });
 return mapped(()=>import('./mapped-city-world.js').then(m=>m.loadMappedCity),'structures',{
  citySource,nightLights:nightProfiles[airport.nightProfile]||cityLights,fixedNight:!!airport.nightProfile,
  runwaySegmentLength:citySource.regionalDetail?60:undefined,
  roads:'airport',water:'all',buildings:'all',parkingPositions:true,signAtlas:true,approachLength:900,
 });
}
