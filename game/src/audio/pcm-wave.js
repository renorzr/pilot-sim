// Interleaved signed 16-bit PCM, with optional silence between parts.
export function pcmWave(parts,gapMs,rate=24000,channels=1){
 const stride=channels*2;
 const gaps=Array.isArray(gapMs)?gapMs:Array(Math.max(0,parts.length-1)).fill(gapMs);
 if(gaps.length!==parts.length-1||gaps.some(ms=>!Number.isFinite(ms)||ms<0))throw Error('Invalid phrase gaps');
 const padding=gaps.map(ms=>Math.round(ms/1000*rate)*stride);
 const length=parts.reduce((n,p,i)=>n+p.byteLength+(padding[i]??0),0);
 if(![1,2].includes(channels)||!parts.length||!Number.isSafeInteger(length)||length>rate*stride*120)throw Error('Invalid phrase recipe');
 const bytes=new ArrayBuffer(44+length),view=new DataView(bytes),str=(at,s)=>[...s].forEach((c,i)=>view.setUint8(at+i,c.charCodeAt(0)));
 str(0,'RIFF');view.setUint32(4,36+length,true);str(8,'WAVE');str(12,'fmt ');view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,channels,true);view.setUint32(24,rate,true);view.setUint32(28,rate*stride,true);view.setUint16(32,stride,true);view.setUint16(34,16,true);str(36,'data');view.setUint32(40,length,true);
 const output=new Uint8Array(bytes);let offset=44;
 parts.forEach((part,index)=>{output.set(part,offset);offset+=part.byteLength+(padding[index]??0);});return bytes;
}
