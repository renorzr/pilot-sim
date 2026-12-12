// Full, independently compiled snapshots. No runtime patch application.
import historical from './data/hongkong-2010-v1.json' with {type:'json'};
import modern from './data/hongkong-modern-v1.json' with {type:'json'};
import dem from '../../../ops/assets/hongkong/resources/dem-v1.json' with {type:'json'};
const freeze=value=>{if(value&&typeof value==='object'&&!Object.isFrozen(value)){Object.freeze(value);for(const v of Object.values(value))freeze(v);}return value;};
freeze(dem);freeze(historical);freeze(modern);
export const HONGKONG_LAYOUTS=Object.freeze({'vhhh/2010-v1':historical,'vhhh/modern-v1':modern});
export function hongkongLayout(id){const layout=HONGKONG_LAYOUTS[id];if(!layout)throw Error('Unknown Hong Kong layout '+id);return layout;}
export function hongkongData(id){return{...hongkongLayout(id),dem};}
export function layoutIdentity(airport){
 if(!airport?.data?.layoutId)return null;
 return{layoutId:airport.data.layoutId,revision:airport.data.revision,manifestHash:airport.data.manifestHash,semanticHash:airport.data.semanticHash,runwayFrame:airport.id};
}
export function assertLayoutIdentity(airport,identity){
 if(!identity)return;
 const expected=layoutIdentity(airport);
 if(!expected||Object.keys(expected).some(k=>expected[k]!==identity[k]))throw Error('Airport layout/frame version mismatch');
}
