import script from './radio-script.json'with{type:'json'};
import assets from './voice-assets.json'with{type:'json'};
import {siteUrl}from'../../urls.js';
export const qf32Cast={zh:{pilot:'h',copilot:'g',checker:'j',tower:'e',fire:'xiaoxiao'},en:{pilot:'guy',copilot:'andrew',checker:'christopher',tower:'aria',fire:'eric'}};
export function qf32Clip(id,language='zh'){const key=id.replace(/^qf32-/,''),item=assets.clips?.[language]?.[key];return item?{...item,voice:qf32Cast[language][script[key].actor]}:null;}
export const qf32ClipUrl=(id,language)=>{const c=qf32Clip(id,language);return c?siteUrl(c.path)+'?v='+c.sha256.slice(0,16):null;};
export function queueQf32(s,key,{repeat=false}={}){const r=s.radio,line=script[key];if(!line||!repeat&&r.fired['qf32-'+key])return false;r.fired['qf32-'+key]=true;r.pending.push({clip:'qf32-'+key,event:'qf32-'+key,role:line.role,channel:line.channel,text:line.zh,speakerVoice:qf32Cast.zh[line.actor],speaker:line.actor,expires:s.time+240});return true;}
export function qf32MediaReady(){return ['zh','en'].every(lang=>Object.keys(script).every(id=>{const c=qf32Clip(id,lang);return c?.sha256?.length===64&&c.text===script[id][lang]&&c.duration>0;}));}
export async function preloadQf32Speech(s){if(!s.qf32||!globalThis.fetch)return;const lang=s.radio.language,ids=Object.keys(script);let next=0;await Promise.all(Array.from({length:3},async()=>{while(next<ids.length){try{const r=await fetch(qf32ClipUrl('qf32-'+ids[next++],lang),{cache:'force-cache'});if(r.ok)await r.arrayBuffer();}catch{}}}));}
