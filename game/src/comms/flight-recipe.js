import bank from './flight-voices.json' with {type:'json'};
import {RADIO_PHRASES} from './phrases.js';
import {joinedFrames} from '../audio/pcm-wave.js';
import {callsign} from './flight-script.js';

// Signed 24 kHz frames. Cloudline 1101 reference takes use a 10 ms overlap,
// then 10 ms of silence in Mandarin or a 6 ms overlap in English.
const joins={
 zh:{operator:-240,vowels:-360,pairs:240,instruction:2160,wake:0,lead:960,confirmation:2160},
 en:{operator:-240,pairs:-144,instruction:1680,wake:0,lead:1200,confirmation:0},
};
export function flightRecipe({actor,role,language,digits,tone='continue',suffix,before=[],after=[],text}){
 const id=label=>bank.labels[actor+':'+role+':'+label];
 const gaps=joins[language],parts=[],seams=[];
 function append(key,gap=gaps.instruction){
  if(parts.length)seams.push(gap);
  parts.push(key);
 }
 for(const key of before)append(key);
 if(role==='police')append(id('lead'));
 append(id('operator'),role==='police'?gaps.lead:gaps.instruction);
 append(id('first:'+digits.slice(0,2)),gaps.operator);
 // Consecutive 幺 vowels need a continuous transition, without a false stop.
 const vowels=language==='zh'&&digits[2]==='1';
 append(id('last:'+digits.slice(2)+':'+tone),vowels?gaps.vowels:gaps.pairs);
 if(suffix)append(id(suffix),gaps.wake);
 if(role==='police')append(id('tail'),gaps.confirmation);
 for(const key of after)append(key);
 const takes=parts.map(key=>RADIO_PHRASES[key]);
 const frames=joinedFrames(takes.map(p=>p.frames),seams);
 const key=['flight-v2',actor,role,language,seams.join(','),...takes.map(p=>p.sha256)].join(':');
 return {flight:true,key,parts,seams,actor,language,frames,duration:frames/24000,text};
}

export function incidentRecipe(actor,language,digits,police){
 const call=callsign(digits,language);
 const text=!police?call+(language==='zh'?'，':','):language==='zh'?
  '指挥中心，'+call+'，已确认坠毁。':'Dispatch, '+call+' confirmed down.';
 return flightRecipe({actor,language,role:police?'police':'tower',digits,text});
}
