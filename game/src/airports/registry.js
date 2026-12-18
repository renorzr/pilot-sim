import * as scenery from './scenery-config.js';
import {hongkongData,assertLayoutIdentity,layoutIdentity} from './hongkong-layouts.js';
import pudong from './data/pudong.json' with {type:'json'};
import hongqiao from './data/hongqiao.json' with {type:'json'};
import {SHANGHAI_REGION} from '../regions/shanghai.js';
import shuangliu from './data/shuangliu.json' with {type:'json'};
import {aircraftDefinition} from '../aircraft/registry.js';
import lga from './data/lga.json' with {type:'json'};
import {NEW_YORK_REGION} from '../regions/new-york.js';
import tidalWater from '../history/tidal-water.json' with {type:'json'};
import {isSeaLevelWater} from './water-surfaces.js';
import {createPolygonMask} from './polygon-mask.js';
import kansai from './data/kansai.json' with {type:'json'};
import jfk from './data/jfk.json' with {type:'json'};
import lax from './data/lax.json' with {type:'json'};
import daxing from './data/daxing.json' with {type:'json'};
import xiaoshan from './data/xiaoshan.json' with {type:'json'};
import changi from './data/changi.json' with {type:'json'};
import {RUNWAY} from '../sim/constants.js';
import {US1549_PROFILE,historicalRunwayElevation} from '../history/us1549-profile.js';
const rad=Math.PI/180,earth=6378137;
const names={pudong:{cityId:'shanghai',city:'上海',shortName:'上海浦东'},hongqiao:{cityId:'shanghai',city:'上海',shortName:'上海虹桥'},lga:{cityId:'new-york',city:'纽约',shortName:'纽约拉瓜迪亚'},daxing:{cityId:'beijing',city:'北京',shortName:'北京大兴'},xiaoshan:{cityId:'hangzhou',city:'杭州',shortName:'杭州萧山'},changi:{cityId:'singapore',city:'新加坡',shortName:'新加坡樟宜'},kansai:{cityId:'osaka',city:'大阪',shortName:'大阪关西'},jfk:{cityId:'new-york',city:'纽约',shortName:'纽约肯尼迪'},lax:{cityId:'los-angeles',city:'洛杉矶',shortName:'洛杉矶'}};
const training={id:'training',scenery:scenery.training,name:'海岸训练机场',runway:{...RUNWAY,id:'27',heading:270},elevationM:0};
function makeAirport(data,id,activeRunway,name,english,view){
 const source=data.runways.find(r=>r.ends.some(e=>e.id===activeRunway));if(!source)throw new Error(`${id}: missing runway ${activeRunway}`);
 const selectedEnd=source.ends.find(e=>e.id===activeRunway),otherEnd=source.ends.find(e=>e.id!==activeRunway),threshold={...selectedEnd,...selectedEnd.threshold},opposite={...otherEnd,...otherEnd.threshold};
 const longitudeScale=earth*rad*Math.cos(threshold.latitude*rad),latitudeScale=earth*rad;
 const east=(opposite.longitude-threshold.longitude)*longitudeScale,north=(opposite.latitude-threshold.latitude)*latitudeScale;
 const bearing=(Math.atan2(east,north)/rad+360)%360,c=Math.cos(bearing*rad),s=Math.sin(bearing*rad);
 const project=(longitude,latitude)=>{const e=(longitude-threshold.longitude)*longitudeScale,n=(latitude-threshold.latitude)*latitudeScale;return{x:e*c-n*s,z:-(e*s+n*c)};};
 const unproject=(x,z)=>{const e=x*c-z*s,n=-x*s-z*c;return{longitude:threshold.longitude+e/longitudeScale,latitude:threshold.latitude+n/latitudeScale};};
 const points=data.runways.flatMap(r=>r.ends.map(e=>project(e.longitude,e.latitude)));
 const grading={minX:Math.min(...points.map(p=>p.x))-350,maxX:Math.max(...points.map(p=>p.x))+350,minZ:Math.min(...points.map(p=>p.z))-350,maxZ:Math.max(...points.map(p=>p.z))+350};
 return{id,...names[id],coastal:data.osm.features.some(f=>f.tags?.water==='sea'),ident:data.airport.ident,iata:data.airport.iata,name,english,elevationM:threshold.elevationM??data.airport.elevationM,
  runway:{width:source.widthM,length:selectedEnd.declaredDistances?.lda??Math.hypot(east,north),ground:RUNWAY.ground,id:activeRunway,heading:bearing,...(source.physicalId?{physicalId:source.physicalId,pavementLengthM:source.lengthM,declaredDistances:selectedEnd.declaredDistances,thresholdElevationM:threshold.elevationM,displacedThresholdM:selectedEnd.displacedThresholdM,navigation:data.navigation.find(n=>n.runwayEndId===activeRunway),magneticVariationDeg:data.magneticVariationDeg}: {})},data,project,unproject,grading,
  viewCenter:project(view?.longitude??data.airport.longitude,view?.latitude??data.airport.latitude)};
}
export const DAXING=Object.assign(makeAirport(daxing,'daxing','17L','北京大兴国际机场','BEIJING DAXING',{longitude:116.410806,latitude:39.509881}),{scenery:scenery.daxing});
export const XIAOSHAN=Object.assign(makeAirport(xiaoshan,'xiaoshan','07','杭州萧山国际机场','HANGZHOU XIAOSHAN'),{scenery:scenery.xiaoshan});
export const CHANGI=Object.assign(makeAirport(changi,'changi','02L','新加坡樟宜机场','SINGAPORE CHANGI'),{scenery:scenery.changi});
export const KANSAI=Object.assign(makeAirport(kansai,'kansai','06R','大阪关西国际机场','OSAKA KANSAI'),{scenery:scenery.kansai});
const newYorkData={...jfk,osm:{...jfk.osm,features:[...jfk.osm.features,...tidalWater.features]}};
export const JFK=Object.assign(makeAirport(newYorkData,'jfk','22R','纽约肯尼迪国际机场','NEW YORK KENNEDY'),{scenery:scenery.newYork,region:NEW_YORK_REGION});
export const LAX=Object.assign(makeAirport(lax,'lax','25R','洛杉矶国际机场','LOS ANGELES LAX'),{scenery:scenery.lax});
// Operational flight coordinates stay relative to the selected runway. The
// shared city and DEM remain in the canonical NYC tangent frame.
const lgaData={...lga,dem:newYorkData.dem,osm:{...newYorkData.osm,features:[...newYorkData.osm.features,...lga.osm.features]}};
export const LGA=Object.assign(makeAirport(lgaData,'lga','04','纽约拉瓜迪亚机场','NEW YORK LAGUARDIA'),{scenery:scenery.newYork,region:NEW_YORK_REGION,terrainFrameId:'jfk',sceneryAirportId:'lga-source'});
JFK.regionAirports=LGA.regionAirports=['jfk','lga'];
const LGA_SOURCE={...JFK,id:'lga-source',event:true,elevationM:LGA.elevationM,terrainFrameId:'jfk',sceneryAirportId:null,sceneryAirportBoundary:lga.osm.features.filter(f=>f.tags.aeroway==='aerodrome'),runway:{...JFK.runway,id:'—',width:0,length:0},viewCenter:JFK.project(lga.airport.longitude,lga.airport.latitude)};
export const SHUANGLIU=Object.assign(makeAirport(shuangliu,'shuangliu','02R','成都双流国际机场','CHENGDU SHUANGLIU'),{scenery:scenery.shuangliu,cityId:'chengdu',city:'成都',shortName:'成都双流',mountainous:true,aircraft:{model:'a320'},terrainConfig:{width:320000,depth:260000,columns:640,rows:520,waterLevel:-10000}});
export const PUDONG=Object.assign(makeAirport(pudong,'pudong','17R','上海浦东国际机场','SHANGHAI PUDONG'),{scenery:scenery.pudong,region:SHANGHAI_REGION});
export const HONGQIAO=Object.assign(makeAirport({...hongqiao,dem:pudong.dem,osm:pudong.osm,sceneRunways:pudong.sceneRunways},'hongqiao','18R','上海虹桥国际机场','SHANGHAI HONGQIAO'),{scenery:scenery.shanghai,region:SHANGHAI_REGION,terrainFrameId:'pudong',sceneryAirportId:'hongqiao-source'});
PUDONG.regionAirports=HONGQIAO.regionAirports=['pudong','hongqiao'];
const HONGQIAO_SOURCE={...PUDONG,id:'hongqiao-source',event:true,elevationM:HONGQIAO.elevationM,terrainFrameId:'pudong',sceneryAirportId:null,runway:{...PUDONG.runway,id:'—',width:0,length:0}};
const hongkongInfo={sceneryFamily:'hongkong',groundMaxSpanM:65,sceneryLayers:{terrain:true,airportBuildings:true,woodlands:false,publicRoadTraffic:false},cityId:'hong-kong',city:'香港',shortName:'香港赤鱲角',terrainConfig:{width:60000,depth:60000,columns:240,rows:240,waterLevel:-8.2296}};
function makeHongkong(layoutId,id,runway,name,english){
 const airport=makeAirport(hongkongData(layoutId),id,runway,name,english);
 airport.scenery=scenery.hongkong(airport);
 return airport;
}
const hkTerrainV2={...hongkongInfo.terrainConfig,columns:480,rows:480};
export const HONGKONG=Object.assign(makeHongkong('vhhh/modern-v3','hongkong','07R','香港赤鱲角国际机场','HONG KONG INTERNATIONAL'),hongkongInfo,{terrainConfig:hkTerrainV2});
export const HONGKONG_V2=Object.assign(makeHongkong('vhhh/modern-v2','hongkong-legacy-v2','07R',HONGKONG.name,HONGKONG.english),hongkongInfo,{recordedFrameId:'hongkong',terrainConfig:hkTerrainV2});
// Mission/achievement IDs stay stable. Asset revision is independently recorded.
export const HONGKONG_2010=Object.assign(makeHongkong('vhhh/2010-v2','hongkong-2010-v1','07L','香港赤鱲角国际机场 · 2010','HONG KONG INTERNATIONAL · 2010'),hongkongInfo,{historicalLayout:true,shortName:'香港 · 2010',terrainConfig:{...hkTerrainV2,waterLevel:-6.7056}});
export const HONGKONG_LEGACY=Object.assign(makeHongkong('vhhh/modern-v1','hongkong-legacy-v1','07R',HONGKONG.name,HONGKONG.english),hongkongInfo,{recordedFrameId:'hongkong'});
export const HONGKONG_2010_LEGACY=Object.assign(makeHongkong('vhhh/2010-v1','hongkong-2010-legacy-v1','07L',HONGKONG_2010.name,HONGKONG_2010.english),hongkongInfo,{recordedFrameId:'hongkong-2010-v1',historicalLayout:true,terrainConfig:{...hongkongInfo.terrainConfig,waterLevel:-6.7056}});
export const AIRPORTS=[DAXING,XIAOSHAN,CHANGI,KANSAI,JFK,LAX,LGA,SHUANGLIU,HONGQIAO,PUDONG,HONGKONG];
const runwayBases=[...AIRPORTS,HONGKONG_V2,HONGKONG_2010,HONGKONG_LEGACY,HONGKONG_2010_LEGACY];
// An independent event world shares the NYC horizontal source frame. It has no
// active runway at the frame origin and uses MSL metres, with river level zero.
export const HISTORICAL_NYC={...JFK,id:'us1549',scenery:scenery.hudson,event:true,aircraft:US1549_PROFILE.aircraft,viewCenter:JFK.project(US1549_PROFILE.initial.longitude,US1549_PROFILE.initial.latitude),ident:'US1549',iata:null,name:'纽约 · 哈德逊河事件区域',shortName:'哈德逊河',english:'NEW YORK · HUDSON',elevationM:0,coastal:true,grading:{minX:1e9,maxX:1e9,minZ:1e9,maxZ:1e9},runway:{...JFK.runway,id:'—',width:0,length:0},regionGrading:{bounds:JFK.grading,baseMSL:JFK.elevationM},data:{...JFK.data,runways:US1549_PROFILE.runways.map(r=>({widthM:r.widthM,ends:r.ends.map(([longitude,latitude],i)=>({longitude,latitude,id:i?r.opposite:r.id,elevationM:historicalRunwayElevation(r)}))})),osm:JFK.data.osm}};
// Independent Atlantic tangent frame; never inherit NYC sources or training land.
const oceanLatitude=3.066,oceanLongitude=-30.55,oceanM=earth*rad,oceanCos=Math.cos(oceanLatitude*rad);
export const AF447_OCEAN={id:'af447',scenery:scenery.atlantic,event:true,oceanic:true,coastal:true,data:null,elevationM:0,ident:'AF447',iata:null,name:'大西洋 · 法航447事件区域',shortName:'大西洋',english:'ATLANTIC OCEAN',viewCenter:{x:0,z:0},terrainConfig:{width:200000,depth:200000,columns:1,rows:1,waterLevel:0},aircraft:{model:'a330-203'},runway:{id:'—',width:0,length:0,ground:0,heading:270},project:(longitude,latitude)=>({x:(latitude-oceanLatitude)*oceanM,z:(longitude-oceanLongitude)*oceanM*oceanCos}),unproject:(x,z)=>({latitude:oceanLatitude+x/oceanM,longitude:oceanLongitude+z/(oceanM*oceanCos)})};
const runwayAirports=new Map(),airportById=new Map([...runwayBases.map(a=>[a.id,a]),['training',training],['hongqiao-source',HONGQIAO_SOURCE],['lga-source',LGA_SOURCE],['us1549',HISTORICAL_NYC],['af447',AF447_OCEAN]]);
export const airportBaseId=value=>(typeof value==='string'?value:value?.airportId??value?.id??'training').split('@')[0];
export function runwayOptions(value){
 const airport=runwayBases.find(a=>a.id===airportBaseId(value));if(!airport)return[];
 return airport.data.runways.flatMap(r=>{const a=airport.project(r.ends[0].longitude,r.ends[0].latitude),b=airport.project(r.ends[1].longitude,r.ends[1].latitude),length=r.lengthM??Math.hypot(a.x-b.x,a.z-b.z);return r.ends.map(e=>({id:e.id,width:r.widthM,length,opposite:r.ends.find(p=>p!==e).id}));}).sort((a,b)=>a.id.localeCompare(b.id,undefined,{numeric:true}));
}
export function airportRunwayId(value,runwayId){const base=runwayBases.find(a=>a.id===airportBaseId(value));if(!base)return airportBaseId(value);const selected=runwayId??(typeof value==='string'?value.split('@')[1]:value?.runwayId)??base.runway.id;if(!base.data.runways.some(r=>r.ends.some(e=>e.id===selected)))throw new Error(`${base.id}: unknown runway ${selected}`);return selected===base.runway.id?base.id:`${base.id}@${selected}`;}
export function airportOf(value){
 if(typeof value==='object'&&['vhhh/modern-v1','vhhh/modern-v2','vhhh/2010-v1'].includes(value?.airportLayout?.layoutId)&&!String(value.airportId).includes('legacy')){
  const raw=value.airportId,modern=value.airportLayout.layoutId.startsWith('vhhh/modern-');if(raw?.split('@')[0]!==(modern?'hongkong':'hongkong-2010-v1'))throw Error('Airport layout/frame version mismatch');
  const alias=modern?'hongkong-legacy-v'+value.airportLayout.revision:'hongkong-2010-legacy-v1',id=alias+(raw?.includes('@')?'@'+raw.split('@')[1]:'');
  const legacy=airportOf(id);assertLayoutIdentity(legacy,value.airportLayout);return legacy;
 }
 // airportId owns the recorded coordinate frame; runwayId is its readout.
 // An old readout must never redirect a restored/rebased flight to another frame.
 const raw=typeof value==='string'?value:value?.airportId??value?.id,id=raw??'training',selected=typeof value==='object'&&!value?.airportId?value?.runwayId:null,direct=runwayAirports.get(id)||airportById.get(id);
 if(direct&&(!selected||selected===direct.runway.id)){assertLayoutIdentity(direct,value?.airportLayout);return direct;}
 if(String(id).startsWith('hongkong')&&!runwayBases.some(a=>a.id===airportBaseId(id)))throw Error('Unknown Hong Kong layout '+id);
 const baseId=airportBaseId(id),base=runwayBases.find(a=>a.id===baseId),key=base?airportRunwayId(id,selected):id;
 if(base&&key!==base.id){if(!runwayAirports.has(key)){const runwayId=key.split('@')[1],variant=makeAirport(base.data,base.id,runwayId,base.name,base.english);runwayAirports.set(key,{...base,...variant,id:key,...(base.recordedFrameId?{recordedFrameId:base.recordedFrameId+'@'+runwayId}:{}),baseAirportId:base.id,defaultRunwayId:base.runway.id,elevationM:base.elevationM,runway:{...variant.runway,thresholdElevationM:variant.elevationM},terrainFrameId:base.terrainFrameId||base.id,sceneryAirportId:base.sceneryAirportId||base.id});}const resolved=runwayAirports.get(key);assertLayoutIdentity(resolved,value?.airportLayout);return resolved;}
 if(base)assertLayoutIdentity(base,value?.airportLayout);
 return id==='af447'?AF447_OCEAN:id==='hongqiao-source'?HONGQIAO_SOURCE:id==='lga-source'?LGA_SOURCE:id==='us1549'?HISTORICAL_NYC:base||training;
}
export const isRealAirport=value=>!!airportOf(value).data;
export function migrateHongkongFrame(state){
 if(!state?.airportLayout?.layoutId?.startsWith('vhhh/'))return state;
 const airport=airportOf(state);if(airport.id!==state.airportId){state.airportId=airport.id;state.airportLayout=layoutIdentity(airport);}return state;
}
export const runwayOf=value=>{const runway=airportOf(value).runway;if(!value?.aircraft)return runway;const reference=aircraftDefinition(value).airframe.referenceHeight;return reference===RUNWAY.ground?runway:{...runway,ground:runway.ground+reference-RUNWAY.ground};};
export const runwayHeading=value=>runwayOf(value).heading;
export const projectAirport=(value,longitude,latitude)=>airportOf(value).project(longitude,latitude);
export const unprojectAirport=(value,x,z)=>airportOf(value).unproject(x,z);
export const projectDaxing=(longitude,latitude)=>DAXING.project(longitude,latitude);
export const unprojectDaxing=(x,z)=>DAXING.unproject(x,z);
export const daxingGradingBounds=()=>DAXING.grading;
export function sampleAirportElevation(value,x,z){
 const airport=airportOf(value),d=airport.data.dem,{longitude,latitude}=airport.unproject(x,z),[south,west,north,east]=d.bounds;
 const gx=Math.max(0,Math.min(d.columns-1.000001,(longitude-west)/(east-west)*(d.columns-1)));
 const gy=Math.max(0,Math.min(d.rows-1.000001,(latitude-south)/(north-south)*(d.rows-1)));
 const i=Math.floor(gx),j=Math.floor(gy),u=gx-i,v=gy-j,k=j*d.columns+i;
 return(d.heights[k]*(1-u)+d.heights[k+1]*u)*(1-v)+(d.heights[k+d.columns]*(1-u)+d.heights[k+d.columns+1]*u)*v-airport.elevationM;
}
export const sampleDaxingElevation=(x,z)=>sampleAirportElevation('daxing',x,z);

const seaCache=new Map();
export function seaAt(value,x,z){
 const airport=airportOf(value);if(airport.oceanic)return true;if(!airport.coastal)return false;
 const key=airport.data?.layoutId?airport.id+':'+airport.data.manifestHash:airport.region?'region/'+airport.region.id:airport.id;let mask=seaCache.get(key);
 const source=airport.region?airportOf(airport.region.sourceAirportId):airport;
 if(!mask){mask=createPolygonMask(source.data.osm.features.filter(isSeaLevelWater).map(f=>({outer:f.geometry.map(p=>source.project(...p)),holes:(f.holes||[]).map(r=>r.map(p=>source.project(...p)))})));seaCache.set(key,mask);}
 if(airport.terrainFrameId){const geo=airport.unproject(x,z),p=source.project(geo.longitude,geo.latitude);return mask(p.x,p.z);}
 return mask(x,z);
}
