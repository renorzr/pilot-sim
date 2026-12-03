import {loadRunwayCity} from './runway-city.js';
import {loadMappedCity} from '../airports/mapped-city-world.js';
import {SHANGHAI_REGION} from './shanghai.js';
import {validateSceneryFrame} from './scenery-source.js';
import {shanghaiCityData} from '../airports/shanghai-landmarks.js';
import {buildShanghaiLandmarks} from '../airports/shanghai-landmark-world.js';
export function loadShanghaiCity(options){
 if(options.airport.sceneryAirportId)return loadRunwayCity(options,loadShanghaiCity);
 validateSceneryFrame(options.airport,SHANGHAI_REGION.frame,'Shanghai');
 return loadMappedCity({...SHANGHAI_REGION,...options,adaptData:shanghaiCityData,createLandmarks:args=>buildShanghaiLandmarks({...args,airport:options.airport}),regionId:SHANGHAI_REGION.id});
}
