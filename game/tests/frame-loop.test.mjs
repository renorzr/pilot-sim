import test from 'node:test';
import assert from 'node:assert/strict';
import {createFrameLoop} from '../src/sim/frame-loop.js';
import {FAST_FORWARD_STOPS,fastForwardRate} from '../src/sim/fast-forward-drag.js';

function fixture({workerFails=false}={}){
 const doc=new EventTarget();doc.hidden=false;let time=0,id=0;
 const frames=new Map(),timers=new Map(),messages=[],ticks=[];
 const worker={postMessage:m=>messages.push(m),terminate(){this.terminated=true;}};
 const once=(map,f)=>{const key=++id;map.set(key,()=>{map.delete(key);f();});return key;};
 const stop=createFrameLoop(t=>ticks.push(t),{document:doc,now:()=>time,requestFrame:f=>once(frames,f),cancelFrame:id=>frames.delete(id),setTimer:f=>once(timers,f),clearTimer:id=>timers.delete(id),createWorker:()=>{if(workerFails)throw Error('Worker unavailable');return worker;}});
 const visible=hidden=>{doc.hidden=hidden;doc.dispatchEvent(new Event('visibilitychange'));};
 return {doc,worker,frames,timers,messages,ticks,stop,visible,setTime:t=>{time=t;}};
}
test('visible frames and hidden worker ticks share one clock and discard stale messages on tab changes',()=>{
 const f=fixture();assert.equal(f.frames.size,1);f.setTime(20);[...f.frames.values()][0]();assert.deepEqual(f.ticks,[20]);
 f.visible(true);assert.equal(f.frames.size,0);const start=f.messages.at(-1);assert(start.active);
 f.setTime(1020);f.worker.onmessage({data:start.generation});assert.deepEqual(f.ticks,[20,1020]);
 f.visible(false);assert.equal(f.frames.size,1);f.worker.onmessage({data:start.generation});assert.equal(f.ticks.length,2);
 f.visible(true);assert.notEqual(f.messages.at(-1).generation,start.generation);f.worker.onmessage({data:start.generation});assert.equal(f.ticks.length,2);
 f.stop();assert(f.worker.terminated);assert.equal(f.frames.size+f.timers.size,0);f.worker.onmessage({data:f.messages.at(-2).generation});assert.equal(f.ticks.length,2);
});
test('denied or failed workers use a cancellable background timer and resume rAF',()=>{
 for(const workerFails of [false,true]){
  const f=fixture({workerFails});f.visible(true);if(!workerFails)f.worker.onerror();
  assert.equal(f.timers.size,1);f.setTime(1500);[...f.timers.values()][0]();assert.deepEqual(f.ticks,[1500]);
  f.visible(false);assert.equal(f.timers.size,0);assert.equal(f.frames.size,1);f.stop();assert.equal(f.frames.size,0);
 }
});
test('drag markers and actual rate boundaries agree, including reversal and the longer 8x distance',()=>{
 assert.deepEqual(FAST_FORWARD_STOPS,[{rate:2,distance:0},{rate:4,distance:20},{rate:8,distance:90}]);
 for(const [distance,expected] of [[-10,2],[0,2],[19.99,2],[20,4],[65,4],[89.99,4],[90,8],[150,8],[35,4],[5,2]])assert.equal(fastForwardRate(distance),expected);
});
