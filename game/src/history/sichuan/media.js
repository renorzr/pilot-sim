import incapAssets from'./incapacitation-assets.json'with{type:'json'};
import script from './radio-script.json'with{type:'json'};
import assets from './voice-assets.json'with{type:'json'};
import {siteUrl}from'../../urls.js';
export const sichuanCast={zh:{pilot:'h',copilot:'g',second:'j',tower:'e',cabin:'xiaoxiao'},en:{pilot:'guy',copilot:'andrew',second:'christopher',tower:'aria',cabin:'eric'}};
export function sichuanClip(id,language='zh'){const key=id.replace(/^sichuan-/,''),item=assets.clips?.[language]?.[key];return item?{...item,voice:sichuanCast[language][script[key].actor]}:null;}
export const sichuanClipUrl=(id,language)=>{const c=sichuanClip(id,language);return c?siteUrl(c.path)+'?v='+c.sha256.slice(0,16):null;};
export function queueSichuan(s,key,{repeat=false}={}){const r=s.radio,line=script[key];if(!line||!repeat&&r.fired['sichuan-'+key])return false;r.fired['sichuan-'+key]=true;r.pending.push({clip:'sichuan-'+key,event:'sichuan-'+key,role:line.role,channel:line.channel,text:line.zh,speakerVoice:sichuanCast.zh[line.actor],speaker:line.actor,expires:s.time+240});return true;}
export function sichuanMediaReady(){return ['zh','en'].every(lang=>Object.keys(script).every(id=>{const c=sichuanClip(id,lang);return c?.sha256?.length===64&&c.text===script[id][lang]&&c.duration>0;}));}
export async function preloadSichuanSpeech(s){if(!s.sichuan||!globalThis.fetch)return;const lang=s.radio.language,ids=Object.keys(script);for(const asset of Object.values(incapAssets.clips[lang]||{}))fetch(siteUrl(asset.path),{cache:'force-cache'}).catch(()=>{});let next=0;await Promise.all(Array.from({length:3},async()=>{while(next<ids.length){try{const r=await fetch(sichuanClipUrl('sichuan-'+ids[next++],lang),{cache:'force-cache'});if(r.ok)await r.arrayBuffer();}catch{}}}));}
