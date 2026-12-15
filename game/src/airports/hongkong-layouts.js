// Full, independently compiled snapshots. No runtime patch application.
import historical from './data/hongkong-2010-v1.json' with {type:'json'};
import modern from './data/hongkong-modern-v1.json' with {type:'json'};
import dem from '../../../ops/assets/hongkong/resources/dem-v1.json' with {type:'json'};
import historicalV2 from './data/hongkong-2010-v2.json' with {type:'json'};
import modernV3 from './data/hongkong-modern-v3.json' with {type:'json'};
import modernV2 from './data/hongkong-modern-v2.json' with {type:'json'};
import encodedDemV2 from '../../../ops/assets/hongkong/resources/dem-v2.json' with {type:'json'};
const raw=Uint8Array.from(atob(encodedDemV2.encodedHeights),c=>c.charCodeAt(0)),view=new DataView(raw.buffer);
const demV2={...encodedDemV2,heights:Array.from({length:raw.length/2},(_,i)=>view.getInt16(i*2,true))};
const freeze=value=>{if(value&&typeof value==='object'&&!Object.isFrozen(value)){Object.freeze(value);for(const v of Object.values(value))freeze(v);}return value;};
freeze(dem);freeze(demV2);freeze(historical);freeze(modern);freeze(historicalV2);freeze(modernV2);freeze(modernV3);
export const HONGKONG_LAYOUTS=Object.freeze({'vhhh/2010-v1':historical,'vhhh/modern-v1':modern,'vhhh/2010-v2':historicalV2,'vhhh/modern-v2':modernV2,'vhhh/modern-v3':modernV3});
export function hongkongLayout(id){const layout=HONGKONG_LAYOUTS[id];if(!layout)throw Error('Unknown Hong Kong layout '+id);return layout;}
export function hongkongData(id){return{...hongkongLayout(id),dem:id.endsWith('-v1')?dem:demV2};}
export function layoutIdentity(airport){
 if(!airport?.data?.layoutId)return null;
 return{layoutId:airport.data.layoutId,revision:airport.data.revision,manifestHash:airport.data.manifestHash,semanticHash:airport.data.semanticHash,runwayFrame:airport.id};
}
export function assertLayoutIdentity(airport,identity){
 if(!identity)return;
 const expected=layoutIdentity(airport);
 if(!expected||Object.keys(expected).some(k=>expected[k]!==identity[k]&&!(k==='runwayFrame'&&airport.recordedFrameId===identity[k])))throw Error('Airport layout/frame version mismatch');
}
