// Rendering follows rAF in the foreground. A small local worker keeps normal
// simulation ticks flowing when a browser stops delivering hidden-tab rAFs.
export function createFrameLoop(onFrame,{document:doc=document,requestFrame=requestAnimationFrame,cancelFrame=cancelAnimationFrame,setTimer=setTimeout,clearTimer=clearTimeout,now=()=>performance.now(),createWorker=()=>new Worker(new URL('./background-clock.js',import.meta.url),{type:'module'})}={}){
 let active=true,frame=null,timer=null,worker=null,failed=false,generation=0;
 const run=()=>onFrame(now());
 function foreground(){frame=null;if(!active||doc.hidden)return;run();if(active&&!doc.hidden)frame=requestFrame(foreground);}
 function fallback(){timer=null;if(!active||!doc.hidden)return;run();if(active&&doc.hidden)timer=setTimer(fallback,100);}
 function schedule(){
  generation++;if(frame!==null)cancelFrame(frame);if(timer!==null)clearTimer(timer);frame=timer=null;
  worker?.postMessage({active:false});
  if(!active)return;
  if(!doc.hidden){frame=requestFrame(foreground);return;}
  if(!worker&&!failed){try{
   worker=createWorker();
   worker.onmessage=({data})=>{if(active&&doc.hidden&&data===generation)run();};
   worker.onerror=()=>{if(!active)return;worker?.terminate();worker=null;failed=true;if(doc.hidden&&timer===null)timer=setTimer(fallback,100);};
  }catch{failed=true;}}
  if(worker)worker.postMessage({active:true,generation});else timer=setTimer(fallback,100);
 }
 doc.addEventListener('visibilitychange',schedule);schedule();
 return()=>{active=false;doc.removeEventListener('visibilitychange',schedule);schedule();worker?.terminate();worker=null;};
}
