// One visible airport and at most one prepared or retained airport. Background worlds
// cannot install collision data or replace the active camera/audio listener.
import {aircraftIdentity} from '../aircraft/catalog.js';
export function createAirportWorldManager({host,createWorld,cloudQuality,aircraftForAirport=()=>null,onReady=()=>{},onError=()=>{},onProgress=()=>{},onPrefetch=()=>{}}){
 let active=null,pending=null,disposed=false;
 const ready=r=>!!r?.ready&&!r.error&&(!r.requiresWarm||r.warmed)&&(r.view?.aircraftReady?.()??true);
 function notify(record){if(record.disposed)return;if(record.foreground){onProgress(record.progress);if(ready(record))onReady();}else onPrefetch({...record.progress,airportId:record.id,error:record.error});}
 function release(record){if(!record)return;record.disposed=true;record.view?.dispose();record.host.remove();}
 function create(id,foreground,requiresWarm=!foreground){
  const node=host.ownerDocument.createElement('div');node.className='airport-world';node.style.cssText='position:absolute;inset:0;visibility:'+(foreground?'visible':'hidden');node.setAttribute('aria-hidden',String(!foreground));host.appendChild(node);
  const record={id,host:node,view:null,foreground,requiresWarm,ready:false,error:'',disposed:false,progress:{stage:'assets',percent:0},warmed:false,warming:null};
  const aircraft=aircraftForAirport(id);
  record.aircraftKey=aircraft?aircraftIdentity(aircraft):null;
  record.view=createWorld(node,()=>{if(record.disposed)return;record.ready=true;record.progress={stage:requiresWarm?'models':'ready',percent:requiresWarm?99:100};notify(record);},message=>{if(record.disposed)return;record.error=message;if(record.foreground)onError(message);else onPrefetch({...record.progress,airportId:id,error:message});},id,value=>{if(record.disposed)return;record.progress=requiresWarm&&!record.warmed&&value.percent===100?{...value,stage:'models',percent:99}:value;if(record.foreground)onProgress(record.progress);else onPrefetch({...record.progress,airportId:id});},{activate:foreground,cloudQuality,...(aircraft?{aircraft}:{} )});
  return record;
 }
 return{
  useAirport(id,{retainPrevious=false,replay=false}={}){
   if(disposed)return;
   if(active?.id===id)return active;
   cloudQuality?.interrupt();
   const previous=active;
   if(retainPrevious&&previous){previous.foreground=false;previous.host.style.visibility='hidden';previous.host.setAttribute('aria-hidden','true');previous.view.deactivate?.();}
   else release(previous);
   active=null;
   if(pending?.id===id){active=pending;pending=null;if(replay)active.requiresWarm=false;active.foreground=true;active.host.style.visibility='visible';active.host.setAttribute('aria-hidden','false');active.view.activate?.();if(active.error)onError(active.error);notify(active);}
   else{release(pending);pending=null;active=create(id,true);}
   if(retainPrevious&&previous){release(pending);pending=previous;if(replay)pending.requiresWarm=true;}
   return active;
  },
  // Replay can present a ready airport's existing base LOD immediately. This
  // does not relax the strict warmPrepared contract used by live cruise cuts.
  prepareReplayFrame(state,options,key){
   const r=active?.id===state.airportId?active:pending?.id===state.airportId?pending:null;
   if(!r?.ready||r.error||r.disposed)return false;
   // A live settlement may still be pending when debrief takes over.
   // Cancel its publication without waiting for optional detail requests.
   r.warming=null;
   r.warmed=false;
   if(r.replayFrameKey!==key){
    r.view.update(state,{},options);
    if(r.view.aircraftReady?.()===false){r.replayFrameKey=null;return false;}
    r.replayFrameKey=key;
   }
   if(r.foreground&&r.requiresWarm){r.requiresWarm=false;notify(r);}
   return true;
  },
  prefetch(id){if(disposed||id===active?.id)return;const aircraft=aircraftForAirport(id),key=aircraft?aircraftIdentity(aircraft):null;if(pending?.id===id&&pending.aircraftKey===key)return;release(pending);pending=create(id,false);onPrefetch({...pending.progress,airportId:id,error:pending.error});},
  retainDestination(id){if(pending&&pending.id!==id){release(pending);pending=null;}},
  warmPrepared(state,options){
   const r=!state?.airportId?pending||(active?.requiresWarm?active:null):pending?.id===state.airportId?pending:active?.id===state.airportId&&active.requiresWarm?active:null;if(!r?.ready||r.warmed)return Promise.resolve();if(r.warming)return r.warming;
   r.replayFrameKey=null;
   r.view.update(state,{},options);
   const warming=Promise.resolve(r.view.settled?.()).then(()=>{if(r.disposed||r.warming!==warming)return;r.view.update(state,{},options);r.warmed=true;r.progress={stage:'ready',percent:100};notify(r);}).catch(error=>{if(r.disposed||r.warming!==warming)return;r.error=error.message||String(error);if(r.foreground)onError(r.error);else onPrefetch({...r.progress,airportId:r.id,error:r.error});});
   r.warming=warming;
   return warming;
  },
  retry(){if(!active?.error)return;const{id,requiresWarm}=active;release(active);active=create(id,true,requiresWarm);},
  update(...args){if(active)active.replayFrameKey=null;active?.view.update(...args);},
  ready:()=>ready(active),
  current:()=>active,
  prepared:()=>pending,
  dispose(){disposed=true;release(active);release(pending);active=pending=null;},
 };
}
