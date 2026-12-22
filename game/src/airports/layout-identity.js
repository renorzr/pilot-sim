export function layoutIdentity(airport){
 if(airport?.offField)return {layoutId:airport.id,revision:airport.layoutRevision??1,runwayFrame:airport.id};
 if(!airport?.data?.layoutId)return null;
 return{layoutId:airport.data.layoutId,revision:airport.data.revision,manifestHash:airport.data.manifestHash,semanticHash:airport.data.semanticHash,runwayFrame:airport.id};
}
export function assertLayoutIdentity(airport,identity){
 if(!identity)return;
 const expected=layoutIdentity(airport);
 if(!expected||Object.keys(expected).some(k=>expected[k]!==identity[k]&&!(k==='runwayFrame'&&airport.recordedFrameId===identity[k])))throw Error('Airport layout/frame version mismatch');
}
