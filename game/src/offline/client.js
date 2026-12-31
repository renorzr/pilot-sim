import {siteUrl} from '../urls.js';

const listeners=new Set();
let registration,menu=false,status={online:navigator.onLine,ready:false};
export const subscribe=listener=>{listeners.add(listener);return ()=>listeners.delete(listener);};
export const snapshot=()=>status;
export function setMenu(value){menu=value;}
function publish(fields){
 status={...status,...fields};
 for(const listener of listeners)listener();
}

function request(worker,data,progress){
 if(!worker)return Promise.reject(Error('Unavailable'));
 return new Promise((resolve,reject)=>{
  const channel=new MessageChannel(),port=channel.port1;
  let timer;
  function watch(){
   clearTimeout(timer);
   timer=setTimeout(()=>{port.close();reject(Error('Worker timeout'));},60000);
  }
  watch();
  port.onmessage=({data})=>{
   if(data.progress){watch();progress?.(data);return;}
   clearTimeout(timer);port.close();resolve(data);
  };
  worker.postMessage(data,[channel.port2]);
 });
}
export const resources=(data,progress)=>request(navigator.serviceWorker?.controller,{type:'resources',...data},progress);
async function check(){
 const worker=navigator.serviceWorker.controller;
 if(!worker)return;
 const version=await request(worker,{type:'version'});
 publish({ready:!version.error,update:!!(registration?.waiting||version.update),error:version.error});
}
export async function confirmUpdate(){
 const worker=registration.waiting??navigator.serviceWorker.controller;
 const result=await request(worker,{type:'apply'});
 if(!result.updated)return result;
 if(worker.state!=='activated')await new Promise((resolve,reject)=>{
  const timeout=setTimeout(reject,15000);
  worker.addEventListener('statechange',()=>{
   if(worker.state==='activated'){clearTimeout(timeout);resolve();}
  });
 });
 location.reload();
 return result;
}
export async function registerOffline(){
 if(!import.meta.env.PROD||!navigator.serviceWorker)return;
 const sw=navigator.serviceWorker;
 sw.addEventListener('message',e=>{
  if(e.data?.type==='at-menu')e.ports[0]?.postMessage(menu==='idle'||e.data.initiator&&menu==='paused');
  if(e.data?.type==='cache-error')publish({error:e.data.quota?'quota':'storage'});
 });
 const refresh=()=>check().catch(()=>publish({error:'storage'}));
 sw.addEventListener('controllerchange',refresh);
 addEventListener('online',()=>{publish({online:true});registration?.update().catch(()=>{});});
 addEventListener('offline',()=>publish({online:false}));
 try{
  registration=await sw.register(siteUrl('sw.js'),{scope:siteUrl(''),updateViaCache:'none'});
  function installing(){
   const worker=registration.installing;
   worker?.addEventListener('statechange',()=>{
    if(worker.state==='installed'||worker.state==='activated')refresh();
   });
  }
  registration.addEventListener('updatefound',installing);
  installing();refresh();
  const update=()=>{if(navigator.onLine)registration.update().catch(()=>{});};
  addEventListener('focus',update);
  setInterval(update,15*60*1000);
 }catch{publish({error:'storage'});}
}
