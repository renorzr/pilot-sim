import {aircraftDefinition} from '../../aircraft/registry.js';
import {leverPosition} from '../../aircraft/b747-controls.js';
import {mainWheelsLoaded,disarmAutoBrake} from '../../sim/ground-brakes.js';
import {runwayOf} from '../../airports/registry.js';
import {KT} from '../../sim/constants.js';
import {ci605Clip} from './media.js';

const reverseEffective=s=>s.engines.some(e=>e.reversePosition===1&&e.thrustN<0);
const idle=s=>s.engines.every(e=>leverPosition(s,e)<aircraftDefinition(s).thrust.idleThreshold);
const braking=s=>s.wheelBrakeN>0&&(s.autoBrakeActive||s.brake);
const calls=['disarm','reverse','decel'];

function record(s,action,details={},time=s.time){
 const {roll,timeline}=s.ci605;
 timeline.push({roll:roll.number,round:s.kaiTak?.round??1,pathM:roll.pathM,action,time,seconds:time-roll.time,distanceM:roll.z-s.z,
  speedKt:s.airData.groundSpeed*KT,...details});
}

// Only flight.js accepts a touchdown. A recontact cannot restart this clock.
export function startCi605Roll(s){
 const h=s.ci605;
 if(s.goAround||h.roll&&!h.roll.ended)return;
 const {time,z}=s.touchdown;
 h.roll={number:(h.roll?.number??0)+1,time,z,pathM:0,x:s.x,lastZ:z,nextCall:0,sampleAt:time,speed:s.airData.groundSpeed};
 const td=s.touchdown;
 record(s,'touchdown',{remaining:Math.max(0,runwayOf(s).length+(td.position?.z??z)),
  manual:td.manual,visual:td.visualReferences,descent:td.descent,offset:td.offset},time);
}

function skipReason(s){
 if(reverseEffective(s))return 'reverse-effective';
 if(s.reverse||s.engines.some(e=>e.reversePosition>0))return 'reverse-travel';
 if(!mainWheelsLoaded(s)||s.airData.groundSpeed<.6)return 'no-roll';
 if(s.brake)return 'manual-brake';
 if(!s.spoilersArmed||!s.spoilersDeployed)return 'spoilers';
 if(!s.autoBrakeActive||s.autoBrake==='OFF'||s.systems.autoBrakeUnavailable||!braking(s))return 'autobrake';
 if(!idle(s)||s.engines[0].status!=='running')return 'thrust';
}

// After the pilot's inputs, before engine spool and tyre forces. Never call
// the linked player control here: it would also move 2–4 and cancel reverse.
export function tryCi605Advance(s){
 const r=s.ci605.roll;
 if(!r||r.ended||r.decided||s.goAround||s.time-r.time<3-1e-8)return;
 r.decided=true;
 const reason=skipReason(s);
 if(reason){r.skip=reason;return;}
 // A small excursion beyond the 747 idle detent, in game lever units.
 r.fromLink=s.engines[0].lever==null;
 s.engines[0].lever=.12;
 disarmAutoBrake(s);
 r.injectedAt=s.time;
}

export function ci605CallValid(s,line){
 const r=s.ci605?.roll;
 if(!r||r.number!==line.ci605Roll||r.ended||s.goAround||s.result||!mainWheelsLoaded(s)||
    s.airData.groundSpeed<.6||braking(s))return false;
 const reverse=reverseEffective(s);
 switch(line.clip){
  case 'ci605-disarm':return s.autoBrakeDisarmed&&!reverse;
  case 'ci605-reverse':return !reverse&&!s.reverse&&s.airData.groundSpeed*KT>70;
  case 'ci605-decel':return r.decel<1.5&&s.airData.groundSpeed*KT>30;
  default:return false;
 }
}

export function recordCi605Call(s,line,action){
 record(s,action,{clip:line.clip,language:s.radio.language});
}

export function ci605AudioStarted(s,line){
 if(line.audioSource)return;
 line.audioSource={onset:s.time,language:s.radio.language};
 recordCi605Call(s,line,'audio-start');
}

function cancelCalls(s,clear){
 const r=s.ci605.roll;
 if(!r.injectedAt)return;
 for(const line of [s.radio.active,...s.radio.pending]){
  if(line?.ci605Roll&&!ci605CallValid(s,line)){
   recordCi605Call(s,line,'call-cancel');
   clear(s,line.event);
  }
 }
 if(r.ended||braking(s)&&idle(s)){
  while(r.nextCall<calls.length){
   recordCi605Call(s,{clip:'ci605-'+calls[r.nextCall++]},'call-cancel');
  }
 }
}

export function measureRoll(s){
 const r=s.ci605.roll;
 if(!r||r.ended)return;
 r.pathM+=Math.hypot(s.x-r.x,s.z-r.lastZ);
 r.x=s.x;r.lastZ=s.z;
}

export function finishCi605Roll(s,clear){
 const r=s.ci605.roll;
 if(!r||r.ended)return;
 const reason=s.goAround?'go-around':s.airData.groundSpeed<.6?'stopped':'result';
 if(!r.decided)record(s,'skipped',{reason});
 r.ended=reason;
 cancelCalls(s,clear);
 record(s,'roll-end',{reason});
}

export function updateCi605Roll(s,clear){
 const r=s.ci605.roll;
 if(!r||r.ended)return;
 if(r.skip){record(s,'skipped',{reason:r.skip});delete r.skip;}
 if(r.injectedAt===s.time)record(s,'lever-advance',{lever:s.engines[0].lever});
 const speed=s.airData.groundSpeed;
 if(s.time-r.sampleAt>=.5){
  r.decel=(r.speed-speed)/(s.time-r.sampleAt);
  r.sampleAt=s.time;r.speed=speed;
 }
 const changes={
  spoilers:s.spoilersDeployed,autobrake:s.autoBrakeActive&&s.wheelBrakeN>0,
  disarm:s.autoBrakeDisarmed,reverse:reverseEffective(s),pedals:s.brake&&s.wheelBrakeN>0,
  idle:!!r.injectedAt&&idle(s),
 };
 for(const [key,value] of Object.entries(changes)){
  if(!!r[key]===value)continue;
  r[key]=value;
  record(s,key,{active:value});
 }
 if(r.injectedAt&&!r.corrected&&idle(s)&&(braking(s)||reverseEffective(s))){
  r.corrected=true;record(s,'corrected');
 }
 if(s.result||s.goAround||speed<.6){finishCi605Roll(s,clear);return;}
 if(!r.injectedAt)return;
 cancelCalls(s,clear);
 const radio=s.radio;
 if(r.nextCall>=calls.length||s.time-r.injectedAt<4+r.nextCall*2.5-1e-8||
    radio.active?.ci605Roll||radio.pending.some(l=>l.ci605Roll))return;
 const clip='ci605-'+calls[r.nextCall++];
 const line={clip,event:clip,ci605Roll:r.number,role:'copilot',channel:'intercom',
  text:ci605Clip(clip,'zh').text,speakerVoice:radio.copilotVoice,priority:1};
 if(!ci605CallValid(s,line)){recordCi605Call(s,line,'call-cancel');return;}
 // A routine training touchdown readback may run long (especially in English).
 clear(s,'touchdown');
 radio.pending.push(line);
 radio.pending.sort((a,b)=>(b.priority||0)-(a.priority||0));
}
