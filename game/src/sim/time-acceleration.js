import {advanceSimulation} from '../flight.js';

// Keep every 100 Hz physics tick: advanceSimulation intentionally caps one
// incoming batch at .5 s, so a slow frame at 8x needs several ordinary batches.
export function advanceAtRate(state,input,elapsed,scale=1,options){
 if(!Number.isFinite(elapsed)||elapsed<=0||state.result)return;
 const airport=state.airportId;
 let remaining=elapsed*(state.historical||state.af447||state.ci605?.story?.cut?1:[1,2,4,8].includes(scale)?scale:1);
 while(remaining>1e-10&&!state.result){
  const batch=Math.min(remaining,.5);
  const event=advanceSimulation(state,input,batch,options);
  if(event==='cruise-transition'||event==='ci605-transition')return event;
  remaining-=batch;
  if(state.airportId!==airport){state.clock.accumulator+=remaining;break;}
 }
}
