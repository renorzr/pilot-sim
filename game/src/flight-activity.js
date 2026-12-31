// One lifetime per running interval. A request can resolve after pause,
// unmount, or even after another interval has acquired its own lock.
export function watchFlightActivity(win,onBackground){
 const {document}=win;
 let stopped=false,lock=null;
 async function release(sentinel){
  try{await sentinel.release();}catch{/* The platform may already have revoked it. */}
 }
 async function request(){
  try{
   const sentinel=await win.navigator.wakeLock?.request('screen');
   if(!sentinel||sentinel.released)return;
   if(stopped||document.hidden){release(sentinel);return;}
   lock=sentinel;
   sentinel.addEventListener('release',()=>{lock=null;},{once:true});
  }catch{/* Power saving, permissions and older browsers must never block flight. */}
 }
 function stop(){
  stopped=true;
  document.removeEventListener('visibilitychange',visibility);
  win.removeEventListener('pagehide',hide);
  if(lock)release(lock);
  lock=null;
 }
 function hide(){
  if(stopped)return;
  stop();
  onBackground();
 }
 function visibility(){if(document.hidden)hide();}
 document.addEventListener('visibilitychange',visibility);
 win.addEventListener('pagehide',hide);
 if(document.hidden)hide();
 else request();
 return stop;
}

// Suspend the whole live tick, including presentation timers and the black
// frame airport handoff. Replay still has its own background worker ticks.
export function createFlightClock(now=()=>performance.now()){
 return {
  suspended:false,last:now(),pending:0,
  reset(suspended=false){
   this.suspended=suspended;
   this.last=now();
   this.pending=0;
  },
  elapsed(time){
   if(this.suspended)return null;
   const seconds=Math.max(0,(time-this.last)/1000);
   this.last=time;
   return seconds;
  },
  flightStep(seconds){
   this.pending+=seconds;
   const step=Math.min(this.pending,2);
   this.pending-=step;
   return step;
  }
 };
}
