// Optional V1 twin channel. Column order is independent of legacy packed paths.
// Store the discrete phase alongside progress to bound interpolation on seek.
const phases=['systems.power.source','systems.power.apu','thrustMode',
 'engines.0.start','engines.0.restartable','engines.1.start','engines.1.restartable',
 'apprArmed','locCaptured','gsCaptured'];
const readings=['systems.power.progress','engines.0.startProgress','engines.1.startProgress',
 'totalThrustN','propulsion.availableThrustN'];
const paths=[...phases,...readings].map(k=>k.split('.'));
const stride=paths.length,apu=phases.indexOf('systems.power.apu');
const starts=[0,1].map(i=>phases.indexOf('engines.'+i+'.start'));
const value=(s,path)=>path.reduce((o,k)=>o[k],s);
export function powerSignal(s){
 if(s.systems?.power)return phases.map((_,i)=>value(s,paths[i])).join('/');
}
export function writePower(chunk,row,size,s,word){
 chunk.power??=new Float32Array(size*stride);
 paths.forEach((path,i)=>{
  const v=value(s,path);
  chunk.power[row*stride+i]=i>=phases.length?v:typeof v==='boolean'?Number(v):word(v);
 });
}
export function readPower(seg,size,s,a,b,u,words){
 const at=(row,i)=>seg.chunks[Math.floor(row/size)].power[row%size*stride+i];
 const changed=starts.map(i=>at(a,i)!==at(b,i));
 s.propulsion={};
 paths.forEach((path,i)=>{
  const key=path.at(-1),target=path.slice(0,-1).reduce((o,k)=>o[k],s);
  const v=at(a,i);
  if(i<phases.length){
   target[key]=['source','apu','thrustMode','start'].includes(key)?words[v]:!!v;
   return;
  }
  const hold=key==='progress'?at(a,apu)!==at(b,apu):key==='startProgress'?changed[path[1]]:changed.some(Boolean);
  target[key]=hold?v:v+(at(b,i)-v)*u;
 });
 return changed;
}
