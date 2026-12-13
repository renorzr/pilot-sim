import script from './radio-script.json' with {type:'json'};
import assets from './voice-assets.json' with {type:'json'};
import {siteUrl} from '../../urls.js';

export function cx780Clip(id,language='zh'){
 return assets.clips[language]?.[id.replace(/^cx780-/,'')];
}
export function cx780ClipUrl(id,language){
 const clip=cx780Clip(id,language);
 return clip?siteUrl(clip.path)+'?v='+clip.sha256.slice(0,16):null;
}
export function cx780MediaReady(){
 return ['zh','en'].every(language=>Object.entries(script).every(([key,line])=>{
  const clip=cx780Clip(key,language);
  return clip?.duration>0&&clip.sha256.length===64&&clip.text===line[language];
 }));
}
export function queueCx780(s,key){
 const line=script[key],id='cx780-'+key,radio=s.radio;
 if(radio.fired[id])return;
 radio.fired[id]=true;
 radio.pending.push({clip:id,event:id,role:line.role,channel:line.channel,text:line[radio.language],speaker:line.actor,expires:s.time+45});
}
export const cx780Speaker=(speaker,language)=>({
 pilot:['机长 · 国泰780','Captain · Cathay 780'],copilot:['副驾驶','First officer'],
 tower:['香港空管','Hong Kong Tower'],cabin:['乘务长','Purser'],fire:['消防领队','Rescue Leader'],
}[speaker]??['国泰780','Cathay 780'])[language==='en'?1:0];
