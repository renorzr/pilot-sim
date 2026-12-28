import {zipSync} from 'three/addons/libs/fflate.module.js';

export const LIMIT=1024*1024;
const encoder=new TextEncoder();
const encode=value=>encoder.encode(JSON.stringify(value));

// STORE avoids a compression pass. Leave room for the two headers and
// central directory, then verify the actual output length as well.
export function pack({summary,timeline},zip=zipSync,limit=LIMIT){
 const records=timeline.samples.map(sample=>JSON.stringify(sample));
 const cuts={count:0,from:null,to:null};
 let bytes=records.reduce((sum,line)=>sum+line.length+1,0);
 // All strings in samples are ASCII identifiers or fixed literals.
 const fixed=encode({...timeline,samples:[]}).length;
 const budget=limit-fixed-encode(summary).length-512;
 while(bytes>budget&&cuts.count<records.length){
  const t=timeline.samples[cuts.count].t;
  cuts.from??=t;cuts.to=t;
  bytes-=records[cuts.count++].length+1;
 }
 const header={...summary,trimmed:cuts};
 const data={...timeline,samples:timeline.samples.slice(cuts.count)};
 const compact=()=>({version:summary.version,summary:{...header,fallback:true},timeline:{...data,samples:data.samples.slice(-12)}});
 try{
  const file=zip({'summary.json':encode(header),'timeline.json':encode(data)},{level:0});
  if(file.length<=limit)return {blob:new Blob([file],{type:'application/zip'}),extension:'zip'};
 }catch{/* A restricted browser can still save the snapshot as plain JSON. */}
 const json=compact();
 const removed=data.samples.length-json.timeline.samples.length;
 if(removed){
  cuts.from??=data.samples[0].t;cuts.to=data.samples[removed-1].t;cuts.count+=removed;
 }
 let body=encode(json);
 if(body.length>limit){
  json.summary.omittedEvents=data.events.length;
  json.timeline.events=[];
  body=encode(json);
 }
 if(body.length>limit)throw Error('Diagnostic snapshot exceeds limit');
 return {blob:new Blob([body],{type:'application/json'}),extension:'json'};
}

export function download(snapshot){
 const {blob,extension}=pack(snapshot);
 const link=document.createElement('a');
 link.href=URL.createObjectURL(blob);
 link.download='yunji-'+Date.now()+'.'+extension;
 try{
  document.body.append(link);
  link.click();
 }finally{
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(link.href),30000);
 }
}
