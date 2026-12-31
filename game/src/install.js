// The prompt belongs to the page, not to a particular mount of the home menu.
export function observeInstallation(win){
 const {navigator}=win;
 const standalone=win.matchMedia('(display-mode: standalone)');
 const iphone=/iPhone/i.test(navigator.userAgent);
 const android=/Android/i.test(navigator.userAgent);
 const listeners=new Set();
 let deferred=null,installed=false;
 const hidden=()=>installed||standalone.matches||navigator.standalone===true;
 const snapshot=()=>hidden()?null:iphone?'iphone':deferred?'android':null;
 function notify(){
  if(hidden())deferred=null;
  for(const listener of listeners)listener();
 }
 function available(event){
  if(!android||hidden()||typeof event.prompt!=='function')return;
  event.preventDefault();
  deferred=event;
  notify();
 }
 function complete(){installed=true;notify();}
 win.addEventListener('beforeinstallprompt',available);
 win.addEventListener('appinstalled',complete);
 win.addEventListener('pageshow',notify);
 standalone.addEventListener('change',notify);
 return {
  snapshot,
  subscribe(listener){listeners.add(listener);return()=>listeners.delete(listener);},
  async prompt(){
   if(snapshot()!=='android')return;
   const event=deferred;
   deferred=null; // Single use, even on cancellation or a failed browser prompt.
   notify();
   try{
    const response=await event.prompt();
    const choice=await (event.userChoice??response);
    if(choice?.outcome==='accepted')complete();
    return choice?.outcome;
   }catch{return 'error';}
  },
  dispose(){
   win.removeEventListener('beforeinstallprompt',available);
   win.removeEventListener('appinstalled',complete);
   win.removeEventListener('pageshow',notify);
   standalone.removeEventListener('change',notify);
   listeners.clear();
  }
 };
}

export const installation=typeof window==='undefined'?null:observeInstallation(window);
if(import.meta.hot)import.meta.hot.dispose(installation.dispose);
