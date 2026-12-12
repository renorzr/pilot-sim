import{readFile,writeFile,mkdir,mkdtemp,rm}from'node:fs/promises';import{execFileSync}from'node:child_process';import{createHash}from'node:crypto';import{tmpdir}from'node:os';import path from'node:path';
const root=new URL('../',import.meta.url),bank=JSON.parse(await readFile(process.env.PILOT_RUNWAY_PHRASE_BANK||new URL('ops/assets/runway-radio/phrases.json',root),'utf8')),target=process.env.PILOT_RUNWAY_RADIO_OUTPUT?new URL(process.env.PILOT_RUNWAY_RADIO_OUTPUT,'file://'+process.cwd()+'/'):new URL('game/src/comms/runway-catalogue.json',root),hash=b=>createHash('sha256').update(b).digest('hex'),temp=await mkdtemp(path.join(tmpdir(),'runway-radio-')),cache=new Map(),pcm=new Map();let existing={clips:{}};try{existing=JSON.parse(await readFile(target,'utf8'));}catch{}
const out={schema:1,sampleRate:24000,phrases:bank.phrases,clips:{},scripts:{}};
try{
 for(const runway of bank.labels.filter(label=>!process.env.PILOT_RUNWAY_LABEL||process.env.PILOT_RUNWAY_LABEL===label)){const script={zh:{},en:{}};out.scripts[runway]=script;
  for(const[event,lines]of Object.entries(bank.instructions))for(const [i,[role,zh,en]]of lines.entries())for(const language of['zh','en']){
   const statement=language==='zh'?zh:en;
   for(const actor of language==='zh'?['e','g','h','j','xiaoxiao']:[role==='pilot'?'guy':'aria']){
    const common=bank.texts[language+':'+actor+':'+role],parts=[common.callsign,common.instructions[event],common.runways[runway]],records=parts.map(id=>bank.phrases[id]),text=records.map(p=>p.text).join(language==='zh'?'':' '),clip=`rwy-${runway.toLowerCase()}-${event}-${i}`,key=`${language}:${actor}:${clip}`,gapMs=language==='zh'?90:70,recipe=hash(JSON.stringify([records.map(p=>p.sha256),gapMs]));
    if(!script[language][event])script[language][event]=[];script[language][event][i]=[role,text];
    let fallback=cache.get(recipe),prior=existing.clips[key];
    if(!fallback&&prior?.fallback?.recipe===recipe){try{const b=await readFile(new URL('public/'+prior.fallback.file,root));if(hash(b)===prior.fallback.sha256)fallback=prior.fallback;}catch{}}
    if(!fallback){
     const buffers=[];for(const[id,p]of records.map((p,i)=>[parts[i],p])){if(!pcm.has(id)){const b=await readFile(new URL('public/'+p.file,root));if(hash(b)!==p.sha256)throw Error('Corrupt phrase '+id);pcm.set(id,b.subarray(44));}buffers.push(pcm.get(id));}
     // WAV header is generated locally; every phrase is canonical mono 24 kHz PCM16.
     const size=buffers.reduce((n,b)=>n+b.length,0)+Math.round(gapMs*24)*2*(buffers.length-1),wav=Buffer.alloc(44+size);wav.write('RIFF');wav.writeUInt32LE(36+size,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(24000,24);wav.writeUInt32LE(48000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(size,40);let offset=44;buffers.forEach((b,i)=>{b.copy(wav,offset);offset+=b.length+(i<buffers.length-1?Math.round(gapMs*24)*2:0);});
     const source=path.join(temp,'input.wav'),encoded=path.join(temp,'out.mp3');await writeFile(source,wav);execFileSync('ffmpeg',['-v','error','-nostdin','-y','-i',source,'-ar','24000','-ac','1','-b:a','48k',encoded]);const bytes=await readFile(encoded),sha256=hash(bytes),file=`assets/radio/runway-phrases/fallback/${sha256.slice(0,32)}.mp3`;await mkdir(new URL('public/assets/radio/runway-phrases/fallback/',root),{recursive:true});await writeFile(new URL('public/'+file,root),bytes);const duration=Number(execFileSync('ffprobe',['-v','error','-show_entries','format=duration','-of','default=nw=1:nk=1',encoded],{encoding:'utf8'}));fallback={kind:'assembled',recipe,file,sha256,bytes:bytes.length,duration};
    }
    cache.set(recipe,fallback);const duration=records.reduce((n,p)=>n+p.duration,0)+(parts.length-1)*gapMs/1000;out.clips[key]={text,role,language,actor,group:'runways',runwayId:runway,parts,gapMs,duration,budget:Math.max(duration,fallback.duration),source:{kind:'assembled',file:fallback.file,sha256:fallback.sha256,duration:fallback.duration},fallback};
   }
  }
  console.log('Compiled runway',runway,Object.keys(out.clips).length,'recipes');
 }
 out.fingerprint=hash(JSON.stringify(out));await writeFile(target,JSON.stringify(out)+'\n');console.log('Runway radio:',Object.keys(out.clips).length,'recipes;',cache.size,'complete fallbacks');
}finally{await rm(temp,{recursive:true,force:true});}
