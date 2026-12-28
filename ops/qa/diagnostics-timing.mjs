// Optional Vite plugin for isolated QA builds only. The production Vite
// config never imports it. Use with ops/check-diagnostics.mjs to time
// collection on alternate frames of the same flight and measure exports.
export default {
 name:'diagnostics-timing',
 enforce:'pre',
 transform(code,path){
  if(path.endsWith('/src/diagnostics/recorder.js')){
   const timed=code.replace('function tick(frame){','function tick(frame){if(globalThis.qaOff)return;')
    .replace('try{save(snapshot());}', 'const start=performance.now();try{save(snapshot());globalThis.qaCost=performance.now()-start;}');
   if(!timed.includes('globalThis.qaOff')||!timed.includes('globalThis.qaCost'))throw Error('Recorder timing hooks missing');
   return timed;
  }
  if(path.endsWith('/src/world.js')){
   const timed=code.replace('lastReplay=replay?', 'lastReplay=replay&&!globalThis.qaOff?');
   if(timed===code)throw Error('Replay timing hook missing');
   return timed;
  }
 },
};
