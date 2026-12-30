import kaiTak from '../history/kai-tak/manifest.json' with {type:'json'};
import ural from '../history/ural178/manifest.json' with {type:'json'};
import previous from '../history/ural178/manifest-v2.json' with {type:'json'};
import regional from '../history/ural178/manifest-v3.json' with {type:'json'};
import current from '../history/ural178/manifest-v4.json' with {type:'json'};
import entries from './recorded-airports.json' with {type:'json'};
import {airportOf,airportBaseId,registerRecordedAirport,surveyedAirport} from '../airports/registry.js';
import {recordedDepartures} from '../missions/ground.js';
import {ARRIVAL_TAXI} from '../missions/taxi-in.js';
import {hash} from '../airports/city-cached-assets.js';
import {siteUrl} from '../urls.js';

// The chart connector intersects the old hall. Use the recovered apron
// axis and keep the same inbound strip as the frozen taxi graphs.
function historicalLead(base){
 const local=id=>base.data.osm.features.find(f=>f.id===id).geometry.map(p=>base.project(...p));
 const nose=local('stand/N24').at(-1),[a,b]=local('taxi/B');
 const elbow={x:nose.x,z:nose.z+145};
 const join={x:a.x+(b.x-a.x)*(elbow.z-a.z)/(b.z-a.z),z:elbow.z};
 return {geometry:[join,elbow,nose].map(p=>base.unproject(p.x,p.z)),width:45,name:'APRON N24',sourceId:base.arrivalLeadId};
}
const loading=new Map();
async function download(path){
 const response=await fetch(siteUrl(path));
 if(!response.ok)throw Error('Recorded airport unavailable');
 return response.arrayBuffer();
}
async function verified(record,read){
 const bytes=await read(record.path);
 if(bytes.byteLength!==record.bytes||await hash(bytes)!==record.sha256)throw Error('Recorded airport checksum mismatch');
 return bytes;
}
async function install(record,read){
 const bytes=await verified(record,read);
 let data=JSON.parse(new TextDecoder().decode(bytes));
 if(record===kaiTak){
  const {installKaiTak}=await import('../history/kai-tak/scene.js');
  const airport=installKaiTak(data,record);
  registerRecordedAirport(airport);
  return airport;
 }
 if(record===current){
  if(data.base!==regional.sha256)throw Error('Incorrect UUBW field base');
  const base=JSON.parse(new TextDecoder().decode(await verified(regional,read)));
  data={...base,airportId:record.id,layoutId:record.layoutId,revision:4,fields:data};
 }
 if([ural,previous,regional,current].includes(record)){
  const {installUral178}=await import('../history/ural178/scene.js');
  const airport=installUral178(data,record,data.albedo?new Uint8Array(await verified(data.albedo,read)):null);
  if(airport.scenery.departurePavement){
   const {departure}=await import('../history/ural178/departure.js');
   recordedDepartures[airport.id]={...departure,airportId:airport.id};
  }
  registerRecordedAirport(airport);
  return airport;
 }
 return installHongKong(record,data);
}
function installHongKong(record,{layout,dem,routes}){
 const {id,airportId}=record,historicalLayout=airportId==='hongkong-2010-v1';
 const grid=layout.revision===1?240:480;
 const airport=surveyedAirport(layout,dem,{
  id,recordedFrameId:id!==airportId?airportId:null,historicalLayout,
  name:'香港赤鱲角国际机场'+(historicalLayout?' · 2010':''),english:'HONG KONG INTERNATIONAL'+(historicalLayout?' · 2010':''),
  cityId:'hong-kong',city:'香港',shortName:historicalLayout?'香港 · 2010':'香港赤鱲角',
  groundMaxSpanM:65,vectorClearanceMSL:5000,radioProfile:{group:'hongkong'},nightProfile:layout.region?'hongkong':null,
  sceneryLayers:{terrain:true,airportBuildings:true,woodlands:false,publicRoadTraffic:false},
  terrainConfig:{width:60000,depth:60000,columns:grid,rows:grid,waterLevel:historicalLayout?-6.7056:-8.2296},
  ...(historicalLayout?{arrivalOffsetM:3.5,arrivalLeadId:'game-2010-apron-N24'}:{})
 });
 if(historicalLayout)airport.arrivalLead=historicalLead(airport);
 registerRecordedAirport(airport);
 for(const [frame,plan] of Object.entries(routes)){
  recordedDepartures[frame]={...plan.departure,airportId:frame};
  ARRIVAL_TAXI[frame]={...plan.arrival,airportId:frame};
 }
 return airport;
}
// Resolve the saved layout before interpreting any runway-relative channels.
export function prepareRecordedAirport(value,read=download){
 const layout=value?.airportLayout?.layoutId;
 const event=[kaiTak,ural,previous,regional,current].find(r=>layout===r.layoutId||airportBaseId(value)===r.id);
 if(event&&(value?.levelId!==event.levelId||value.airportId!==event.id||(layout&&layout!==event.layoutId)))
  throw Error((event===kaiTak?'Kai Tak':'Ural 178')+' layout requires its historical mission and frame');
 const record=event??entries.find(r=>layout?r.layoutId===layout:r.id===airportBaseId(value));
 if(!record)return null;
 if(!loading.has(record.id))loading.set(record.id,install(record,read).catch(error=>{loading.delete(record.id);throw error;}));
 return loading.get(record.id).then(()=>airportOf(value));
}

// Imported recordings may contain several airports and multiple editions.
// Complete all frame checks before sampling motion or planning camera cuts.
export async function prepareRecording(recording,read){
 for(const {base} of recording.segments){
  if(base?.airportId===kaiTak.id&&!base.airportLayout)throw Error('Missing Kai Tak recording layout');
  if(!base?.airportLayout)continue;
  await prepareRecordedAirport(base,read);
  airportOf(base);
 }
 return recording;
}
