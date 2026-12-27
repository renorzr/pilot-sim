// Convert training pauses to the signed frame units used by PCM assembly.
export function phraseGapFrames(gaps,partCount,rate=24000){
 if(gaps.length!==partCount-1||gaps.some(ms=>!Number.isFinite(ms)||ms<0))throw Error('Invalid phrase gaps');
 return gaps.map(ms=>Math.round(ms/1000*rate));
}

// Signed frame counts per seam. Negative counts overlap adjacent takes.
export function joinedFrames(lengths,seams){
 if(!lengths.length||seams.length!==lengths.length-1||
    lengths.some((n,i)=>!Number.isSafeInteger(n)||n<=0||
      n<Math.max(0,-(seams[i-1]??0))+Math.max(0,-(seams[i]??0)))||
    !seams.every(Number.isSafeInteger))throw Error('Invalid phrase recipe');
 return lengths.reduce((sum,n,i)=>sum+n+(seams[i]??0),0);
}
// Arrays are signed frames. Legacy recipes supply a single gap in milliseconds.
export function pcmWave(parts,gapMs,rate=24000,channels=1){
 const stride=channels*2;
 const seams=Array.isArray(gapMs)?gapMs:Array(Math.max(0,parts.length-1)).fill(Math.round(gapMs/1000*rate));
 const frames=joinedFrames(parts.map(p=>p.byteLength/stride),seams);
 if(![1,2].includes(channels)||frames>rate*120)throw Error('Invalid phrase recipe');
 const length=frames*stride;
 const bytes=new ArrayBuffer(44+length),view=new DataView(bytes),str=(at,s)=>[...s].forEach((c,i)=>view.setUint8(at+i,c.charCodeAt(0)));
 str(0,'RIFF');view.setUint32(4,36+length,true);str(8,'WAVE');str(12,'fmt ');view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,channels,true);view.setUint32(24,rate,true);view.setUint32(28,rate*stride,true);view.setUint16(32,stride,true);view.setUint16(34,16,true);str(36,'data');view.setUint32(40,length,true);
 const output=new Uint8Array(bytes);let offset=44;
 parts.forEach((part,index)=>{
  const gap=seams[index-1]??0,overlap=Math.max(0,-gap);
  offset+=gap*stride;
  if(overlap){
   const source=new DataView(part.buffer,part.byteOffset,part.byteLength);
   for(let i=0;i<overlap;i++){
    const mix=overlap===1?.5:i/(overlap-1);
    for(let j=i*stride;j<(i+1)*stride;j+=2){
     view.setInt16(offset+j,view.getInt16(offset+j,true)*(1-mix)+source.getInt16(j,true)*mix,true);
    }
   }
  }
  output.set(part.subarray(overlap*stride),offset+overlap*stride);
  offset+=part.byteLength;
 });
 return bytes;
}
