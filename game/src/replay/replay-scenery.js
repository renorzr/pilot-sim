import {REPLAY_FADE_SECONDS,replayClip,replayFrame,replayOpacity} from './highlights.js';

// Each planned clip belongs to one immutable recording segment (including
// its aircraft and dated runway layout). Keep only the next sampled shot.
function shotFor(replay,index,panel,record,elapsed=0){
 const clip=replay.clips[index],preview=replay.preview;
 if(!elapsed&&preview?.recording===replay.recording&&preview.clip===clip&&preview.camera===clip.camera&&
    preview.panel===panel&&preview.revision===record?.view.frameRevision?.())return preview;
 const frame=replayFrame({...replay,index,elapsed});
 return {key:Symbol(),recording:replay.recording,clip,camera:clip.camera,panel,revision:record?.view.frameRevision?.(),frame};
}

function prepare(worlds,replay,shot){
 const {frame,panel}=shot;
 const options={view:{mode:'exterior'},dt:0,replay:{...frame.shot,panel,
  sampleState:time=>replay.recording.sample(frame.clip.segment,time)}};
 return worlds.prepareReplayFrame(frame.state,options,shot.key);
}

function prefetchNext(worlds,replay,panel,airportId,deferDraw){
 for(let offset=1;offset<replay.clips.length;offset++){
  const index=(replay.index+offset)%replay.clips.length,next=replay.clips[index];
  if(next.airportId===airportId)continue;
  worlds.prefetch(next.airportId);
  const pending=worlds.prepared();
  if(!deferDraw&&pending?.ready&&!pending.error){
   replay.preview=shotFor(replay,index,panel,pending);
   prepare(worlds,replay,replay.preview);
  }
  return;
 }
}

// Called after advancing the cursor so automatic cuts and manual seeks
// commit the same first sample. Never promote a loading canvas.
export function prepareReplayScenery(worlds,replay,panel){
 if(!replay)return;
 if(!replay.planning||!replay.backgroundPlanning)replay.director?.step({startIndex:replay.clips.length?(replay.index+1)%replay.clips.length:0});
 if(replay.planning){replay.loading=true;return;}
 const clip=replayClip(replay);
 if(!clip){replay.loading=false;return;}
 replay.director?.ensure(replay.index);
 const cross=worlds.current()?.id!==clip.airportId;
 if(cross)worlds.prefetch(clip.airportId);
 const target=cross?worlds.prepared():worlds.current();
 const cut=cross||replay.loading||replay.presented!==clip;
 let frame;
 if(cut){
  const shot=shotFor(replay,replay.index,panel,target,replay.elapsed);
  frame=shot.frame;
  replay.loading=!prepare(worlds,replay,shot);
  if(replay.loading){
   replay.preview=shot;
   return {...frame,opacity:replayOpacity(replay),error:target?.error};
  }
  if(cross)worlds.useAirport(clip.airportId,{retainPrevious:true,replay:true});
  replay.presented=clip;
  replay.revealId=(replay.revealId??0)+1;
  replay.preview=null;
  // A preview can have been drawn on an earlier loop.
  if(frame.state.replayAudio)Object.assign(frame.state.replayAudio,{cycle:replay.cycles,epoch:replay.audioEpoch||0});
  frame={...frame,opacity:replayOpacity(replay),committed:true};
 }else frame=replayFrame(replay);
 // Do not submit two airports to the GPU on the cut itself.
 prefetchNext(worlds,replay,panel,clip.airportId,cut);
 return frame;
}

// React attaches this ref once per cut. Anchor the compositor animation to
// this frame, not the next rAF (which may wait for a slow GPU submission).
export function revealReplayFrame(element){
 if(!element?.animate)return;
 const duration=REPLAY_FADE_SECONDS*1000;
 const reveal=element.animate([{opacity:1},{opacity:0}],{duration,fill:'both'});
 const now=element.ownerDocument.timeline?.currentTime;
 if(now!=null)reveal.startTime=now-duration*(1-Number(element.style.opacity));
 return ()=>reveal.cancel();
}
