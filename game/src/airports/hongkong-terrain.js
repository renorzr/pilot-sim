// HKT1 is retained for pinned old recordings; HKT2 shares indexed vertices and
// smooth normals without changing the fixed collision heightfield or shoreline.
export function decodeHongkongTerrain(buffer,record){
 const header=new DataView(buffer),format=header.getUint32(0,true),indexed=format===0x32544b48,vertices=header.getUint32(4,true),indices=indexed?header.getUint32(8,true):0,offset=indexed?12:8;
 if(buffer.byteLength!==record.decodedBytes||vertices!==record.vertices||!indexed&&format!==0x31544b48||indexed&&indices!==record.indices||buffer.byteLength!==offset+vertices*12+indices*4)throw Error('Invalid Hong Kong terrain geometry');
 const positions=record.coordinateEncoding==='int32-centimetres'?Float32Array.from(new Int32Array(buffer,offset,vertices*3),n=>n/100):new Float32Array(buffer,offset,vertices*3);
 let index=indexed?new Uint32Array(buffer,offset+vertices*12,indices):null;
 if(index&&record.indexEncoding==='delta-int32'){const deltas=new Int32Array(index.buffer,index.byteOffset,index.length);index=new Uint32Array(indices);let n=0;for(let i=0;i<indices;i++){n+=deltas[i];if(n<0||n>=vertices)throw Error('Invalid Hong Kong terrain index');index[i]=n;}}
 if(!positions.every(Number.isFinite)||index?.some(i=>i>=vertices))throw Error('Invalid Hong Kong terrain coordinates');
 return{positions,index};
}

// A clipped heightfield can end above sea level (e.g. a real coastal cliff).
// Close that boundary with the same fixed geometry's edges. Otherwise a low
// camera sees sky under the open heightfield despite vertical rays passing.
export function withHongkongCoastSkirts(decoded,record){
 if(!record.coastSkirts)return decoded;
 if(record.coastSkirts.version!==1||!decoded.index)throw Error('Unsupported Hong Kong coast geometry');
 const p=decoded.positions,indices=decoded.index,n=p.length/3,edges=new Map();
 for(let i=0;i<indices.length;i+=3)for(const[a,b]of [[indices[i],indices[i+1]],[indices[i+1],indices[i+2]],[indices[i+2],indices[i]]]){const key=Math.min(a,b)*n+Math.max(a,b),e=edges.get(key);if(e)e.count++;else edges.set(key,{a,b,count:1});}
 const skirts=[],extra=[],bottom=record.coastSkirts.bottomY,{width,depth}=record.config;
 for(const{a,b,count}of edges.values()){
  if(count!==1)continue;const ax=p[a*3],ay=p[a*3+1],az=p[a*3+2],bx=p[b*3],by=p[b*3+1],bz=p[b*3+2];
  if(Math.abs((ax+bx)/2)>=width/2-.02||Math.abs((az+bz)/2)>=depth/2-.02||Math.max(ay,by)<=bottom)continue;
  const k=n+skirts.length/3;skirts.push(ax,ay,az,ax,bottom,az,bx,bottom,bz,bx,by,bz);extra.push(k,k+1,k+2,k,k+2,k+3);
 }
 const positions=new Float32Array(p.length+skirts.length);positions.set(p);positions.set(skirts,p.length);const index=new Uint32Array(indices.length+extra.length);index.set(indices);index.set(extra,indices.length);
 return{positions,index,coastSkirtTriangles:extra.length/3,coastSkirtBytes:skirts.length/3*32+extra.length*4};
}
