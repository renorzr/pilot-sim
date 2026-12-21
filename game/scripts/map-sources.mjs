// Only these exact generated paths are byte copies of airport source data.
export const mapSources=new Map();
for(const id of ['daxing','xiaoshan','changi','kansai','jfk','lax','lga','shuangliu','hongqiao','pudong']){
 mapSources.set(id+'-source.json',id+'.json');
 mapSources.set(id+'-departure.json',id+'-departure.json');
}
mapSources.set('world-land.json','world-land.json');
mapSources.set('lax-city-source.json','lax-city.json');
mapSources.set('lax-city-physics.json','lax-city-physics.json');
