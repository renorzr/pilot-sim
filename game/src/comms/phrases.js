import {banks,selectedRunway} from './runway-radio.js';
import {airportOf,airportBaseId} from '../airports/registry.js';
import trainingBank from './training-voices.json' with {type:'json'};
import flightBank from './flight-voices.json' with {type:'json'};
import catalogue from './phrase-catalogue.json' with {type:'json'};
import {siteUrl} from '../urls.js';

const all=[catalogue,...banks];
const clips=Object.assign({},...all.map(b=>b.clips));
export const RADIO_PHRASE_VERSION=all.map(b=>b.fingerprint).join(':');
export const RADIO_PHRASES=Object.assign({},...all.map(b=>b.phrases),flightBank.phrases,trainingBank.phrases);
export const RADIO_PHRASE_CLIPS=catalogue.clips;
export function radioPhrasePlan(clip,language='zh',voice=null){
 const actors=language==='zh'?[voice]:['guy','aria'];
 for(const actor of actors){const key=`${language}:${actor}:${clip}`,plan=clips[key];if(plan)return{...plan,key:`${RADIO_PHRASE_VERSION}:${key}`};}
 return null;
}
export const phraseSourceUrl=plan=>siteUrl(`${plan.source.file}?v=${plan.source.sha256.slice(0,16)}`);
export function radioPhrasePrefetch(s){
 const r=s.radio;if(!r)return[];
 const language=r.language||'zh',groups=new Set([airportBaseId(s)||'training','ground',...(s.airline?['airline']:[])]);
 const airport=airportOf(s),selected=selectedRunway(airport);
 if(airport.radioProfile)groups.add(airport.radioProfile.group);
 return Object.entries(clips).filter(([,p])=>p.language===language&&
  (groups.has(p.group)||p.group==='runways'&&p.runwayId===selected)&&
  (language==='en'||p.actor===(p.role==='pilot'?r.pilotVoice:r.towerVoice)))
  .map(([key,p])=>({...p,key:`${RADIO_PHRASE_VERSION}:${key}`}));
}
