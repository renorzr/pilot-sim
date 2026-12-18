import {loadMappedCity} from '../airports/mapped-city-world.js';
import {shanghaiCityData} from '../airports/shanghai-landmarks.js';
import {buildShanghaiLandmarks} from '../airports/shanghai-landmark-world.js';
export function loadShanghaiCity(options){
 return loadMappedCity({...options,adaptData:shanghaiCityData,createLandmarks:buildShanghaiLandmarks});
}
