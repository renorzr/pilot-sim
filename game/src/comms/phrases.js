import runways from './runway-catalogue.json' with {type:'json'};
import {airportOf,airportBaseId} from '../airports/registry.js';
import catalogue from './phrase-catalogue.json' with {type:'json'};
import {siteUrl} from '../urls.js';

export const RADIO_PHRASE_VERSION=catalogue.fingerprint+':'+runways.fingerprint;
export const RADIO_PHRASES={...catalogue.phrases,...runways.phrases};
export const RADIO_PHRASE_CLIPS=catalogue.clips;
export function radioPhrasePlan(clip,language='zh',voice=null){
 const actors=language==='zh'?[voice]:['guy','aria'];
 for(const actor of actors){const key=`${language}:${actor}:${clip}`,plan=catalogue.clips[key]||runways.clips[key];if(plan)return{...plan,key:`${RADIO_PHRASE_VERSION}:${key}`};}
 return null;
}
export const phraseSourceUrl=plan=>siteUrl(`${plan.source.file}?v=${plan.source.sha256.slice(0,16)}`);
export function radioPhrasePrefetch(s){
 const r=s.radio;if(!r)return[];
 const language=r.language||'zh',groups=new Set([airportBaseId(s)||'training','ground',...(s.airline?['airline']:[])]);
 const selected=airportOf(s).baseAirportId?airportOf(s).runway.id.replace(/^(\d)([LRC]?)$/,'0$1$2'):null;
 return [...Object.entries(catalogue.clips),...Object.entries(runways.clips).filter(([,p])=>p.runwayId===selected)].filter(([,p])=>p.language===language&&(groups.has(p.group)||p.group==='runways'&&p.runwayId===selected)&&(language==='en'||p.actor===(p.role==='pilot'?r.pilotVoice:r.towerVoice))).map(([key,p])=>({...p,key:`${RADIO_PHRASE_VERSION}:${key}`}));
}
