import {LAX_LIGHTING} from './lax-lighting.js';

export const training={lighting:{sun:2.9,ambient:2.1,environment:.35}};
export const atlantic={lighting:{sun:.08,ambient:.28,environment:.35},oceanSky:true};

// City layers supply roads and inland water by default. The airport keeps
// sea polygons and building footprints inside its own aerodrome boundary.
function mapped(cityLoader,airportModel,options={}){
  return {cityLoader,airportModel,lighting:LAX_LIGHTING,shadows:true,
    roads:'city',water:'sea',buildings:'aerodrome',...options};
}
export const daxing=mapped(()=>import('./daxing-city-world.js').then(m=>m.loadDaxingCity),'daxing');
export const xiaoshan=mapped(()=>import('./xiaoshan-city-world.js').then(m=>m.loadXiaoshanCity),'xiaoshan',{
  roads:'airport',water:'none',
});
export const changi=mapped(()=>import('./changi-city-world.js').then(m=>m.loadChangiCity),'changi',{
  buildings:'all',excludeFeatureIds:['way/744520551','way/547383951','way/744653030','way/173010406'],
  qf32Effects:true,
});
export const kansai=mapped(()=>import('./kansai-city-world.js').then(m=>m.loadKansaiCity),'kansai',{
  roadsManagedExternally:true,
});
export const newYork=mapped(()=>import('./jfk-city-world.js').then(m=>m.loadJfkCity),'jfk',{
  newYorkBridge:true,
});
export const hudson=mapped(()=>import('../history/nyc-city.js').then(m=>m.loadHistoricalCity),null,{
  historicalEffects:true,
});
export const laxNight={
 district:[17500,28500],handover:[850,2850],
 wilshire:[26000,39000],bank:[25000,38000],aon:[23000,35000],gas:[22000,34000],
 venue:[6500,13500],
};
export function updateNightClip(camera,dayFar,profile,night){
 const far=night?Math.max(dayFar,profile.wilshire[1]+3000):dayFar;
 if(camera.far!==far){camera.far=far;camera.updateProjectionMatrix();}
}
export const lax=mapped(()=>import('./lax-city-world.js').then(m=>m.loadLaxCity),'lax',{
  nightLights:laxNight,fixedNight:true,nightWaterScale:.27,nightWaterGlow:0x091829,vehicleVisibilityFactor:.88,
  buildings:'all',water:'all',waterColor:'#446c82',
});
export const shuangliu=mapped(()=>import('./shuangliu-city-world.js').then(m=>m.loadShuangliuCity),'shuangliu',{
  buildings:'none',water:'all',mountainPatch:true,sunOffset:[-5000,3500,5000],
});
export const shanghai=mapped(()=>import('../regions/shanghai-city.js').then(m=>m.loadShanghaiCity),'shanghai',{
  fixedNight:true,water:'all',logarithmicDepthBuffer:true,
});
export const pudong={...shanghai,diagonalHold:true};
export const hongkong=mapped(()=>import('./hongkong-city-world.js').then(m=>m.loadHongkongCity),
  'hongkong',
  {roads:'airport',water:'all',buildings:'all',parkingPositions:true,signAtlas:true,approachLength:900});
