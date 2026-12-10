import script from './radio-script.json' with {type:'json'};
import assets from './voice-assets.json' with {type:'json'};
import cast from './crew-cast.json' with {type:'json'};
import {siteUrl} from '../../urls.js';
export const af447Cast=cast.cast;
// Archival teaching clips remain addressable, but are never runtime media.
export const AF447_RUNTIME_CLIPS=Object.freeze([]);
export function af447Clip(id,language='zh'){const key=id.replace(/^af447-/,''),c=assets.clips[language]?.[key];return c?{...c,voice:af447Cast[language][script[key].actor]}:null;}
export const af447ClipUrl=(id,language)=>{const c=af447Clip(id,language);return c?siteUrl(c.path)+'?v='+c.sha256.slice(0,16):null;};
export function af447MediaReady(){return ['zh','en'].every(lang=>AF447_RUNTIME_CLIPS.every(key=>{const line=script[key];const c=af447Clip(key,lang);return c?.sha256?.length===64&&c.text===line[lang]&&c.actor===af447Cast[lang][line.actor]&&c.duration>0;}));}
export function queueAf447(s,key){if(s.af447)return false;const r=s.radio,line=script[key],id='af447-'+key;if(!line||r.fired[id])return false;r.fired[id]=true;r.pending.push({clip:id,event:id,role:line.role,channel:line.channel,text:line.zh,speakerVoice:af447Cast.zh[line.actor],speaker:line.actor,expires:s.time+90});return true;}
export async function preloadAf447Speech(s){if(!s.af447||!globalThis.fetch)return;await Promise.all(AF447_RUNTIME_CLIPS.map(async key=>{const url=af447ClipUrl(key,s.radio.language);if(!url)return;try{const r=await fetch(url,{cache:'force-cache'});if(r.ok)await r.arrayBuffer();}catch{}}));}
